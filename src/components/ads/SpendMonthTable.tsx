import React, { useState } from 'react';
import type { SpendRow } from '../../types/dashboard';
import { sumBy } from '../../utils/format';
import { DeltaSpan } from '../charts/KpiCard';
import { Th } from '../common/Th';
import { SortableTh } from '../common/SortableTh';
import { useSort } from '../../hooks/useSort';
import { koText, sortRows, sortThProps } from '../../utils/sortRows';
import { NumTd, shareText, TotalRow, TreeChildRow, TreeParentRow } from '../common/TableRows';
import type { SpendSeriesRow } from './SpendDetailTable';

/** MDF 캠페인 — 캠페인 이름에 MDF 가 들어간 광고비 */
export const isMdfRow = (r: SpendRow) => r.campaign.includes('MDF');
/** 스토어 캠페인 — MDF 가 아닌 스토어 캠페인 */
export const isStoreRow = (r: SpendRow) => !isMdfRow(r) && r.campaign.includes('스토어');

/** 일별 자료로 자를 수 있는 매체 (utils/dayData 의 DAILY_MEDIA 와 같다) */
const DAILY_MEDIA = ['Google', 'Naver'];

/** 한 기간(당월·전월·전년)의 광고비 */
export interface SpendSide {
  /** 그 기간 광고비 행 */
  rows: SpendRow[];
  /** MDF 금액 — 같은 기준으로 자를 수 없으면 null (비교하지 않음) */
  mdf: number | null;
  /** 스토어 금액 — 같은 기준으로 자를 수 없으면 null */
  store: number | null;
  /** 일별 자료로 자른 기간 — 일별 자료가 없는 매체(메타 등)가 섞인 줄은 비교하지 않는다 */
  cut: boolean;
}

export interface SpendMonthTableProps {
  series: SpendSeriesRow[];
  /** 당월(또는 고른 일·기간) */
  cur: SpendSide;
  /** 전월 비교 — 비교할 수 없으면 null */
  prev: SpendSide | null;
  /** 전년 비교 — 비교할 수 없으면 null */
  ly: SpendSide | null;
  /** 전월 열 이름 ('전월' · '전월 동기간') */
  prevLabel: string;
  /** 전년 열 이름 ('전년 동월' · '전년 동기간') */
  lyLabel: string;
}

type SortKey = 'name' | 'cur' | 'prev' | 'prevDelta' | 'ly' | 'lyDelta';

/** 증감률 (정렬용) — 비교 값이 없거나 0 이면 null 이라 맨 뒤로 */
const rateOf = (a: number | null, b: number | null): number | null => (a != null && b != null && b > 0 ? (a - b) / b : null);

const mediaRows = (rows: SpendRow[], s: SpendSeriesRow) => rows.filter((r) => s.f(r) && !isMdfRow(r) && !isStoreRow(r));

/**
 * 매체 광고비 월별 집행 상세 — 당월 한 달을 매체·MDF·스토어별로, 비중과 전월·전년 비교를 함께 (2026-12-07 사용자 결정).
 * 진행 중인 달은 같은 날짜까지로 자른 값끼리만 비교하고, 자를 수 없는 값은 '–'.
 */
