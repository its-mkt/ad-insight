import React, { useState } from 'react';
import type { QuoteSurveyPersonRow } from '../../types/dashboard';
import { fmt } from '../../utils/format';
import { isLowResponse, SURVEY_LOW_SCORE, SURVEY_QUESTIONS } from '../../utils/surveyStats';
import { Card } from '../common/Card';
import { EmptyState } from '../common/EmptyState';
import { ShowMoreButton } from '../common/MoreButton';
import { Muted } from '../common/Muted';
import { SegmentedControl } from '../common/SegmentedControl';
import { SkelTable } from '../common/SkeletonView';
import { EmptyRow, NumTd } from '../common/TableRows';
import { Th } from '../common/Th';

/** 접었을 때 보이는 응답자 수 */
const PEOPLE_LIMIT = 10;

type PeopleFilter = 'all' | 'marketing' | 'low';

/** 마케팅 수신 동의 — '동의'로 시작하는 값만 ('미동의'·'미동의(추첨)' 은 아님) */
const agreed = (r: QuoteSurveyPersonRow) => r.marketing.startsWith('동의');

interface SurveyPeopleCardProps {
  /** 선택한 기간의 응답자 정보 — 원문 권한이 없으면 빈 배열 */
  people: QuoteSurveyPersonRow[];
  /** 선택한 기간의 응답 수 — 원문 권한이 없어도 센다 */
  responseCount: number;
  /** 카드 부제의 기간 글자 */
  periodLabel: string;
  /** 원문 권한(매니저 이상)이 있으면 true — 없으면 안내만 */
  canRaw: boolean;
  /** 원문 권한 응답(실데이터)을 아직 받는 중이면 true — 그동안 표 자리에 스켈레톤 */
  loading?: boolean;
}

/** 설문 응답자 — 최신순, 이름·업체·연락처·마케팅 동의와 별점. 원문 권한이 없으면 안내만 */
export const SurveyPeopleCard: React.FC<SurveyPeopleCardProps> = ({ people, responseCount, periodLabel, canRaw, loading = false }) => {
  const [expanded, setExpanded] = useState(false);
  const [filter, setFilter] = useState<PeopleFilter>('all');
  const sorted = [...people].sort((a, b) => b.at.localeCompare(a.at));
  const shown = filter === 'marketing' ? sorted.filter(agreed) : filter === 'low' ? sorted.filter(isLowResponse) : sorted;
  // 권한은 있는데 받은 줄이 없으면 아직 수집 전(웹앱이 이 시트를 내보내기 전)이다
  const locked = responseCount > 0 && !people.length;
  // 캐시로 먼저 그린 화면엔 원문이 없다 — 실데이터가 오기 전까지는 '아직 못 받음' 대신 자리표시
  const pending = locked && canRaw && loading;
  const cols = SURVEY_QUESTIONS.length + 6;

  return (
    <Card
      name="survey-people"
      id="survey-people"
      title="설문 응답자"
      subtitle={`(${periodLabel} · ${fmt(responseCount)}명)`}
      tableWrap={!locked && !!responseCount}
      aria-busy={pending || undefined}
      tools={
        sorted.length ? (
          <SegmentedControl<PeopleFilter>
            aria-label="응답자 거르기"
            size="sm"
            value={filter}
            onChange={(v) => {
              setFilter(v);
              setExpanded(false);
            }}
            options={[
              { value: 'all', label: `전체 ${fmt(sorted.length)}` },
              { value: 'marketing', label: `마케팅 동의 ${fmt(sorted.filter(agreed).length)}` },
              { value: 'low', label: `${SURVEY_LOW_SCORE}점 이하 포함 ${fmt(sorted.filter(isLowResponse).length)}` },
            ]}
          />
        ) : undefined
      }
    >
      {!responseCount ? (
        <EmptyState message="선택한 기간의 설문 응답이 없습니다." />
      ) : pending ? (
        <SkelTable rows={5} />
      ) : locked ? (
        <Muted as="p" small>
          {canRaw
            ? `응답자 ${fmt(responseCount)}명 — 응답자 정보를 아직 받지 못했습니다. 다음 수집 뒤에 보입니다.`
            : `응답자 ${fmt(responseCount)}명 — 이름·연락처는 매니저 등급부터 볼 수 있습니다.`}
        </Muted>
      ) : (
        <>
          <table className="its-table-hover" id="tbSurveyPeople">
            <thead>
              <tr>
                <Th className="survey-date">날짜</Th>
                <Th>이름</Th>
                <Th>업체명</Th>
                <Th className="survey-phone">연락처</Th>
                <Th>이메일</Th>
                <Th className="survey-marketing" tip="마케팅 정보 수신 동의 — 설문 시트 값 그대로">마케팅</Th>
                {SURVEY_QUESTIONS.map((q) => <Th key={q.k} className="its-num survey-score">{q.short}</Th>)}
              </tr>
            </thead>
            <tbody>
              {!shown.length ? (
                <EmptyRow colSpan={cols} message="조건에 맞는 응답자가 없습니다." />
              ) : (
                (expanded ? shown : shown.slice(0, PEOPLE_LIMIT)).map((p, i) => (
                  <tr key={`${p.at}|${i}`}>
                    <td className="survey-date">{p.date}</td>
                    <td>{p.name || '–'}</td>
                    <td>{p.company || '–'}</td>
                    <td className="survey-phone">{p.phone || '–'}</td>
                    <td>{p.email || '–'}</td>
                    <td className={agreed(p) ? 'survey-marketing survey-agreed' : 'survey-marketing'}>{p.marketing || '–'}</td>
                    {SURVEY_QUESTIONS.map((q) => (
                      <NumTd key={q.k} className={p[q.k] != null && (p[q.k] as number) <= SURVEY_LOW_SCORE ? 'survey-low' : undefined} value={p[q.k]} unit="점" />
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
          <ShowMoreButton noun="응답자" total={shown.length} expanded={expanded} onToggle={() => setExpanded((v) => !v)} limit={PEOPLE_LIMIT} />
        </>
      )}
    </Card>
  );
};
