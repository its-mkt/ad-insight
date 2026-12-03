-- ===============================================================
-- ad-insight AI 요약 대기 줄 — API 크레딧 없이 사무실 PC 의 Claude Code(구독)로 요약을 채운다 (2026-12-03)
-- Supabase 대시보드 > SQL Editor 에 붙여넣고 [Run] — 여러 번 실행해도 된다
--
-- 흐름: 화면이 AI 요약을 물음 → 서버 함수(ai-insight)가 저장된 답(ai_insight_cache)이 없으면 이 표에 한 줄 남기고 '준비 중' 을 돌려줌
--       → PC 예약 작업(scripts/ai-insight-worker.mjs)이 30분마다 받아 가서 Claude Code 로 쓰고 → 서버 함수가 ai_insight_cache 에 저장
-- 읽기·쓰기는 서버 함수만 서비스 키로 한다 (RLS 로 직접 접근은 모두 막는다)
-- ===============================================================

create table if not exists public.ai_insight_queue (
  cache_key text primary key,              -- ai_insight_cache 와 같은 키 (day|site|page|basis|scope)
  site text not null,
  page text not null,
  basis text not null,
  scope text not null default '',
  day text not null,                       -- 'closed' 또는 YYYY-MM-DD (한국 시간) — 지난 날짜 줄은 받아 갈 때 지운다
  facts jsonb not null,                    -- 화면이 보낸 자료 (Claude 에 그대로 넘긴다)
  created_at timestamptz not null default now(),
  taken_at timestamptz,                    -- PC 가 받아 간 시각 (15분 안에 결과가 없으면 다시 내준다)
  attempts int not null default 0,         -- 실패 횟수 (3번 실패하면 더 내주지 않는다)
  last_error text
);

alter table public.ai_insight_queue enable row level security;

-- PC 예약 작업이 서버 함수에 보내는 열쇠 — 원래 값은 그 PC 의 Windows 자격 증명에만 있고, 여기에는 SHA-256 값만 둔다
create table if not exists public.ai_worker_keys (
  key_hash text primary key,               -- sha256(열쇠) 16진수
  label text not null default '',          -- 어느 PC 인지
  created_at timestamptz not null default now(),
  last_used_at timestamptz                 -- 마지막으로 대기 줄을 받아 간 시각 (데이터 연결 화면의 '마지막 확인')
);

alter table public.ai_worker_keys enable row level security;

-- ---------------------------------------------------------------
-- 클라우드 예약 작업(Claude Code, Supabase 연결)용 함수 — PC 가 꺼져 있을 때 보조 (2026-12-03)
-- 연결 도구는 SELECT 로 부르기만 한다 (열쇠 없이 사용자 Supabase 로그인으로). 화면·공개 키로는 부를 수 없게 막는다
-- ---------------------------------------------------------------

-- 대기 줄 받기 — 지난 날짜의 진행 중 기간 줄은 지우고, 비어 있거나 15분 넘게 묶인 줄을 n 개 내준다
create or replace function public.ai_queue_take(n int default 5)
returns jsonb language plpgsql security definer set search_path = public as $$
declare jobs jsonb; today text := to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM-DD');
begin
  -- 데이터 연결 화면의 '마지막 확인' — 클라우드 작업은 열쇠가 없어 이 자리 표시용 줄(key_hash 'cloud-scheduled-task', 실제 열쇠 해시는 64자라 겹치지 않음)에 남긴다
  update ai_worker_keys set last_used_at = now() where key_hash = 'cloud-scheduled-task';
  delete from ai_insight_queue where day <> 'closed' and day < today;
  delete from ai_insight_queue q where exists (select 1 from ai_insight_cache c where c.cache_key = q.cache_key);
  with picked as (
    select cache_key from ai_insight_queue
    where attempts < 3 and (taken_at is null or taken_at < now() - interval '15 minutes')
    order by created_at limit greatest(1, least(n, 20)) for update skip locked
  ), upd as (
    update ai_insight_queue q set taken_at = now() from picked p where q.cache_key = p.cache_key returning q.cache_key, q.facts, q.created_at
  )
  select coalesce(jsonb_agg(jsonb_build_object('cache_key', cache_key, 'facts', facts) order by created_at), '[]'::jsonb) into jobs from upd;
  return jobs;
end $$;

-- 결과 저장 — 답 모양을 확인하고 ai_insight_cache 에 넣은 뒤 대기 줄에서 지운다
create or replace function public.ai_queue_save(k text, res jsonb, mdl text)
returns text language plpgsql security definer set search_path = public as $$
declare q ai_insight_queue;
begin
  select * into q from ai_insight_queue where cache_key = k;
  if not found then return 'not_found'; end if;
  if coalesce(jsonb_typeof(res->'summary'), '') <> 'string' or coalesce(length(trim(res->>'summary')), 0) = 0
     or coalesce(jsonb_typeof(res->'caution'), '') <> 'string' or coalesce(jsonb_typeof(res->'actions'), '') <> 'array'
     or exists (select 1 from jsonb_array_elements(res->'actions') a
                where coalesce(a->>'tone', '') not in ('good', 'bad', 'info') or coalesce(jsonb_typeof(a->'title'), '') <> 'string' or coalesce(jsonb_typeof(a->'text'), '') <> 'string')
  then return 'bad_result'; end if;
  insert into ai_insight_cache (cache_key, site, page, basis, scope, day, facts, result, model)
  values (q.cache_key, q.site, q.page, q.basis, q.scope, q.day, q.facts, res, left(mdl, 100))
  on conflict (cache_key) do nothing;
  delete from ai_insight_queue where cache_key = k;
  return 'ok';
end $$;

-- 실패 기록 — 3번 실패하면 더 내주지 않는다
create or replace function public.ai_queue_fail(k text, err text)
returns text language sql security definer set search_path = public as $$
  update ai_insight_queue set attempts = attempts + 1, taken_at = null, last_error = left(err, 500) where cache_key = k returning 'ok';
$$;

-- 위 '마지막 확인' 줄: insert into ai_worker_keys (key_hash, label) values ('cloud-scheduled-task', '클라우드 예약 작업') on conflict do nothing;
revoke all on function public.ai_queue_take(int), public.ai_queue_save(text, jsonb, text), public.ai_queue_fail(text, text) from public, anon, authenticated;
