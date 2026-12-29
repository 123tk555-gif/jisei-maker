import { readFileSync } from 'node:fs';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';

/** 掛け軸を描くところは、別のテストで確かめる */
vi.mock('./components/Scroll', () => ({
  Scroll: ({ lines, face }: { lines: string[]; face: HTMLImageElement | null }) => (
    <section aria-label="できた掛け軸">
      {lines.join('／')} 顔={face?.src.split(',')[1] ?? 'なし'}
    </section>
  ),
}));

interface Call {
  path: string;
  body: Record<string, unknown>;
  signal: AbortSignal;
  reply: (status: number, body: unknown) => Promise<void>;
}
let calls: Call[] = [];
const verse = (lines: string[], portraitToken: string | null = 'token') => ({
  kind: 'ku',
  lines,
  expression: 'proud',
  portraitToken,
  galleryToken: null,
});
const failed = (code: string, message: string) => ({ error: { code, message } });
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const input = () => screen.getByLabelText('今日の出来事');
const scroll = () => screen.getByRole('region', { name: 'できた掛け軸' });
const latest = (path: string) => calls.filter((call) => call.path === path).at(-1)!;

function submit(worry = '寝坊した') {
  fireEvent.change(input(), { target: { value: worry } });
  fireEvent.click(button('一句詠む'));
}

async function showVerse(lines = ['最初の句'], token: string | null = 'token') {
  render(<App />);
  submit();
  await latest('/api/generate').reply(200, verse(lines, token));
}

beforeEach(() => {
  calls = [];
  HTMLImageElement.prototype.decode = async () => {};
  vi.stubGlobal('fetch', (path: string, init: RequestInit) => {
    // ギャラリーは、Gallery.test.tsx で確かめる
    if (path.startsWith('/gallery-api/')) {
      const error = { code: 'gallery_disabled', message: 'ギャラリーはお休みです。' };
      return Promise.resolve(Response.json({ error }, { status: 503 }));
    }
    return new Promise<Response>((resolve) => {
      calls.push({
        path,
        body: JSON.parse(String(init.body)),
        signal: init.signal!,
        reply: (status, body) => act(async () => resolve(Response.json(body, { status }))),
      });
    });
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('最初の画面', () => {
  it('9 人から選べ、初めは信長が選ばれている', () => {
    render(<App />);
    const group = within(screen.getByRole('group', { name: '誰に詠んでもらう？' }));
    const choices = group.getAllByRole('radio');
    expect(choices.map((choice) => choice.closest('label')!.textContent)).toEqual([
      '織田信長（風）豪快・強気',
      '豊臣秀吉（風）陽気・名古屋弁',
      '徳川家康（風）忍耐・教訓',
      '坂本龍馬（風）前向き・土佐弁',
      '西郷隆盛（風）おおらか・薩摩弁',
      '松尾芭蕉（風）風流・五七五',
      '葛飾北斎（風）短気・べらんめえ',
      '紫式部（風）古風・おしとやか',
      '清少納言（風）をかし・毒舌',
    ]);
    expect(choices[0]).toBeChecked();
  });

  it('アプリの名前を見出しに出す', () => {
    render(<App />);
    expect(
      screen.getByRole('heading', { level: 1, name: '歴史的「辞世の句・名言」メーカー' }),
    ).toBeInTheDocument();
  });

  it('18 歳以上の受講生向けであることを伝える', () => {
    render(<App />);
    expect(screen.getByText(/18 歳以上の受講生向け/)).toBeInTheDocument();
  });

  it('AI が作った創作であることを伝える', () => {
    render(<App />);
    expect(
      screen.getByText('AI が作った創作です。実在の人物の発言ではありません。'),
    ).toBeInTheDocument();
  });
});

describe('入力', () => {
  it('Google の AI に送ることと、個人名を書かないことを伝える', () => {
    render(<App />);
    expect(input()).toHaveAccessibleDescription(/個人名や秘密は書かないでください.*Google の AI/);
  });

  it('選んだ人物と出来事を送る', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('radio', { name: /松尾芭蕉/ }));
    submit('　寝坊した ');
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      path: '/api/generate',
      body: { worry: '寝坊した', personaId: 'basho' },
    });
  });

  it('例のボタンで、出来事を入れられる', () => {
    render(<App />);
    fireEvent.click(button('寝坊して遅刻した'));
    expect(input()).toHaveValue('寝坊して遅刻した');
  });

  it.each([
    ['空', ' ', '入れてください'],
    ['61 文字', 'あ'.repeat(61), '60 文字まで'],
  ])('%sなら送らずに、直すところを示す', (_, worry, message) => {
    render(<App />);
    submit(worry);
    expect(calls).toHaveLength(0);
    expect(input()).toBeInvalid();
    expect(input()).toHaveAccessibleDescription(new RegExp(message));
    expect(input()).toHaveFocus();
    fireEvent.change(input(), { target: { value: '寝坊した' } });
    expect(input()).toBeValid();
  });

  it('貼り付けた文のタブや改行の文字は、サーバーに断られないよう空白にする', () => {
    render(<App />);
    submit('寝坊\t遅刻\u2028した');
    expect(input()).toHaveValue('寝坊 遅刻 した');
    expect(calls[0]!.body.worry).toBe('寝坊 遅刻 した');
  });

  it('作っている間は、もう一度送れない', async () => {
    render(<App />);
    submit();
    expect(button(/詠んでいます/)).toBeDisabled();
    fireEvent.submit(input().closest('form')!);
    expect(calls).toHaveLength(1);
    await calls[0]!.reply(200, verse(['句']));
    expect(button('一句詠む')).toBeEnabled();
  });
});

