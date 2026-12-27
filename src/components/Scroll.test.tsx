import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { drawScroll } from '../lib/scroll';
import { Scroll } from './Scroll';

vi.mock('../lib/scroll', async (original) => ({
  ...(await original<typeof import('../lib/scroll')>()),
  drawScroll: vi.fn(),
}));

const verse = { personaId: 'nobunaga' as const, lines: ['寝坊とは', '天下を夢に', '見た証'] };
const face = new Image();
const load = vi.fn<(font: string, text: string) => Promise<unknown>>();
const draw = vi.mocked(drawScroll);
const click = vi.fn();
const share = vi.fn<(data: ShareData) => Promise<void>>();
const copy = vi.fn<(items: { data: Record<string, Blob> }[]) => Promise<void>>();

const button = (name: string) => screen.getByRole('button', { name });
const ready = () => waitFor(() => expect(button('画像を保存')).toBeEnabled());

function allowCopying() {
  copy.mockResolvedValue();
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { write: copy } });
  vi.stubGlobal(
    'ClipboardItem',
    class {
      constructor(readonly data: Record<string, Blob>) {}
    },
  );
}

function allowSharing(canShare: boolean) {
  Object.assign(navigator, { share, canShare: () => canShare });
}

beforeEach(() => {
  vi.resetAllMocks();
  load.mockResolvedValue([]);
  share.mockResolvedValue();
  Object.defineProperty(document, 'fonts', { configurable: true, value: { load } });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) =>
    done(new Blob(['png'], { type: 'image/png' })),
  );
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    click(this.download, this.href);
  });
  URL.createObjectURL = vi.fn(() => 'blob:scroll');
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  Reflect.deleteProperty(navigator, 'clipboard');
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'share');
  Reflect.deleteProperty(navigator, 'canShare');
  Reflect.deleteProperty(document, 'fonts');
});

