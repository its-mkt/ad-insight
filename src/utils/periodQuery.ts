import { clampRange, type DayRange } from './dayRange';

/**
 * 기간 선택을 주소 끝 매개변수로 남긴다 — 새로고침·링크 공유·뒤로 가기에도 같은 기간이 열린다.
 * m=YYYY-MM(기준월, 이번 달이면 생략) · yt=1(연도 합계) · all=1(전체 기간) · from=·to=(일·기간, YYYY-MM-DD)
 */
export interface PeriodQuery {
  /** 기준월 — 없으면 이번 달 */
  month?: string;
  /** 연도 합계 */
  year?: boolean;
  /** 전체 기간 */
  all?: boolean;
  /** 일·기간 */
  range?: DayRange | null;
}

const KEYS = ['m', 'yt', 'all', 'from', 'to'];
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const DAY_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/** 주소의 '?…' → 기간. 형식이 틀린 값은 버리고, 일·기간이 있으면 기준월은 그 종료일의 달 (이번 달보다 뒤인 달 등 실제로 고를 수 없는 값은 App 이 마지막 달로 옮긴다) */
export function readPeriodQuery(search: string): PeriodQuery {
  const p = new URLSearchParams(search.replace(/^\?/, ''));
  const m = p.get('m') || '';
  const from = p.get('from') || '';
  const to = p.get('to') || from;
  // 31일이 넘는 기간은 끝에서 31일로 줄인다 (고를 수 있는 가장 긴 기간 — dayRange MAX_RANGE_DAYS)
  const range = DAY_RE.test(from) && DAY_RE.test(to) ? clampRange(from <= to ? { from, to } : { from: to, to: from }) : null;
  return {
    // 일·기간이 있으면 기준월은 종료일이 속한 달 — 기간을 고를 때(App selectDayRange)와 같다. m 이 빠진 링크도 그 기간을 보여 준다
    month: range ? range.to.slice(0, 7) : MONTH_RE.test(m) ? m : undefined,
    year: p.get('yt') === '1',
    all: p.get('all') === '1',
    range,
  };
}

/** 지금 '?…' 에서 기간 매개변수만 바꾼 '?…' (다른 매개변수 q·tab 등은 그대로, 없으면 빈 문자열) */
export function withPeriodQuery(search: string, period: PeriodQuery): string {
  const p = new URLSearchParams(search.replace(/^\?/, ''));
  KEYS.forEach((k) => p.delete(k));
  // 일·기간의 기준월은 종료일에서 다시 구하므로 같은 달이면 m 을 남기지 않는다
  if (period.month && period.month !== period.range?.to.slice(0, 7)) p.set('m', period.month);
  if (period.year) p.set('yt', '1');
  if (period.all) p.set('all', '1');
  if (period.range) {
    p.set('from', period.range.from);
    if (period.range.to !== period.range.from) p.set('to', period.range.to);
  }
  const s = p.toString();
  return s ? `?${s}` : '';
}
