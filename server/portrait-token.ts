import { z } from 'zod';
import { kuFields } from '../shared/schema.js';
import { openToken, signToken } from './signed-token.js';

/** 回数の上限の区切り（10 分）を待ってからでも、描き直しに間に合う長さ */
const LIFETIME_MS = 30 * 60_000;

/** id は句ごとの番号。描いた顔を、どの句のものか確かめるのに使う */
const portraitSchema = z.object({ id: z.uuid(), ...kuFields });
export type Portrait = z.infer<typeof portraitSchema>;

const payloadSchema = portraitSchema.extend({ expiresAt: z.number() });

export const signPortraitToken = (portrait: Portrait, secret: string, now = Date.now()) =>
  signToken('portrait', { ...portrait, expiresAt: now + LIFETIME_MS }, secret);

/** 署名と期限が正しければ中身を返し、違えば null を返す */
export function verifyPortraitToken(
  token: string,
  secret: string,
  now = Date.now(),
): Portrait | null {
  const payload = payloadSchema.safeParse(openToken('portrait', token, secret));
  if (!payload.success) return null;
  const { expiresAt, ...portrait } = payload.data;
  return now < expiresAt ? portrait : null;
}
