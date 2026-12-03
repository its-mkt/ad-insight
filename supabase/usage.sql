-- ===============================================================
-- ad-insight 이용 현황 (방문·페이지뷰·체류시간) 테이블과 함수
-- Supabase 대시보드 > SQL Editor 에 붙여넣고 [Run] — 여러 번 실행해도 된다
--
-- 방문: 같은 기기(PC·휴대폰)는 하루(한국 시간)에 1회만 센다
--   기기는 '접속 IP + 기기 특징(fp: 기기 종류·OS·화면 크기·CPU 코어 수)' 으로 판별한다
--   → 같은 기기에서 시크릿 창·다른 브라우저·인앱 브라우저로 열어도 1회
--   (fp 가 없는 옛 기록은 브라우저 저장 ID(device_id) 로 센다)
-- 계정별 이용: 로그인한 상태로 쓴 기록은 계정(user_id)별로도 쌓고 (2026-11-19 부터), 관리자만 조회한다
--   cafe24 그룹웨어 로그인 사용자는 usage_gw_daily 에 따로 쌓아 계정별 표에 함께 보인다 (2026-12-02 부터)
-- 기록은 track_usage 함수로만 넣고, 조회는 로그인한 계정만 usage_stats 함수로 한다
-- (테이블 직접 읽기·쓰기는 RLS 로 모두 막는다)
-- ===============================================================

-- 1. 날짜·기기·화면별 하루 집계 한 줄
create table if not exists public.usage_daily (
  visit_date date not null,                       -- 한국 시간 날짜
  device_id text not null,                        -- 브라우저에 저장한 임의 기기 ID
  view text not null,                             -- 화면 id (overview, ads, search …)
  pageviews int not null default 0,               -- 그 화면을 연 횟수
  active_seconds int not null default 0,          -- 그 화면을 실제로 보고 있던 시간(초)
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  ip text,                                        -- 그날 처음 접속 IP (같은 사무실은 같을 수 있음)
  logged_in boolean not null default false,       -- 그날 로그인한 상태로 쓴 적이 있으면 true
  primary key (visit_date, device_id, view)
);

alter table public.usage_daily enable row level security;
-- 정책을 두지 않아 anon·authenticated 모두 테이블에 직접 접근할 수 없다 (아래 함수만 쓴다)

alter table public.usage_daily add column if not exists fp text;  -- 기기 특징 (브라우저와 무관, 예: pc-win-1920x1080-8)

-- 1-1. 요청 헤더의 접속 IP (없으면 null)
create or replace function public.usage_client_ip() returns text
language plpgsql
stable
set search_path = public
as $$
declare
  v_headers json;
begin
  v_headers := current_setting('request.headers', true)::json;
  return nullif(trim(split_part(coalesce(v_headers ->> 'cf-connecting-ip', v_headers ->> 'x-forwarded-for', ''), ',', 1)), '');
exception when others then
  return null;
end;
$$;

revoke all on function public.usage_client_ip() from public, anon, authenticated;  -- 기록 함수 안에서만 쓴다

-- 1-2. 방문을 세는 기기 키 — IP 와 기기 특징이 모두 있으면 'IP|특징', 아니면 브라우저 저장 ID
create or replace function public.usage_visit_key(p_ip text, p_fp text, p_device text) returns text
language sql
immutable
as $$
  select case when p_ip is not null and p_fp is not null then p_ip || '|' || p_fp else 'd:' || p_device end;
$$;

-- 1-3. 계정별 하루 집계 — 로그인한 상태로 쓴 기록만 (track_usage 가 usage_daily 와 함께 쌓는다)
--      한 기기를 여러 계정이 번갈아 써도 계정마다 따로 센다. 조회는 관리자만 (usage_stats 의 accounts)
create table if not exists public.usage_user_daily (
  visit_date date not null,                       -- 한국 시간 날짜
  user_id uuid not null references auth.users (id) on delete cascade,
  view text not null,                             -- 화면 id
  pageviews int not null default 0,
  active_seconds int not null default 0,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  primary key (visit_date, user_id, view)
);

alter table public.usage_user_daily enable row level security;
-- 정책을 두지 않아 직접 읽기·쓰기는 막힌다 (함수만 쓴다)

