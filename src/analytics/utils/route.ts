import type { ViewTab } from '../types/analytics';

/**
 * 화면별 통계(analytics) 탭 주소 — ad-insight 화면 경로 뒤 파라미터로 둔다.
 *   /itket/analytics                         종합 요약
 *   /itket/analytics?tab=conversion          전환 분석
 *   /oncore/analytics?tab=content            온코어 페이지 · 상품
 *   /itket/analytics?tab=page&q=/goods/123   URL 분석 · 검색어
 * 기간은 다른 메뉴처럼 기간 선택 바가 정한다 (주소에 남기지 않는다). 앱 주소 만들기는 utils/route 의 analyticsHref.
 */

export const ANALYTICS_TABS: ViewTab[] = ['overview', 'conversion', 'content', 'page'];

export interface AnalyticsRoute {
  tab: ViewTab;
  /** URL 분석 검색어 (다른 탭은 빈 문자열) */
  q: string;
}

/** 파라미터 값 — 경로 검색어의 '/' 는 그대로 둬서 주소를 읽기 쉽게 한다 */
const enc = (s: string) => encodeURIComponent(s).replace(/%2F/gi, '/');

/** '?tab=page&q=/goods' 같은 파라미터 → 탭·검색어 (모르는 탭은 종합 요약) */
export function parseAnalyticsQuery(params: string): AnalyticsRoute {
  const p = new URLSearchParams(params.replace(/^\?/, ''));
  const tab = ANALYTICS_TABS.includes(p.get('tab') as ViewTab) ? (p.get('tab') as ViewTab) : 'overview';
  return { tab, q: tab === 'page' ? (p.get('q') || '').trim() : '' };
}

/** 탭·검색어 → 파라미터 문자열 ('?' 제외, 종합 요약은 빈 문자열) */
export function analyticsQuery({ tab, q }: AnalyticsRoute): string {
  if (tab === 'overview') return '';
  return `tab=${tab}${tab === 'page' && q ? `&q=${enc(q)}` : ''}`;
}

/** 지금 주소의 탭·검색어 */
export const readAnalyticsRoute = (): AnalyticsRoute => parseAnalyticsQuery(window.location.search);

