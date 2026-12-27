import type { ReactNode } from 'react';
import { PERSONA_NAMES } from '../../shared/personas';
import type { GalleryPost } from '../../shared/schema';

const DATE = new Intl.DateTimeFormat('ja-JP', {
  month: 'long',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

/** ギャラリーの 1 句を、小さな掛け軸のように見せる */
export function PostCard({ post, children }: { post: GalleryPost; children?: ReactNode }) {
  const name = PERSONA_NAMES[post.personaId];
  return (
    <article className="post" aria-label={`${name}の句`}>
      <div className="post-scroll">
        <blockquote className={post.lines.length > 3 ? 'many-lines' : undefined}>
          {post.lines.map((line, index) => (
            <p key={index}>{line}</p>
          ))}
        </blockquote>
        <p className="post-name">{name}</p>
        {post.faceUrl && (
          <img src={post.faceUrl} alt={`${name}の顔`} width="480" height="640" loading="lazy" />
        )}
      </div>
      <p className="post-author">
        {post.nickname ?? '名無しの浪人'}
        <small>
          <time dateTime={new Date(post.createdAt).toISOString()}>
            {DATE.format(post.createdAt)}
          </time>
        </small>
      </p>
      {post.worry && <p className="post-worry">出来事：{post.worry}</p>}
      {children}
    </article>
  );
}
