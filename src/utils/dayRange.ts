import { ym, addDays, rangeDays, rangeLabel, type DayRange } from '@its-mkt/its-ui';

// 날짜 키 변환·이동·표시 글자·일수는 its-ui 것을 그대로 쓴다.
// 이 파일에는 its-ui 가 내보내지 않는 것(달 마지막 날·날짜 목록 등)과 비교 기간 계산(서비스 규칙)만 둔다
export { toDayKey, fromDayKey, addDays, dayLabel, rangeLabel, rangeDays, type DayRange } from '@its-mkt/its-ui';

/**
 * 전월 같은 날짜와 비교하는 가장 긴 일수. 기간 길이는 제한하지 않는다 (2026-12-10 사용자 지시 — 12-04 의 31일 제한을 뒤집음).
 * 이보다 길면 '전월 같은 날짜' 구간이 고른 기간과 겹치므로 바로 앞 같은 일수(직전 기간)와 비교한다
 */
export const SAME_DATE_COMPARE_MAX_DAYS = 31;

const pad = (n: number) => String(n).padStart(2, '0');

/** 그 달의 날짜 수 ('2026-11' → 30) */
export const daysOfMonth = (month: string): number => new Date(+month.slice(0, 4), +month.slice(5, 7), 0).getDate();

/** 그 달의 마지막 날 ('2026-11' → '2026-11-30') */
export const lastDayOf = (month: string): string => `${month}-${pad(daysOfMonth(month))}`;

/** 'YYYY-MM-DD' → 'YYYY-MM' */
export const monthOfDay = (day: string): string => day.slice(0, 7);

/** from~to 의 날짜 목록 */
export const daysBetween = (from: string, to: string): string[] => {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
};

/** 1년 전 같은 날 (2월 29일은 28일) */
export const lastYearDay = (key: string): string => {
  const md = key.slice(5) === '02-29' ? '02-28' : key.slice(5);
  return `${+key.slice(0, 4) - 1}-${md}`;
};

/** 작년 같은 날짜 범위 — 월별 집행 상세의 전년 동기간 비교 */
export const lastYearRange = (r: DayRange): DayRange => ({ from: lastYearDay(r.from), to: lastYearDay(r.to) });

