import React, { useEffect, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import type { DashboardData, SiteId } from '../types/dashboard';
import { useQuoteStats } from '../hooks/useQuoteStats';
import { siteQuotesOf } from '../analytics/utils/siteQuotes';
import { View } from '../components/common/View';
import { ViewHeader } from '../components/common/ViewHeader';
import { ViewNote } from '../components/common/Note';
import { TabBar, TabButton } from '../components/common/TabButton';
import { Button } from '../components/common/Button';
import { VIEW_TITLES } from '../utils/constants';
import { analyticsHref } from '../utils/route';
import { ymLabel } from '../utils/allPeriod';
import { EmptyState } from '../analytics/components/EmptyState';
import { ExportModal } from '../analytics/components/ExportModal';
import { LivePanel } from '../analytics/components/LivePanel';
import { MonthView } from '../analytics/components/MonthView';
import { PageAnalysisView } from '../analytics/components/PageAnalysisView';
import { PageDrawer } from '../analytics/components/PageDrawer';
import { YearView } from '../analytics/components/YearView';
import { MonthViewSkeleton } from '../analytics/components/DashboardSkeleton';
import { PageAnalysisSkeleton } from '../analytics/components/PageAnalysisSkeleton';
import { baseData, loadSitePayload, useDashboardData } from '../analytics/hooks/useDashboardData';
import { ANALYTICS_TABS, readAnalyticsRoute, type AnalyticsRoute } from '../analytics/utils/route';
import { VIEW_DESC, VIEW_TITLES as TAB_TITLES, yearDesc } from '../analytics/utils/views';
import type { ConvByKey, DashboardPayload, MetricKey, ShopTabKey } from '../analytics/types/analytics';

const TITLE = VIEW_TITLES.analytics;

interface AnalyticsViewProps {
  /** 보고 있는 사이트 — 아이티켓·온코어 GA4 속성을 따로 받는다 */
  site: SiteId;
  /** 기간 선택 바의 기준월 (YYYY-MM) */
  selectedMonth: string;
  /** 기간 선택 바의 연도 합계(월 '전체') — 켜지면 그 해 연간 요약을 보여 준다 */
  yearTotal: boolean;
  /** 화면 안에서 달을 고를 때 (연간 표의 달 누르기·URL 분석의 달 바꾸기) — 기간 선택 바도 그 달로 바뀐다 */
  onSelectMonth: (month: string) => void;
  /** 광고·견적 데이터 — 아이티켓의 견적 건수를 종합 요약과 같은 합산값(아이티켓·zbyhp·cadkorea·전화문의)으로 쓴다. 없으면 수집기 웹앱의 견적문의 시트 값 */
  adData?: DashboardData;
}

const NO_QUOTES = { quotes: [], quotesRaw: [], quotesExtra: [] };

/**
 * 화면별 통계 — 예전 analytics 대시보드(GA4 방문·유입·전환·페이지)를 탭으로 묶은 화면 (2026-12-02 합침).
 * 데이터는 itket-analytics 수집기 웹앱에서 사이트별로 받고(광고 데이터와 별개), 기간은 다른 메뉴와 같은 기간 선택 바를 쓴다.
 * 탭·URL 분석 검색어는 주소 파라미터(?tab=…&q=…)로 남는다 (analytics/utils/route).
 */
export const AnalyticsView: React.FC<AnalyticsViewProps> = ({ site, selectedMonth, yearTotal, onSelectMonth, adData }) => {
  const [state, setState] = useState<{ data?: DashboardPayload; error?: string }>({});
  const [tick, setTick] = useState(0);
  const [route, setRoute] = useState<AnalyticsRoute>(readAnalyticsRoute);

  useEffect(() => {
    let alive = true;
    setState({});
    loadSitePayload(site).then((res) => alive && setState(res));
    return () => {
      alive = false;
    };
  }, [site, tick]);

  // 뒤로·앞으로 가기로 주소의 탭이 바뀌면 따라간다
  useEffect(() => {
    const onPopState = () => setRoute(readAnalyticsRoute());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  /** 탭·검색어를 바꾸고 주소에 남긴다 — 탭을 옮기면 뒤로 가기로 돌아올 수 있게 기록을 남기고, 같은 탭 안의 검색어는 바꿔 쓴다 */
  const go = (next: AnalyticsRoute) => {
    const path = analyticsHref(site, next);
    if (window.location.pathname + window.location.search !== path) {
      if (next.tab !== route.tab) window.history.pushState(null, '', path);
      else window.history.replaceState(null, '', path);
    }
    setRoute(next);
    window.scrollTo({ top: 0 });
  };

  const tab = route.tab;
  const year = selectedMonth.slice(0, 4);
  const showYear = yearTotal && tab !== 'page';

  return (
    <View name="analytics" title={TITLE} className="view-analytics">
      <ViewHeader title={TITLE} description={showYear ? yearDesc(year) : VIEW_DESC[tab]} status={state.data ? 'live' : 'init'} />
      {state.data && <PeriodNote data={state.data} tab={tab} selectedMonth={selectedMonth} yearTotal={yearTotal} />}
      <TabBar className="analytics-tabs" id="analyticsTabs" role="group" aria-label="화면별 통계 보기">
        {ANALYTICS_TABS.map((t) => (
          <TabButton key={t} className="btn-analytics-tab" data-btn={`analytics-${t}`} active={tab === t} label={TAB_TITLES[t]} onClick={() => go({ tab: t, q: '' })} />
        ))}
      </TabBar>
      <LivePanel liveUrl={baseData(site).liveUrl} />
      <div id="analytics-content" className="analytics-content">
        {state.data ? (
          <AnalyticsBody
            key={site}
            site={site}
            initial={state.data}
            route={route}
            go={go}
            selectedMonth={selectedMonth}
            showYear={showYear}
            onSelectMonth={onSelectMonth}
            adData={adData}
          />
        ) : state.error ? (
          <EmptyState>
            데이터를 불러오지 못했습니다.{' '}
            <Button size="xs" onClick={() => setTick((n) => n + 1)}>
              다시 시도
            </Button>
          </EmptyState>
        ) : tab === 'page' ? (
          <PageAnalysisSkeleton />
        ) : (
          <MonthViewSkeleton tab={tab} hasEstimate={site === 'itket'} />
        )}
      </div>
    </View>
  );
};

/** 화면 위 '※ 기준' 줄 — GA4 집계 기준과 고른 기간의 마감 여부 */
const PeriodNote: React.FC<{ data: DashboardPayload; tab: AnalyticsRoute['tab']; selectedMonth: string; yearTotal: boolean }> = ({ data, tab, selectedMonth, yearTotal }) => {
  const keys = Object.keys(data.months).sort();
  const year = selectedMonth.slice(0, 4);
  let period: string | undefined;
  if (yearTotal && tab !== 'page') {
    const n = keys.filter((k) => k.startsWith(year)).length;
    period = n >= 12 ? `${year}년 12개월 전체 집계` : n ? `${year}년 ${n}개월 누적` : undefined;
  } else {
    const md = data.months[selectedMonth];
    const mm = +selectedMonth.slice(5);
    period = md ? (md.partial ? `${mm}월은 ${md.daily.length}일차까지 집계 · 전월 대비는 전월 한 달 전체와 비교` : `${mm}월 마감 완료`) : undefined;
  }
  return (
    <ViewNote>
      ※ GA4 기준{period ? ` · ${period}` : ''}
      {data.startMonth ? ` · ${ymLabel(data.startMonth)}부터 수집` : ''}
    </ViewNote>
  );
};

interface AnalyticsBodyProps {
  site: SiteId;
  initial: DashboardPayload;
  route: AnalyticsRoute;
  go: (next: AnalyticsRoute) => void;
  selectedMonth: string;
  showYear: boolean;
  onSelectMonth: (month: string) => void;
  adData?: DashboardData;
}

/** 받은 데이터로 탭 본문을 그린다 (당월·전월은 5분마다 새로 받는다) */
const AnalyticsBody: React.FC<AnalyticsBodyProps> = ({ site, initial, route, go, selectedMonth, showYear, onSelectMonth, adData }) => {
  const { data: gaData, keys, years, latestKey, godoQuotesLoading } = useDashboardData(initial);
  // 아이티켓 견적은 종합 요약·견적 상세와 같은 합산값으로 바꿔 끼운다 (2026-12-02 사용자 요청: itket·zbyhp·cadkorea 취합). 온코어는 견적 전환이 없다
  const useAdQuotes = site === 'itket' && !!adData && adData.quotes.length > 0;
  const stats = useQuoteStats(useAdQuotes && adData ? adData : NO_QUOTES);
  const data = useMemo(() => {
    if (!useAdQuotes || !adData) return gaData;
    // 자료가 있는 마지막 날 — 진행 중인 달의 전월 동기간 비교 기준 (App 의 진행 중인 달 비교와 같은 방식: 일별 광고비·견적 중 늦은 날)
    let asOf = '';
    for (const d of [...adData.spendDaily.map((r) => r.date), ...stats.quotesRaw.map((r) => r.date)]) {
      const day = (d || '').slice(0, 10);
      if (day > asOf) asOf = day;
    }
    return { ...gaData, godoQuotes: siteQuotesOf(stats.quotes, stats.quotesRaw, asOf) };
  }, [gaData, useAdQuotes, adData, stats]);
  const [chartMetric, setChartMetric] = useState<MetricKey>('activeUsers');
  const [annMetric, setAnnMetric] = useState<MetricKey>('sessions');
  const [shopTab, setShopTab] = useState<ShopTabKey>('goods');
  const [convBy, setConvBy] = useState<ConvByKey>('byMedium');
  const [exportOpen, setExportOpen] = useState(false);
  // 표의 페이지를 누르면 옆에서 여는 URL 분석 창
  const [drawerQuery, setDrawerQuery] = useState<string | null>(null);

  const year = selectedMonth.slice(0, 4);
  const hasMonth = !!data.months[selectedMonth];
  // URL 분석은 고른 달에 수집본이 없으면 최신 달로 본다
  const pageM = hasMonth ? selectedMonth : latestKey;
  const sel = showYear ? year : selectedMonth;

  const body = (() => {
    if (route.tab === 'page') {
      return (
        <PageAnalysisView
          siteUrl={data.siteUrl}
          pageQ={route.q}
          pageM={pageM}
          keys={keys}
          months={data.months}
          names={data.names}
          liveUrl={data.liveUrl}
          onOpenPage={(q, m) => {
            setDrawerQuery(null);
            go({ tab: 'page', q: (q ?? '').trim() });
            if (m && m !== selectedMonth) onSelectMonth(m);
          }}
          onChangeMonthOnly={onSelectMonth}
          onBackToDashboard={() => go({ tab: 'overview', q: '' })}
        />
      );
    }
    if (!keys.length) return <EmptyState>아직 수집된 GA4 데이터가 없습니다.</EmptyState>;
    if (showYear) {
      if (!keys.some((k) => k.startsWith(year))) return <EmptyState>{year}년은 GA4 수집 전입니다 ({ymLabel(keys[0])}부터 수집).</EmptyState>;
      return (
        <YearView
          siteUrl={data.siteUrl}
          year={year}
          months={data.months}
          godoSignups={data.godoSignups}
          godoQuotes={data.godoQuotes}
          annMetric={annMetric}
          onChangeAnnMetric={setAnnMetric}
          onSelectMonth={onSelectMonth}
        />
      );
    }
    if (!hasMonth) {
      return (
        <EmptyState>
          {selectedMonth < keys[0] ? `${ymLabel(selectedMonth)}은 GA4 수집 전입니다 (${ymLabel(keys[0])}부터 수집).` : `${ymLabel(selectedMonth)} GA4 수집본이 아직 없습니다.`}
        </EmptyState>
      );
    }
    return (
      <MonthView
        site={site}
        siteUrl={data.siteUrl}
        monthKey={selectedMonth}
        months={data.months}
        names={data.names}
        internal={data.internal}
        godoSignups={data.godoSignups}
        godoQuotes={data.godoQuotes}
        godoQuotesLoading={godoQuotesLoading}
        currentTab={route.tab as 'overview' | 'conversion' | 'content'}
        chartMetric={chartMetric}
        shopTab={shopTab}
        convBy={convBy}
        onChangeChartMetric={setChartMetric}
        onChangeShopTab={setShopTab}
        onChangeConvBy={setConvBy}
        onOpenPage={setDrawerQuery}
        onOpenTab={(t) => go({ tab: t, q: '' })}
      />
    );
  })();

  return (
    <>
      {keys.length > 0 && (
        <div className="analytics-tools">
          <Button size="xs" className="btn-analytics-export" data-btn="analytics-export" onClick={() => setExportOpen(true)}>
            <Download size="0.875rem" aria-hidden="true" />
            엑셀 내보내기
          </Button>
        </div>
      )}
      {body}
      <ExportModal isOpen={exportOpen} onClose={() => setExportOpen(false)} data={data} currentSel={sel} keys={keys} years={years} />
      <PageDrawer
        isOpen={!!drawerQuery}
        onClose={() => setDrawerQuery(null)}
        pageQ={drawerQuery || ''}
        pageM={selectedMonth}
        keys={keys}
        months={data.months}
        names={data.names}
        liveUrl={data.liveUrl}
        onOpenFullPage={(q, m) => {
          setDrawerQuery(null);
          go({ tab: 'page', q });
          if (m && m !== selectedMonth) onSelectMonth(m);
        }}
      />
    </>
  );
};
