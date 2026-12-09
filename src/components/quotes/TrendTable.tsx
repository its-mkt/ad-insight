import React, { useState } from 'react';
import type { SeriesItem } from '../../types/dashboard';
import { sumBy } from '../../utils/format';
import { Card } from '../common/Card';
import { EmptyState } from '../common/EmptyState';
import { LIST_LIMIT, ShowMoreButton } from '../common/MoreButton';
import { ActiveMonthsContext, MonthHeadCells, MonthRow, NumWithShare } from '../common/TableRows';
import { Th } from '../common/Th';

interface TrendTableProps {
  id: string;
  title: React.ReactNode;
  /** 제목 옆 흐린 보조 제목 (예: '(단위: 원)') */
  subtitle?: React.ReactNode;
  /** 맨 아래 열 합계 줄 — 방문·페이지뷰처럼 줄끼리 더하면 뜻이 없는 표는 false (기본 true) */
  totalRow?: boolean;
  /** 첫 열 이름 */
  nameLabel: string;
  labels: string[];
  series: SeriesItem[];
  emptyMessage?: string;
  /** 아직 오지 않은 칸인지 (열 순번, 줄 이름 — 머리글·합계 줄은 null) — 해당 칸은 `–` 로 흐리게 표시한다 */
  isFuture?: (index: number, row: string | null) => boolean;
  /** 카드 제목 줄 오른쪽 끝에 놓을 도구 (보는 값 전환 등) */
  tools?: React.ReactNode;
  /** 옅은 바탕으로 강조할 열 번호 (labels 기준) — 기간 바로 고른 달 */
  activeColumns?: number[];
  /** 이름 칸을 좁게 (기기처럼 이름이 짧은 표) — 기본은 --col-source-compact */
  shortName?: boolean;
  /** 기준월 뒤 남은 달 이름 — 값 없이 `–` 열로 뒤에 붙인다 (월별 표를 12월까지 보이기, monthsAfter) */
  restLabels?: string[];
  /** 합계 칸 뒤에 줄 합계의 비중(%)을 흐리게 — 줄끼리 더해 전체가 되는 표만 (견적 현황 추이, 2026-12-04). 합계 열만 넓어진다 */
  totalShare?: boolean;
}

const NO_ACTIVE: string[] = [];

/** 추이 차트(MultiChart)의 표 보기 — 같은 labels·series 를 행·열로 펼친다 */
export const TrendTable: React.FC<TrendTableProps> = ({ id, title, subtitle, totalRow = true, nameLabel, labels, series, emptyMessage = '표시할 데이터가 없습니다.', isFuture: futureIn, tools, activeColumns, shortName = false, restLabels, totalShare = false }) => {
  const [showAll, setShowAll] = useState(false);
  // 남은 달 열 — 데이터가 있는 표에만, 값 0 + 아직 오지 않은 칸(`–`)으로 붙인다
  const rest = series.length && restLabels?.length ? restLabels : [];
  const shownCount = labels.length;
  if (rest.length) {
    labels = [...labels, ...rest];
    series = series.map((s) => ({ ...s, v: [...s.v, ...rest.map(() => 0)] }));
  }
  const isFuture = rest.length ? (i: number, row: string | null) => i >= shownCount || !!futureIn?.(i, row) : futureIn;
  const columns = labels.map((_, i) => String(i));
  // 합계 줄은 접힌 행까지 포함한 전체 합계다
  const columnTotal = (key: string) => sumBy(series, (s) => s.v[+key] ?? 0);
  const futureOf = (row: string | null) => (isFuture ? (key: string) => isFuture(+key, row) : undefined);
  const cell = (row: string | null, key: string, n: number) => (isFuture?.(+key, row) ? '–' : n);
  // 비중의 분모 — 접힌 줄까지 포함한 전체 합계
  const grandTotal = sumBy(columns, columnTotal);
  const totalCell = (n: number) =>
    totalShare ? <NumWithShare value={n} total={grandTotal} title={`전체 ${nameLabel} 합계 중 비중`} /> : n;
  return (
    <Card name={id} id={id} title={title} subtitle={subtitle} tools={tools}>
      {series.length && labels.length ? (
        <div className="its-table-wrap">
          <ActiveMonthsContext.Provider value={activeColumns?.map(String) ?? NO_ACTIVE}>
          {/* 열 너비를 똑같이 나누므로(table-layout: fixed) 좁은 화면에서는 열마다 월 칸 최소 폭(--col-month)을 지키고 가로로 넘긴다 */}
          <table className={`its-table-hover trend-tbl${totalShare ? ' trend-tbl-share' : ''}`} style={{ '--trend-name': shortName ? 'var(--col-name-short)' : 'var(--col-trend-name)', minWidth: `calc(var(--trend-name) + ${columns.length + 1} * var(--col-month) + var(--trend-total-extra)${totalShare ? ' + var(--trend-share-extra)' : ''})` } as React.CSSProperties}>
            <thead>
              <tr>
                <Th>{nameLabel}</Th>
                <MonthHeadCells columns={columns} label={(key) => labels[+key]} isFuture={futureOf(null)} />
                <Th className="its-num trend-total">합계</Th>
              </tr>
            </thead>
            <tbody>
              {series.slice(0, showAll ? undefined : LIST_LIMIT).map((s) => (
                <MonthRow key={s.k} label={s.k} columns={columns} isFuture={futureOf(s.k)} value={(key) => cell(s.k, key, s.v[+key] ?? 0)} total={totalCell(sumBy(s.v, (v) => v))} totalBold />
              ))}
              {totalRow && <MonthRow grp label="합계" columns={columns} isFuture={futureOf(null)} value={(key) => cell(null, key, columnTotal(key))} total={totalCell(grandTotal)} totalBold />}
            </tbody>
          </table>
          </ActiveMonthsContext.Provider>
          <ShowMoreButton noun={nameLabel} total={series.length} expanded={showAll} onToggle={() => setShowAll((v) => !v)} />
        </div>
      ) : (
        <EmptyState message={emptyMessage} />
      )}
    </Card>
  );
};
