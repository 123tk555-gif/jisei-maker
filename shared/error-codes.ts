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
  'gallery_disabled',
  'gallery_failed',
  'invalid_post',
  'invalid_gallery_token',
  'forbidden_word',
  'no_visitor',
  'wrong_origin',
  'invalid_query',
  'not_found',
  'wrong_password',
  'admin_required',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];
