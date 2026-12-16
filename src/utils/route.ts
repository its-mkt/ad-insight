import type { SiteId, ViewId } from '../types/dashboard';
import { VALID_VIEWS } from './constants';
import { analyticsQuery, parseAnalyticsQuery, type AnalyticsRoute } from '../analytics/utils/route';
import { readPeriodQuery, withPeriodQuery } from './periodQuery';

export const SITES: SiteId[] = ['itket', 'oncore'];

/** 앱이 놓인 경로 — 공용 도메인 아래 '/ad-insight' (vite base, 끝 '/' 제외). 화면 경로는 이 뒤에 붙는다 */
const BASE = import.meta.env.BASE_URL.replace(/\/+$/, '');

/** 주소 경로에서 앱 경로('/ad-insight')를 뗀 화면 경로 — '/ad-insight/itket/quotes' → '/itket/quotes' */
function stripBase(pathname: string): string {
  if (!BASE) return pathname;
  if (pathname === BASE) return '/';
  return pathname.startsWith(`${BASE}/`) ? pathname.slice(BASE.length) : pathname;
}

/** 지금 열 수 있는 사이트 — 막힌 사이트 주소는 아이티켓으로 연다 (온코어 수집기가 아직 연결 전이면 화면에서 안내를 보여 준다) */
export const SITE_ENABLED: Record<SiteId, boolean> = { itket: true, oncore: true };

export interface Route {
  site: SiteId;
  view: ViewId;
  /** 검색 화면의 검색어, 화면별 통계는 탭 파라미터('tab=page&q=…') — 다른 화면은 빈 문자열 */
  query: string;
}

/** '/itket/quotes', 'itket/search' 같은 경로 조각과 '?q=' 문자열 → 사이트·화면·검색어 */
function routeOf(path: string, params: string): Route {
  const parts = path.split('/').filter(Boolean);
  const named: SiteId = SITES.includes(parts[0] as SiteId) ? (parts.shift() as SiteId) : 'itket';
  const site: SiteId = SITE_ENABLED[named] ? named : 'itket';
  const name = (parts[0] || 'overview') as ViewId;
  const view = VALID_VIEWS.includes(name) ? name : 'overview';
  const query = view === 'search' ? (new URLSearchParams(params).get('q') || '').trim() : view === 'analytics' ? analyticsQuery(parseAnalyticsQuery(params)) : '';
  return { site, view, query };
}

/**
 * 지금 주소 → 사이트·화면·검색어.
 * 경로('/itket', '/oncore/quotes', '/itket/search?q=HPE')가 기준이고, 예전 해시 주소('#quotes', '#itket/quotes', '#search?q=HPE')도 읽는다.
 * 사이트가 없으면 아이티켓으로 연다.
 */
export function parseRoute(loc: Pick<Location, 'pathname' | 'search' | 'hash'> = window.location): Route {
  const hash = loc.hash.replace(/^#/, '');
  if (hash) {
    const [path, params = ''] = hash.split('?');
    return routeOf(path, params);
  }
  return routeOf(stripBase(loc.pathname), loc.search.replace(/^\?/, ''));
}

/** 사이트·화면·검색어 → 주소 경로(앱 경로 포함). 종합 요약은 사이트만('/ad-insight/itket') */
export function routePath(site: SiteId, view: ViewId, query = ''): string {
  if (view === 'overview') return `${BASE}/${site}`;
  if (view === 'analytics') return `${BASE}/${site}/analytics${query ? `?${query}` : ''}`;
  return `${BASE}/${site}/${view}${view === 'search' && query ? `?q=${encodeURIComponent(query)}` : ''}`;
}

/** 화면별 통계의 탭·검색어 → 앱 주소 (예: '/ad-insight/itket/analytics?tab=conversion') */
export const analyticsHref = (site: SiteId, route: AnalyticsRoute): string => routePath(site, 'analytics', analyticsQuery(route));

/** 화면 탭을 ?tab= 으로 남기는 화면 (hooks/useUrlTab) — 정식 경로로 바꿀 때 이 값을 지우지 않는다 */
const TAB_VIEWS: ViewId[] = ['overview', 'survey'];

/** 지금 주소가 정식 경로와 다르면(사이트 없는 '/', 예전 해시 '#quotes' 등) 기록을 남기지 않고 정식 경로로 바꾼다. 읽은 경로를 돌려준다.
 * 기간 매개변수(m·yt·all·from·to, utils/periodQuery)는 남긴다 */
export function normalizeRoutePath(): Route {
  const route = parseRoute();
  const [base, query = ''] = routePath(route.site, route.view, route.query).split('?');
  const tab = TAB_VIEWS.includes(route.view) ? new URLSearchParams(window.location.search).get('tab') : null;
  const q = tab ? new URLSearchParams({ tab }).toString() : query;
  const path = base + withPeriodQuery(q, readPeriodQuery(window.location.search));
  if (window.location.pathname + window.location.search + window.location.hash !== path) window.history.replaceState(null, '', path);
  return route;
}

/** 새로고침 없이 앱 안의 다른 주소로 간다 — App 이 popstate 를 듣고 화면을 바꾼다.
 * 기간은 화면 사이에서 함께 쓰므로, 가는 주소에 기간 매개변수가 없으면 지금 기간을 붙인다 (App 이 popstate 에서 주소의 기간을 읽는다) */
export function navigateTo(path: string): void {
  const [base, q = ''] = path.split('?');
  const own = readPeriodQuery(q);
  const keep = own.month || own.year || own.all || own.range ? own : readPeriodQuery(window.location.search);
  window.history.pushState(null, '', base + withPeriodQuery(q, keep));
  window.dispatchEvent(new PopStateEvent('popstate'));
}
