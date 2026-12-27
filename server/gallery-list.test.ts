// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DELETE, GET, POST } from '../api/gallery.js';
import type { GalleryListResponse, GalleryMineResponse } from '../shared/schema.js';
import { setDb } from './db.js';
import { hashVisitor, readVisitor } from './visitor.js';

const HOST = 'example.test';
const SECRET = 'g'.repeat(32);
const FACE = Buffer.from('jpeg-bytes');

const log = vi.fn();
const query = vi.fn();
let pg: PGlite;
let cookie: string;

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(readFileSync('db/schema.sql', 'utf8'));
}, 30_000);
afterAll(() => pg.close());

beforeEach(async () => {
  await pg.exec('truncate gallery_posts, gallery_removed, gallery_hits cascade');
  query.mockReset().mockImplementation(async (text: string, params: unknown[]) => {
    return (await pg.query(text, params)).rows;
  });
  setDb({ query });
  log.mockReset();
  vi.stubEnv('GALLERY_ENABLED', 'true');
  vi.stubEnv('GALLERY_SECRET', SECRET);
  for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, method).mockImplementation(log);
  }
  cookie = await visit();
});

afterEach(() => {
  setDb(null);
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

type Method = 'GET' | 'POST' | 'DELETE';
const HANDLERS = { GET, POST, DELETE };

const call = (method: Method, path: string, headers: Record<string, string> = {}) =>
  HANDLERS[method](
    new Request(`https://${HOST}/gallery-api/${path}`, {
      method,
      headers: { host: HOST, origin: `https://${HOST}`, 'x-real-ip': randomUUID(), ...headers },
    }),
  );

const visit = async () => (await call('GET', 'me')).headers.get('set-cookie')!.split(';')[0]!;

/** 保存されている形の、利用者の印 */
const hashOf = (from: string) =>
  hashVisitor(
    readVisitor(new Request(`https://${HOST}`, { headers: { cookie: from } }), SECRET)!,
    SECRET,
  );

interface Seed {
  author?: string;
  nickname?: string;
  worry?: string;
  face?: Buffer;
  status?: string;
  minutesAgo?: number;
}

async function seed({
  author = 'someone',
  status = 'visible',
  minutesAgo = 0,
  ...rest
}: Seed = {}) {
  const id = randomUUID();
  await pg.query(
    `insert into gallery_posts
       (id, lines, persona_id, expression, nickname, worry, face, author_hash, status, created_at)
     values ($1, $2, 'ryoma', 'proud', $3, $4, $5, $6, $7, now() - $8::int * interval '1 minute')`,
    [
      id,
      '寝坊とは\n天下を夢に',
      rest.nickname ?? null,
      rest.worry ?? null,
      rest.face ?? null,
      author,
      status,
      minutesAgo,
    ],
  );
  return id;
}

const cheerAs = (id: string, count: number) =>
  pg.query(
    `insert into gallery_cheers (post_id, visitor_hash)
     select $1::uuid, 'v' || n from generate_series(1, $2::int) n`,
    [id, count],
  );

const list = async (search = '?sort=new&page=1') =>
  (await (await call('GET', `posts${search}`)).json()) as GalleryListResponse;
const listedIds = async (search?: string) => (await list(search)).posts.map(({ id }) => id);
const mine = async (headers: Record<string, string> = { cookie }) =>
  (await (await call('GET', 'mine', headers)).json()) as GalleryMineResponse;

async function expectError(response: Response, status: number, code: string) {
  const body = (await response.json()) as { error: { code: string; message: string } };
  expect({ status: response.status, code: body.error.code }).toEqual({ status, code });
  expect(body.error.message).not.toBe('');
}

describe('一覧', () => {
  it('見せる項目だけを返し、10 秒だけ配信の仕組みに控えさせる', async () => {
    const before = Date.now();
    const id = await seed({ nickname: '寝坊侍', worry: '寝坊した', face: FACE });
    await cheerAs(id, 2);
    const response = await call('GET', 'posts?sort=new&page=1');
    expect(response.headers.get('cache-control')).toBe('public, max-age=0, s-maxage=10');
    expect(response.headers.get('set-cookie')).toBeNull();
    const { posts, hasMore } = (await response.json()) as GalleryListResponse;
    expect(hasMore).toBe(false);
    expect(posts).toEqual([
      {
        id,
        lines: ['寝坊とは', '天下を夢に'],
        personaId: 'ryoma',
        expression: 'proud',
        nickname: '寝坊侍',
        worry: '寝坊した',
        createdAt: expect.any(Number) as number,
        cheers: 2,
        faceUrl: expect.stringMatching(/^\/gallery-api\/faces\//) as string,
      },
    ]);
    expect(Math.abs(posts[0]!.createdAt - before)).toBeLessThan(60_000);
  });

  it('呼び名・出来事・顔がなければ null を返す', async () => {
    await seed();
    expect((await list()).posts).toMatchObject([{ nickname: null, worry: null, faceUrl: null }]);
  });

  it('新しい順と、あっぱれの多い順（同じ数なら新しい順）に並べる。隠れた句は出さない', async () => {
    const old = await seed({ minutesAgo: 3 });
    const middle = await seed({ minutesAgo: 2 });
    const recent = await seed({ minutesAgo: 1 });
    await seed({ status: 'hidden' });
    await cheerAs(old, 2);
    expect(await listedIds()).toEqual([recent, middle, old]);
    expect(await listedIds('?sort=cheers&page=1')).toEqual([old, recent, middle]);
  });

  it('20 件ずつ、500 件まで見せる', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 21; i++) ids.push(await seed({ minutesAgo: i }));
    const first = await list();
    expect(first.posts.map(({ id }) => id)).toEqual(ids.slice(0, 20));
    expect(first.hasMore).toBe(true);
    const second = await list('?sort=new&page=2');
    expect(second.posts.map(({ id }) => id)).toEqual(ids.slice(20));
    expect(second.hasMore).toBe(false);

    await pg.exec(`insert into gallery_posts (id, lines, persona_id, expression, author_hash)
      select gen_random_uuid(), 'あ', 'ryoma', 'proud', 'x' from generate_series(1, 490)`);
    const last = await list('?sort=new&page=25');
    expect(last.posts).toHaveLength(20);
    expect(last.hasMore).toBe(false);
  });

  it.each([
    '',
    '?sort=new',
    '?sort=old&page=1',
    '?sort=new&page=0',
    '?sort=new&page=26',
    '?sort=new&page=01',
    '?page=1&sort=new',
    '?sort=new&page=1&x=1',
  ])('決めた指定でなければ（%s）、データベースを読まずに断る', async (search) => {
    query.mockClear();
    const response = await call('GET', `posts${search}`);
    expect(response.headers.get('cache-control')).toBe('no-store');
    await expectError(response, 400, 'invalid_query');
    expect(query).not.toHaveBeenCalled();
  });
});

describe('顔の絵', () => {
  const faceUrl = async () => (await list()).posts[0]!.faceUrl!.replace('/gallery-api/', '');

  it('一覧の URL から見られ、5 分だけ控えさせる', async () => {
    await seed({ face: FACE });
    const response = await call('GET', await faceUrl());
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/jpeg');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('cache-control')).toBe('public, max-age=300, s-maxage=300');
    expect(Buffer.from(await response.arrayBuffer())).toEqual(FACE);
  });

  it('署名が合わないものと、余分な指定が付いたものは、データベースを読まずに断る', async () => {
    const id = await seed({ face: FACE });
    const url = await faceUrl();
    query.mockClear();
    for (const bad of [`${url}?x=1`, `${url}x`, `faces/${id}`, `faces/${id}.x`]) {
      expect((await call('GET', bad)).status).toBe(404);
    }
    expect(query).not.toHaveBeenCalled();
  });

  it('隠れた句の絵は見せない', async () => {
    await seed({ face: FACE });
    const url = await faceUrl();
    await pg.exec(`update gallery_posts set status = 'hidden'`);
    await expectError(await call('GET', url), 404, 'not_found');
  });
});

describe('あっぱれ', () => {
  const cheer = (id: string, method: Method = 'POST', headers: Record<string, string> = {}) =>
    call(method, `posts/${id}/cheer`, { cookie, ...headers });
  const cheered = async () =>
    ((await (await call('GET', 'me', { cookie })).json()) as { cheered: string[] }).cheered;

  it('1 人 1 回だけ数え、自分が送った句を「自分の状態」で返す', async () => {
    const id = await seed();
    expect(await cheered()).toEqual([]);
    for (let i = 0; i < 2; i++) {
      const response = await cheer(id);
      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(await response.json()).toEqual({ cheered: true, cheers: 1 });
    }
    const other = await cheer(id, 'POST', { cookie: await visit() });
    expect(await other.json()).toEqual({ cheered: true, cheers: 2 });
    expect(await cheered()).toEqual([id]);
  });

  it('取り消せる。送っていなくてもエラーにしない', async () => {
    const id = await seed();
    await cheerAs(id, 1);
    await cheer(id);
    for (let i = 0; i < 2; i++) {
      expect(await (await cheer(id, 'DELETE')).json()).toEqual({ cheered: false, cheers: 1 });
    }
    expect(await cheered()).toEqual([]);
  });

  it('隠れた句・ない句・番号でないものは 404', async () => {
    const hidden = await seed({ status: 'hidden' });
    for (const id of [hidden, randomUUID(), 'abc']) {
      await expectError(await cheer(id), 404, 'not_found');
    }
  });

  it('接続元ごとに 10 分に 600 回まで', async () => {
    const id = await seed();
    const from = { 'x-real-ip': '192.0.2.1' };
    await cheer(id, 'POST', from);
    await pg.exec(`insert into gallery_hits (action, source_hash)
      select action, source_hash from gallery_hits, generate_series(1, 598)`);
    expect((await cheer(id, 'DELETE', from)).status).toBe(200);
    await expectError(await cheer(id, 'POST', from), 429, 'busy');
    expect((await cheer(id)).status).toBe(200);
  });
});

describe('通報', () => {
  const report = (id: string, headers: Record<string, string>) =>
    call('POST', `posts/${id}/report`, headers);
  const statusOf = async (id: string) =>
    (await pg.query<{ status: string }>('select status from gallery_posts where id = $1', [id]))
      .rows[0]!.status;

  it('違う 3 人の通報で隠れる。同じ人の通報は 1 回と数える', async () => {
    const id = await seed();
    const [first, second, third] = [cookie, await visit(), await visit()];
    for (const from of [first, first, first, second]) {
      const response = await report(id, { cookie: from });
      expect(await response.json()).toEqual({ reported: true });
    }
    expect(await statusOf(id)).toBe('visible');
    await report(id, { cookie: third });
    expect(await statusOf(id)).toBe('hidden');
    expect(await listedIds()).toEqual([]);
    // 隠れたあとも、済んだ通報はエラーにしない
    expect((await report(id, { cookie: third })).status).toBe(200);
    await expectError(await report(id, { cookie: await visit() }), 404, 'not_found');
  });

  it('管理者が元に戻した句は、通報が増えても自動では隠さない', async () => {
    const id = await seed();
    await pg.query('update gallery_posts set restored = true where id = $1', [id]);
    for (let i = 0; i < 4; i++) await report(id, { cookie: await visit() });
    expect(await statusOf(id)).toBe('visible');
  });

  it('接続元ごとに 10 分に 30 回まで', async () => {
    const id = await seed();
    const from = { cookie, 'x-real-ip': '192.0.2.1' };
    for (let i = 0; i < 30; i++) expect((await report(id, from)).status).toBe(200);
    await expectError(await report(id, from), 429, 'busy');
  });
});

describe('自分が載せた句', () => {
  const withdraw = (id: string, headers: Record<string, string> = { cookie }) =>
    call('DELETE', `posts/${id}`, headers);

  it('自分の句だけを、隠れたものも含めて返す。控えさせない', async () => {
    const author = hashOf(cookie);
    await seed();
    const hidden = await seed({ author, status: 'hidden', minutesAgo: 1, face: FACE });
    const visible = await seed({ author, face: FACE });
    expect((await call('GET', 'mine', { cookie })).headers.get('cache-control')).toBe('no-store');
    const { posts } = await mine();
    expect(posts).toMatchObject([
      { id: visible, status: 'visible', faceUrl: expect.any(String) as string },
      { id: hidden, status: 'hidden', faceUrl: null },
    ]);
  });

  it('何件載せていても、すべて返す（古い句も取り下げられるように）', async () => {
    await pg.query(
      `insert into gallery_posts (id, lines, persona_id, expression, author_hash)
       select gen_random_uuid(), 'あ', 'ryoma', 'proud', $1 from generate_series(1, 130)`,
      [hashOf(cookie)],
    );
    expect((await mine()).posts).toHaveLength(130);
  });

  it('印がなければ、データベースを読まずに空を返す', async () => {
    query.mockClear();
    expect(await mine({})).toEqual({ posts: [] });
    expect(query).not.toHaveBeenCalled();
  });

  it.each(['visible', 'hidden'])('自分の句（%s）を取り下げると、中身ごと消える', async (status) => {
    const id = await seed({ author: hashOf(cookie), status, worry: '寝坊した' });
    await cheerAs(id, 2);
    await pg.query(`insert into gallery_reports (post_id, visitor_hash) values ($1, 'v')`, [id]);
    const response = await withdraw(id);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ withdrawn: true });
    for (const table of ['gallery_posts', 'gallery_cheers', 'gallery_reports']) {
      expect((await pg.query(`select * from ${table}`)).rows).toEqual([]);
    }
    expect((await pg.query('select id from gallery_removed')).rows).toEqual([{ id }]);
  });

  it('ほかの人の句は取り下げられない', async () => {
    const id = await seed({ author: hashOf(await visit()) });
    await expectError(await withdraw(id), 404, 'not_found');
    expect(await listedIds()).toEqual([id]);
    expect((await pg.query('select id from gallery_removed')).rows).toEqual([]);
  });

  it('「自分の状態」と合わせて、接続元ごとに 10 分に 300 回まで', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    query.mockResolvedValue([]);
    const from = { cookie, 'x-real-ip': '192.0.2.9' };
    for (let i = 0; i < 150; i++) {
      expect((await call('GET', 'me', from)).status).toBe(200);
      expect((await call('GET', 'mine', from)).status).toBe(200);
    }
    for (const response of [
      await call('GET', 'me', from),
      await call('GET', 'mine', from),
      await withdraw(randomUUID(), from),
    ]) {
      await expectError(response, 429, 'busy');
    }
    expect((await call('GET', 'mine', { cookie })).status).toBe(200);
    vi.setSystemTime(Date.now() + 10 * 60_000);
    expect((await call('GET', 'mine', from)).status).toBe(200);
  });
});

