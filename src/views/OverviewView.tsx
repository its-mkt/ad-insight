import React from 'react';
import type { CategoryMap, DashboardData, QuoteRawRow, QuoteRow, SpendRow, SyncStatus } from '../types/dashboard';
import {
  rowsByPeriod,
  buildCategoryBarItems,
  buildSourceShareData,
  catSum,
  fmt,
  fmtWon,
  mLabel,
  prevM,
  withSourceCompare,
  sumBy,
  THIS_M,
  ym,
  isOpenPeriod,
} from '../utils/format';
import { SOURCE_LINKS } from '../utils/constants';
import { useQuoteStats } from '../hooks/useQuoteStats';
import { CompareLegend } from '../components/common/Legend';
import { activeMonthsOf, cmpCaptionOf, type DayPeriod, type MonthToDateCompare } from '../utils/dayRange';
import { View } from '../components/common/View';
import { Muted, PendingTag } from '../components/common/Muted';
import { ViewNote } from '../components/common/Note';
import { ViewHeader, SecSrc, type SourceLinkItem } from '../components/common/ViewHeader';
import { KpiCard, KpiDetailItems, KpiPlaceholder, KpiSection, QuoteSalesValue } from '../components/charts/KpiCard';
import { originGroupCounts } from '../utils/quoteOrigin';
import { colTip } from '../utils/columnTips';
import { GODOMALL_ORDERS, salesInMonths, salesInRange } from '../data/godomallOrders';
import { MultiChart } from '../components/charts/MultiChart';
import { ChartTableToggle } from '../components/common/SegmentedControl';
import { useChartTableMode } from '../hooks/useChartTableMode';
import { TrendTable } from '../components/quotes/TrendTable';
import { CategoryBarChart } from '../components/charts/CategoryBarChart';
import { SourceBarChart } from '../components/charts/SourceBarChart';
import { categoryKeyScope, formatSourceScope } from '../utils/search';
import { TabBar, TabButton } from '../components/common/TabButton';
import { MoreButton } from '../components/common/MoreButton';
import { ViewLink } from '../components/common/ViewLink';
import { TopKeywordsCard } from '../components/overview/TopKeywordsCard';
import { SurveySummaryCard } from '../components/overview/SurveySummaryCard';
import { DeviceShareCard } from '../components/overview/DeviceShareCard';
import { NewsletterSummaryCard } from '../components/overview/NewsletterSummaryCard';
import { SUMMARY_LIMIT } from '../components/overview/limits';
import { todayKey } from '../utils/guestCutoff';
import { Card } from '../components/common/Card';
import { cmpLabelOf, dotYm, firstMonth, inMonths, monthsAfter, monthsUpTo, periodStartsOf, sameMonthsLastYear, yearRangeLabel, yearsOf } from '../utils/allPeriod';
import { quoteSeriesOf, spendSeriesOf } from '../utils/chartSeries';
import { cpaInMonths, cpaSince } from '../utils/cpa';
import { cat1Stats, categoryInsights, keywordInsights, summaryInsight, INSIGHT_FOOT_CAT_KW, type InsightTotals } from '../utils/insights';
import { InsightPanel } from '../components/common/InsightPanel';
import { isClosedAiPeriod } from '../utils/aiFacts';
import { SkelKpi } from '../components/common/SkeletonView';
import { overallAvg, scoreText, surveyWindowsOf } from '../utils/surveyStats';
import { snapshotOf, sumOf } from '../utils/stibeeStats';
import { useAsyncData } from '../hooks/useAsyncData';
import { loadSitePayload } from '../analytics/hooks/useDashboardData';
import { visitorsIn } from '../utils/ga4Visitors';
import { ga4ConvRateOf, ga4VisitorsOf } from '../utils/ga4Source';
import { useUrlTab } from '../hooks/useUrlTab';

interface OverviewViewProps {
  data: DashboardData;
  categoryMap: CategoryMap;
  status: SyncStatus;
  selectedMonth?: string;
  /** 기간 선택이 '전체' */
  allPeriod?: boolean;
  /** 월 선택이 '전체' — selectedMonth 는 그 연도의 마지막 달이다 */
  yearTotal?: boolean;
  /** 카테고리·유입 매체 이름을 눌렀을 때 그 이름으로 검색 결과를 연다 (검색어 문자열을 넘긴다) */
  onSearchName?: (query: string) => void;
  /** 일·기간 보기에서도 월별 추이 차트·표는 이 원본 월 데이터로 그린다 */
  monthly?: DashboardData;
  /** 일·기간 보기일 때 기간 문구·일수 (월 단위 보기면 없음) */
  period?: DayPeriod;
  /** 진행 중인 달 보기의 비교 기준 — 주면 증감을 전월 동기간(전월 1일~같은 날짜)과 비교한 것으로 표기한다 */
  compare?: MonthToDateCompare;
  /** 연도 합계의 진행 중인 달을 작년 같은 날짜까지로 자르지 못해 전년 비교를 숨긴다 (useDayPeriodData) */
  noYearCompare?: boolean;
  /** 보여 줄 수 있는 마지막 날 (뷰어는 어제) — 설문 비교 범위를 이 날짜까지로 자른다 */
  lastDay: string;
  /** 최신 자료를 받는 중 (캐시엔 스티비 값이 없을 수 있음) — 구독자 칸에 자리표시 */
  pending?: boolean;
}

const OVERVIEW_SOURCES: SourceLinkItem[] = [
  SOURCE_LINKS.googleAds,
  SOURCE_LINKS.naverSearchAd,
  SOURCE_LINKS.masterSheet,
  { label: '1시간 자동 동기화' },
];

