export const PERSONA_IDS = [
  'nobunaga',
  'hideyoshi',
  'ieyasu',
  'ryoma',
  'saigo',
  'basho',
  'hokusai',
  'murasaki',
  'sei',
] as const;
export type PersonaId = (typeof PERSONA_IDS)[number];

/** 本人の言葉と取り違えないよう、画面では必ず「（風）」を付ける */
export const PERSONA_NAMES: Record<PersonaId, string> = {
  nobunaga: '織田信長（風）',
  hideyoshi: '豊臣秀吉（風）',
  ieyasu: '徳川家康（風）',
  ryoma: '坂本龍馬（風）',
  saigo: '西郷隆盛（風）',
  basho: '松尾芭蕉（風）',
  hokusai: '葛飾北斎（風）',
  murasaki: '紫式部（風）',
  sei: '清少納言（風）',
};

/** 落款の字 */
export const PERSONA_SEALS: Record<PersonaId, string> = {
  nobunaga: '信長印',
  hideyoshi: '秀吉印',
  ieyasu: '家康印',
  ryoma: '龍馬印',
  saigo: '西郷印',
  basho: '芭蕉印',
  hokusai: '北斎印',
  murasaki: '式部印',
  sei: '納言印',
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
