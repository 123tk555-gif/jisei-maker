import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { kuFields } from '../shared/schema.js';

/** 回数の上限の区切り（10 分）を待ってからでも、描き直しに間に合う長さ */
const LIFETIME_MS = 30 * 60_000;

const portraitSchema = z.object(kuFields);
export type Portrait = z.infer<typeof portraitSchema>;

const payloadSchema = portraitSchema.extend({ expiresAt: z.number() });

/** 署名だけで、暗号にはしない。利用者が入れた出来事は入れないこと */
export function signPortraitToken(portrait: Portrait, secret: string, now = Date.now()): string {
  const payload = { ...portrait, expiresAt: now + LIFETIME_MS };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${body}.${sign(body, secret)}`;
}

/** 署名と期限が正しければ中身を返し、違えば null を返す */
export function verifyPortraitToken(
  token: string,
  secret: string,
  now = Date.now(),
): Portrait | null {
  const [body, signature, ...rest] = token.split('.');
  if (!body || !signature || rest.length > 0) return null;
  const expected = Buffer.from(sign(body, secret));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;

  const { expiresAt, ...portrait } = payloadSchema.parse(
    JSON.parse(Buffer.from(body, 'base64url').toString()),
  );
  return now < expiresAt ? portrait : null;
}

const sign = (body: string, secret: string) =>
  createHmac('sha256', secret).update(body).digest('base64url');
