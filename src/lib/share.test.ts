import { expect, it } from 'vitest';
import { countCharacters } from '../../shared/schema';
import { buildXPostUrl } from './share';

const textOf = (url: string) => new URL(url).searchParams.get('text')!;

it('句と人物と創作の表示を、X の投稿画面に渡す', () => {
  const url = buildXPostUrl('nobunaga', ['寝坊とは', '見た証 & #1']);
  expect(url).toMatch(/^https:\/\/x\.com\/intent\/tweet\?/);
  expect(textOf(url)).toBe('寝坊とは\n見た証 & #1\n― 織田信長（風）\n\n※AI が作った創作です');
});

it('アプリの URL は入れない', () => {
  const url = buildXPostUrl('basho', ['句']);
  expect([...new URL(url).searchParams.keys()]).toEqual(['text']);
  expect(textOf(url)).not.toMatch(/http|localhost|vercel/);
});

it('いちばん長い句でも、X の上限（全角 140 文字）に収まる', () => {
  const url = buildXPostUrl('nobunaga', Array(4).fill('夢'.repeat(12)));
  expect(countCharacters(textOf(url))).toBeLessThanOrEqual(140);
});
