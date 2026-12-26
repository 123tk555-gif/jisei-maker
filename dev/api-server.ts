import type { IncomingMessage } from 'node:http';
import { Readable } from 'node:stream';
import { loadEnv, type Plugin } from 'vite';

const ROUTES = new Set(['/generate', '/portrait']);

/** 手元の開発用サーバー（npm run dev）で、Vercel と同じように api/ の関数を動かす */
export const apiServer = (): Plugin => ({
  name: 'api-server',
  apply: 'serve',
  configureServer(server) {
    // テストでは、手元の鍵を読み込まない（本物の AI を呼ばないため）
    if (!process.env.VITEST) {
      const { envDir, mode } = server.config;
      Object.assign(process.env, loadEnv(mode, envDir || '', ['GEMINI_', 'PORTRAIT_']));
    }
    server.middlewares.use('/api', async (incoming, outgoing) => {
      const path = incoming.url?.split('?')[0] ?? '';
      const send = async (response: Response) => {
        outgoing.writeHead(response.status, Object.fromEntries(response.headers));
        outgoing.end(Buffer.from(await response.arrayBuffer()));
      };
      if (!ROUTES.has(path)) return send(new Response(null, { status: 404 }));
      if (incoming.method !== 'POST') return send(new Response(null, { status: 405 }));
      if (!isSameOrigin(incoming)) return send(new Response(null, { status: 403 }));
      try {
        const { POST } = (await server.ssrLoadModule(`/api${path}.ts`)) as {
          POST: (request: Request) => Promise<Response>;
        };
        await send(await POST(toRequest(incoming)));
      } catch (error) {
        console.error('API を動かせません', error);
        await send(new Response(null, { status: 500 }));
      }
    });
  },
});

/** 開発中に開いた別のサイトから、有料の API を呼ばせない。ブラウザ以外は Origin を付けない */
function isSameOrigin({ headers: { origin, host } }: IncomingMessage) {
  return origin === undefined || (URL.canParse(origin) && new URL(origin).host === host);
}

const toRequest = (incoming: IncomingMessage) =>
  new Request(`http://localhost${incoming.url}`, {
    method: 'POST',
    body: Readable.toWeb(incoming) as ReadableStream,
    duplex: 'half',
  } as RequestInit);
