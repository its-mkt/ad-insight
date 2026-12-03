import type { ViewTab } from '../types/analytics';

/**
 * 화면별 통계(analytics) 탭 주소 — ad-insight 화면 경로 뒤 파라미터로 둔다.
 *   /itket/analytics                         전환 분석 (첫 탭)
 *   /itket/analytics?tab=overview            예전 GA4 요약 탭 주소 — 전환 분석으로 (2026-12-03 탭 없앰, 일별 추이는 전환 분석의 '날짜' 보기)
 *   /oncore/analytics?tab=content            온코어 페이지 · 상품
 *   /itket/analytics?tab=live                실시간 접속 (2026-12-03)
 *   /itket/analytics?tab=page&q=/goods/123   예전 URL 분석 탭 주소 — 페이지 · 상품 탭으로 옮기고 그 검색어로 URL 분석 서랍을 연다 (2026-12-03 탭 없앰)
 * 기간은 다른 메뉴처럼 기간 선택 바가 정한다 (주소에 남기지 않는다). 앱 주소 만들기는 utils/route 의 analyticsHref.
 */

export const ANALYTICS_TABS: ViewTab[] = ['conversion', 'content', 'live'];

export interface AnalyticsRoute {
  tab: ViewTab;
  /** 예전 URL 분석 탭 주소(?tab=page)로 들어왔을 때만 — 열어 줄 URL 분석 서랍의 검색어(빈 문자열이면 빈 서랍). 주소에는 다시 남기지 않는다 */
  q?: string;
}

/** 파라미터 값 — 경로 검색어의 '/' 는 그대로 둬서 주소를 읽기 쉽게 한다 */
const enc = (s: string) => encodeURIComponent(s).replace(/%2F/gi, '/');

/** '?tab=content' 같은 파라미터 → 탭 (모르는 탭·예전 GA4 요약은 전환 분석). 예전 '?tab=page&q=/goods' 는 페이지 · 상품 탭 + 서랍 검색어 */
export function parseAnalyticsQuery(params: string): AnalyticsRoute {
  const p = new URLSearchParams(params.replace(/^\?/, ''));
  if (p.get('tab') === 'page') return { tab: 'content', q: (p.get('q') || '').trim() };
  const tab = ANALYTICS_TABS.includes(p.get('tab') as ViewTab) ? (p.get('tab') as ViewTab) : 'conversion';
  return { tab };
}

/** 탭 → 파라미터 문자열 ('?' 제외, 첫 탭인 전환 분석은 빈 문자열).
 * 예전 URL 분석 주소(q 가 있는 경로)는 그대로 둔다 — 앱이 첫 주소를 정리할 때 검색어가 지워지지 않게. 화면(AnalyticsView)이 서랍을 연 뒤 '?tab=content' 로 바꾼다 */
export function analyticsQuery({ tab, q }: AnalyticsRoute): string {
  if (q !== undefined) return `tab=page${q ? `&q=${enc(q)}` : ''}`;
  return tab === 'conversion' ? '' : `tab=${tab}`;
}

/** 지금 주소의 탭·검색어 */
export const readAnalyticsRoute = (): AnalyticsRoute => parseAnalyticsQuery(window.location.search);

