import type { InternalFilterConfig, NamesMap, SiteId } from './types/analytics';
import namesItket from './data/names-itket.json';
import namesOncore from './data/names-oncore.json';

/**
 * 화면별 통계(GA4) 설정 — 예전 analytics 빌드가 화면에 심던 공개 값(제목·주소·수집 시작 달·내부 트래픽 필터·이름표).
 * 수집기 설정(collectors/analytics/config/ga4.json)과 같은 값으로 둔다.
 */

/** itket-analytics 수집기(Apps Script) 웹앱 — GA4 월별 값·실시간·페이지 분석을 로그인 없이 준다 */
export const ANALYTICS_WEBAPP_URL = 'https://script.google.com/macros/s/AKfycbwUvlWb29opO4AeQhDqqdDJl_EB5w3csE_F0LnceRqdXaC_NcZiAeqJ3DsoB-zpevFM/exec';

export interface AnalyticsSiteConfig {
  title: string;
  siteUrl: string;
  /** 수집 시작 달 — 온코어는 이 달부터 화면에 보인다 */
  startMonth: string;
  internal: InternalFilterConfig;
  /**
   * 상품번호·카테고리 코드·게시판 ID → 이름의 처음 값 (2026-12-02 analytics 저장소 마지막 갱신분).
   * 새 이름은 수집기 웹앱 응답의 names 가 덮어쓴다 (웹앱이 3시간마다 쇼핑몰에서 읽어 둔다)
   */
  names: NamesMap;
}

export const ANALYTICS_SITES: Record<SiteId, AnalyticsSiteConfig> = {
  itket: {
    title: '아이티켓 애널리틱스',
    siteUrl: 'https://itket.com',
    startMonth: '2025-01',
    internal: { state: 'active', since: '2026-10-15' },
    names: namesItket as NamesMap,
  },
  oncore: {
    title: '온코어 애널리틱스',
    siteUrl: 'https://on-core.co.kr',
    startMonth: '2026-10',
    internal: { state: 'testing', since: null }, // 2026-12-04 내부 트래픽 규칙(106.254.237.34/32) 추가, 데이터 필터는 테스트 — 활성화하면 { state: 'active', since: 'YYYY-MM-DD' }
    names: namesOncore as NamesMap,
  },
};

/** 그 사이트의 수집기 웹앱 주소 — 온코어는 같은 웹앱에 site=oncore 를 붙인다 */
export const analyticsWebappUrl = (site: SiteId): string => (site === 'oncore' ? `${ANALYTICS_WEBAPP_URL}?site=oncore` : ANALYTICS_WEBAPP_URL);
