import { ERROR_CODES } from '../../shared/error-codes';
import type { GenerateRequest, GenerateResponse, PortraitResponse } from '../../shared/schema';

/** サーバーの打ち切り（句 20 秒、顔 120 秒）より少し長く待つ */
const VERSE_TIMEOUT_MS = 30_000;
const PORTRAIT_TIMEOUT_MS = 135_000;

/** 画面にそのまま出せる文を持つ失敗 */
export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export const toMessage = (error: unknown) =>
  error instanceof ApiError ? error.message : 'うまくいきませんでした。';

const TIMEOUT = '時間がかかりすぎたため、中断しました。もう一度お試しください。';
const UNKNOWN = 'うまくいきませんでした。もう一度お試しください。';
const BROKEN_IMAGE = '届いた顔の絵を開けませんでした。もう一度お試しください。';
const OFFLINE = '通信できませんでした。通信の状態を確かめて、もう一度お試しください。';

/** サーバーが決めた種類でないエラー（公開先の Vercel が返すもの）は、状態コードで見分ける */
const MESSAGES = new Map([
  [429, 'ただいま混み合っています。少し待ってから、もう一度お試しください。'],
  [500, 'ただいま準備中です。'],
  [504, TIMEOUT],
]);

export async function requestVerse(request: GenerateRequest): Promise<GenerateResponse> {
  const reply = (await send('POST', '/api/generate', {
    body: request,
    timeoutMs: VERSE_TIMEOUT_MS,
  })) as GenerateResponse | null;
  const isValid = reply?.kind === 'care' || (reply?.kind === 'ku' && Array.isArray(reply.lines));
  if (!isValid) throw new ApiError('invalid_response', UNKNOWN);
  return reply;
}

/** 顔を頼み、すぐ描ける絵にして返す。galleryToken は、ギャラリーに載せるときの券 */
export async function requestPortrait(
  portraitToken: string,
  signal: AbortSignal,
): Promise<{ image: HTMLImageElement; galleryToken: string | null }> {
  const body = { portraitToken };
  const reply = await send('POST', '/api/portrait', {
    body,
    timeoutMs: PORTRAIT_TIMEOUT_MS,
    signal,
  });
  const face = reply as PortraitResponse | null;
  if (!face?.data) throw new ApiError('invalid_response', UNKNOWN);
  const image = new Image();
  image.src = `data:${face.mimeType};base64,${face.data}`;
  try {
    await image.decode();
  } catch {
    throw new ApiError('broken_image', BROKEN_IMAGE);
  }
  return { image, galleryToken: face.galleryToken };
}

interface SendOptions {
  body?: unknown;
  timeoutMs: number;
  signal?: AbortSignal;
}

/** 依頼を送り、返事の JSON を読む。失敗は、画面に出せる文を持つ ApiError にそろえる */
export async function send(method: string, path: string, options: SendOptions) {
  const { body, timeoutMs, signal } = options;
  const controller = new AbortController();
  const cancel = () => controller.abort();
  signal?.addEventListener('abort', cancel);
  const timer = window.setTimeout(cancel, timeoutMs);
  try {
    const response = await fetch(path, {
      method,
      ...(body !== undefined && {
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
      signal: controller.signal,
    });
    const text = await response.text();
    const reply = parseJson(text);
    if (!response.ok) throw toApiError(response.status, reply);
    return reply;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (controller.signal.aborted) throw new ApiError('timeout', TIMEOUT);
    throw new ApiError('offline', OFFLINE);
  } finally {
    window.clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function toApiError(status: number, reply: unknown): ApiError {
  const { code, message } =
    (reply as { error?: { code?: unknown; message?: unknown } } | null)?.error ?? {};
  const known = ERROR_CODES.find((candidate) => candidate === code);
  if (known && typeof message === 'string') return new ApiError(known, message);
  return new ApiError(`http_${status}`, MESSAGES.get(status) ?? UNKNOWN);
}
