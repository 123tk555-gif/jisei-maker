/** サーバーが返すエラーの種類 */
export const ERROR_CODES = [
  'invalid_input',
  'busy',
  'invalid_token',
  'portrait_disabled',
  'portrait_failed',
  'not_ready',
  'ai_invalid_response',
  'ai_unavailable',
  'timeout',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];
