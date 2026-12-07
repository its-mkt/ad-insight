import React, { useMemo, useState } from 'react';
import type { SpendRow } from '../../types/dashboard';
import { mLabel, sumBy, THIS_M } from '../../utils/format';
import { EXTERNAL_LINKS } from '../../utils/constants';
import { DeltaSpan } from '../charts/KpiCard';
import { TableFootnote } from '../common/TableFootnote';
import { useSort } from '../../hooks/useSort';
import { SortableTh } from '../common/SortableTh';
import { Card } from '../common/Card';
import { ActiveMonthsContext, MonthHeadCells, MonthRow, NumWithShare, PendingMonthsContext } from '../common/TableRows';
import { ExtLink } from '../common/ExtLink';
import { koText, sortRows, sortThProps } from '../../utils/sortRows';
import { isMdfRow, isStoreRow, SpendMonthTable, type SpendMonthTableProps } from './SpendMonthTable';

export interface SpendSeriesRow {
  k: string;
  f: (r: SpendRow) => boolean;
  raw?: number[];
  v?: number[];
}

interface SpendDetailTableProps {
  series: SpendSeriesRow[];
  allMonths12: string[];
  months: string[];
  isFuture: (mo: string) => boolean;
  at: (mo: string) => SpendRow[];
  mdfCost: (mo: string) => number;
  storeCost: (mo: string) => number;
  /** 전년 동월 — 진행 중인 달은 작년 같은 날짜까지, 자를 수 없으면 null('–') */
  lastY: (mo: string) => number | null;
  /** 기간 선택이 '전체' — 열이 연도이고 전년 비교 행이 없다 */
  allPeriod?: boolean;
  colLabel?: (key: string) => string;
  /** 옅은 바탕으로 강조할 열 키 — 기간 바로 고른 달 (activeMonthsOf) */
  activeMonths?: string[];
  /** 월별 보기 — 주면 달 열 표 대신 당월 한 달의 비중·전월·전년 비교 표를 그린다 (2026-12-07) */
  month?: Omit<SpendMonthTableProps, 'series'>;
  /** 카드 보조 제목 — 선택 기간 보기는 그 기간, 연간 추이는 연도 */
  subtitle?: string;
  /** 카드 제목 줄 오른쪽 도구 — 선택 기간/연간 추이 구간 선택 */
  tools?: React.ReactNode;
}

type SortKey = 'name' | 'total';

