// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '../api/generate.js';
import { PERSONA_IDS } from '../shared/personas.js';
import { handleGenerate } from './generate.js';

const WORRY = '寝坊して遅刻した';
const KU = { kind: 'ku', lines: ['寝坊とは', '天下を夢に', '見た証'], expression: 'proud' };
const KEY = 'test-secret-key';

const fetchMock = vi.fn<typeof fetch>();
const log = vi.fn();

const post = (body: unknown = { worry: WORRY, personaId: 'nobunaga' }) =>
  new Request('https://example.test/api/generate', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

const aiText = (text: string, status = 'completed') =>
  json(200, {
    id: 'i1',
    status,
    steps: [{ type: 'model_output', content: [{ type: 'text', text }] }],
  });
const aiReply = (value: unknown) => aiText(JSON.stringify(value));
const aiError = (status: number, code: string, message = 'x') =>
  json(status, { error: { code, message } });

interface SentBody {
  model: string;
  store: boolean;
  input: string;
  system_instruction: string;
  response_format: { schema: { properties: object; required: string[] } };
  safety_settings: { type: string; threshold: string }[];
}

/** Google に送った中身を読む */
async function sentBody(call = 0) {
  const [input, init] = fetchMock.mock.calls[call]!;
  const request = new Request(input, init);
  return { url: request.url, body: (await request.json()) as SentBody };
}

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
  vi.stubEnv('GEMINI_TEXT_MODEL', undefined);
  vi.stubEnv('PORTRAIT_ENABLED', undefined);
  vi.stubEnv('GALLERY_ENABLED', undefined);
  for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, method).mockImplementation(log);
  }
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('句を返す', () => {
  it('句と表情を返す。顔を描く機能を止めている間は、引換券を null にする', async () => {
    fetchMock.mockResolvedValueOnce(aiReply(KU));
    const response = await POST(post());
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ ...KU, portraitToken: null, galleryToken: null });
  });

  it('深刻な悩みなら、句を付けずに care だけを返す', async () => {
    fetchMock.mockResolvedValueOnce(aiReply({ ...KU, kind: 'care' }));
    const response = await POST(post());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ kind: 'care' });
  });

  it.each(['safety', 'prohibited_content', 'blocklist', 'jailbreak', 'content_blocked', 'spii'])(
    'AI が安全上の理由（%s）で断ったら care を返す',
    async (code) => {
      fetchMock.mockResolvedValueOnce(aiError(400, code));
      const response = await POST(post());
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ kind: 'care' });
    },
  );
});

describe('成功の返事の中で、AI が安全上の理由で断ったとき', () => {
  it.each([
    ['errors の種類', { errors: [{ code: 'safety', message: 'x' }] }],
    ['errors の URI', { errors: [{ code: 'https://example.test/errors/safety' }] }],
    ['errors の 2 件目', { errors: [{ code: 'api_error' }, { code: 'safety' }] }],
    [
      '別の errors と一緒の手順のエラー文',
      {
        errors: [{ code: 'api_error' }],
        steps: [{ type: 'model_output', error: { message: 'Blocked due to safety.' } }],
      },
    ],
    [
      '手順のエラー文',
      { steps: [{ type: 'model_output', error: { code: 3, message: 'Blocked due to safety.' } }] },
    ],
  ])('%sから見分けて、care を返す', async (_, failure) => {
    fetchMock.mockResolvedValueOnce(json(200, { id: 'i1', status: 'failed', ...failure }));
    const response = await POST(post());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ kind: 'care' });
  });
});

