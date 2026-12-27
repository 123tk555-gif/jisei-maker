import { z } from 'zod';
import { EXPRESSIONS, PERSONA_IDS, type PersonaId } from './personas.js';

export const WORRY_MAX_LENGTH = 60;
export const LINE_MAX_LENGTH = 12;
export const LINES_MAX_COUNT = 4;

/** 絵文字なども 1 文字と数える（`length` は 2 と数えることがある） */
export const countCharacters = (text: string) => [...text].length;

/** 改行などの制御文字を含まない、1 行の文字列 */
const singleLine = (maxLength: number) =>
  z
    .string()
    .trim()
    .min(1)
    .refine((text) => countCharacters(text) <= maxLength)
    .refine((text) => !/[\p{Cc}\u2028\u2029]/u.test(text));

/** ほかの人にも見せる 1 行。並びを逆に見せる文字と、何も見えないものを断る */
const publicLine = (maxLength: number) =>
  singleLine(maxLength)
    .refine((text) => !/\p{Bidi_Control}/u.test(text))
    .refine((text) => /[^\p{Z}\p{C}\p{Default_Ignorable_Code_Point}\u2800]/u.test(text));

const linesSchema = z.array(publicLine(LINE_MAX_LENGTH)).min(1).max(LINES_MAX_COUNT);

export const generateRequestSchema = z.object({
  worry: singleLine(WORRY_MAX_LENGTH),
  personaId: z.enum(PERSONA_IDS),
  previousLines: linesSchema.optional(),
});
export type GenerateRequest = z.infer<typeof generateRequestSchema>;

const verseFields = { lines: linesSchema, expression: z.enum(EXPRESSIONS) };

/** 顔を描くのに要る、句と人物と表情 */
export const kuFields = { ...verseFields, personaId: z.enum(PERSONA_IDS) };

const kuSchema = z.object({ kind: z.literal('ku'), ...verseFields });
export type Ku = z.infer<typeof kuSchema>;

export type GenerateResponse =
  (Ku & { portraitToken: string | null; galleryToken: string | null }) | { kind: 'care' };

export const portraitRequestSchema = z.object({ portraitToken: z.string().max(4000) });
/** galleryToken は、描いた顔をギャラリーに載せるときの券 */
export type PortraitResponse = { mimeType: string; data: string; galleryToken: string | null };

export const NICKNAME_MAX_LENGTH = 20;

export const galleryPostRequestSchema = z.object({
  galleryToken: z.string().max(4000),
  face: z.object({ token: z.string().max(4000), data: z.string() }).optional(),
  nickname: publicLine(NICKNAME_MAX_LENGTH).optional(),
  /** 本人が「出来事も見せる」を選んだときだけ送る */
  worry: publicLine(WORRY_MAX_LENGTH).optional(),
});
export type GalleryPostRequest = z.infer<typeof galleryPostRequestSchema>;
export type GalleryPostResponse = { id: string; status: 'visible' | 'hidden' };

/** AI の返事が決めた形の句なら返し、違えば null を返す */
export function parseKu(value: unknown, personaId: PersonaId): Ku | null {
  const result = kuSchema.safeParse(value);
  if (!result.success) return null;
  if (personaId === 'basho' && result.data.lines.length !== 3) return null;
  return result.data;
}
