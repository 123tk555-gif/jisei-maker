import type { ReactNode } from 'react';
import type { GalleryPost } from '../../shared/schema';
import type { usePosts } from '../usePosts';

interface PostListProps<T extends GalleryPost> {
  listing: ReturnType<typeof usePosts<T>>;
  empty: string;
  children: (post: T) => ReactNode;
}

/** 読み込み中・失敗・空・続きを、どの一覧でも同じように見せる */
export function PostList<T extends GalleryPost>({ listing, empty, children }: PostListProps<T>) {
  const { posts, hasMore, error, isLoadingMore, readMore, reload } = listing;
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
        <button type="button" onClick={() => (posts ? readMore() : void reload())}>
          もう一度読み込む
        </button>
      ) : (
        hasMore && (
          <button type="button" disabled={isLoadingMore} onClick={readMore}>
            {isLoadingMore ? '読み込んでいます…' : 'もっと見る'}
          </button>
        )
      )}
    </>
  );
}
