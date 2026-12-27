import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AdminPost } from '../shared/schema';
import { Admin } from './Admin';
import { failure, later, post, settle, stubFetch } from './test-gallery';

const FLAGGED = 'GET admin/posts?view=flagged&page=1';
const ALL = 'GET admin/posts?view=all&page=1';
const REFUSED = failure(401, 'admin_required', '管理者の合言葉を入れてください。');

const adminPost = (id: string, extra: Partial<AdminPost> = {}): AdminPost => ({
  ...post(id),
  status: 'visible',
  reports: 0,
  restored: false,
  ...extra,
});
const page = (...posts: AdminPost[]) => [200, { posts, hasMore: false }] as const;
const button = (name: string) => screen.getByRole('button', { name });
const card = (text: string) => within(screen.getByText(text).closest('article')!);
const press = async (element: HTMLElement) => {
  fireEvent.click(element);
  await settle();
};
const open = async () => {
  render(<Admin />);
  await settle();
};

afterEach(() => vi.unstubAllGlobals());

describe('合言葉', () => {
  it('入っていなければ合言葉を尋ね、合っていれば一覧を見せる', async () => {
    let isIn = false;
    const calls = stubFetch({
      [FLAGGED]: () => (isIn ? page(adminPost('甲', { reports: 2 })) : REFUSED),
      'POST admin/session': () => {
        isIn = true;
        return [200, { done: true }];
      },
    });
    await open();
    const input = screen.getByLabelText('管理者の合言葉');
    expect(input).toHaveAttribute('type', 'password');
    expect(screen.getByText(/共用のパソコンでは入らないでください/)).toBeInTheDocument();
    fireEvent.change(input, { target: { value: 'ひみつの合言葉' } });
    await press(button('入る'));
    expect(calls).toContainEqual({
      method: 'POST',
      path: 'admin/session',
      body: { password: 'ひみつの合言葉' },
    });
    expect(card('甲の句').getByText(/通報 2 件/)).toBeInTheDocument();
    expect(screen.queryByLabelText('管理者の合言葉')).toBeNull();
  });

  it('違えば伝える', async () => {
    stubFetch({
      [FLAGGED]: REFUSED,
      'POST admin/session': failure(401, 'wrong_password', '合言葉が違います。'),
    });
    await open();
    fireEvent.change(screen.getByLabelText('管理者の合言葉'), { target: { value: 'x' } });
    await press(button('入る'));
    expect(screen.getByText('合言葉が違います。')).toBeInTheDocument();
  });

  it('いつでも出られる', async () => {
    const calls = stubFetch({
      [FLAGGED]: page(adminPost('甲')),
      'DELETE admin/session': [200, { done: true }],
    });
    await open();
    await press(button('出る'));
    expect(calls.at(-1)).toMatchObject({ method: 'DELETE', path: 'admin/session' });
    expect(screen.getByLabelText('管理者の合言葉')).toBeInTheDocument();
    expect(screen.queryByText('甲の句')).toBeNull();
  });

  it('出られなかったら、入ったままだと伝える', async () => {
    stubFetch({ [FLAGGED]: page(adminPost('甲')) });
    await open();
    await press(button('出る'));
    expect(screen.getByText(/まだ入ったまま/)).toBeInTheDocument();
    expect(button('出る')).toBeInTheDocument();
  });

  it('途中で期限が切れたら、合言葉の画面に戻る', async () => {
    stubFetch({ [FLAGGED]: page(adminPost('甲')), 'POST admin/posts/甲/hide': REFUSED });
    await open();
    await press(card('甲の句').getByRole('button', { name: '隠す' }));
    expect(screen.getByLabelText('管理者の合言葉')).toBeInTheDocument();
  });
});

