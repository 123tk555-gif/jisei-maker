import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { failure, later, post, settle, stubFetch } from './test-gallery';

vi.mock('./components/Scroll', () => ({ Scroll: () => <p>掛け軸</p> }));

const VERSE = {
  kind: 'ku',
  lines: ['寝坊とは', '見た証'],
  expression: 'proud',
  portraitToken: null,
  galleryToken: 'ku-token',
};
const ME = { 'GET me': [200, { cheered: [] }] } as const;
const STOPPED = failure(503, 'gallery_disabled', 'ギャラリーはお休みです。');
const LIST = 'GET posts?sort=new&page=1';

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const noButton = (name: string | RegExp) =>
  expect(screen.queryByRole('button', { name })).toBeNull();
const click = async (name: string | RegExp) => {
  fireEvent.click(button(name));
  await settle();
};
const card = (text: string) => within(screen.getByText(text).closest('article')!);

async function open() {
  const view = render(<App />);
  await settle();
  return view;
}

async function compose() {
  await open();
  fireEvent.change(screen.getByLabelText('今日の出来事'), { target: { value: '寝坊した' } });
  await click('一句詠む');
}

beforeEach(() => {
  HTMLImageElement.prototype.decode = async () => {};
});
afterEach(() => vi.unstubAllGlobals());

describe('ギャラリーの入口', () => {
  it('動いていれば、句とギャラリーを切り替えられる。書きかけの入力は残る', async () => {
    stubFetch({ ...ME, [LIST]: [200, { posts: [], hasMore: false }] });
    await open();
    fireEvent.change(screen.getByLabelText('今日の出来事'), { target: { value: '書きかけ' } });
    await click('みんなの辞世の句');
    expect(screen.getByRole('heading', { name: 'みんなの辞世の句' })).toHaveFocus();
    expect(button('みんなの辞世の句')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByLabelText('今日の出来事')).not.toBeVisible();
    await click('句を詠む');
    expect(screen.getByLabelText('今日の出来事')).toBeVisible();
    expect(screen.getByLabelText('今日の出来事')).toHaveValue('書きかけ');
  });

  it('止めている間は、入口も載せるボタンも出さない。句は作れる', async () => {
    stubFetch({ 'GET me': STOPPED, 'POST /api/generate': [200, { ...VERSE, galleryToken: null }] });
    await compose();
    expect(screen.getByText('掛け軸')).toBeInTheDocument();
    noButton('みんなの辞世の句');
    noButton('ギャラリーに載せる');
  });

  it('深刻な悩みのときは、載せるボタンを出さない', async () => {
    stubFetch({ ...ME, 'POST /api/generate': [200, { kind: 'care' }] });
    await compose();
    noButton('ギャラリーに載せる');
  });
});

