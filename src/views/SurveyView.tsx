import React from 'react';
import type { DashboardData, QuoteSurveyRow, SyncStatus } from '../types/dashboard';
import { fmt, isOpenPeriod, mLabel, pctLabel, prevM } from '../utils/format';
import { useQuoteStats } from '../hooks/useQuoteStats';
import { useAuth } from '../context/AuthContext';
import { useChartTableMode } from '../hooks/useChartTableMode';
import { originOf } from '../utils/quoteOrigin';
import { dayPeriodOf, inDayRange, lastYearDay, sameRangeLastMonth, type DayRange } from '../utils/dayRange';
import { dotYm, monthsUpTo, yearsOf } from '../utils/allPeriod';
import {
  isLowResponse,
  overallAvg,
  questionAvg,
  responseRate,
  scoreShare,
  scoreText,
  SURVEY_LOW_SCORE,
  SURVEY_QUESTIONS,
} from '../utils/surveyStats';
import { View } from '../components/common/View';
import { ViewHeader, SecSrc, type SourceLinkItem } from '../components/common/ViewHeader';
import { ViewNote } from '../components/common/Note';
import { ChartTableToggle } from '../components/common/SegmentedControl';
import { KpiCard, KpiDetailItems, KpiSection } from '../components/charts/KpiCard';
import { SurveyTrendCard } from '../components/survey/SurveyTrendCard';
import { SurveyScoreCard } from '../components/survey/SurveyScoreCard';
import { SurveyOpinionsCard } from '../components/survey/SurveyOpinionsCard';
import { SurveyPeopleCard } from '../components/survey/SurveyPeopleCard';
import { EXTERNAL_LINKS } from '../utils/constants';

interface SurveyViewProps {
  /** 일·기간·전월 동기간을 적용하기 전 자료 — 설문·견적 원본을 날짜로 직접 고른다 */
  data: DashboardData;
  status: SyncStatus;
  /** 기준 달 (연도 합계면 그 해의 마지막 달) */
  selectedMonth: string;
  /** 기간 선택이 '전체' */
  allPeriod?: boolean;
  /** 월 선택이 '전체' (연도 합계) */
  yearTotal?: boolean;
  /** 일·기간 선택 */
  dayRange?: DayRange | null;
  /** 보여 줄 수 있는 마지막 날 (뷰어는 어제) — 진행 중인 달·연도의 비교 범위를 이 날짜까지로 자른다 */
  lastDay: string;
  /** 원문 권한 응답(실데이터)을 아직 받는 중이면 true — 의견·응답자 표에 스켈레톤 */
  rawPending?: boolean;
}

const SURVEY_SOURCES: SourceLinkItem[] = [
  { label: '아이티켓 고객 설문 시트', href: EXTERNAL_LINKS.surveySheet },
  { label: '아이티켓 고도몰 견적 목록 (응답률 분모)', href: EXTERNAL_LINKS.itketEstimateList },
  { label: '1시간 자동 동기화' },
];

/** 날짜(YYYY-MM-DD)가 기간에 드는지 — 기간이 없으면(전체 기간 비교) 늘 거짓 */
type DayTest = ((day: string) => boolean) | null;

