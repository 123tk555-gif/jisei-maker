import '@fontsource/shippori-mincho/index.css';
import '@fontsource/yuji-syuku/index.css';
import { SCROLL_FONTS } from './scroll';

const TIMEOUT_MS = 8_000;

/** 使う字の字体を読み込む。読み込めないときや遅すぎるときは、端末の字体で描けるように先へ進む */
export async function loadScrollFonts(text: string): Promise<void> {
  let timer: number | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = window.setTimeout(resolve, TIMEOUT_MS);
  });
  const fonts = SCROLL_FONTS.map((font) => document.fonts.load(`16px ${font}`, text));
  await Promise.race([Promise.allSettled(fonts), timeout]);
  window.clearTimeout(timer);
}
