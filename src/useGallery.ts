import { useEffect, useRef, useState } from 'react';
import { ApiError } from './lib/api';
import { fetchMe } from './lib/gallery-api';

/** failed は、通信などの失敗。あとでつながることがあるので、入口は出しておく */
type Status = 'loading' | 'ready' | 'stopped' | 'failed';

/** ギャラリーが動いているかと、自分があっぱれを送った句を覚える */
export function useGallery() {
  const [status, setStatus] = useState<Status>('loading');
  const [cheered, setCheered] = useState<ReadonlySet<string>>(new Set());

  /** 進んでいる依頼。重ねると、返事のたびに違う印が届き、前の印で載せた句を取り下げられなくなる */
  const pending = useRef<Promise<void> | null>(null);

  const connect = () => {
    pending.current ??= fetchMe()
      .then(
        (me) => {
          setCheered(new Set(me.cheered));
          setStatus('ready');
        },
        (error: unknown) => {
          const isStopped = error instanceof ApiError && error.code === 'gallery_disabled';
          setStatus(isStopped ? 'stopped' : 'failed');
        },
      )
      .finally(() => {
        pending.current = null;
      });
    return pending.current;
  };

  useEffect(() => {
    void connect();
  }, []);

  const markCheered = (id: string, isCheered: boolean) =>
    setCheered((previous) => {
      const next = new Set(previous);
      if (isCheered) next.add(id);
      else next.delete(id);
      return next;
    });

  return {
    isOpen: status === 'ready' || status === 'failed',
    cheered,
    markCheered,
    /** まだつながっていなければ、つなぎ直して、利用者の印をもらう */
    prepare: () => (status === 'ready' ? Promise.resolve() : connect()),
  };
}
