import { GoogleGenAI, type Interactions } from '@google/genai';
import { AppError } from './errors.js';
import {
  handleGeminiErrors,
  isRefusal,
  isSafetyError,
  logGeminiError,
  readEmbeddedErrors,
  readThrownError,
  type GeminiError,
} from './gemini-errors.js';
import { isCare, parseReply } from './reply.js';

const DEFAULT_TEXT_MODEL = 'gemini-3.8-flash';
const DEFAULT_IMAGE_MODEL = 'gemini-nano-banana-3';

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
export async function generateText({ instruction, input, schema, timeoutMs }: TextRequest) {
  const { interaction, errors } = await callGemini(
    {
      model: process.env.GEMINI_TEXT_MODEL || DEFAULT_TEXT_MODEL,
      system_instruction: instruction,
      input,
      response_format: { type: 'text', mime_type: 'application/json', schema },
      generation_config: { thinking_level: 'low' },
    },
    timeoutMs,
  );
  const text = interaction?.output_text ?? '';
  if (errors.length === 0) return text;

  // エラーが付いていても、返事ができあがっているか、深刻な悩みという判断が読めれば使う
  const isUsable = (interaction?.status === 'completed' && text) || isCare(parseReply(text));
  if (!isUsable || errors.some(isSafetyError)) return handleGeminiErrors(errors);
  errors.forEach(logGeminiError);
  return text;
}

interface ImageRequest {
  instruction: string;
  subject: string;
  referenceJpeg: string;
  timeoutMs: number;
}

/** 画像モデルを 1 回呼ぶ。費用がかかるので、うまくいかなくても描き直さない */
export async function generateImage({
  instruction,
  subject,
  referenceJpeg,
  timeoutMs,
}: ImageRequest) {
  const { interaction, errors } = await callGemini(
    {
      model: process.env.GEMINI_IMAGE_MODEL || DEFAULT_IMAGE_MODEL,
      input: [
        { type: 'text', text: instruction },
        { type: 'image', mime_type: 'image/jpeg', data: referenceJpeg },
        { type: 'text', text: subject },
      ],
      response_format: {
        type: 'image',
        mime_type: 'image/jpeg',
        aspect_ratio: '3:4',
        image_size: '1K',
      },
    },
    timeoutMs,
  );
  errors.forEach(logGeminiError);
  if (errors.some(isRefusal)) throw new AppError('portrait_failed');
  const { data, mime_type: mimeType = 'image/jpeg' } = interaction?.output_image ?? {};
  if (data) return { mimeType, data };
  if (errors.length > 0) handleGeminiErrors(errors);
  console.warn('AI の返事に絵がない', { status: interaction?.status });
  throw new AppError('portrait_failed');
}

type GeminiRequest = Omit<
  Interactions.CreateModelInteractionParamsNonStreaming,
  'store' | 'safety_settings' | 'stream'
>;

/** Gemini を 1 回呼ぶ。届いたエラーは、失敗の返事でも成功の返事の中でも errors にそろえる */
async function callGemini(request: GeminiRequest, timeoutMs: number) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error('Gemini の鍵が設定されていません');
    throw new AppError('not_ready');
  }
  const call = new GoogleGenAI({ apiKey }).interactions.create(
    // 初めの設定では Google 側に保存されるため、必ず止める
    {
      ...request,
      stream: false,
      store: false,
      safety_settings: SAFETY_SETTINGS,
      // 途中で止まった返事の続きを、SDK が自動で頼むと費用が増えるため止める
      automatic_continuation: false,
    },
    // こちらの打ち切りのあと、SDK に通信も閉じさせる（下の理由で、閉じられないこともある）
    // 整数でなかったり負だったりすると、SDK は送る前に失敗する
    { timeout_ms: Math.max(Math.ceil(timeoutMs), 0) + 50, retries: { strategy: 'none' } },
  );
  try {
    const interaction = await withTimeout(call, timeoutMs);
    return { interaction, errors: readEmbeddedErrors(interaction) };
  } catch (error) {
    if (error instanceof AppError) throw error;
    const errors: GeminiError[] = [readThrownError(error)];
    return { interaction: null, errors };
  }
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
