import type { GalleryMeResponse } from '../shared/schema.js';
import { AppError, jsonResponse, respond } from './errors.js';
import { isGalleryEnabled, readGallerySecret } from './gallery-config.js';
import { listMine, listPosts, readFace } from './gallery-list.js';
import { publish } from './gallery-post.js';
import { cheer, listCheered, report, uncheer, withdraw } from './gallery-reaction.js';
import { countHit, countRead } from './rate-limit.js';
import { newVisitorCookie, readVisitor, requireVisitorHash } from './visitor.js';

interface Context {
  request: Request;
  secret: string;
  search: string;
  /** 道の中の、句の番号など */
  params: Record<string, string>;
}

interface Route {
  method: 'GET' | 'POST' | 'DELETE';
  /** `/gallery-api/` の後ろの道 */
  path: RegExp;
  handle: (context: Context) => Promise<Response>;
  /** ギャラリーを止めている間も受け付ける */
  worksWhenStopped?: true;
}

const ID = '(?<id>[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})';
/** 句の番号の形でないものは、データベースに渡さず「ない句」とする */
const ANY_ID = '(?<id>[^/]+)';

const ROUTES: Route[] = [
  { method: 'GET', path: /^me$/, handle: describeMe },
  {
    method: 'GET',
    path: /^posts$/,
    // 隠した・消した句が長く残らないよう、短い間だけ控えさせる
    handle: async ({ search, secret }) =>
      cacheable(jsonResponse(await listPosts(search, secret)), 'max-age=0, s-maxage=10'),
  },
  {
    method: 'POST',
    path: /^posts$/,
    handle: async ({ request, secret }) => jsonResponse(await publish(request, secret)),
  },
  {
    method: 'GET',
    path: new RegExp(`^faces/${ID}\\.(?<signature>[\\w-]+)$`),
    handle: showFace,
  },
  { method: 'GET', path: /^mine$/, handle: showMine, worksWhenStopped: true },
  {
    method: 'DELETE',
    path: new RegExp(`^posts/${ANY_ID}$`),
    worksWhenStopped: true,
    handle: async (context) => {
      const author = requireVisitorHash(context.request, context.secret);
      countRead(context.request);
      return jsonResponse(await withdraw(postId(context), author));
    },
  },
  { method: 'POST', path: new RegExp(`^posts/${ANY_ID}/cheer$`), handle: react('cheer', cheer) },
  {
    method: 'DELETE',
    path: new RegExp(`^posts/${ANY_ID}/cheer$`),
    handle: react('cheer', uncheer),
  },
  { method: 'POST', path: new RegExp(`^posts/${ANY_ID}/report$`), handle: react('report', report) },
];

export function handleGallery(request: Request): Promise<Response> {
  return respond(async () => {
    const { pathname, search } = new URL(request.url);
    const path = pathname.replace(/^\/gallery-api\//, '');
    const candidates = ROUTES.filter((route) => route.path.test(path));
    if (candidates.length === 0) return new Response(null, { status: 404 });
    const route = candidates.find(({ method }) => method === request.method);
    if (!route) return new Response(null, { status: 405 });

    if (!isGalleryEnabled() && !route.worksWhenStopped) throw new AppError('gallery_disabled');
    if (request.method !== 'GET' && !isSameOrigin(request)) throw new AppError('wrong_origin');
    const secret = readGallerySecret();
    if (!secret) throw new AppError('not_ready');
    const params = route.path.exec(path)?.groups ?? {};
    return route.handle({ request, secret, search, params });
  });
}

/** 自分の状態を返す。利用者の印がなければ、データベースを読まずにここで渡す */
async function describeMe({ request, secret }: Context) {
  const reply = (cheered: string[]) => jsonResponse({ cheered } satisfies GalleryMeResponse);
  if (!readVisitor(request, secret)) {
    const response = reply([]);
    response.headers.set('set-cookie', newVisitorCookie(secret));
    return response;
  }
  countRead(request);
  return reply(await listCheered(requireVisitorHash(request, secret)));
}

async function showMine({ request, secret }: Context) {
  if (!readVisitor(request, secret)) return jsonResponse({ posts: [] });
  countRead(request);
  const author = requireVisitorHash(request, secret);
  return jsonResponse(await listMine(author, secret, isGalleryEnabled()));
}

async function showFace({ search, params, secret }: Context) {
  // 余分な指定で配信の控えをよけられないようにする
  if (search) throw new AppError('not_found');
  const face = await readFace(params.id!, params.signature!, secret);
  const headers = { 'content-type': 'image/jpeg', 'x-content-type-options': 'nosniff' };
  return cacheable(new Response(new Uint8Array(face), { headers }), 'max-age=300, s-maxage=300');
}

/** あっぱれや通報を、利用者の印と回数を確かめてから行う */
function react<T>(
  action: 'cheer' | 'report',
  change: (id: string, visitor: string) => Promise<T>,
): Route['handle'] {
  return async (context) => {
    const visitor = requireVisitorHash(context.request, context.secret);
    const id = postId(context);
    await countHit(action, context.request, context.secret);
    return jsonResponse(await change(id, visitor));
  };
}

function postId({ params }: Context): string {
  if (!new RegExp(`^${ID}$`).test(params.id!)) throw new AppError('not_found');
  return params.id!;
}

function cacheable(response: Response, policy: string) {
  response.headers.set('cache-control', `public, ${policy}`);
  return response;
}

/** 別のサイトの画面からは書き込ませない */
function isSameOrigin({ headers }: Request) {
  const origin = headers.get('origin') ?? '';
  return URL.canParse(origin) && new URL(origin).host === headers.get('host');
}
