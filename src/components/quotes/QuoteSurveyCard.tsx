import React, { useState } from 'react';
import type { QuoteSurveyOpinionRow, QuoteSurveyRow } from '../../types/dashboard';
import type { ChartTableMode } from '../common/SegmentedControl';
import { fmt, pctLabel } from '../../utils/format';
import { Card } from '../common/Card';
import { EmptyState } from '../common/EmptyState';
import { ViewNote } from '../common/Note';
import { Muted } from '../common/Muted';
import { ShowMoreButton } from '../common/MoreButton';
import { NumTd } from '../common/TableRows';
import { Th } from '../common/Th';
import { RowBarsChart, type RowBarsRow, type RowBarsSeries } from '../charts/RowBarsChart';

/** 설문 문항 — 시트 열 이름(편의성·견적만족도·재이용의향)이 아니라 실제 설문 창의 문항으로 부른다 */
const QUESTIONS = [
  { k: 'site', label: '홈페이지 이용 환경' },
  { k: 'ease', label: '견적 문의 편리함' },
  { k: 'revisit', label: '재이용·추천 의향' },
] as const;
const SCORES = [5, 4, 3, 2, 1] as const;
// 높은 점수는 파랑·청록, 보통은 회색, 낮은 점수는 주황·빨강
const SCORE_SERIES: RowBarsSeries[] = [
  { key: '5', label: '5점', color: '--acc' },
  { key: '4', label: '4점', color: '--c-g' },
  { key: '3', label: '3점', color: '--c-rest' },
  { key: '2', label: '2점', color: '--c-ka' },
  { key: '1', label: '1점', color: '--c-it' },
];
/** 의견 목록을 접었을 때 보이는 개수 */
const OPINION_LIMIT = 5;

interface QuoteSurveyCardProps {
  /** 선택한 기간의 설문 응답 */
  rows: QuoteSurveyRow[];
  /** 선택한 기간의 개선 의견 원문 — 원문 권한이 없으면 빈 배열 */
  opinions: QuoteSurveyOpinionRow[];
  /** 응답률 분모 — 같은 기간 아이티켓 견적 신청서 접수 건수 */
  formQuotes: number;
  /** 카드 부제의 기간 글자 */
  periodLabel: string;
  /** 그래프/표 보기 */
  viewMode: ChartTableMode;
}

const avgOf = (vals: (number | null)[]): number | null => {
  const xs = vals.filter((v): v is number => v != null);
  return xs.length ? xs.reduce((s, v) => s + v, 0) / xs.length : null;
};
const scoreText = (v: number | null): string => (v == null ? '–' : `${v.toFixed(2)}점`);

/** 견적 신청서 고객 설문 — 문항별 별점 분포·평균, 응답률, 개선 의견 */
export const QuoteSurveyCard: React.FC<QuoteSurveyCardProps> = ({ rows, opinions, formQuotes, periodLabel, viewMode }) => {
  const [expanded, setExpanded] = useState(false);
  const stats = QUESTIONS.map((q) => {
    const vals = rows.map((r) => r[q.k]);
    const counts = Object.fromEntries(SCORES.map((s) => [String(s), vals.filter((v) => v === s).length]));
    return { ...q, avg: avgOf(vals), counts, answered: vals.filter((v) => v != null).length };
  });
  const chartRows: RowBarsRow[] = stats.map((s) => ({
    key: s.k,
    label: s.label,
    sub: `평균 ${scoreText(s.avg)}`,
    values: s.counts,
    format: (v) => `${fmt(v)}건`,
  }));
  const opinionCount = rows.filter((r) => r.hasOpinion).length;
  const shownOpinions = [...opinions].sort((a, b) => b.at.localeCompare(a.at));
  const rate = formQuotes > 0 ? Math.round((rows.length / formQuotes) * 1000) / 10 : null;

  return (
    <Card name="quotes-survey" id="quotes-survey" title="고객 설문" subtitle={`(${periodLabel} · ${fmt(rows.length)}건)`}>
      {!rows.length ? (
        <EmptyState message="선택한 기간의 설문 응답이 없습니다." />
      ) : viewMode === 'chart' ? (
        <RowBarsChart id="chQuoteSurvey" mode="share" series={SCORE_SERIES} rows={chartRows} unit="%" />
      ) : (
        <table className="its-table-hover" id="tbQuoteSurvey">
          <thead>
            <tr>
              <Th>문항</Th>
              <Th className="its-num">평균</Th>
              {SCORES.map((s) => <Th key={s} className="its-num">{s}점</Th>)}
            </tr>
          </thead>
          <tbody>
            {stats.map((s) => (
              <tr key={s.k}>
                <td>{s.label}</td>
                <NumTd bold>{scoreText(s.avg)}</NumTd>
                {SCORES.map((sc) => <NumTd key={sc} value={s.counts[String(sc)]} unit="건" />)}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <ViewNote>
        ※ 아이티켓 견적 신청서의 설문 창 응답 (5점 만점) · 응답률 {rate == null ? '–' : pctLabel(rate)} (응답 {fmt(rows.length)}건 ÷ 아이티켓 견적 {fmt(formQuotes)}건)
      </ViewNote>
      {opinionCount > 0 && (shownOpinions.length ? (
        <>
          <table className="its-table-hover" id="tbQuoteSurveyOpinions">
            <thead>
              <tr>
                <Th className="survey-date">날짜</Th>
                <Th>개선 의견 ({fmt(shownOpinions.length)}건)</Th>
              </tr>
            </thead>
            <tbody>
              {(expanded ? shownOpinions : shownOpinions.slice(0, OPINION_LIMIT)).map((o, i) => (
                <tr key={`${o.at}|${i}`}>
                  <td className="survey-date">{o.date}</td>
                  <td>{o.opinion}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <ShowMoreButton noun="의견" total={shownOpinions.length} expanded={expanded} onToggle={() => setExpanded((v) => !v)} limit={OPINION_LIMIT} />
        </>
      ) : (
        <Muted as="p" small>개선 의견 {fmt(opinionCount)}건 — 원문은 매니저 등급부터 볼 수 있습니다.</Muted>
      ))}
    </Card>
  );
};
