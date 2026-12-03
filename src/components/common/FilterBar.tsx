import React from 'react';

export interface FilterBarProps {
  /** 검색칸(TextInput, className="filter-bar-search")·드롭다운·FilterReset 을 차례로 넣는다 */
  children: React.ReactNode;
  /** 이 화면에만 필요한 덮어쓰기 클래스 */
  className?: string;
}

/** 표 위 필터 한 줄 — 검색칸 + 드롭다운 필터 + 초기화 버튼 (좁으면 다음 줄로). 계정 관리 직원 표·이용 현황 계정별 표 */
export const FilterBar: React.FC<FilterBarProps> = ({ children, className }) => (
  <div className={className ? `filter-bar ${className}` : 'filter-bar'}>{children}</div>
);
