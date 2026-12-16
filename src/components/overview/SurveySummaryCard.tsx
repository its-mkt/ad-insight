import React from 'react';
import type { QuoteSurveyOpinionRow, QuoteSurveyRow } from '../../types/dashboard';
import { useAuth } from '../../context/AuthContext';
import { fmt } from '../../utils/format';
import { overallAvg, questionAvg, scoreText, SURVEY_QUESTIONS } from '../../utils/surveyStats';
import { Card } from '../common/Card';
import { EmptyState } from '../common/EmptyState';
import { KeyValueTable } from '../common/KeyValueTable';
import { Muted } from '../common/Muted';
import { SkelTable } from '../common/SkeletonView';
import { ViewLink } from '../common/ViewLink';

/** 보여 줄 최근 개선 의견 수 */
const OPINION_LIMIT = 3;

interface SurveySummaryCardProps {
  /** 선택한 기간의 설문 응답 */
  rows: QuoteSurveyRow[];
  /** 선택한 기간의 개선 의견 원문 — 원문 권한이 없으면 빈 배열 */
  opinions: QuoteSurveyOpinionRow[];
  /** 카드 부제의 기간 글자 */
  periodLabel: string;
  /** 원문(실데이터)을 아직 받는 중 */
  loading?: boolean;
}

/** 고객 설문 요약 — 문항별 만족도와 최근 개선 의견 3건. 의견 원문은 고객 설문 화면과 같이 매니저 등급부터 보인다 */
export const SurveySummaryCard: React.FC<SurveySummaryCardProps> = ({ rows, opinions, periodLabel, loading = false }) => {
  const canRaw = useAuth().can('raw');
  const opinionCount = rows.filter((r) => r.hasOpinion).length;
  const recent = canRaw ? [...opinions].sort((a, b) => b.at.localeCompare(a.at)).slice(0, OPINION_LIMIT) : [];
  return (
    <Card name="overview-survey" id="overview-survey" title="고객 설문" subtitle={`(${periodLabel} · 응답 ${fmt(rows.length)}건 · 의견 ${fmt(opinionCount)}건)`} tools={<ViewLink to="survey" />}>
      {!rows.length ? (
        <EmptyState message="선택한 기간의 설문 응답이 없습니다." />
      ) : (
        <>
          <KeyValueTable
            items={[
              ['종합 만족도', <b key="all">{scoreText(overallAvg(rows))}</b>],
              ...SURVEY_QUESTIONS.map((q): [string, string] => [q.label, scoreText(questionAvg(rows, q.k))]),
            ]}
          />
          {recent.length > 0 ? (
            <>
            <Muted as="p" small className="overview-opinions-title">최근 개선 의견</Muted>
            <ul className="overview-opinions" aria-label="최근 개선 의견">
              {recent.map((o, i) => (
                <li key={`${o.at}|${i}`}>
                  <span title={o.opinion}>{o.opinion}</span>
                  <Muted small>{o.date.slice(5).replace('-', '.')}</Muted>
                </li>
              ))}
            </ul>
            </>
          ) : opinionCount > 0 && canRaw && loading ? (
            <SkelTable rows={OPINION_LIMIT} />
          ) : (
            <Muted as="p" small>
              {!opinionCount ? '이 기간에 남긴 개선 의견이 없습니다.' : canRaw ? '개선 의견 원문을 아직 받지 못했습니다.' : '개선 의견 원문은 매니저 등급부터 볼 수 있습니다.'}
            </Muted>
          )}
        </>
      )}
    </Card>
  );
};
