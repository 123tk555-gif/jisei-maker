-- ギャラリーの表。何度流しても壊れないように書く（npm run db:migrate）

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
  created_at timestamptz not null default now()
);

-- 取り下げた・消した句の番号。掲載券の期限が切れるまで、載せ直しを断る
create table if not exists gallery_removed (
  id uuid primary key,
  removed_at timestamptz not null default now()
);

-- 回数を数えるための、接続元のハッシュと時刻
create table if not exists gallery_hits (
  action text not null,
  source_hash text not null,
  hit_at timestamptz not null default now()
);

create index if not exists gallery_hits_source on gallery_hits (action, source_hash, hit_at);
