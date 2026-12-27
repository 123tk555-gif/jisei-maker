import { readFile } from 'node:fs/promises';
import { portraitRequestSchema, type PortraitResponse } from '../shared/schema.js';
import { AppError, jsonResponse, respond } from './errors.js';
import { issueFaceToken } from './gallery-token.js';
import { generateImage } from './gemini.js';
import { isFromOtherSite } from './origin.js';
import { isPortraitEnabled, readTokenSecret } from './portrait-config.js';
import { buildPortraitInstruction, buildPortraitSubject } from './portrait-prompt.js';
import { verifyPortraitToken } from './portrait-token.js';

/** 本物の AI では 37〜54 秒かかり、60 秒を超えることもあった */
const TIMEOUT_MS = 120_000;

/** Vercel の応答の上限（4.5 MB）に、余裕を持って収める */
const IMAGE_MAX_LENGTH = 4_200_000;

export const handlePortrait = (request: Request, { timeoutMs = TIMEOUT_MS } = {}) =>
  respond(async () => jsonResponse(await draw(request, timeoutMs)));

async function draw(request: Request, timeoutMs: number): Promise<PortraitResponse> {
  // 別のサイトを開いた人のブラウザから、有料の AI を呼ばせない
  if (isFromOtherSite(request)) throw new AppError('wrong_origin');
  if (!isPortraitEnabled()) throw new AppError('portrait_disabled');
  const secret = readTokenSecret();
  if (!secret) throw new AppError('not_ready');

  const body = portraitRequestSchema.safeParse(await request.json().catch(() => null));
  const portrait = body.success && verifyPortraitToken(body.data.portraitToken, secret);
  if (!portrait) throw new AppError('invalid_token');

  const { id, personaId, expression, lines } = portrait;
  const base = await readFile(new URL(`./portraits/${personaId}.jpg`, import.meta.url));
  const image = await generateImage({
    instruction: buildPortraitInstruction(personaId, expression),
    subject: buildPortraitSubject(lines),
    referenceJpeg: base.toString('base64'),
    timeoutMs,
  });
  if (image.data.length > IMAGE_MAX_LENGTH) {
    console.error('顔の絵が大きすぎます', { length: image.data.length });
    throw new AppError('portrait_failed');
  }
  return { ...image, galleryToken: issueFaceToken(id, Buffer.from(image.data, 'base64')) };
}
