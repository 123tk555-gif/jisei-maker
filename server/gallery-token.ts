import { createHash } from 'node:crypto';
import { z } from 'zod';
import { kuFields } from '../shared/schema.js';
import { isGalleryEnabled, readGallerySecret } from './gallery-config.js';
import type { Portrait } from './portrait-token.js';
import { isSameText, keyedHash, openToken, signToken } from './signed-token.js';

/** 句ができてから、載せられる長さ */
const LIFETIME_MS = 2 * 60 * 60_000;

const kuSchema = z.object({
  id: z.uuid(),
  ...kuFields,
  /** 出来事の照合用の値。出来事そのものは入れない */
  worryHash: z.string(),
  expiresAt: z.number(),
});
export type GalleryKu = z.infer<typeof kuSchema>;

const faceSchema = z.object({ id: z.uuid(), imageHash: z.string() });

const hashWorry = (id: string, worry: string, secret: string) =>
  keyedHash('worry', `${id}:${worry}`, secret);
const hashImage = (image: Buffer) => createHash('sha256').update(image).digest('base64url');

/** 載せられないときは null にし、句と顔だけでも見せられるようにする */
const issue = (sign: (secret: string) => string): string | null => {
  const secret = isGalleryEnabled() ? readGallerySecret() : null;
  return secret && sign(secret);
};

/** 句の掲載券 */
export const issueKuToken = (ku: Portrait, worry: string) =>
  issue((secret) => {
    const worryHash = hashWorry(ku.id, worry, secret);
    return signToken(
      'gallery-ku',
      { ...ku, worryHash, expiresAt: Date.now() + LIFETIME_MS },
      secret,
    );
  });

/** 顔の掲載券。期限は、一緒に送る句の掲載券で確かめる */
export const issueFaceToken = (id: string, image: Buffer) =>
  issue((secret) => signToken('gallery-face', { id, imageHash: hashImage(image) }, secret));

export function verifyKuToken(token: string, secret: string): GalleryKu | null {
  const ku = kuSchema.safeParse(openToken('gallery-ku', token, secret));
  return ku.success && Date.now() < ku.data.expiresAt ? ku.data : null;
}

/** この句のもとになった出来事か */
export const isWorryOf = (ku: GalleryKu, worry: string, secret: string) =>
  isSameText(hashWorry(ku.id, worry, secret), ku.worryHash);

/** サーバーがこの句のために描いた絵か */
export function isFaceOf(ku: GalleryKu, token: string, image: Buffer, secret: string): boolean {
  const face = faceSchema.safeParse(openToken('gallery-face', token, secret));
  return (
    face.success && face.data.id === ku.id && isSameText(hashImage(image), face.data.imageHash)
  );
}
