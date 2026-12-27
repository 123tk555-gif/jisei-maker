import { useEffect, useRef, useState } from 'react';
import type { GenerateRequest } from '../shared/schema';
import { ApiError, requestPortrait, requestVerse, toMessage } from './lib/api';

export type Portrait =
  | { status: 'resting' }
  | { status: 'drawing' }
  | { status: 'done'; face: HTMLImageElement; galleryToken: string | null }
  | { status: 'failed'; message: string; canRetry: boolean };

/** できた句と、そのもとになった依頼 */
export interface Verse extends Pick<GenerateRequest, 'worry' | 'personaId'> {
  lines: string[];
  portraitToken: string | null;
  /** ギャラリーに載せるときの券。止めている間は null */
  galleryToken: string | null;
}

export type Result = { kind: 'care' } | { kind: 'ku'; verse: Verse; portrait: Portrait };

/** 同じ引換券で頼み直しても、描けるようにならない失敗 */
const FINAL_CODES = new Set(['invalid_token', 'portrait_disabled', 'not_ready']);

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
      const { image, galleryToken } = await requestPortrait(verse.portraitToken, signal);
      update({ status: 'done', face: image, galleryToken });
    } catch (reason) {
      const canRetry = !(reason instanceof ApiError && FINAL_CODES.has(reason.code));
      update({ status: 'failed', message: toMessage(reason), canRetry });
    }
  };

  /** 届いたものの種類を返す。失敗したときと、二重に頼まれたときは null */
  const compose = async (request: GenerateRequest): Promise<Result['kind'] | null> => {
    if (isBusy.current) return null;
    isBusy.current = true;
    setIsComposing(true);
    setError('');
    try {
      const reply = await requestVerse(request);
      portraitRequest.current?.abort();
      if (reply.kind === 'care') {
        setResult({ kind: 'care' });
        return 'care';
      }
      const { worry, personaId } = request;
      const { lines, portraitToken, galleryToken } = reply;
      const verse = { worry, personaId, lines, portraitToken, galleryToken };
      if (portraitToken) void drawPortrait(verse);
      else setResult({ kind: 'ku', verse, portrait: { status: 'resting' } });
      return 'ku';
    } catch (reason) {
      setError(toMessage(reason));
      return null;
    } finally {
      isBusy.current = false;
      setIsComposing(false);
    }
  };

  return { result, isComposing, error, compose, drawPortrait };
}
