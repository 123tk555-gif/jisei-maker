import type { GalleryCheerResponse } from '../shared/schema.js';
import { query } from './db.js';
import { AppError } from './errors.js';

/** この数の通報で、管理者が見るまで自動で隠す */
const REPORTS_TO_HIDE = 3;

/** 自分があっぱれを送った句の番号 */
export async function listCheered(visitor: string): Promise<string[]> {
  const rows = await query<{ id: string }>(
    'select post_id as id from gallery_cheers where visitor_hash = $1',
    [visitor],
  );
  return rows.map(({ id }) => id);
}

/** あっぱれを送る。済んでいれば、今の状態を返す */
export async function cheer(id: string, visitor: string): Promise<GalleryCheerResponse> {
  await query(
    `insert into gallery_cheers (post_id, visitor_hash)
     select id, $2 from gallery_posts where id = $1 and status = 'visible'
     on conflict do nothing`,
    [id, visitor],
  );
  return { cheered: true, cheers: await countCheers(id) };
}

/** あっぱれを取り消す */
export async function uncheer(id: string, visitor: string): Promise<GalleryCheerResponse> {
  await query('delete from gallery_cheers where post_id = $1 and visitor_hash = $2', [id, visitor]);
  return { cheered: false, cheers: await countCheers(id) };
}

async function countCheers(id: string): Promise<number> {
  const [row] = await query<{ cheers: number }>(
    `select (select count(*)::int from gallery_cheers where post_id = $1) as cheers
     from gallery_posts where id = $1 and status = 'visible'`,
    [id],
  );
  if (!row) throw new AppError('not_found');
  return row.cheers;
}

/** 通報を受け付け、たまったら隠す。隠れた句でも、済んだ通報はエラーにしない */
export async function report(id: string, visitor: string): Promise<{ reported: true }> {
  await query(
    `insert into gallery_reports (post_id, visitor_hash)
     select id, $2 from gallery_posts where id = $1 and status = 'visible'
     on conflict do nothing`,
    [id, visitor],
  );
  await query(
    `update gallery_posts set status = 'hidden'
     where id = $1 and status = 'visible' and not restored
       and (select count(*) from gallery_reports where post_id = $1 and not cleared) >= $2::int`,
    [id, REPORTS_TO_HIDE],
  );
  const reported = await query(
    'select 1 from gallery_reports where post_id = $1 and visitor_hash = $2',
    [id, visitor],
  );
  if (reported.length === 0) throw new AppError('not_found');
  return { reported: true };
}

/** 自分の句を中身ごと消し、載せ直しを断るために番号だけを残す */
export async function withdraw(id: string, author: string): Promise<{ withdrawn: true }> {
  const removed = await query(
    `with deleted as (
       delete from gallery_posts where id = $1 and author_hash = $2 returning id
     )
     insert into gallery_removed (id) select id from deleted
     on conflict (id) do update set removed_at = now()
     returning id`,
    [id, author],
  );
  if (removed.length === 0) throw new AppError('not_found');
  return { withdrawn: true };
}
