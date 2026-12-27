// @vitest-environment node
import { createServer, type ViteDevServer } from 'vite';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { apiServer } from './api-server';

let server: ViteDevServer;
let origin: string;

beforeAll(async () => {
  server = await createServer({
    configFile: false,
    envDir: false,
    logLevel: 'silent',
    optimizeDeps: { noDiscovery: true },
    plugins: [apiServer()],
    server: { host: '127.0.0.1', port: 0, ws: false },
  });
  await server.listen();
  origin = server.resolvedUrls!.local[0]!;
});
afterAll(() => server.close());

const post = (path: string, body: unknown) =>
  fetch(`${origin}api/${path}`, { method: 'POST', body: JSON.stringify(body) });

// 初めの 1 回は部品を読み込むので、混んだパソコンでは時間がかかる
it('手元の開発用サーバーで、句の API を動かす', { timeout: 20_000 }, async () => {
  const response = await post('generate', { worry: '' });
  expect(response.status).toBe(400);
  expect(await response.json()).toMatchObject({ error: { code: 'invalid_input' } });
});

it('顔の API も動かす。止めている間は 503 を返す', async () => {
  expect((await post('portrait', {})).status).toBe(503);
});

it('ほかのサイトから呼ばれたら断る（有料の API を使わせない）', async () => {
  const call = (from: string) =>
    fetch(`${origin}api/generate`, { method: 'POST', headers: { origin: from }, body: '{}' });
  expect((await call('https://example.com')).status).toBe(403);
  expect((await call('null')).status).toBe(403);
  expect((await call(new URL(origin).origin)).status).toBe(400);
});

it('POST 以外は断る', async () => {
  expect((await fetch(`${origin}api/generate`)).status).toBe(405);
});

it(
  'ギャラリーも、本番のデータベースの代わりに手元のもので動かす',
  { timeout: 20_000 },
  async () => {
    expect((await fetch(`${origin}gallery-api/me`)).status).toBe(503);
    vi.stubEnv('GALLERY_ENABLED', 'true');
    vi.stubEnv('GALLERY_SECRET', 'g'.repeat(32));
    vi.stubEnv('DATABASE_URL', '');
    const me = await fetch(`${origin}gallery-api/me`);
    expect(me.headers.get('set-cookie')).toContain('visitor=');
    const list = await fetch(`${origin}gallery-api/posts?sort=new&page=1`);
    expect(await list.json()).toEqual({ posts: [], hasMore: false });
    const cookie = me.headers.get('set-cookie')!.split(';')[0]!;
    // 開発中にファイルを変えると読み直されるが、手元のデータベースを使い続ける
    server.moduleGraph.invalidateAll();
    expect((await fetch(`${origin}gallery-api/posts?sort=new&page=1`)).status).toBe(200);
    const evil = { method: 'POST', headers: { cookie, origin: 'https://example.com' } };
    expect((await fetch(`${origin}gallery-api/posts`, evil)).status).toBe(403);
    const own = { method: 'POST', headers: { cookie, origin: new URL(origin).origin }, body: '{}' };
    expect(await (await fetch(`${origin}gallery-api/posts`, own)).json()).toMatchObject({
      error: { code: 'invalid_post' },
    });
    vi.unstubAllEnvs();
  },
);

it('ない API は 404 を返す', async () => {
  expect((await post('../server/gemini', {})).status).not.toBe(200);
  expect((await post('other', {})).status).toBe(404);
});
