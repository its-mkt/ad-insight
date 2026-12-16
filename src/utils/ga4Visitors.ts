import type { MonthData } from '../analytics/types/analytics';
import { lastCollectedDay, okCmp } from '../analytics/utils/metrics';
import { inDayRange, type DayRange } from './dayRange';

/** 기간의 사이트 방문자와 비교 값 */
export interface VisitorsInPeriod {
  /** 일별 방문자 합 — 그 기간에 GA4 값이 없으면 null */
  cur: number | null;
  /** 값이 있는 일수 (일평균·수집 일수 표시용, 없으면 0) */
  days: number;
  /** 비교 기간의 합 — 비교 기간에 수집이 빠진 달이 있으면 null (비교하지 않는다) */
  prev: number | null;
}

/**
 * 종합 요약의 사이트 방문자 — 유입 · 전환 화면의 방문자 KPI 와 같은 방식(일별 방문자의 합, analytics/utils/metrics 의 metricOf).
 * 진행 중인 달이 들어 있으면 비교 달도 같은 날짜까지만 센다. 비교할 수 있는 달인지는 그 화면과 같은 기준(okCmp)을 쓴다
 */
export function visitorsIn(
  ga4: Record<string, MonthData>,
  { months, prevMonths, range, prevRange }: {
    /** 지금 기간의 달들 (YYYY-MM, 이른 달부터) */
    months: string[];
    /** 비교할 달들 — months 와 같은 순서. 없으면 비교하지 않는다 */
    prevMonths?: string[];
    /** 일·기간 보기 — 주면 달 대신 이 날짜로 센다 */
    range?: DayRange;
    prevRange?: DayRange;
  }
): VisitorsInPeriod {
  const daysOf = (list: string[], keep: (date: string) => boolean = () => true) =>
    list.flatMap((m) => ga4[m]?.daily ?? []).filter((r) => keep(r.date));
  const sum = (rows: { activeUsers?: number }[]) => rows.reduce((a, r) => a + (r.activeUsers || 0), 0);
  const monthsOf = (r: DayRange) => Object.keys(ga4).filter((m) => m >= r.from.slice(0, 7) && m <= r.to.slice(0, 7));

  const rows = range ? daysOf(monthsOf(range), (d) => inDayRange(d, range)) : daysOf(months);
  if (!rows.length) return { cur: null, days: 0, prev: null };
  const out = { cur: sum(rows), days: rows.length };

  if (range) {
    if (!prevRange) return { ...out, prev: null };
    // 비교 기간은 하루도 빠짐없이 수집된 달이어야 하고, 지금 기간이 아직 다 쌓이지 않았으면 비교하지 않는다
    const prevKeys = [prevRange.from.slice(0, 7), prevRange.to.slice(0, 7)].concat(monthsOf(prevRange));
    const ready = prevKeys.every((m) => okCmp(ga4, m)) && rows.some((r) => r.date === range.to);
    return { ...out, prev: ready ? sum(daysOf(monthsOf(prevRange), (d) => inDayRange(d, prevRange))) : null };
  }
  if (!prevMonths?.length || !months.every((m) => okCmp(ga4, m)) || !prevMonths.every((m) => okCmp(ga4, m))) return { ...out, prev: null };
  const prev = prevMonths.map((m, i) => {
    const now = ga4[months[i]];
    const until = now.partial ? lastCollectedDay(now) : 31;
    return sum(daysOf([m], (d) => +d.slice(8, 10) <= until));
  });
  return { ...out, prev: prev.reduce((a, b) => a + b, 0) };
}