describe('載せる', () => {
  const generate = { ...ME, 'POST /api/generate': [200, VERSE] } as const;
  const DONE = [200, { id: 'a', status: 'visible', isNew: true }] as const;

  it('押すと、だれから見えるかを伝え、出来事は初めは見せない', async () => {
    const calls = stubFetch({ ...generate, 'POST posts': DONE });
    await compose();
    await click('ギャラリーに載せる');
    const form = within(screen.getByRole('form', { name: 'ギャラリーに載せる' }));
    expect(form.getByText(/URL を知っている人のだれからも見えます/)).toBeInTheDocument();
    expect(form.getByText(/句から伝わることがあります/)).toBeInTheDocument();
    expect(form.getByRole('checkbox', { name: /出来事も見せる/ })).not.toBeChecked();
    expect(calls.some(({ path }) => path === 'posts')).toBe(false);
    await click('この内容で載せる');
    expect(calls.at(-1)).toEqual({
      method: 'POST',
      path: 'posts',
      body: { galleryToken: 'ku-token' },
    });
    expect(screen.getByText(/ギャラリーに載せました/)).toBeInTheDocument();
    noButton('この内容で載せる');
  });

  it('呼び名と出来事を付けられる', async () => {
    const calls = stubFetch({ ...generate, 'POST posts': DONE });
    await compose();
    await click('ギャラリーに載せる');
    fireEvent.change(screen.getByLabelText(/呼び名/), { target: { value: ' 寝坊侍 ' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /出来事も見せる.*寝坊した/ }));
    await click('この内容で載せる');
    expect(calls.at(-1)!.body).toEqual({
      galleryToken: 'ku-token',
      nickname: '寝坊侍',
      worry: '寝坊した',
    });
  });

  it('できた顔も一緒に送る', async () => {
    const calls = stubFetch({
      ...ME,
      'POST /api/generate': [200, { ...VERSE, portraitToken: 'p' }],
      'POST /api/portrait': [
        200,
        { mimeType: 'image/jpeg', data: 'FACE', galleryToken: 'face-token' },
      ],
      'POST posts': DONE,
    });
    await compose();
    await click('ギャラリーに載せる');
    expect(screen.queryByText(/顔が入るまで待つ/)).toBeNull();
    await click('この内容で載せる');
    expect(calls.at(-1)!.body).toEqual({
      galleryToken: 'ku-token',
      face: { token: 'face-token', data: 'FACE' },
    });
  });

  it('顔を待っている間は、待てば顔も載ると伝える', async () => {
    const calls = stubFetch({
      ...ME,
      'POST /api/generate': [200, { ...VERSE, portraitToken: 'p' }],
    });
    const answered = globalThis.fetch;
    vi.stubGlobal('fetch', (url: string, init: RequestInit) =>
      url === '/api/portrait' ? new Promise(() => {}) : answered(url, init),
    );
    await compose();
    await click('ギャラリーに載せる');
    expect(screen.getByText(/顔が入るまで待つと、顔も載ります/)).toBeInTheDocument();
    expect(calls.length).toBeGreaterThan(0);
  });

  it('呼び名が長すぎれば、送らずに直すところを示す', async () => {
    const calls = stubFetch(generate);
    await compose();
    await click('ギャラリーに載せる');
    fireEvent.change(screen.getByLabelText(/呼び名/), { target: { value: 'あ'.repeat(21) } });
    await click('この内容で載せる');
    expect(screen.getByLabelText(/呼び名/)).toBeInvalid();
    expect(screen.getByLabelText(/呼び名/)).toHaveAccessibleDescription(/20 文字まで/);
    expect(calls.some(({ path }) => path === 'posts')).toBe(false);
  });

  it('断られたら理由を伝え、入力を残してもう一度送れる', async () => {
    const refused = failure(422, 'forbidden_word', '載せられない言葉が含まれています。');
    stubFetch({ ...generate, 'POST posts': refused });
    await compose();
    await click('ギャラリーに載せる');
    fireEvent.change(screen.getByLabelText(/呼び名/), { target: { value: '寝坊侍' } });
    await click('この内容で載せる');
    expect(screen.getByText('載せられない言葉が含まれています。')).toBeInTheDocument();
    expect(screen.getByLabelText(/呼び名/)).toHaveValue('寝坊侍');
    expect(button('この内容で載せる')).toBeEnabled();
  });

  it('初めにつながらず、利用者の印がなければ、もらい直してから送る', async () => {
    let isBroken = true;
    const calls = stubFetch({
      ...generate,
      'GET me': () => (isBroken ? failure(500, 'not_ready', 'x') : [200, { cheered: [] }]),
      'POST posts': DONE,
    });
    await compose();
    isBroken = false;
    await click('ギャラリーに載せる');
    await click('この内容で載せる');
    expect(calls.slice(-2).map(({ path }) => path)).toEqual(['me', 'posts']);
    expect(screen.getByText(/ギャラリーに載せました/)).toBeInTheDocument();
  });

  it('返事が届かずに送り直し、すでに載っていたら、今の選び方では載っていないと伝える', async () => {
    let count = 0;
    stubFetch({
      ...generate,
      'GET mine': [200, { posts: [] }],
      'POST posts': () =>
        ++count === 1
          ? failure(504, 'timeout', '時間切れです。')
          : [200, { id: 'a', status: 'visible', isNew: false }],
    });
    await compose();
    await click('ギャラリーに載せる');
    const worry = () => screen.getByRole('checkbox', { name: /出来事も見せる/ });
    fireEvent.click(worry());
    await click('この内容で載せる');
    fireEvent.click(worry());
    await click('この内容で載せる');
    expect(screen.queryByText(/ギャラリーに載せました/)).toBeNull();
    expect(screen.getByText(/前に送った内容で、すでに載っています/)).toBeInTheDocument();
    await click('載せた内容を確かめる');
    expect(screen.getByRole('heading', { name: '自分が載せた句' })).toBeVisible();
  });

  it('載せている間は次の句を頼めず、詠んでいる間は載せられない（結果を見失わないように）', async () => {
    const sending = later();
    let verse = later();
    stubFetch({ ...ME, 'POST /api/generate': () => verse.wait(), 'POST posts': sending.wait });
    await compose();
    await verse.answer([200, VERSE]);
    await settle();
    await click('ギャラリーに載せる');

    verse = later();
    await click('もう一句');
    expect(button('この内容で載せる')).toBeDisabled();
    await verse.answer(failure(429, 'busy', '混み合っています。'));
    await settle();

    await click('この内容で載せる');
    expect(button('もう一句')).toBeDisabled();
    expect(button('一句詠む')).toBeDisabled();
    await sending.answer(failure(422, 'forbidden_word', '載せられない言葉が含まれています。'));
    await settle();
    expect(screen.getByText('載せられない言葉が含まれています。')).toBeInTheDocument();
    expect(button('もう一句')).toBeEnabled();
    expect(button('一句詠む')).toBeEnabled();
  });

  it('印をもらう依頼は重ねない（前の印で載せた句を、取り下げられなくなるため）', async () => {
    const me = later();
    let isFirst = true;
    const calls = stubFetch({
      ...generate,
      [LIST]: [200, { posts: [], hasMore: false }],
      'GET me': () => {
        if (!isFirst) return me.wait();
        isFirst = false;
        return failure(500, 'not_ready', 'x');
      },
      'POST posts': DONE,
    });
    await compose();
    await click('みんなの辞世の句');
    await click('句を詠む');
    await click('ギャラリーに載せる');
    await click('この内容で載せる');
    expect(calls.filter(({ path }) => path === 'me')).toHaveLength(2);
    expect(calls.some(({ path }) => path === 'posts')).toBe(false);
    await me.answer([200, { cheered: [] }]);
    await settle();
    expect(calls.at(-1)!.path).toBe('posts');
  });

  it('新しい句ができたら、また初めから載せられる', async () => {
    let count = 0;
    stubFetch({
      ...ME,
      'POST /api/generate': () => [200, { ...VERSE, galleryToken: `ku-${++count}` }],
      'POST posts': DONE,
    });
    await compose();
    await click('ギャラリーに載せる');
    await click('この内容で載せる');
    await click('もう一句');
    expect(button('ギャラリーに載せる')).toBeEnabled();
    expect(screen.queryByText(/ギャラリーに載せました/)).toBeNull();
  });
});