-- 1-3b. 그룹웨어 계정별 하루 집계 (2026-12-02~) — cafe24 화면에 그룹웨어 로그인으로 들어온 사람.
--       Supabase 계정이 없어 auth.uid() 로 못 쌓으므로, 서버 함수 usage-gw 가 열람 토큰을 cafe24 gw-auth.php?verify= 로
--       확인한 뒤 관리자 키로 track_usage_gw 를 부른다 (화면이 보낸 아이디를 그대로 믿지 않는다)
create table if not exists public.usage_gw_daily (
  visit_date date not null,                       -- 한국 시간 날짜
  gw_id text not null,                            -- 그룹웨어 아이디 (소문자)
  view text not null,                             -- 화면 id
  name text not null default '',                  -- 그룹웨어 이름 (마지막 기록 값)
  pageviews int not null default 0,
  active_seconds int not null default 0,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  primary key (visit_date, gw_id, view)
);

alter table public.usage_gw_daily enable row level security;
-- 회사·부서·직급 (그룹웨어 직원 표 값, 마지막 기록 값) — 2026-12-02 추가
alter table public.usage_gw_daily add column if not exists company text not null default '';
alter table public.usage_gw_daily add column if not exists team text not null default '';
alter table public.usage_gw_daily add column if not exists position text not null default '';
-- 정책을 두지 않아 직접 읽기·쓰기는 막힌다 (함수만 쓴다)

-- 1-4. 계정별 이용을 볼 수 있는 관리자 — 최고 관리자(Apps Script admins 탭)는 여기에 직접 넣고,
--      관리자 등급(members 탭 role=manager)은 계정 관리에서 등급을 바꿀 때 웹앱이 관리자 키로 넣고 뺀다
create table if not exists public.usage_admins (
  email text primary key
);

alter table public.usage_admins enable row level security;

insert into public.usage_admins (email) values ('itsmkt1307@gmail.com') on conflict do nothing;

create or replace function public.usage_is_admin() returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.usage_admins where email = lower(coalesce(auth.jwt() ->> 'email', '')));
$$;

revoke all on function public.usage_is_admin() from public, anon, authenticated;  -- 조회 함수 안에서만 쓴다

