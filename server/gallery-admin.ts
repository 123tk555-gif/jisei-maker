import type { AdminListResponse, AdminView } from '../shared/schema.js';
import { enter, LEAVE_COOKIE, requireAdmin } from './admin-session.js';
import { query } from './db.js';
import { AppError, jsonResponse } from './errors.js';
import { POST_COLUMNS, toPost, type PostRow } from './gallery-list.js';
import { ANY_ID, jpegResponse, postId, type Context, type Route } from './gallery-route.js';

const PAGE_SIZE = 20;

const VIEWS: Record<AdminView, string> = {
  flagged: `where status = 'hidden' or reports > 0 order by reports desc, "createdAt" desc, id`,
  all: 'order by "createdAt" desc, id',
};

/** 句を変え、同じ文の中で操作を記録する。$1 は句の番号。変えた句の番号は changed に入れる */
const ACTIONS = {
  hide: `with changed as (
    update gallery_posts set status = 'hidden' where id = $1 returning id
  )`,
  // 前に通報した人が 2 回目を送れないよう、通報は消さずに、数えないものにする
  restore: `with changed as (
    update gallery_posts set status = 'visible', restored = true where id = $1 returning id
  ), cleared as (
    update gallery_reports set cleared = true where post_id in (select id from changed)
  )`,
  // 載せ直しを断るために、番号だけを残す
  remove: `with changed as (
    delete from gallery_posts where id = $1 returning id
  ), removed as (
    insert into gallery_removed (id) select id from changed
    on conflict (id) do update set removed_at = now()
  )`,
};

/** 管理者だけに許す道にする。ギャラリーを止めている間も使える */
const adminOnly = (
  method: Route['method'],
  path: string,
  handle: (context: Context) => Promise<Response>,
): Route => ({
  method,
  path: new RegExp(`^admin/${path}$`),
  worksWhenStopped: true,
  handle: async (context) => {
    requireAdmin(context.request, context.secret);
    return handle(context);
  },
});

const act = (action: keyof typeof ACTIONS) => async (context: Context) => {
  const recorded = await query(
    `${ACTIONS[action]}
     insert into gallery_admin_log (action, post_id) select $2, id from changed returning post_id`,
    [postId(context), action],
  );
  if (recorded.length === 0) throw new AppError('not_found');
  return jsonResponse({ done: true });
};

export const ADMIN_ROUTES: Route[] = [
  {
    method: 'POST',
    path: /^admin\/session$/,
    worksWhenStopped: true,
    handle: async ({ request, secret }) => withCookie(await enter(request, secret)),
  },
  {
    method: 'DELETE',
    path: /^admin\/session$/,
    worksWhenStopped: true,
    handle: async () => withCookie(LEAVE_COOKIE),
  },
  adminOnly('GET', 'posts', async ({ search, secret }) =>
    jsonResponse(await listForAdmin(search, secret)),
  ),
  adminOnly('GET', `faces/${ANY_ID}`, showFace),
  adminOnly('POST', `posts/${ANY_ID}/hide`, act('hide')),
  adminOnly('POST', `posts/${ANY_ID}/restore`, act('restore')),
  adminOnly('DELETE', `posts/${ANY_ID}`, act('remove')),
];

function withCookie(cookie: string) {
  const response = jsonResponse({ done: true });
  response.headers.set('set-cookie', cookie);
  return response;
}

async function listForAdmin(search: string, secret: string): Promise<AdminListResponse> {
  const match = /^\?view=(flagged|all)&page=([1-9]\d{0,2})$/.exec(search);
  if (!match) throw new AppError('invalid_query');
  const rows = await query<PostRow & { reports: number; restored: boolean }>(
    `select * from (
       select ${POST_COLUMNS}, restored,
         (select count(*)::int from gallery_reports
          where post_id = gallery_posts.id and not cleared) as reports
       from gallery_posts
     ) posts ${VIEWS[match[1] as AdminView]} limit $1::int offset $2::int`,
    [PAGE_SIZE + 1, (Number(match[2]) - 1) * PAGE_SIZE],
  );
  const posts = rows.slice(0, PAGE_SIZE).map((row) => {
    const { id, status, reports, restored } = row;
    const faceUrl = row.hasFace ? `/gallery-api/admin/faces/${id}` : null;
    return { ...toPost(row, secret), faceUrl, status, reports, restored };
  });
  return { posts, hasMore: rows.length > PAGE_SIZE };
}

/** 隠れた句の顔も見せるので、控えさせない */
async function showFace(context: Context) {
  const [row] = await query<{ face: string }>(
    `select encode(face, 'base64') as face from gallery_posts where id = $1 and face is not null`,
    [postId(context)],
  );
  if (!row) throw new AppError('not_found');
  return jpegResponse(Buffer.from(row.face, 'base64'), 'no-store');
}