export const SpendMonthTable: React.FC<SpendMonthTableProps> = ({ series, cur, prev, ly, prevLabel, lyLabel }) => {
  const [mdfOpen, setMdfOpen] = useState(false);
  const sort = useSort<SortKey>('cur');

  // 매체 줄 값 — 일별로 자른 기간인데 일별 자료가 없는 매체 행이 섞이면 비교하지 않는다
  const mediaOf = (side: SpendSide | null, s: SpendSeriesRow): number | null => {
    if (!side) return null;
    if (side.cut && [...mediaRows(cur.rows, s), ...mediaRows(side.rows, s)].some((r) => !DAILY_MEDIA.includes(r.media))) return null;
    return sumBy(mediaRows(side.rows, s), (r) => r.cost);
  };
  const totalOf = (side: SpendSide | null): number | null => {
    if (!side || side.mdf == null || side.store == null) return null;
    const parts = series.map((s) => mediaOf(side, s));
    return parts.some((v) => v == null) ? null : sumBy(parts, (v) => v ?? 0) + side.mdf + side.store;
  };
  const curTotal = totalOf(cur) ?? 0;

  // MDF 를 매체별로 — 집행이 없는 매체는 줄을 만들지 않는다
  const mdfOfMedia = (side: SpendSide | null, media: string): number | null =>
    side && side.mdf != null ? sumBy(side.rows.filter((r) => r.media === media && isMdfRow(r)), (r) => r.cost) : null;
  const mdfChildren = DAILY_MEDIA.filter((m) => [cur, prev, ly].some((side) => (mdfOfMedia(side, m) ?? 0) > 0));

  // 정렬은 매체 줄만 — MDF·스토어·합계는 연별 표처럼 아래에 고정한다 (2026-12-07). 비교 값이 '–' 인 줄은 맨 뒤
  const sortValue = (s: SpendSeriesRow): string | number | null => {
    const c = mediaOf(cur, s);
    switch (sort.sortKey) {
      case 'name': return s.k;
      case 'prev': return mediaOf(prev, s);
      case 'prevDelta': return rateOf(c, mediaOf(prev, s));
      case 'ly': return mediaOf(ly, s);
      case 'lyDelta': return rateOf(c, mediaOf(ly, s));
      default: return c;
    }
  };
  const sorted = sortRows(series, sortValue, sort.sortOrder, undefined, koText);
  const th = sortThProps(sort);

  const cells = (c: number | null, p: number | null, l: number | null, total: number, bold = false) => (
    <>
      <NumTd value={c} bold={bold} />
      <NumTd>{shareText(c, total) || '–'}</NumTd>
      <NumTd>{c != null && p != null ? <DeltaSpan a={c} b={p} /> : '–'}</NumTd>
      <NumTd>{c != null && l != null ? <DeltaSpan a={c} b={l} /> : '–'}</NumTd>
      {/* 비교 금액은 증감의 근거 — 끝에 두되 읽어야 하는 값이라 보통 글자 (2026-12-07 사용자 결정) */}
      <NumTd value={p} />
      <NumTd value={l} />
    </>
  );

  return (
    <table className="its-table-hover" id="tbSpendMonth">
      <colgroup>
        <col />
        <col style={{ width: 'var(--col-amount)' }} />
        <col style={{ width: 'var(--col-rate)' }} />
        <col style={{ width: 'var(--col-rate)' }} />
        <col style={{ width: 'var(--col-rate)' }} />
        <col style={{ width: 'var(--col-amount)' }} />
        <col style={{ width: 'var(--col-amount)' }} />
      </colgroup>
      <thead>
        <tr>
          <SortableTh sortKey="name" {...th}>구분</SortableTh>
          {/* 기간은 카드 보조 제목에 있으므로 머리글은 '광고비' (2026-12-07 사용자 결정) */}
          <SortableTh sortKey="cur" {...th} className="its-num">광고비</SortableTh>
          <Th className="its-num" tip="당월 광고비 합계 중 비중 (MDF 하위 줄은 MDF 중 비중)">비중</Th>
          {/* 순서: 많이 보는 금액·비중·증감을 앞에, 비교 금액은 끝에 참고로 (2026-12-07 사용자 결정) */}
          <SortableTh sortKey="prevDelta" {...th} className="its-num">전월비</SortableTh>
          <SortableTh sortKey="lyDelta" {...th} className="its-num">전년비</SortableTh>
          <SortableTh sortKey="prev" {...th} className="its-num">{prevLabel}</SortableTh>
          <SortableTh sortKey="ly" {...th} className="its-num">{lyLabel}</SortableTh>
        </tr>
      </thead>
      <tbody>
        {sorted.map((s) => (
          <TreeParentRow key={s.k} label={s.k}>
            {cells(mediaOf(cur, s), mediaOf(prev, s), mediaOf(ly, s), curTotal)}
          </TreeParentRow>
        ))}
        <TreeParentRow label="MDF" childCount={mdfChildren.length} showCount={false} open={mdfOpen} onToggle={() => setMdfOpen((v) => !v)}>
          {cells(cur.mdf, prev?.mdf ?? null, ly?.mdf ?? null, curTotal)}
        </TreeParentRow>
        {mdfOpen &&
          mdfChildren.map((m) => {
            const c = mdfOfMedia(cur, m);
            return (
              <TreeChildRow key={m} label={m}>
                {cells(c, mdfOfMedia(prev, m), mdfOfMedia(ly, m), cur.mdf ?? 0)}
              </TreeChildRow>
            );
          })}
        <TreeParentRow label="스토어">{cells(cur.store, prev?.store ?? null, ly?.store ?? null, curTotal)}</TreeParentRow>
        <TotalRow label="합계">{cells(curTotal, totalOf(prev), totalOf(ly), curTotal, true)}</TotalRow>
      </tbody>
    </table>
  );
};
