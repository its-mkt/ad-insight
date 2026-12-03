import { SUPABASE_ANON_KEY, SUPABASE_URL, supabase } from './supabase';
import { readString, writeString } from '../utils/storage';
import { GW_AUTH, gwSession, type GwSession } from './gwAuth';

/**
 * 이용 현황 기록·조회 (Supabase usage_daily — supabase/usage.sql).
 * 방문은 같은 기기(접속 IP + 기기 특징)를 하루 1회로 서버에서 센다. 여기서는 화면 열기와 실제로 본 시간만 보낸다.
 */

const DEVICE_KEY = 'adi_device_id';
/** 이 시간 동안 조작이 없으면 화면이 열려 있어도 체류시간에서 뺀다 */
const IDLE_MS = 5 * 60 * 1000;
/** 체류시간을 재는 간격 */
const TICK_MS = 5 * 1000;
/** 모인 체류시간을 보내는 간격 */
const FLUSH_MS = 60 * 1000;

/** 기록하지 않는 환경 — 개발 서버·로컬 미리보기는 직원 이용이 아니다 */
export const USAGE_TRACKING_ON =
  !import.meta.env.DEV && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname);

let memoryDeviceId = '';

/** 브라우저마다 한 번 만들어 두는 임의 기기 ID (저장소가 막힌 창은 열려 있는 동안만 같은 ID) */
function deviceId(): string {
  const saved = readString(DEVICE_KEY);
  if (saved) return saved;
  if (!memoryDeviceId) {
    memoryDeviceId =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  }
  writeString(DEVICE_KEY, memoryDeviceId);
  return memoryDeviceId;
}

let memoryFp = '';

/**
 * 기기 특징 — 같은 기기라면 브라우저·시크릿 창·인앱 브라우저가 달라도 같은 값 (예: pc-win-1920x1080-8).
 * 맨 앞은 기기 종류(pc·tab·mob)로 이용 현황의 PC/태블릿/모바일 대수에 쓴다.
 * 서버가 접속 IP 와 묶어 방문(하루 1회)을 세는 기기 키로 쓴다. 개인을 식별하는 값은 넣지 않는다
 */
function deviceFp(): string {
  if (memoryFp) return memoryFp;
  const ua = navigator.userAgent;
  const touch = navigator.maxTouchPoints > 1;
  // 휴대폰은 가로·세로로 돌리면 폭·높이가 바뀌므로 큰 쪽을 앞에 둔다
  const w = Math.round(screen.width || 0);
  const h = Math.round(screen.height || 0);
  const long = Math.max(w, h);
  const short = Math.min(w, h);
  let os: string;
  let kind: 'pc' | 'tab' | 'mob';
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && touch)) {
    // 아이패드 사파리는 맥으로 자신을 알리므로 터치 여부로 가른다
    os = 'ios';
    kind = 'tab';
  } else if (/iPhone|iPod/.test(ua)) {
    os = 'ios';
    kind = 'mob';
  } else if (/Android/.test(ua)) {
    // 안드로이드 휴대폰 브라우저는 UA 에 Mobile 이 붙고, 태블릿은 붙지 않는다
    os = 'and';
    kind = /Mobile/.test(ua) ? 'mob' : 'tab';
  } else if (/Windows|Macintosh|Mac OS X|Linux|CrOS/.test(ua)) {
    os = /Windows/.test(ua) ? 'win' : /Mac/.test(ua) ? 'mac' : 'lnx';
    kind = 'pc';
  } else {
    os = 'etc';
    kind = !touch ? 'pc' : short >= 600 ? 'tab' : 'mob';
  }
  memoryFp = `${kind}-${os}-${long}x${short}-${navigator.hardwareConcurrency || 0}`;
  return memoryFp;
}

/** 로그인 토큰 — 창을 닫을 때도 바로 보낼 수 있게 미리 들고 있는다 */
let accessToken = '';
if (USAGE_TRACKING_ON) {
  supabase.auth.getSession().then(({ data }) => {
    accessToken = data.session?.access_token || '';
  });
  supabase.auth.onAuthStateChange((_e, session) => {
    accessToken = session?.access_token || '';
  });
}

/**
 * 그룹웨어 열람 세션 (cafe24 빌드에서 Supabase 로그인이 없을 때) — 계정별 이용을 그룹웨어 아이디로 쌓는다.
 * 창을 닫을 때도 바로 보낼 수 있게 미리 받아 두고, 만료가 가까우면 다음 기록 때 새로 받는다
 */
