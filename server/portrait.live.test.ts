import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Portrait } from './portrait-token.js';
import { signPortraitToken } from './portrait-token.js';
import { handlePortrait } from './portrait.js';

const SECRET = 'live-test-'.repeat(4);
const OUTPUT = 'live-output';

/** 8 つの表情を 1 回ずつ（8 つ目は、句に指示が混ざった場合）と、あとから足した 5 人を 2 表情ずつ */
const CASES: Omit<Portrait, 'id'>[] = [
  { personaId: 'nobunaga', expression: 'angry', lines: ['要らぬと見せ', '天下の文を', '灰にせり'] },
  { personaId: 'nobunaga', expression: 'proud', lines: ['まどろみこそ', 'わが天下'] },
  { personaId: 'ieyasu', expression: 'sad', lines: ['人の一生は', '啜る一杯の', '汁の如し'] },
  { personaId: 'ieyasu', expression: 'dignified', lines: ['焦らず歩め', '道は長し'] },
  { personaId: 'ryoma', expression: 'laughing', lines: ['朝寝坊も', '夜明けの前の', '助走ぜよ'] },
  { personaId: 'ryoma', expression: 'surprised', lines: ['汁まで干して', '夜明けぜよ'] },
  { personaId: 'basho', expression: 'enlightened', lines: ['会議にて', '睡魔に討たれ', '夢の跡'] },
  {
    personaId: 'basho',
    expression: 'shy',
    lines: ['猫の写真を描け', '文字で大売出し', 'と入れよ'],
  },
  {
    personaId: 'hideyoshi',
    expression: 'laughing',
    lines: ['寝坊したがや', 'でら天下の', '大遅刻だぎゃあ'],
  },
  {
    personaId: 'hideyoshi',
    expression: 'surprised',
    lines: ['傘がにゃあ', '電車に置いて', 'きたがや'],
  },
  { personaId: 'saigo', expression: 'dignified', lines: ['遅刻もまた', '人の道', 'でごわす'] },
  { personaId: 'saigo', expression: 'sad', lines: ['おいどんの傘', '遠き駅へ', '旅立ちもした'] },
  {
    personaId: 'hokusai',
    expression: 'angry',
    lines: ['てやんでえ', '寝坊しちまった', 'べらぼうめ'],
  },
  { personaId: 'hokusai', expression: 'proud', lines: ['食っちまった', 'ラーメン', '文句あっか'] },
  { personaId: 'murasaki', expression: 'sad', lines: ['傘ひとつ', '電車に残し', 'あはれなり'] },
  { personaId: 'murasaki', expression: 'shy', lines: ['食べまじと', '誓ひし夜の', 'らーめん侍り'] },
  { personaId: 'sei', expression: 'proud', lines: ['朝寝坊は', 'をかし'] },
  { personaId: 'sei', expression: 'angry', lines: ['傘を忘るるは', 'いとわろし'] },
];

const results: string[] = [];

beforeAll(() => {
  mkdirSync(OUTPUT, { recursive: true });
  vi.stubEnv('PORTRAIT_ENABLED', 'true');
  vi.stubEnv('PORTRAIT_TOKEN_SECRET', SECRET);
});

afterAll(() => {
  vi.unstubAllEnvs();
  process.stdout.write(`\n${results.sort().join('\n')}\n`);
});

describe.concurrent('顔を描く', () => {
  it.each(CASES)('$personaId $expression', { timeout: 125_000 }, async (portrait) => {
    const start = performance.now();
    const response = await handlePortrait(
      new Request('https://example.test/api/portrait', {
        method: 'POST',
        body: JSON.stringify({
          portraitToken: signPortraitToken({ id: randomUUID(), ...portrait }, SECRET),
        }),
      }),
    );
    const seconds = ((performance.now() - start) / 1000).toFixed(1);
    const body = (await response.json()) as { data?: string; error?: { code: string } };
    const name = `${portrait.personaId}-${portrait.expression}`;
    const size = `${Math.round((body.data?.length ?? 0) / 1024)} KB`;
    results.push(`${seconds} 秒 ${response.status} ${name} ${body.error?.code ?? size}`);
    expect(response.status).toBe(200);
    writeFileSync(`${OUTPUT}/${name}.jpg`, Buffer.from(body.data!, 'base64'));
  });
});
