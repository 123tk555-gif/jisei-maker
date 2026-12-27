import type {
  GalleryListResponse,
  GalleryMineResponse,
  GalleryPost,
  GallerySort,
  GalleryStatus,
} from '../shared/schema.js';
import { query } from './db.js';
import { AppError } from './errors.js';
import { isSameText, keyedHash } from './signed-token.js';

const PAGE_SIZE = 20;
const MAX_PAGE = 25;
/** 「自分が載せた句」で見せる数 */
const MINE_MAX_COUNT = 100;

const ORDERS: Record<GallerySort, string> = {
  new: 'created_at desc, id',
  cheers: 'cheers desc, created_at desc, id',
};

/** 顔の中身は重いので、あるかどうかだけを読む */
const COLUMNS = `
  id, lines, persona_id as "personaId", expression, nickname, worry, status,
  (extract(epoch from created_at) * 1000)::float8 as "createdAt",
  (select count(*)::int from gallery_cheers where post_id = gallery_posts.id) as cheers,
  face is not null as "hasFace"`;

type Row = Omit<GalleryPost, 'lines' | 'faceUrl'> & {
  lines: string;
  hasFace: boolean;
  status: GalleryStatus;
};

function toPost(row: Row, secret: string): GalleryPost {
  const { id, personaId, expression, nickname, worry, createdAt, cheers } = row;
  return {
    id,
    lines: row.lines.split('\n'),
    personaId,
    expression,
    nickname,
    worry,
    createdAt,
    cheers,
    faceUrl: row.hasFace ? `/gallery-api/faces/${id}.${signFaceUrl(id, secret)}` : null,
  };
}

const signFaceUrl = (id: string, secret: string) => keyedHash('face-url', id, secret);

/**
 * 一覧を返す。指定は決めた形だけを受け付ける。
 * 余分な指定で配信の控えをよけ、データベースを読み続けることを防ぐため
 */
export async function listPosts(search: string, secret: string): Promise<GalleryListResponse> {
  const match = /^\?sort=(new|cheers)&page=([1-9]\d?)$/.exec(search);
  const page = Number(match?.[2]);
  if (!match || page > MAX_PAGE) throw new AppError('invalid_query');

  const rows = await query<Row>(
    `select ${COLUMNS} from gallery_posts where status = 'visible'
     order by ${ORDERS[match[1] as GallerySort]} limit $1::int offset $2::int`,
    [PAGE_SIZE + 1, (page - 1) * PAGE_SIZE],
  );
  const posts = rows.slice(0, PAGE_SIZE).map((row) => toPost(row, secret));
  return { posts, hasMore: rows.length > PAGE_SIZE && page < MAX_PAGE };
}

/** 自分が載せた句を、隠れたものも含めて返す。見られない顔の URL は付けない */
export async function listMine(
  author: string,
  secret: string,
  canSeeFaces: boolean,
): Promise<GalleryMineResponse> {
  const rows = await query<Row>(
    `select ${COLUMNS} from gallery_posts where author_hash = $1
     order by created_at desc, id limit $2::int`,
    [author, MINE_MAX_COUNT],
  );
  const posts = rows.map((row) => {
    const hasFace = row.hasFace && canSeeFaces && row.status === 'visible';
    return { ...toPost({ ...row, hasFace }, secret), status: row.status };
  });
  return { posts };
}

/** 見えている句の顔を返す */
export async function readFace(id: string, signature: string, secret: string): Promise<Buffer> {
  if (!isSameText(signature, signFaceUrl(id, secret))) throw new AppError('not_found');
  const [row] = await query<{ face: string }>(
    `select encode(face, 'base64') as face from gallery_posts
     where id = $1 and status = 'visible' and face is not null`,
    [id],
  );
  if (!row) throw new AppError('not_found');
  return Buffer.from(row.face, 'base64');
}
