import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, requestPortrait, requestVerse } from './api';

const fetchMock = vi.fn<typeof fetch>();
const decode = vi.fn<() => Promise<void>>();
const signal = new AbortController().signal;
const worry = { worry: '寝坊した', personaId: 'nobunaga' as const };
const ku = { kind: 'ku', lines: ['寝坊とは'], expression: 'proud', portraitToken: 't' };

const failure = async (promise: Promise<unknown>) => {
  const error = await promise.then(
    () => null,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(ApiError);
  return error as ApiError;
};

beforeEach(() => {
  fetchMock.mockReset();
  decode.mockReset().mockResolvedValue();
  HTMLImageElement.prototype.decode = decode;
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('句を頼み、返事を受け取る', async () => {
  fetchMock.mockResolvedValue(Response.json(ku));
  await expect(requestVerse(worry)).resolves.toEqual(ku);
  const [url, init] = fetchMock.mock.lastCall!;
  expect(url).toBe('/api/generate');
  expect(init!.method).toBe('POST');
  expect(JSON.parse(String(init!.body))).toEqual(worry);
});

it('顔は、引換券だけを渡して頼む', async () => {
  const face = { mimeType: 'image/jpeg', data: 'AAAA', galleryToken: 'g' };
  fetchMock.mockResolvedValue(Response.json(face));
  const { image, galleryToken } = await requestPortrait('t', signal);
  expect(galleryToken).toBe('g');
  expect(image.src).toBe('data:image/jpeg;base64,AAAA');
  expect(decode).toHaveBeenCalled();
  const [url, init] = fetchMock.mock.lastCall!;
  expect(url).toBe('/api/portrait');
  expect(JSON.parse(String(init!.body))).toEqual({ portraitToken: 't' });
});

describe('失敗したとき', () => {
  it('サーバーが決めた形のエラーは、種類と文をそのまま使う', async () => {
    const error = { code: 'portrait_disabled', message: '絵師はお休みです。' };
    fetchMock.mockResolvedValue(Response.json({ error }, { status: 503 }));
    expect(await failure(requestPortrait('t', signal))).toMatchObject(error);
  });

  it.each([
    [429, '混み合っています'],
    [500, '準備中'],
    [504, '時間がかかりすぎた'],
    [418, 'うまくいきませんでした'],
  ])('公開先が返す %i は、状態コードから見分ける', async (status, message) => {
    fetchMock.mockResolvedValue(new Response('<html>', { status }));
    expect((await failure(requestVerse(worry))).message).toContain(message);
  });

  it.each([
    ['JSON でない', () => new Response('<html>')],
    ['空', () => Response.json(null)],
    ['知らない種類', () => Response.json({ kind: 'x' })],
    ['行がない', () => Response.json({ kind: 'ku' })],
  ])('成功でも、返事が%sなら失敗にする', async (_, reply) => {
    fetchMock.mockResolvedValue(reply());
    expect((await failure(requestVerse(worry))).message).toContain('うまくいきませんでした');
  });

  it.each([
    [500, 'A server error has occurred', '準備中'],
    [429, 'Too Many Requests', '混み合っています'],
  ])(
    '公開先が、似た形の JSON で %i を返しても、英語の文を出さない',
    async (status, text, message) => {
      const error = { code: String(status), message: text };
      fetchMock.mockResolvedValue(Response.json({ error }, { status }));
      expect((await failure(requestVerse(worry))).message).toContain(message);
    },
  );

  it('絵を開けなければ失敗にする', async () => {
    fetchMock.mockResolvedValue(Response.json({ mimeType: 'image/jpeg', data: 'AAAA' }));
    decode.mockRejectedValue(new DOMException('x', 'EncodingError'));
    expect((await failure(requestPortrait('t', signal))).message).toContain('絵を開けませんでした');
  });

  it('絵のデータがなければ失敗にする', async () => {
    fetchMock.mockResolvedValue(Response.json({ mimeType: 'image/jpeg' }));
    await failure(requestPortrait('t', signal));
  });

  it('通信できなければ、通信を確かめるよう伝える', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    expect((await failure(requestVerse(worry))).message).toContain('通信');
  });

  it('いつまでも返事がなければ、打ち切る', async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(
      (_, init) =>
        new Promise((_resolve, reject) =>
          init!.signal!.addEventListener('abort', () =>
            reject(new DOMException('x', 'AbortError')),
          ),
        ),
    );
    const error = failure(requestVerse(worry));
    await vi.advanceTimersByTimeAsync(30_000);
    expect((await error).message).toContain('時間がかかりすぎた');
  });

  it('取り消したら、通信も止める', async () => {
    const controller = new AbortController();
    fetchMock.mockReturnValue(new Promise(() => {}));
    void requestPortrait('t', controller.signal).catch(() => {});
    controller.abort();
    expect(fetchMock.mock.lastCall![1]!.signal!.aborted).toBe(true);
  });
});
