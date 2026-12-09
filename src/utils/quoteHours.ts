import type { QuoteRawRow } from '../types/dashboard';

/** 접수 요일 순서 (월요일부터) */
export const QUOTE_WEEKDAYS = ['월', '화', '수', '목', '금', '토', '일'] as const;
/** 0~23시 */
export const QUOTE_HOURS = Array.from({ length: 24 }, (_, h) => h);

/** 'yyyy-MM-dd…' → 요일 (월=0 … 일=6). 날짜를 못 읽으면 -1 */
const weekdayOf = (date: string): number => {
  const m = date.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return -1;
  const d = new Date(+m[1], +m[2] - 1, +m[3]).getDay();
  return (d + 6) % 7;
};

export interface QuoteHourCounts {
  /** 시(0~23)별 건수 */
  byHour: number[];
  /** 접수 시각이 있는 건수 */
  total: number;
  /** 접수 시각이 없어 빠진 건수 */
  missing: number;
  /** 평일 9~18시(업무 시간) 접수 건수 */
  workHours: number;
}

/** 견적 행 → 시별 건수. 실제 접수 시각이 있는 행만 세고, 없는 행은 missing 으로 따로 센다 (추정해 채우지 않는다) */
export function quoteHourCounts(rows: readonly QuoteRawRow[]): QuoteHourCounts {
  const byHour = QUOTE_HOURS.map(() => 0);
  let missing = 0, workHours = 0;
  rows.forEach((r) => {
    if (r.hour == null) { missing++; return; }
    byHour[r.hour]++;
    const day = weekdayOf(r.date);
    if (day >= 0 && day < 5 && r.hour >= 9 && r.hour < 18) workHours++;
  });
  return { byHour, total: byHour.reduce((a, b) => a + b, 0), missing, workHours };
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

/** 견적 행 → 날짜('yyyy-MM-dd')별 건수. 날짜만 있으면 세므로 접수 시각이 없는 건도 센다 */
export function quoteDayCounts(rows: readonly QuoteRawRow[]): Map<string, number> {
  const m = new Map<string, number>();
  rows.forEach((r) => { const k = r.date.slice(0, 10); m.set(k, (m.get(k) ?? 0) + 1); });
  return m;
}
