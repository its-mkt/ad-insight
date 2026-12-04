import React from 'react';
import type { QuoteSurveyRow } from '../../types/dashboard';
import type { ChartTableMode } from '../common/SegmentedControl';
import { pctLabel } from '../../utils/format';
import { isLowResponse, overallAvg, questionAvg, responseRate, scoreText, SURVEY_LOW_SCORE, SURVEY_QUESTIONS } from '../../utils/surveyStats';
import { MultiChart, type ChartSeries } from '../charts/MultiChart';
import { Card } from '../common/Card';
import { EmptyState } from '../common/EmptyState';
import { NumTd, TotalRow } from '../common/TableRows';
import { Th } from '../common/Th';

// 응답 · 낮은 점수 응답 · 개선 의견
const COUNT_SERIES = [
  { k: '응답', c: '--acc', of: (rows: QuoteSurveyRow[]) => rows.length },
  { k: `${SURVEY_LOW_SCORE}점 이하 포함 응답`, c: '--c-it', of: (rows: QuoteSurveyRow[]) => rows.filter(isLowResponse).length },
  { k: '개선 의견', c: '--c-g', of: (rows: QuoteSurveyRow[]) => rows.filter((r) => r.hasOpinion).length },
];

interface SurveyTrendCardProps {
  /** 카드 제목 — '월별 설문 추이' 등 */
  title: string;
  /** 가로축 기간 이름 ('1월'…, 전체 기간이면 '2026년'…) */
  labels: string[];
  /** labels 순서대로의 기간 키 (YYYY-MM 또는 YYYY) */
  keys: string[];
  /** 기간 키 → 그 기간의 응답 */
  rowsAt: (key: string) => QuoteSurveyRow[];
  /** 기간 키 → 그 기간의 아이티켓 견적 건수 (응답률 분모) */
  quotesAt: (key: string) => number;
  /** 마지막 기간이 진행 중이면 true — 평균 점선 계산에서 뺀다 */
  partialLast?: boolean;
  /** 그래프/표 보기 */
  viewMode: ChartTableMode;
}

/** 기간별 설문 추이 — 그래프는 응답·낮은 점수 응답·개선 의견 건수 (평균 점수는 소수라 표 보기에서), 표는 응답 수·응답률·평균·의견 수 */
export const SurveyTrendCard: React.FC<SurveyTrendCardProps> = ({ title, labels, keys, rowsAt, quotesAt, partialLast, viewMode }) => {
  const cols = keys.map((key) => {
    const rows = rowsAt(key);
    return { key, rows, quotes: quotesAt(key) };
  });
  const allRows = cols.flatMap((c) => c.rows);
  const allQuotes = cols.reduce((s, c) => s + c.quotes, 0);

  if (viewMode === 'chart') {
    const series: ChartSeries[] = COUNT_SERIES.map((x) => ({ k: x.k, c: x.c, v: cols.map((c) => x.of(c.rows)) }));
    return (
      <MultiChart
        id="chSurveyTrend"
        title={title}
        labels={labels}
        series={allRows.length ? series : []}
        unit="건"
        partialLast={partialLast}
        emptyMessage="선택한 기간의 설문 응답이 없습니다."
      />
    );
  }

  return (
    <Card name="survey-trend" id="survey-trend" title={title} tableWrap>
      {!allRows.length ? (
        <EmptyState message="선택한 기간의 설문 응답이 없습니다." />
      ) : (
        <table className="its-table-hover" id="tbSurveyTrend">
          <thead>
            <tr>
              <Th>기간</Th>
              <Th className="its-num">응답</Th>
              <Th className="its-num" tip="응답 수 ÷ 아이티켓 견적 신청서 접수 건수">응답률</Th>
              {SURVEY_QUESTIONS.map((q) => <Th key={q.k} className="its-num">{q.short}</Th>)}
              <Th className="its-num">종합</Th>
              <Th className="its-num">개선 의견</Th>
            </tr>
          </thead>
          <tbody>
            {cols.map((c, i) => {
              const rate = responseRate(c.rows.length, c.quotes);
              return (
                <tr key={c.key}>
                  <td>{labels[i]}</td>
                  <NumTd value={c.rows.length} unit="건" />
                  <NumTd>{rate == null ? '–' : pctLabel(rate)}</NumTd>
                  {SURVEY_QUESTIONS.map((q) => <NumTd key={q.k}>{scoreText(questionAvg(c.rows, q.k), '')}</NumTd>)}
                  <NumTd bold>{scoreText(overallAvg(c.rows), '')}</NumTd>
                  <NumTd value={c.rows.filter((r) => r.hasOpinion).length} unit="건" />
                </tr>
              );
            })}
            <TotalRow label="합계">
              <NumTd value={allRows.length} unit="건" bold />
              <NumTd bold>{(() => { const r = responseRate(allRows.length, allQuotes); return r == null ? '–' : pctLabel(r); })()}</NumTd>
              {SURVEY_QUESTIONS.map((q) => <NumTd key={q.k} bold>{scoreText(questionAvg(allRows, q.k), '')}</NumTd>)}
              <NumTd bold>{scoreText(overallAvg(allRows), '')}</NumTd>
              <NumTd value={allRows.filter((r) => r.hasOpinion).length} unit="건" bold />
            </TotalRow>
          </tbody>
        </table>
      )}
    </Card>
  );
};

