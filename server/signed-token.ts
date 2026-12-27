import { createHmac, timingSafeEqual } from 'node:crypto';

const SECRET_MIN_LENGTH = 32;

/** 署名の用途。違う用途の券を、取り違えて使えないようにする */
export type Purpose =
  'portrait' | 'gallery-ku' | 'gallery-face' | 'visitor' | 'worry' | 'source' | 'face-url';

/** 環境変数から署名の鍵を読む。使えない鍵なら、記録に残して null を返す */
export function readSecret(name: 'PORTRAIT_TOKEN_SECRET' | 'GALLERY_SECRET'): string | null {
  const secret = process.env[name] ?? '';
  if (secret.length >= SECRET_MIN_LENGTH) return secret;
  console.error(`${name} がないか、${SECRET_MIN_LENGTH} 文字より短いです`);
  return null;
}

/** 用途を分けた、鍵つきのハッシュ */
export const keyedHash = (purpose: Purpose, text: string, secret: string) =>
  createHmac('sha256', secret).update(`${purpose}:${text}`).digest('base64url');

export function isSameText(actual: string, expected: string): boolean {
  const [a, b] = [Buffer.from(actual), Buffer.from(expected)];
  return a.length === b.length && timingSafeEqual(a, b);
}

/** 署名だけで、暗号にはしない。利用者が入れた出来事は入れないこと */
export function signToken(purpose: Purpose, payload: object | string, secret: string): string {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${body}.${keyedHash(purpose, body, secret)}`;
}

/** 署名が正しければ中身を返し、違えば null を返す */
export function openToken(purpose: Purpose, token: string, secret: string): unknown {
  const [body, signature, ...rest] = token.split('.');
  if (!body || !signature || rest.length > 0) return null;
  if (!isSameText(signature, keyedHash(purpose, body, secret))) return null;
  return JSON.parse(Buffer.from(body, 'base64url').toString());
}