export const SpendDetailTable: React.FC<SpendDetailTableProps> = ({
  series,
  allMonths12,
  months,
  isFuture,
  at,
  mdfCost,
  storeCost,
  lastY,
  allPeriod = false,
  colLabel = mLabel,
  activeMonths = [],
  month,
  subtitle,
  tools,
}) => {
  const sort = useSort<SortKey>('total');
  const { sortKey, sortOrder } = sort;
  const [mdfOpen, setMdfOpen] = useState(false);
  // 합계 줄을 눌러 전년 동월·전년비를 펼친다 — 처음엔 접힘 (2026-12-07 사용자 결정)
  const [lyOpen, setLyOpen] = useState(false);

  // MDF·스토어 캠페인은 매체 줄에서 떼어 내 따로 줄을 둔다 — 매체 줄 + MDF + 스토어 = 합계 (2026-12-07 사용자 결정)
  const isMdf = isMdfRow;
  const isStore = isStoreRow;
  const mediaValue = (s: SpendSeriesRow) => (mo: string) => sumBy(at(mo).filter((r) => s.f(r) && !isMdf(r) && !isStore(r)), (r) => r.cost);
  const rowTotal = (mo: string) => sumBy(series, (s) => mediaValue(s)(mo)) + mdfCost(mo) + storeCost(mo);

  // MDF 를 매체별로 — 캠페인 이름에 MDF 가 들어간 광고비 (집행이 없는 매체는 줄을 만들지 않는다)
  const mdfOfMedia = (media: string) => (mo: string) =>
    sumBy(at(mo).filter((r) => r.media === media && isMdf(r)), (r) => r.cost);
  const mdfChildren = ['Google', 'Naver']
    .map((media) => ({ media, value: mdfOfMedia(media), total: sumBy(months, mdfOfMedia(media)) }))
    .filter((c) => c.total > 0);

  const getTotal = (s: SpendSeriesRow) => sumBy(months, mediaValue(s));
  // 합계 칸 비중의 분모 — 합계 줄과 같은 기간 전체 광고비 (2026-12-04)
  const grandTotal = sumBy(months, rowTotal);
  const mdfTotal = sumBy(months, mdfCost);
  const storeTotal = sumBy(months, storeCost);
  // 한 달이라도 전년 값을 자를 수 없으면 합계 칸도 비교하지 않는다
  const lyTotal = months.some((mo) => lastY(mo) == null) ? null : sumBy(months, (mo) => lastY(mo) ?? 0);

  const sortedSeries = useMemo(() => {
    return sortRows(series, (s) => (sortKey === 'name' ? s.k : getTotal(s)), sortOrder, undefined, koText);
  }, [series, sortKey, sortOrder, months, at]);

  return (
    <Card name="spend-monthly" tableWrap id="spend-monthly" title={allPeriod ? '연도별 집행 상세 내역' : month ? '집행 상세 내역' : '월별 집행 상세 내역'} subtitle={subtitle} tools={tools}>
      <div>
        {/* 연도 열만 있을 때는 월별 표의 min-width(72rem)가 불필요한 가로 스크롤을 만든다 */}
        {month ? (
          <SpendMonthTable series={series} {...month} />
        ) : (
        <ActiveMonthsContext.Provider value={activeMonths}>
        {/* 진행 중인 달(오늘이 속한 달) 열은 흐리게 — 수집 시점까지라 작아 보인다. 합계 칸은 그대로 (2026-12-07) */}
        <PendingMonthsContext.Provider value={allMonths12.includes(THIS_M) ? [THIS_M] : []}>
        <table className="its-table-hover" id="tbSpendDetail" style={allPeriod ? { minWidth: 'auto' } : undefined}>
          <colgroup>
            <col className="col-mo-label" />
            {allMonths12.map((mo) => (
              <col key={mo} className="col-mo-val" />
            ))}
            <col className="col-mo-total" />
          </colgroup>
          <thead>
            <tr>
              <SortableTh sortKey="name" {...sortThProps(sort)}>구분</SortableTh>
              <MonthHeadCells columns={allMonths12} label={colLabel} isFuture={isFuture} />
              <SortableTh sortKey="total" {...sortThProps(sort)} className="its-num">합계</SortableTh>
            </tr>
          </thead>
          <tbody>
            {sortedSeries.map((s) => (
              <MonthRow
                key={s.k}
                label={s.k}
                columns={allMonths12}
                isFuture={isFuture}
                value={mediaValue(s)}
                total={<NumWithShare value={getTotal(s)} total={grandTotal} title="전체 광고비 중 비중" />}
                totalBold
              />
            ))}
            <MonthRow
              label="MDF"
              columns={allMonths12}
              isFuture={isFuture}
              value={mdfCost}
              total={<NumWithShare value={mdfTotal} total={grandTotal} title="전체 광고비 중 비중" />}
              totalBold
              onToggle={mdfChildren.length ? () => setMdfOpen((v) => !v) : undefined}
              open={mdfOpen}
            />
            {mdfOpen &&
              mdfChildren.map((c) => (
                <MonthRow key={c.media} sub child label={c.media} columns={allMonths12} isFuture={isFuture} value={c.value} total={c.total} />
              ))}
            <MonthRow
              label="스토어"
              columns={allMonths12}
              isFuture={isFuture}
              value={storeCost}
              total={<NumWithShare value={storeTotal} total={grandTotal} title="전체 광고비 중 비중" />}
              totalBold
            />
            <MonthRow
              grp
              label="합계"
              columns={allMonths12}
              isFuture={isFuture}
              value={rowTotal}
              total={<NumWithShare value={grandTotal} total={grandTotal} />}
              totalBold
              onToggle={allPeriod ? undefined : () => setLyOpen((v) => !v)}
              open={lyOpen}
            />
            {!allPeriod && lyOpen && (
              <>
            <MonthRow sub child label="전년 동월" columns={allMonths12} isFuture={isFuture} value={(mo) => lastY(mo) ?? '–'} total={lyTotal ?? '–'} />
            <MonthRow
              sub
              child
              label="전년비"
              columns={allMonths12}
              isFuture={isFuture}
              value={(mo) => { const b = lastY(mo); return b == null ? '–' : <DeltaSpan a={rowTotal(mo)} b={b} />; }}
              total={lyTotal == null ? '–' : <DeltaSpan a={grandTotal} b={lyTotal} />}
            />
              </>
            )}
          </tbody>
        </table>
        </PendingMonthsContext.Provider>
        </ActiveMonthsContext.Provider>
        )}
        <TableFootnote
          unit="원"
          basis={
            month
              ? '산출 근거: VAT 포함 실소진액 · 진행 중인 달은 1일~수집한 날짜를 같은 날짜 구간과 비교, 날짜로 자를 수 없는 값(메타·수동 입력 MDF 등)은 비교하지 않음(–)'
              : '산출 근거: VAT 포함 실소진액 (당월은 수집 시점까지) · 합계 줄을 누르면 전년 동월 — 진행 중인 달은 작년 같은 날짜까지, 자를 수 없으면 비교하지 않음(–)'
          }
          sources={[
            <span key="api">
              API:{' '}
              <ExtLink href={EXTERNAL_LINKS.googleAds} title="Google SA·DA 자동 수집">Google Ads</ExtLink>{' '}
              ·{' '}
              <ExtLink href={EXTERNAL_LINKS.naverSearchAd} title="Naver SA 자동 수집">네이버 검색광고</ExtLink>{' '}
              ·{' '}
              <ExtLink href={EXTERNAL_LINKS.naverSmartStore} title="네이버 커머스 API 자동 수집">스마트스토어</ExtLink>
            </span>,
            <span key="sheet">
              시트: <span title="네이버 DA 리포트 시트">네이버 DA</span> ·{' '}
              <ExtLink href={EXTERNAL_LINKS.metaAds} title="Meta Ads 관리자 수치를 시트에 수동 입력">Meta</ExtLink>{' '}
              · <span title="MDF 업로드 시트 + HPE_MDF 캠페인">MDF</span>
            </span>,
          ]}
        />
      </div>
    </Card>
  );
};
