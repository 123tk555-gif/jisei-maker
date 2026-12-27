// @vitest-environment node
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import sharp from 'sharp';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET, POST } from '../api/gallery.js';
import { POST as GENERATE } from '../api/generate.js';
import { POST as PORTRAIT } from '../api/portrait.js';
import { setDb } from './db.js';

const WORRY = '寝坊して遅刻した';
const KU = { kind: 'ku', lines: ['寝坊とは', '天下を夢に', '見た証'], expression: 'proud' };
const HOST = 'example.test';
const MINUTE = 60_000;

interface Row {
  id: string;
  lines: string;
  persona_id: string;
  expression: string;
  nickname: string | null;
  worry: string | null;
  face: Uint8Array | null;
  author_hash: string;
  status: string;
}

const fetchMock = vi.fn<typeof fetch>();
const log = vi.fn();
let pg: PGlite;
let jpeg: string;

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(readFileSync('db/schema.sql', 'utf8'));
  const image = sharp({ create: { width: 900, height: 1200, channels: 3, background: '#c33' } });
  jpeg = (await image.jpeg().toBuffer()).toString('base64');
}, 30_000);
afterAll(() => pg.close());

beforeEach(async () => {
  await pg.exec('truncate gallery_posts, gallery_removed, gallery_hits cascade');
  setDb({ query: async (text, params) => (await pg.query(text, params)).rows as never });
  fetchMock.mockReset();
  log.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  vi.stubEnv('GEMINI_API_KEY', 'test-secret-key');
  vi.stubEnv('PORTRAIT_ENABLED', 'true');
  vi.stubEnv('PORTRAIT_TOKEN_SECRET', 'p'.repeat(32));
  vi.stubEnv('GALLERY_ENABLED', 'true');
  vi.stubEnv('GALLERY_SECRET', 'g'.repeat(32));
  for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, method).mockImplementation(log);
  }
});

afterEach(() => {
  setDb(null);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const aiReply = (content: object) =>
  new Response(
    JSON.stringify({
      id: 'i',
      status: 'completed',
      steps: [{ type: 'model_output', content: [content] }],
    }),
    { headers: { 'content-type': 'application/json' } },
  );

interface Verse {
  portraitToken: string;
  galleryToken: string;
}

async function compose(worry = WORRY): Promise<Verse> {
  fetchMock.mockResolvedValueOnce(aiReply({ type: 'text', text: JSON.stringify(KU) }));
  const body = JSON.stringify({ worry, personaId: 'nobunaga' });
  const request = new Request(`https://${HOST}/api/generate`, { method: 'POST', body });
  return (await (await GENERATE(request)).json()) as Verse;
}

async function draw(portraitToken: string) {
  fetchMock.mockResolvedValueOnce(aiReply({ type: 'image', mime_type: 'image/jpeg', data: jpeg }));
  const body = JSON.stringify({ portraitToken });
  const request = new Request(`https://${HOST}/api/portrait`, { method: 'POST', body });
  return (await (await PORTRAIT(request)).json()) as { data: string; galleryToken: string };
}

const me = (cookie?: string) =>
  GET(new Request(`https://${HOST}/gallery-api/me`, { headers: cookie ? { cookie } : {} }));

/** 利用者の印を受け取り、次から送る形にして返す */
const visit = async () => (await me()).headers.get('set-cookie')!.split(';')[0]!;

const publish = (body: unknown, headers: Record<string, string>) =>
  POST(
    new Request(`https://${HOST}/gallery-api/posts`, {
      method: 'POST',
      headers: { host: HOST, origin: `https://${HOST}`, 'x-real-ip': '192.0.2.1', ...headers },
      body: JSON.stringify(body),
    }),
  );

const rows = async () => (await pg.query<Row>('select * from gallery_posts')).rows;

async function expectError(response: Response, status: number, code: string) {
  const body = (await response.json()) as { error: { code: string; message: string } };
  expect({ status: response.status, code: body.error.code }).toEqual({ status, code });
  expect(body.error.message).not.toBe('');
}

describe('利用者の印', () => {
  it('なければ渡す。データベースは読まない', async () => {
    const query = vi.fn();
    setDb({ query });
    const response = await me();
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ cheered: [] });
    const cookie = response.headers.get('set-cookie')!;
    for (const part of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/', 'Max-Age=15552000']) {
      expect(cookie).toContain(part);
    }
    expect(query).not.toHaveBeenCalled();
  });

  it('正しい印があれば変えず、作りものの印なら新しく渡す', async () => {
    const cookie = await visit();
    expect((await me(`a=1; ${cookie}; b=2`)).headers.get('set-cookie')).toBeNull();
    expect((await me(`${cookie}x`)).headers.get('set-cookie')).not.toBeNull();
  });
});

