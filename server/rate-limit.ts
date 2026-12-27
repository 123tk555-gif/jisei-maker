import { query } from './db.js';
import { AppError } from './errors.js';
import { keyedHash } from './signed-token.js';

/** 接続元ごとの、10 分あたりの上限 */
const LIMITS = { post: 60, cheer: 600, report: 30, admin: 5 };
const READ_LIMIT = 300;
const WINDOW_MS = 10 * 60_000;
/** 覚えておく接続元の数。超えたら、初めから数え直す */
const MAX_SOURCES = 10_000;

/**
 * 上限に達していれば断る。ついでに、保存の期限が過ぎたものを片付ける。
 * 1 つの文で数えて入れると、同時に進むほかの依頼を見落とすので、先に入れてから別の文で数える
 */
export async function countHit(action: keyof typeof LIMITS, request: Request, secret: string) {
  const source = keyedHash('source', sourceOf(request), secret);
  const [hit] = await query<{ id: string }>(
    `with old_hits as (
       delete from gallery_hits where hit_at < now() - interval '24 hours'
     ), old_removed as (
       delete from gallery_removed where removed_at < now() - interval '2 hours'
     )
     insert into gallery_hits (action, source_hash) values ($1, $2) returning id::text`,
    [action, source],
  );
  // 断った回は残さない。残すと、待たずに試すたびに、待つ時間が延びてしまう
  const rejected = await query(
    `delete from gallery_hits where id = $1::bigint and (
       select count(*) from gallery_hits
       where action = $2 and source_hash = $3 and hit_at > now() - interval '10 minutes'
     ) > $4::int
     returning 1`,
    [hit!.id, action, source, LIMITS[action]],
  );
  if (rejected.length > 0) throw new AppError('busy');
}

/** この接続元の回数を、数えなかったことにする */
export const clearHits = (action: keyof typeof LIMITS, request: Request, secret: string) =>
  query('delete from gallery_hits where action = $1 and source_hash = $2', [
    action,
    keyedHash('source', sourceOf(request), secret),
  ]);

const reads = new Map<string, { count: number; resetAt: number }>();

/**
 * 控えさせずに読むものの上限。データベースを使わないよう、メモリーで数える。
 * サーバーが複数動くと、その分だけ緩くなる
 */
export function countRead(request: Request) {
  const now = Date.now();
  const source = sourceOf(request);
  let read = reads.get(source);
  if (!read || now >= read.resetAt) {
    if (reads.size >= MAX_SOURCES) reads.clear();
    read = { count: 0, resetAt: now + WINDOW_MS };
    reads.set(source, read);
  }
  if (++read.count > READ_LIMIT) throw new AppError('busy');
}

/** Vercel が付ける値。利用者が送った値は、Vercel が上書きする */
const sourceOf = (request: Request) => request.headers.get('x-real-ip') ?? 'unknown';