/** 고객 설문 — 아이티켓 견적 신청서 설문 창의 별점·응답률·개선 의견 */
export const SurveyView: React.FC<SurveyViewProps> = ({ data, status, selectedMonth, allPeriod = false, yearTotal = false, dayRange, lastDay, rawPending = false }) => {
  const [mode, setMode] = useChartTableMode();
  const { quotesRaw } = useQuoteStats(data);
  const canRaw = useAuth().can('raw');
  // 설문 창은 아이티켓 견적 신청서에만 있어 응답률 분모는 아이티켓 접수 건이다 (zbyhp·cadkorea·전화문의 제외)
  const formQuotes = quotesRaw.filter((r) => !!r.date && originOf(r) === 'itket');
  const survey = data.quoteSurvey;
  const opinions = data.quoteSurveyOpinions;

  const curM = selectedMonth;
  const yr = curM.slice(0, 4);
  const thisMonth = lastDay.slice(0, 7);
  const period = dayRange ? dayPeriodOf(dayRange) : null;

  // 지금 기간과 비교 기간 — 일·기간은 전월 같은 날짜, 진행 중인 달은 전월 1일~같은 날짜, 마감된 달은 전월 전체,
  // 연도 합계는 작년 같은 달들(진행 중인 달이 들어 있으면 작년 같은 날짜까지), 전체 기간은 비교하지 않는다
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
  const kpiLabel = period ? period.label : allPeriod ? '전체 기간' : yearTotal ? `${yr}년` : mLabel(curM);

  const curRows = survey.filter((r) => inCur(r.date));
  const prevRows = inPrev ? survey.filter((r) => inPrev(r.date)) : [];
  const curQuotes = formQuotes.filter((r) => inCur(r.date)).length;
  const curOpinions = opinions.filter((r) => inCur(r.date));
  const curPeople = data.quoteSurveyPeople.filter((r) => inCur(r.date));
  const curOpinionCount = curRows.filter((r) => r.hasOpinion).length;
  const prevOpinionCount = prevRows.filter((r) => r.hasOpinion).length;
  const curRate = responseRate(curRows.length, curQuotes);
  const curAvg = overallAvg(curRows);
  const curRevisit = questionAvg(curRows, 'revisit');
  const firstDay = survey.reduce((m, r) => (!m || r.date < m ? r.date : m), '');
  const lastResponse = survey.reduce((m, r) => (r.date > m ? r.date : m), '');
  // 비교 기간에 응답이 없으면 평균 증감을 내지 않는다 (값 없음 표기)
  const prevOf = (v: number | null) => (inPrev && prevRows.length ? v : null);

  // 추이 — 전체 기간은 연도별, 그 밖에는 기준 연도의 1월~기준 달 (설문은 2026.01 부터 쌓였다)
  const months = survey.map((r) => r.date.slice(0, 7));
  const trendKeys = allPeriod ? yearsOf(months) : monthsUpTo(curM).filter((m) => !firstDay || m >= firstDay.slice(0, 7));
  const trendLabels = trendKeys.map((k) => (allPeriod ? `${k}년` : mLabel(k)));
  const rowsAt = (key: string): QuoteSurveyRow[] => survey.filter((r) => r.date.startsWith(key));
  const quotesAt = (key: string): number => formQuotes.filter((r) => r.date.startsWith(key)).length;

  return (
    <View name="survey" title="고객 설문">
      <ViewHeader
        title={data.site === 'oncore' ? '온코어 고객 설문 현황' : '아이티켓 고객 설문 현황'}
        description="견적 신청서 설문 창의 만족도 별점 · 응답률 · 개선 의견"
        status={status}
      />

      <KpiSection id="kpiSurvey">
        <KpiCard
          label={`${kpiLabel} 설문 응답`}
          value={`${fmt(curRows.length)}건`}
          cur={inPrev ? curRows.length : undefined}
          prev={inPrev ? prevRows.length : undefined}
          cmpLabel={cmpLabel}
          sub={allPeriod && firstDay ? `${dotYm(firstDay.slice(0, 7))} ~ ${dotYm(lastResponse.slice(0, 7))}` : undefined}
          detail={<KpiDetailItems items={[['응답률', curRate == null ? '–' : pctLabel(curRate)], ['아이티켓 견적', `${fmt(curQuotes)}건`]]} />}
        />
        <KpiCard
          label={`${kpiLabel} 종합 만족도`}
          value={scoreText(curAvg)}
          cur={curAvg}
          prev={prevOf(overallAvg(prevRows))}
          cmpLabel={cmpLabel}
          sub={allPeriod ? '세 문항 평균 · 5점 만점' : undefined}
          detail={<KpiDetailItems items={SURVEY_QUESTIONS.slice(0, 2).map((q): [string, string] => [q.short, scoreText(questionAvg(curRows, q.k), '')])} />}
        />
        <KpiCard
          label={`${kpiLabel} 재이용·추천 의향`}
          value={scoreText(curRevisit)}
          cur={curRevisit}
          prev={prevOf(questionAvg(prevRows, 'revisit'))}
          cmpLabel={cmpLabel}
          sub={allPeriod ? '5점 만점' : undefined}
          detail={
            <KpiDetailItems
              items={[
                ['5점', (() => { const v = scoreShare(curRows, 'revisit', (s) => s === 5); return v == null ? '–' : pctLabel(v); })()],
                [`${SURVEY_LOW_SCORE}점 이하`, (() => { const v = scoreShare(curRows, 'revisit', (s) => s <= SURVEY_LOW_SCORE); return v == null ? '–' : pctLabel(v); })()],
              ]}
            />
          }
        />
        <KpiCard
          label={`${kpiLabel} 개선 의견`}
          value={`${fmt(curOpinionCount)}건`}
          cur={inPrev ? curOpinionCount : undefined}
          prev={inPrev ? prevOpinionCount : undefined}
          cmpLabel={cmpLabel}
          detail={
            <KpiDetailItems
              items={[
                ['의견 비율', curRows.length ? pctLabel(Math.round((curOpinionCount / curRows.length) * 1000) / 10) : '–'],
                [`${SURVEY_LOW_SCORE}점 이하 응답`, `${fmt(curRows.filter(isLowResponse).length)}건`],
              ]}
            />
          }
        />
      </KpiSection>

      <ViewNote>
        ※ 아이티켓 견적 신청서를 낸 고객이 설문 창에 남긴 응답 (5점 만점) · 응답률 = 응답 ÷ 아이티켓 견적 신청서 접수
        {firstDay ? ` · ${dotYm(firstDay.slice(0, 7))}부터 수집` : ''}
      </ViewNote>

      <ChartTableToggle value={mode} onChange={setMode} />

      <SurveyTrendCard
        title={allPeriod ? '연도별 설문 추이' : '월별 설문 추이'}
        labels={trendLabels}
        keys={trendKeys}
        rowsAt={rowsAt}
        quotesAt={quotesAt}
        partialLast={isOpenPeriod(trendKeys.at(-1))}
        viewMode={mode}
      />
      <SurveyScoreCard rows={curRows} periodLabel={kpiLabel} viewMode={mode} />
      <SurveyOpinionsCard opinions={curOpinions} opinionCount={curOpinionCount} periodLabel={kpiLabel} canRaw={canRaw} loading={rawPending} />
      <SurveyPeopleCard people={curPeople} responseCount={curRows.length} periodLabel={kpiLabel} canRaw={canRaw} loading={rawPending} />
      <SecSrc sources={SURVEY_SOURCES} />
    </View>
  );
};
