import { GoogleGenAI } from '@google/genai';
import { AppError, type ErrorCode } from './errors.js';

const DEFAULT_TEXT_MODEL = 'gemini-3.8-flash';

const SAFETY_CODES = new Set(['safety', 'prohibited_content', 'blocklist', 'jailbreak']);

/** 初めの設定ではフィルターがオフなので、明示する */
const SAFETY_SETTINGS = ['harassment', 'hate_speech', 'sexually_explicit', 'dangerous_content'].map(
  (type) => ({ type, threshold: 'block_medium_and_above' }),
);

/** AI が安全上の理由で断った */
export class SafetyBlockedError extends Error {}

interface TextRequest {
  instruction: string;
  input: string;
  schema: Record<string, unknown>;
  signal: AbortSignal;
}

/** 文章モデルを 1 回呼び、返事の文章を返す */
export async function generateText({ instruction, input, schema, signal }: TextRequest) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error('Gemini の鍵が設定されていません');
    throw new AppError('not_ready');
  }
  try {
    const interaction = await new GoogleGenAI({ apiKey }).interactions.create(
      {
        model: process.env.GEMINI_TEXT_MODEL || DEFAULT_TEXT_MODEL,
        // 初めの設定では Google 側に保存されるため、必ず止める
        store: false,
        system_instruction: instruction,
        input,
        response_format: { type: 'text', mime_type: 'application/json', schema },
        generation_config: { thinking_level: 'low' },
        safety_settings: SAFETY_SETTINGS,
      },
      { signal, retries: { strategy: 'none' } },
    );
    return interaction.output_text ?? '';
  } catch (error) {
    if (signal.aborted) throw new AppError('timeout');
    throw translateError(error);
  }
}

function translateError(error: unknown): Error {
  const { status, code, message } = readApiError(error);
  if (status === 400 && SAFETY_CODES.has(code)) return new SafetyBlockedError();
  // AI のエラー文には入力が含まれることがあるので、記録には状態と種類だけを残す
  console.error('Gemini のエラー', { status, code: /^\w{1,40}$/.test(code) ? code : 'unknown' });
  return new AppError(toErrorCode(status, message));
}

function toErrorCode(status: number | undefined, message: string): ErrorCode {
  if (status === 429) return /prepay|credit|billing/i.test(message) ? 'not_ready' : 'busy';
  if (status === 503) return 'busy';
  if (status !== undefined && status >= 400 && status < 500) return 'not_ready';
  return 'ai_unavailable';
}

function readApiError(error: unknown) {
  const { status, error: body } = (error ?? {}) as { status?: unknown; error?: unknown };
  const outer = (body ?? {}) as { error?: unknown };
  const detail = (outer.error ?? outer) as { code?: unknown; message?: unknown };
  return {
    status: typeof status === 'number' ? status : undefined,
    code: String(detail.code ?? ''),
    message: String(detail.message ?? ''),
  };
}