/** 범위가 걸친 달 목록 (오름차순) — 월 단위로만 모은 광고 데이터를 고를 때 쓴다 */
export const monthsOfRange = (r: DayRange): string[] => {
  const out: string[] = [];
  let y = +r.from.slice(0, 4);
  let m = +r.from.slice(5, 7);
  const end = monthOfDay(r.to);
  while (ym(y, m) <= end) {
    out.push(ym(y, m));
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
};

/** 날짜가 범위 안인지 (양 끝 포함, 시각이 붙어 있어도 날짜만 본다) */
export const inDayRange = (day: string, r: DayRange): boolean => {
  const d = (day || '').slice(0, 10);
  return !!d && d >= r.from && d <= r.to;
};

/** 요일 이름 (일~토) — its-ui 는 내보내지 않아 여기 둔다 */
export const WEEKDAY_LABELS = ['일', '월', '화', '수', '목', '금', '토'];

/**
 * 전월 같은 날짜 구간 — 11.10~11.16 을 고르면 10.10~10.16 (일·기간 보기의 비교 기준, 2026-11-16 사용자 요청).
 * 전월에 없는 날짜(29~31일)는 전월 말일로 맞춘다 — 3.29~3.31 → 2.28~2.28
 */
export const sameRangeLastMonth = (r: DayRange): DayRange => {
  const shift = (day: string): string => {
    let y = +day.slice(0, 4);
    let m = +day.slice(5, 7) - 1;
    if (m < 1) {
      m = 12;
      y -= 1;
    }
    const month = ym(y, m);
    return `${month}-${pad(Math.min(+day.slice(8, 10), daysOfMonth(month)))}`;
  };
  return { from: shift(r.from), to: shift(r.to) };
};

/** 긴 기간(SAME_DATE_COMPARE_MAX_DAYS 초과)인지 — 비교는 직전 기간, 날짜를 하루씩 늘어놓는 표시(날짜별 막대)는 숨긴다 */
export const isLongRange = (r: DayRange): boolean => rangeDays(r) > SAME_DATE_COMPARE_MAX_DAYS;

/**
 * 일·기간의 비교 구간 — 31일까지는 전월 같은 날짜(sameRangeLastMonth), 더 길면 바로 앞 같은 일수.
 * 09.01~12.10(101일) → 05.23~08.31
 */
export const compareRangeOf = (r: DayRange): DayRange => {
  if (!isLongRange(r)) return sameRangeLastMonth(r);
  const days = rangeDays(r);
  return { from: addDays(r.from, -days), to: addDays(r.from, -1) };
};

/** 일·기간의 비교 이름 — '전월 동기간', 31일 넘는 기간은 '직전 기간' */
export const compareLabelOf = (r: DayRange): string => (isLongRange(r) ? '직전 기간' : '전월 동기간');

/** 일·기간 보기에서 화면 문구와 계산에 쓰는 값 */
/**
 * 월별 표에서 강조할 달 — 기간 바로 고른 한 달(일·기간 선택이면 그 범위가 걸친 달). 연도 합계·전체 기간은 모든 열이 기간이라 강조하지 않는다
 * (MonthHeadCells·MonthRow 의 ActiveMonthsContext 에 넘긴다)
 */
export const activeMonthsOf = ({ allPeriod, yearTotal, period, curM }: { allPeriod?: boolean; yearTotal?: boolean; period?: { range: DayRange } | null; curM: string }): string[] =>
  allPeriod || yearTotal ? [] : period ? monthsOfRange(period.range) : [curM];

export interface DayPeriod {
  /** 카드 제목에 붙는 기간 — '11.01~11.08', 하루면 '11.03' */
  label: string;
  /** 선택한 일수 */
  days: number;
  /** 비교 문구 — '전월 동기간' (31일 넘는 기간은 '직전 기간') */
  cmpLabel: string;
  /** 선택한 날짜 범위 */
  range: DayRange;
  /** 비교 범위 — 전월 같은 날짜 (말일은 전월 말일로 맞춤), 31일 넘는 기간은 바로 앞 같은 일수 */
  prevRange: DayRange;
  /** 비교 범위 일수 — 말일을 맞추면 선택한 일수보다 적을 수 있다 */
  prevDays: number;
}

export const dayPeriodOf = (r: DayRange): DayPeriod => {
  const short = (day: string) => day.slice(5).replace('-', '.');
  const days = rangeDays(r);
  const label = r.from === r.to ? short(r.to) : r.from.slice(0, 4) === r.to.slice(0, 4) ? `${short(r.from)}~${short(r.to)}` : rangeLabel(r);
  const prevRange = compareRangeOf(r);
  return { label, days, cmpLabel: compareLabelOf(r), range: r, prevRange, prevDays: rangeDays(prevRange) };
};

/** 증감 비교 문구 — 일·기간 선택이면 그 기준, 진행 중인 달이면 전월 동기간, 아니면 '전월' */
export const cmpCaptionOf = (period?: { cmpLabel: string } | null, compare?: { cmpLabel: string } | null): string =>
  period ? period.cmpLabel : compare ? compare.cmpLabel : '전월';

/** 진행 중인 달 보기의 비교 기준 — 전월 1일~같은 날짜 (2026-11-19 사용자 요청: 전월 전체와 비교하면 증감이 늘 하락으로 보인다) */
export interface MonthToDateCompare {
  /** 비교 문구 — '전월 동기간' */
  cmpLabel: string;
  /** 비교 범위 — 전월 1일~같은 날짜 (말일은 전월 말일로 맞춤) */
  prevRange: DayRange;
  /** 비교 범위 일수 */
  prevDays: number;
}

/** 당월 1일~to 를 전월 같은 날짜와 비교하는 기준을 만든다 */
export const monthToDateCompareOf = (to: string): MonthToDateCompare => {
  const prevRange = sameRangeLastMonth({ from: `${to.slice(0, 7)}-01`, to });
  return { cmpLabel: '전월 동기간', prevRange, prevDays: rangeDays(prevRange) };
};

/**
 * 자료가 있는 마지막 날 — 일별 광고비·견적 원본 중 늦은 날 (진행 중인 달 전월 동기간 비교의 기준일, App·화면별 통계 공용).
 * month 를 주면 그 달 안의 날짜만 본다. 없으면 빈 문자열
 */
export const lastDataDay = (spendDaily: { date?: string }[], quotesRaw: { date?: string }[], month = ''): string => {
  let to = '';
  const take = (d?: string) => {
    const day = (d || '').slice(0, 10);
    if (day.startsWith(month) && day > to) to = day;
  };
  spendDaily.forEach((r) => take(r.date));
  quotesRaw.forEach((r) => take(r.date));
  return to;
};
