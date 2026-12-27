/**
 * ギャラリーに載せない言葉。見落としは通報で補う。
 * 句は利用者が書き直せないので、ふつうの言葉（死ねば、行きちがい、粘土人形 など）に当たらないよう、
 * 前後の字も見る。どれも normalize したあとの文に当てる
 */
const FORBIDDEN = [
  /(?<!必)死ね(?!ば|ぬ|ど|る|な|ん|ず|ま|む|た|て|よう)/u,
  /(?<!\p{Script=Han})氏ね/u,
  /ぶ[っち](殺|ころ[さしす])/u,
  /殺すぞ|殺してやる|自殺しろ|首[吊つ]れ/u,
  /くたばれ(?!ば|ぬ|ど|る|な|ず)/u,
  /(?<![どぐ])れいぷ|強姦/u,
  /気違い|基地外|知恵遅れ|穢多|支那人|ちょん公|どぶす/u,
  /(?<![\p{Script=Han}\p{Script=Hiragana}])きちがい/u,
  /(?<![障被])害児/u,
  /(?<![粘郷風])土人(?!形)/u,
  /fuck|nigger|faggot/u,
];

/** ひらがなでは「行きちがい」などと見分けられないので、カタカナのまま当てる */
const FORBIDDEN_KATAKANA = /キチガイ/u;

/** 全角・半角と大文字・小文字をそろえ、空白・記号・見えない文字を除く */
const normalize = (text: string) =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\p{Z}\p{P}\p{S}\p{C}\p{Default_Ignorable_Code_Point}]/gu, '');

const toHiragana = (text: string) =>
  text.replace(/[ァ-ヶ]/g, (kana) => String.fromCharCode(kana.charCodeAt(0) - 0x60));

/** 句は、行ごとに分けて渡す。行をまたいだだけの並びを、取り違えないようにするため */
export const hasForbiddenWord = (texts: string[]) =>
  texts.map(normalize).some((text) => {
    const hiragana = toHiragana(text);
    return FORBIDDEN_KATAKANA.test(text) || FORBIDDEN.some((word) => word.test(hiragana));
  });