describe('載せる', () => {
  it('句だけを載せる。呼び名と出来事は、送らなければ保存しない', async () => {
    const cookie = await visit();
    const { galleryToken } = await compose();
    const response = await publish({ galleryToken }, { cookie });
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const [row, ...others] = await rows();
    expect(others).toEqual([]);
    expect(await response.json()).toEqual({ id: row!.id, status: 'visible', isNew: true });
    expect(row).toMatchObject({
      lines: KU.lines.join('\n'),
      persona_id: 'nobunaga',
      expression: 'proud',
      nickname: null,
      worry: null,
      face: null,
      status: 'visible',
    });
  });

  it('顔・呼び名・出来事も載せる。顔は横 480 に縮める', async () => {
    const cookie = await visit();
    const { galleryToken, portraitToken } = await compose();
    const face = await draw(portraitToken);
    const response = await publish(
      {
        galleryToken,
        face: { token: face.galleryToken, data: face.data },
        nickname: ' 寝坊侍 ',
        worry: ` ${WORRY} `,
      },
      { cookie },
    );
    expect(response.status).toBe(200);
    const [row] = await rows();
    expect(row).toMatchObject({ nickname: '寝坊侍', worry: WORRY });
    const { format, width, height } = await sharp(row!.face!).metadata();
    expect({ format, width, height }).toEqual({ format: 'jpeg', width: 480, height: 640 });
  });

  it('利用者の印も接続元も、そのままの形では保存しない', async () => {
    const cookie = await visit();
    await publish({ galleryToken: (await compose()).galleryToken }, { cookie });
    const hits = (await pg.query('select * from gallery_hits')).rows;
    expect(hits).toHaveLength(1);
    const saved = JSON.stringify([await rows(), hits]);
    expect(saved).not.toContain('192.0.2.1');
    expect(saved).not.toContain(cookie.split('=')[1]!.split('.')[0]!);
  });

  it('同じ句は 1 回だけ載り、2 回目は今の状態を返す', async () => {
    const cookie = await visit();
    const { galleryToken } = await compose();
    const first = await (await publish({ galleryToken }, { cookie })).json();
    await pg.exec(`update gallery_posts set status = 'hidden'`);
    const again = await publish({ galleryToken, nickname: '別名' }, { cookie });
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual({ ...(first as object), status: 'hidden', isNew: false });
    expect(await rows()).toMatchObject([{ nickname: null }]);
  });

  it('取り下げた・消した句は、もう一度は載せられない', async () => {
    const cookie = await visit();
    const { galleryToken } = await compose();
    const { id } = (await (await publish({ galleryToken }, { cookie })).json()) as { id: string };
    await pg.query('delete from gallery_posts');
    await pg.query('insert into gallery_removed (id) values ($1)', [id]);
    await expectError(await publish({ galleryToken }, { cookie }), 400, 'invalid_gallery_token');
    expect(await rows()).toEqual([]);
  });
});

it('載せるのと取り下げが重なっても、取り下げた句を残さない', async () => {
  const cookie = await visit();
  const { galleryToken } = await compose();
  // 載せる文が、まだ終わっていない取り下げを見落とし、そのあとで取り下げが終わった形
  setDb({
    query: async (text, params) => {
      const { rows } = await pg.query(text, params);
      if (text.includes('insert into gallery_posts')) {
        await pg.query('insert into gallery_removed (id) values ($1)', [params[0]]);
      }
      return rows as never;
    },
  });
  await expectError(await publish({ galleryToken }, { cookie }), 400, 'invalid_gallery_token');
  expect(await rows()).toEqual([]);
});

