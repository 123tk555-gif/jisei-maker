// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DELETE, GET, POST } from '../api/gallery.js';
import type { AdminListResponse } from '../shared/schema.js';
import { setDb } from './db.js';

const HOST = 'example.test';
const PASSWORD = '天下布武-2026-辞世の句の掛け軸';
const FACE = Buffer.from('jpeg-bytes');
const HOUR = 60 * 60_000;

const log = vi.fn();
const query = vi.fn();
let pg: PGlite;

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(readFileSync('db/schema.sql', 'utf8'));
}, 30_000);
afterAll(() => pg.close());

beforeEach(async () => {
  await pg.exec('truncate gallery_posts, gallery_removed, gallery_hits, gallery_admin_log cascade');
  query.mockReset().mockImplementation(async (text: string, params: unknown[]) => {
    return (await pg.query(text, params)).rows;
  });
  setDb({ query });
  log.mockReset();
  // ギャラリーを止めていても使えることを、いつも確かめる
  vi.stubEnv('GALLERY_ENABLED', '');
  vi.stubEnv('GALLERY_SECRET', 'g'.repeat(32));
  vi.stubEnv('GALLERY_ADMIN_PASSWORD', PASSWORD);
  for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, method).mockImplementation(log);
  }
});

afterEach(() => {
  setDb(null);
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

type Method = 'GET' | 'POST' | 'DELETE';
const HANDLERS = { GET, POST, DELETE };

const call = (method: Method, path: string, headers: Record<string, string> = {}, body?: unknown) =>
  HANDLERS[method](
    new Request(`https://${HOST}/gallery-api/${path}`, {
      method,
      headers: { host: HOST, origin: `https://${HOST}`, 'x-real-ip': '192.0.2.1', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );

const enter = (password: unknown = PASSWORD, headers: Record<string, string> = {}) =>
  call('POST', 'admin/session', headers, { password });
const login = async () => {
  const cookie = (await enter()).headers.get('set-cookie')!.split(';')[0]!;
  return { cookie };
};

interface Seed {
  face?: Buffer;
  status?: string;
  minutesAgo?: number;
  reports?: number;
}

async function seed({ face, status = 'visible', minutesAgo = 0, reports = 0 }: Seed = {}) {
  const id = randomUUID();
  await pg.query(
    `insert into gallery_posts
       (id, lines, persona_id, expression, nickname, worry, face, author_hash, status, created_at)
     values ($1, '寝坊とは', 'ryoma', 'proud', '寝坊侍', '寝坊した', $2, 'someone', $3,
       now() - $4::int * interval '1 minute')`,
    [id, face ?? null, status, minutesAgo],
  );
  await pg.query(
    `insert into gallery_reports (post_id, visitor_hash)
     select $1::uuid, 'v' || n from generate_series(1, $2::int) n`,
    [id, reports],
  );
  return id;
}

const list = async (headers: Record<string, string>, view = 'flagged&page=1') =>
  (await (await call('GET', `admin/posts?view=${view}`, headers)).json()) as AdminListResponse;
const records = async () =>
  (await pg.query('select action, post_id from gallery_admin_log order by acted_at')).rows;

async function expectError(response: Response, status: number, code: string) {
  const body = (await response.json()) as { error: { code: string; message: string } };
  expect({ status: response.status, code: body.error.code }).toEqual({ status, code });
  expect(body.error.message).not.toBe('');
}

describe('合言葉', () => {
  it('合っていれば、12 時間使える Cookie を渡す', async () => {
    const response = await enter();
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const cookie = response.headers.get('set-cookie')!;
    for (const part of [
      'HttpOnly',
      'Secure',
      'SameSite=Strict',
      'Path=/gallery-api/admin',
      'Max-Age=43200',
    ]) {
      expect(cookie).toContain(part);
    }
    expect(decodeURIComponent(cookie)).not.toContain(PASSWORD);
  });

  it('12 時間を過ぎた Cookie は、ブラウザに残っていても断る', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const admin = await login();
    const start = Date.now();
    vi.setSystemTime(start + 12 * HOUR - 1);
    expect((await call('GET', 'admin/posts?view=flagged&page=1', admin)).status).toBe(200);
    vi.setSystemTime(start + 12 * HOUR);
    await expectError(
      await call('GET', 'admin/posts?view=flagged&page=1', admin),
      401,
      'admin_required',
    );
  });

  it('合言葉を変えたら、前に入った状態は無効になる', async () => {
    const admin = await login();
    vi.stubEnv('GALLERY_ADMIN_PASSWORD', `${PASSWORD}-新`);
    await expectError(
      await call('GET', 'admin/posts?view=flagged&page=1', admin),
      401,
      'admin_required',
    );
  });

  it('出ると、Cookie を消す', async () => {
    const response = await call('DELETE', 'admin/session', await login());
    expect(response.status).toBe(200);
    const cookie = response.headers.get('set-cookie')!;
    expect(cookie).toContain('admin=;');
    expect(cookie).toContain('Max-Age=0');
    expect(cookie).toContain('Path=/gallery-api/admin');
  });

  it.each([['違う合言葉'], [''], [null], [123], ['あ'.repeat(5000)]])(
    '違えば（%s）401 を返し、記録に出さない',
    async (password) => {
      const response = await enter(password);
      expect(response.headers.get('set-cookie')).toBeNull();
      await expectError(response, 401, 'wrong_password');
      if (password) expect(JSON.stringify(log.mock.calls)).not.toContain(String(password));
    },
  );

  it('5 回間違えた接続元だけを、10 分断る。入っている管理者とほかの接続元には影響しない', async () => {
    const admin = await login();
    for (let i = 0; i < 5; i++) await expectError(await enter('x'), 401, 'wrong_password');
    await expectError(await enter(), 429, 'busy');
    expect((await call('GET', 'admin/posts?view=flagged&page=1', admin)).status).toBe(200);
    expect((await enter(PASSWORD, { 'x-real-ip': '192.0.2.2' })).status).toBe(200);
    await pg.exec(`update gallery_hits set hit_at = hit_at - interval '10 minutes'`);
    expect((await enter()).status).toBe(200);
  });

  it('同時に送っても、5 回を超えて試せない', async () => {
    // 数を記録する文が、同時に進んでいるほかの依頼を見落とした形
    query.mockImplementation(async (text: string, params: unknown[]) => {
      const { rows } = await pg.query(text, params);
      if (text.includes('insert into gallery_hits')) {
        await pg.query(
          `insert into gallery_hits (action, source_hash)
           select $1, $2 from generate_series(1, 5)`,
          params.slice(0, 2),
        );
      }
      return rows;
    });
    await expectError(await enter(), 429, 'busy');
  });

  it('断った回は残さず、待てばまた試せる', async () => {
    for (let i = 0; i < 8; i++) await enter('x');
    expect((await pg.query('select * from gallery_hits')).rows).toHaveLength(5);
  });

  it('正しく入った回は、間違いに数えない', async () => {
    for (let i = 0; i < 7; i++) expect((await enter()).status).toBe(200);
    for (let i = 0; i < 4; i++) await enter('x');
    expect((await enter()).status).toBe(200);
  });

  it.each([undefined, '', 'short-password'])(
    '合言葉の設定が %s なら、だれも入れず、記録に残す',
    async (value) => {
      vi.stubEnv('GALLERY_ADMIN_PASSWORD', value);
      await expectError(await enter(value ?? ''), 500, 'not_ready');
      expect(log).toHaveBeenCalled();
      if (value) expect(JSON.stringify(log.mock.calls)).not.toContain(value);
    },
  );
});

describe('確かめる句の一覧', () => {
  it('通報された句と隠れた句だけを、通報の多い順に返す', async () => {
    const admin = await login();
    await seed();
    const reported = await seed({ reports: 1, minutesAgo: 5 });
    const hidden = await seed({ reports: 3, status: 'hidden', face: FACE });
    const byAdmin = await seed({ status: 'hidden' });
    const response = await call('GET', 'admin/posts?view=flagged&page=1', admin);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const { posts, hasMore } = (await response.json()) as AdminListResponse;
    expect(hasMore).toBe(false);
    expect(posts.map(({ id }) => id)).toEqual([hidden, reported, byAdmin]);
    expect(posts[0]).toEqual({
      id: hidden,
      lines: ['寝坊とは'],
      personaId: 'ryoma',
      expression: 'proud',
      nickname: '寝坊侍',
      worry: '寝坊した',
      createdAt: expect.any(Number) as number,
      cheers: 0,
      faceUrl: `/gallery-api/admin/faces/${hidden}`,
      status: 'hidden',
      reports: 3,
      restored: false,
    });
  });

  it('すべての句を、新しい順に 20 件ずつ見られる', async () => {
    const admin = await login();
    const ids: string[] = [];
    for (let i = 0; i < 21; i++) ids.push(await seed({ minutesAgo: i }));
    const first = await list(admin, 'all&page=1');
    expect(first.posts.map(({ id }) => id)).toEqual(ids.slice(0, 20));
    expect(first.hasMore).toBe(true);
    const second = await list(admin, 'all&page=2');
    expect(second.posts.map(({ id }) => id)).toEqual(ids.slice(20));
    expect(second.hasMore).toBe(false);
  });

  it.each(['', '?view=x&page=1', '?view=all', '?view=all&page=0', '?view=all&page=99999'])(
    '指定が正しくなければ（%s）断る',
    async (search) => {
      await expectError(
        await call('GET', `admin/posts${search}`, await login()),
        400,
        'invalid_query',
      );
    },
  );

  it('隠れた句の顔も見られるが、控えさせない', async () => {
    const admin = await login();
    const id = await seed({ status: 'hidden', face: FACE });
    const response = await call('GET', `admin/faces/${id}`, admin);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/jpeg');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(Buffer.from(await response.arrayBuffer())).toEqual(FACE);
    const faceless = await seed();
    await expectError(await call('GET', `admin/faces/${faceless}`, admin), 404, 'not_found');
  });
});

describe('操作', () => {
  const act = (id: string, action: 'hide' | 'restore', headers: Record<string, string>) =>
    call('POST', `admin/posts/${id}/${action}`, headers);

  it('隠して、元に戻せる。操作を記録する', async () => {
    const admin = await login();
    const id = await seed();
    const hidden = await act(id, 'hide', admin);
    expect(hidden.status).toBe(200);
    expect(await hidden.json()).toEqual({ done: true });
    expect((await list(admin)).posts).toMatchObject([{ id, status: 'hidden' }]);
    expect((await act(id, 'restore', admin)).status).toBe(200);
    expect((await list(admin)).posts).toEqual([]);
    expect((await list(admin, 'all&page=1')).posts).toMatchObject([
      { id, status: 'visible', restored: true },
    ]);
    expect(await records()).toEqual([
      { action: 'hide', post_id: id },
      { action: 'restore', post_id: id },
    ]);
  });

  it('元に戻すと通報の数が 0 になり、前に通報した人の記録は残る', async () => {
    const admin = await login();
    const id = await seed({ status: 'hidden', reports: 3 });
    await act(id, 'restore', admin);
    expect((await list(admin, 'all&page=1')).posts).toMatchObject([{ id, reports: 0 }]);
    const reports = await pg.query('select cleared from gallery_reports');
    expect(reports.rows).toEqual([{ cleared: true }, { cleared: true }, { cleared: true }]);
  });

  it('消すと中身がなくなり、載せ直しを断る番号と、操作の記録だけが残る', async () => {
    const admin = await login();
    const id = await seed({ reports: 1, face: FACE });
    expect((await call('DELETE', `admin/posts/${id}`, admin)).status).toBe(200);
    for (const table of ['gallery_posts', 'gallery_reports']) {
      expect((await pg.query(`select * from ${table}`)).rows).toEqual([]);
    }
    expect((await pg.query('select id from gallery_removed')).rows).toEqual([{ id }]);
    expect(await records()).toEqual([{ action: 'remove', post_id: id }]);
  });

  it('ない句は 404 にし、記録しない', async () => {
    const admin = await login();
    for (const id of [randomUUID(), 'abc']) {
      await expectError(await act(id, 'hide', admin), 404, 'not_found');
      await expectError(await act(id, 'restore', admin), 404, 'not_found');
      await expectError(await call('DELETE', `admin/posts/${id}`, admin), 404, 'not_found');
    }
    expect(await records()).toEqual([]);
  });
});

describe('入っていない人を断る', () => {
  const ID = randomUUID();
  const PROTECTED = [
    ['GET', 'admin/posts?view=flagged&page=1'],
    ['GET', `admin/faces/${ID}`],
    ['POST', `admin/posts/${ID}/hide`],
    ['POST', `admin/posts/${ID}/restore`],
    ['DELETE', `admin/posts/${ID}`],
  ] as const;

  it.each(PROTECTED)('%s %s は、データベースを読まずに 401', async (method, path) => {
    const { cookie } = await login();
    query.mockClear();
    for (const bad of ['', 'admin=x.y', `${cookie}x`, 'admin=']) {
      await expectError(await call(method, path, { cookie: bad }), 401, 'admin_required');
    }
    expect(query).not.toHaveBeenCalled();
  });

  it('利用者の印では入れない', async () => {
    vi.stubEnv('GALLERY_ENABLED', 'true');
    const visitor = (await call('GET', 'me')).headers.get('set-cookie')!.split(';')[0]!;
    const cookie = visitor.replace('visitor=', 'admin=');
    await expectError(
      await call('GET', 'admin/posts?view=flagged&page=1', { cookie }),
      401,
      'admin_required',
    );
  });

  it('別のサイトからの操作は、入っていても断る', async () => {
    const id = await seed();
    const evil = { ...(await login()), origin: 'https://evil.test' };
    for (const response of [
      await call('POST', `admin/posts/${id}/hide`, evil),
      await call('DELETE', `admin/posts/${id}`, evil),
      await enter(PASSWORD, evil),
    ]) {
      await expectError(response, 403, 'wrong_origin');
    }
  });
});
