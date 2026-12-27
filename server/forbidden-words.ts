/**
 * ギャラリーに載せない言葉。見落としは通報で補う。
 * 句に出てきそうな言葉（討ち死に、かたわら、ちょんまげ など）に当たる、短い言葉は入れない
 */
const WORDS = [
  '死ね',
  '氏ね',
  'ぶっ殺',
  'ぶち殺',
  'ぶっころ',
  'ぶちころ',
  '殺すぞ',
  '殺してやる',
  '自殺しろ',
  '首吊れ',
  '首つれ',
  'くたばれ',
  'レイプ',
  '強姦',
  '気違い',
  'キチガイ',
  '基地外',
  '害児',
  '池沼',
  '知恵遅れ',
  '穢多',
  '土人',
  '支那人',
  'チョン公',
  '在日は',
  'どブス',
  'fuck',
  'nigger',
  'faggot',
];

/** 全角・半角、大文字・小文字、ひらがな・カタカナをそろえ、空白・記号・見えない文字を除く */
const normalize = (text: string) =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (kana) => String.fromCharCode(kana.charCodeAt(0) - 0x60))
    .replace(/[\p{Z}\p{P}\p{S}\p{C}]/gu, '');

const FORBIDDEN = WORDS.map(normalize);

/** 句は、行ごとに分けて渡す。行をまたいだだけの並びを、取り違えないようにするため */
export const hasForbiddenWord = (texts: string[]) =>
  texts.map(normalize).some((text) => FORBIDDEN.some((word) => text.includes(word)));
