// @vitest-environment node
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as GENERATE } from '../api/generate.js';
import { POST } from '../api/portrait.js';
import { PERSONA_IDS, PERSONA_NAMES } from '../shared/personas.js';
import { signPortraitToken } from './portrait-token.js';
import { handlePortrait } from './portrait.js';

const KEY = 'test-secret-key';
const SECRET = 's'.repeat(32);
const ID = '00000000-0000-4000-8000-000000000001';
const VERSE = ['寝坊とは', '天下を夢に', '見た証'];
const KU = { kind: 'ku', lines: VERSE, expression: 'laughing' };
const JPEG = Buffer.from('new-image').toString('base64');

const fetchMock = vi.fn<typeof fetch>();
const log = vi.fn();

const token = (now = Date.now()) =>
  signPortraitToken(
    { id: ID, lines: VERSE, personaId: 'basho', expression: 'laughing' },
    SECRET,
    now,
  );
const post = (body: unknown = { portraitToken: token() }) =>
  new Request('https://example.test/api/portrait', { method: 'POST', body: JSON.stringify(body) });
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const aiImage = (data = JPEG, extra = {}) =>
  json(200, {
    id: 'i1',
    status: 'completed',
    steps: [{ type: 'model_output', content: [{ type: 'image', mime_type: 'image/jpeg', data }] }],
    ...extra,
  });
const aiError = (status: number, code: string) => json(status, { error: { code, message: 'x' } });

async function expectError(response: Response, status: number, code: string) {
  const body = (await response.json()) as { error: { code: string; message: string } };
  expect({ status: response.status, code: body.error.code }).toEqual({ status, code });
  expect(body.error.message).not.toBe('');
}

beforeEach(() => {
  fetchMock.mockReset();
  log.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  vi.stubEnv('GEMINI_API_KEY', KEY);
  vi.stubEnv('GEMINI_IMAGE_MODEL', undefined);
  vi.stubEnv('PORTRAIT_ENABLED', 'true');
  vi.stubEnv('GALLERY_ENABLED', undefined);
  vi.stubEnv('PORTRAIT_TOKEN_SECRET', SECRET);
  for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, method).mockImplementation(log);
  }
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('顔を返す', () => {
  it('句を作る API が渡した引換券で、顔を描く', async () => {
    fetchMock.mockResolvedValueOnce(
      json(200, {
        id: 'i0',
        status: 'completed',
        steps: [{ type: 'model_output', content: [{ type: 'text', text: JSON.stringify(KU) }] }],
      }),
    );
    const ku = (await (
      await GENERATE(
        new Request('https://example.test/api/generate', {
          method: 'POST',
          body: JSON.stringify({ worry: '寝坊した', personaId: 'basho' }),
        }),
      )
    ).json()) as { portraitToken: string };
    expect(Buffer.from(ku.portraitToken.split('.')[0]!, 'base64url').toString()).not.toContain(
      '寝坊した',
    );

    fetchMock.mockResolvedValueOnce(aiImage());
    const response = await POST(post({ portraitToken: ku.portraitToken }));
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({
      mimeType: 'image/jpeg',
      data: JPEG,
      galleryToken: null,
    });
  });

  it('Google 側に保存させず、人物の基準の絵と、表情と、題材の句を渡す', async () => {
    fetchMock.mockResolvedValueOnce(aiImage());
    await POST(post());
    const [input, init] = fetchMock.mock.calls[0]!;
    const body = (await new Request(input, init).json()) as {
      store: boolean;
      model: string;
      input: { type: string; text?: string; data?: string; mime_type?: string }[];
      response_format: object;
    };
    expect(body.store).toBe(false);
    expect(body.model).toBe('gemini-nano-banana-3');
    expect(body.response_format).toEqual({
      type: 'image',
      mime_type: 'image/jpeg',
      aspect_ratio: '3:4',
      image_size: '1K',
    });
    expect(body.input.filter(({ type }) => type === 'image')).toEqual([
      {
        type: 'image',
        mime_type: 'image/jpeg',
        data: readFileSync('server/portraits/basho.jpg').toString('base64'),
      },
    ]);
    const texts = body.input.filter(({ type }) => type === 'text').map(({ text }) => text!);
    expect(texts[0]).toContain('高笑い');
    expect(texts[0]).not.toContain(VERSE[0]);
    expect(JSON.parse(texts[1]!)).toEqual({ 句: VERSE });
  });

  it('どの人物にも、それぞれの基準の絵がある', async () => {
    const images = new Set<string>();
    for (const personaId of PERSONA_IDS) {
      fetchMock.mockReset();
      fetchMock.mockResolvedValueOnce(aiImage());
      const portraitToken = signPortraitToken(
        { id: ID, lines: VERSE, personaId, expression: 'laughing' },
        SECRET,
      );
      expect((await POST(post({ portraitToken }))).status).toBe(200);
      const [input, init] = fetchMock.mock.calls[0]!;
      const { input: parts } = (await new Request(input, init).json()) as {
        input: { type: string; text?: string; data?: string }[];
      };
      expect(parts[0]!.text).toContain(PERSONA_NAMES[personaId].replace('（風）', ''));
      images.add(parts.find(({ type }) => type === 'image')!.data!);
    }
    expect(PERSONA_IDS).toHaveLength(9);
    expect(images.size).toBe(9);
  });
});

