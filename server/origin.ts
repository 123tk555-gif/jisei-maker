/** このアプリの画面から送られたか */
export function isSameOrigin({ headers }: Request): boolean {
  const origin = headers.get('origin') ?? '';
  return URL.canParse(origin) && new URL(origin).host === headers.get('host');
}

/**
 * 別のサイトの画面から送られたか。ブラウザは、別のサイトへの POST に必ず Origin を付けるので、
 * 付いていないもの（ブラウザ以外）は、別のサイトとはみなさない
 */
export const isFromOtherSite = (request: Request) =>
  request.headers.has('origin') && !isSameOrigin(request);