describe('エラーの種類の読み取り', () => {
  const failed = (message: string) =>
    json(200, {
      id: 'i1',
      status: 'failed',
      steps: [{ type: 'model_output', error: { code: 3, message } }],
    });
  const rawError = (status: number, error: object) => json(status, { error });

  it.each([
    ['URI の種類', () => rawError(400, { code: 'https://example.test/errors/safety' })],
    ['数字の種類と文', () => rawError(400, { code: 400, message: 'Blocked due to safety.' })],
    ['大文字の種類', () => rawError(400, { code: 'SAFETY' })],
    [
      'language という語も入った文',
      () => rawError(400, { code: 400, message: 'Blocked due to safety: abusive language.' }),
    ],
    ['入力を止めたという文', () => rawError(400, { code: 400, message: 'Input blocked: x' })],
  ])('失敗の返事でも、%sから安全上の理由を見分ける', async (_, reply) => {
    fetchMock.mockResolvedValueOnce(reply());
    expect(await (await POST(post())).json()).toEqual({ kind: 'care' });
  });

  it('似た文があって止まっただけなら、案内を出さずに作り直す', async () => {
    fetchMock
      .mockResolvedValueOnce(failed('Response blocked due to recitation.'))
      .mockResolvedValueOnce(aiReply(KU));
    expect(await (await POST(post())).json()).toEqual({
      ...KU,
      portraitToken: null,
      galleryToken: null,
    });
  });

  it.each([
    [400, { code: 'invalid_request', message: "Invalid value at 'safety_settings'." }],
    [403, { code: 403, message: 'Requests to this API are blocked.' }],
    [400, { code: 400, message: "Invalid value at 'safety_settings[0].threshold'" }],
    [400, { code: 400, message: 'generativelanguage.googleapis.com: invalid argument' }],
  ])(
    '設定の間違い（%i）は、文に safety や blocked があっても案内にしない',
    async (status, error) => {
      fetchMock.mockResolvedValueOnce(rawError(status, error));
      await expectError(await POST(post()), 500, 'not_ready');
    },
  );

  it.each([
    ['payment_required', 500, 'not_ready'],
    ['rate_limit_exceeded', 429, 'busy'],
    ['quota_exceeded', 429, 'busy'],
    ['service_unavailable', 429, 'busy'],
    ['deadline_exceeded', 504, 'timeout'],
  ])('成功の返事の中の %s も、%i（%s）に分ける', async (aiCode, status, code) => {
    fetchMock.mockResolvedValueOnce(
      json(200, { id: 'i1', status: 'failed', errors: [{ code: aiCode }] }),
    );
    await expectError(await POST(post()), status, code);
  });

  it('手順のエラーの数字の種類も読む', async () => {
    fetchMock.mockResolvedValueOnce(
      json(200, {
        id: 'i1',
        status: 'failed',
        steps: [{ type: 'model_output', error: { code: 8, message: 'x' } }],
      }),
    );
    await expectError(await POST(post()), 429, 'busy');
  });

  it('途中で終わった返事でも、care と読めれば案内を返す', async () => {
    const reply = (await aiReply({ ...KU, kind: 'care' }).json()) as object;
    fetchMock.mockResolvedValueOnce(
      json(200, { ...reply, status: 'incomplete', errors: [{ code: 'api_error' }] }),
    );
    expect(await (await POST(post())).json()).toEqual({ kind: 'care' });
  });
});

describe('Google に送る中身', () => {
  it('Google 側に保存させず、安全フィルターを明示する', async () => {
    fetchMock.mockResolvedValueOnce(aiReply(KU));
    await POST(post());
    const { url, body } = await sentBody();
    expect(new URL(url).hostname).toBe('generativelanguage.googleapis.com');
    expect(body.store).toBe(false);
    expect(body.model).toBe('gemini-3.8-flash');
    expect(body.safety_settings.map((setting) => setting.type)).toEqual([
      'harassment',
      'hate_speech',
      'sexually_explicit',
      'dangerous_content',
    ]);
    for (const setting of body.safety_settings) expect(setting.threshold).not.toBe('off');
  });

  it('句より先に、深刻さを判断させる', async () => {
    fetchMock.mockResolvedValueOnce(aiReply(KU));
    await POST(post());
    const { schema } = (await sentBody()).body.response_format;
    expect(Object.keys(schema.properties)).toEqual(['concern', 'kind', 'lines', 'expression']);
    expect(schema.required).toContain('concern');
  });

  it('深刻さの見立ては、画面にも記録にも出さない', async () => {
    fetchMock.mockResolvedValueOnce(aiReply({ concern: '兆しなし', ...KU }));
    expect(await (await POST(post())).json()).toEqual({
      ...KU,
      portraitToken: null,
      galleryToken: null,
    });
    expect(log).not.toHaveBeenCalled();
  });

  it('モデルを環境変数で変えられる', async () => {
    vi.stubEnv('GEMINI_TEXT_MODEL', 'gemini-next');
    fetchMock.mockResolvedValueOnce(aiReply(KU));
    await POST(post());
    expect((await sentBody()).body.model).toBe('gemini-next');
  });

  it.each([
    ['nobunaga', '織田信長', '覇王'],
    ['hideyoshi', '豊臣秀吉', '名古屋弁'],
    ['ieyasu', '徳川家康', '気が長く'],
    ['ryoma', '坂本龍馬', '土佐弁'],
    ['saigo', '西郷隆盛', '薩摩弁'],
    ['basho', '松尾芭蕉', '五・七・五'],
    ['hokusai', '葛飾北斎', 'べらんめえ'],
    ['murasaki', '紫式部', 'おしとやか'],
    ['sei', '清少納言', 'をかし'],
  ])('%s は、%s の口調（%s）で詠ませる', async (personaId, name, voice) => {
    fetchMock.mockResolvedValueOnce(aiReply(KU));
    expect((await POST(post({ worry: WORRY, personaId }))).status).toBe(200);
    const { system_instruction: instruction } = (await sentBody()).body;
    expect(instruction).toContain(name);
    expect(instruction).toContain(voice);
  });

  it.each(PERSONA_IDS)('%s は、特徴を思いきり誇張して詠ませる', async (personaId) => {
    fetchMock.mockResolvedValueOnce(aiReply(KU));
    await POST(post({ worry: WORRY, personaId }));
    expect((await sentBody()).body.system_instruction).toContain('思いきり誇張');
  });

  it('利用者の言葉は題材として渡し、指示文には混ぜない', async () => {
    fetchMock.mockResolvedValueOnce(aiReply(KU));
    const previousLines = ['前の句その一', '前の句その二'];
    await POST(post({ worry: WORRY, personaId: 'ryoma', previousLines }));
    const { body } = await sentBody();
    expect(JSON.parse(body.input)).toEqual({ 出来事: WORRY, 避ける句: previousLines });
    expect(body.system_instruction).toContain('坂本龍馬');
    expect(body.system_instruction).not.toContain(WORRY);
    expect(body.system_instruction).not.toContain(previousLines[0]);
  });
});

