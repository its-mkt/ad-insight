import type { QuoteRawRow } from '../types/dashboard';

/** 접수 시간대 표의 요일 순서 (월요일부터) */
export const QUOTE_WEEKDAYS = ['월', '화', '수', '목', '금', '토', '일'] as const;
/** 0~23시 */
export const QUOTE_HOURS = Array.from({ length: 24 }, (_, h) => h);

export interface QuoteHourGrid {
  /** [요일(월=0)][시] 건수 */
  cells: number[][];
  /** 요일별 합계 */
  byDay: number[];
  /** 시별 합계 */
  byHour: number[];
  /** 접수 시각이 있는 건수 */
  total: number;
  /** 접수 시각이 없어 빠진 건수 */
  missing: number;
  /** 가장 많은 칸의 건수 (색 단계 기준) */
  max: number;
  /** 가장 많은 칸 — 같으면 앞선 요일·이른 시 */
  peak?: { day: number; hour: number; count: number };
  /** 평일 9~18시(업무 시간) 접수 건수 */
  workHours: number;
}

/** 'yyyy-MM-dd…' → 요일 (월=0 … 일=6). 날짜를 못 읽으면 -1 */
const weekdayOf = (date: string): number => {
  const m = date.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return -1;
  const d = new Date(+m[1], +m[2] - 1, +m[3]).getDay();
  return (d + 6) % 7;
};

/** 견적 행 → 요일 × 시 건수. 실제 접수 시각이 있는 행만 세고, 없는 행은 missing 으로 따로 센다 (추정해 채우지 않는다) */
export function quoteHourGrid(rows: readonly QuoteRawRow[]): QuoteHourGrid {
  const cells = QUOTE_WEEKDAYS.map(() => QUOTE_HOURS.map(() => 0));
  let missing = 0;
  rows.forEach((r) => {
    const day = weekdayOf(r.date);
    if (r.hour == null || day < 0) { missing++; return; }
    cells[day][r.hour]++;
  });
  const byDay = cells.map((row) => row.reduce((a, b) => a + b, 0));
  const byHour = QUOTE_HOURS.map((h) => cells.reduce((a, row) => a + row[h], 0));
  const total = byDay.reduce((a, b) => a + b, 0);
  let peak: QuoteHourGrid['peak'];
  cells.forEach((row, day) => row.forEach((count, hour) => {
    if (count > (peak?.count ?? 0)) peak = { day, hour, count };
  }));
  const workHours = cells.slice(0, 5).reduce((a, row) => a + row.slice(9, 18).reduce((x, y) => x + y, 0), 0);
  return { cells, byDay, byHour, total, missing, max: peak?.count ?? 0, peak, workHours };
}

export interface QuoteWeekdayCounts {
  /** 요일(월=0)별 건수 */
  counts: number[];
  /** 날짜를 읽은 건수 */
  total: number;
}

/** 견적 행 → 요일별 건수. 요일은 날짜만 있으면 알 수 있어 접수 시각이 없는 건도 센다 */
export function quoteWeekdayCounts(rows: readonly QuoteRawRow[]): QuoteWeekdayCounts {
  const counts = QUOTE_WEEKDAYS.map(() => 0);
  rows.forEach((r) => {
    const day = weekdayOf(r.date);
    if (day >= 0) counts[day]++;
  });
  return { counts, total: counts.reduce((a, b) => a + b, 0) };
}