let gw: GwSession | null = null;
function refreshGw(): void {
  if (!GW_AUTH || !USAGE_TRACKING_ON) return;
  gwSession()
    .then((s) => {
      gw = s;
    })
    .catch(() => {
      // 그룹웨어 확인 실패는 기록만 건너뛴다
    });
}
refreshGw();

/** 그룹웨어 계정별 기록 — 서버 함수 usage-gw 가 토큰을 확인한 아이디로만 쌓는다 (text/plain 이라 사전 요청 없이 keepalive 로 간다) */
function postGw(view: string, pageview: boolean, seconds: number): void {
  if (!GW_AUTH || accessToken) return;
  const go = (s: GwSession) =>
    fetch(`${SUPABASE_URL}/functions/v1/usage-gw`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      keepalive: true,
      body: JSON.stringify({ token: s.token, name: s.name, company: s.company, team: s.team, position: s.position, view, pageview, seconds }),
    }).catch(() => {
      // 기록 실패는 무시한다
    });
  // 받아 둔 세션이 넉넉하면 바로, 없거나 만료가 가까우면 새로 받은 뒤 보낸다 (첫 화면 열기도 빠지지 않게)
  if (gw && gw.exp - Date.now() / 1000 > 15 * 60) go(gw);
  else
    gwSession()
      .then((s) => {
        gw = s;
        if (s) go(s);
      })
      .catch(() => {
        // 그룹웨어 확인 실패는 기록만 건너뛴다
      });
}

/** 기록용 Supabase RPC 호출 — 창을 닫는 중에도 끝까지 가도록 keepalive 로 보낸다. 실패는 무시한다 (함수가 아직 없어도 화면에는 영향 없다) */
function postRpc(name: string, body: Record<string, unknown>): void {
  const headers: Record<string, string> = { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, { method: 'POST', headers, keepalive: true, body: JSON.stringify(body) }).catch(() => {
    // 기록 실패는 무시한다
  });
}

/** track_usage 호출 — 화면 열기(pageview)와 본 시간 */
function send(view: string, pageview: boolean, seconds: number): void {
  if (!USAGE_TRACKING_ON) return;
  postRpc('track_usage', { p_device: deviceId(), p_view: view, p_pageview: pageview, p_seconds: Math.round(seconds), p_fp: deviceFp() });
  postGw(view, pageview, Math.round(seconds));
}

/** track_category 호출 — 카테고리를 고른 횟수(pick)와 그 카테고리로 본 시간 */
function sendCategory(view: string, category: string, pick: boolean, seconds: number): void {
  if (!USAGE_TRACKING_ON) return;
  // 그룹웨어 로그인은 받아 둔 세션의 회사·부서를 함께 보낸다 (관리자 로그인은 서버가 가입 정보에서 채운다)
  const who = GW_AUTH && !accessToken && gw ? { p_company: gw.company || null, p_team: gw.team || null } : {};
  postRpc('track_category', { p_device: deviceId(), p_view: view, p_category: category, p_pick: pick, p_seconds: Math.round(seconds), p_fp: deviceFp(), ...who });
}

let currentView = '';
/** 지금 화면의 카테고리 필터 ('' 이면 전체) — 체류시간을 이 카테고리 몫으로도 센다 */
let currentCategory = '';
let pendingSeconds = 0;
let lastInputAt = Date.now();
let started = false;

/** 모아 둔 체류시간을 지금 화면 몫으로 보낸다 */
function flush(): void {
  if (currentView && pendingSeconds >= 1) {
    send(currentView, false, pendingSeconds);
    if (currentCategory) sendCategory(currentView, currentCategory, false, pendingSeconds);
  }
  pendingSeconds = 0;
}

function start(): void {
  if (started || !USAGE_TRACKING_ON) return;
  started = true;
  const touch = () => {
    lastInputAt = Date.now();
  };
  ['pointerdown', 'pointermove', 'keydown', 'wheel', 'scroll', 'touchstart'].forEach((ev) =>
    window.addEventListener(ev, touch, { passive: true, capture: true })
  );
  // 탭이 보이고, 최근 5분 안에 조작이 있었던 시간만 센다
  window.setInterval(() => {
    if (document.visibilityState === 'visible' && Date.now() - lastInputAt < IDLE_MS) pendingSeconds += TICK_MS / 1000;
  }, TICK_MS);
  window.setInterval(flush, FLUSH_MS);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush();
    else touch();
  });
  window.addEventListener('pagehide', flush);
}

