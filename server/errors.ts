const ERRORS = {
  invalid_input: [400, '出来事は改行なしの 1〜60 文字で入れ、人物を 1 人選んでください。'],
  busy: [429, 'ただいま混み合っています。少し待ってから、もう一度お試しください。'],
  not_ready: [500, 'ただいま準備中です。'],
  ai_invalid_response: [502, 'うまく詠めませんでした。もう一度お試しください。'],
  ai_unavailable: [502, 'AI につながりませんでした。もう一度お試しください。'],
  timeout: [504, '時間がかかりすぎたため、中断しました。もう一度お試しください。'],
} as const satisfies Record<string, readonly [status: number, message: string]>;

export type ErrorCode = keyof typeof ERRORS;

/** 画面に返すエラー */
export class AppError extends Error {
  constructor(readonly code: ErrorCode) {
    super(code);
  }
}

export const jsonResponse = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

export function errorResponse(code: ErrorCode): Response {
  const [status, message] = ERRORS[code];
  return jsonResponse({ error: { code, message } }, status);
}
