export const PERSONA_IDS = ['nobunaga', 'ieyasu', 'ryoma', 'basho'] as const;
export type PersonaId = (typeof PERSONA_IDS)[number];

/** 本人の言葉と取り違えないよう、画面では必ず「（風）」を付ける */
export const PERSONA_NAMES: Record<PersonaId, string> = {
  nobunaga: '織田信長（風）',
  ieyasu: '徳川家康（風）',
  ryoma: '坂本龍馬（風）',
  basho: '松尾芭蕉（風）',
};

/** 落款の字 */
export const PERSONA_SEALS: Record<PersonaId, string> = {
  nobunaga: '信長印',
  ieyasu: '家康印',
  ryoma: '龍馬印',
  basho: '芭蕉印',
};

export const EXPRESSIONS = [
  'dignified',
  'angry',
  'sad',
  'proud',
  'enlightened',
  'surprised',
  'shy',
  'laughing',
] as const;
export type Expression = (typeof EXPRESSIONS)[number];