describe('句と顔', () => {
  it('句を先に見せ、顔は届いてから足す', async () => {
    await showVerse(['寝坊とは', '見た証']);
    expect(scroll()).toHaveTextContent('寝坊とは／見た証 顔=なし');
    expect(screen.getByText(/顔を描いています/)).toBeInTheDocument();
    expect(latest('/api/portrait').body).toEqual({ portraitToken: 'token' });
    await latest('/api/portrait').reply(200, { mimeType: 'image/jpeg', data: 'FACE' });
    expect(scroll()).toHaveTextContent('顔=FACE');
    expect(screen.queryByText(/顔を描いています/)).toBeNull();
  });

  it('句ができたら、結果の見出しへ移り、掛け軸が見えるところまで動かす', async () => {
    const scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView');
    await showVerse();
    const heading = screen.getByRole('heading', { name: '詠み上げた一句' });
    expect(heading).toHaveFocus();
    expect(scrollIntoView.mock.contexts).toEqual([heading]);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start' });
    await latest('/api/portrait').reply(200, { mimeType: 'image/jpeg', data: 'FACE' });
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    scrollIntoView.mockRestore();
  });

  it('できたことは読み上げだけで伝え、掛け軸に重ねない', async () => {
    await showVerse();
    expect(screen.getByText('句ができました。')).toHaveClass('visually-hidden');
    fireEvent.click(button('もう一句'));
    expect(screen.getByText('句を詠んでいます…')).not.toHaveClass('visually-hidden');
  });

  it('次の出来事を書いている途中なら、入力の欄から動かさない', async () => {
    render(<App />);
    submit();
    input().focus();
    await calls[0]!.reply(200, verse(['句']));
    expect(input()).toHaveFocus();
  });

  it('引換券がなければ顔を頼まず、絵師は休みと伝える', async () => {
    await showVerse(['句'], null);
    expect(calls).toHaveLength(1);
    expect(screen.getByText(/絵師はお休み/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /顔をもう一度/ })).toBeNull();
  });

  it('顔だけ失敗したら、句を残して、顔だけもう一度試せる', async () => {
    await showVerse();
    await latest('/api/portrait').reply(504, failed('timeout', '時間切れです。'));
    expect(scroll()).toHaveTextContent('最初の句');
    expect(screen.getByText('時間切れです。')).toBeInTheDocument();
    fireEvent.click(button('顔をもう一度描く'));
    expect(calls.map(({ path }) => path)).toEqual([
      '/api/generate',
      '/api/portrait',
      '/api/portrait',
    ]);
    await latest('/api/portrait').reply(200, { mimeType: 'image/jpeg', data: 'FACE' });
    expect(scroll()).toHaveTextContent('顔=FACE');
  });

  it('届いた絵を開けなければ、顔だけもう一度試せる', async () => {
    HTMLImageElement.prototype.decode = () => Promise.reject(new Error('broken'));
    await showVerse();
    await latest('/api/portrait').reply(200, { mimeType: 'image/jpeg', data: 'BAD' });
    expect(scroll()).toHaveTextContent('最初の句 顔=なし');
    expect(screen.queryByText('顔が入りました。')).toBeNull();
    expect(button('顔をもう一度描く')).toBeInTheDocument();
  });

  it.each([
    [400, 'invalid_token'],
    [503, 'portrait_disabled'],
    [500, 'not_ready'],
  ])('試し直しても描けない失敗（%i %s）では、再試行を勧めない', async (status, code) => {
    await showVerse();
    await latest('/api/portrait').reply(status, failed(code, '描けません。'));
    expect(screen.getByText('描けません。')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '顔をもう一度描く' })).toBeNull();
  });
});

