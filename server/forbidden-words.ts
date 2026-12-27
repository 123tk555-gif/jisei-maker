/*
 * ギャラリーに載せない言葉。
 * 句は利用者が書き直せないので、ふつうの言葉（死ねば、天気違い、粘土人形 など）は止めない。
 * 迷う言葉は入れず、見落としは通報で補う
 */

/** 「死ねば」「死ねない」のような、命令ではない活用の続き。「死ねばか」は悪口とみなす */
const INFLECTION =
  'ば(?![かば])|ぬ|ど|る|ない|なか|なく|なき|なん|ん|ず|ます|ませ|まい|む|た|て|よう|そう';

/** 命令の形の悪口。読点などを区切り（|）として残した、ひらがなの文に当てる */
const COMMANDS = [
  new RegExp(`(?<!必)死\\|?ね(?!${INFLECTION})`, 'u'),
  new RegExp(`くたばれ(?!${INFLECTION})`, 'u'),
  new RegExp(`首\\|?を?\\|?吊れ(?!${INFLECTION})`, 'u'),
];

/** 記号を除いた、ひらがなの文に当てる。漢字の途中に当たるものは、直前の漢字を見て除く */
const WORDS = [
  /(?<!\p{Script=Han})(氏ね|気違い|害児(?!童)|土人(?!形))/u,
  /ぶ[っち](殺|ころ[さしす])/u,
  /(?<![息間暇時]を)殺(すぞ|してやる)/u,
  /自殺を?しろ|強姦|知恵遅れ|穢多|支那人|ちょん公/u,
  /fuck|nigger|faggot/u,
];

/** ひらがなでは「行きちがい」「どぶすくい」などと見分けられないので、カタカナのまま当てる */
const KATAKANA_WORDS = [
  /キチガイ/u,
  /(?<!\p{Script=Katakana})レイプ(?!\p{Script=Katakana})/u,
  /[ドど]ブス(?!\p{Script=Katakana})/u,
];

const toHiragana = (text: string) =>
  text.replace(/[ァ-ヶ]/g, (kana) => String.fromCharCode(kana.charCodeAt(0) - 0x60));

function isForbidden(text: string): boolean {
  // 全角・半角と大文字・小文字をそろえ、見えない文字を除き、空白と記号は区切りにする
  const marked = text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\p{C}\p{Default_Ignorable_Code_Point}]/gu, '')
    .replace(/[\p{Z}\p{P}\p{S}]+/gu, '|');
  const plain = marked.replaceAll('|', '');
  const matches = (patterns: RegExp[], target: string) => patterns.some((p) => p.test(target));
  return (
    matches(COMMANDS, toHiragana(marked)) ||
    matches(WORDS, toHiragana(plain)) ||
    matches(KATAKANA_WORDS, plain)
  );
}

/** 句は、行ごとに分けて渡す。行をまたいだだけの並びを、取り違えないようにするため */
export const hasForbiddenWord = (texts: string[]) => texts.some(isForbidden);
