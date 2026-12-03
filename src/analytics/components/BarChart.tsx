import { BarSeriesChart } from '@its-mkt/its-ui';
import { EmptyState } from './EmptyState';

// 화면별 통계 일별·월별 추이 — its-ui BarSeriesChart (2026-12-03 its-ui 1.3 으로 옮김: 평균 점선·통계 줄·주말·진행 중 빗금·최고 강조·툴팁)
const WD = ['일', '월', '화', '수', '목', '금', '토'];
const dow = (d: string) => new Date(`${d}T00:00:00`).getDay();

interface DailyChartProps {
  vals: number[];
  dates: string[];
  unit: string;
}

/** 일별 추이 — 오늘(KST)은 집계 중이라 빗금으로 그리고 평균·최고·최저에서 뺀다 (합계에는 넣는다) */
export function DailyChart({ vals, dates, unit }: DailyChartProps) {
  if (!vals.length) return <EmptyState />;
  const todayKST = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
  const iToday = dates.indexOf(todayKST);
  const weekend = dates.flatMap((d, i) => (dow(d) === 0 || dow(d) === 6 ? [i] : []));
  return (
    <BarSeriesChart
      labels={dates.map((d) => String(+d.slice(8)))}
      subLabels={dates.map((d) => WD[dow(d)])}
      titles={dates.map((d) => `${+d.slice(5, 7)}월 ${+d.slice(8)}일 (${WD[dow(d)]})`)}
      values={vals}
      unit={unit}
      averageLabel="일평균"
      partial={iToday >= 0 ? [iToday] : []}
      weekend={weekend}
      stats
      seriesName="평일"
      emptyMessage="이 기간에 기록된 값이 없습니다 (모든 날짜 0)"
      aria-label="일별 추이"
    />
  );
}

interface MonthlyChartProps {
  vals: number[];
  have: boolean[];
  partial: boolean[];
  unit: string;
  sumOk: boolean;
  onSelectMonthIndex: (index: number) => void;
}

/** 월별 추이 — 값이 없는 달은 막대 없이, 진행 중인 달은 빗금. 막대를 누르면 그 달로 이동 */
export function MonthlyChart({ vals, have, partial, unit, sumOk, onSelectMonthIndex }: MonthlyChartProps) {
  return (
    <BarSeriesChart
      labels={vals.map((_, i) => `${i + 1}월`)}
      values={vals.map((v, i) => (have[i] ? v : null))}
      unit={unit}
      averageLabel="월평균"
      partial={partial.flatMap((p, i) => (p ? [i] : []))}
      stats={sumOk ? true : ['avg', 'max', 'min']}
      sumLabel="누계"
      seriesName="월 합계"
      onSelect={onSelectMonthIndex}
      emptyMessage="이 기간에 기록된 값이 없습니다"
      aria-label="월별 추이"
    />
  );
}