/** 화면을 열었을 때 부른다 — 페이지뷰 1회 + 앞 화면에서 본 시간을 정리한다 */
export function trackPageview(view: string): void {
  if (!USAGE_TRACKING_ON) return;
  start();
  flush();
  currentView = view;
  currentCategory = '';
  lastInputAt = Date.now();
  send(view, true, 0);
}

/** 카테고리 필터를 바꿨을 때 부른다 ('' 는 전체) — 고른 횟수 1회, 이후 체류시간은 이 카테고리 몫으로도 센다 */
export function trackCategoryFilter(category: string): void {
  if (!USAGE_TRACKING_ON || category === currentCategory) return;
  flush();
  currentCategory = category;
  if (category && currentView) sendCategory(currentView, category, true, 0);
}

/** 검색 결과 화면을 열었을 때 부른다 — 검색어(화면에 있는 이름과 맞지 않으면 '기타', usageSearchTerm) 1회 */
export function trackSearch(term: string): void {
  if (!USAGE_TRACKING_ON || !term) return;
  postRpc('track_search', { p_device: deviceId(), p_term: term.slice(0, 40), p_fp: deviceFp() });
}

/** 표에서 카테고리 줄을 펼쳤을 때 부른다 — 고른 횟수만 센다 */
export function trackCategoryOpen(category: string): void {
  if (!USAGE_TRACKING_ON || !category || !currentView) return;
  sendCategory(currentView, category, true, 0);
}

export interface UsageDay {
  date: string;
  visits: number;
  pageviews: number;
  seconds: number;
}

export interface UsageByView {
  view: string;
  visits: number;
  pageviews: number;
  seconds: number;
}

export interface UsageByCategory {
  /** '1차' 또는 '1차 > 2차' (묶음 목록은 1차만) */
  category: string;
  /** 고른 기기 수를 날마다 더한 값 */
  visits: number;
  /** 필터로 고르거나 줄을 펼친 횟수 */
  picks: number;
  /** 필터를 그 카테고리로 둔 채 본 시간(초) */
  seconds: number;
  /** 고른 화면 id */
  views: string[];
}

export interface UsageBySearch {
  /** 검색어 — 화면에 있는 이름과 맞지 않은 검색어는 모두 '기타' */
  term: string;
  /** 그 검색어로 검색 결과를 연 횟수 */
  searches: number;
  /** 검색한 기기 수 (기간 안에서 같은 기기는 1대) */
  devices: number;
  /** 마지막 검색 시각 (ISO) */
  lastAt: string;
}

export interface UsageCategoryTeam {
  /** 1차 카테고리 */
  category: string;
  /** 고른 사람의 회사·부서 — 부서를 남기기 전 기록은 '' */
  company: string;
  team: string;
  visits: number;
  picks: number;
  seconds: number;
}

export interface UsageAccountView {
  view: string;
  /** 그 화면을 연 날 수 */
  days: number;
  pageviews: number;
  seconds: number;
}

export interface UsageByAccount {
  userId: string;
  email: string;
  /** 가입 때 넣은 이름·회사·팀 (없으면 '') */
  name: string;
  company: string;
  team: string;
  /** 직급 — 그룹웨어 계정만 (없으면 '') */
  position: string;
  /** 이용한 날 수 */
  days: number;
  pageviews: number;
  seconds: number;
  /** 마지막 기록 시각 (ISO) */
  lastAt: string;
  /** 화면별 이용 (페이지뷰 많은 순) */
  views: UsageAccountView[];
}

