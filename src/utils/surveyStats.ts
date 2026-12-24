import type { QuoteSurveyPersonRow, QuoteSurveyRow } from '../types/dashboard';
import { dayPeriodOf, inDayRange, lastYearDay, sameRangeLastMonth, type DayRange } from './dayRange';
import { fmt, prevM } from './format';

/** 날짜(YYYY-MM-DD)가 기간에 드는지 — 비교할 기간이 없으면(전체 기간) null */
type DayTest = ((day: string) => boolean) | null;

/**
 * 설문을 날짜로 고르는 지금 기간과 비교 기간 (고객 설문 화면·종합 요약 KPI 공용) — 일·기간은 전월 같은 날짜, 진행 중인 달은 전월 1일~같은 날짜,
 * 마감된 달은 전월 전체, 연도 합계는 작년 같은 달들(진행 중인 달이 들어 있으면 작년 같은 날짜까지), 전체 기간은 비교하지 않는다
 * @param lastDay 보여 줄 수 있는 마지막 날 (뷰어는 어제)
 */
export function surveyWindowsOf({ selectedMonth: curM, allPeriod, yearTotal, range, lastDay }: {
  selectedMonth: string;
  allPeriod?: boolean;
  yearTotal?: boolean;
  range?: DayRange | null;
  lastDay: string;
}): { inCur: (day: string) => boolean; inPrev: DayTest; cmpLabel?: string } {
  const yr = curM.slice(0, 4);
  const thisMonth = lastDay.slice(0, 7);
  const period = range ? dayPeriodOf(range) : null;
  const inCur: (day: string) => boolean = period
    ? (d) => inDayRange(d, period.range)
    : allPeriod
      ? () => true
      : yearTotal
        ? (d) => d.startsWith(yr) && d.slice(0, 7) <= curM
        : (d) => d.startsWith(curM);
  const inPrev: DayTest = period
    ? (d) => inDayRange(d, period.prevRange)
    : allPeriod
      ? null
      : yearTotal
        ? (() => {
            const py = String(+yr - 1);
            const until = curM === thisMonth ? lastYearDay(lastDay) : `${py}-${curM.slice(5, 7)}-31`;
            return (d: string) => d.startsWith(py) && d <= until;
          })()
        : curM === thisMonth
          ? (() => {
              const r = sameRangeLastMonth({ from: `${curM}-01`, to: lastDay });
              return (d: string) => inDayRange(d, r);
            })()
          : (d) => d.startsWith(prevM(curM));
  const cmpLabel = allPeriod ? undefined : period ? period.cmpLabel : yearTotal ? '전년 동기' : curM === thisMonth ? '전월 동기간' : '전월';
  return { inCur, inPrev, cmpLabel };
}

/** 설문 문항 — 시트 열 이름(편의성·견적만족도·재이용의향)이 아니라 실제 설문 창의 문항으로 부른다 */
export const SURVEY_QUESTIONS = [
  { k: 'site', label: '홈페이지 이용 환경', short: '홈페이지' },
  { k: 'ease', label: '견적 문의 편리함', short: '견적 문의' },
  { k: 'revisit', label: '재이용·추천 의향', short: '재이용·추천' },
] as const;
export type SurveyQuestionKey = (typeof SURVEY_QUESTIONS)[number]['k'];

/** 별점 높은 순 */
export const SURVEY_SCORES = [5, 4, 3, 2, 1] as const;

/** 낮은 점수로 보는 기준 — 이 점수 이하 */
export const SURVEY_LOW_SCORE = 3;

type ScoreRow = Pick<QuoteSurveyRow, SurveyQuestionKey>;

/** 답한 점수만 평균 — 답이 없으면 null */
export const surveyAvg = (vals: (number | null)[]): number | null => {
  const xs = vals.filter((v): v is number => v != null);
  return xs.length ? xs.reduce((s, v) => s + v, 0) / xs.length : null;
};

/** 문항 하나의 평균 */
export const questionAvg = (rows: ScoreRow[], k: SurveyQuestionKey): number | null => surveyAvg(rows.map((r) => r[k]));

/** 세 문항 점수를 모두 모은 평균 (종합 만족도) */
export const overallAvg = (rows: ScoreRow[]): number | null =>
  surveyAvg(rows.flatMap((r) => SURVEY_QUESTIONS.map((q) => r[q.k])));

/** 문항 하나에서 점수 조건에 맞는 답의 비중(%) — 답이 없으면 null */
export const scoreShare = (rows: ScoreRow[], k: SurveyQuestionKey, match: (score: number) => boolean): number | null => {
  const xs = rows.map((r) => r[k]).filter((v): v is number => v != null);
  return xs.length ? Math.round((xs.filter(match).length / xs.length) * 1000) / 10 : null;
};

/** 세 문항 가운데 하나라도 낮은 점수(3점 이하)를 준 응답 */
export const isLowResponse = (r: ScoreRow): boolean => SURVEY_QUESTIONS.some((q) => r[q.k] != null && (r[q.k] as number) <= SURVEY_LOW_SCORE);

/** 점수 글자 — '4.62점', 없으면 '–' */
export const scoreText = (v: number | null, unit = '점'): string => (v == null ? '–' : `${v.toFixed(2)}${unit}`);

/** 마케팅 수신 동의 — '동의'로 시작하는 값만 ('미동의'·'미동의(추첨)' 은 아님) */
export const marketingAgreed = (r: Pick<QuoteSurveyPersonRow, 'marketing'>): boolean => r.marketing.startsWith('동의');

/** 별점 평균 → 5점 만점 환산 %(소수점 버림) — 주간 보고 문장 전용, 기존 보고 숫자와 같은 방식 */
const reportPct = (v: number | null): string => (v == null ? '–' : `${Math.floor(Math.round(v * 20 * 1e6) / 1e6)}%`);

/** 주간 보고 한 줄의 조각 — 이어 붙이면 '제목 : 기간 (이름 : 값 / …)' */
export interface SurveyReport {
  title: string;
  period: string;
  items: [label: string, value: string][];
}

/**
 * 매주 보고에 붙여 넣는 설문 결과 한 줄 (2026-12-24 사용자 요청) — 넘긴 응답의 첫날부터 마지막 날까지 (화면은 고른 연도의 응답만 넘긴다).
 * 문항 이름은 화면 이름이 아니라 보고에 써 온 시트 열 이름(편의성·견적 만족도·재이용의향)을 그대로 쓴다. 응답이 없으면 null
 */
export function surveyReportOf(siteName: string, rows: QuoteSurveyRow[], people: Pick<QuoteSurveyPersonRow, 'marketing'>[]): SurveyReport | null {
  if (!rows.length) return null;
  const days = rows.map((r) => r.date).sort();
  const dot = (day: string) => day.slice(2).replace(/-/g, '.');
  return {
    title: `${siteName} 고객 설문조사 결과`,
    period: `${dot(days[0])} ~ ${dot(days[days.length - 1])}`,
    items: [
      ['참여 인원', `${fmt(rows.length)}명`],
      ['편의성', reportPct(questionAvg(rows, 'site'))],
      ['견적 만족도', reportPct(questionAvg(rows, 'ease'))],
      ['재이용의향', reportPct(questionAvg(rows, 'revisit'))],
      ['마케팅 동의', `${fmt(people.filter(marketingAgreed).length)}명`],
    ],
  };
}

/** 응답률(%) — 분모가 없으면 null */
export const responseRate = (responses: number, quotes: number): number | null =>
  quotes > 0 ? Math.round((responses / quotes) * 1000) / 10 : null;
