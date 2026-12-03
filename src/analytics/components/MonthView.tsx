import type {
  ConvByKey,
  GodomallQuotes,
  GodomallSignups,
  InternalFilterConfig,
  MetricKey,
  MonthData,
  NamesMap,
  ContentTabKey,
  SiteId,
  SiteVisitors,
  ViewTab,
} from '../types/analytics';
import { k2v, lastCollectedDay, lateStartDay, METRICS, okCmp, prevKey, samePeriodOf, suspOf, tracksEstimate } from '../utils/metrics';
import { CardChartTableTabs } from '../../components/common/SegmentedControl';
import { useChartTableMode } from '../../hooks/useChartTableMode';
import { InsightPanel } from '../../components/common/InsightPanel';
import { gaInsights, INSIGHT_FOOT_GA } from '../../utils/insights';
import { DailyChart } from './BarChart';
import { DailyTable } from './DailyTable';
import { Card } from './Card';
import { ConversionSection } from './ConversionSection';
import { MonthViewSkeleton } from './DashboardSkeleton';
import { InternalFilterNote } from './InternalFilterNote';
import { MonthKpiCards } from './MonthKpiCards';
import { InKpiSlot } from './KpiSlot';
import { Notice } from '../../components/common/Notice';
import { PopularPagesCard } from './PopularPagesCard';
import { SegmentedControl } from './SegmentedControl';
import { Search } from 'lucide-react';
import { Button } from '../../components/common/Button';
import { ShopCard } from './ShopCard';
import { Tag } from './Tag';
import { WhyCard } from './WhyCard';
import { SourceNotice, storeSource, type SourceLinkItem } from './SourceNotice';

/** 페이지·상품 탭의 표 고르기 — 표를 하나씩만 보여 화면을 짧게 */
const CONTENT_TABS: Array<[ContentTabKey, string]> = [
  ['pages', '인기 페이지'],
  ['goods', '인기 상품'],
  ['categories', '인기 카테고리'],
  ['boards', '인기 게시판'],
];

const monthSources = (siteUrl: string): SourceLinkItem[] => [
  { label: 'Google Analytics 4 API', href: 'https://analytics.google.com/' },
  storeSource(siteUrl),
  { label: '방문자·세션·PV·체류시간 및 전환(견적·가입·주문) 집계' },
];

interface MonthViewProps {
  /** 보고 있는 사이트 (KPI 카드 링크 주소) */
  site: SiteId;
  /** 보고 있는 사이트의 쇼핑몰 주소 (출처 줄) */
  siteUrl: string;
  monthKey: string;
  months: Record<string, MonthData>;
  names: NamesMap;
  internal: InternalFilterConfig;
  godoSignups?: GodomallSignups | null;
  godoQuotes?: GodomallQuotes | null;
  godoQuotesLoading?: boolean;
  /** 다른 쇼핑몰(zbyhp·cadkorea) 방문자 — KPI 카드의 사이트별 줄 */
  siteVisitors?: SiteVisitors | null;
  currentTab: 'overview' | 'conversion' | 'content' | 'live';
  chartMetric: MetricKey;
  contentTab: ContentTabKey;
  convBy: ConvByKey;
  onChangeChartMetric: (m: MetricKey) => void;
  onChangeContentTab: (tab: ContentTabKey) => void;
  onChangeConvBy: (by: ConvByKey) => void;
  onOpenPage: (query: string) => void;
  /** KPI 카드를 누르면 열 화면 */
  onOpenTab: (tab: ViewTab) => void;
}

