import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { AppError } from './errors.js';
import { keyedHash, openToken, signToken } from './signed-token.js';

const COOKIE_NAME = 'visitor';
const MAX_AGE_SECONDS = 180 * 24 * 60 * 60;

/** 利用者の印（ブラウザごとの、でたらめな番号）を読む。ないか、作りものなら null を返す */
export function readVisitor(request: Request, secret: string): string | null {
  const cookies = (request.headers.get('cookie') ?? '').split(';').map((cookie) => cookie.trim());
  const token = cookies.find((cookie) => cookie.startsWith(`${COOKIE_NAME}=`));
  if (!token) return null;
  const visitor = z
    .uuid()
    .safeParse(openToken('visitor', token.slice(COOKIE_NAME.length + 1), secret));
  return visitor.success ? visitor.data : null;
}

/** 利用者の印を、保存するときの形で読む。なければ断る */
export function requireVisitorHash(request: Request, secret: string): string {
  const visitor = readVisitor(request, secret);
  if (!visitor) throw new AppError('no_visitor');
  return hashVisitor(visitor, secret);
}

/** 新しい利用者の印を渡す Set-Cookie の値 */
export function newVisitorCookie(secret: string): string {
  const token = signToken('visitor', randomUUID(), secret);
  return `${COOKIE_NAME}=${token}; Max-Age=${MAX_AGE_SECONDS}; Path=/; HttpOnly; Secure; SameSite=Lax`;
}

/** 保存するときの形。もとの印には戻せない */
export const hashVisitor = (visitor: string, secret: string) =>
  keyedHash('visitor', visitor, secret);