describe('句の操作', () => {
  it('見えている句は隠せ、隠れた句は元に戻せる。変えたら読み直す', async () => {
    let isHidden = false;
    const calls = stubFetch({
      [FLAGGED]: page(),
      [ALL]: () => page(adminPost('甲', { status: isHidden ? 'hidden' : 'visible' })),
      'POST admin/posts/甲/hide': () => {
        isHidden = true;
        return [200, { done: true }];
      },
      'POST admin/posts/甲/restore': () => {
        isHidden = false;
        return [200, { done: true }];
      },
    });
    await open();
    expect(screen.getByText(/確かめる句はありません/)).toBeInTheDocument();
    await press(screen.getByRole('radio', { name: 'すべての句' }));
    await press(card('甲の句').getByRole('button', { name: '隠す' }));
    expect(card('甲の句').getByText(/隠れています/)).toBeInTheDocument();
    expect(card('甲の句').queryByRole('button', { name: '隠す' })).toBeNull();
    await press(card('甲の句').getByRole('button', { name: '元に戻す' }));
    expect(card('甲の句').queryByText(/隠れています/)).toBeNull();
    expect(calls.at(-1)).toMatchObject({ method: 'GET', path: 'admin/posts?view=all&page=1' });
  });

  it('見えている句に通報があれば、問題なしとして 0 件に戻せる', async () => {
    const calls = stubFetch({
      [FLAGGED]: page(adminPost('甲', { reports: 1 })),
      'POST admin/posts/甲/restore': [200, { done: true }],
    });
    await open();
    await press(card('甲の句').getByRole('button', { name: '問題なし' }));
    expect(calls).toContainEqual({
      method: 'POST',
      path: 'admin/posts/甲/restore',
      body: undefined,
    });
  });

  it('操作の返事を待つ間は、見る句を切り替えられず、続きも読めない', async () => {
    const hiding = later();
    stubFetch({
      [FLAGGED]: [200, { posts: [adminPost('甲', { reports: 1 })], hasMore: true }],
      'POST admin/posts/甲/hide': hiding.wait,
    });
    await open();
    await press(card('甲の句').getByRole('button', { name: '隠す' }));
    expect(screen.getByRole('radio', { name: 'すべての句' })).toBeDisabled();
    expect(button('もっと見る')).toBeDisabled();
    await hiding.answer([200, { done: true }]);
    await settle();
    expect(screen.getByRole('radio', { name: 'すべての句' })).toBeEnabled();
  });

  it('操作のあとの読み直しに失敗したら、もう一度、初めから読み直せる', async () => {
    let reads = 0;
    stubFetch({
      [FLAGGED]: () => {
        reads += 1;
        if (reads === 1) return page(adminPost('甲', { reports: 1 }));
        return reads === 2 ? failure(500, 'gallery_failed', 'つながりませんでした。') : page();
      },
      'POST admin/posts/甲/restore': [200, { done: true }],
    });
    await open();
    await press(card('甲の句').getByRole('button', { name: '問題なし' }));
    await press(button('もう一度読み込む'));
    expect(screen.queryByText('甲の句')).toBeNull();
    expect(screen.queryByText('つながりませんでした。')).toBeNull();
  });

  it('消すときは、元に戻せないことを確かめる', async () => {
    let isRemoved = false;
    const calls = stubFetch({
      [FLAGGED]: () => (isRemoved ? page() : page(adminPost('甲', { reports: 1 }))),
      'DELETE admin/posts/甲': () => {
        isRemoved = true;
        return [200, { done: true }];
      },
    });
    await open();
    await press(card('甲の句').getByRole('button', { name: '消す' }));
    expect(card('甲の句').getByText(/元には戻せません/)).toBeInTheDocument();
    expect(calls.some(({ method }) => method === 'DELETE')).toBe(false);
    await press(card('甲の句').getByRole('button', { name: '完全に消す' }));
    expect(calls.some(({ method }) => method === 'DELETE')).toBe(true);
    expect(screen.queryByText('甲の句')).toBeNull();
  });
});