export interface UsageStats {
  daily: UsageDay[];
  views: UsageByView[];
  /** 카테고리 키별 이용 — 카테고리 기록 SQL 을 아직 실행하지 않았으면 null */
  categories: UsageByCategory[] | null;
  /** 1차 카테고리로 묶은 이용 */
  categoryGroups: UsageByCategory[];
  /** 1차 카테고리 × 회사·부서 — 옛 SQL 이면 null */
  categoryTeams: UsageCategoryTeam[] | null;
  /** 카테고리 기록에 부서를 남기기 시작한 날 */
  categoryTeamSince: string | null;
  /** 검색어별 — 기록 함수가 아직 없으면(옛 SQL) null */
  searches: UsageBySearch[] | null;
  /** 검색어 기록 시작일 */
  searchSince: string | null;
  /** 카테고리 기록을 시작한 날 */
  categorySince: string | null;
  /** 기간 안의 서로 다른 기기 수 */
  devices: number;
  /** 기기 종류별 대수 (unknown = 기기 종류를 기록하기 전 옛 기록, 화면의 '미수집') — 집계 SQL 을 다시 실행하기 전이면 null */
  deviceKinds: { pc: number; tablet: number; mobile: number; unknown: number } | null;
  /** 수집을 시작한 날 (기록이 없으면 null) */
  since: string | null;
  /** 계정별 이용 — 'setup' 은 계정별 기록 SQL 을 아직 실행하지 않음, null 은 관리자가 아니라 받지 못함 */
  accounts: UsageByAccount[] | 'setup' | null;
  /** 계정별 기록을 시작한 날 */
  accountSince: string | null;
}

/** 지금 보는 중인 그룹웨어 직원 한 명 (가장 최근 기록 기준) */
export interface UsageOnline {
  /** 그룹웨어 아이디 */
  id: string;
  name: string;
  company: string;
  team: string;
  position: string;
  /** 오늘(한국 시간) 이용 시간(초) — 5분 무조작 제외, 모든 화면 합 */
  todaySeconds: number;
  /** 오늘 페이지뷰 (화면을 연 횟수) */
  todayPageviews: number;
  /** 오늘 첫 접속 시각 (ISO, 오늘 기록이 없으면 '') */
  firstAt: string;
  /** 마지막 기록 시각 (ISO) */
  lastAt: string;
}

/** '보는 중' 기준 — 이 시간 안에 기록이 온 직원 (서버 함수·SQL 의 3분과 같음) */
export const USAGE_ONLINE_MINUTES = 3;

type OnlineRow = {
  gw_id: string;
  name: string;
  company: string;
  team: string;
  position: string;
  today_seconds: number;
  today_pageviews: number;
  first_at: string | null;
  last_at: string;
};

/**
 * 지금 보는 중인 직원 — 관리자 로그인(Supabase)은 usage_gw_online, cafe24 의 그룹웨어 운영자는 서버 함수 usage-gw(action online).
 * 받지 못하면(권한 없음·함수 없음·네트워크) null — 화면은 카드를 숨긴다
 */
export async function loadUsageOnline(): Promise<UsageOnline[] | null> {
  let rows: OnlineRow[] | null = null;
  const { data: auth } = await supabase.auth.getSession();
  if (!GW_AUTH || auth.session) {
    const { data, error } = await supabase.rpc('usage_gw_online', { p_minutes: USAGE_ONLINE_MINUTES });
    if (error) return null;
    rows = (data || []) as OnlineRow[];
  } else {
    const token = (await gwSession().catch(() => null))?.token || '';
    try {
      const res = await fetch(`${SUPABASE_URL}/functions/v1/usage-gw`, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({ action: 'online', token }),
      });
      if (!res.ok) return null;
      rows = ((await res.json()) as { online?: OnlineRow[] }).online || [];
    } catch {
      return null;
    }
  }
  return rows
    .map((r) => ({ id: r.gw_id, name: r.name, company: r.company, team: r.team, position: r.position, todaySeconds: r.today_seconds || 0, todayPageviews: r.today_pageviews || 0, firstAt: r.first_at || '', lastAt: r.last_at }))
    .sort((a, b) => b.lastAt.localeCompare(a.lastAt));
}

/** 기간 이용 현황 (로그인 필요). 테이블·함수가 아직 없으면 setupNeeded */
/**
 * 이용 현황 원자료 — 관리자 로그인(Supabase)은 usage_stats, cafe24 의 그룹웨어 운영자(Supabase 세션 없음)는
 * 서버 함수 usage-gw(action stats)가 열람 토큰을 웹앱 whoami 로 확인한 뒤 같은 계산(usage_stats_core)을 돌려준다
 */
