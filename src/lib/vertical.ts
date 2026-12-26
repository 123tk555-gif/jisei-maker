export interface Glyph {
  char: string;
  /** 右に 90 度倒して描く */
  isRotated: boolean;
  /** ます目の真ん中からのずれ。字の大きさを 1 とする */
  dx: number;
  dy: number;
}

const ROTATED = new Set(
  'ー〜～∼〰…‥⋯―—–─━−‐‑‒⸺⸻－＝：；（）［］｛｝＜＞｜「」『』【】〔〕〖〗〈〉《》“”‘’→←',
);
const PUNCTUATION = new Set('、。，．');
const SMALL = new Set('ぁぃぅぇぉっゃゅょゎゕゖァィゥェォッャュョヮヵヶ');

/** 見た目の 1 字ずつに分ける。古いブラウザには Segmenter がない */
const splitCharacters = (text: string) =>
  'Segmenter' in Intl && Intl.Segmenter
    ? Array.from(
        new Intl.Segmenter('ja', { granularity: 'grapheme' }).segment(text),
        (part) => part.segment,
      )
    : [...text];

/** 半角の英数字・記号・カタカナを、全角にそろえる */
const toFullWidth = (text: string) =>
  text
    .replace(/[｡-ﾟ]+/g, (kana) => kana.normalize('NFKC'))
    .replace(/[!-~]/g, (char) => String.fromCharCode(char.charCodeAt(0) + 0xfee0));

/** 1 行を、縦に並べる字に分ける */
export function toVerticalGlyphs(line: string): Glyph[] {
  return splitCharacters(toFullWidth(line.normalize('NFC'))).map((char) => {
    const isRotated = ROTATED.has(char);
    if (PUNCTUATION.has(char)) return { char, isRotated, dx: 0.6, dy: -0.6 };
    if (SMALL.has(char)) return { char, isRotated, dx: 0.1, dy: -0.1 };
    return { char, isRotated, dx: 0, dy: 0 };
  });
}
