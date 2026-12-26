import { AppError, type ErrorCode } from './errors.js';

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

/** 画像モデルが、描くのを断ったか、描けなかった */
const IMAGE_REFUSAL_CODES = new Set([
  'image_safety',
  'image_prohibited_content',
  'image_recitation',
  'image_other',
  'no_image',
]);

/** AI が安全上の理由で断った */
export class SafetyBlockedError extends Error {}

export interface GeminiError {
  status: number | undefined;
  code: string;
  message: string;
}

interface RawError {
  code?: unknown;
  message?: unknown;
}

/** 状態コードが付かないエラー（成功の返事の中のもの）の、種類と状態コードの対応 */
const STATUS_BY_CODE = new Map([
  ['invalid_request', 400],
  ['failed_precondition', 400],
  ['parameter_unknown', 400],
  ['authentication', 401],
  ['payment_required', 402],
  ['permission_denied', 403],
  ['not_found', 404],
  ['model_not_found', 404],
  ['rate_limit_exceeded', 429],
  ['quota_exceeded', 429],
  ['too_many_requests', 429],
  ['service_unavailable', 503],
  ['deadline_exceeded', 504],
  // 手順のエラーの種類は、google.rpc.Code の数字で届く
  ['3', 400],
  ['4', 504],
  ['5', 404],
  ['7', 403],
  ['8', 429],
  ['9', 400],
  ['14', 503],
  ['16', 401],
]);

/** どの形で届いたエラーも、同じ読み方で種類をそろえる */
function normalize(raw: RawError, httpStatus?: number): GeminiError {
  const message = String(raw.message ?? '');
  // 種類が URI で届くことがあるので、最後の部分だけを見る
  const code = String(raw.code ?? '')
    .split('/')
    .at(-1)!
    .toLowerCase();
  const status = httpStatus ?? STATUS_BY_CODE.get(code);
  // 種類が数字だけか空で、理由が分からないときに限り、文から見分ける
  const canGuess = /^\d*$/.test(code) && (status === undefined || status === 400);
  return { status, code: (canGuess && guessCode(message)) || code, message };
}

/**
 * 止められたとはっきり書いてある文だけを見分ける。
 * 設定の間違いの文にも、safety_settings や generativelanguage のような語が入るため、語だけでは決めない。
 */
function guessCode(message: string): string | undefined {
  if (/blocked .*recitation/i.test(message)) return 'recitation';
  if (/^input blocked|blocked .*(safety|prohibited|harmful|policy)/i.test(message)) return 'safety';
  if (/unsupported language/i.test(message)) return 'language';
  return undefined;
}

/** SDK が投げた例外を読む */
export function readThrownError(error: unknown): GeminiError {
  const { status, error: body } = (error ?? {}) as { status?: unknown; error?: unknown };
  const outer = (body ?? {}) as { error?: RawError } & RawError;
  return normalize(outer.error ?? outer, typeof status === 'number' ? status : undefined);
}

/** 成功（200）の返事の中に入っているエラーを、すべて読む */
export function readEmbeddedErrors(interaction: {
  errors?: RawError[];
  steps?: object[];
}): GeminiError[] {
  const stepErrors = (interaction.steps ?? []).flatMap(
    (step) => (step as { error?: RawError }).error ?? [],
  );
  return [...(interaction.errors ?? []), ...stepErrors].map((error) => normalize(error));
}

export const isSafetyError = ({ code }: GeminiError) => SAFETY_CODES.has(code);

/** 顔を描くとき、設定の間違いや混雑ではなく、AI が作るのをやめたエラーか */
export const isRefusal = ({ code }: GeminiError) =>
  SAFETY_CODES.has(code) || UNFINISHED_CODES.has(code) || IMAGE_REFUSAL_CODES.has(code);

export function logGeminiError({ status, code }: GeminiError) {
  // AI のエラー文には入力が含まれることがあるので、記録には状態と種類だけを残す
  console.error('Gemini のエラー', { status, code: /^\w{1,40}$/.test(code) ? code : 'unknown' });
}

/** もう一度頼めば作れそうなら空の文字列を返し、そうでなければ例外を投げる */
export function handleGeminiErrors(errors: GeminiError[]): string {
  // ほかのエラーに紛れて、相談の案内が出ないことを防ぐため、先に全件から探す
  if (errors.some(isSafetyError)) throw new SafetyBlockedError();
  errors.forEach(logGeminiError);
  if (errors.some(({ code }) => UNFINISHED_CODES.has(code))) return '';
  throw new AppError(errors[0] ? toErrorCode(errors[0]) : 'ai_unavailable');
}

function toErrorCode({ status, message }: GeminiError): ErrorCode {
  // 残高切れは 402 で届くはずだが、429 で届くという報告もある。
  // ふつうの回数の上限の文にも billing という語が入るので、前払い（prepay）だけを見る
  if (status === 429) return /prepay/i.test(message) ? 'not_ready' : 'busy';
  if (status === 503) return 'busy';
  if (status === 504) return 'timeout';
  if (status === 409 || status === 499) return 'ai_unavailable';
  if (status !== undefined && status >= 400 && status < 500) return 'not_ready';
  return 'ai_unavailable';
}