describe('句を待つ間に、ほかの画面を開いたとき', () => {
  const start = async () => {
    const verse = later();
    stubFetch({
      ...ME,
      [LIST]: [200, { posts: [], hasMore: false }],
      'POST /api/generate': verse.wait,
    });
    await compose();
    await click('みんなの辞世の句');
    expect(screen.getByText('句を詠んでいます…')).toBeVisible();
    return verse;
  };

  it('相談の案内が届いたら、見落とさないよう、その画面に移る', async () => {
    const verse = await start();
    await verse.answer([200, { kind: 'care' }]);
    await settle();
    const heading = screen.getByRole('heading', { name: 'つらい気持ちを抱えていませんか' });
    expect(heading).toBeVisible();
    expect(heading).toHaveFocus();
  });

  it('句ができたら知らせ、戻ったときに句の見出しへ移る', async () => {
    const verse = await start();
    await verse.answer([200, VERSE]);
    await settle();
    expect(screen.getByRole('heading', { name: 'みんなの辞世の句' })).toBeVisible();
    const notice = screen.getByText('句ができました。');
    expect(notice).toBeVisible();
    expect(notice).not.toHaveClass('visually-hidden');
    await click('句を詠む');
    expect(screen.getByRole('heading', { name: '詠み上げた一句' })).toHaveFocus();
    // 見たあとは、もう知らせない
    await click('みんなの辞世の句');
    expect(screen.getByText('句ができました。')).toHaveClass('visually-hidden');
  });

  it('ギャラリーの失敗も、同じお知らせの場所に並べて、重ならないようにする', async () => {
    const verse = later();
    stubFetch({
      ...ME,
      [LIST]: [200, { posts: [post('甲')], hasMore: false }],
      'POST posts/甲/cheer': failure(404, 'not_found', 'この句は、もう見られません。'),
      'POST /api/generate': verse.wait,
    });
    await compose();
    await click('みんなの辞世の句');
    fireEvent.click(card('甲の句').getByRole('button', { name: /あっぱれ/ }));
    await settle();
    const notice = screen.getByText('句を詠んでいます…').closest('.notice');
    expect(notice).toContainElement(screen.getByText('この句は、もう見られません。'));
    await click('句を詠む');
    expect(screen.queryByText('この句は、もう見られません。')).toBeNull();
  });

  it('失敗も知らせる', async () => {
    const verse = await start();
    await verse.answer(failure(429, 'busy', '混み合っています。'));
    await settle();
    expect(screen.getByText('混み合っています。')).toBeVisible();
  });
});

