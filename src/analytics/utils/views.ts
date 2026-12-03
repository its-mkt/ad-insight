import type { ViewTab } from '../types/analytics';

/** 화면 이름 — 사이드바 메뉴 · 헤더 경로 · 화면 머리말이 같은 이름을 쓴다 (ad-insight VIEW_TITLES 와 같은 방식) */
export const VIEW_TITLES: Record<ViewTab, string> = {
  // 메뉴 '유입 · 전환' 안에서 어디로 들어와 전환했는지 보는 탭 (2026-12-03 사용자 요청 — '전환 분석' → '유입 경로', 안의 표 카드 제목은 '전환 분석' 그대로)
  conversion: '유입 경로',
  // 방문자가 본 페이지(상품·카테고리·게시판 포함) 순위와 URL 분석 (2026-12-03 사용자 지정 — '페이지 · 상품' → '방문 페이지')
  content: '방문 페이지',
  // 탭 위 접힌 줄을 탭으로 옮김 (2026-12-03) — 탭 이름 옆에 지금 접속 수
  live: '실시간 접속',
};

/** 화면 머리말 아래 한 줄 설명 */
export const VIEW_DESC: Record<ViewTab, string> = {
  conversion: '방문과 전환 완료 화면을 본 방문을 유입 매체 · 랜딩 페이지 · 날짜별로 분석',
  content: '많이 본 페이지와 고도몰 상품 · 카테고리 · 게시판 순위 · URL 분석으로 페이지 하나의 성과 조회',
  live: '지금(최근 30분) 사이트에 접속한 방문자와 보고 있는 페이지 — 기간 선택과 상관없이 15초마다 갱신',
};

/** 연도를 고르면 탭과 상관없이 연간 화면이 열린다 */
export const YEAR_TITLE = '연간 요약';
export const yearDesc = (year: string) => `${year}년 월별 방문 · 전환 성과를 모아 보는 연간 리포트`;
