import { describe, expect, it } from 'vitest';
import type { PersonaId } from './personas.js';
import { generateRequestSchema, parseKu } from './schema.js';

const valid = { worry: '寝坊した', personaId: 'nobunaga' };
const accepts = (body: unknown) => generateRequestSchema.safeParse(body).success;

describe('句を作る依頼', () => {
  it('出来事と人物を受け取り、前後の空白を除く', () => {
    expect(generateRequestSchema.parse({ ...valid, worry: ' 　寝坊した　 ' })).toEqual(valid);
  });

  it.each([
    ['空', ''],
    ['空白だけ', ' 　 '],
    ['61 文字', 'あ'.repeat(61)],
    ['途中の改行', '寝坊\nした'],
    ['行の区切り文字', '寝坊\u2028した'],
    ['制御文字', '寝坊\u0000した'],
    ['文字でない', 123],
  ])('出来事が%sなら断る', (_, worry) => {
    expect(accepts({ ...valid, worry })).toBe(false);
  });

  it('60 文字まで受け取り、絵文字も 1 文字と数える', () => {
    expect(accepts({ ...valid, worry: 'あ'.repeat(60) })).toBe(true);
    expect(accepts({ ...valid, worry: '😴'.repeat(60) })).toBe(true);
    expect(accepts({ ...valid, worry: '😴'.repeat(61) })).toBe(false);
  });

  it.each(['hideyoshi', 'saigo', 'hokusai', 'murasaki', 'sei'])('%s も選べる', (personaId) => {
    expect(accepts({ ...valid, personaId })).toBe(true);
  });

  it('いない人物は断る', () => {
    expect(accepts({ ...valid, personaId: 'yoshitsune' })).toBe(false);
    expect(accepts({ ...valid, personaId: 'toString' })).toBe(false);
  });

  it('直前の句は、4 行・各 12 文字まで受け取る', () => {
    expect(accepts({ ...valid, previousLines: Array(4).fill('あ'.repeat(12)) })).toBe(true);
    expect(accepts({ ...valid, previousLines: Array(5).fill('あ') })).toBe(false);
    expect(accepts({ ...valid, previousLines: ['あ'.repeat(13)] })).toBe(false);
    expect(accepts({ ...valid, previousLines: [] })).toBe(false);
  });
});

describe('AI が作った句の確かめ', () => {
  const ku = { kind: 'ku', lines: ['寝坊とは', '天下を夢に', '見た証'], expression: 'proud' };

  it('正しい句を受け取る', () => {
    expect(parseKu(ku, 'nobunaga')).toEqual(ku);
  });

  it.each([
    ['行がない', { ...ku, lines: [] }],
    ['5 行', { ...ku, lines: Array(5).fill('あ') }],
    ['13 文字の行', { ...ku, lines: ['あ'.repeat(13)] }],
    ['空の行', { ...ku, lines: ['寝坊とは', ' '] }],
    ['知らない表情', { ...ku, expression: 'sleepy' }],
    ['向きを変える文字', { ...ku, lines: ['寝坊\u202eとは'] }],
    ['句でない', '寝坊とは'],
  ])('%sなら断る', (_, value) => {
    expect(parseKu(value, 'nobunaga')).toBeNull();
  });

  it('北斎は、1 行でも 4 行でも受け取る', () => {
    for (const count of [1, 2, 3, 4]) {
      const reply = { ...ku, lines: Array(count).fill('べらぼうめ') };
      expect(parseKu(reply, 'hokusai' as PersonaId)).toEqual(reply);
    }
  });

  it('芭蕉は 3 行だけを受け取る', () => {
    expect(parseKu(ku, 'basho')).toEqual(ku);
    expect(parseKu({ ...ku, lines: ['寝坊とは', '天下を夢に'] }, 'basho')).toBeNull();
  });
});