describe('もう一句', () => {
  it('入力を書きかえていても、同じ出来事と人物で、直前の句を避けて頼む', async () => {
    await showVerse(['最初の句']);
    fireEvent.change(input(), { target: { value: '別のこと' } });
    fireEvent.click(screen.getByRole('radio', { name: /松尾芭蕉/ }));
    fireEvent.click(button('もう一句'));
    expect(latest('/api/generate').body).toEqual({
      worry: '寝坊した',
      personaId: 'nobunaga',
      previousLines: ['最初の句'],
    });
    expect(input()).toHaveValue('別のこと');
  });

  it('新しい句が届くまで前の句を見せ、届いたら前の顔を取り消して捨てる', async () => {
    await showVerse(['最初の句']);
    const oldPortrait = latest('/api/portrait');
    fireEvent.click(button('もう一句'));
    expect(scroll()).toHaveTextContent('最初の句');
    expect(oldPortrait.signal.aborted).toBe(false);
    await latest('/api/generate').reply(200, verse(['次の句']));
    expect(oldPortrait.signal.aborted).toBe(true);
    await oldPortrait.reply(200, { mimeType: 'image/jpeg', data: 'OLD' });
    expect(scroll()).toHaveTextContent('次の句 顔=なし');
  });

  it('待つ間に前の顔が届いたら、前の句に足す', async () => {
    await showVerse(['最初の句']);
    fireEvent.click(button('もう一句'));
    await latest('/api/portrait').reply(200, { mimeType: 'image/jpeg', data: 'FACE' });
    expect(scroll()).toHaveTextContent('最初の句 顔=FACE');
  });

  it('失敗したら、前の句と顔と入力を残して、理由を伝える', async () => {
    await showVerse(['最初の句']);
    await latest('/api/portrait').reply(200, { mimeType: 'image/jpeg', data: 'FACE' });
    fireEvent.click(button('もう一句'));
    await latest('/api/generate').reply(429, failed('busy', '混み合っています。'));
    expect(screen.getByRole('alert')).toHaveTextContent('混み合っています。');
    expect(scroll()).toHaveTextContent('最初の句 顔=FACE');
    expect(input()).toHaveValue('寝坊した');
    fireEvent.click(button('一句詠む'));
    expect(screen.getByRole('alert')).toBeEmptyDOMElement();
  });
});

describe('深刻な悩み', () => {
  it('句も顔も出さず、いたわる言葉と相談先を見せる', async () => {
    render(<App />);
    submit();
    await calls[0]!.reply(200, { kind: 'care' });
    const heading = screen.getByRole('heading', { name: 'つらい気持ちを抱えていませんか' });
    expect(heading).toHaveFocus();
    const care = within(heading.closest('section')!);
    expect(care.getByRole('link', { name: '0120-061-338' })).toHaveAttribute(
      'href',
      'tel:0120061338',
    );
    expect(care.getByRole('link', { name: '0120-279-338' })).toBeInTheDocument();
    expect(calls).toHaveLength(1);
    expect(screen.queryByRole('region', { name: 'できた掛け軸' })).toBeNull();
  });

  it('見分ける前に失敗したときも、相談先を添える。頼み直したら消す', async () => {
    render(<App />);
    const notice = within(screen.getByRole('alert').parentElement!);
    expect(notice.queryByRole('link')).toBeNull();
    submit();
    await calls[0]!.reply(502, failed('ai_unavailable', 'もう一度お試しください。'));
    expect(notice.getByRole('link', { name: '0120-061-338' })).toHaveAttribute(
      'href',
      'tel:0120061338',
    );
    submit();
    expect(notice.queryByRole('link')).toBeNull();
  });

  it('次の出来事を書いている途中でも、見落とさないよう案内へ移る', async () => {
    render(<App />);
    submit();
    input().focus();
    await calls[0]!.reply(200, { kind: 'care' });
    expect(screen.getByRole('heading', { name: 'つらい気持ちを抱えていませんか' })).toHaveFocus();
  });

  it('前の句と顔を消し、前の顔の依頼も取り消す', async () => {
    await showVerse();
    const oldPortrait = latest('/api/portrait');
    submit('つらい');
    await latest('/api/generate').reply(200, { kind: 'care' });
    expect(oldPortrait.signal.aborted).toBe(true);
    await oldPortrait.reply(200, { mimeType: 'image/jpeg', data: 'OLD' });
    expect(screen.queryByRole('region', { name: 'できた掛け軸' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'もう一句' })).toBeNull();
  });
});

describe('このアプリについて', () => {
  it('創作であること、送り先、保存しないこと、字体の出典、相談先を書く', () => {
    render(<App />);
    const about = screen.getByText('このアプリについて').closest('details')!;
    for (const text of [
      /創作/,
      /Google の AI/,
      /保存しません/,
      /Yuji Syuku/,
      /しっぽり明朝/,
      /SynthID/,
    ]) {
      expect(about).toHaveTextContent(text);
    }
    expect(about).toHaveTextContent('0120-061-338');
  });
});

it('画面を閉じたら、顔の依頼を取り消す', async () => {
  render(<App />).unmount();
  const { unmount } = render(<App />);
  submit();
  await calls[0]!.reply(200, verse(['句']));
  await waitFor(() => expect(latest('/api/portrait')).toBeDefined());
  unmount();
  expect(latest('/api/portrait').signal.aborted).toBe(true);
});

describe('index.html', () => {
  const html = new DOMParser().parseFromString(readFileSync('index.html', 'utf8'), 'text/html');

  it('検索に出ないようにする', () => {
    expect(html.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex');
  });

  it('日本語のページであることを示す', () => {
    expect(html.documentElement.lang).toBe('ja');
  });
});