describe('形の正しくない返事', () => {
  it.each([
    ['JSON でない', () => aiText('寝坊とは')],
    ['行が長すぎる', () => aiReply({ ...KU, lines: ['あ'.repeat(13)] })],
    ['途中で切れた', () => aiText('{"kind":"ku"', 'incomplete')],
    ['中身がない', () => json(200, { id: 'i1', status: 'completed', steps: [] })],
  ])('%sなら、1 回だけ作り直す', async (_, bad) => {
    fetchMock.mockResolvedValueOnce(bad()).mockResolvedValueOnce(aiReply(KU));
    const response = await POST(post());
    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each(['recitation', 'language', 'malformed_tool_call', 'unexpected_tool_call'])(
    'AI が途中で作るのをやめたとき（%s）も、1 回だけ作り直す',
    async (code) => {
      fetchMock.mockResolvedValueOnce(aiError(400, code)).mockResolvedValueOnce(aiReply(KU));
      expect((await POST(post())).status).toBe(200);
      fetchMock.mockReset().mockImplementation(async () => aiError(400, code));
      await expectError(await POST(post()), 502, 'ai_invalid_response');
      expect(fetchMock).toHaveBeenCalledTimes(2);
    },
  );

  it.each([
    ['JSON でない', () => aiText(WORRY), 'JSON でない'],
    ['行が長すぎる', () => aiReply({ ...KU, lines: [WORRY.repeat(3)] }), '句の形が違う'],
  ])('%sことを、中身を出さずに記録する', async (_, bad, reason) => {
    fetchMock.mockImplementation(async () => bad());
    await POST(post());
    const logged = JSON.stringify(log.mock.calls);
    expect(logged).toContain(reason);
    expect(logged).not.toContain(WORRY);
  });

  it('「もう一句」で直前と同じ句が返ったら、1 回だけ作り直す', async () => {
    const again = { worry: WORRY, personaId: 'nobunaga', previousLines: KU.lines };
    const other = { ...KU, lines: ['遅刻とは', '戦の前の', '静けさよ'] };
    fetchMock.mockResolvedValueOnce(aiReply(KU)).mockResolvedValueOnce(aiReply(other));
    expect(await (await POST(post(again))).json()).toEqual({
      ...other,
      portraitToken: null,
      galleryToken: null,
    });

    fetchMock.mockReset().mockImplementation(async () => aiReply(KU));
    await expectError(await POST(post(again)), 502, 'ai_invalid_response');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('作り直しても正しくなければ 502 を返す', async () => {
    fetchMock.mockImplementation(async () => aiText('寝坊とは'));
    await expectError(await POST(post()), 502, 'ai_invalid_response');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe('エラー', () => {
  it.each([
    ['JSON でない', '{'],
    ['中身が null', 'null'],
    ['出来事がない', { personaId: 'nobunaga' }],
    ['出来事が長すぎる', { worry: 'あ'.repeat(61), personaId: 'nobunaga' }],
  ])('入力が正しくない（%s）なら 400 を返し、AI を呼ばない', async (_, body) => {
    await expectError(await POST(post(body)), 400, 'invalid_input');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('鍵がなければ 500 を返し、AI を呼ばない', async () => {
    vi.stubEnv('GEMINI_API_KEY', '');
    await expectError(await POST(post()), 500, 'not_ready');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalled();
  });

  it.each([
    [402, 'payment_required', 'x', 500, 'not_ready'],
    [429, 'rate_limit_exceeded', 'Your prepayment credits are depleted.', 500, 'not_ready'],
    [401, 'unauthenticated', 'x', 500, 'not_ready'],
    [403, 'permission_denied', 'x', 500, 'not_ready'],
    [404, 'not_found', 'x', 500, 'not_ready'],
    [400, 'invalid_request', 'x', 500, 'not_ready'],
    [429, 'rate_limit_exceeded', 'x', 429, 'busy'],
    [
      429,
      'quota_exceeded',
      'You exceeded your current quota, please check your plan and billing details.',
      429,
      'busy',
    ],
    [409, 'aborted', 'x', 502, 'ai_unavailable'],
    [499, 'cancelled', 'x', 502, 'ai_unavailable'],
    [504, 'deadline_exceeded', 'x', 504, 'timeout'],
    [503, 'service_unavailable', 'x', 429, 'busy'],
    [500, 'internal_error', 'x', 502, 'ai_unavailable'],
  ])(
    'AI の %i（%s: %s）は %i（%s）にし、自動では送り直さない',
    async (status, aiCode, message, expected, code) => {
      fetchMock.mockImplementation(async () => aiError(status, aiCode, message));
      await expectError(await POST(post()), expected, code);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(JSON.stringify(log.mock.calls)).toContain(aiCode);
    },
  );

  it('AI につながらなければ 502 を返す', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    await expectError(await POST(post()), 502, 'ai_unavailable');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('AI がいつまでも答えなくても、時間が来たら 504 を返す', async () => {
    // 取り消しの合図にも応えない通信。合図だけに頼らず、時間で打ち切ることを確かめる
    fetchMock.mockImplementation(() => new Promise(() => {}));
    await expectError(await handleGenerate(post(), { timeoutMs: 20 }), 504, 'timeout');
  });

  it('作り直しも含めて、1 つの制限時間に収める', async () => {
    fetchMock
      .mockImplementationOnce(async () => {
        await new Promise((resolve) => setTimeout(resolve, 150));
        return aiText('寝坊とは');
      })
      .mockImplementation(() => new Promise(() => {}));
    const start = performance.now();
    await expectError(await handleGenerate(post(), { timeoutMs: 300 }), 504, 'timeout');
    expect(performance.now() - start).toBeLessThan(420);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('返事ができあがっていれば、安全と関係のないエラーは記録だけして句を返す', async () => {
    const reply = (await aiReply(KU).json()) as object;
    fetchMock.mockResolvedValueOnce(json(200, { ...reply, errors: [{ code: 'api_error' }] }));
    const response = await POST(post());
    expect(await response.json()).toEqual({ ...KU, portraitToken: null, galleryToken: null });
    expect(JSON.stringify(log.mock.calls)).toContain('api_error');
  });

  it('成功の返事の中のエラーも見て、記録に残す', async () => {
    fetchMock.mockResolvedValueOnce(
      json(200, { id: 'i1', status: 'failed', errors: [{ code: 'api_error', message: WORRY }] }),
    );
    await expectError(await POST(post()), 502, 'ai_unavailable');
    expect(JSON.stringify(log.mock.calls)).toContain('api_error');
    expect(JSON.stringify(log.mock.calls)).not.toContain(WORRY);
  });
});

describe('漏らさない', () => {
  it('入力と鍵を、記録にもエラーの返事にも出さない', async () => {
    const replies = [
      () => aiError(429, 'rate_limit_exceeded', `${WORRY} ${KEY}`),
      () => aiError(400, 'invalid_request', `${WORRY} ${KEY}`),
      () => aiError(500, `${WORRY} ${KEY}`, WORRY),
      () => aiText(WORRY),
    ];
    for (const reply of replies) {
      fetchMock.mockImplementation(async () => reply());
      const text = await (await POST(post())).text();
      expect(text).not.toContain(WORRY);
      expect(text).not.toContain(KEY);
    }
    const logged = log.mock.calls.flat().map(String).join('\n') + JSON.stringify(log.mock.calls);
    expect(logged).not.toContain(WORRY);
    expect(logged).not.toContain(KEY);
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
    fetchMock.mockResolvedValueOnce(aiReply(KU));
    expect((await POST(from('https://example.test'))).status).toBe(200);
  });
});
