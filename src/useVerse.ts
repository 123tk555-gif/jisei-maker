import { useEffect, useRef, useState } from 'react';
import type { GenerateRequest, PortraitResponse } from '../shared/schema';
import { ApiError, requestPortrait, requestVerse } from './lib/api';

export type Portrait =
  | { status: 'resting' }
  | { status: 'drawing' }
  | { status: 'done'; face: PortraitResponse }
  | { status: 'failed'; message: string; canRetry: boolean };

/** できた句と、そのもとになった依頼 */
export interface Verse extends Pick<GenerateRequest, 'worry' | 'personaId'> {
  lines: string[];
  portraitToken: string | null;
}

export type Result = { kind: 'care' } | { kind: 'ku'; verse: Verse; portrait: Portrait };

/** 同じ引換券で頼み直しても、描けるようにならない失敗 */
const FINAL_CODES = new Set(['invalid_token', 'portrait_disabled', 'not_ready']);

const toMessage = (error: unknown) =>
  error instanceof ApiError ? error.message : 'うまくいきませんでした。';

/** 句を頼み、できたら続けて顔を頼む。新しい句が届くまでは、前の句と顔をそのまま保つ */
export function useVerse() {
  const [result, setResult] = useState<Result | null>(null);
  const [isComposing, setIsComposing] = useState(false);
  const [error, setError] = useState('');
  const isBusy = useRef(false);
  const portraitRequest = useRef<AbortController | null>(null);

  useEffect(() => () => portraitRequest.current?.abort(), []);

  const drawPortrait = async (verse: Verse) => {
    if (!verse.portraitToken) return;
    portraitRequest.current?.abort();
    const { signal } = (portraitRequest.current = new AbortController());
    const update = (portrait: Portrait) => {
      // 別の句に、前の顔が付くことを防ぐ
      if (!signal.aborted) setResult({ kind: 'ku', verse, portrait });
    };
    update({ status: 'drawing' });
    try {
      update({ status: 'done', face: await requestPortrait(verse.portraitToken, signal) });
    } catch (reason) {
      const canRetry = !(reason instanceof ApiError && FINAL_CODES.has(reason.code));
      update({ status: 'failed', message: toMessage(reason), canRetry });
    }
  };

  const compose = async (request: GenerateRequest) => {
    if (isBusy.current) return;
    isBusy.current = true;
    setIsComposing(true);
    setError('');
    try {
      const reply = await requestVerse(request);
      portraitRequest.current?.abort();
      if (reply.kind === 'care') {
        setResult({ kind: 'care' });
        return;
      }
      const { worry, personaId } = request;
      const { lines, portraitToken } = reply;
      const verse = { worry, personaId, lines, portraitToken };
      if (portraitToken) void drawPortrait(verse);
      else setResult({ kind: 'ku', verse, portrait: { status: 'resting' } });
    } catch (reason) {
      setError(toMessage(reason));
    } finally {
      isBusy.current = false;
      setIsComposing(false);
    }
  };

  return { result, isComposing, error, compose, drawPortrait };
}
