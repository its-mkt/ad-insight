import { useEffect, useRef } from 'react';
import type { CategoryMap, DashboardData, ViewId } from '../types/dashboard';
import { categoryOfQuery, usageSearchTerm } from '../utils/search';
import { trackCategoryOpen, trackPageview, trackSearch } from '../lib/usage';

interface ViewUsageOptions {
  currentView: ViewId;
  /** 검색 화면의 검색어 */
  searchQuery: string;
  /** 대시보드 자료를 받았는지 — 검색어를 이름과 맞춰 보려면 자료가 있어야 한다 */
  hasData: boolean;
  data: DashboardData;
  categoryMap: CategoryMap;
}

/** 이용 현황 기록 — 화면 페이지뷰, 카테고리로 연 검색, 검색어별 (App 에서 옮김, 2026-12-04) */
export function useViewUsage({ currentView, searchQuery, hasData, data, categoryMap }: ViewUsageOptions): void {
  // 이용 현황 기록 — 화면(검색은 검색어)이 바뀔 때마다 페이지뷰 1회. 방문은 서버에서 기기당 하루 1회로 센다
  useEffect(() => {
    trackPageview(currentView);
    // 카테고리로 연 검색(검색창 카테고리 필터·종합 요약 카테고리 이름·카테고리 이름 입력)도 카테고리를 고른 것으로 1회 센다
    const category = currentView === 'search' ? categoryOfQuery(searchQuery) : null;
    if (category) trackCategoryOpen(category);
  }, [currentView, currentView === 'search' ? searchQuery : '']);

  // 이용 현황 '검색어별' — 검색 결과를 열 때마다 1회. 이름과 맞는지 보려면 자료가 있어야 하므로 자료를 받은 뒤에 센다
  const trackedSearch = useRef('');
  useEffect(() => {
    if (currentView !== 'search') {
      trackedSearch.current = '';
      return;
    }
    if (!searchQuery || !hasData || trackedSearch.current === searchQuery) return;
    trackedSearch.current = searchQuery;
    trackSearch(usageSearchTerm(searchQuery, data, categoryMap));
  }, [currentView, searchQuery, hasData, data, categoryMap]);
}
