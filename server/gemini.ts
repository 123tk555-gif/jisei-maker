import { GoogleGenAI } from '@google/genai';
import { AppError, type ErrorCode } from './errors.js';

const DEFAULT_TEXT_MODEL = 'gemini-3.8-flash';

// エラーの種類の一覧：https://aistudio.google.com/docs/api-errors
const SAFETY_CODES = new Set([
  'safety',
  'prohibited_content',
  'blocklist',
  'jailbreak',
  'content_blocked',
  'spii',
]);

/** AI が途中で作るのをやめた。もう一度頼めば作れることがある */
const UNFINISHED_CODES = new Set([
  'recitation',
  'language',
  'malformed_function_call',
  'malformed_tool_call',
  'unexpected_tool_call',
  'too_many_tool_calls',
  'missing_thought_signature',
]);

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
  timeoutMs: number;
}

/** 文章モデルを 1 回呼び、返事の文章を返す。AI が作るのをやめたときは空の文字列を返す */
export async function generateText({ instruction, input, schema, timeoutMs }: TextRequest) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error('Gemini の鍵が設定されていません');
    throw new AppError('not_ready');
  }
  try {
    const interaction = await withTimeout(
      new GoogleGenAI({ apiKey }).interactions.create(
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
        // こちらの打ち切りのあと、SDK に通信も閉じさせる（下の理由で、閉じられないこともある）
        { timeout_ms: timeoutMs + 50, retries: { strategy: 'none' } },
      ),
      timeoutMs,
    );
    const errors = findErrors(interaction);
    const text = interaction.output_text ?? '';
    if (errors.length === 0) return text;
    if (interaction.status === 'completed' && text && !errors.some(isSafetyError)) {
      errors.forEach(logApiError);
      return text;
    }
    return handleApiErrors(errors);
  } catch (error) {
    if (error instanceof AppError || error instanceof SafetyBlockedError) throw error;
    return handleApiErrors([readApiError(error)]);
  }
}

const isSafetyError = ({ code }: ApiErrorInfo) => SAFETY_CODES.has(code);

/** もう一度頼めば作れそうなら空の文字列を返し、そうでなければ例外を投げる */
function handleApiErrors(errors: ApiErrorInfo[]): string {
  // ほかのエラーに紛れて、相談の案内が出ないことを防ぐため、先に全件から探す
  if (errors.some(isSafetyError)) throw new SafetyBlockedError();
  errors.forEach(logApiError);
  const [{ status, code, message }] = errors as [ApiErrorInfo];
  if (UNFINISHED_CODES.has(code)) return '';
  throw new AppError(toErrorCode(status, message));
}

/**
 * 時間が来たら打ち切る。
 * SDK の取り消しの合図は、待つ間のメモリの整理で失われて効かないことがあるため、タイマーで確実に終える。
 */
async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new AppError('timeout')), Math.max(timeoutMs, 0));
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

interface InteractionResult {
  errors?: { code?: string; message?: string }[];
  steps?: object[];
}

/** 成功（200）の返事の中に入っているエラーを、すべて取り出す */
function findErrors({ errors = [], steps = [] }: InteractionResult): ApiErrorInfo[] {
  // 種類が URI で届くことがあるので、最後の部分だけを見る
  const fromErrors = errors.map(({ code = '', message = '' }) => ({
    code: code.split('/').at(-1) ?? '',
    message,
  }));
  const fromSteps = steps.flatMap((step) => {
    const { error } = step as { error?: { message?: string } };
    if (!error) return [];
    const { message = '' } = error;
    // こちらの code は数字だけで理由が分からないので、文から見分ける
    const isSafety = /safety|prohibited|blocked/i.test(message);
    return [{ code: isSafety ? 'safety' : 'step_error', message }];
  });
  return [...fromErrors, ...fromSteps];
}

interface ApiErrorInfo {
  status?: number | undefined;
  code: string;
  message: string;
}

function logApiError({ status, code }: ApiErrorInfo) {
  // AI のエラー文には入力が含まれることがあるので、記録には状態と種類だけを残す
  console.error('Gemini のエラー', { status, code: /^\w{1,40}$/.test(code) ? code : 'unknown' });
}

function toErrorCode(status: number | undefined, message: string): ErrorCode {
  // 残高切れは 402 で届くはずだが、429 で届くという報告もある。
  // ふつうの回数の上限の文にも billing という語が入るので、前払い（prepay）だけを見る
  if (status === 429) return /prepay/i.test(message) ? 'not_ready' : 'busy';
  if (status === 503) return 'busy';
  if (status === 504) return 'timeout';
  if (status === 409 || status === 499) return 'ai_unavailable';
  if (status !== undefined && status >= 400 && status < 500) return 'not_ready';
  return 'ai_unavailable';
}

function readApiError(error: unknown): ApiErrorInfo {
  const { status, error: body } = (error ?? {}) as { status?: unknown; error?: unknown };
  const outer = (body ?? {}) as { error?: unknown };
  const detail = (outer.error ?? outer) as { code?: unknown; message?: unknown };
  return {
    status: typeof status === 'number' ? status : undefined,
    code: String(detail.code ?? ''),
    message: String(detail.message ?? ''),
  };
}