describe('止めているとき', () => {
  it.each([undefined, '', 'false', '1'])('PORTRAIT_ENABLED が %s なら 503', async (value) => {
    vi.stubEnv('PORTRAIT_ENABLED', value);
    await expectError(await POST(post()), 503, 'portrait_disabled');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([undefined, 'short'])('署名の鍵が %s なら 500 にし、記録に残す', async (secret) => {
    const body = { portraitToken: token() };
    vi.stubEnv('PORTRAIT_TOKEN_SECRET', secret);
    await expectError(await POST(post(body)), 500, 'not_ready');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalled();
  });
});

describe('エラー', () => {
  it.each([
    ['引換券がない', {}],
    ['文字でない', { portraitToken: 1 }],
    ['署名が違う', { portraitToken: `${token().split('.')[0]}.x` }],
    ['期限が切れた', { portraitToken: token(Date.now() - 31 * 60_000) }],
    ['長すぎる', { portraitToken: 'a'.repeat(5000) }],
  ])('%sなら 400 を返し、AI を呼ばない', async (_, body) => {
    await expectError(await POST(post(body)), 400, 'invalid_token');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ['safety', 400],
    ['image_safety', 400],
    ['image_prohibited_content', 400],
    ['image_recitation', 400],
    ['image_other', 400],
    ['no_image', 400],
  ])('AI が描くのを断ったら（%s）502 にし、自動では描き直さない', async (code, status) => {
    fetchMock.mockImplementation(async () => aiError(status, code));
    await expectError(await POST(post()), 502, 'portrait_failed');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['絵がない', () => json(200, { id: 'i1', status: 'completed', steps: [] })],
    ['応答の上限を超える', () => aiImage('a'.repeat(4_300_000))],
    [
      '成功の返事の中で断った',
      () => json(200, { id: 'i1', status: 'failed', errors: [{ code: 'image_safety' }] }),
    ],
  ])('%sときも 502 にする', async (_, reply) => {
    fetchMock.mockImplementation(async () => reply());
    await expectError(await POST(post()), 502, 'portrait_failed');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('絵ができていれば、安全と関係のないエラーは記録だけする', async () => {
    fetchMock.mockResolvedValueOnce(aiImage(JPEG, { errors: [{ code: 'api_error' }] }));
    expect((await POST(post())).status).toBe(200);
    expect(JSON.stringify(log.mock.calls)).toContain('api_error');
  });

  it.each([
    [402, 'payment_required', 500, 'not_ready'],
    [429, 'rate_limit_exceeded', 429, 'busy'],
    [500, 'api_error', 502, 'ai_unavailable'],
  ])('AI の %i（%s）は %i（%s）にする', async (status, aiCode, expected, code) => {
    fetchMock.mockImplementation(async () => aiError(status, aiCode));
    await expectError(await POST(post()), expected, code);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('途中で止まった返事でも、続きを頼まない（2 枚分の費用をかけない）', async () => {
    fetchMock.mockImplementation(async () =>
      json(200, { id: 'i1', status: 'requires_continuation', continuation_token: 't', steps: [] }),
    );
    await expectError(await POST(post()), 502, 'portrait_failed');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('時間切れなら 504 を返す', async () => {
    fetchMock.mockImplementation(() => new Promise(() => {}));
    await expectError(await handlePortrait(post(), { timeoutMs: 20 }), 504, 'timeout');
  });

  it('絵は時間がかかるので、120 秒までは待つ', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      fetchMock.mockImplementation(() => new Promise(() => {}));
      const settled = vi.fn();
      const response = POST(post()).finally(settled);
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
      await vi.advanceTimersByTimeAsync(110_000);
      expect(settled).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(10_000);
      await expectError(await response, 504, 'timeout');
    } finally {
      vi.useRealTimers();
    }
  });

  it('句も引換券も、記録に出さない', async () => {
    const portraitToken = token();
    fetchMock.mockImplementation(async () =>
      json(400, { error: { code: VERSE[0], message: `${VERSE.join()} ${portraitToken}` } }),
    );
    await POST(post({ portraitToken }));
    const logged = JSON.stringify(log.mock.calls);
    expect(logged).not.toContain(VERSE[0]);
    expect(logged).not.toContain(portraitToken);
  });
});

describe('句を作る API の引換券', () => {
  const generate = async () => {
    fetchMock.mockResolvedValueOnce(
      json(200, {
        id: 'i0',
        status: 'completed',
        steps: [{ type: 'model_output', content: [{ type: 'text', text: JSON.stringify(KU) }] }],
      }),
    );
    const response = await GENERATE(
      new Request('https://example.test/api/generate', {
        method: 'POST',
        body: JSON.stringify({ worry: '寝坊した', personaId: 'basho' }),
      }),
    );
    return (await response.json()) as { kind: string; portraitToken: string | null };
  };

  it('顔を止めている間は null にし、句は返す', async () => {
    vi.stubEnv('PORTRAIT_ENABLED', '');
    expect(await generate()).toMatchObject({ kind: 'ku', portraitToken: null });
  });

  it('署名の鍵がなくても句は返し、設定漏れを記録する', async () => {
    vi.stubEnv('PORTRAIT_TOKEN_SECRET', '');
    expect(await generate()).toMatchObject({ kind: 'ku', portraitToken: null });
    expect(log).toHaveBeenCalled();
  });
});

describe('送り元', () => {
  const from = (origin: string) => {
    const request = post();
    request.headers.set('host', 'example.test');
    request.headers.set('origin', origin);
    return request;
  };

  it.each(['https://evil.test', 'null', ''])(
    '「%s」なら 403 にし、AI を呼ばない',
    async (origin) => {
      await expectError(await POST(from(origin)), 403, 'wrong_origin');
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it('このアプリの画面なら受け付ける', async () => {
    fetchMock.mockResolvedValueOnce(aiImage());
    expect((await POST(from('https://example.test'))).status).toBe(200);
  });
});