export function MonthView({
  site,
  siteUrl,
  monthKey,
  months,
  names,
  internal,
  godoSignups,
  godoQuotes,
  godoQuotesLoading,
  siteVisitors,
  currentTab,
  chartMetric,
  contentTab,
  convBy,
  onChangeChartMetric,
  onChangeContentTab,
  onChangeConvBy,
  onOpenPage,
  onOpenTab,
}: MonthViewProps) {
  // 화면별 통계는 표를 먼저 보여 주고 그래프는 전환으로 (2026-12-02 사용자 요청)
  const [dailyMode, setDailyMode] = useChartTableMode('table');
  const m = months[monthKey];
  if (!m) {
    return <MonthViewSkeleton tab={currentTab} hasEstimate={tracksEstimate(Object.values(months))} />;
  }

  // 이 달이나 비교할 달의 GA4 수집이 중간에 시작됐으면 비교하지 않는다 (빈 날이 섞여 증감이 부풀려짐)
  const startDay = lateStartDay(months, monthKey);
  const prevK = prevKey(monthKey);
  const prevStartDay = lateStartDay(months, prevK);
  const prevFull = startDay ? undefined : okCmp(months, prevK);
  // 진행 중인 달은 전월 1일~같은 날짜와 비교한다 (2026-11-19 사용자 결정, 메인 화면과 같음 — 전월 전체와 비교하면 늘 크게 떨어져 보임)
  const cmpDay = m.partial ? lastCollectedDay(m) || null : null;
  const prev = prevFull && cmpDay ? samePeriodOf(prevFull, cmpDay) : prevFull;
  const cmpLabel = cmpDay ? '전월 동기간' : '전월';

  const series = m.daily.map((r) => k2v(r, m));
  const sp = suspOf(m);

  return (
    <>
      <InternalFilterNote internal={internal} monthKey={monthKey} />

      {(startDay > 0 || prevStartDay > 0) && (
        <Notice tone="warn" className="flex-note">
          <Tag tone="warn">수집 시작</Tag>
          <span>
            {startDay > 0 ? (
              <>
                이 달은 GA4 수집이 <b>{+monthKey.slice(5)}월 {startDay}일부터</b>라 1~{startDay - 1}일 방문 기록이 없습니다. 전월·전년 비교는 하지 않습니다.
              </>
            ) : (
              <>
                전월({+prevK.slice(5)}월)은 GA4 수집이 <b>{prevStartDay}일부터</b>라 전월과는 비교하지 않습니다.
              </>
            )}
          </span>
        </Notice>
      )}

      {/* KPI·AI 요약은 탭(GA4 요약·전환 분석·페이지·상품)을 바꿔도 그대로 둔다 (2026-12-03 사용자 요청) — 화면 머리말 아래 자리로 함께 (KpiSlot) */}
      <InKpiSlot>
        <MonthKpiCards
          site={site}
          monthData={m}
          prevMonthData={prev}
          cmpLabel={cmpLabel}
          onOpenTab={onOpenTab}
          siteVisitors={siteVisitors}
          godoSignups={godoSignups}
          prevKey={prevK}
          cmpDay={cmpDay}
        />

        {/* KPI 아래 자동 인사이트 — 다른 화면과 같은 흐름 (KPI → 인사이트 → 추이) */}
        <InsightPanel
          name="analytics"
          aiPage="화면별 통계 (GA4 방문)"
          aiClosed={!m.partial}
          items={gaInsights(m, prev, cmpLabel)}
          basis={`${monthKey.slice(0, 4)}년 ${+monthKey.slice(5)}월${m.partial ? ' (진행 중)' : ''} · ${prev ? `${cmpLabel} 대비` : '비교 없음'}`}
          foot={INSIGHT_FOOT_GA}
        />
      </InKpiSlot>

      {/* 1. 종합 요약 (overview): 일별 추이 차트 + 분석 각주 */}
      {currentTab === 'overview' && (
        <>
          <Card
            className="card-daily-chart"
            id="sectionDailyChart"
            labelledBy="headingDailyChart"
          >
            <h2 id="headingDailyChart">
              <span>일별 추이</span>
              <span className="chart-tools">
                {/* 지표 고르기는 그래프에만 — 표는 다섯 지표를 한 번에 보여 준다 */}
                {dailyMode === 'chart' && (
                  <SegmentedControl
                    items={METRICS}
                    value={chartMetric}
                    onChange={onChangeChartMetric}
                  />
                )}
                <CardChartTableTabs id="seg-daily-mode" value={dailyMode} onChange={setDailyMode} />
              </span>
            </h2>
            {dailyMode === 'chart' ? (
              <DailyChart
                vals={series.map((r) => r[chartMetric])}
                dates={m.daily.map((r) => r.date)}
                unit={chartMetric === 'signups' ? '건' : ''}
              />
            ) : (
              <DailyTable
                dates={m.daily.map((r) => r.date)}
                columns={METRICS.map(([key, label]) => ({
                  key,
                  label,
                  vals: series.map((r) => r[key]),
                  unit: key === 'signups' ? '건' : undefined,
                }))}
                footBasis="산출 근거: GA4 일별 값 · 합계는 날짜별 값을 더한 값이라 세션·페이지뷰가 위 월 KPI(월 전체 집계)와 조금 다를 수 있음 · 회원가입은 가입 완료 화면 기준"
                footUnit="명·회·건"
              />
            )}
          </Card>

          <WhyCard />
        </>
      )}

      {/* 2. 전환 분석 (conversion): 견적/가입/주문 3대 전환 통합 분석 표 */}
      {currentTab === 'conversion' && (
        <ConversionSection
          monthData={m}
          names={names}
          multiSiteNote={!!(godoQuotes || godoSignups)}
          convBy={convBy}
          onChangeConvBy={onChangeConvBy}
          onOpenPage={onOpenPage}
        />
      )}

      {/* 3. 페이지 · 상품 (content): 인기 페이지 TOP 15 또는 고도몰 상품/카테고리/게시판 — 카드 하나에서 골라 본다 */}
      {currentTab === 'content' && (() => {
        // 표 고르기 + URL 분석 서랍 열기 (2026-12-03 URL 분석 탭을 없애고 여기서 연다)
        const contentSwitch = (
          <div className="chart-tools">
            <SegmentedControl items={CONTENT_TABS} value={contentTab} onChange={onChangeContentTab} ariaLabel="볼 표" />
            <Button size="sm" icon={Search} onClick={() => onOpenPage('')}>
              URL 분석
            </Button>
          </div>
        );
        // 전월 대비 — 페이지·항목별 값은 달 합계라 진행 중인 달은 전월 같은 날짜까지로 자를 수 없어 마감된 달만 비교한다
        const prevClosed = m.partial ? undefined : prevFull;
        return contentTab === 'pages' ? (
          <PopularPagesCard
            pages={m.pages}
            totalViews={m.total.screenPageViews}
            susp={sp}
            names={names}
            onOpenPage={onOpenPage}
            actions={contentSwitch}
            prevPages={prevClosed?.pages}
          />
        ) : (
          <ShopCard
            monthData={m}
            names={names}
            shopTab={contentTab}
            onOpenPage={onOpenPage}
            actions={contentSwitch}
            prevMonth={prevClosed}
          />
        );
      })()}

      {/* 실시간 접속 탭은 KPI·AI 요약 아래 실시간 상자만 (본문은 AnalyticsView) — GA4 월 집계 출처는 뺀다 */}
      {currentTab !== 'live' && <SourceNotice sources={monthSources(siteUrl)} />}
    </>
  );
}