describe('一覧', () => {
  const openGallery = async () => {
    await open();
    await click('みんなの辞世の句');
  };

  it('句・人物・呼び名・出来事・顔・あっぱれの数を見せる', async () => {
    const full = post('甲', {
      nickname: '寝坊侍',
      worry: '寝坊した',
      cheers: 3,
      faceUrl: '/gallery-api/faces/x',
    });
    stubFetch({ ...ME, [LIST]: [200, { posts: [full, post('乙')], hasMore: false }] });
    await openGallery();
    const first = card('甲の句');
    expect(first.getByText('織田信長（風）')).toBeInTheDocument();
    expect(first.getByText(/寝坊侍/)).toBeInTheDocument();
    expect(first.getByText(/寝坊した/)).toBeInTheDocument();
    expect(first.getByRole('img')).toHaveAttribute('src', '/gallery-api/faces/x');
    expect(first.getByRole('button', { name: /あっぱれ/ })).toHaveTextContent('3');
    const second = card('乙の句');
    expect(second.getByText(/名無しの浪人/)).toBeInTheDocument();
    expect(second.queryByRole('img')).toBeNull();
    expect(screen.getAllByText(/実在の人物の発言ではありません/).length).toBeGreaterThan(1);
  });

  it('並べ替えると、初めから読み直す', async () => {
    const calls = stubFetch({
      ...ME,
      [LIST]: [200, { posts: [post('甲')], hasMore: false }],
      'GET posts?sort=cheers&page=1': [200, { posts: [post('乙')], hasMore: false }],
    });
    await openGallery();
    fireEvent.click(screen.getByRole('radio', { name: 'あっぱれの多い順' }));
    await settle();
    expect(calls.at(-1)!.path).toBe('posts?sort=cheers&page=1');
    expect(screen.getByText('乙の句')).toBeInTheDocument();
    expect(screen.queryByText('甲の句')).toBeNull();
  });

  it('続きを足す。順番が変わっても、同じ句は 2 回見せない', async () => {
    stubFetch({
      ...ME,
      [LIST]: [200, { posts: [post('甲'), post('乙')], hasMore: true }],
      'GET posts?sort=new&page=2': [200, { posts: [post('乙'), post('丙')], hasMore: false }],
    });
    await openGallery();
    await click('もっと見る');
    expect(screen.getAllByRole('article')).toHaveLength(3);
    noButton('もっと見る');
  });

  it('続きを読めなければ、もう一度そこから読む', async () => {
    let isBroken = true;
    stubFetch({
      ...ME,
      [LIST]: [200, { posts: [post('甲')], hasMore: true }],
      'GET posts?sort=new&page=2': () =>
        isBroken
          ? failure(500, 'gallery_failed', 'つながりませんでした。')
          : [200, { posts: [post('乙')], hasMore: false }],
    });
    await openGallery();
    await click('もっと見る');
    expect(screen.getByText('甲の句')).toBeInTheDocument();
    isBroken = false;
    await click('もう一度読み込む');
    expect(screen.getAllByRole('article')).toHaveLength(2);
  });

  it('まだなければ、そう伝える', async () => {
    stubFetch({ ...ME, [LIST]: [200, { posts: [], hasMore: false }] });
    await openGallery();
    expect(screen.getByText(/まだ句がありません/)).toBeInTheDocument();
  });

  it('読めなければ理由を伝え、もう一度試せる', async () => {
    let isBroken = true;
    stubFetch({
      ...ME,
      [LIST]: () =>
        isBroken
          ? failure(500, 'gallery_failed', 'つながりませんでした。')
          : [200, { posts: [post('甲')], hasMore: false }],
    });
    await openGallery();
    expect(screen.getByText('つながりませんでした。')).toBeInTheDocument();
    isBroken = false;
    await click('もう一度読み込む');
    expect(screen.getByText('甲の句')).toBeInTheDocument();
    expect(screen.queryByText('つながりませんでした。')).toBeNull();
  });
});

