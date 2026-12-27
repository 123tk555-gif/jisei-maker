import { useState } from 'react';
import { toMessage } from '../lib/api';
import { fetchMine, withdrawPost } from '../lib/gallery-api';
import { usePosts } from '../usePosts';
import { ConfirmButton } from './ConfirmButton';
import { PostCard } from './PostCard';
import { PostList } from './PostList';

const loadMine = async () => ({ ...(await fetchMine()), hasMore: false });

/** 自分が載せた句の一覧。隠れた句も見せ、取り下げられるようにする */
export function MyPosts() {
  const listing = usePosts('mine', loadMine);
  const [message, setMessage] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const withdraw = async (id: string) => {
    setBusyId(id);
    try {
      await withdrawPost(id);
      listing.remove(id);
      setMessage('取り下げました。一覧から消えるまで、少し時間がかかることがあります。');
    } catch (error) {
      setMessage(toMessage(error));
    }
    setBusyId(null);
  };

  return (
    <>
      <p className="note">このブラウザから載せた句だけが出ます。取り下げると、中身ごと消えます。</p>
      <PostList listing={listing} empty="このブラウザから載せた句はありません。">
        {(post) => (
          <PostCard post={post}>
            {post.status === 'hidden' && (
              <p className="post-state">確認中です。ほかの人には見えません。</p>
            )}
            <div className="post-actions">
              <ConfirmButton
                label="取り下げる"
                question="この句を消しますか？ 元には戻せません。"
                confirmLabel="取り下げて消す"
                disabled={busyId === post.id}
                onConfirm={() => void withdraw(post.id)}
              />
            </div>
          </PostCard>
        )}
      </PostList>
      <div className="notice">
        <p role="status">{message}</p>
      </div>
    </>
  );
}
