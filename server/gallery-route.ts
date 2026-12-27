import { AppError } from './errors.js';

export interface Context {
  request: Request;
  secret: string;
  search: string;
  /** 道の中の、句の番号など */
  params: Record<string, string>;
}

export interface Route {
  method: 'GET' | 'POST' | 'DELETE';
  /** `/gallery-api/` の後ろの道 */
  path: RegExp;
  handle: (context: Context) => Promise<Response>;
  /** ギャラリーを止めている間も受け付ける */
  worksWhenStopped?: true;
}

export const ID = '(?<id>[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})';
/** 句の番号の形でないものは、データベースに渡さず「ない句」とする */
export const ANY_ID = '(?<id>[^/]+)';

export function postId({ params }: Context): string {
  if (!new RegExp(`^${ID}$`).test(params.id!)) throw new AppError('not_found');
  return params.id!;
}

export const jpegResponse = (image: Buffer, cacheControl: string) =>
  new Response(new Uint8Array(image), {
    headers: {
      'content-type': 'image/jpeg',
      'x-content-type-options': 'nosniff',
      'cache-control': cacheControl,
    },
  });
