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
