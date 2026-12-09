import React from 'react';
import type { QuoteRawRow } from '../../types/dashboard';
import type { ChartTableMode } from '../common/SegmentedControl';
import { fmt, pctLabel } from '../../utils/format';
import { QUOTE_HOURS, QUOTE_WEEKDAYS, quoteHourGrid, quoteWeekdayCounts, type QuoteHourGrid, type QuoteWeekdayCounts } from '../../utils/quoteHours';
import { WEEKDAY_LABELS } from '../../utils/dayRange';
import { BarSeriesChart } from '../charts/BarSeriesChart';
import { SegmentedControl } from '../common/SegmentedControl';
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
  /** 날짜별 막대로 볼 날짜('yyyy-MM-dd', 오늘까지) — 한 달·일·기간 보기만. 없으면(연도·전체 기간) 날짜 보기를 숨긴다 */
  days?: string[];
  /** 오늘('yyyy-MM-dd') — 날짜별 막대에서 집계 중인 오늘을 빗금으로 */
  today?: string;
}

/** 요일별 카드에서 고르는 막대 묶는 방식 */
type DayUnit = 'weekday' | 'date';

/** 주말(토·일) 줄 번호 — 요일 순서는 월요일부터 */
const WEEKEND_ROWS = [5, 6];

/** 비중 % (소수 한 자리) */
const shareOf = (part: number, total: number) => pctLabel(Math.round((part / total) * 1000) / 10);

/**
 * 견적 현황 '접수 시간대' 탭 본문 — 시간대별·요일별 막대(가장 많은 막대 강조)로 먼저 한눈에 보고, 아래 요일 × 시 칸으로 겹쳐 본다.
 * 시(時)가 필요한 시간대별·요일 × 시는 접수 시각이 실제로 있는 건만 센다 — 시각이 없는 건은 채우지 않고 몇 건 빠졌는지 적는다.
 * 요일별·날짜별은 날짜만 있으면 되므로 모든 건을 센다 (2026-12-09, 시각 없는 사이트 견적이 요일별에서 빠지던 문제).
 */
export const QuoteHourPanel: React.FC<QuoteHourPanelProps> = ({ rows, periodLabel, mode, days, today }) => {
  const g = React.useMemo(() => quoteHourGrid(rows), [rows]);
  const wk = React.useMemo(() => quoteWeekdayCounts(rows), [rows]);
  const [dayUnit, setDayUnit] = React.useState<DayUnit>('weekday');
  const subtitle = `(${periodLabel} · ${fmt(g.total)}건)`;
  if (!wk.total) {
    return (
      <Card name="quotes-hour" id="quotes-hour" title="요일 × 시간대" subtitle={subtitle}>
        <EmptyState message="선택한 기간의 접수 내역이 없습니다." />
      </Card>
    );
  }
  const chart = mode === 'chart';
  const weekend = WEEKEND_ROWS.reduce((a, d) => a + wk.counts[d], 0);
  return (
    <>
      <ViewNote className="quotes-hour-note">
        {g.peak && `※ 가장 많은 때 ${QUOTE_WEEKDAYS[g.peak.day]}요일 ${g.peak.hour}시 (${fmt(g.peak.count)}건) · 평일 9~18시 ${shareOf(g.workHours, g.total)} · `}
        {g.peak ? '주말' : '※ 주말'} {shareOf(weekend, wk.total)}
        {g.missing > 0 && ` · 시간대는 접수 시각이 있는 ${fmt(g.total)}건 기준 (시각 없는 ${fmt(g.missing)}건 제외, 요일·날짜는 모두 셈)`}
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
              emptyMessage="접수 시각이 있는 견적이 없습니다. 견적 시트의 접수 시각은 수집기 반영 후 다음 동기화부터 보입니다."
              aria-label="시간대별 견적 접수"
            />
          </Card>
          <DayBarsCard wk={wk} rows={rows} periodLabel={periodLabel} days={days} today={today} unit={days?.length ? dayUnit : 'weekday'} onUnit={setDayUnit} />
        </div>
      )}
      <HourHeatmapCard g={g} subtitle={subtitle} chart={chart} />
    </>
  );
};

