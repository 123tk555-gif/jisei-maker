import { describe, expect, it } from 'vitest';
import type { PersonaId } from '../../shared/personas';
import { drawScroll, SCROLL_HEIGHT, SCROLL_WIDTH, scrollText } from './scroll';

/** 字と絵が、どこに描かれたかだけを覚える */
function createContext() {
  const texts: { text: string; x: number; y: number; font: string }[] = [];
  const images: unknown[][] = [];
  const stack: { x: number; y: number }[] = [];
  let origin = { x: 0, y: 0 };
  const own: Record<string, unknown> = {
    font: '',
    save: () => stack.push({ ...origin }),
    restore: () => (origin = stack.pop()!),
    translate: (x: number, y: number) => (origin = { x: origin.x + x, y: origin.y + y }),
    fillText: (text: string, x: number, y: number) =>
      texts.push({ text, x: origin.x + x, y: origin.y + y, font: String(own.font) }),
    drawImage: (...args: unknown[]) => images.push(args),
    createLinearGradient: () => ({ addColorStop: () => {} }),
  };
  const context = new Proxy(own, {
    get: (target, key: string) => (key in target ? target[key] : () => {}),
  }) as unknown as CanvasRenderingContext2D;
  return { context, texts, images };
}

const verse = { personaId: 'nobunaga' as const, lines: ['寝坊とは', '天下を夢に', '見た証'] };
const face = { width: 864, height: 1152 } as HTMLImageElement;
const DISCLAIMER = 'AI が作った創作です。実在の人物の発言ではありません。';

it.each([
  ['hideyoshi', '豊臣秀吉（風）', '秀吉印'],
  ['saigo', '西郷隆盛（風）', '西郷印'],
  ['hokusai', '葛飾北斎（風）', '北斎印'],
  ['murasaki', '紫式部（風）', '式部印'],
  ['sei', '清少納言（風）', '納言印'],
] as [PersonaId, string, string][])('%s の名前と落款を描く', (personaId, name, seal) => {
  const { context, texts } = createContext();
  drawScroll(context, { ...verse, personaId, face });
  const all = texts.map(({ text }) => text).join('');
  expect(all).toContain(name);
  expect(all).toContain(seal);
});

describe.each([
  ['顔あり', face],
  ['顔なし', null],
])('掛け軸（%s）', (_, image) => {
  it('句、人物の名前、落款、創作の表示をすべて描く', () => {
    const { context, texts } = createContext();
    drawScroll(context, { ...verse, face: image });
    const all = texts.map(({ text }) => text).join('');
    expect(all).toContain(verse.lines.join(''));
    expect(all).toContain('織田信長（風）');
    expect(all).toContain('信長印');
    expect(texts.map(({ text }) => text)).toContain(DISCLAIMER);
  });

  it('行は右から左へ、字は上から下へ並べる', () => {
    const { context, texts } = createContext();
    drawScroll(context, { ...verse, face: image });
    const at = (text: string) => texts.find((entry) => entry.text === text)!;
    expect(at('天').x).toBeLessThan(at('寝').x);
    expect(at('見').x).toBeLessThan(at('天').x);
    expect(at('坊').x).toBe(at('寝').x);
    expect(at('坊').y).toBeGreaterThan(at('寝').y);
  });

  it('いちばん長い句（4 行・各 12 文字）でも、はみ出さず重ならない', () => {
    const { context, texts } = createContext();
    drawScroll(context, { ...verse, lines: Array(4).fill('夢'.repeat(12)), face: image });
    const glyphs = texts.filter(({ text }) => text === '夢');
    expect(glyphs).toHaveLength(48);
    const size = Number(/([\d.]+)px/.exec(glyphs[0]!.font)![1]);
    expect(size).toBeGreaterThan(60);
    const xs = [...new Set(glyphs.map(({ x }) => x))];
    expect(xs).toHaveLength(4);
    expect(Math.min(...xs) - size / 2).toBeGreaterThan(SCROLL_WIDTH * 0.06);
    expect(Math.max(...xs) + size / 2).toBeLessThan(SCROLL_WIDTH * 0.94);
    expect(xs[0]! - xs[1]!).toBeGreaterThan(size);
    // 名前は句の左、落款は句の下に置く
    const name = texts.find(({ text }) => text === '織')!;
    expect(name.x + parseFloat(name.font) / 2).toBeLessThan(Math.min(...xs) - size / 2);
    const seal = texts.find(({ text }) => text === '印')!;
    expect(Math.max(...glyphs.map(({ y }) => y)) + size / 2).toBeLessThan(seal.y - 100);
  });

  it('正方形に切り取られても、句と名前と落款が残る', () => {
    const { context, texts } = createContext();
    drawScroll(context, { ...verse, lines: Array(4).fill('夢'.repeat(12)), face: image });
    const cut = (SCROLL_HEIGHT - SCROLL_WIDTH) / 2;
    for (const { text, y, font } of texts.filter((entry) => entry.text !== DISCLAIMER)) {
      const half = parseFloat(font) / 2;
      expect(y - half, text).toBeGreaterThan(cut);
      expect(y + half, text).toBeLessThan(SCROLL_HEIGHT - cut);
    }
  });
});

it('SNS で小さくならないよう、縦横の比を 4:5 にする', () => {
  expect(SCROLL_WIDTH / SCROLL_HEIGHT).toBeCloseTo(4 / 5);
});

it('顔は、縦横の比を変えずに、句の左、名前の下へ描く', () => {
  const { context, texts, images } = createContext();
  drawScroll(context, { ...verse, face });
  expect(images).toHaveLength(1);
  const [image, x, y, width, height] = images[0] as [unknown, number, number, number, number];
  expect(image).toBe(face);
  expect(width / height).toBeCloseTo(864 / 1152);
  const last = texts.find(({ text }) => text === '証')!;
  expect(x + width).toBeLessThan(last.x - parseFloat(last.font) / 2);
  const nameEnd = texts.find(({ text }) => text === '）')!;
  expect(y).toBeGreaterThan(nameEnd.y + parseFloat(nameEnd.font) / 2);
  // 正方形に切り取られても、顔は残る
  expect(y + height).toBeLessThan((SCROLL_HEIGHT + SCROLL_WIDTH) / 2);
});

it('字体を読み込む字に、描くすべての字が入っている', () => {
  const { context, texts } = createContext();
  const lines = ['AIに負けし', 'Wi-Fi', 'か\u3099'];
  drawScroll(context, { ...verse, lines, face: null });
  const loaded = scrollText(verse.personaId, lines);
  texts.forEach(({ text }) => expect(loaded).toContain(text));
});

it('角の丸い四角を描けない古いブラウザでも、落款を描く', () => {
  const { context, texts } = createContext();
  Object.assign(context, { roundRect: undefined });
  drawScroll(context, { ...verse, face: null });
  expect(texts.map(({ text }) => text)).toContain('印');
});

it('顔がなければ、句を大きく描く', () => {
  const sizes = [face, null].map((image) => {
    const { context, texts } = createContext();
    drawScroll(context, { ...verse, face: image });
    return parseFloat(texts.find(({ text }) => text === '寝')!.font);
  });
  expect(sizes[1]).toBeGreaterThan(sizes[0]!);
});
