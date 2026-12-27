import { readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { loadEnv, type Plugin } from 'vite';
import type { Db } from '../server/db';

/** Vercel と同じ道と、それを受け持つ関数（vercel.json の書きかえも含む） */
const ROUTES = [
  { path: /^\/api\/generate$/, module: '/api/generate.ts' },
  { path: /^\/api\/portrait$/, module: '/api/portrait.ts' },
  { path: /^\/gallery-api\//, module: '/api/gallery.ts' },
];

type Handler = (request: Request) => Promise<Response>;

/** 手元の開発用サーバー（npm run dev）で、Vercel と同じように api/ の関数を動かす */
export const apiServer = (): Plugin => ({
  name: 'api-server',
  apply: 'serve',
  configureServer(server) {
    // テストでは、手元の鍵を読み込まない（本物の AI を呼ばないため）。
    // DATABASE_URL は読まない。開発中の操作で、本番のギャラリーを変えないため
    if (!process.env.VITEST) {
      const { envDir, mode } = server.config;
      Object.assign(process.env, loadEnv(mode, envDir || '', ['GEMINI_', 'PORTRAIT_', 'GALLERY_']));
    }
    let database: Promise<Db> | undefined;
    server.middlewares.use(async (incoming, outgoing, next) => {
      const path = incoming.url?.split('?')[0] ?? '';
      if (!path.startsWith('/api/') && !path.startsWith('/gallery-api/')) return next();
      const reply = (status: number) => send(new Response(null, { status }), outgoing);
      const route = ROUTES.find((candidate) => candidate.path.test(path));
      if (!route) return reply(404);
      if (!isSameOrigin(incoming)) return reply(403);
      try {
        const handlers = (await server.ssrLoadModule(route.module)) as Record<string, Handler>;
        const handle = handlers[incoming.method ?? ''];
        if (!handle) return await reply(405);
        if (path.startsWith('/gallery-api/')) {
          // ファイルを変えると db.ts も読み直されるので、依頼のたびに渡す
          const { setDb } = (await server.ssrLoadModule(
            '/server/db.ts',
          )) as typeof import('../server/db.js');
          setDb(await (database ??= openLocalDatabase()));
        }
        await send(await handle(toRequest(incoming)), outgoing);
      } catch (error) {
        console.error('API を動かせません', error);
        await reply(500);
      }
    });
  },
});

async function send(response: Response, outgoing: ServerResponse) {
  outgoing.writeHead(response.status, Object.fromEntries(response.headers));
  outgoing.end(Buffer.from(await response.arrayBuffer()));
}

/** ギャラリーの保存先を、メモリーの中の Postgres にする。開発用サーバーを止めると消える */
async function openLocalDatabase(): Promise<Db> {
  const { PGlite } = await import('@electric-sql/pglite');
  const pg = new PGlite();
  await pg.exec(readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  return { query: async (text, params) => (await pg.query(text, params)).rows as never };
}

/** 開発中に開いた別のサイトから、有料の API を呼ばせない。ブラウザ以外は Origin を付けない */
function isSameOrigin({ headers: { origin, host } }: IncomingMessage) {
  return origin === undefined || (URL.canParse(origin) && new URL(origin).host === host);
}

function toRequest(incoming: IncomingMessage) {
  const headers = new Headers({ 'x-real-ip': '127.0.0.1' });
  for (const name of ['host', 'origin', 'cookie', 'content-type'] as const) {
    const value = incoming.headers[name];
    if (value) headers.set(name, value);
  }
  const hasBody = incoming.method === 'POST';
  return new Request(`http://localhost${incoming.url}`, {
    method: incoming.method,
    headers,
    ...(hasBody && { body: Readable.toWeb(incoming) as ReadableStream, duplex: 'half' }),
  } as RequestInit);
}
