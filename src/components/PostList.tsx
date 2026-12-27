import type { ReactNode } from 'react';
import type { GalleryPost } from '../../shared/schema';
import type { usePosts } from '../usePosts';

interface PostListProps<T extends GalleryPost> {
  listing: ReturnType<typeof usePosts<T>>;
  empty: string;
  /** 読み直している間など、続きを読ませないとき */
  disabled?: boolean;
  children: (post: T) => ReactNode;
}

/** 読み込み中・失敗・空・続きを、どの一覧でも同じように見せる */
export function PostList<T extends GalleryPost>(props: PostListProps<T>) {
  const { listing, empty, disabled = false, children } = props;
  const { posts, hasMore, error, isLoadingMore, readMore, retry } = listing;
  return (
    <>
      {posts && posts.length > 0 && (
        <ul className="posts">
          {posts.map((post) => (
            <li key={post.id}>{children(post)}</li>
          ))}
        </ul>
      )}
      <p role="status">
        {!posts && !error && '読み込んでいます…'}
        {posts?.length === 0 && !hasMore && !error && empty}
      </p>
      <p role="alert">{error}</p>
      {error ? (
        <button type="button" disabled={disabled} onClick={retry}>
          もう一度読み込む
        </button>
      ) : (
        hasMore && (
          <button type="button" disabled={disabled || isLoadingMore} onClick={readMore}>
            {isLoadingMore ? '読み込んでいます…' : 'もっと見る'}
          </button>
        )
      )}
    </>
  );
}
