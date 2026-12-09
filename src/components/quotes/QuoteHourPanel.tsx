import React from 'react';
import type { QuoteRawRow } from '../../types/dashboard';
import type { ChartTableMode } from '../common/SegmentedControl';
import { fmt, pctLabel } from '../../utils/format';
import { QUOTE_HOURS, QUOTE_WEEKDAYS, quoteHourGrid, type QuoteHourGrid } from '../../utils/quoteHours';
import { BarSeriesChart } from '../charts/BarSeriesChart';
import { Card } from '../common/Card';
import { EmptyState } from '../common/EmptyState';
import { ViewNote } from '../common/Note';
import { NumTd, TotalRow } from '../common/TableRows';
import { Th } from '../common/Th';

interface QuoteHourPanelProps {
  /** 접수 목록과 같은 기간의 견적 행 */
  rows: readonly QuoteRawRow[];
  /** 카드 부제의 기간 (예: "2026년 12월") */
  periodLabel: string;
  /** 그래프면 시간대별·요일별 막대 + 색 칸, 표면 칸마다 건수 */
  mode: ChartTableMode;
}

/** 주말(토·일) 줄 번호 — 요일 순서는 월요일부터 */
const WEEKEND_ROWS = [5, 6];

/** 비중 % (소수 한 자리) */
const shareOf = (part: number, total: number) => pctLabel(Math.round((part / total) * 1000) / 10);

/**
 * 견적 현황 '접수 시간대' 탭 본문 — 시간대별·요일별 막대(가장 많은 막대 강조)로 먼저 한눈에 보고, 아래 요일 × 시 칸으로 겹쳐 본다.
 * 접수 시각이 실제로 있는 건만 센다 — 시각이 없는 건은 채우지 않고 몇 건 빠졌는지 적는다.
 */
export const QuoteHourPanel: React.FC<QuoteHourPanelProps> = ({ rows, periodLabel, mode }) => {
  const g = React.useMemo(() => quoteHourGrid(rows), [rows]);
  const subtitle = `(${periodLabel} · ${fmt(g.total)}건)`;
  if (!g.total) {
    return (
      <Card name="quotes-hour" id="quotes-hour" title="요일 × 시간대" subtitle={subtitle}>
        <EmptyState message="접수 시각이 있는 견적이 없습니다." description="견적 시트의 접수 시각은 수집기 반영 후 다음 동기화부터 보입니다." />
      </Card>
    );
  }
  const chart = mode === 'chart';
  const weekend = WEEKEND_ROWS.reduce((a, d) => a + g.byDay[d], 0);
  return (
    <>
      <ViewNote className="quotes-hour-note">
        {g.peak && `※ 가장 많은 때 ${QUOTE_WEEKDAYS[g.peak.day]}요일 ${g.peak.hour}시 (${fmt(g.peak.count)}건) · `}
        평일 9~18시 {shareOf(g.workHours, g.total)} · 주말 {shareOf(weekend, g.total)}
        {g.missing > 0 && ` · 접수 시각이 없는 ${fmt(g.missing)}건 제외`}
        {' · 한국 시각 기준'}
      </ViewNote>
      {chart && (
        <div className="grid quotes-hour-bars">
          <Card name="quotes-hour-by-hour" id="quotes-hour-by-hour" title="시간대별 접수" subtitle={subtitle}>
            <BarSeriesChart
              labels={QUOTE_HOURS.map(String)}
              titles={QUOTE_HOURS.map((h) => `${h}시`)}
              values={g.byHour}
              unit="건"
              average={false}
              stats={['sum', 'max']}
              aria-label="시간대별 견적 접수"
            />
          </Card>
          <Card name="quotes-hour-by-day" id="quotes-hour-by-day" title="요일별 접수" subtitle={subtitle}>
            <BarSeriesChart
              labels={[...QUOTE_WEEKDAYS]}
              titles={QUOTE_WEEKDAYS.map((d) => `${d}요일`)}
              values={g.byDay}
              unit="건"
              average={false}
              weekend={WEEKEND_ROWS}
              stats={['sum', 'max']}
              aria-label="요일별 견적 접수"
            />
          </Card>
        </div>
      )}
      <HourHeatmapCard g={g} subtitle={subtitle} chart={chart} />
    </>
  );
};

/** 요일 × 시 칸 — 그래프 보기는 강조색 한 가지의 진하기(많을수록 진함, 마우스를 올리면 건수), 표 보기는 칸마다 건수 */
const HourHeatmapCard: React.FC<{ g: QuoteHourGrid; subtitle: string; chart: boolean }> = ({ g, subtitle, chart }) => (
  <Card name="quotes-hour" id="quotes-hour" title="요일 × 시간대" subtitle={subtitle} tableWrap>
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
          <tr key={day} className={WEEKEND_ROWS.includes(d) ? 'qh-weekend' : undefined}>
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
  </Card>
);
