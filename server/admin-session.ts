import { z } from 'zod';
import { readCookie } from './cookie.js';
import { AppError } from './errors.js';
import { clearHits, countHit } from './rate-limit.js';
import { isSameText, keyedHash, openToken, readSecret, signToken } from './signed-token.js';

const COOKIE_NAME = 'admin';
const LIFETIME_SECONDS = 12 * 60 * 60;
const ATTRIBUTES = 'Path=/gallery-api/admin; HttpOnly; Secure; SameSite=Strict';

const sessionSchema = z.object({ expiresAt: z.number() });

function readPassword(): string {
  const password = readSecret('GALLERY_ADMIN_PASSWORD', 16);
  if (!password) throw new AppError('not_ready');
  return password;
}

/** Cookie の署名の鍵。合言葉からも作るので、合言葉を変えると前の Cookie は使えなくなる */
const sessionKey = (secret: string) => keyedHash('admin-key', readPassword(), secret);

/** 合言葉を確かめ、入ったしるしの Set-Cookie の値を返す。間違いは接続元ごとに数える */
export async function enter(request: Request, secret: string): Promise<string> {
  const key = sessionKey(secret);
  const body = (await request.json().catch(() => null)) as { password?: unknown } | null;
  // 同時に送っても上限を超えて試せないよう、先に数え、合っていたら取り消す
  await countHit('admin', request, secret);
  const password = body?.password;
  const isCorrect =
    typeof password === 'string' && isSameText(keyedHash('admin-key', password, secret), key);
  if (!isCorrect) throw new AppError('wrong_password');
  await clearHits('admin', request, secret);

  const token = signToken('admin', { expiresAt: Date.now() + LIFETIME_SECONDS * 1000 }, key);
  return `${COOKIE_NAME}=${token}; Max-Age=${LIFETIME_SECONDS}; ${ATTRIBUTES}`;
}

/** 出るときの Set-Cookie の値 */
export const LEAVE_COOKIE = `${COOKIE_NAME}=; Max-Age=0; ${ATTRIBUTES}`;

/** 管理者として入っていなければ断る */
export function requireAdmin(request: Request, secret: string) {
  const token = readCookie(request, COOKIE_NAME) ?? '';
  const session = sessionSchema.safeParse(openToken('admin', token, sessionKey(secret)));
  if (!session.success || Date.now() >= session.data.expiresAt) {
    throw new AppError('admin_required');
  }
}