/** 'yyyy-MM-dd' → 요일 글자 (일~토) */
const weekdayOfDay = (day: string) => WEEKDAY_LABELS[new Date(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)).getDay()];

/**
 * 요일별 · 날짜별 막대 카드 — 제목 줄의 구간 선택으로 바꾼다 (같은 견적을 묶는 방식만 다름).
 * 날짜별은 접수 시각이 없어도 날짜만 있으면 센다 (시각이 필요 없는 집계라 빠지는 건이 없다).
 */
const DayBarsCard: React.FC<{
  wk: QuoteWeekdayCounts;
  rows: readonly QuoteRawRow[];
  periodLabel: string;
  days?: string[];
  today?: string;
  unit: DayUnit;
  onUnit: (unit: DayUnit) => void;
}> = ({ wk, rows, periodLabel, days, today, unit, onUnit }) => {
  const byDate = React.useMemo(() => {
    const m = new Map<string, number>();
    rows.forEach((r) => { const k = r.date.slice(0, 10); m.set(k, (m.get(k) ?? 0) + 1); });
    return m;
  }, [rows]);
  const tools = days?.length ? (
    <SegmentedControl<DayUnit>
      size="sm"
      aria-label="막대 묶는 방식"
      options={[
        { value: 'weekday', label: '요일' },
        { value: 'date', label: '날짜' },
      ]}
      value={unit}
      onChange={onUnit}
    />
  ) : undefined;
  if (unit === 'date' && days?.length) {
    const values = days.map((d) => byDate.get(d) ?? 0);
    const total = values.reduce((a, b) => a + b, 0);
    const wd = days.map(weekdayOfDay);
    const iToday = today ? days.indexOf(today) : -1;
    return (
      <Card name="quotes-hour-by-day" id="quotes-hour-by-day" title="날짜별 접수" subtitle={`(${periodLabel} · ${fmt(total)}건)`} tools={tools}>
        <BarSeriesChart
          labels={days.map((d) => String(+d.slice(8, 10)))}
          subLabels={wd}
          titles={days.map((d, i) => `${+d.slice(5, 7)}월 ${+d.slice(8, 10)}일 (${wd[i]})`)}
          values={values}
          unit="건"
          averageLabel="일평균"
          weekend={wd.flatMap((w, i) => (w === '토' || w === '일' ? [i] : []))}
          partial={iToday >= 0 ? [iToday] : []}
          stats={['sum', 'avg', 'max']}
          aria-label="날짜별 견적 접수"
        />
      </Card>
    );
  }
  return (
    <Card name="quotes-hour-by-day" id="quotes-hour-by-day" title="요일별 접수" subtitle={`(${periodLabel} · ${fmt(wk.total)}건)`} tools={tools}>
      <BarSeriesChart
        labels={[...QUOTE_WEEKDAYS]}
        titles={QUOTE_WEEKDAYS.map((d) => `${d}요일`)}
        values={wk.counts}
        unit="건"
        average={false}
        weekend={WEEKEND_ROWS}
        stats={['sum', 'max']}
        aria-label="요일별 견적 접수"
      />
    </Card>
  );
};

/** 요일 × 시 칸 — 그래프 보기는 강조색 한 가지의 진하기(많을수록 진함, 마우스를 올리면 건수), 표 보기는 칸마다 건수 */
const HourHeatmapCard: React.FC<{ g: QuoteHourGrid; subtitle: string; chart: boolean }> = ({ g, subtitle, chart }) => (
  <Card name="quotes-hour" id="quotes-hour" title="요일 × 시간대" subtitle={subtitle} tableWrap={!!g.total}>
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
      </>
    )}
  </Card>
);
