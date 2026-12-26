export const PERSONA_IDS = ['nobunaga', 'ieyasu', 'ryoma', 'basho'] as const;
export type PersonaId = (typeof PERSONA_IDS)[number];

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
