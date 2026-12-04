import React, { useState } from 'react';
import type { QuoteSurveyOpinionRow } from '../../types/dashboard';
import { fmt } from '../../utils/format';
import { isLowResponse, SURVEY_LOW_SCORE, SURVEY_QUESTIONS } from '../../utils/surveyStats';
import { Card } from '../common/Card';
import { EmptyState } from '../common/EmptyState';
import { ShowMoreButton } from '../common/MoreButton';
import { Muted } from '../common/Muted';
import { SegmentedControl } from '../common/SegmentedControl';
import { EmptyRow, NumTd } from '../common/TableRows';
import { Th } from '../common/Th';

/** 접었을 때 보이는 의견 수 */
const OPINION_LIMIT = 10;

type OpinionFilter = 'all' | 'low';

interface SurveyOpinionsCardProps {
  /** 선택한 기간의 개선 의견 원문 — 원문 권한이 없으면 빈 배열 */
  opinions: QuoteSurveyOpinionRow[];
  /** 선택한 기간에 의견을 남긴 응답 수 — 원문 권한이 없어도 센다 */
  opinionCount: number;
  /** 카드 부제의 기간 글자 */
  periodLabel: string;
  /** 원문 권한(매니저 이상)이 있으면 true — 없으면 안내만 */
  canRaw: boolean;
}

/** 개선 의견 원문 — 최신순, 같은 응답의 별점과 함께. 원문 권한이 없으면 건수만 */
export const SurveyOpinionsCard: React.FC<SurveyOpinionsCardProps> = ({ opinions, opinionCount, periodLabel, canRaw }) => {
  const [expanded, setExpanded] = useState(false);
  const [filter, setFilter] = useState<OpinionFilter>('all');
  const sorted = [...opinions].sort((a, b) => b.at.localeCompare(a.at));
  const lowCount = sorted.filter(isLowResponse).length;
  const shown = filter === 'low' ? sorted.filter(isLowResponse) : sorted;
  // 권한은 있는데 받은 줄이 없으면 아직 수집 전(웹앱이 이 시트를 내보내기 전)이다
  const locked = opinionCount > 0 && !opinions.length;

  return (
    <Card
      name="survey-opinions"
      id="survey-opinions"
      title="개선 의견"
      subtitle={`(${periodLabel} · ${fmt(opinionCount)}건)`}
      tableWrap={!locked && !!opinionCount}
      tools={
        sorted.length ? (
          <SegmentedControl<OpinionFilter>
            aria-label="의견 거르기"
            size="sm"
            value={filter}
            onChange={(v) => {
              setFilter(v);
              setExpanded(false);
            }}
            options={[
              { value: 'all', label: `전체 ${fmt(sorted.length)}` },
              { value: 'low', label: `${SURVEY_LOW_SCORE}점 이하 포함 ${fmt(lowCount)}` },
            ]}
          />
        ) : undefined
      }
    >
      {!opinionCount ? (
        <EmptyState message="선택한 기간에 남긴 개선 의견이 없습니다." />
      ) : locked ? (
        <Muted as="p" small>
          {canRaw
            ? `개선 의견 ${fmt(opinionCount)}건 — 원문을 아직 받지 못했습니다. 다음 수집 뒤에 보입니다.`
            : `개선 의견 ${fmt(opinionCount)}건 — 원문은 매니저 등급부터 볼 수 있습니다.`}
        </Muted>
      ) : (
        <>
          <table className="its-table-hover" id="tbSurveyOpinions">
            <thead>
              <tr>
                <Th className="survey-date">날짜</Th>
                {SURVEY_QUESTIONS.map((q) => <Th key={q.k} className="its-num survey-score">{q.short}</Th>)}
                <Th>의견</Th>
              </tr>
            </thead>
            <tbody>
              {!shown.length ? (
                <EmptyRow colSpan={SURVEY_QUESTIONS.length + 2} message={`${SURVEY_LOW_SCORE}점 이하를 준 응답의 의견이 없습니다.`} />
              ) : (
                (expanded ? shown : shown.slice(0, OPINION_LIMIT)).map((o, i) => (
                  <tr key={`${o.at}|${i}`}>
                    <td className="survey-date">{o.date}</td>
                    {SURVEY_QUESTIONS.map((q) => (
                      <NumTd key={q.k} className={o[q.k] != null && (o[q.k] as number) <= SURVEY_LOW_SCORE ? 'survey-low' : undefined} value={o[q.k]} unit="점" />
                    ))}
                    <td className="survey-opinion">{o.opinion}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          <ShowMoreButton noun="의견" total={shown.length} expanded={expanded} onToggle={() => setExpanded((v) => !v)} limit={OPINION_LIMIT} />
        </>
      )}
    </Card>
  );
};