-- 2. 기록 — 화면을 열 때(p_pageview) / 보고 있던 시간을 모아 보낼 때(p_seconds)
--    인자 목록이 바뀌었으므로 옛 함수를 지운다 (남겨 두면 같은 이름 함수가 둘이라 호출이 모호해진다)
drop function if exists public.track_usage(text, text, boolean, int);
create or replace function public.track_usage(
  p_device text,
  p_view text,
  p_pageview boolean default false,
  p_seconds int default 0,
  p_fp text default null
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_date date := (now() at time zone 'Asia/Seoul')::date;
  v_sec int := least(greatest(coalesce(p_seconds, 0), 0), 600);  -- 한 번에 10분까지만
  v_fp text := case when p_fp ~ '^[a-z0-9x.-]{1,64}$' then p_fp end;
begin
  if p_device is null or p_device !~ '^[A-Za-z0-9-]{8,64}$' then return; end if;
  if p_view is null or p_view !~ '^[a-z-]{1,32}$' then return; end if;
  if not p_pageview and v_sec = 0 then return; end if;

  insert into public.usage_daily (visit_date, device_id, view, pageviews, active_seconds, ip, fp, logged_in)
  values (v_date, p_device, p_view, case when p_pageview then 1 else 0 end, v_sec, public.usage_client_ip(), v_fp, auth.uid() is not null)
  on conflict (visit_date, device_id, view) do update set
    pageviews = public.usage_daily.pageviews + excluded.pageviews,
    active_seconds = public.usage_daily.active_seconds + excluded.active_seconds,
    last_at = now(),
    ip = coalesce(public.usage_daily.ip, excluded.ip),  -- 그날 처음 IP 를 유지 (방문 키가 하루 중 바뀌지 않게)
    fp = coalesce(public.usage_daily.fp, excluded.fp),
    logged_in = public.usage_daily.logged_in or excluded.logged_in;

  -- 로그인한 상태면 계정별 집계에도 쌓는다
  if auth.uid() is not null then
    insert into public.usage_user_daily (visit_date, user_id, view, pageviews, active_seconds)
    values (v_date, auth.uid(), p_view, case when p_pageview then 1 else 0 end, v_sec)
    on conflict (visit_date, user_id, view) do update set
      pageviews = public.usage_user_daily.pageviews + excluded.pageviews,
      active_seconds = public.usage_user_daily.active_seconds + excluded.active_seconds,
      last_at = now();
  end if;
end;
$$;

revoke all on function public.track_usage(text, text, boolean, int, text) from public;
grant execute on function public.track_usage(text, text, boolean, int, text) to anon, authenticated;

-- 2-1. 카테고리 이용 — 카테고리 필터에서 고른 카테고리(선택·그 상태로 본 시간)와 표에서 펼친 카테고리 줄(선택만)
--      카테고리 키는 '1차' 또는 '1차 > 2차' (화면 데이터의 카테고리 키와 같은 모양)
create table if not exists public.usage_category_daily (
  visit_date date not null,                       -- 한국 시간 날짜
  device_id text not null,                        -- usage_daily 와 같은 기기 ID
  view text not null,                             -- 고른 화면 id (cat-efficiency, keywords …)
  category text not null,                         -- '1차' 또는 '1차 > 2차'
  picks int not null default 0,                   -- 필터로 고르거나 줄을 펼친 횟수
  active_seconds int not null default 0,          -- 필터를 그 카테고리로 둔 채 실제로 본 시간(초)
  logged_in boolean not null default false,
  last_at timestamptz not null default now(),
  primary key (visit_date, device_id, view, category)
);

alter table public.usage_category_daily enable row level security;

alter table public.usage_category_daily add column if not exists ip text;  -- 그날 처음 접속 IP
alter table public.usage_category_daily add column if not exists fp text;  -- 기기 특징 (usage_daily.fp 와 같음)
-- 고른 사람의 회사·부서 (2026-12-03~, 마지막 값) — 이용 현황 '카테고리별' 을 펼치면 부서별로 나눈다. 그 전 기록은 빈칸
alter table public.usage_category_daily add column if not exists company text;
alter table public.usage_category_daily add column if not exists team text;

drop function if exists public.track_category(text, text, text, boolean, int);
drop function if exists public.track_category(text, text, text, boolean, int, text);
-- p_company·p_team: 그룹웨어 로그인 화면이 보내는 회사·부서. 관리자 로그인(Supabase 계정)은 가입 정보에서 채우고 보낸 값은 쓰지 않는다
create or replace function public.track_category(
  p_device text,
  p_view text,
  p_category text,
  p_pick boolean default false,
  p_seconds int default 0,
  p_fp text default null,
  p_company text default null,
  p_team text default null
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_date date := (now() at time zone 'Asia/Seoul')::date;
  v_sec int := least(greatest(coalesce(p_seconds, 0), 0), 600);  -- 한 번에 10분까지만
  v_fp text := case when p_fp ~ '^[a-z0-9x.-]{1,64}$' then p_fp end;
  v_company text := case when char_length(trim(p_company)) between 1 and 40 and p_company !~ '[[:cntrl:]]' then trim(p_company) end;
  v_team text := case when char_length(trim(p_team)) between 1 and 40 and p_team !~ '[[:cntrl:]]' then trim(p_team) end;
begin
  if p_device is null or p_device !~ '^[A-Za-z0-9-]{8,64}$' then return; end if;
  if p_view is null or p_view !~ '^[a-z-]{1,32}$' then return; end if;
  if auth.uid() is not null then
    select nullif(trim(raw_user_meta_data ->> 'company'), ''), nullif(trim(raw_user_meta_data ->> 'team'), '')
      into v_company, v_team
      from auth.users where id = auth.uid();
  end if;
  if p_category is null or char_length(p_category) not between 1 and 80 or p_category ~ '[[:cntrl:]]' then return; end if;
  if not p_pick and v_sec = 0 then return; end if;

  insert into public.usage_category_daily (visit_date, device_id, view, category, picks, active_seconds, ip, fp, logged_in, company, team)
  values (v_date, p_device, p_view, p_category, case when p_pick then 1 else 0 end, v_sec, public.usage_client_ip(), v_fp, auth.uid() is not null, v_company, v_team)
  on conflict (visit_date, device_id, view, category) do update set
    picks = public.usage_category_daily.picks + excluded.picks,
    active_seconds = public.usage_category_daily.active_seconds + excluded.active_seconds,
    last_at = now(),
    ip = coalesce(public.usage_category_daily.ip, excluded.ip),
    fp = coalesce(public.usage_category_daily.fp, excluded.fp),
    logged_in = public.usage_category_daily.logged_in or excluded.logged_in,
    company = coalesce(excluded.company, public.usage_category_daily.company),
    team = coalesce(excluded.team, public.usage_category_daily.team);
end;
$$;

revoke all on function public.track_category(text, text, text, boolean, int, text, text, text) from public;
grant execute on function public.track_category(text, text, text, boolean, int, text, text, text) to anon, authenticated;

-- 2-1. 그룹웨어 계정별 기록 — 서버 함수 usage-gw(관리자 키)만 부른다
drop function if exists public.track_usage_gw(text, text, text, boolean, int);
create or replace function public.track_usage_gw(
  p_gw_id text,
  p_name text,
  p_view text,
  p_pageview boolean default false,
  p_seconds int default 0,
  p_company text default '',
  p_team text default '',
  p_position text default ''
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_date date := (now() at time zone 'Asia/Seoul')::date;
  v_sec int := least(greatest(coalesce(p_seconds, 0), 0), 600);  -- 한 번에 10분까지만
  v_id text := lower(coalesce(p_gw_id, ''));
  v_name text := left(btrim(coalesce(p_name, '')), 30);
  v_company text := left(btrim(coalesce(p_company, '')), 40);
  v_team text := left(btrim(coalesce(p_team, '')), 40);
  v_position text := left(btrim(coalesce(p_position, '')), 20);
begin
  if v_id !~ '^[a-z0-9_]{2,30}$' then return; end if;
  if p_view is null or p_view !~ '^[a-z-]{1,32}$' then return; end if;
  if not p_pageview and v_sec = 0 then return; end if;
  insert into public.usage_gw_daily (visit_date, gw_id, view, name, company, team, position, pageviews, active_seconds)
  values (v_date, v_id, p_view, v_name, v_company, v_team, v_position, case when p_pageview then 1 else 0 end, v_sec)
  on conflict (visit_date, gw_id, view) do update set
    pageviews = public.usage_gw_daily.pageviews + excluded.pageviews,
    active_seconds = public.usage_gw_daily.active_seconds + excluded.active_seconds,
    name = case when excluded.name <> '' then excluded.name else public.usage_gw_daily.name end,
    company = case when excluded.company <> '' then excluded.company else public.usage_gw_daily.company end,
    team = case when excluded.team <> '' then excluded.team else public.usage_gw_daily.team end,
    position = case when excluded.position <> '' then excluded.position else public.usage_gw_daily.position end,
    last_at = now();
end;
$$;

revoke all on function public.track_usage_gw(text, text, text, boolean, int, text, text, text) from public, anon, authenticated;
grant execute on function public.track_usage_gw(text, text, text, boolean, int, text, text, text) to service_role;

-- 2-1b. 그룹웨어 아이디별 마지막 접속 — 계정 관리 화면용, 서버 함수 usage-gw(관리자 키)만 부른다 (등급 확인은 함수가 웹앱에 묻는다)
create or replace function public.usage_gw_last() returns table (gw_id text, last_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select gw_id, max(last_at) from public.usage_gw_daily group by gw_id;
$$;

revoke all on function public.usage_gw_last() from public, anon, authenticated;
grant execute on function public.usage_gw_last() to service_role;


-- 2-2. 검색어 이용 (2026-12-03) — 헤더 검색창·이름 눌러 연 검색 결과 화면의 검색어.
--      화면에 있는 이름(키워드·광고그룹·캠페인·소재·제품·카테고리)과 맞는 검색어만 그대로 남기고, 나머지는 '기타' 로 받는다
--      (견적 검색에 고객사 이름을 넣어도 기록에는 남지 않게 — 판별은 화면의 usageSearchTerm, 여기서는 길이·제어문자만 본다)
create table if not exists public.usage_search_daily (
  visit_date date not null,                       -- 한국 시간 날짜
  device_id text not null,                        -- usage_daily 와 같은 기기 ID
  term text not null,                             -- 검색어 또는 '기타'
  searches int not null default 0,                -- 그 검색어로 검색 결과를 연 횟수
  logged_in boolean not null default false,
  ip text,
  fp text,
  last_at timestamptz not null default now(),
  primary key (visit_date, device_id, term)
);

alter table public.usage_search_daily enable row level security;

create or replace function public.track_search(
  p_device text,
  p_term text,
  p_fp text default null
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_date date := (now() at time zone 'Asia/Seoul')::date;
  v_fp text := case when p_fp ~ '^[a-z0-9x.-]{1,64}$' then p_fp end;
begin
  if p_device is null or p_device !~ '^[A-Za-z0-9-]{8,64}$' then return; end if;
  if p_term is null or char_length(p_term) not between 1 and 40 or p_term ~ '[[:cntrl:]]' then return; end if;

  insert into public.usage_search_daily (visit_date, device_id, term, searches, ip, fp, logged_in)
  values (v_date, p_device, p_term, 1, public.usage_client_ip(), v_fp, auth.uid() is not null)
  on conflict (visit_date, device_id, term) do update set
    searches = public.usage_search_daily.searches + 1,
    last_at = now(),
    ip = coalesce(public.usage_search_daily.ip, excluded.ip),
    fp = coalesce(public.usage_search_daily.fp, excluded.fp),
    logged_in = public.usage_search_daily.logged_in or excluded.logged_in;
end;
$$;

revoke all on function public.track_search(text, text, text) from public;
grant execute on function public.track_search(text, text, text) to anon, authenticated;


-- 3. 조회 — 로그인한 계정만. p_exclude_logged_in 이면 한 번이라도 로그인했던 기기(관리자)는 뺀다
-- 조회 본체 (2026-12-02 분리) — 권한 확인 없이 계산만 한다. service_role(서버 함수)과 아래 usage_stats 만 부른다
create or replace function public.usage_stats_core(
  p_from date,
  p_to date,
  p_exclude_logged_in boolean,
  p_accounts boolean
) returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_result json;
begin
  -- 같은 날 같은 브라우저(device_id)는 기기 키를 하나로 고정한다
  -- (하루 중 IP 가 바뀌거나 창을 다른 모니터로 옮겨 화면 크기가 달라져도 1회)
  with dkey as (
    select visit_date, device_id, min(public.usage_visit_key(ip, fp, device_id)) as vkey
    from public.usage_daily
    where visit_date between p_from and p_to
    group by visit_date, device_id
  ),
  base as (
    select u.*, k.vkey
    from public.usage_daily u
    join dkey k using (visit_date, device_id)
    where u.visit_date between p_from and p_to
      and (not p_exclude_logged_in
           or u.device_id not in (select distinct device_id from public.usage_daily where logged_in))
  ),
  cbase as (
    select c.*, coalesce(k.vkey, public.usage_visit_key(c.ip, c.fp, c.device_id)) as vkey
    from public.usage_category_daily c
    left join dkey k using (visit_date, device_id)
    where c.visit_date between p_from and p_to
      and (not p_exclude_logged_in
           or c.device_id not in (select distinct device_id from public.usage_daily where logged_in))
  ),
  sbase as (
    select s.*, coalesce(k.vkey, public.usage_visit_key(s.ip, s.fp, s.device_id)) as vkey
    from public.usage_search_daily s
    left join dkey k using (visit_date, device_id)
    where s.visit_date between p_from and p_to
      and (not p_exclude_logged_in
           or s.device_id not in (select distinct device_id from public.usage_daily where logged_in))
  )
  select json_build_object(
    'daily', coalesce((
      select json_agg(d order by d.date)
      from (
        select visit_date as date,
               count(distinct vkey) as visits,
               sum(pageviews) as pageviews,
               sum(active_seconds) as seconds
        from base
        group by visit_date
      ) d
    ), '[]'::json),
    'views', coalesce((
      select json_agg(v order by v.pageviews desc)
      from (
        select view,
               count(distinct visit_date::text || '|' || vkey) as visits,
               sum(pageviews) as pageviews,
               sum(active_seconds) as seconds
        from base
        group by view
      ) v
    ), '[]'::json),
    'devices', (select count(distinct vkey) from base),
    'ips', (select count(distinct ip) from base),  -- 화면에서는 안 쓰지만 옛 화면 호환으로 남긴다
    -- 기기 종류별 대수 — 기기 키의 fp 앞부분(pc·tab·mob)으로 나눈다. fp 가 없는 옛 기록은 unknown(화면의 '미수집')
    'device_kinds', (
      select json_build_object(
        'pc', count(distinct vkey) filter (where kind = 'pc'),
        'tablet', count(distinct vkey) filter (where kind = 'tab'),
        'mobile', count(distinct vkey) filter (where kind = 'mob'),
        'unknown', count(distinct vkey) filter (where kind is null)  -- 화면의 '미수집'
      )
      from (
        select vkey, case when vkey like 'd:%' then null else split_part(split_part(vkey, '|', 2), '-', 1) end as kind
        from base
      ) k
    ),
    'since', (select min(visit_date) from public.usage_daily),
    -- 카테고리 키별 ('1차' / '1차 > 2차')
    'categories', coalesce((
      select json_agg(c order by c.picks desc)
      from (
        select category,
               count(distinct visit_date::text || '|' || vkey) as visits,
               sum(picks) as picks,
               sum(active_seconds) as seconds,
               array_agg(distinct view) as views
        from cbase
        group by category
      ) c
    ), '[]'::json),
    -- 1차 카테고리로 묶은 값 (방문은 겹치는 기기를 한 번만 센다)
    'category_groups', coalesce((
      select json_agg(g order by g.picks desc)
      from (
        select split_part(category, ' > ', 1) as category,
               count(distinct visit_date::text || '|' || vkey) as visits,
               sum(picks) as picks,
               sum(active_seconds) as seconds,
               array_agg(distinct view) as views
        from cbase
        group by split_part(category, ' > ', 1)
      ) g
    ), '[]'::json),
    'category_since', (select min(visit_date) from public.usage_category_daily),
    -- 1차 카테고리 × 회사·부서 (2026-12-03~) — 부서를 남기기 전 기록은 회사·부서가 빈칸
    'category_teams', coalesce((
      select json_agg(t order by t.picks desc)
      from (
        select split_part(category, ' > ', 1) as category,
               coalesce(company, '') as company,
               coalesce(team, '') as team,
               count(distinct visit_date::text || '|' || vkey) as visits,
               sum(picks) as picks,
               sum(active_seconds) as seconds
        from cbase
        group by 1, 2, 3
      ) t
    ), '[]'::json),
    'category_team_since', (select min(visit_date) from public.usage_category_daily where team is not null),
    -- 검색어별 (2026-12-03) — 검색 횟수, 검색한 기기 수(기간 전체에서 겹치지 않게), 마지막 검색 시각
    'searches', coalesce((
      select json_agg(s order by s.searches desc, s.last_at desc)
      from (
        select term,
               sum(searches) as searches,
               count(distinct vkey) as devices,
               max(last_at) as last_at
        from sbase
        group by term
      ) s
    ), '[]'::json),
    'search_since', (select min(visit_date) from public.usage_search_daily),
    -- 계정별 이용 — 관리자만 받는다 (그 외 계정은 null). 이름·회사·팀은 가입 때 넣은 정보
    -- 그룹웨어 계정(usage_gw_daily)도 함께 — 아이디는 'gw:아이디', 이메일 칸은 '그룹웨어 · 아이디', 회사·팀은 빈칸
    'accounts', case when p_accounts then coalesce((
      with ud as (
        select visit_date, user_id::text as uid, view, pageviews, active_seconds, last_at
        from public.usage_user_daily
        where visit_date between p_from and p_to
        union all
        select visit_date, 'gw:' || gw_id, view, pageviews, active_seconds, last_at
        from public.usage_gw_daily
        where visit_date between p_from and p_to
      )
      select json_agg(a order by a.pageviews desc, a.seconds desc)
      from (
        select x.uid as user_id,
               case when x.uid like 'gw:%' then '그룹웨어 · ' || substr(x.uid, 4) else coalesce(au.email, '') end as email,
               case when x.uid like 'gw:%' then coalesce(gl.name, '') else coalesce(au.raw_user_meta_data ->> 'name', '') end as name,
               case when x.uid like 'gw:%' then coalesce(gl.company, '') else coalesce(au.raw_user_meta_data ->> 'company', '') end as company,
               case when x.uid like 'gw:%' then coalesce(gl.team, '') else coalesce(au.raw_user_meta_data ->> 'team', '') end as team,
               coalesce(gl.position, '') as position,
               count(distinct x.visit_date) as days,
               sum(x.pageviews) as pageviews,
               sum(x.active_seconds) as seconds,
               max(x.last_at) as last_at,
               (
                 select json_agg(v order by v.pageviews desc, v.seconds desc)
                 from (
                   select y.view,
                          count(distinct y.visit_date) as days,
                          sum(y.pageviews) as pageviews,
                          sum(y.active_seconds) as seconds
                   from ud y
                   where y.uid = x.uid
                   group by y.view
                 ) v
               ) as views
        from ud x
        left join auth.users au on au.id::text = x.uid
        -- 그룹웨어 계정의 이름·회사·부서·직급은 값이 있는 마지막 기록에서
        left join lateral (
          select g.name, g.company, g.team, g.position
          from public.usage_gw_daily g
          where 'gw:' || g.gw_id = x.uid and g.name <> ''
          order by (g.team <> '') desc, g.last_at desc
          limit 1
        ) gl on true
        group by x.uid, au.email, au.raw_user_meta_data, gl.name, gl.company, gl.team, gl.position
      ) a
    ), '[]'::json) end,
    'account_since', case when p_accounts then least((select min(visit_date) from public.usage_user_daily), (select min(visit_date) from public.usage_gw_daily)) end
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function public.usage_stats_core(date, date, boolean, boolean) from public, anon, authenticated;
grant execute on function public.usage_stats_core(date, date, boolean, boolean) to service_role;

-- 로그인한 계정용 — 계정별(accounts)은 usage_admins 에 있는 관리자만. 그룹웨어 운영자는 서버 함수 usage-gw(action stats)가 usage_stats_core 를 부른다
create or replace function public.usage_stats(
  p_from date,
  p_to date,
  p_exclude_logged_in boolean default false
) returns json
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'login required' using errcode = '42501';
  end if;
  return public.usage_stats_core(p_from, p_to, p_exclude_logged_in, public.usage_is_admin());
end;
$$;

revoke all on function public.usage_stats(date, date, boolean) from public;
grant execute on function public.usage_stats(date, date, boolean) to authenticated;


-- 4. 지금 보는 중 (2026-12-03) — 최근 p_minutes 분 안에 기록이 온 그룹웨어 직원 한 명당 한 줄 + 오늘 이용 시간(초)·페이지뷰·첫 접속
--    화면은 보는 동안 1분마다 기록을 보내고 5분 무조작이면 멈추므로, 3분 안에 기록이 있으면 '보는 중' 으로 본다.
--    본체는 서버 함수 usage-gw(action online, 등급 확인)만, 로그인한 관리자(usage_admins)는 usage_gw_online 으로 부른다
--    돌려주는 칸이 바뀌면 create or replace 로 안 되므로 먼저 지운다
drop function if exists public.usage_gw_online(int);
drop function if exists public.usage_gw_online_core(int);
create or replace function public.usage_gw_online_core(p_minutes int default 3)
returns table (gw_id text, name text, company text, team text, "position" text, today_seconds int, today_pageviews int, first_at timestamptz, last_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  with recent as (
    select distinct on (d.gw_id) d.gw_id, d.name, d.company, d.team, d.position, d.last_at
    from public.usage_gw_daily d
    where d.visit_date >= (now() at time zone 'Asia/Seoul')::date - 1   -- 자정 직후도 빠지지 않게 어제까지
      and d.last_at > now() - make_interval(mins => least(greatest(coalesce(p_minutes, 3), 1), 30))
    order by d.gw_id, d.last_at desc
  )
  select r.gw_id, r.name, r.company, r.team, r.position,
    coalesce(td.seconds, 0), coalesce(td.pageviews, 0), td.first_at, r.last_at
  from recent r
  left join lateral (
    select sum(t.active_seconds)::int as seconds, sum(t.pageviews)::int as pageviews, min(t.first_at) as first_at
    from public.usage_gw_daily t
    where t.gw_id = r.gw_id and t.visit_date = (now() at time zone 'Asia/Seoul')::date
  ) td on true;
$$;

revoke all on function public.usage_gw_online_core(int) from public, anon, authenticated;
grant execute on function public.usage_gw_online_core(int) to service_role;

create or replace function public.usage_gw_online(p_minutes int default 3)
returns table (gw_id text, name text, company text, team text, "position" text, today_seconds int, today_pageviews int, first_at timestamptz, last_at timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.usage_is_admin() then
    raise exception 'admin required' using errcode = '42501';
  end if;
  return query select * from public.usage_gw_online_core(p_minutes);
end;
$$;

revoke all on function public.usage_gw_online(int) from public, anon;
grant execute on function public.usage_gw_online(int) to authenticated;