describe('あっぱれと通報', () => {
  const openWith = async (replies: Parameters<typeof stubFetch>[0], cheered: string[] = []) => {
    const calls = stubFetch({
      'GET me': [200, { cheered }],
      [LIST]: [200, { posts: [post('甲', { cheers: 3 }), post('乙')], hasMore: false }],
      ...replies,
    });
    await open();
    await click('みんなの辞世の句');
    return calls;
  };
  const cheer = (text = '甲の句') => card(text).getByRole('button', { name: /あっぱれ/ });

  it('送ると数が増え、もう一度押すと取り消す', async () => {
    await openWith({
      'POST posts/甲/cheer': [200, { cheered: true, cheers: 4 }],
      'DELETE posts/甲/cheer': [200, { cheered: false, cheers: 3 }],
    });
    expect(cheer()).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(cheer());
    await settle();
    expect(cheer()).toHaveAttribute('aria-pressed', 'true');
    expect(cheer()).toHaveTextContent('4');
    fireEvent.click(cheer());
    await settle();
    expect(cheer()).toHaveAttribute('aria-pressed', 'false');
    expect(cheer()).toHaveTextContent('3');
  });

  it('前に送った句は、開き直しても送ったと分かる', async () => {
    await openWith({}, ['甲']);
    expect(cheer()).toHaveAttribute('aria-pressed', 'true');
    expect(cheer('乙の句')).toHaveAttribute('aria-pressed', 'false');
  });

  it('もう見られない句は、伝えてから一覧から除く', async () => {
    await openWith({
      'POST posts/甲/cheer': failure(404, 'not_found', 'この句は、もう見られません。'),
    });
    fireEvent.click(cheer());
    await settle();
    expect(screen.queryByText('甲の句')).toBeNull();
    expect(screen.getByText('この句は、もう見られません。')).toBeInTheDocument();
    expect(screen.getByText('乙の句')).toBeInTheDocument();
  });

  it('通報は、確かめてから送る', async () => {
    const calls = await openWith({ 'POST posts/甲/report': [200, { reported: true }] });
    const before = calls.length;
    fireEvent.click(card('甲の句').getByRole('button', { name: '通報' }));
    expect(calls).toHaveLength(before);
    fireEvent.click(card('甲の句').getByRole('button', { name: 'やめる' }));
    fireEvent.click(card('甲の句').getByRole('button', { name: '通報' }));
    fireEvent.click(card('甲の句').getByRole('button', { name: '通報する' }));
    await settle();
    expect(calls.at(-1)).toMatchObject({ method: 'POST', path: 'posts/甲/report' });
    expect(card('甲の句').getByText(/管理者に知らせました/)).toBeInTheDocument();
    expect(card('甲の句').queryByRole('button', { name: '通報' })).toBeNull();
  });
});

