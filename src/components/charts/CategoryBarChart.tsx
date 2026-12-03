import React from 'react';
import { RankBars, type RankBarsColumn, type RankBarsItem } from '@its-mkt/its-ui';
import type { CategoryBarItem } from '../../types/dashboard';
import { fmt, pctLabel } from '../../utils/format';

interface CategoryBarChartProps {
  id: string;
  list: CategoryBarItem[];
  emptyMessage?: string;
  /** 비교 대상이 없을 때(전체 기간) 전월 막대를 숨긴다 */
  hidePrev?: boolean;
  /** 비교 대상 이름 (기본 전월) */
  prevLabel?: string;
  /** 기준 기간 이름 (기본 기준월) */
  curLabel?: string;
  /** 전체 카테고리 소진 합계(만원). 주면 기준·비교 기간의 소진 비중(%)을 함께 보여 준다 */
  totalCur?: number;
  totalPrev?: number;
  /** 주면 카테고리 이름이 버튼이 되어, 누르면 그 카테고리 이름을 넘긴다 (검색 결과로 이동 등) */
  onSelect?: (category: string) => void;
}

const amountText = (v: number) => `${fmt(v)}만`;

/**
 * 카테고리별 소진 — its-ui RankBars. 굵은 막대(기준 기간) · 얇은 막대(비교 기간) + 오른쪽 값 열(증감 · 견적).
 * 비교가 없으면(전체 기간) 막대 + 소진 · 비중 · 견적 열. 소진이 기준·비교 모두 0 인 카테고리는 RankBars 가 숨긴다
 */
export const CategoryBarChart: React.FC<CategoryBarChartProps> = ({
  id,
  list,
  emptyMessage = '표시할 데이터가 없습니다.',
  hidePrev = false,
  prevLabel = '전월',
  curLabel = '기준월',
  totalCur,
  totalPrev,
  onSelect,
}) => {
  const hasQ = list.some((c) => c.q != null);
  const hasShare = (totalCur ?? 0) > 0;
  const shareOf = (v: number, total?: number) => (total && total > 0 ? Math.round((v / total) * 1000) / 10 : null);
  const subOf = (share: number | null) => (share == null ? undefined : `(${pctLabel(share)})`);
  const qOf = new Map(list.map((c) => [c.k, c.q]));
  const rows: RankBarsItem[] = list.map((c) => ({
    key: c.k,
    value: c.cur,
    prev: hidePrev ? undefined : c.prev,
    color: 'var(--bar)',
    sub: subOf(hasShare ? shareOf(c.cur, totalCur) : null),
    prevSub: subOf(hasShare && !hidePrev ? shareOf(c.prev, totalPrev) : null),
  }));
  const quoteCol: RankBarsColumn = {
    label: '견적',
    render: (it) => {
      const q = qOf.get(it.key);
      return q != null && q > 0 ? `${q}건` : '–';
    },
  };
  const columns: RankBarsColumn[] = [
    ...(hidePrev ? [{ label: '소진', width: '3.5rem', render: (it: RankBarsItem) => amountText(it.value), strong: true }] : []),
    ...(hidePrev && hasShare ? [{ label: '비중', render: (it: RankBarsItem) => pctLabel(shareOf(it.value, totalCur) ?? 0), strong: true }] : []),
    ...(hasQ ? [quoteCol] : []),
  ];
  return (
    <RankBars
      id={id}
      items={rows}
      compare={!hidePrev}
      curLabel={hidePrev ? '전체 기간' : curLabel}
      prevLabel={prevLabel}
      nameLabel="카테고리"
      barLabel="소진액"
      format={amountText}
      prevColor="var(--bar2)"
      columns={columns}
      onSelect={onSelect}
      selectTitle={(k) => `${k} 검색 결과 보기`}
      emptyMessage={emptyMessage}

    />
  );
};
