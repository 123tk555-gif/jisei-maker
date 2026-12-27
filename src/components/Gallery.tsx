import { useState } from 'react';
import type { GalleryPost, GallerySort } from '../../shared/schema';
import { ApiError, toMessage } from '../lib/api';
import { cheerPost, fetchPosts, reportPost } from '../lib/gallery-api';
import { DISCLAIMER } from '../lib/scroll';
import { usePosts } from '../usePosts';
import { ChoiceBar } from './ChoiceBar';
import { ConfirmButton } from './ConfirmButton';
import { PostCard } from './PostCard';
import { PostList } from './PostList';

const SORTS: Record<GallerySort, string> = { new: '新しい順', cheers: 'あっぱれの多い順' };

interface GalleryProps {
  cheered: ReadonlySet<string>;
  onCheered: (id: string, isCheered: boolean) => void;
}

/** みんなが載せた句の一覧 */
export function Gallery({ cheered, onCheered }: GalleryProps) {
  const [sort, setSort] = useState<GallerySort>('new');
  const listing = usePosts(sort, (page) => fetchPosts(sort, page));
  const [message, setMessage] = useState('');

  /** もう見られない句は一覧から除き、失敗の理由を伝える */
  const act = async (id: string, action: () => Promise<void>) => {
    setMessage('');
    try {
      await action();
    } catch (error) {
      if (error instanceof ApiError && error.code === 'not_found') listing.remove(id);
      setMessage(toMessage(error));
    }
  };

  const toggleCheer = (post: GalleryPost) =>
    act(post.id, async () => {
      const reply = await cheerPost(post.id, !cheered.has(post.id));
      onCheered(post.id, reply.cheered);
      listing.update(post.id, { cheers: reply.cheers });
    });

  return (
    <>
      <p className="note">{DISCLAIMER}</p>
      <ChoiceBar legend="並べ方" name="sort" choices={SORTS} value={sort} onChange={setSort} />
      <PostList listing={listing} empty="まだ句がありません。最初の一句を載せてみませんか。">
        {(post) => (
          <PostCard post={post}>
            <Reactions
              post={post}
              isCheered={cheered.has(post.id)}
              onCheer={() => toggleCheer(post)}
              onReport={(done) =>
                act(post.id, async () => {
                  await reportPost(post.id);
                  done();
                })
              }
            />
          </PostCard>
        )}
      </PostList>
      <div className="notice">
        <p role="alert">{message}</p>
      </div>
    </>
  );
}

interface ReactionsProps {
  post: GalleryPost;
  isCheered: boolean;
  onCheer: () => Promise<void>;
  onReport: (done: () => void) => Promise<void>;
}

function Reactions({ post, isCheered, onCheer, onReport }: ReactionsProps) {
  const [isBusy, setIsBusy] = useState(false);
  const [isReported, setIsReported] = useState(false);

  const run = async (action: () => Promise<void>) => {
    if (isBusy) return;
    setIsBusy(true);
    await action();
    setIsBusy(false);
  };

  return (
    <div className="post-actions">
      {/* 一覧は少し前の数のことがあるので、送った自分の分は必ず数える */}
      <button
        type="button"
        className="cheer"
        aria-pressed={isCheered}
        aria-disabled={isBusy}
        onClick={() => void run(onCheer)}
      >
        あっぱれ {isCheered ? Math.max(post.cheers, 1) : post.cheers}
      </button>
      {isReported ? (
        <p role="status">管理者に知らせました。</p>
      ) : (
        <ConfirmButton
          label="通報"
          question="不適切な句として、管理者に知らせますか？ 取り消せません。"
          confirmLabel="通報する"
          disabled={isBusy}
          onConfirm={() => void run(() => onReport(() => setIsReported(true)))}
        />
      )}
    </div>
  );
}
