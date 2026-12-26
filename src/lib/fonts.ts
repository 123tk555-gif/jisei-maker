import '@fontsource/shippori-mincho/index.css';
import '@fontsource/yuji-syuku/index.css';
import { SCROLL_FONTS } from './scroll';

/**
 * 使う字の字体を読み込む。読み込めない字体があっても、端末の字体で描けるので失敗にしない。
 * まとめて頼むと、1 つ失敗しただけで残りを待たずに終わるため、1 字ずつ頼む。
 */
export const loadScrollFonts = (text: string) =>
  Promise.allSettled(
    SCROLL_FONTS.flatMap((font) =>
      [...new Set(text)].map((char) => document.fonts.load(`16px ${font}`, char)),
    ),
  );
