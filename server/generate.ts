import {
  generateRequestSchema,
  parseKu,
  type GenerateRequest,
  type GenerateResponse,
} from '../shared/schema.js';
import { AppError, errorResponse, jsonResponse } from './errors.js';
import { SafetyBlockedError } from './gemini-errors.js';
import { generateText } from './gemini.js';
import { buildInput, buildInstruction, replyFormat } from './prompt.js';
import { isCare, parseReply } from './reply.js';

/** 作り直しも含めた制限時間 */
const TIMEOUT_MS = 20_000;
const MAX_ATTEMPTS = 2;

export async function handleGenerate(
  request: Request,
  { timeoutMs = TIMEOUT_MS } = {},
): Promise<Response> {
  try {
    const body: unknown = await request.json().catch(() => null);
    const input = generateRequestSchema.safeParse(body);
    if (!input.success) throw new AppError('invalid_input');
    return jsonResponse(await compose(input.data, performance.now() + timeoutMs));
  } catch (error) {
    if (error instanceof AppError) return errorResponse(error.code);
    // 中身に入力が含まれるおそれがあるので、種類だけを残す
    console.error('想定外のエラー', error instanceof Error ? error.name : typeof error);
    return errorResponse('not_ready');
  }
}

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
      if (ku && !isSameVerse(ku.lines, request.previousLines))
        return { ...ku, portraitToken: null };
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
