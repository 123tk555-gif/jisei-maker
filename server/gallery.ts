import { AppError, jsonResponse, respond } from './errors.js';
import { isGalleryEnabled, readGallerySecret } from './gallery-config.js';
import { publish } from './gallery-post.js';
import { newVisitorCookie, readVisitor } from './visitor.js';

type Handler = (request: Request, secret: string) => Promise<Response>;

/** `/gallery-api/` の後ろの道と、受け付ける操作 */
const ROUTES: Record<string, Partial<Record<string, Handler>>> = {
  me: { GET: describeMe },
  posts: { POST: async (request, secret) => jsonResponse(await publish(request, secret)) },
};

export function handleGallery(request: Request): Promise<Response> {
  return respond(async () => {
    const path = new URL(request.url).pathname.replace(/^\/gallery-api\//, '');
    const route = Object.hasOwn(ROUTES, path) ? ROUTES[path] : undefined;
    if (!route) return new Response(null, { status: 404 });
    const handler = route[request.method];
    if (!handler) return new Response(null, { status: 405 });

    if (!isGalleryEnabled()) throw new AppError('gallery_disabled');
    if (request.method !== 'GET' && !isSameOrigin(request)) throw new AppError('wrong_origin');
    const secret = readGallerySecret();
    if (!secret) throw new AppError('not_ready');
    return handler(request, secret);
  });
}

/** 自分の状態を返す。利用者の印がなければ、ここで渡す */
async function describeMe(request: Request, secret: string) {
  const response = jsonResponse({ cheered: [] });
  if (!readVisitor(request, secret)) {
    response.headers.set('set-cookie', newVisitorCookie(secret));
  }
  return response;
}

/** 別のサイトの画面からは書き込ませない */
function isSameOrigin({ headers }: Request) {
  const origin = headers.get('origin') ?? '';
  return URL.canParse(origin) && new URL(origin).host === headers.get('host');
}
