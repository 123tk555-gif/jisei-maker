// @vitest-environment node
import { expect, it } from 'vitest';
import { hasForbiddenWord } from './forbidden-words.js';

it.each([
  ['そのまま', 'お前は死ね'],
  ['間の空白や記号', '死 ・ね'],
  ['見えない文字', '死\u200bね'],
  ['カタカナ', 'ブッコロス'],
  ['半角のカタカナ', 'ﾌﾞｯｺﾛｽ'],
  ['全角の英字', 'ＦＵＣＫ'],
])('%sでも見つける', (_, text) => {
  expect(hasForbiddenWord([text])).toBe(true);
});

it.each([
  '死してなお',
  '討ち死にす',
  '鳴かぬなら殺してしまえ',
  'おいしね',
  'ちょんまげ',
  'かたわらに',
  '海外人材',
  '非人道',
])('句に出てきそうな言葉（%s）は止めない', (text) => {
  expect(hasForbiddenWord([text])).toBe(false);
});

it('行をまたいだだけの並びは止めない', () => {
  expect(hasForbiddenWord(['必死', 'ねむる朝'])).toBe(false);
});