describe('サーバーが作ったものだけを受け付ける', () => {
  it('掲載券に、出来事をそのまま入れない', async () => {
    const { galleryToken } = await compose();
    const body = Buffer.from(galleryToken.split('.')[0]!, 'base64url').toString();
    expect(body).toContain(KU.lines[0]);
    expect(body).not.toContain(WORRY);
  });

  it('書きかえた掲載券と、顔の引換券を代わりに使ったものは断る', async () => {
    const cookie = await visit();
    vi.stubEnv('PORTRAIT_TOKEN_SECRET', 'g'.repeat(32));
    const { galleryToken, portraitToken } = await compose();
    const face = await draw(portraitToken);
    const [body, signature] = galleryToken.split('.') as [string, string];
    const changed = Buffer.from(
      JSON.stringify({
        ...(JSON.parse(Buffer.from(body, 'base64url').toString()) as object),
        lines: ['好きな文'],
      }),
    ).toString('base64url');
    for (const token of [`${changed}.${signature}`, portraitToken, face.galleryToken, 'x', '']) {
      await expectError(
        await publish({ galleryToken: token }, { cookie }),
        400,
        'invalid_gallery_token',
      );
    }
    expect(await rows()).toEqual([]);
  });

  it('掲載券は 2 時間で切れる', async () => {
    const cookie = await visit();
    vi.useFakeTimers({ toFake: ['Date'] });
    const { galleryToken } = await compose();
    const start = Date.now();
    vi.setSystemTime(start + 120 * MINUTE);
    await expectError(await publish({ galleryToken }, { cookie }), 400, 'invalid_gallery_token');
    vi.setSystemTime(start + 120 * MINUTE - 1);
    expect((await publish({ galleryToken }, { cookie })).status).toBe(200);
  });

  it('句のもとと違う出来事は断る', async () => {
    const cookie = await visit();
    const { galleryToken } = await compose();
    const response = await publish({ galleryToken, worry: '好きな文を書く' }, { cookie });
    await expectError(response, 400, 'invalid_gallery_token');
  });

  it('別の句の顔と、差しかえた絵は断る', async () => {
    const cookie = await visit();
    const mine = await compose();
    const other = await compose();
    const face = await draw(mine.portraitToken);
    const otherFace = await draw(other.portraitToken);
    const changed = Buffer.from('好きな絵').toString('base64');
    for (const bad of [
      { token: otherFace.galleryToken, data: otherFace.data },
      { token: face.galleryToken, data: changed },
      { token: mine.galleryToken, data: face.data },
    ]) {
      const response = await publish({ galleryToken: mine.galleryToken, face: bad }, { cookie });
      await expectError(response, 400, 'invalid_gallery_token');
    }
    expect(await rows()).toEqual([]);
  });
});

