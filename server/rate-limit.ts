import { query } from './db.js';
import { AppError } from './errors.js';
import { keyedHash } from './signed-token.js';

/** 接続元ごとの、10 分あたりの上限 */
const LIMITS = { post: 60 };

/** 上限に達していれば断る。ついでに、保存の期限が過ぎたものを片付ける */
export async function countHit(action: keyof typeof LIMITS, request: Request, secret: string) {
  // Vercel が付ける値。利用者が送った値は、Vercel が上書きする
  const source = request.headers.get('x-real-ip') ?? 'unknown';
  const counted = await query(
    `with old_hits as (
       delete from gallery_hits where hit_at < now() - interval '24 hours'
     ), old_removed as (
       delete from gallery_removed where removed_at < now() - interval '2 hours'
     )
     insert into gallery_hits (action, source_hash)
     select $1, $2 where (
       select count(*) from gallery_hits
       where action = $1 and source_hash = $2 and hit_at > now() - interval '10 minutes'
     ) < $3::int
     returning 1`,
    [action, keyedHash('source', source, secret), LIMITS[action]],
  );
  if (counted.length === 0) throw new AppError('busy');
}
