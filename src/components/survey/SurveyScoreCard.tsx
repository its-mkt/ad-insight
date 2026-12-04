import React from 'react';
import type { QuoteSurveyRow } from '../../types/dashboard';
import type { ChartTableMode } from '../common/SegmentedControl';
import { fmt } from '../../utils/format';
import { questionAvg, scoreText, SURVEY_QUESTIONS, SURVEY_SCORES } from '../../utils/surveyStats';
import { Card } from '../common/Card';
import { EmptyState } from '../common/EmptyState';
import { ViewNote } from '../common/Note';
import { NumTd } from '../common/TableRows';
import { Th } from '../common/Th';
import { RowBarsChart, type RowBarsRow, type RowBarsSeries } from '../charts/RowBarsChart';

// 높은 점수는 파랑·청록, 보통은 회색, 낮은 점수는 주황·빨강
const SCORE_SERIES: RowBarsSeries[] = [
  { key: '5', label: '5점', color: '--acc' },
  { key: '4', label: '4점', color: '--c-g' },
  { key: '3', label: '3점', color: '--c-rest' },
  { key: '2', label: '2점', color: '--c-ka' },
  { key: '1', label: '1점', color: '--c-it' },
];

interface SurveyScoreCardProps {
  /** 선택한 기간의 설문 응답 */
  rows: QuoteSurveyRow[];
  /** 카드 부제의 기간 글자 */
  periodLabel: string;
  /** 그래프/표 보기 */
  viewMode: ChartTableMode;
}

/** 문항별 별점 분포 — 그래프는 5점~1점 비중, 표는 점수별 건수와 평균 */
export const SurveyScoreCard: React.FC<SurveyScoreCardProps> = ({ rows, periodLabel, viewMode }) => {
  const stats = SURVEY_QUESTIONS.map((q) => {
    const vals = rows.map((r) => r[q.k]);
    const counts = Object.fromEntries(SURVEY_SCORES.map((s) => [String(s), vals.filter((v) => v === s).length]));
    return { ...q, avg: questionAvg(rows, q.k), counts };
  });
  const chartRows: RowBarsRow[] = stats.map((s) => ({
    key: s.k,
    label: s.label,
    sub: `평균 ${scoreText(s.avg)}`,
    values: s.counts,
    format: (v) => `${fmt(v)}건`,
  }));

  return (
    <Card name="survey-scores" id="survey-scores" title="문항별 별점 분포" subtitle={`(${periodLabel} · ${fmt(rows.length)}건)`}>
      {!rows.length ? (
        <EmptyState message="선택한 기간의 설문 응답이 없습니다." />
      ) : viewMode === 'chart' ? (
        <RowBarsChart id="chSurveyScores" mode="share" series={SCORE_SERIES} rows={chartRows} unit="%" />
      ) : (
        <table className="its-table-hover" id="tbSurveyScores">
          <thead>
            <tr>
              <Th>문항</Th>
              <Th className="its-num">평균</Th>
              {SURVEY_SCORES.map((s) => <Th key={s} className="its-num">{s}점</Th>)}
            </tr>
          </thead>
          <tbody>
            {stats.map((s) => (
              <tr key={s.k}>
                <td>{s.label}</td>
                <NumTd bold>{scoreText(s.avg)}</NumTd>
                {SURVEY_SCORES.map((sc) => <NumTd key={sc} value={s.counts[String(sc)]} unit="건" />)}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <ViewNote>※ 5점 만점 · 문항마다 답한 응답만 평균</ViewNote>
    </Card>
  );
};