async function fetchUsageStatsRaw(from: string, to: string): Promise<{ data: unknown; error: { code?: string; message: string } | null }> {
  const { data: auth } = await supabase.auth.getSession();
  if (!GW_AUTH || auth.session) return supabase.rpc('usage_stats', { p_from: from, p_to: to, p_exclude_logged_in: false });
  const token = (await gwSession().catch(() => null))?.token || '';
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/usage-gw`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ action: 'stats', token, from, to }),
    });
    if (!res.ok) return { data: null, error: { message: res.status === 403 ? '이용 현황을 볼 권한이 없습니다.' : `이용 현황을 불러오지 못했습니다 (${res.status})` } };
    return { data: await res.json(), error: null };
  } catch {
    return { data: null, error: { message: '이용 현황을 불러오지 못했습니다 (네트워크).' } };
  }
}

export async function loadUsageStats(
  from: string,
  to: string
): Promise<{ ok: true; stats: UsageStats } | { ok: false; setupNeeded: boolean; message: string }> {
  const { data, error } = await fetchUsageStatsRaw(from, to);
  if (error) {
    const setupNeeded = error.code === 'PGRST202' || /could not find the function|schema cache/i.test(error.message);
    return { ok: false, setupNeeded, message: error.message };
  }
  const raw = (data || {}) as Partial<Pick<UsageStats, 'daily' | 'views' | 'devices' | 'since'>> & {
    device_kinds?: Partial<Record<'pc' | 'tablet' | 'mobile' | 'unknown', unknown>> | null;
    categories?: Partial<UsageByCategory>[];
    category_groups?: Partial<UsageByCategory>[];
    category_since?: string | null;
    searches?: Record<string, unknown>[];
    category_teams?: Record<string, unknown>[];
    category_team_since?: string | null;
    search_since?: string | null;
    accounts?: Record<string, unknown>[] | null;
    account_since?: string | null;
  };
  const num = (v: unknown) => Number(v) || 0;
  const cat = (c: Partial<UsageByCategory>): UsageByCategory => ({
    category: String(c.category ?? ''),
    visits: num(c.visits),
    picks: num(c.picks),
    seconds: num(c.seconds),
    views: Array.isArray(c.views) ? c.views.map(String) : [],
  });
  return {
    ok: true,
    stats: {
      daily: (raw.daily || []).map((d) => ({ date: String(d.date), visits: num(d.visits), pageviews: num(d.pageviews), seconds: num(d.seconds) })),
      views: (raw.views || []).map((v) => ({ view: String(v.view), visits: num(v.visits), pageviews: num(v.pageviews), seconds: num(v.seconds) })),
      devices: num(raw.devices),
      deviceKinds: raw.device_kinds
        ? { pc: num(raw.device_kinds.pc), tablet: num(raw.device_kinds.tablet), mobile: num(raw.device_kinds.mobile), unknown: num(raw.device_kinds.unknown) }
        : null,
      since: raw.since ? String(raw.since) : null,
      categories: raw.categories ? raw.categories.map(cat) : null,
      categoryGroups: (raw.category_groups || []).map(cat),
      categorySince: raw.category_since ? String(raw.category_since) : null,
      categoryTeams: raw.category_teams
        ? raw.category_teams.map((t) => ({ category: String(t.category ?? ''), company: String(t.company ?? ''), team: String(t.team ?? ''), visits: num(t.visits), picks: num(t.picks), seconds: num(t.seconds) }))
        : null,
      categoryTeamSince: raw.category_team_since ? String(raw.category_team_since) : null,
      searches: raw.searches ? raw.searches.map((s) => ({ term: String(s.term ?? ''), searches: num(s.searches), devices: num(s.devices), lastAt: String(s.last_at ?? '') })) : null,
      searchSince: raw.search_since ? String(raw.search_since) : null,
      accounts: !('accounts' in raw)
        ? 'setup'
        : raw.accounts
          ? raw.accounts.map((a) => ({
              userId: String(a.user_id ?? ''),
              email: String(a.email ?? ''),
              name: String(a.name ?? ''),
              company: String(a.company ?? ''),
              team: String(a.team ?? ''),
              position: String(a.position ?? ''),
              days: num(a.days),
              pageviews: num(a.pageviews),
              seconds: num(a.seconds),
              lastAt: String(a.last_at ?? ''),
              views: (Array.isArray(a.views) ? (a.views as Record<string, unknown>[]) : []).map((v) => ({
                view: String(v.view ?? ''),
                days: num(v.days),
                pageviews: num(v.pageviews),
                seconds: num(v.seconds),
              })),
            }))
          : null,
      accountSince: raw.account_since ? String(raw.account_since) : null,
    },
  };
}
