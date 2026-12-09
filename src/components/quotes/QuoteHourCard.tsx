import React from 'react';
import type { QuoteRawRow } from '../../types/dashboard';
import type { ChartTableMode } from '../common/SegmentedControl';
import { fmt, pctLabel } from '../../utils/format';
import { QUOTE_HOURS, QUOTE_WEEKDAYS, quoteHourGrid } from '../../utils/quoteHours';
import { Card } from '../common/Card';
import { EmptyState } from '../common/EmptyState';
import { ViewNote } from '../common/Note';
import { NumTd, TotalRow } from '../common/TableRows';
import { Th } from '../common/Th';

interface QuoteHourCardProps {
  /** 접수 목록과 같은 기간의 견적 행 */
  rows: readonly QuoteRawRow[];
  /** 카드 부제의 기간 (예: "2026년 12월") */
  periodLabel: string;
  /** 그래프면 칸을 색 단계로, 표면 칸에 건수를 쓴다 */
  mode: ChartTableMode;
}

/**
 * 견적 접수 시간대 — 요일 × 시(0~23) 건수. 그래프 보기는 한 가지 색의 진하기(많을수록 진함)로, 칸에 마우스를 올리면 건수.
 * 접수 시각이 실제로 있는 건만 센다 — 시각이 없는 건은 채우지 않고 몇 건 빠졌는지 적는다.
 */
export const QuoteHourCard: React.FC<QuoteHourCardProps> = ({ rows, periodLabel, mode }) => {
  const g = React.useMemo(() => quoteHourGrid(rows), [rows]);
  const chart = mode === 'chart';
  return (
    <Card name="quotes-hour" id="quotes-hour" title="접수 시간대" subtitle={`(${periodLabel} · ${fmt(g.total)}건)`} tableWrap={!!g.total}>
      {!g.total ? (
        <EmptyState message="접수 시각이 있는 견적이 없습니다." description="견적 시트의 접수 시각은 수집기 반영 후 다음 동기화부터 보입니다." />
      ) : (
        <>
          <table className={`qh-table${chart ? ' qh-chart' : ''}`} id="tbQuoteHour">
            <thead>
              <tr>
                <Th>요일</Th>
                {QUOTE_HOURS.map((h) => (
                  <Th key={h} className="its-center qh-hour" tip="">{h}</Th>
                ))}
                <Th className="its-num">합계</Th>
              </tr>
            </thead>
            <tbody>
              {QUOTE_WEEKDAYS.map((day, d) => (
                <tr key={day} className={d >= 5 ? 'qh-weekend' : undefined}>
                  <th scope="row">{day}</th>
                  {g.cells[d].map((count, h) =>
                    chart ? (
                      <td
                        key={h}
                        className={`qh-cell${count ? '' : ' qh-zero'}`}
                        style={count ? ({ '--qh': (count / g.max).toFixed(3) } as React.CSSProperties) : undefined}
                        data-tip={`${day}요일 ${h}시|${fmt(count)}건`}
                        aria-label={`${day}요일 ${h}시 ${fmt(count)}건`}
                      />
                    ) : (
                      <NumTd key={h} className="qh-num" value={count || null} />
                    )
                  )}
                  <NumTd value={g.byDay[d]} />
                </tr>
              ))}
              <TotalRow label="합계">
                {g.byHour.map((count, h) => (
                  <NumTd key={h} className="qh-num" value={count || null} />
                ))}
                <NumTd value={g.total} bold />
              </TotalRow>
            </tbody>
          </table>
          {chart && (
            <div className="qh-scale" aria-hidden="true">
              <span>적음</span>
              <i />
              <span>많음 ({fmt(g.max)}건)</span>
            </div>
          )}
          <ViewNote>
            {g.peak && `※ 가장 많은 때 ${QUOTE_WEEKDAYS[g.peak.day]}요일 ${g.peak.hour}시 (${fmt(g.peak.count)}건) · `}
            평일 9~18시 접수 {pctLabel(Math.round((g.workHours / g.total) * 1000) / 10)}
            {g.missing > 0 && ` · 접수 시각이 없는 ${fmt(g.missing)}건 제외`}
            {' · 한국 시각 기준'}
          </ViewNote>
        </>
      )}
    </Card>
  );
};