describe('掛け軸を見せる', () => {
  it('句と人物の名前を、読み上げられる文章でも置く', async () => {
    render(<Scroll {...verse} face={null} />);
    const text = screen.getByRole('blockquote');
    verse.lines.forEach((line) => expect(text).toHaveTextContent(line));
    expect(screen.getByText('織田信長（風）')).toBeInTheDocument();
    await ready();
  });

  it('句に使う字の字体を読み込んでから描く', async () => {
    let finish = () => {};
    load.mockReturnValue(new Promise((resolve) => (finish = () => resolve([]))));
    render(<Scroll {...verse} face={null} />);
    const loaded = load.mock.calls.map(([, text]) => text).join('');
    [...verse.lines.join('')].forEach((char) => expect(loaded).toContain(char));
    expect(draw).not.toHaveBeenCalled();
    expect(button('画像を保存')).toBeDisabled();
    await act(async () => finish());
    await ready();
    expect(draw).toHaveBeenCalledTimes(1);
  });

  it('字体を読み込めなくても描く', async () => {
    load.mockRejectedValue(new Error('network'));
    render(<Scroll {...verse} face={null} />);
    await ready();
    expect(draw).toHaveBeenCalled();
  });

  it('一部の字体をすぐに読み込めなくても、残りの字体は待つ', async () => {
    const finish: (() => void)[] = [];
    load.mockImplementation((_, text) =>
      text.includes('寝')
        ? Promise.reject(new Error('network'))
        : new Promise((resolve) => finish.push(() => resolve([]))),
    );
    render(<Scroll {...verse} face={null} />);
    await act(async () => {});
    expect(draw).not.toHaveBeenCalled();
    await act(async () => finish.forEach((run) => run()));
    await ready();
    expect(draw).toHaveBeenCalledTimes(1);
  });

  it('字体が遅ければ先に描き、届いたら描き直して画像も作り直す', async () => {
    vi.useFakeTimers();
    const finish: (() => void)[] = [];
    load.mockImplementation(() => new Promise((resolve) => finish.push(() => resolve([]))));
    render(<Scroll {...verse} face={null} />);
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(draw).toHaveBeenCalledTimes(1);
    expect(button('画像を保存')).toBeEnabled();
    await act(async () => finish.forEach((run) => run()));
    expect(draw).toHaveBeenCalledTimes(2);
    expect(HTMLCanvasElement.prototype.toBlob).toHaveBeenCalledTimes(2);
  });

  it('顔が届いたら描き足す', async () => {
    const { rerender } = render(<Scroll {...verse} face={null} />);
    await ready();
    expect(draw.mock.lastCall![1].face).toBeNull();
    rerender(<Scroll {...verse} face={face} />);
    await waitFor(() => expect(draw).toHaveBeenCalledTimes(2));
    expect(draw.mock.lastCall![1].face).toBe(face);
    await ready();
  });

  it('句が変わったら、新しい句を描くまで前の掛け軸を隠す', async () => {
    const { container, rerender } = render(<Scroll {...verse} face={null} />);
    const canvas = container.querySelector('canvas');
    expect(canvas).not.toBeVisible();
    await ready();
    expect(canvas).toBeVisible();
    let finish = () => {};
    load.mockReturnValue(new Promise((resolve) => (finish = () => resolve([]))));
    rerender(<Scroll personaId="basho" lines={['別の句']} face={null} />);
    expect(canvas).not.toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('用意しています');
    await act(async () => finish());
    await ready();
    expect(canvas).toBeVisible();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('顔を描き足す間も、句だけの掛け軸を見せ、保存も共有もできる', async () => {
    allowSharing(true);
    const { container, rerender } = render(<Scroll {...verse} face={null} />);
    await ready();
    load.mockReturnValue(new Promise(() => {}));
    rerender(<Scroll {...verse} face={face} />);
    expect(container.querySelector('canvas')).toBeVisible();
    expect(button('画像を保存')).toBeEnabled();
    expect(button('共有する')).toBeEnabled();
  });

  it('前の句の準備があとから終わっても、新しい句を上書きしない', async () => {
    const finish: (() => void)[] = [];
    load.mockImplementation(() => new Promise((resolve) => finish.push(() => resolve([]))));
    const { rerender } = render(<Scroll {...verse} face={null} />);
    const old = finish.splice(0);
    rerender(<Scroll {...verse} lines={['別の句']} face={null} />);
    await act(async () => finish.forEach((run) => run()));
    await ready();
    await act(async () => old.forEach((run) => run()));
    expect(draw).toHaveBeenCalledTimes(1);
    expect(draw.mock.lastCall![1].lines).toEqual(['別の句']);
  });
});

describe('保存と共有', () => {
  it('PNG の画像として保存する', async () => {
    render(<Scroll {...verse} face={null} />);
    await ready();
    fireEvent.click(button('画像を保存'));
    expect(click).toHaveBeenCalledWith('jisei-nobunaga.png', 'blob:scroll');
  });

  it('共有できる端末では、画像だけを渡す（URL は入れない）', async () => {
    allowSharing(true);
    render(<Scroll {...verse} face={null} />);
    await ready();
    fireEvent.click(button('共有する'));
    const data = share.mock.lastCall![0];
    expect(Object.keys(data)).toEqual(['files']);
    expect(data.files![0]).toMatchObject({ name: 'jisei-nobunaga.png', type: 'image/png' });
  });

  it('共有できない端末では、保存だけを出す', async () => {
    render(<Scroll {...verse} face={null} />);
    await ready();
    expect(screen.queryByRole('button', { name: '共有する' })).toBeNull();
  });

  it('画像を共有できない端末でも、保存だけを出す', async () => {
    allowSharing(false);
    render(<Scroll {...verse} face={null} />);
    await ready();
    expect(screen.queryByRole('button', { name: '共有する' })).toBeNull();
  });

  it('共有をやめたときは、何も言わない', async () => {
    allowSharing(true);
    share.mockRejectedValue(new DOMException('cancel', 'AbortError'));
    render(<Scroll {...verse} face={null} />);
    await ready();
    await act(async () => fireEvent.click(button('共有する')));
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('共有に失敗したら、保存を勧める', async () => {
    allowSharing(true);
    share.mockRejectedValue(new DOMException('no', 'NotAllowedError'));
    render(<Scroll {...verse} face={null} />);
    await ready();
    await act(async () => fireEvent.click(button('共有する')));
    expect(screen.getByRole('status')).toHaveTextContent('共有できませんでした');
  });

  it('共有の画面を開いている間に顔が届いても、失敗を伝える', async () => {
    allowSharing(true);
    let fail = () => {};
    share.mockReturnValue(
      new Promise((_, reject) => (fail = () => reject(new DOMException('no', 'NotAllowedError')))),
    );
    const { rerender } = render(<Scroll {...verse} face={null} />);
    await ready();
    fireEvent.click(button('共有する'));
    rerender(<Scroll {...verse} face={face} />);
    await waitFor(() => expect(draw).toHaveBeenCalledTimes(2));
    await act(async () => fail());
    expect(screen.getByRole('status')).toHaveTextContent('共有できませんでした');
  });

  it('共有に失敗したあとで成功したら、失敗の案内を消す', async () => {
    allowSharing(true);
    share.mockRejectedValueOnce(new DOMException('no', 'NotAllowedError'));
    render(<Scroll {...verse} face={null} />);
    await ready();
    await act(async () => fireEvent.click(button('共有する')));
    expect(screen.getByRole('status')).not.toBeEmptyDOMElement();
    await act(async () => fireEvent.click(button('共有する')));
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('共有の画面が開いている間は、もう一度押せない', async () => {
    allowSharing(true);
    let finish = () => {};
    share.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    render(<Scroll {...verse} face={null} />);
    await ready();
    fireEvent.click(button('共有する'));
    expect(button('共有する')).toBeDisabled();
    await act(async () => finish());
    expect(button('共有する')).toBeEnabled();
  });

  it.each([
    [
      '描く途中で失敗した',
      () =>
        draw.mockImplementation(() => {
          throw new TypeError('x');
        }),
    ],
    [
      'Canvas が使えない',
      () => vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null),
    ],
  ])('%sときも、画像を作れないことを伝える', async (_, breakCanvas) => {
    breakCanvas();
    render(<Scroll {...verse} face={null} />);
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('画像を作れませんでした'),
    );
    expect(button('画像を保存')).toBeDisabled();
  });

  it('描き直しに失敗しても、その前の画像を保存できる', async () => {
    const { rerender } = render(<Scroll {...verse} face={null} />);
    await ready();
    vi.mocked(HTMLCanvasElement.prototype.toBlob).mockImplementation((done) => done(null));
    rerender(<Scroll {...verse} face={face} />);
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('画像を作り直せませんでした'),
    );
    expect(button('画像を保存')).toBeEnabled();
    // 句が変わったら、前の句の画像は渡さない
    rerender(<Scroll {...verse} lines={['別の句']} face={null} />);
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('画像を作れませんでした'),
    );
    expect(button('画像を保存')).toBeDisabled();
  });

  it('画像を作れなければ、そのことを伝える', async () => {
    vi.mocked(HTMLCanvasElement.prototype.toBlob).mockImplementation((done) => done(null));
    render(<Scroll {...verse} face={null} />);
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('画像を作れませんでした'),
    );
    expect(button('画像を保存')).toBeDisabled();
  });
});

describe('X にポスト', () => {
  const link = () => screen.queryByRole('link', { name: 'X の投稿画面を開く' });

  it('画像をコピーし、貼り付け方と投稿画面へのリンクを出す', async () => {
    allowCopying();
    render(<Scroll {...verse} face={null} />);
    await ready();
    expect(link()).toBeNull();
    await act(async () => fireEvent.click(button('X にポスト')));
    expect(copy.mock.lastCall![0][0]!.data['image/png']).toMatchObject({
      name: 'jisei-nobunaga.png',
    });
    expect(screen.getByText(/画像をコピーしました/)).toBeInTheDocument();
    expect(link()!.getAttribute('href')).toContain('https://x.com/intent/tweet?text=');
    expect(link()).toHaveAttribute('target', '_blank');
    expect(link()).toHaveFocus();
    expect(click).not.toHaveBeenCalled();
  });

  it.each([
    ['コピーの機能がない', () => {}],
    [
      'コピーを断られた',
      () => {
        allowCopying();
        copy.mockRejectedValue(new DOMException('no', 'NotAllowedError'));
      },
    ],
  ])('%sときは、保存できたと決めつけず、画像の残し方を伝える', async (_, prepare) => {
    prepare();
    render(<Scroll {...verse} face={null} />);
    await ready();
    await act(async () => fireEvent.click(button('X にポスト')));
    expect(click).not.toHaveBeenCalled();
    const guide = screen.getByText(/画像をコピーできませんでした/);
    // 画面にないボタンは勧めない
    expect(guide).not.toHaveTextContent('共有する');
    expect(guide).toHaveTextContent(/Safari か Chrome/);
    expect(link()).toBeInTheDocument();
  });

  it('共有できる端末では、iPhone の「写真」に入る残し方を伝える', async () => {
    allowCopying();
    allowSharing(true);
    render(<Scroll {...verse} face={null} />);
    await ready();
    await act(async () => fireEvent.click(button('X にポスト')));
    const guide = screen.getByText(/画像をコピーしました/);
    expect(guide).toHaveTextContent(/iPhone や iPad では「共有する」/);
    expect(guide).toHaveTextContent(/Safari か Chrome/);
  });

  it('案内を見せている間に顔が届いたら、案内を残し、コピーし直すよう伝える', async () => {
    allowCopying();
    const { rerender } = render(<Scroll {...verse} face={null} />);
    await ready();
    await act(async () => fireEvent.click(button('X にポスト')));
    expect(screen.queryByText(/画像が新しくなりました/)).toBeNull();
    rerender(<Scroll {...verse} face={face} />);
    await waitFor(() => expect(screen.getByText(/画像が新しくなりました/)).toBeInTheDocument());
    expect(link()).toHaveFocus();
    await act(async () => fireEvent.click(button('X にポスト')));
    expect(screen.queryByText(/画像が新しくなりました/)).toBeNull();
    expect(copy).toHaveBeenCalledTimes(2);
  });

  it('コピーできない端末で顔が届いたら、画像を残し直すよう伝える', async () => {
    const { rerender } = render(<Scroll {...verse} face={null} />);
    await ready();
    await act(async () => fireEvent.click(button('X にポスト')));
    rerender(<Scroll {...verse} face={face} />);
    const notice = await screen.findByText(/画像が新しくなりました/);
    expect(notice).toHaveTextContent('もう一度、画像を端末に残してください');
    expect(notice).not.toHaveTextContent('X にポスト');
  });

  it('句が変わったら、前の句の案内を消す', async () => {
    allowCopying();
    const { rerender } = render(<Scroll {...verse} face={null} />);
    await ready();
    await act(async () => fireEvent.click(button('X にポスト')));
    rerender(<Scroll {...verse} lines={['別の句']} face={null} />);
    await ready();
    expect(link()).toBeNull();
  });
});
