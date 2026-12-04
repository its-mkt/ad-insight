import React, { useState } from 'react';
import type { QuoteSurveyOpinionRow, QuoteSurveyPersonRow } from '../../types/dashboard';
import { fmt } from '../../utils/format';
import { SURVEY_LOW_SCORE, SURVEY_QUESTIONS, SURVEY_SCORES, type SurveyQuestionKey } from '../../utils/surveyStats';
import { toggledSet } from '../../utils/toggleSet';
import { koText, sortRows, sortThProps, type SortValue } from '../../utils/sortRows';
import { useSort } from '../../hooks/useSort';
import { Card } from '../common/Card';
import { EmptyState } from '../common/EmptyState';
import { ShowMoreButton } from '../common/MoreButton';
import { Muted } from '../common/Muted';
import { Dropdown } from '../common/Dropdown';
import { FilterBar } from '../common/FilterBar';
import { FilterReset } from '../common/FilterReset';
import { TextInput } from '../common/TextInput';
import { SkelTable } from '../common/SkeletonView';
import { EmptyRow, ExpandableRow, ExpandToggle, NumTd, TextTd } from '../common/TableRows';
import { SortableTh } from '../common/SortableTh';

/** 정렬 기준 — 날짜(응답 시각)·업체·이름·별점 세 문항·의견·마케팅 */
type PeopleSortKey = 'at' | 'company' | 'name' | SurveyQuestionKey | 'opinion' | 'marketing';

/** 접었을 때 보이는 응답자 수 */
const PEOPLE_LIMIT = 10;

/** 드롭다운 '전체' 값 */
const ALL = 'all';
type OpinionFilter = typeof ALL | 'yes' | 'no';
type MarketingFilter = typeof ALL | 'agreed' | 'not';
/** 문항 별점 거르기 — 숫자 글자('5'…'1')는 그 문항의 별점 */
type ScoreFilter = typeof ALL | `${(typeof SURVEY_SCORES)[number]}`;
/** 세 문항 모두 '전체' */
const NO_SCORE_FILTER: Record<SurveyQuestionKey, ScoreFilter> = { site: ALL, ease: ALL, revisit: ALL };
/** 문항 하나의 별점이 거르기에 맞는지 */
const matchesScore = (v: number | null, f: ScoreFilter) => f === ALL || v === Number(f);

/** 마케팅 수신 동의 — '동의'로 시작하는 값만 ('미동의'·'미동의(추첨)' 은 아님) */
const agreed = (r: QuoteSurveyPersonRow) => r.marketing.startsWith('동의');

/** 응답자 줄 + 같은 응답의 개선 의견 (없으면 빈 글자) */
interface PersonWithOpinion extends QuoteSurveyPersonRow {
  opinion: string;
}

/** 같은 응답인지 맞출 열쇠 — 응답 시각만으로는 같은 분에 두 응답이 겹칠 수 있어 별점까지 붙인다 */
const responseKey = (r: Pick<QuoteSurveyPersonRow, 'at' | 'site' | 'ease' | 'revisit'>) => `${r.at}|${r.site}|${r.ease}|${r.revisit}`;

/**
 * 응답자 줄에 개선 의견을 붙인다. 응답자 정보가 없는 의견(시트 수집 시점 차이 등)도 버리지 않고 이름 칸 '–' 줄로 남긴다
 */
const withOpinions = (people: QuoteSurveyPersonRow[], opinions: QuoteSurveyOpinionRow[]): PersonWithOpinion[] => {
  const byKey = new Map<string, QuoteSurveyOpinionRow[]>();
  opinions.forEach((o) => byKey.set(responseKey(o), [...(byKey.get(responseKey(o)) ?? []), o]));
  const rows = people.map((p) => ({ ...p, opinion: byKey.get(responseKey(p))?.shift()?.opinion ?? '' }));
  byKey.forEach((left) => left.forEach((o) => rows.push({ ...o, name: '', phone: '', email: '', company: '', marketing: '' })));
  return rows.sort((a, b) => b.at.localeCompare(a.at));
};

interface SurveyPeopleCardProps {
  /** 선택한 기간의 응답자 정보 — 원문 권한이 없으면 빈 배열 */
  people: QuoteSurveyPersonRow[];
  /** 선택한 기간의 개선 의견 원문 — 응답자 줄을 펼치면 보인다. 원문 권한이 없으면 빈 배열 */
  opinions: QuoteSurveyOpinionRow[];
  /** 선택한 기간의 응답 수 — 원문 권한이 없어도 센다 */
  responseCount: number;
  /** 선택한 기간에 의견을 남긴 응답 수 — 원문 권한이 없어도 센다 */
  opinionCount: number;
  /** 카드 부제의 기간 글자 */
  periodLabel: string;
  /** 원문 권한(매니저 이상)이 있으면 true — 없으면 안내만 */
  canRaw: boolean;
  /** 원문 권한 응답(실데이터)을 아직 받는 중이면 true — 그동안 표 자리에 스켈레톤 */
  loading?: boolean;
}

