import { createHmac, timingSafeEqual } from 'node:crypto';

type SecretName = 'PORTRAIT_TOKEN_SECRET' | 'GALLERY_SECRET' | 'GALLERY_ADMIN_PASSWORD';

/** 署名の用途。違う用途の券を、取り違えて使えないようにする */
export type Purpose =
  | 'portrait'
  | 'gallery-ku'
  | 'gallery-face'
  | 'visitor'
  | 'worry'
  | 'source'
  | 'face-url'
  | 'admin'
  | 'admin-key';

/** 環境変数から、署名の鍵や合言葉を読む。使えない鍵なら、記録に残して null を返す */
export function readSecret(name: SecretName, minLength = 32): string | null {
  const secret = process.env[name] ?? '';
  if (secret.length >= minLength) return secret;
  console.error(`${name} がないか、${minLength} 文字より短いです`);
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
