import { act } from '@testing-library/react';
import { vi } from 'vitest';
import type { GalleryPost } from '../shared/schema';

/** 画面から届いた、ギャラリーの依頼 */
export interface GalleryCall {
  method: string;
  /** `/gallery-api/` の後ろ */
  path: string;
  body: unknown;
}

type Reply = readonly [status: number, body: unknown];
type Answer = Reply | ((body: unknown) => Reply | Promise<Reply>);

/** 依頼に、決めた返事をすぐ返す fetch。返事は 'GET me' のような名前で決める */
export function stubFetch(replies: Record<string, Answer>) {
  const calls: GalleryCall[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET';
    const path = url.replace(/^\/gallery-api\//, '');
    const body = init.body === undefined ? undefined : (JSON.parse(String(init.body)) as unknown);
    calls.push({ method, path, body });
    const reply = replies[`${method} ${path}`];
    if (!reply) throw new TypeError(`決めていない依頼：${method} ${path}`);
    const [status, content] = typeof reply === 'function' ? await reply(body) : reply;
    return Response.json(content, { status });
  });
  return calls;
}

export const failure = (status: number, code: string, message: string): Reply => [
  status,
  { error: { code, message } },
];

/** 好きなときに返せる返事 */
export function later() {
  let answer: (reply: Reply) => void = () => {};
  const promise = new Promise<Reply>((resolve) => {
    answer = resolve;
  });
  return { wait: () => promise, answer: (reply: Reply) => act(async () => answer(reply)) };
}

export const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 0)));

export const post = (id: string, extra: Partial<GalleryPost> = {}): GalleryPost => ({
  id,
  lines: [`${id}の句`, '天下を夢に'],
  personaId: 'nobunaga',
  expression: 'proud',
  nickname: null,
  worry: null,
  createdAt: Date.parse('2026-12-27T03:04:00Z'),
  cheers: 0,
  faceUrl: null,
  ...extra,
});