/** 설문 응답자 — 최신순, 업체·이름·별점·개선 의견·마케팅 동의. 연락처·이메일(과 의견 전문)은 줄을 눌러 펼친다. 원문 권한이 없으면 안내만 */
export const SurveyPeopleCard: React.FC<SurveyPeopleCardProps> = ({ people, opinions, responseCount, opinionCount, periodLabel, canRaw, loading = false }) => {
  const [expanded, setExpanded] = useState(false);
  // 펼친 줄 — 응답으로 기억한다 (거르기·검색을 바꿔도 같은 응답이 펼친 채로 남게)
  const [openKeys, setOpenKeys] = useState<Set<string>>(() => new Set());
  const [query, setQuery] = useState('');
  const [opinionF, setOpinionF] = useState<OpinionFilter>(ALL);
  const [marketingF, setMarketingF] = useState<MarketingFilter>(ALL);
  const [scoreF, setScoreF] = useState<Record<SurveyQuestionKey, ScoreFilter>>(NO_SCORE_FILTER);
  const sorted = withOpinions(people, opinions);
  const hasOpinion = (r: PersonWithOpinion) => !!r.opinion;
  const q = query.trim().toLowerCase();
  const sort = useSort<PeopleSortKey>('at', 'desc');
  const matched = sorted.filter(
    (r) =>
      (!q || [r.name, r.company, r.phone, r.email].some((v) => v.toLowerCase().includes(q))) &&
      (opinionF === ALL || hasOpinion(r) === (opinionF === 'yes')) &&
      (marketingF === ALL || agreed(r) === (marketingF === 'agreed')) &&
      SURVEY_QUESTIONS.every((sq) => matchesScore(r[sq.k], scoreF[sq.k]))
  );
  // 정렬 — 값이 없는 줄(이름 없음·의견 없음)은 방향과 관계없이 맨 뒤, 같으면 최근 응답부터
  const sortValue = (r: PersonWithOpinion): SortValue => {
    switch (sort.sortKey) {
      case 'at':
        return r.at;
      case 'company':
      case 'name':
      case 'opinion':
        return r[sort.sortKey];
      case 'marketing':
        return r.marketing ? (agreed(r) ? 1 : 0) : null;
      default:
        return r[sort.sortKey];
    }
  };
  const shown = sortRows(matched, sortValue, sort.sortOrder, (a, b) => b.at.localeCompare(a.at), koText);
  const filtered = !!q || opinionF !== ALL || marketingF !== ALL || SURVEY_QUESTIONS.some((sq) => scoreF[sq.k] !== ALL);
  // 거르기를 바꾸면 더보기는 접는다
  const change = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setExpanded(false);
  };
  const resetFilters = () => {
    setQuery('');
    setOpinionF(ALL);
    setMarketingF(ALL);
    setScoreF(NO_SCORE_FILTER);
    setExpanded(false);
  };
  // 권한은 있는데 받은 줄이 없으면 아직 수집 전(웹앱이 이 시트를 내보내기 전)이다
  const locked = responseCount > 0 && !people.length;
  // 캐시로 먼저 그린 화면엔 원문이 없다 — 실데이터가 오기 전까지는 '아직 못 받음' 대신 자리표시
  const pending = locked && canRaw && loading;
  const cols = SURVEY_QUESTIONS.length + 5;

  return (
    <Card
      name="survey-people"
      id="survey-people"
      title="설문 응답자"
      subtitle={`(${periodLabel} · ${fmt(responseCount)}명 · 의견 ${fmt(opinionCount)}건)`}
      tableWrap={!locked && !!responseCount}
      aria-busy={pending || undefined}
    >
      {!responseCount ? (
        <EmptyState message="선택한 기간의 설문 응답이 없습니다." />
      ) : pending ? (
        <SkelTable rows={5} />
      ) : locked ? (
        <Muted as="p" small>
          {canRaw
            ? `응답자 ${fmt(responseCount)}명 — 응답자 정보를 아직 받지 못했습니다. 다음 수집 뒤에 보입니다.`
            : `응답자 ${fmt(responseCount)}명 · 개선 의견 ${fmt(opinionCount)}건 — 이름·연락처·의견 원문은 매니저 등급부터 볼 수 있습니다.`}
        </Muted>
      ) : (
        <>
          <FilterBar>
            <TextInput className="filter-bar-search" value={query} onChange={(e) => change(setQuery)(e.target.value)} placeholder="이름·업체·연락처·이메일 검색" aria-label="응답자 검색" />
            <Dropdown<MarketingFilter>
              fixedMenu
              aria-label="마케팅 동의 필터"
              value={marketingF}
              options={[
                { value: ALL, label: '마케팅 전체' },
                { value: 'agreed', label: '마케팅 동의' },
                { value: 'not', label: '마케팅 미동의' },
              ]}
              onChange={change(setMarketingF)}
            />
            {/* 문항마다 따로 거른다 — 홈페이지 · 견적 문의 · 재이용·추천 (함께 고르면 모두 맞는 응답만) */}
            {SURVEY_QUESTIONS.map((sq) => (
              <Dropdown<ScoreFilter>
                key={sq.k}
                fixedMenu
                aria-label={`${sq.label} 별점 필터`}
                value={scoreF[sq.k]}
                options={[
                  { value: ALL, label: `${sq.short} 전체` },
                  ...SURVEY_SCORES.map((n) => ({ value: `${n}` as ScoreFilter, label: `${sq.short} ${n}점` })),
                ]}
                onChange={change((v: ScoreFilter) => setScoreF((prev) => ({ ...prev, [sq.k]: v })))}
              />
            ))}
            <Dropdown<OpinionFilter>
              fixedMenu
              aria-label="개선 의견 필터"
              value={opinionF}
              options={[
                { value: ALL, label: '의견 전체' },
                { value: 'yes', label: '의견 있음' },
                { value: 'no', label: '의견 없음' },
              ]}
              onChange={change(setOpinionF)}
            />
            {filtered && <FilterReset onClick={resetFilters} />}
          </FilterBar>
          <table className="its-table-hover" id="tbSurveyPeople">
            <thead>
              <tr>
                <SortableTh<PeopleSortKey> sortKey="at" {...sortThProps(sort)} className="survey-date">날짜</SortableTh>
                {/* 누가(업체·이름·마케팅 동의) → 몇 점 → 의견 글(남는 폭). 연락처·이메일은 펼친 줄에 (2026-12-04 사용자 지시) */}
                <SortableTh<PeopleSortKey> sortKey="company" {...sortThProps(sort)} className="survey-company">업체명</SortableTh>
                <SortableTh<PeopleSortKey> sortKey="name" {...sortThProps(sort)} className="survey-name">이름</SortableTh>
                <SortableTh<PeopleSortKey> sortKey="marketing" {...sortThProps(sort)} className="survey-marketing" tip="마케팅 정보 수신 동의 — 설문 시트 값 그대로">
                  마케팅
                </SortableTh>
                {SURVEY_QUESTIONS.map((q) => (
                  <SortableTh<PeopleSortKey> key={q.k} sortKey={q.k} {...sortThProps(sort)} className="its-num survey-score">
                    {q.short}
                  </SortableTh>
                ))}
                <SortableTh<PeopleSortKey> sortKey="opinion" {...sortThProps(sort)} className="survey-has-opinion" tip="길면 한 줄로 자르고, 줄을 펼치면 전문이 보입니다">
                  개선 의견
                </SortableTh>
              </tr>
            </thead>
            <tbody>
              {!shown.length ? (
                <EmptyRow colSpan={cols} message="조건에 맞는 응답자가 없습니다." />
              ) : (
                (expanded ? shown : shown.slice(0, PEOPLE_LIMIT)).map((p, i) => {
                  const key = responseKey(p);
                  const open = openKeys.has(key);
                  const detailId = `survey-person-${i}`;
                  return (
                    <React.Fragment key={`${key}|${i}`}>
                      <ExpandableRow open={open} onToggle={() => setOpenKeys((prev) => toggledSet(prev, key))}>
                        <td className="survey-date">
                          <ExpandToggle className="survey-toggle its-icon-label" open={open} controls={detailId}>
                            {p.date}
                          </ExpandToggle>
                        </td>
                        <TextTd className="survey-company" value={p.company} />
                        <TextTd className="survey-name" value={p.name} />
                        <td className={agreed(p) ? 'survey-marketing survey-agreed' : 'survey-marketing'}>{p.marketing || '–'}</td>
                        {SURVEY_QUESTIONS.map((q) => (
                          <NumTd key={q.k} className={p[q.k] != null && (p[q.k] as number) <= SURVEY_LOW_SCORE ? 'survey-low' : undefined} value={p[q.k]} unit="점" />
                        ))}
                        <TextTd className="survey-has-opinion" value={p.opinion} />
                      </ExpandableRow>
                      <tr className="cr-detail-row" id={detailId} hidden={!open}>
                        <td colSpan={cols}>
                          <dl className="cr-detail survey-detail">
                            <div>
                              <dt>연락처</dt>
                              <dd>{p.phone || '–'}</dd>
                            </div>
                            <div>
                              <dt>이메일</dt>
                              <dd>{p.email || '–'}</dd>
                            </div>
                            {/* 표 칸에서는 한 줄로 잘리므로 전문을 함께 보여 준다 */}
                            {p.opinion && (
                              <div className="wide">
                                <dt>개선 의견</dt>
                                <dd className="survey-opinion">{p.opinion}</dd>
                              </div>
                            )}
                          </dl>
                        </td>
                      </tr>
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
          <ShowMoreButton noun="응답자" total={shown.length} expanded={expanded} onToggle={() => setExpanded((v) => !v)} limit={PEOPLE_LIMIT} />
        </>
      )}
    </Card>
  );
};
