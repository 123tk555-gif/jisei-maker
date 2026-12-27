import type { ErrorCode } from '../shared/error-codes.js';

export type { ErrorCode };

const ERRORS: Record<ErrorCode, readonly [status: number, message: string]> = {
  invalid_input: [400, '出来事は改行なしの 1〜60 文字で入れ、人物を 1 人選んでください。'],
  busy: [429, 'ただいま混み合っています。少し待ってから、もう一度お試しください。'],
  invalid_token: [400, '時間がたったため、顔を描けません。もう一度、句から作ってください。'],
  portrait_disabled: [503, '絵師はお休みです。'],
  portrait_failed: [502, '顔をうまく描けませんでした。もう一度お試しください。'],
  not_ready: [500, 'ただいま準備中です。'],
  ai_invalid_response: [502, 'うまく詠めませんでした。もう一度お試しください。'],
  ai_unavailable: [502, 'AI につながりませんでした。もう一度お試しください。'],
  timeout: [504, '時間がかかりすぎたため、中断しました。もう一度お試しください。'],
  gallery_disabled: [503, 'ギャラリーはお休みです。'],
  gallery_failed: [500, 'ギャラリーにつながりませんでした。もう一度お試しください。'],
  invalid_post: [400, '呼び名は 20 文字までです。改行や、目に見えない特別な文字は使えません。'],
  invalid_gallery_token: [400, 'この句は、ギャラリーに載せられません。'],
  forbidden_word: [422, '載せられない言葉が含まれています。'],
  no_visitor: [400, 'ブラウザで Cookie を使えるようにして、画面を開き直してください。'],
  wrong_origin: [403, 'この画面からは操作できません。'],
  invalid_query: [400, 'この並べ方では見られません。'],
  not_found: [404, 'この句は、もう見られません。'],
  wrong_password: [401, '合言葉が違います。'],
  admin_required: [401, '管理者の合言葉を入れてください。'],
};

/** 画面に返すエラー */
export class AppError extends Error {
  constructor(readonly code: ErrorCode) {
    super(code);
  }
}

export const jsonResponse = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

function errorResponse(code: ErrorCode): Response {
  const [status, message] = ERRORS[code];
  return jsonResponse({ error: { code, message } }, status);
}

/** 処理を行い、起きたエラーを決めた形の返事に変える */
export async function respond(handle: () => Promise<Response>): Promise<Response> {
  try {
    return await handle();
  } catch (error) {
    if (error instanceof AppError) return errorResponse(error.code);
    // 中身に入力が含まれるおそれがあるので、種類だけを残す
    console.error('想定外のエラー', error instanceof Error ? error.name : typeof error);
    return errorResponse('not_ready');
  }
}
