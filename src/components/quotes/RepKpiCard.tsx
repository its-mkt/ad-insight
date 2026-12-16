import React from 'react';
import type { QuoteRawRow, ViewId } from '../../types/dashboard';
import { fmt, sumBy } from '../../utils/format';
import { KpiCard, KpiDetailItems } from '../charts/KpiCard';

/** 최다 접수 담당자 카드 (견적 현황·종합 요약) — 미지정은 순위·평균에서 빼고, 하단 줄에는 담당 현황만 보여 준다 */
export const RepKpiCard: React.FC<{
  /** 카드 이름 */
  label: string;
  /** 지금 기간의 견적 */
  rows: QuoteRawRow[];
  /** 비교 기간의 견적 — 없으면 비교하지 않는다 */
  prevRows?: QuoteRawRow[] | null;
  /** 비교 문구 (prevRows 가 있을 때만 보인다) */
  cmpLabel?: string;
  /** 하단 줄에 1인 평균을 보일지 (기본 true) */
  withAverage?: boolean;
  /** 누르면 이동할 화면 */
  to?: ViewId;
}> = ({ label, rows, prevRows = null, cmpLabel, withAverage = true, to }) => {
  const counts = new Map<string, number>();
  rows.forEach((r) => {
    if (r.salesRep) counts.set(r.salesRep, (counts.get(r.salesRep) || 0) + 1);
  });
  const ranked = [...counts.entries()].sort(([a, x], [b, y]) => y - x || a.localeCompare(b, 'ko'));
  const top = ranked[0];
  const assigned = sumBy(ranked, ([, n]) => n);
  const average = assigned / ranked.length;
  const unassigned = rows.length - assigned;
  const prevTopCount = prevRows && top ? prevRows.filter((r) => r.salesRep === top[0]).length || null : null;
  const items: [string, string][] = [
    ...(top ? ([['최다 접수', `${top[1]}건`]] as [string, string][]) : []),
    ...(withAverage ? ([['1인 평균', `${average < 10 ? average.toFixed(1) : fmt(average)}건`]] as [string, string][]) : []),
    ...(unassigned ? ([['미지정', `${fmt(unassigned)}건`]] as [string, string][]) : []),
  ];
  return (
    <KpiCard
      to={to}
      label={label}
      value={top?.[0] || '–'}
      cur={top?.[1] ?? null}
      prev={prevTopCount}
      cmpLabel={prevRows ? cmpLabel : undefined}
      detail={<KpiDetailItems items={top ? items : [['최다 접수', '0건']]} />}
    />
  );
};