describe('自分が載せた句', () => {
  it('止めている間も「このアプリについて」から開き、確かめてから取り下げられる', async () => {
    const calls = stubFetch({
      'GET me': STOPPED,
      'GET mine': [
        200,
        {
          posts: [
            { ...post('甲'), status: 'visible' },
            { ...post('乙'), status: 'hidden' },
          ],
        },
      ],
      'DELETE posts/乙': [200, { withdrawn: true }],
    });
    await open();
    fireEvent.click(screen.getByText('このアプリについて'));
    await click('自分が載せた句を見る');
    expect(screen.getByRole('heading', { name: '自分が載せた句' })).toHaveFocus();
    expect(card('乙の句').getByText(/確認中/)).toBeInTheDocument();
    expect(card('甲の句').queryByText(/確認中/)).toBeNull();
    fireEvent.click(card('乙の句').getByRole('button', { name: '取り下げる' }));
    expect(calls.at(-1)!.method).toBe('GET');
    fireEvent.click(card('乙の句').getByRole('button', { name: '取り下げて消す' }));
    await settle();
    expect(calls.at(-1)).toMatchObject({ method: 'DELETE', path: 'posts/乙' });
    expect(screen.queryByText('乙の句')).toBeNull();
    expect(screen.getByText('甲の句')).toBeInTheDocument();
  });

  it('すでに消えていた句は、伝えてから一覧から除く', async () => {
    stubFetch({
      ...ME,
      'GET mine': [200, { posts: [{ ...post('甲'), status: 'visible' }] }],
      'DELETE posts/甲': failure(404, 'not_found', 'この句は、もう見られません。'),
    });
    await open();
    fireEvent.click(screen.getByText('このアプリについて'));
    await click('自分が載せた句を見る');
    await click('取り下げる');
    await click('取り下げて消す');
    expect(screen.queryByText('甲の句')).toBeNull();
    expect(screen.getByText('この句は、もう見られません。')).toBeInTheDocument();
  });

  it('なければ、同じブラウザで載せた句だけが出ると伝える', async () => {
    stubFetch({ ...ME, 'GET mine': [200, { posts: [] }] });
    await open();
    fireEvent.click(screen.getByText('このアプリについて'));
    await click('自分が載せた句を見る');
    expect(screen.getByText(/このブラウザから載せた句はありません/)).toBeInTheDocument();
  });
});

describe('このアプリについて', () => {
  it('保存するもの、消す時期、利用のきまりを書く', async () => {
    stubFetch(ME);
    await open();
    const about = screen.getByText('このアプリについて').closest('details')!;
    for (const text of [
      /載せないかぎり.*保存しません/,
      /URL を知っている人のだれからも見えます/,
      /提出の確認が終わったら、すべて消します/,
      /Cookie/,
      /IP アドレス/,
      /個人情報/,
      /管理者が消す/,
    ]) {
      expect(about).toHaveTextContent(text);
    }
  });
});
