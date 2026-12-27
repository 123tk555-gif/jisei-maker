import sharp from 'sharp';
import {
  galleryPostRequestSchema,
  type GalleryPostRequest,
  type GalleryPostResponse,
} from '../shared/schema.js';
import { query } from './db.js';
import { AppError } from './errors.js';
import { hasForbiddenWord } from './forbidden-words.js';
import { isFaceOf, isWorryOf, verifyKuToken, type GalleryKu } from './gallery-token.js';
import { countHit } from './rate-limit.js';
import { requireVisitorHash } from './visitor.js';

const FACE_WIDTH = 480;

/** 句をギャラリーに載せる。すでに載っていれば変えずに、今の状態を返す */
export async function publish(request: Request, secret: string): Promise<GalleryPostResponse> {
  const author = requireVisitorHash(request, secret);
  const body = galleryPostRequestSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) throw new AppError('invalid_post');

  const { galleryToken, nickname, worry } = body.data;
  const ku = verifyKuToken(galleryToken, secret);
  if (!ku) throw new AppError('invalid_gallery_token');
  if (worry && !isWorryOf(ku, worry, secret)) throw new AppError('invalid_gallery_token');
  const face = readFace(ku, body.data.face, secret);
  if (hasForbiddenWord([...ku.lines, nickname ?? '', worry ?? ''])) {
    throw new AppError('forbidden_word');
  }

  await countHit('post', request, secret);
  const inserted = await query(
    `insert into gallery_posts
       (id, lines, persona_id, expression, nickname, worry, face, author_hash)
     select $1::uuid, $2, $3, $4, $5, $6, decode($7::text, 'base64'), $8
     where not exists (select 1 from gallery_removed where id = $1::uuid)
     on conflict (id) do nothing
     returning id`,
    [
      ku.id,
      ku.lines.join('\n'),
      ku.personaId,
      ku.expression,
      nickname ?? null,
      worry ?? null,
      face && (await shrink(face)),
      author,
    ],
  );
  if (inserted.length > 0) {
    // 載せるのと取り下げが重なると、上の文が取り下げを見落とすことがあるので、確かめ直す
    const withdrawn = await query(
      `delete from gallery_posts
       where id = $1 and exists (select 1 from gallery_removed where id = $1)
       returning id`,
      [ku.id],
    );
    if (withdrawn.length > 0) throw new AppError('invalid_gallery_token');
    return { id: ku.id, status: 'visible', isNew: true };
  }

  const [existing] = await query<Pick<GalleryPostResponse, 'status'>>(
    'select status from gallery_posts where id = $1',
    [ku.id],
  );
  // 取り下げた・消した句
  if (!existing) throw new AppError('invalid_gallery_token');
  return { id: ku.id, status: existing.status, isNew: false };
}

function readFace(ku: GalleryKu, face: GalleryPostRequest['face'], secret: string): Buffer | null {
  if (!face) return null;
  const image = Buffer.from(face.data, 'base64');
  if (!isFaceOf(ku, face.token, image, secret)) throw new AppError('invalid_gallery_token');
  return image;
}

/** 一覧で見せる大きさに縮め、base64 にする */
const shrink = async (image: Buffer) =>
  (await sharp(image).resize({ width: FACE_WIDTH }).jpeg({ quality: 80 }).toBuffer()).toString(
    'base64',
  );
