-- ギャラリーの表。何度流しても壊れないように書く（npm run db:migrate）
-- 本番の表はまだ作っていない（2026-12-27 時点）ので、作る文に直接足してよい。
-- 作ったあとは、create table if not exists では列が増えないので、alter table ... add column if not exists で足す

create table if not exists gallery_posts (
  id uuid primary key,
  -- 行を改行でつないだもの
  lines text not null,
  persona_id text not null,
  expression text not null,
  nickname text,
  worry text,
  -- 縮めた JPEG
  face bytea,
  -- 載せた人の印を、鍵つきのハッシュに変えたもの
  author_hash text not null,
  status text not null default 'visible' check (status in ('visible', 'hidden')),
  -- 管理者が元に戻した句。通報が増えても、自動では隠さない
  restored boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists gallery_posts_author on gallery_posts (author_hash);

-- あっぱれ。数は行を数えて求める
create table if not exists gallery_cheers (
  post_id uuid not null references gallery_posts (id) on delete cascade,
  visitor_hash text not null,
  primary key (post_id, visitor_hash)
);

create index if not exists gallery_cheers_visitor on gallery_cheers (visitor_hash);

-- 通報。管理者が元に戻したものは cleared にし、数えないが、同じ人の 2 回目を断るために残す
create table if not exists gallery_reports (
  post_id uuid not null references gallery_posts (id) on delete cascade,
  visitor_hash text not null,
  cleared boolean not null default false,
  primary key (post_id, visitor_hash)
);

-- 管理者の操作の記録。句の中身は残さない
create table if not exists gallery_admin_log (
  acted_at timestamptz not null default now(),
  action text not null,
  post_id uuid not null
);

-- 取り下げた・消した句の番号。掲載券の期限が切れるまで、載せ直しを断る
create table if not exists gallery_removed (
  id uuid primary key,
  removed_at timestamptz not null default now()
);

-- 回数を数えるための、接続元のハッシュと時刻
create table if not exists gallery_hits (
  id bigint generated always as identity primary key,
  action text not null,
  source_hash text not null,
  hit_at timestamptz not null default now()
);

create index if not exists gallery_hits_source on gallery_hits (action, source_hash, hit_at);