describe('断る', () => {
  it.each([
    ['呼び名が 21 文字', { nickname: 'あ'.repeat(21) }],
    ['呼び名に改行', { nickname: '寝坊\n侍' }],
    ['呼び名に向きを変える文字', { nickname: '寝坊\u202e侍' }],
    ['呼び名にアラビア文字の向きの印', { nickname: '寝坊\u061c侍' }],
    ['呼び名が見えない文字だけ', { nickname: '\u200b\u3164' }],
    ['出来事に向きを変える文字', { worry: '寝坊\u202eした' }],
    ['出来事が長すぎる', { worry: 'あ'.repeat(61) }],
    ['顔の形が違う', { face: 'x' }],
  ])('%sなら 400', async (_, extra) => {
    const cookie = await visit();
    const { galleryToken } = await compose();
    await expectError(await publish({ galleryToken, ...extra }, { cookie }), 400, 'invalid_post');
  });

  it('禁止語が、呼び名か見せる出来事にあれば 422。どの言葉かは示さない', async () => {
    const cookie = await visit();
    const { galleryToken } = await compose('上司に死ねと言われた');
    for (const extra of [{ nickname: 'お前は死ね' }, { worry: '上司に死ねと言われた' }]) {
      const response = await publish({ galleryToken, ...extra }, { cookie });
      expect(await response.clone().text()).not.toContain('死ね');
      await expectError(response, 422, 'forbidden_word');
    }
    // 見せない出来事は送られてこないので、止めない
    expect((await publish({ galleryToken }, { cookie })).status).toBe(200);
  });

  it('利用者の印がなければ 400', async () => {
    const { galleryToken } = await compose();
    await expectError(await publish({ galleryToken }, {}), 400, 'no_visitor');
    await expectError(
      await publish({ galleryToken }, { cookie: 'visitor=x.y' }),
      400,
      'no_visitor',
    );
  });

  it.each(['https://evil.test', 'null', ''])('送り元が %s なら 403', async (origin) => {
    const cookie = await visit();
    const { galleryToken } = await compose();
    await expectError(await publish({ galleryToken }, { cookie, origin }), 403, 'wrong_origin');
  });

  it('接続元ごとに、10 分に 60 回まで', async () => {
    const cookie = await visit();
    const { galleryToken } = await compose();
    for (let i = 0; i < 60; i++) {
      expect((await publish({ galleryToken }, { cookie })).status).toBe(200);
    }
    await expectError(await publish({ galleryToken }, { cookie }), 429, 'busy');
    const other = await publish({ galleryToken }, { cookie, 'x-real-ip': '192.0.2.2' });
    expect(other.status).toBe(200);
    await pg.exec(`update gallery_hits set hit_at = hit_at - interval '10 minutes'`);
    expect((await publish({ galleryToken }, { cookie })).status).toBe(200);
  });

  it('載せるとき、期限の過ぎた接続元と、消した句の番号を片付ける', async () => {
    await pg.exec(`
      insert into gallery_hits (action, source_hash, hit_at) values
        ('post', 'old', now() - interval '25 hours'), ('post', 'new', now() - interval '23 hours');
      insert into gallery_removed (id, removed_at) values
        ('00000000-0000-4000-8000-000000000001', now() - interval '121 minutes'),
        ('00000000-0000-4000-8000-000000000002', now() - interval '119 minutes');
    `);
    await publish({ galleryToken: (await compose()).galleryToken }, { cookie: await visit() });
    const hits = await pg.query('select source_hash from gallery_hits where hit_at < now()');
    expect(hits.rows).toContainEqual({ source_hash: 'new' });
    expect(hits.rows).not.toContainEqual({ source_hash: 'old' });
    const removed = await pg.query('select id from gallery_removed');
    expect(removed.rows).toEqual([{ id: '00000000-0000-4000-8000-000000000002' }]);
  });

  it('ない道は 404', async () => {
    expect((await GET(new Request(`https://${HOST}/gallery-api/other`))).status).toBe(404);
    expect((await GET(new Request(`https://${HOST}/gallery-api/posts/x/cheer`))).status).toBe(405);
  });
});

describe('止めているとき・壊れているとき', () => {
  it.each([undefined, '', 'false', '1'])('GALLERY_ENABLED が %s なら載せない', async (value) => {
    const cookie = await visit();
    const { galleryToken } = await compose();
    vi.stubEnv('GALLERY_ENABLED', value);
    await expectError(await publish({ galleryToken }, { cookie }), 503, 'gallery_disabled');
    await expectError(await me(), 503, 'gallery_disabled');
    const verse = await compose();
    expect(verse).toMatchObject({ kind: 'ku', galleryToken: null });
    expect(await draw(verse.portraitToken)).toMatchObject({ data: jpeg, galleryToken: null });
  });

  it('署名の鍵がなくても、句と顔は作れる', async () => {
    vi.stubEnv('GALLERY_SECRET', 'short');
    const verse = await compose();
    expect(verse).toMatchObject({ kind: 'ku', galleryToken: null });
    expect(await draw(verse.portraitToken)).toMatchObject({ data: jpeg, galleryToken: null });
    await expectError(await me(), 500, 'not_ready');
    expect(log).toHaveBeenCalled();
  });

  it('データベースにつながらなければ 500 にし、中身を記録に出さない', async () => {
    const cookie = await visit();
    const { galleryToken } = await compose();
    const failure = Object.assign(new Error(`${KU.lines[0]} ${WORRY}`), { code: '08006' });
    setDb({ query: () => Promise.reject(failure) });
    const response = await publish({ galleryToken, worry: WORRY }, { cookie });
    await expectError(response, 500, 'gallery_failed');
    const logged = JSON.stringify(log.mock.calls);
    expect(logged).toContain('08006');
    expect(logged).not.toContain(KU.lines[0]);
    expect(logged).not.toContain(WORRY);
  });

  it('接続先が設定されていなければ 500 にし、記録に残す', async () => {
    const cookie = await visit();
    const { galleryToken } = await compose();
    setDb(null);
    vi.stubEnv('DATABASE_URL', '');
    await expectError(await publish({ galleryToken }, { cookie }), 500, 'gallery_failed');
    expect(log).toHaveBeenCalled();
  });
});
