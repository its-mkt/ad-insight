-- ===============================================================
-- ad-insight 개선 제안 — 키워드·광고그룹·캠페인·소재·카테고리에 남기는 제안·답글·처리 상태 (2026-12-16)
-- Supabase 대시보드 > SQL Editor 에 붙여넣고 [Run] — 여러 번 실행해도 된다
--
-- 읽기·쓰기는 서버 함수(proposals)만 서비스 키로 한다 (RLS 를 켜고 정책을 두지 않아 직접 접근은 모두 막힌다)
-- 작성·답글·열람은 대시보드를 보는 모든 등급, 상태 변경은 에디터·마스터 (2026-12-16 사용자 결정)
-- ===============================================================

create table if not exists public.keyword_proposals (
  id bigint generated always as identity primary key,
  site text not null check (site in ('itket', 'oncore')),
  target text not null default 'keyword' check (target in ('keyword', 'adgroup', 'campaign', 'creative', 'category')),
  media text not null default '',                -- 카테고리는 매체가 없다
  campaign text not null default '',
  adgroup text not null default '',
  keyword text not null default '',              -- 키워드 · 소재 대표 제목 · 카테고리 이름 (광고그룹·캠페인은 빈 값)
  match text not null default '',                -- 키워드 일치 유형 · 소재 ID
  kind text not null check (kind in ('stop', 'bid', 'budget', 'edit', 'keep', 'etc')), -- 중지 · 입찰가 · 예산 · 문구·이미지 교체 · 유지·확대 · 기타
  status text not null default 'open' check (status in ('open', 'review', 'done', 'hold')), -- 대기 · 검토 중 · 반영 · 보류
  body text not null check (char_length(body) between 1 and 500),
  snapshot jsonb not null,                       -- 제안할 때 화면에 보이던 값 { period, cost, imp, clk, conv, bid, quotes(카테고리만) }
  author_id text not null,                       -- 확인된 계정 (gw:아이디 또는 Supabase uid) — 화면에는 보내지 않는다
  author_name text not null default '',
  author_team text not null default '',
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz                         -- 지운 제안은 목록에서만 빠진다 (답글 기록은 남는다)
);
create index if not exists keyword_proposals_site_idx on public.keyword_proposals (site, created_at desc) where deleted_at is null;

create table if not exists public.keyword_proposal_replies (
  id bigint generated always as identity primary key,
  proposal_id bigint not null references public.keyword_proposals (id) on delete cascade,
  parent_id bigint references public.keyword_proposal_replies (id) on delete set null, -- 답글에 단 답글이면 맨 위 답글 (한 단계만)
  body text not null default '' check (char_length(body) <= 500),
  status text check (status in ('open', 'review', 'done', 'hold')),                 -- 상태를 바꾼 기록이면 바꾼 상태 (body 는 사유, 없으면 빈 값)
  author_id text not null,
  author_name text not null default '',
  author_team text not null default '',
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz,
  check (body <> '' or status is not null)
);
create index if not exists keyword_proposal_replies_idx on public.keyword_proposal_replies (proposal_id, created_at);

-- 내 메모 — 대상(키워드·광고그룹 등)마다 사람별로 한 칸, 제안이 없어도 쓴다. 서버 함수가 본인 것만 골라 보낸다 (2026-12-24)
create table if not exists public.keyword_proposal_memos (
  site text not null check (site in ('itket', 'oncore')),
  author_id text not null,                       -- 확인된 계정 (gw:아이디 또는 Supabase uid)
  target_key text not null,                      -- 같은 대상인지 가리는 값 (서버 함수 memoKey)
  target text not null check (target in ('keyword', 'adgroup', 'campaign', 'creative', 'category')), -- 아래 대상 칸은 keyword_proposals 와 같다
  media text not null default '',
  campaign text not null default '',
  adgroup text not null default '',
  keyword text not null default '',
  match text not null default '',
  body text not null check (char_length(body) between 1 and 500),
  updated_at timestamptz not null default now(),
  primary key (author_id, site, target_key)
);

alter table public.keyword_proposals enable row level security;
alter table public.keyword_proposal_replies enable row level security;
alter table public.keyword_proposal_memos enable row level security;
revoke all on public.keyword_proposals, public.keyword_proposal_replies, public.keyword_proposal_memos from anon, authenticated;
