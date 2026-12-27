import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { GalleryPost } from '../shared/schema';
import { toMessage } from './lib/api';

interface Listing<T> {
  key: string;
  posts: T[];
  page: number;
  hasMore: boolean;
}

/** 句の一覧を 1 ページずつ読む。key が変わったら、初めから読み直す */
export function usePosts<T extends GalleryPost>(
  key: string,
  load: (page: number) => Promise<{ posts: T[]; hasMore: boolean }>,
) {
  const [listing, setListing] = useState<Listing<T> | null>(null);
  const [failure, setFailure] = useState<{ key: string; page: number; message: string } | null>(
    null,
  );
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  /** 最後に始めた読み込み。それより前の返事は、遅れて届いても捨てる */
  const latest = useRef<object | null>(null);

  const read = (page: number) => {
    const current = (latest.current = {});
    return load(page)
      .then(
        (reply) => {
          if (latest.current !== current) return;
          setFailure(null);
          setListing((previous) => {
            const before = page > 1 && previous?.key === key ? previous.posts : [];
            // 読む間に順番が変わっても、同じ句を 2 回見せない
            const known = new Set(before.map(({ id }) => id));
            const added = reply.posts.filter(({ id }) => !known.has(id));
            return { key, posts: [...before, ...added], page, hasMore: reply.hasMore };
          });
        },
        (error: unknown) => {
          if (latest.current === current) setFailure({ key, page, message: toMessage(error) });
        },
      )
      .finally(() => {
        // 途中で並べ方を変えても、続きのボタンが押せないままにならないようにする
        if (latest.current === current) setIsLoadingMore(false);
      });
  };

  const readFirst = useEffectEvent(() => read(1));
  useEffect(() => {
    void readFirst();
  }, [key]);
  useEffect(
    () => () => {
      latest.current = null;
    },
    [],
  );

  const shown = listing?.key === key ? listing : null;
  const change = (edit: (posts: T[]) => T[]) =>
    setListing((previous) => previous && { ...previous, posts: edit(previous.posts) });

  return {
    /** 初めの読み込みが終わるまでは null */
    posts: shown?.posts ?? null,
    hasMore: shown?.hasMore ?? false,
    error: failure?.key === key ? failure.message : '',
    isLoadingMore,
    reload: () => read(1),
    /** 失敗したページを、もう一度読む */
    retry: () => void read(failure?.page ?? 1),
    readMore: () => {
      setIsLoadingMore(true);
      void read((shown?.page ?? 0) + 1);
    },
    update: (id: string, part: Partial<T>) =>
      change((posts) => posts.map((post) => (post.id === id ? { ...post, ...part } : post))),
    remove: (id: string) => change((posts) => posts.filter((post) => post.id !== id)),
  };
}
