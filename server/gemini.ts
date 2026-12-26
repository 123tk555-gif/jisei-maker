import { GoogleGenAI } from '@google/genai';
import { AppError } from './errors.js';
import {
  handleGeminiErrors,
  isSafetyError,
  logGeminiError,
  readEmbeddedErrors,
  readThrownError,
} from './gemini-errors.js';
import { isCare, parseReply } from './reply.js';

const DEFAULT_TEXT_MODEL = 'gemini-3.8-flash';

/** 初めの設定ではフィルターがオフなので、明示する */
const SAFETY_SETTINGS = ['harassment', 'hate_speech', 'sexually_explicit', 'dangerous_content'].map(
  (type) => ({ type, threshold: 'block_medium_and_above' }),
);

interface TextRequest {
  instruction: string;
  input: string;
  schema: Record<string, unknown>;
  timeoutMs: number;
}

/** 文章モデルを 1 回呼び、返事の文章を返す。AI が作るのをやめたときは空の文字列を返す */
export async function generateText(request: TextRequest): Promise<string> {
  const interaction = await callTextModel(request).catch((error: unknown) => {
    if (error instanceof AppError) throw error;
    return handleGeminiErrors([readThrownError(error)]);
  });
  if (typeof interaction === 'string') return interaction;

  const text = interaction.output_text ?? '';
  const errors = readEmbeddedErrors(interaction);
  if (errors.length === 0) return text;

  // エラーが付いていても、返事ができあがっているか、深刻な悩みという判断が読めれば使う
  const isUsable = (interaction.status === 'completed' && text) || isCare(parseReply(text));
  if (!isUsable || errors.some(isSafetyError)) return handleGeminiErrors(errors);
  errors.forEach(logGeminiError);
  return text;
}

async function callTextModel({ instruction, input, schema, timeoutMs }: TextRequest) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error('Gemini の鍵が設定されていません');
    throw new AppError('not_ready');
  }
  const call = new GoogleGenAI({ apiKey }).interactions.create(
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
  );
  return withTimeout(call, timeoutMs);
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