/** KPI 아래 탭 — 메뉴마다 두지 않고 주제 셋으로 묶어 화면별 요약을 보인다 (2026-12-16 사용자 결정). 자세한 값은 카드의 "자세히" 로 */
type OverviewTab = 'ad' | 'quote' | 'sales';
const OVERVIEW_TABS: { id: OverviewTab; label: string }[] = [
  { id: 'ad', label: '광고' },
  { id: 'quote', label: '견적 · 설문' },
  { id: 'sales', label: '판매 · 방문' },
];
const OVERVIEW_TAB_IDS = OVERVIEW_TABS.map((t) => t.id);

/** 휴대폰 배치에서 접었을 때 보이지 않는 KPI 수 — 8장 중 핵심 4장(광고비·견적/판매·CPA·방문자)만 보인다. 고르는 자리는 _components.scss 의 .kpi-folded */
const KPI_FOLDED_COUNT = 4;

export const OverviewView: React.FC<OverviewViewProps> = ({
  data,
  categoryMap,
  status,
  selectedMonth,
  allPeriod = false,
  yearTotal = false,
  onSearchName,
  monthly,
  period,
  compare,
  noYearCompare = false,
  lastDay,
  pending = false,
}) => {
  // 견적은 건수·CPA 모두 아이티켓에 다른 사이트(zbyhp·cadkorea)·전화문의를 더한 값으로 센다 (2026-11-06 사용자 결정)
  const stats = useQuoteStats(data);
  const trendStats = useQuoteStats(monthly ?? data);
  const hasSpend = data.spend.length > 0;
  const hasQuotes = data.quotes.length > 0;
  const [tab, goTab] = useUrlTab(OVERVIEW_TAB_IDS);
  // 유입 매체 1위 카드의 방문자 수 — 유입 · 전환 화면과 같은 GA4 달별 값 (받지 못하면 빈 값)
  const ga4Months = useAsyncData(() => loadSitePayload(data.site ?? 'itket').then((r) => r.data?.months ?? {}), [data.site]);
  // 휴대폰에서만 핵심 4장 외의 KPI 를 접어 둔다 (2026-12-22 사용자 결정) — 휴대폰 배치(768px 이하)보다 넓으면 늘 모두 보인다
  const [kpiOpen, setKpiOpen] = React.useState(false);
  const [trendMode, setTrendMode] = useChartTableMode('table'); // 처음 보기는 표 (2026-12-09 사용자 결정)

  if (!hasSpend && !hasQuotes) {
    return (
      <View name="overview" title="종합 요약">
        <ViewHeader
          title="종합 요약"
          description="광고비 집행 현황과 견적 유입 성과를 한눈에 파악하는 통합 대시보드"
          status={status}
        />
        <KpiSection id="kpiOverview">
          <KpiPlaceholder label="데이터 상태" value="연결 대기" message="상단 [연결 설정]을 완료해 주세요." />
        </KpiSection>
        <SecSrc sources={OVERVIEW_SOURCES} />
      </View>
    );
  }

  const allMonths = [
    ...new Set([...data.spend.map((r) => r.month), ...stats.quotes.map((r) => r.month)]),
  ]
    .filter(Boolean)
    .sort();
  const curM =
    (selectedMonth && allMonths.includes(selectedMonth) ? selectedMonth : undefined) ||
    selectedMonth ||
    allMonths.filter((m) => m <= THIS_M).pop() ||
    allMonths[allMonths.length - 1] ||
    THIS_M;
  const pv = prevM(curM);
  const curCaption = period ? period.label : mLabel(curM);
  const pvCaption = period ? period.cmpLabel : compare ? compare.cmpLabel : mLabel(pv);
  const cmp = cmpCaptionOf(period, compare);
  const yr = curM.slice(0, 4);
  const mm = +curM.slice(5, 7);
  const months = monthsUpTo(curM);
  // 월별 표는 기준월 뒤 남은 달(그해 12월까지)도 `–` 열로 (2026-12-04 사용자 요청, 그래프는 그대로)
  const restLabels = allPeriod ? [] : monthsAfter(curM).map(mLabel);

  const atSpend = (mo: string) => data.spend.filter((r) => r.month === mo);
  const totSpend = (mo: string) => sumBy(atSpend(mo), (r) => r.cost);

  // 광고비 카드 하단: 매체별 breakdown. 그 매체의 마지막 수집 달보다 뒤인 기간은 0원이 아니라 미수집으로 보여 준다
  const lastSpendMonth = (media: string) =>
    data.spend.reduce((last, r) => (r.media === media && r.month > last ? r.month : last), '');
  const spendMediaDetail = (rows: SpendRow[]) => {
    if (!rows.length) return <KpiDetailItems items={[['네이버', '0원'], ['구글', '0원']]} />;
    const newest = rows.reduce((last, r) => (r.month > last ? r.month : last), '');
    const amountOf = (media: string): string => {
      const list = rows.filter((r) => r.media === media);
      return !list.length && newest > lastSpendMonth(media) ? '미수집' : fmtWon(sumBy(list, (r) => r.cost));
    };
    const items: [string, string][] = [
      ['네이버', amountOf('Naver')],
      ['구글', amountOf('Google')],
    ];
    if (rows.some((r) => r.media === 'Meta')) items.push(['메타', amountOf('Meta')]);
    return <KpiDetailItems items={items} />;
  };
  const curSpendTot = totSpend(curM);
  const pvSpendTot = totSpend(pv);

  const totQuotes = (rows: QuoteRow[], mo: string) => sumBy(rows.filter((r) => r.month === mo), (r) => r.count);
  const curQuotesTot = totQuotes(stats.quotes, curM);
  const pvQuotesTot = totQuotes(stats.quotes, pv);

  const curAdQuotes = totQuotes(stats.quotes, curM);
  const pvAdQuotes = totQuotes(stats.quotes, pv);
  // CPA 는 광고비와 견적이 모두 있는 달(cpaFrom)부터만 계산한다 — 견적 현황 화면과 같은 기준
  const starts = periodStartsOf(data);
  const curCpa = curM >= starts.cpaFrom && curAdQuotes > 0 ? curSpendTot / curAdQuotes : 0;
  const pvCpa = pv >= starts.cpaFrom && pvAdQuotes > 0 ? pvSpendTot / pvAdQuotes : 0;

  const ytdSpend = sumBy(
    data.spend.filter((r) => r.month >= ym(yr, 1) && r.month <= curM),
    (r) => r.cost
  );
  const lastYrSpend = sumBy(
    data.spend.filter((r) => r.month >= ym(+yr - 1, 1) && r.month <= ym(+yr - 1, mm)),
    (r) => r.cost
  );

  // 전체 기간: 데이터가 있는 연도별로 합산한다. CPA 는 광고비와 견적이 모두 있는 달부터만 계산한다
  // 합계가 다른 사이트·전화문의까지 포함하므로 시작 달도 같은 데이터에서 구한다 (starts.quotes 는 아이티켓만)
  const quotesFrom = firstMonth(stats.quotes.map((r) => r.month));
  const spendYears = yearsOf(data.spend.map((r) => r.month));
  const quoteYears = yearsOf(stats.quotes.map((r) => r.month));
  const allSpend = sumBy(data.spend, (r) => r.cost);
  const allQuotes = sumBy(stats.quotes, (r) => r.count);
  const { spend: cpaSpend, cpa: allCpa } = cpaSince(data.spend, stats.quotes, starts.cpaFrom);

  // 연도 합계: 1월~선택 연도 최신 달을 전년 같은 달들과 비교한다. CPA 는 전체 기간과 같은 기준으로 계산한다
  const lastYrMonths = sameMonthsLastYear(months);
  // 진행 중인 달을 작년 같은 날짜까지로 자르지 못하면 전년 비교를 숨긴다 (2026-12-04 사용자 결정)
  const hideYearCmp = yearTotal && noYearCompare;
  // 월별 표에서 기간 바로 고른 달의 열 번호 (months 는 1월~기준월)
  const activeColumns = activeMonthsOf({ allPeriod, yearTotal, period, curM }).map((m) => months.indexOf(m)).filter((i) => i >= 0);
  const yearCmp = hideYearCmp ? undefined : '전년 동기';
  // 휴대폰 KPI 목록은 비교 기준을 줄마다 적지 않고 아래에 한 번만 보인다 — 기준이 다른 칸은 kpi-cmp-own 으로 그 칸에 남긴다
  const kpiCmp = allPeriod ? undefined : yearTotal ? yearCmp : cmp;
  const kpiNote = [!allPeriod && !period && curM === THIS_M && '진행 중', kpiCmp && `증감은 ${kpiCmp} 대비`].filter(Boolean).join(' · ');
  const yearLabel = yearRangeLabel(curM);
  const quotesIn = (list: string[]) => sumBy(stats.quotes.filter(inMonths(list)), (r) => r.count);
  const cpaIn = (list: string[]) => cpaInMonths(data.spend, stats.quotes, list, starts.cpaFrom);
  const ytdQuotes = quotesIn(months);
  const ytdCpa = cpaIn(months);
  const ytdValidMonths = months.filter((mo) => mo >= starts.cpaFrom);
  const ytdCpaSpend = sumBy(data.spend.filter(inMonths(ytdValidMonths)), (r) => r.cost);

  // 견적 카드에 함께 보여 줄 고도몰 판매 건수 (판매 현황와 같은 결제완료 기준). 수집 범위 밖의 달은 '–'
  // 일·기간을 고르면 견적도 그 기간만 세므로 판매도 일별 값으로 센다
  const curSales = period ? salesInRange(period.range.from, period.range.to) : salesInMonths([curM]);
  const ytdSales = salesInMonths(months);
  // 전체 누적은 견적과 같은 시작 달부터 센다
  const allSales = salesInMonths(Object.keys(GODOMALL_ORDERS).filter((mo) => mo >= quotesFrom));

  // 사이트별 견적 건수 breakdown — quotesExtra(어드민)가 있을 때만 의미 있다
  const siteBreak = (rows: QuoteRawRow[]): React.ReactNode => <KpiDetailItems items={originGroupCounts(rows, data.site)} />;
  const curSiteDetail = siteBreak(stats.quotesRaw.filter((r) => r.date?.slice(0, 7) === curM));
  const ytdSiteDetail = siteBreak(stats.quotesRaw.filter((r) => r.date?.slice(0, 4) === yr && r.date.slice(0, 7) <= curM)); // 1~기준월만
  const allSiteDetail = siteBreak(stats.quotesRaw);

  const spendAxis = allPeriod ? spendYears : months;
  const spendAt = rowsByPeriod((monthly ?? data).spend);
  const spendSeries = spendSeriesOf(spendAt, spendAxis);

  // 견적 추이: 올해 건수 상위 6개 1차 카테고리 + 그 외 (2차는 1차에 합산)
  const yrQuoteRows = allPeriod ? trendStats.quotes : trendStats.quotes.filter((r) => r.month >= ym(+yr, 1) && r.month <= curM);
  const quoteAxis = allPeriod ? quoteYears : months;
  const quoteSeries = quoteSeriesOf(yrQuoteRows, quoteAxis);

  // 카테고리별 소진 vs 견적 (새 카테고리 기준, 견적 비례 배분 적용)
  const catsMap = (mo: string) => catSum(categoryMap, atSpend(mo), (r) => r.cost);
  const spendIn = (list: string[]) => catSum(categoryMap, data.spend.filter(inMonths(list)), (r) => r.cost);
  const catSpendCur = allPeriod ? catSum(categoryMap, data.spend, (r) => r.cost) : yearTotal ? spendIn(months) : catsMap(curM);

  // 광고전환·평균 CPC KPI — 키워드·소재 화면의 기본 보기(전체 매체 · 검색광고 SA)와 같은 기준이라 눌러서 가면 같은 숫자가 보인다
  const convOf = (pred: (mo: string) => boolean) => {
    const rows = data.spend.filter((r) => r.type === 'SA' && pred(r.month));
    const conv = sumBy(rows, (r) => r.conv);
    const cpcOf = (list: SpendRow[]) => {
      const clk = sumBy(list, (r) => r.clk);
      return clk > 0 ? Math.round(sumBy(list, (r) => r.cost) / clk) : 0;
    };
    return {
      cpc: cpcOf(rows),
      cpcNaver: cpcOf(rows.filter((r) => r.media === 'Naver')),
      cpcGoogle: cpcOf(rows.filter((r) => r.media === 'Google')),
      has: rows.length > 0,
      conv,
    };
  };
  const convCur = convOf(allPeriod ? () => true : yearTotal ? (mo) => months.includes(mo) : (mo) => mo === curM);
  const convPv = allPeriod ? null : convOf(yearTotal ? (mo) => lastYrMonths.includes(mo) : (mo) => mo === pv);
  /** CPA 카드 보조 줄 — 견적 건수는 옆 카드에 있어 광고전환을 보인다 (2026-12-16 사용자 결정). CPA 를 내는 달만 센다 */
  const cpaDetail = (spend: number, pred: (mo: string) => boolean) => {
    const c = convOf((mo) => mo >= starts.cpaFrom && pred(mo));
    return <KpiDetailItems items={[['광고비', fmtWon(spend)], ['광고전환', c.has ? `${fmt(c.conv)}건` : '–']]} />;
  };

  // 사이트 방문자 — 유입 · 전환 화면의 방문자 KPI 와 같은 일별 방문자 합 (GA4, 달별 값을 받는 동안은 자리표시)
  const visitors = visitorsIn(ga4Months ?? {}, {
    months: allPeriod ? Object.keys(ga4Months ?? {}) : yearTotal ? months : [curM],
    prevMonths: allPeriod || hideYearCmp ? undefined : yearTotal ? lastYrMonths : [pv],
    range: period?.range,
    prevRange: period?.prevRange,
  });
  const visitorCard = !ga4Months ? (
    <SkelKpi />
  ) : (
    <KpiCard
      to="analytics"
      label={<span data-tip="날마다 사이트에 들어온 사람 수를 더한 값입니다 (GA4 기준). 같은 사람이 다른 날 또 오면 다시 셉니다" data-tip-desc="">{allPeriod ? '전체' : yearTotal ? yearLabel : curCaption} 사이트 방문자</span>}
      value={visitors.cur !== null ? `${fmt(visitors.cur)}명` : '–'}
      cur={visitors.prev !== null ? visitors.cur : null}
      prev={visitors.prev}
      cmpLabel={visitors.prev !== null ? (yearTotal ? yearCmp : cmp) : undefined}
      sub={visitors.days ? `GA4 수집 ${fmt(visitors.days)}일 기준` : undefined}
      detail={<KpiDetailItems items={[['일평균', visitors.cur !== null ? `${fmt(Math.round(visitors.cur / visitors.days))}명` : '–']]} />}
    />
  );

  /** 평균 CPC — 광고전환과 같은 검색광고(SA) 기준 (키워드·소재 화면의 CPC 와 같은 값) */
  const wonText = (v: number) => (v ? `${fmt(v)}원` : '–');
  const cpcCard = (label: string, cmpLabel?: string) => (
    <KpiCard
      to="keywords"
      label={<span data-tip={colTip('평균 CPC')} data-tip-desc="">{label}</span>}
      value={wonText(convCur.cpc)}
      cur={cmpLabel ? convCur.cpc || null : null}
      prev={cmpLabel ? convPv?.cpc || null : null}
      cmpLabel={cmpLabel}
      sub="검색광고(SA) 기준"
      detail={<KpiDetailItems items={[['네이버', wonText(convCur.cpcNaver)], ['구글', wonText(convCur.cpcGoogle)]]} />}
    />
  );

  const fullList = buildCategoryBarItems(
    catSpendCur,
    allPeriod ? {} : yearTotal ? spendIn(lastYrMonths) : catsMap(pv),
    () => 0,
    false,
    Infinity
  );

  const list = fullList.slice(0, SUMMARY_LIMIT);

  // 유입 매체 비중
  // 월별: 선택한 달 vs 전월 / 연간: 1~선택월 vs 전년 동기 / 전체 기간: 비교 없음
  const srcRaw = stats.quotesRaw || [];
  const srcCompareLabel = hideYearCmp ? undefined : cmpLabelOf({ allPeriod, yearTotal, period: period ?? compare });
  const srcCur = allPeriod
    ? buildSourceShareData(srcRaw, '', stats.quotes)
    : yearTotal
      ? buildSourceShareData(srcRaw, yr, stats.quotes, curM)
      : buildSourceShareData(srcRaw, curM, stats.quotes, curM);
  const srcPrev = allPeriod || hideYearCmp
    ? undefined
    : yearTotal
      ? buildSourceShareData(srcRaw, String(+yr - 1), stats.quotes, ym(String(+yr - 1), mm))
      : buildSourceShareData(srcRaw, pv, stats.quotes, pv);
  // 비교 기간에 유입 경로 기록이 하나도 없으면(기록 시작 전) 0% 와 비교하지 않고 비교를 숨긴다 — 긴 기간의 직전 기간 등
  const srcHasPrev = !!srcCompareLabel && !!srcPrev?.items.length;
  const srcItems = srcHasPrev && srcPrev ? withSourceCompare(srcCur.items, srcPrev.items) : srcCur.items;

  // 아랫줄 KPI 이름 앞에 붙는 기간
  const kpiCaption = allPeriod ? '전체' : yearTotal ? yearLabel : curCaption;
  // 유입 매체 1위 — 아래 '유입 매체 비중' 과 같은 값 (경로가 확인된 견적 기준). 여러 경로를 묶은 '기타'는 순위에서 뺀다
  const [topSrc, secondSrc] = srcItems.filter((s) => s.k !== '기타');
  // 유입 경로가 처음 기록된 달 — 그 전 견적은 순위에 들지 않는다 (비교가 없는 연도·전체 보기에 보인다)
  const srcFrom = firstMonth(srcRaw.filter((r) => r.date && r.source && r.source !== '미수집').map((r) => r.date.slice(0, 7)));
  // 전환율은 유입 · 전환 표와 같은 GA4 값 — 유입 경로가 기록된 달만 센다. 달 단위 값이라 일·기간 보기와 값이 없는 매체는 2위 매체로 대신한다 (2026-12-16 사용자 결정)
  const srcMonths = (allPeriod ? Object.keys(ga4Months ?? {}) : yearTotal ? months : [curM]).filter((mo) => !!srcFrom && mo >= srcFrom);
  const srcRate = !period && topSrc ? ga4ConvRateOf(srcMonths.map((mo) => ga4Months?.[mo]), topSrc.k) : null;
  // 방문자는 달끼리 더할 수 없어 한 달 보기에만 — 못 내는 기간·매체는 순위를 정한 견적 건수를 같은 자리에 보인다
  const srcVisitors = !period && !allPeriod && !yearTotal && topSrc ? ga4VisitorsOf(ga4Months?.[curM], topSrc.k) : null;
  const srcWaiting = !period && !ga4Months;
  const srcSecond: [string, string] = [topSrc && secondSrc?.count === topSrc.count ? '공동 1위' : '2위', secondSrc ? `${secondSrc.k} ${fmt(secondSrc.count ?? 0)}건` : '–'];
  const srcDetail: [string, string][] = [
    ...(srcVisitors !== null ? [['방문자', `${fmt(srcVisitors)}명`] as [string, string]] : srcWaiting || !topSrc ? [] : [['견적', `${fmt(topSrc.count ?? 0)}건`] as [string, string]]),
    ['견적 비중', topSrc ? `${topSrc.v}%` : '–'],
    ...(srcRate !== null ? [['전환율', `${srcRate.toFixed(1)}%`] as [string, string]] : srcWaiting ? [] : [srcSecond]),
  ];
  // 누르면 유입 매체별 방문·전환을 보는 유입 · 전환 화면으로 (2026-12-16 사용자 결정 — 이 카드는 견적 건수, 그 화면은 GA4 방문 기준)
  const sourceCard = (
    <KpiCard
      to="analytics"
      className="kpi-cmp-own kpi-cmp-below"
      label={<span data-tip="견적이 가장 많이 들어온 유입 경로입니다. 전화문의와 경로 기록이 없는 견적은 빼고 셉니다. 전환율은 이 경로로 들어온 방문(세션) 중 견적 요청·회원가입·주문까지 간 비율입니다 (GA4 기준)" data-tip-desc="">{kpiCaption} 유입 매체 1위</span>}
      value={topSrc?.k ?? '–'}
      cur={srcHasPrev && topSrc ? topSrc.count ?? null : null}
      prev={srcHasPrev && topSrc ? topSrc.prevCount || null : null}
      cmpLabel={srcHasPrev ? `${srcCompareLabel} 견적 대비` : undefined}
      sub={srcFrom ? `유입 경로 기록 ${dotYm(srcFrom)}~` : undefined}
      detail={<KpiDetailItems items={srcDetail} />}
    />
  );

  // 고객 설문 응답 — 설문은 날짜를 옮기지 않은 원본에서 고른다 (고객 설문 화면과 같은 계산)
  const survey = (monthly ?? data).quoteSurvey;
  const surveyWin = surveyWindowsOf({ selectedMonth: curM, allPeriod, yearTotal, range: period?.range, lastDay });
  const surveyCur = survey.filter((r) => surveyWin.inCur(r.date));
  const surveyPrev = surveyWin.inPrev ? survey.filter((r) => surveyWin.inPrev?.(r.date)).length : null;
  const surveyCard = (
    <KpiCard
      to="survey"
      className={surveyWin.cmpLabel === kpiCmp ? undefined : 'kpi-cmp-own'}
      label={`${kpiCaption} 고객 설문 응답`}
      value={survey.length ? `${fmt(surveyCur.length)}건` : '–'}
      cur={survey.length && surveyPrev !== null ? surveyCur.length : null}
      prev={survey.length ? surveyPrev : null}
      cmpLabel={survey.length ? surveyWin.cmpLabel : undefined}
      detail={<KpiDetailItems items={[['종합 만족도', scoreText(overallAvg(surveyCur))]]} />}
    />
  );

  // 뉴스레터 구독자 — 월말(진행 중인 달은 마지막 수집일) 값. 연도 합계·전체 기간은 더할 수 없는 값이라 수집한 마지막 달로 보인다
  const stibeeDaily = (monthly ?? data).stibee.daily;
  const subsBase = period ? period.range.to.slice(0, 7) : curM;
  const subsMonth = allPeriod || yearTotal ? stibeeDaily.reduce((m, r) => (r.date.slice(0, 7) <= subsBase && r.date.slice(0, 7) > m ? r.date.slice(0, 7) : m), '') || subsBase : subsBase;
  const subsSnap = snapshotOf(stibeeDaily, subsMonth);
  const subsPrev = snapshotOf(stibeeDaily, prevM(subsMonth));
  const subsDay = [...subsSnap.values()].reduce((m, r) => (r.date > m ? r.date : m), '');
  const subsFirst = stibeeDaily.reduce((m, r) => (!m || r.date < m ? r.date : m), '');
  const subsCard = pending && !stibeeDaily.length ? (
    <SkelKpi />
  ) : (
    <KpiCard
      to="newsletter"
      className="kpi-cmp-own"
      label={`${mLabel(subsMonth)} 뉴스레터 구독자`}
      value={subsSnap.size ? `${fmt(sumOf(subsSnap, 'subscribed'))}명` : '–'}
      cur={subsSnap.size && subsPrev.size ? sumOf(subsSnap, 'subscribed') : null}
      prev={subsSnap.size && subsPrev.size ? sumOf(subsPrev, 'subscribed') : null}
      cmpLabel={subsPrev.size ? '전월 말' : undefined}
      detail={<KpiDetailItems items={[subsSnap.size || !subsFirst ? ['기준일', subsDay ? subsDay.slice(5).replace('-', '.') : '–'] : ['수집 시작', subsFirst.replace(/-/g, '.')]]} />}
    />
  );

  // 판매 추이 — 판매 현황과 같은 고도몰 결제완료 건수. 수집 전인 사이트는 0 대신 빈 상태
  const salesMonths = Object.keys(GODOMALL_ORDERS).sort();
  const salesYears = yearsOf(salesMonths);
  const salesSeries = salesMonths.length
    ? [{ k: '판매 건수', c: '--acc', v: allPeriod ? salesYears.map((y) => salesInMonths(salesMonths.filter((m) => m.startsWith(y))) ?? 0) : months.map((m) => salesInMonths([m]) ?? 0) }]
    : [];
  // 키워드·기기 값은 달 단위로만 있어 일·기간 보기에서는 종료일이 속한 달 전체를 보인다
  const monthScopeLabel = period ? `${mLabel(curM)} 전체` : kpiCaption;
  const inMonthScope = (mo: string) => allPeriod || (yearTotal ? months.includes(mo) : mo === curM);

  // 자동 인사이트: KPI 카드와 같은 합계로 요약하고, CPA 를 낼 수 있는 달만으로 카테고리·키워드 추천을 만든다
  const insightTotals: InsightTotals = allPeriod
    ? { spend: allSpend, prevSpend: null, quotes: allQuotes, prevQuotes: null, cpa: allCpa, prevCpa: null }
    : hideYearCmp
      ? { spend: ytdSpend, prevSpend: null, quotes: ytdQuotes, prevQuotes: null, cpa: ytdCpa, prevCpa: null }
      : yearTotal
      ? {
          spend: ytdSpend,
          prevSpend: lastYrSpend,
          quotes: ytdQuotes,
          prevQuotes: quotesIn(lastYrMonths),
          cpa: ytdCpa,
          prevCpa: lastYrMonths[0] >= starts.cpaFrom ? cpaIn(lastYrMonths) : null,
          cmpLabel: '전년 동기',
        }
      : { spend: curSpendTot, prevSpend: pvSpendTot, quotes: curQuotesTot, prevQuotes: pvQuotesTot, cpa: curCpa, prevCpa: pvCpa || null, cmpLabel: cmp };
  const insightMonths = (allPeriod ? allMonths : yearTotal ? months : [curM]).filter((mo) => mo >= starts.cpaFrom);
  const insightSummary = summaryInsight(insightTotals);
  const insights = [
    ...(insightSummary ? [insightSummary] : []),
    ...categoryInsights(cat1Stats(categoryMap, data.spend, stats.quotes, insightMonths)),
    // 키워드는 달 단위로만 수집되므로 일·기간 보기에서는 뺀다
    ...(period ? [] : keywordInsights((monthly ?? data).keywords, insightMonths)),
  ];
  const insightBasis = allPeriod ? `${dotYm(starts.cpaFrom)} 이후` : yearTotal ? yearLabel : curCaption;

  return (
    <View name="overview" title="종합 요약">
      <ViewHeader
        title="종합 요약"
        description="광고비 집행 현황과 견적 유입 성과를 한눈에 파악하는 통합 대시보드"
        status={status}
      />

      {/* 윗줄은 비용·성과, 아랫줄은 유입·고객 (2026-12-16 사용자 결정으로 4장 → 8장) */}
      <KpiSection id="kpiOverview" className={`kpi-list${yearTotal || period ? ' kpi-long-label' : ''}${kpiOpen ? '' : ' kpi-folded'}`}>
        {allPeriod ? (
          <>
            <KpiCard to="ads"
              label="전체 누적 광고비"
              value={`${fmt(allSpend)}원`}
              sub={`구글 ${dotYm(starts.google)}~ · 네이버 ${dotYm(starts.naver)}~${starts.meta ? ` · 메타 ${dotYm(starts.meta)}~` : ''}`}
              detail={spendMediaDetail(data.spend)}
            />
            <KpiCard to="quotes" label="전체 누적 견적/판매" value={<QuoteSalesValue quotes={allQuotes} sales={allSales} />} sub={`${dotYm(quotesFrom)}~`} detail={allSiteDetail} />
            <KpiCard to="cat-efficiency"
              label={
                <>
                  견적당 광고비 (CPA)
                </>
              }
              value={`${fmt(allCpa)}원`}
              sub={`${dotYm(starts.cpaFrom)} 이후 기준`}
              detail={cpaDetail(cpaSpend, () => true)}
            />
            {cpcCard('전체 평균 CPC')}
            {visitorCard}
            {sourceCard}
          </>
        ) : yearTotal ? (
          <>
            <KpiCard to="ads"
              label={
                <>
                  {yearLabel} 총 광고비
                  {curM === THIS_M && !period && (
                    <PendingTag />
                  )}
                </>
              }
              value={`${fmt(ytdSpend)}원`}
              cur={ytdSpend}
              prev={lastYrSpend}
              cmpLabel={yearCmp}
              detail={spendMediaDetail(data.spend.filter((r) => r.month >= ym(yr, 1) && r.month <= curM))}
            />
            <KpiCard to="quotes"
              label={`${yearLabel} 총 견적/판매`}
              value={<QuoteSalesValue quotes={ytdQuotes} sales={ytdSales} />}
              cur={ytdQuotes}
              prev={quotesIn(lastYrMonths)}
              cmpLabel={yearCmp}
              detail={ytdSiteDetail}
            />
            <KpiCard to="cat-efficiency"
              label={
                <>
                  {yearLabel} 견적당 광고비 (CPA)
                </>
              }
              value={ytdCpa ? `${fmt(ytdCpa)}원` : '–'}
              cur={ytdCpa || null}
              prev={lastYrMonths[0] >= starts.cpaFrom ? cpaIn(lastYrMonths) : null}
              cmpLabel={yearCmp}
              detail={cpaDetail(ytdCpaSpend, (mo) => months.includes(mo))}
            />
            {cpcCard(`${yearLabel} 평균 CPC`, yearCmp)}
            {visitorCard}
            {sourceCard}
          </>
        ) : (
          <>
        <KpiCard to="ads"
          label={
            <>
              {curCaption} 총 광고비
              {curM === THIS_M && !period && (
                <PendingTag />
              )}
            </>
          }
          value={`${fmt(curSpendTot)}원`}
          cur={curSpendTot}
          prev={pvSpendTot}
          cmpLabel={cmp}
          detail={spendMediaDetail(atSpend(curM))}
        />
        <KpiCard to="quotes"
          label={`${curCaption} 총 견적/판매`}
          value={<QuoteSalesValue quotes={curQuotesTot} sales={curSales} />}
          cur={curQuotesTot}
          prev={pvQuotesTot}
          cmpLabel={cmp}
          detail={curSiteDetail}
        />
        <KpiCard to="cat-efficiency"
          label={
            <>
              {curCaption} 견적당 광고비 (CPA)
            </>
          }
          value={curCpa > 0 ? `${fmt(curCpa)}원` : '–'}
          cur={curCpa || null}
          prev={pvCpa || null}
          cmpLabel={cmp}
          detail={cpaDetail(curSpendTot, (mo) => mo === curM)}
        />
        {cpcCard(`${curCaption} 평균 CPC`, cmp)}
        {visitorCard}
        {sourceCard}
          </>
        )}
        {surveyCard}
        {subsCard}
      </KpiSection>
      <div className="kpi-more">
        {kpiNote && <Muted small>{kpiNote}</Muted>}
        <MoreButton
          label={kpiOpen ? '접기' : `지표 더보기 (+${KPI_FOLDED_COUNT}개)`}
          open={kpiOpen}
          onClick={() => setKpiOpen((v) => !v)}
          dataBtn="overview-kpi-more"
        />
      </div>

      <InsightPanel
        name="overview"
        aiPage="종합 요약"
        aiClosed={isClosedAiPeriod({ selectedMonth, allPeriod, yearTotal, dayTo: period?.range.to })}
        items={insights}
        basis={insightBasis}
        foot={INSIGHT_FOOT_CAT_KW}
        onSelectCategory={onSearchName && ((k: string) => onSearchName(categoryKeyScope(k)))}
        onSelectKeyword={onSearchName}
      />

      {allPeriod && (
        <ViewNote>
          ※ 전체 기간 합산 · 집계 시작 견적 {dotYm(quotesFrom)} · 구글 {dotYm(starts.google)} · 네이버 {dotYm(starts.naver)}
          {starts.meta && ` · 메타 ${dotYm(starts.meta)}`} · CPA는 {dotYm(starts.cpaFrom)}부터
        </ViewNote>
      )}

      <TabBar id="overviewTabs" role="group" aria-label="종합 요약 보기">
        {OVERVIEW_TABS.map((t) => (
          <TabButton key={t.id} data-btn={`overview-${t.id}`} active={tab === t.id} label={t.label} onClick={() => goTab(t.id)} />
        ))}
      </TabBar>

      <ChartTableToggle value={trendMode} onChange={setTrendMode} />
      {tab === 'ad' && (
        <>
          {trendMode === 'chart' ? (
            <MultiChart
              id="chOverviewSpend"
              title={allPeriod ? '연도별 광고비 추이' : '월별 광고비 추이'}
              tools={<ViewLink to="ads" />}
              labels={allPeriod ? spendYears.map((y) => `${y}년`) : months.map(mLabel)}
              series={spendSeries}
              unit="만원"
              partialLast={isOpenPeriod(allPeriod ? spendYears.at(-1) : months.at(-1))}
              emptyMessage="취합된 광고비 데이터가 없습니다."
            />
          ) : (
            <TrendTable
              id="tbOverviewSpend"
              title={allPeriod ? '연도별 광고비' : '월별 광고비'}
              subtitle="(단위: 원)"
              nameLabel="매체"
              tools={<ViewLink to="ads" />}
              labels={allPeriod ? spendYears.map((y) => `${y}년`) : months.map(mLabel)}
              activeColumns={activeColumns}
              series={spendSeries.map((s) => ({ k: s.k, c: s.c, v: s.raw }))}
              restLabels={restLabels}
              emptyMessage="취합된 광고비 데이터가 없습니다."
            />
          )}
          <div className="grid">
            <Card
              name="overview-cat"
              id="overview-cat"
              titleId="ttOverviewCat"
              tools={<ViewLink to="cat-efficiency" />}
              title={<>카테고리별 소진 ({allPeriod ? '전체 기간' : yearTotal ? (hideYearCmp ? yearLabel : `${yearLabel} vs 전년 동기`) : `${curCaption} vs ${pvCaption}`})</>}
            >
              <CategoryBarChart
                id="chOverviewCat"
                list={list}
                hidePrev={allPeriod || hideYearCmp}
                curLabel={yearTotal ? yearLabel : undefined}
                totalCur={sumBy(fullList, (c) => c.cur)}
                totalPrev={sumBy(fullList, (c) => c.prev)}
                prevLabel={yearTotal ? yearCmp : period || compare ? cmp : undefined}
                emptyMessage="취합된 카테고리 데이터가 없습니다."
                onSelect={onSearchName && ((k) => onSearchName(categoryKeyScope(k)))}
              />
              <CompareLegend
                id="lgOverviewCat"
                unit="만원"
                curLabel={allPeriod ? '전체 기간' : `${yearTotal ? yearLabel : period ? period.label : '기준월'} (굵은 막대)`}
                prevLabel={srcCompareLabel}
              />
            </Card>
            <TopKeywordsCard keywords={(monthly ?? data).keywords} inScope={inMonthScope} periodLabel={monthScopeLabel} />
          </div>
        </>
      )}
      {tab === 'quote' && (
        <>
          {trendMode === 'chart' ? (
            <MultiChart
              id="chOverviewQuotes"
              title={allPeriod ? '연도별 견적 접수 추이' : '월별 견적 접수 추이'}
              tools={<ViewLink to="quotes" />}
              labels={allPeriod ? quoteYears.map((y) => `${y}년`) : months.map(mLabel)}
              series={quoteSeries}
              unit="건"
              partialLast={isOpenPeriod(allPeriod ? quoteYears.at(-1) : months.at(-1))}
              emptyMessage="취합된 견적 데이터가 없습니다."
            />
          ) : (
            <TrendTable
              id="tbOverviewQuotes"
              title={allPeriod ? '연도별 견적 접수' : '월별 견적 접수'}
              subtitle="(단위: 건)"
              nameLabel="카테고리"
              tools={<ViewLink to="quotes" />}
              labels={allPeriod ? quoteYears.map((y) => `${y}년`) : months.map(mLabel)}
              activeColumns={activeColumns}
              series={quoteSeries}
              restLabels={restLabels}
              emptyMessage="취합된 견적 데이터가 없습니다."
            />
          )}
          <div className="grid">
            <Card
              name="overview-src"
              id="overview-src"
              tools={<ViewLink to="quotes" />}
              title={`유입 매체 비중${allPeriod ? '' : yearTotal ? (srcHasPrev ? ` (${yearLabel} vs 전년 동기)` : ` (${yearLabel})`) : srcHasPrev ? ` (${curCaption} vs ${pvCaption})` : ` (${curCaption})`}`}
            >
              <SourceBarChart
                id="chOverviewSrc"
                items={srcItems.slice(0, SUMMARY_LIMIT)}
                compareLabel={srcHasPrev ? (yearTotal ? '전년 동기' : pvCaption) : undefined}
                curLabel={allPeriod ? '전체 기간' : yearTotal ? yearLabel : curCaption}
                emptyMessage="취합된 유입 매체 데이터가 없습니다."
                onSelect={onSearchName && ((k) => onSearchName(formatSourceScope(k)))}
              />
              {srcHasPrev && (
                <CompareLegend
                  className="src-bar-leg"
                  curLabel={`${yearTotal ? yearLabel : curCaption} (굵은 막대)`}
                  prevLabel={`${yearTotal ? '전년 동기' : pvCaption} (얇은 막대)`}
                />
              )}
            </Card>
            <SurveySummaryCard
              rows={surveyCur}
              opinions={(monthly ?? data).quoteSurveyOpinions.filter((r) => surveyWin.inCur(r.date))}
              periodLabel={kpiCaption}
              loading={pending}
            />
          </div>
        </>
      )}
      {tab === 'sales' && (
        <>
          {trendMode === 'chart' ? (
            <MultiChart
              id="chOverviewSales"
              title={allPeriod ? '연도별 판매 건수' : '월별 판매 건수'}
              tools={<ViewLink to="purchases" />}
              labels={allPeriod ? salesYears.map((y) => `${y}년`) : months.map(mLabel)}
              series={salesSeries}
              unit="건"
              partialLast={isOpenPeriod(allPeriod ? salesYears.at(-1) : months.at(-1))}
              emptyMessage="수집된 판매 데이터가 없습니다."
            />
          ) : (
            <TrendTable
              id="tbOverviewSales"
              title={allPeriod ? '연도별 판매 건수' : '월별 판매 건수'}
              subtitle="(단위: 건)"
              tools={<ViewLink to="purchases" />}
              nameLabel="구분"
              labels={allPeriod ? salesYears.map((y) => `${y}년`) : months.map(mLabel)}
              activeColumns={activeColumns}
              series={salesSeries}
              restLabels={restLabels}
              totalRow={false}
              emptyMessage="수집된 판매 데이터가 없습니다."
            />
          )}
          <div className="grid">
            <DeviceShareCard site={data.site ?? 'itket'} months={allPeriod ? undefined : yearTotal ? months : [curM]} periodLabel={monthScopeLabel} hideLiveMonth={lastDay < todayKey()} />
            <NewsletterSummaryCard stibee={(monthly ?? data).stibee} month={curM} loading={pending} />
          </div>
        </>
      )}
      <SecSrc sources={OVERVIEW_SOURCES} />
    </View>
  );
};
