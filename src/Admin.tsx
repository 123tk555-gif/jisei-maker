import { useState, type FormEvent } from 'react';
import type { AdminPost, AdminView } from '../shared/schema';
import { ChoiceBar } from './components/ChoiceBar';
import { ConfirmButton } from './components/ConfirmButton';
import { PostCard } from './components/PostCard';
import { PostList } from './components/PostList';
import { ApiError, toMessage } from './lib/api';
import {
  enterAdmin,
  fetchAdminPosts,
  hidePost,
  leaveAdmin,
  removePost,
  restorePost,
} from './lib/gallery-api';
import { usePosts } from './usePosts';

const VIEWS: Record<AdminView, string> = { flagged: '確かめる句', all: 'すべての句' };

/** 管理者の画面。入っているかは、一覧を読めるかで見分ける */
export function Admin() {
  const [isIn, setIsIn] = useState(true);
  return (
    <main>
      <h1>ギャラリーの管理</h1>
      {isIn ? <Desk onLeft={() => setIsIn(false)} /> : <Entrance onEntered={() => setIsIn(true)} />}
    </main>
  );
}

function Entrance({ onEntered }: { onEntered: () => void }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isSending, setIsSending] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (isSending) return;
    setIsSending(true);
    setError('');
    try {
      await enterAdmin(password);
      onEntered();
    } catch (reason) {
      setError(toMessage(reason));
      setIsSending(false);
    }
  };

  return (
    <form onSubmit={submit}>
      <label htmlFor="password">管理者の合言葉</label>
      <input
        id="password"
        type="password"
        autoComplete="current-password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
      />
      <p className="note">
        入った状態は 12 時間続きます。共用のパソコンでは入らないでください。5 回間違えると、10
        分待つまで入れません。
      </p>
      <p role="alert">{error}</p>
      <button type="submit" className="primary" disabled={isSending}>
        入る
      </button>
    </form>
  );
}

function Desk({ onLeft }: { onLeft: () => void }) {
  const [view, setView] = useState<AdminView>('flagged');
  const [message, setMessage] = useState('');
  const [isBusy, setIsBusy] = useState(false);

  /** 期限が切れていたら、合言葉の画面に戻る */
  const guard = async <T,>(work: Promise<T>): Promise<T> => {
    try {
      return await work;
    } catch (error) {
      if (error instanceof ApiError && error.code === 'admin_required') onLeft();
      throw error;
    }
  };
  const listing = usePosts(view, (page) => guard(fetchAdminPosts(view, page)));

  const act = async (work: () => Promise<unknown>) => {
    setIsBusy(true);
    setMessage('');
    try {
      await guard(work());
    } catch (error) {
      setMessage(toMessage(error));
    }
    // 失敗したときも、ほかで変わっていることがあるので読み直す
    await listing.reload();
    setIsBusy(false);
  };

  const leave = async () => {
    try {
      await leaveAdmin();
      onLeft();
    } catch {
      setMessage('出られませんでした。まだ入ったままです。もう一度「出る」を押してください。');
    }
  };

  return (
    <>
      <button type="button" onClick={() => void leave()}>
        出る
      </button>
      <ChoiceBar
        legend="見る句"
        name="view"
        choices={VIEWS}
        value={view}
        // 操作のあとの読み直しと、切り替えた一覧や続きの読み込みが重ならないようにする
        disabled={isBusy}
        onChange={setView}
      />
      <PostList
        listing={listing}
        disabled={isBusy}
        empty={view === 'flagged' ? '確かめる句はありません。' : 'まだ句がありません。'}
      >
        {(post) => (
          <PostCard post={post}>
            <AdminState post={post} />
            <div className="post-actions">
              {post.status === 'visible' && (
                <button
                  type="button"
                  className="small"
                  disabled={isBusy}
                  onClick={() => void act(() => hidePost(post.id))}
                >
                  隠す
                </button>
              )}
              {(post.status === 'hidden' || post.reports > 0) && (
                <button
                  type="button"
                  className="small"
                  disabled={isBusy}
                  onClick={() => void act(() => restorePost(post.id))}
                >
                  {post.status === 'hidden' ? '元に戻す' : '問題なし'}
                </button>
              )}
              <ConfirmButton
                label="消す"
                question="句・顔・呼び名・出来事を消しますか？ 元には戻せません。"
                confirmLabel="完全に消す"
                disabled={isBusy}
                onConfirm={() => void act(() => removePost(post.id))}
              />
            </div>
          </PostCard>
        )}
      </PostList>
      <div className="notice">
        <p role="alert">{message}</p>
      </div>
    </>
  );
}

function AdminState({ post }: { post: AdminPost }) {
  return (
    <p className="post-state">
      通報 {post.reports} 件{post.status === 'hidden' && '・隠れています'}
      {post.restored && '・元に戻したことがあり、通報では自動で隠れません'}
    </p>
  );
}
