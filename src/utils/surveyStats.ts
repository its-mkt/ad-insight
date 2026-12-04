import type { QuoteSurveyRow } from '../types/dashboard';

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

/** 응답률(%) — 분모가 없으면 null */
export const responseRate = (responses: number, quotes: number): number | null =>
  quotes > 0 ? Math.round((responses / quotes) * 1000) / 10 : null;
