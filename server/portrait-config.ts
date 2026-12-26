const SECRET_MIN_LENGTH = 32;

/** 顔を描く機能を動かしているか。初めは止めておき、発表や試すときだけ動かす */
export const isPortraitEnabled = () => process.env.PORTRAIT_ENABLED === 'true';

/** 引換券の署名の鍵。使えない鍵なら、記録に残して null を返す */
export function readTokenSecret(): string | null {
  const secret = process.env.PORTRAIT_TOKEN_SECRET ?? '';
  if (secret.length >= SECRET_MIN_LENGTH) return secret;
  console.error(`引換券の署名の鍵がないか、${SECRET_MIN_LENGTH} 文字より短いです`);
  return null;
}
