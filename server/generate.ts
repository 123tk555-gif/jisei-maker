import { randomUUID } from 'node:crypto';
import {
  generateRequestSchema,
  parseKu,
  type GenerateRequest,
  type GenerateResponse,
} from '../shared/schema.js';
import { AppError, jsonResponse, respond } from './errors.js';
import { issueKuToken } from './gallery-token.js';
import { SafetyBlockedError } from './gemini-errors.js';
import { generateText } from './gemini.js';
import { isFromOtherSite } from './origin.js';
import { isPortraitEnabled, readTokenSecret } from './portrait-config.js';
import { signPortraitToken, type Portrait } from './portrait-token.js';
import { buildInput, buildInstruction, replyFormat } from './prompt.js';
import { isCare, parseReply } from './reply.js';

/** 作り直しも含めた制限時間 */
const TIMEOUT_MS = 20_000;
const MAX_ATTEMPTS = 2;

export const handleGenerate = (request: Request, { timeoutMs = TIMEOUT_MS } = {}) =>
  respond(async () => {
    // 別のサイトを開いた人のブラウザから、有料の AI を呼ばせない
    if (isFromOtherSite(request)) throw new AppError('wrong_origin');
    const input = generateRequestSchema.safeParse(await request.json().catch(() => null));
    if (!input.success) throw new AppError('invalid_input');
    return jsonResponse(await compose(input.data, performance.now() + timeoutMs));
  });

async function compose(request: GenerateRequest, deadline: number): Promise<GenerateResponse> {
  try {
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      const text = await generateText({
        instruction: buildInstruction(request.personaId),
        input: buildInput(request),
        schema: replyFormat,
        timeoutMs: deadline - performance.now(),
      });
      const reply = parseReply(text);
      if (isCare(reply)) return { kind: 'care' };
      const ku = parseKu(reply, request.personaId);
      const isRepeated = ku !== null && isSameVerse(ku.lines, request.previousLines);
      if (ku && !isRepeated) {
        const { lines, expression } = ku;
        const verse = { id: randomUUID(), lines, expression, personaId: request.personaId };
        const galleryToken = issueKuToken(verse, request.worry);
        return { ...ku, portraitToken: issuePortraitToken(verse), galleryToken };
      }
      // 中身には入力が含まれるおそれがあるので、理由だけを残す
      const reason = reply === null ? 'JSON でない' : isRepeated ? '直前と同じ句' : '句の形が違う';
      console.warn('AI の返事を使えない', { attempt, reason });
    }
  } catch (error) {
    // 深刻な悩みを入れた人に、案内が出ないことを防ぐ
    if (error instanceof SafetyBlockedError) return { kind: 'care' };
    throw error;
  }
  throw new AppError('ai_invalid_response');
}

const isSameVerse = (lines: string[], previousLines: string[] = []) =>
  lines.join('\n') === previousLines.join('\n');

/** 顔を描く引換券を作る。描けないときは null にし、句だけでも見せられるようにする */
function issuePortraitToken(verse: Portrait): string | null {
  const secret = isPortraitEnabled() ? readTokenSecret() : null;
  return secret && signPortraitToken(verse, secret);
}