describe('断る', () => {
  const WRITES = [
    ['POST', 'cheer'],
    ['DELETE', 'cheer'],
    ['POST', 'report'],
    ['DELETE', ''],
  ] as const;

  it.each(WRITES)('%s %s は、利用者の印と、正しい送り元が要る', async (method, action) => {
    const path = ['posts', await seed({ author: hashOf(cookie) }), action]
      .filter(Boolean)
      .join('/');
    await expectError(await call(method, path), 400, 'no_visitor');
    const evil = { cookie, origin: 'https://evil.test' };
    await expectError(await call(method, path, evil), 403, 'wrong_origin');
  });

  it('止めている間は、見る・あっぱれ・通報を断り、自分の句の取り下げだけを受け付ける', async () => {
    const id = await seed({ author: hashOf(cookie), face: FACE });
    const face = (await list()).posts[0]!.faceUrl!.replace('/gallery-api/', '');
    vi.stubEnv('GALLERY_ENABLED', '');
    for (const [method, path] of [
      ['GET', 'posts?sort=new&page=1'],
      ['GET', face],
      ['GET', 'me'],
      ['POST', `posts/${id}/cheer`],
      ['POST', `posts/${id}/report`],
    ] as const) {
      await expectError(await call(method, path, { cookie }), 503, 'gallery_disabled');
    }
    expect((await mine()).posts).toMatchObject([{ id, faceUrl: null }]);
    expect((await withdraw(id)).status).toBe(200);
    expect((await mine()).posts).toEqual([]);
  });

  const withdraw = (id: string) => call('DELETE', `posts/${id}`, { cookie });
});
