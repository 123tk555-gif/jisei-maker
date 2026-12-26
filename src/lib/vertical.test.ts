import { describe, expect, it, vi } from 'vitest';
import { toVerticalGlyphs } from './vertical';

describe('縦書きの字の並べ方', () => {
  it('ふつうの字は、向きも位置も変えない', () => {
    expect(toVerticalGlyphs('夢の跡')).toEqual(
      ['夢', 'の', '跡'].map((char) => ({ char, isRotated: false, dx: 0, dy: 0 })),
    );
  });

  it.each([...'ー〜～…‥⋯―—─━−‐⸺－（）「」『』“”‘’'])('%s は横に倒す', (char) => {
    expect(toVerticalGlyphs(char)).toEqual([{ char, isRotated: true, dx: 0, dy: 0 }]);
  });

  it.each(['、', '。'])('%s は、ます目の右上に寄せる', (char) => {
    const [glyph] = toVerticalGlyphs(char);
    expect(glyph!.isRotated).toBe(false);
    expect(glyph!.dx).toBeGreaterThan(0.5);
    expect(glyph!.dy).toBeLessThan(-0.5);
  });

  it.each([...'っゃゅょぁッャュョァ'])('小さい字の %s は、少し右上に寄せる', (char) => {
    const [glyph] = toVerticalGlyphs(char);
    expect(glyph!.dx).toBeGreaterThan(0);
    expect(glyph!.dx).toBeLessThan(0.3);
    expect(glyph!.dy).toBeLessThan(0);
  });

  it('半角の英数字は、全角にして 1 字ずつ立てる', () => {
    expect(toVerticalGlyphs('A3!').map(({ char }) => char)).toEqual(['Ａ', '３', '！']);
  });

  it('半角の横棒やかっこも、全角と同じように倒す', () => {
    expect(toVerticalGlyphs('-(').map(({ isRotated }) => isRotated)).toEqual([true, true]);
  });

  it('半角のカタカナとかっこは、全角に直す', () => {
    const glyphs = toVerticalGlyphs('｢ﾗｰﾒﾝｶﾞ｣');
    expect(glyphs.map(({ char }) => char).join('')).toBe('「ラーメンガ」');
    expect(glyphs.map(({ isRotated }) => isRotated)).toEqual([
      true,
      false,
      true,
      false,
      false,
      false,
      true,
    ]);
  });

  it('字を分ける機能がない古いブラウザでも、1 字ずつ並べる', async () => {
    vi.stubGlobal('Intl', { ...Intl, Segmenter: undefined });
    vi.resetModules();
    try {
      const old = await import('./vertical');
      expect(old.toVerticalGlyphs('夢か\u3099').map(({ char }) => char)).toEqual(['夢', 'が']);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('絵文字や、組み合わせてできた字を分けない', () => {
    expect(toVerticalGlyphs('👨‍👩‍👧か\u3099').map(({ char }) => char)).toEqual(['👨‍👩‍👧', 'が']);
  });
});
