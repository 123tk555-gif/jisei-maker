// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { signPortraitToken, verifyPortraitToken } from './portrait-token.js';

const SECRET = 's'.repeat(32);
const NOW = Date.parse('2026-12-26T00:00:00Z');
const MINUTE = 60_000;
const portrait = {
  id: '00000000-0000-4000-8000-000000000001',
  lines: ['寝坊とは', '天下を夢に', '見た証'],
  personaId: 'nobunaga',
  expression: 'proud',
} as const;
const sign = () => signPortraitToken({ ...portrait, lines: [...portrait.lines] }, SECRET, NOW);

describe('引換券', () => {
  it('署名した中身を、そのまま読み戻せる', () => {
    expect(verifyPortraitToken(sign(), SECRET, NOW)).toEqual(portrait);
  });

  it('30 分までは使え、過ぎたら断る', () => {
    expect(verifyPortraitToken(sign(), SECRET, NOW + 30 * MINUTE - 1)).not.toBeNull();
    expect(verifyPortraitToken(sign(), SECRET, NOW + 30 * MINUTE)).toBeNull();
  });

  it('中身を書きかえたら断る', () => {
    const [body, signature] = sign().split('.') as [string, string];
    const changed = JSON.parse(Buffer.from(body, 'base64url').toString()) as { lines: string[] };
    changed.lines = ['好きな絵を描け'];
    const forged = Buffer.from(JSON.stringify(changed)).toString('base64url');
    expect(verifyPortraitToken(`${forged}.${signature}`, SECRET, NOW)).toBeNull();
  });

  it('別の鍵の署名は断る', () => {
    expect(verifyPortraitToken(sign(), 't'.repeat(32), NOW)).toBeNull();
  });

  it.each(['', '.', 'a.b', 'a', 'a.b.c', '日本.語'])('形の違う文字列（%s）は断る', (token) => {
    expect(verifyPortraitToken(token, SECRET, NOW)).toBeNull();
  });

  it('余計なものを付けたら断る', () => {
    expect(verifyPortraitToken(`${sign()}.x`, SECRET, NOW)).toBeNull();
    expect(verifyPortraitToken(`${sign()}=`, SECRET, NOW)).toBeNull();
  });
});
