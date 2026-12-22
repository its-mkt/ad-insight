import React, { useMemo, useState } from 'react';
import { toggledSet } from '../utils/toggleSet';
import type { CategoryMap, DashboardData, QuoteRawRow, QuoteRow, SyncStatus } from '../types/dashboard';
import { rowsByPeriod, cat1Of, pctLabel, ctrText, fmt, fmtWon, isOpenPeriod, mLabel, sourceColorVar, sumBy } from '../utils/format';
import { compareMonthsOf, dotYm, monthsAfter, monthsUpTo, periodStartsOf, yearRangeLabel, yearsOf, ymLabel } from '../utils/allPeriod';
import { quoteSeriesOf, spendSeriesOf } from '../utils/chartSeries';
import { activeMonthsOf, monthOfDay, monthsOfRange, rangeLabel, type DayRange, type MonthToDateCompare } from '../utils/dayRange';
import { parseScope, refineQueryByCategory, resultAdGroups, searchDashboard, type SearchTab } from '../utils/search';
import { campaignBuckets } from '../utils/keywordGroups';
import { mediaKo } from '../utils/constants';
import { adStatKey, groupAdsByAdgroup, type AdStat } from '../utils/creativeImage';
import { View } from '../components/common/View';
import { ViewNote } from '../components/common/Note';
import { ViewHeader } from '../components/common/ViewHeader';
import { CpaLabel, KpiCard, KpiDetailItems, OriginCountsDetail, KpiSpendQuoteDetail, KpiSection, QuoteSalesValue } from '../components/charts/KpiCard';
import { originGroupCounts, SOURCE_UNTRACKED_LABEL } from '../utils/quoteOrigin';
import { MultiChart } from '../components/charts/MultiChart';
import { ChartTableToggle } from '../components/common/SegmentedControl';
import { useChartTableMode } from '../hooks/useChartTableMode';
import { TrendTable } from '../components/quotes/TrendTable';
import { Card } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { EmptyState } from '../components/common/EmptyState';
import { TabBar, TabButton } from '../components/common/TabButton';
import { LIST_LIMIT, MoreButton, ShowMoreButton } from '../components/common/MoreButton';
import { useSort } from '../hooks/useSort';
import { KeywordAccordionTable } from '../components/keywords/KeywordAccordionTable';
import { AdCreativesList } from '../components/keywords/AdCreativesList';
import { TableFootnote } from '../components/common/TableFootnote';
import { AdApiSource } from '../components/common/ExtLink';
import { colTip } from '../utils/columnTips';
import { BREAKDOWN_LIMIT, INQUIRY_WEB, breakdownOf, type KeywordSort } from '../components/search/searchHelpers';
import { useKeywordProposals } from '../components/proposals/KeywordProposals';
import { SearchKeywordTable } from '../components/search/SearchKeywordTable';
import { SearchQuoteBreakdown } from '../components/search/SearchQuoteBreakdown';
import { SearchQuoteDetailRow, SearchQuoteTable } from '../components/search/SearchQuoteTable';
import { QuoteListTable } from '../components/quotes/QuoteListTable';
import { PurchasedGoodsTable } from '../components/quotes/PurchasedGoodsTable';
import { InsightPanel } from '../components/common/InsightPanel';
import { aiOpenDay, isClosedAiPeriod, searchAiData } from '../utils/aiFacts';
import { useQuoteStats } from '../hooks/useQuoteStats';
import { cpaInMonths, cpaSince } from '../utils/cpa';
import { keywordInsights, quoteInsights, quoteRowsOfRaw, scopeCpaInsight, summaryInsight, INSIGHT_FOOT_SEARCH } from '../utils/insights';

interface SearchViewProps {
  data: DashboardData;
  categoryMap: CategoryMap;
  status: SyncStatus;
  query: string;
  initialTab?: SearchTab;
  selectedMonth: string;
  allPeriod?: boolean;
  yearTotal?: boolean;
  /** 일·기간 선택 — 있으면 견적은 그 날짜 그대로, 광고는 걸친 달 전체로 본다 */
  dayRange?: DayRange | null;
  /** 일·기간의 광고비가 일별 자료로 정확히 모인 상태 (아니면 걸친 달 전체) */
  dayCovered?: boolean;
  /** 진행 중인 달 보기의 비교 기준 — 주면 data 의 전달 자리가 전월 동기간 값이고, 증감을 전월 동기간 대비로 표기한다 */
  compare?: MonthToDateCompare;
  /** 연도 합계의 진행 중인 달을 작년 같은 날짜까지로 자르지 못해 전년 비교를 숨긴다 (useDayPeriodData) */
  noYearCompare?: boolean;
  /** compare 가 있을 때 추이 차트를 그릴 원본 월 데이터 (전달도 한 달 전체) */
  monthly?: DashboardData;
  /** 견적 목록을 볼 수 있는 계정인지 (승인된 계정 — 아니면 로그인 안내) */
  isLoggedIn: boolean;
  onLogin: () => void;
  onSelectAllPeriod: () => void;
  /** 결과가 없을 때 '데이터가 있는 달' 단추 — 그 달 하나로 기간을 바꾼다 */
  onSelectMonth?: (month: string) => void;
}

/** 결과 없음 화면에 보여 줄 '데이터가 있는 달' 최대 개수 (최근 순) */
const HIT_MONTH_LIMIT = 6;

/** 결과가 있는 달 하나 — 광고비·견적·판매 */
interface HitMonth {
  month: string;
  cost: number;
  quotes: number;
  sales: number;
}

const TITLE = '검색 결과';
const DESCRIPTION = '검색어와 관련된 광고와 견적을 한 화면에 요약합니다';
const SEARCH_HINT = '화면 위쪽 돋보기 버튼이나 Ctrl+K로 검색할 수 있습니다.';


export const SearchView: React.FC<SearchViewProps> = ({
  data,
  categoryMap,
  status,
  query,
  initialTab,
  selectedMonth,
  allPeriod = false,
  yearTotal = false,
  dayRange = null,
  dayCovered = false,
  compare,
  noYearCompare = false,
  monthly,
  isLoggedIn,
  onLogin,
  onSelectAllPeriod,
  onSelectMonth,
}) => {
  const months = useMemo(
    () => (dayRange ? monthsOfRange(dayRange) : allPeriod ? null : yearTotal ? monthsUpTo(selectedMonth) : [selectedMonth]),
    [dayRange, allPeriod, yearTotal, selectedMonth]
  );
  const baseResult = useMemo(
    () => (query ? searchDashboard(data, categoryMap, query, months, dayRange, dayCovered) : null),
    [data, categoryMap, query, months, dayRange, dayCovered]
  );
  // KPI 위 카테고리 탭 — 견적이 여러 카테고리에 걸친 글자 검색("서버", "HP")만. 많은 순, 건수는 지금 기간 견적
  const catTabs = useMemo((): [string, number][] => {
    if (!baseResult || parseScope(query)) return [];
    const counts = new Map<string, number>();
    baseResult.quotes.forEach((r) => {
      const k = cat1Of(r.category || '기타');
      counts.set(k, (counts.get(k) || 0) + 1);
    });
    const tabs = [...counts.entries()].filter(([k]) => refineQueryByCategory(query, k)).sort((a, b) => b[1] - a[1]);
    return tabs.length >= 2 ? tabs : [];
  }, [baseResult, query]);
  const [catTab, setCatTab] = useState<string | null>(null);
  // 기간을 바꿔 그 카테고리 견적이 없어지면 전체로 돌아간다
  const activeCat = catTab && catTabs.some(([k]) => k === catTab) ? catTab : null;
  // 탭을 고르면 화면 전체(KPI·추이·목록·AI 분석)를 그 카테고리로 좁힌 검색어로 다시 집계한다 — 한 화면에는 늘 기준 하나
  const scopedQuery = (activeCat && refineQueryByCategory(query, activeCat)) || query;
  const result = useMemo(
    () => (activeCat ? searchDashboard(data, categoryMap, scopedQuery, months, dayRange, dayCovered) : baseResult),
    [activeCat, data, categoryMap, scopedQuery, months, dayRange, dayCovered, baseResult]
  );
  // 추이 차트는 한 달을 골라도 그 해 1월~기준월 흐름을 보여 준다
  const chartMonths = useMemo(
    () => (allPeriod ? null : monthsUpTo(dayRange ? monthOfDay(dayRange.to) : selectedMonth)),
    [allPeriod, dayRange, selectedMonth]
  );
  const chartResult = useMemo(
    // 추이는 달마다 한 달 전체로 그린다 — 진행 중인 달 비교용 data 는 전달이 동기간 값으로 바뀌어 있어 원본(monthly)을 쓴다
    () => (query && !allPeriod && !yearTotal ? searchDashboard(monthly ?? data, categoryMap, scopedQuery, chartMonths) : result),
    [data, monthly, categoryMap, query, scopedQuery, allPeriod, yearTotal, chartMonths, result]
  );
  // 비교 기간: 한 달이면 전월, 연도 합계면 전년 동기, 전체 기간은 비교 없음 (종합 요약 KPI 와 같은 기준).
  // 연도 합계의 진행 중인 달을 작년 같은 날짜까지로 자르지 못하면 비교하지 않는다 (2026-12-04 사용자 결정)
  const prevResult = useMemo(() => {
    if (!query || allPeriod || dayRange || (yearTotal && noYearCompare)) return null;
    const prevMonths = compareMonthsOf({ allPeriod, yearTotal, months: months || [], curM: selectedMonth });
    return searchDashboard(data, categoryMap, scopedQuery, prevMonths);
  }, [data, categoryMap, query, scopedQuery, allPeriod, dayRange, yearTotal, noYearCompare, months, selectedMonth]);
  // 자동 인사이트의 '전체 평균 CPA' — 검색 결과 CPA 와 같은 견적 범위(아이티켓+다른 사이트·전화문의)
  const quoteStats = useQuoteStats(data);
  const [tab, setTab] = useState<SearchTab | null>(initialTab || null);
  const [showAll, setShowAll] = useState(false);
  const [trendMode, setTrendMode] = useChartTableMode('table'); // 처음 보기는 표 (2026-12-09 사용자 결정)
  // 견적 구성(카테고리·유입 매체·문의 유형·담당자)은 표의 더보기와 따로 펼친다
  const [breakdownAll, setBreakdownAll] = useState(false);
  // 통계에서 뺀 '제목·고객 정보에만 언급된 견적' 목록 — 처음엔 접어 둔다
  const [mentionOpen, setMentionOpen] = useState(false);

  const { sortKey: kKey, sortOrder: kOrd, toggleSort: kSort } = useSort<KeywordSort>('cost');
  const { sortKey: qKey, sortOrder: qOrd, toggleSort: qSort } = useSort<'date'>('date');
  const [campTab, setCampTab] = useState(0);
  const [openQuotes, setOpenQuotes] = useState<Set<string>>(new Set());
  const toggleQuote = (key: string) =>
    setOpenQuotes((prev) => toggledSet(prev, key));
  const adGroups = useMemo(() => (result ? resultAdGroups(result) : []), [result]);
  const campaigns = useMemo(() => campaignBuckets(adGroups), [adGroups]);
  const adCreatives = useMemo(() => groupAdsByAdgroup((result?.ads || []).map((a) => a.ad)), [result]);
  const adStats = useMemo(() => {
    const out: Record<string, AdStat> = {};
    (result?.ads || []).forEach(({ ad, stat }) => {
      if (stat) out[adStatKey(ad.media, ad.adId)] = stat;
    });
    return out;
  }, [result]);

  // 고른 기간에 결과가 없을 때 — 전체 기간에서 다시 찾아 결과가 있는 달(광고비·클릭·전환·견적·판매)을 최근 순으로 모은다.
  // 결과가 있는 기간에는 계산하지 않는다. 추이 차트와 같이 원본 월 데이터(monthly)로 본다
  const hitMonths = useMemo((): HitMonth[] => {
    if (!query || !result || allPeriod) return [];
    const hit = Math.round(result.cost) > 0 || result.clk > 0 || result.conv > 0 || result.quotes.length > 0 || (result.sales ?? 0) > 0;
    if (hit) return [];
    const all = searchDashboard(monthly ?? data, categoryMap, scopedQuery, null);
    const by = new Map<string, HitMonth & { clk: number; conv: number; orders: Set<string> }>();
    const at = (month: string) => {
      let m = by.get(month);
      if (!m) by.set(month, (m = { month, cost: 0, quotes: 0, sales: 0, clk: 0, conv: 0, orders: new Set() }));
      return m;
    };
    all.spendRows.forEach((r) => {
      const m = at(r.month);
      m.cost += r.cost;
      m.clk += r.clk;
      m.conv += r.conv;
    });
    all.quotes.forEach((r) => at(r.date.slice(0, 7)).quotes++);
    all.salesLines.forEach((l) => at(l.month).orders.add(l.key));
    return [...by.values()]
      .map(({ orders, ...m }) => ({ ...m, sales: orders.size }))
      .filter((m) => Math.round(m.cost) > 0 || m.clk > 0 || m.conv > 0 || m.quotes > 0 || m.sales > 0)
      .sort((a, b) => b.month.localeCompare(a.month));
  }, [query, result, allPeriod, monthly, data, categoryMap, scopedQuery]);

  const periodLabel = dayRange
    ? rangeLabel(dayRange)
    : allPeriod
    ? '전체 기간'
    : yearTotal
      ? yearRangeLabel(selectedMonth)
      : ymLabel(selectedMonth);

  // 키워드 탭의 개선 제안 버튼·창
  const proposals = useKeywordProposals(data.site ?? 'itket', periodLabel);

  if (!query || !result) {
    return (
      <View name="search" title={TITLE}>
        <ViewHeader title={TITLE} description={DESCRIPTION} status={status} />
        <Card name="empty" id="search-empty">
          <EmptyState message="검색어를 입력해 주세요." description={SEARCH_HINT} />
        </Card>
      </View>
    );
  }

  const counts: Record<SearchTab, number> = {
    groups: adGroups.length,
    keywords: result.keywords.length,
    ads: result.ads.length,
    quotes: result.quotes.length,
    // 판매는 주문 수 — KPI 의 판매 건수와 같은 기준 (한 주문에 제품이 여럿이어도 한 번)
    sales: new Set(result.salesLines.map((l) => l.key)).size,
  };
  const total = counts.groups + counts.keywords + counts.ads + counts.quotes + counts.sales;
  // 고른 기간에 KPI 로 보일 값(광고비·클릭·전환·견적·판매)이 하나도 없으면 머리말 아래를 빈 상태 하나로 바꾼다 (2026-12-03 사용자 요청)
  // — 소재는 기간과 상관없이 이름으로 걸리고, 노출만 몇 번 있는 달도 있어 '일치 항목 수' 만으로는 0 뿐인 결과 화면이 뜬다.
  // 노출만 있거나 참고 목록(제목에만 언급된 견적)만 있는 것도 결과로 치지 않는다. KPI 에 보이는 값과 같게 광고비는 원 단위로 반올림해 본다
  // (카테고리 비율로 나눈 광고비가 1원 미만으로 남아 '0원' 인데 결과로 세지 않게)
  const periodHit = Math.round(result.cost) > 0 || result.clk > 0 || result.conv > 0 || result.quotes.length > 0 || (result.sales ?? 0) > 0;

  if (!total || !periodHit) {
    return (
      <View name="search" title={TITLE}>
        <ViewHeader title={`"${query}" ${TITLE}`} highlight={query} description={DESCRIPTION} status={status} />
        <Card name="empty" id="search-empty">
          <EmptyState
            message={`${periodLabel}에 "${query}" 검색 결과가 없습니다.`}
            description={
              hitMonths.length
                ? `데이터가 남아 있는 달은 ${ymLabel(hitMonths[hitMonths.length - 1].month)} ~ ${ymLabel(hitMonths[0].month)} 사이 ${hitMonths.length}개월입니다. 아래 달을 누르면 그 달 결과로 바뀝니다${hitMonths.length > HIT_MONTH_LIMIT ? ` (최근 ${HIT_MONTH_LIMIT}개월)` : ''}.`
                : allPeriod
                  ? SEARCH_HINT
                  : '다른 기간에도 일치하는 광고비·견적·판매가 없습니다. ' + SEARCH_HINT
            }
          />
          {hitMonths.length > 0 && onSelectMonth && (
            <div className="search-hit-months" id="search-hit-months">
              {/* 최근 6개월을 골라 오래된 달부터 왼쪽에 두고, 연도마다 묶는다 */}
              {Object.entries(
                hitMonths
                  .slice(0, HIT_MONTH_LIMIT)
                  .reverse()
                  .reduce<Record<string, HitMonth[]>>((acc, m) => ((acc[m.month.slice(0, 4)] ||= []).push(m), acc), {})
              ).map(([year, list]) => (
                <div key={year} className="search-hit-year" data-year={year}>
                  <span className="search-hit-year-label">{year}년</span>
                  {list.map((m) => (
                    <Button key={m.month} size="sm" className="btn-search-month" data-btn="search-month" onClick={() => onSelectMonth(m.month)}>
                      {mLabel(m.month)}
                    </Button>
                  ))}
                </div>
              ))}
            </div>
          )}
          {!allPeriod && hitMonths.length > 0 && (
            <div className="search-actions">
              <Button size="sm" variant="primary" className="btn-search-all" id="btn-search-all" data-btn="search-all" onClick={onSelectAllPeriod}>
                전체 기간에서 찾기
              </Button>
            </div>
          )}
        </Card>
      </View>
    );
  }

  const TABS: { id: SearchTab; label: string }[] = [
    { id: 'groups', label: '캠페인·광고그룹' },
    { id: 'keywords', label: '키워드' },
    { id: 'ads', label: '소재' },
    { id: 'quotes', label: '견적' },
    { id: 'sales', label: '판매' },
  ];
  const activeTab = tab && counts[tab] ? tab : TABS.find((t) => counts[t.id])!.id;
  // 카테고리 탭을 바꾸면 펼침·더보기 상태를 처음으로 돌린다
  const selectCat = (k: string | null) => {
    setCatTab(k);
    setShowAll(false);
    setBreakdownAll(false);
    setMentionOpen(false);
    setOpenQuotes(new Set());
    setCampTab(0);
  };
  const changeTab = (t: SearchTab) => {
    setTab(t);
    setShowAll(false);
    setBreakdownAll(false);
    setCampTab(0);
  };
  const limit = showAll ? undefined : LIST_LIMIT;

  // 추이 차트의 가로축 — 전체 기간은 연도, 그 밖에는 그 해 1월~기준월
  const chartSpend = chartResult?.spendRows || [];
  const rawQuotes = chartResult?.quotes || [];
  // 유입 매체 검색("유입 매체: 구글(광고)") — 견적만 있고 광고비는 이어지지 않아, 광고비·CPA 대신 견적 기준 요약을 보여 준다
  const sourceScope = parseScope(query)?.source;
  // 제품 검색에서 다른 카테고리 견적을 빼는 규칙은 searchDashboard 에서 적용한다 (KPI·목록·추이가 같은 견적)
  const chartQuotes: QuoteRow[] = rawQuotes.map((r) => ({
    month: r.date.slice(0, 7),
    category: r.category,
    source: r.source,
    count: 1,
  }));
  const axis = allPeriod
    ? yearsOf([...chartSpend.map((r) => r.month), ...chartQuotes.map((r) => r.month)])
    : monthsUpTo(selectedMonth);
  const axisLabels = axis.map((key) => (allPeriod ? `${key}년` : mLabel(key)));
  // 월별 표는 기준월 뒤 남은 달(그해 12월까지)도 `–` 열로 (2026-12-04 사용자 요청, 그래프는 그대로)
  const restLabels = allPeriod ? [] : monthsAfter(selectedMonth).map(mLabel);
  // 표 보기에서 옅은 바탕으로 강조할 열 — 기간 바로 고른 달
  const activeColumns = activeMonthsOf({ allPeriod, yearTotal, period: dayRange ? { range: dayRange } : null, curM: selectedMonth }).map((m) => axis.indexOf(m)).filter((i) => i >= 0);
  const chartSpendAt = rowsByPeriod(chartSpend);
  const chartQuotesAt = rowsByPeriod(chartQuotes);
  const spendSeries = spendSeriesOf(chartSpendAt, axis);
  const quoteSeries = quoteSeriesOf(chartQuotes, axis, chartQuotesAt);

  const cpaFrom = periodStartsOf(data).cpaFrom;
  // 카드 제목용 짧은 기간 (예: 11월, 전체 기간)
  const kpiPeriod = dayRange || allPeriod || yearTotal ? periodLabel : mLabel(selectedMonth);
  const cmpLabel = prevResult ? (yearTotal ? '전년 동기' : compare ? compare.cmpLabel : '전월') : undefined;
  // 견적 카드에 함께 보여 줄 고도몰 판매 건수 — 견적과 같은 규칙으로 제품명·제품 카테고리가 일치한 주문 수
  const periodSales = result.sales;
  const convCost = (r: { cost: number; conv: number }) => (r.conv > 0 ? r.cost / r.conv : null);
  // 광고비 카드 하단: 매체별 금액
  const mediaCost = (['Naver', 'Google', 'Meta'] as const)
    .map((m): [string, number] => [mediaKo(m), sumBy(result.spendRows.filter((r) => r.media === m), (r) => r.cost)])
    .filter(([k, v]) => v > 0 || k !== '메타') // 집행이 없어도 구글·네이버는 0 으로 보여 준다
    .map(([k, v]): [string, string] => [k, fmtWon(v)]);
  // 견적 카드 하단: 접수처별 건수
  const siteDetail = <OriginCountsDetail items={originGroupCounts(result.quotes, data.site)} />;
  // 견적 카드의 추정 CPA 기준 — 매체·유입 경로 검색은 추적 기간이 달라 계산하지 않는다
  const cpaLabel = dayRange && !dayCovered ? '일별 광고비 수집 전 기간은 계산하지 않음' : result.cpaHidden ? '매체·유입 경로 검색은 계산하지 않음' : `${dotYm(cpaFrom)} 이후 기준`;

  // 견적 구성 — 제목·고객 정보 없이 건수만이라 로그아웃 상태에서도 보여 준다
  const catKeyOf = (r: QuoteRawRow) => cat1Of(r.category || '기타');
  const repKeyOf = (r: QuoteRawRow) => r.salesRep || '';
  const breakdowns = [
    { title: '카테고리', rows: breakdownOf(result.quotes, catKeyOf, '기타') },
    { title: '유입 매체', rows: breakdownOf(result.quotes.filter((r) => !r.inquiryType), (r) => (r.source === '미수집' ? '' : r.source), SOURCE_UNTRACKED_LABEL) },
    { title: '문의 유형', rows: breakdownOf(result.quotes, (r) => r.inquiryType || INQUIRY_WEB, '기타') },
    { title: '담당자', rows: breakdownOf(result.quotes, repKeyOf, '미지정') },
  ];
  // 견적 구성의 카테고리를 누르면 위 카테고리 탭을 고른다 — 탭이 없거나 이미 골랐으면 글자로 둔다
  const refineOf = (title: string, key: string) =>
    title === '카테고리' && !activeCat && catTabs.some(([k]) => k === key) ? () => selectCat(key) : null;
  // 견적 구성에서 5개를 넘어 접혀 있는 항목 수 (모든 열 합계) — 있을 때만 더보기 버튼을 둔다
  const breakdownHidden = breakdowns.reduce((sum, b) => sum + Math.max(0, b.rows.length - BREAKDOWN_LIMIT), 0);

  // 유입 매체 검색 전용 — 이 매체가 전체 유입(매체가 기록된 견적)에서 차지하는 비중. 종합 요약의 유입 매체 비중과 같은 원장·기준이다
  const sameSource = (s?: string) => !!sourceScope && (s || '').replace(/\s+/g, '').toLowerCase() === sourceScope.replace(/\s+/g, '').toLowerCase();
  const sourceShareIn = (list: string[] | null) => {
    const set = list && new Set(list);
    const all = data.quotesRaw.filter((r) => r.date && r.source && r.source !== '미수집' && (!set || set.has(r.date.slice(0, 7))));
    const mine = all.filter((r) => sameSource(r.source)).length;
    return { mine, all: all.length, pct: all.length ? (mine / all.length) * 100 : null };
  };
  const srcShare = sourceScope ? sourceShareIn(months) : null;
  const srcSharePrev =
    sourceScope && prevResult ? sourceShareIn(compareMonthsOf({ allPeriod, yearTotal, months: months || [], curM: selectedMonth })) : null;
  const fmtShare = (v: number | null) => (v == null ? '–' : pctLabel(v));
  const topRow = (rows: [string, number][], skip: string) => rows.find(([k]) => k !== skip);
  const topCat = topRow(breakdowns[0].rows, '기타');
  const topRep = topRow(breakdowns[3].rows, '미지정');
  // 최다 카테고리·담당자의 비교 기간 건수 — 같은 이름이 비교 기간에 몇 건이었는지로 증감을 낸다
  const prevCountOf = (keyOf: (r: QuoteRawRow) => string, key?: string) =>
    prevResult && key ? prevResult.quotes.filter((r) => keyOf(r) === key).length : null;
  const topDetail = (top: [string, number] | undefined, rows: [string, number][]) => {
    const items: [string, string][] = rows.filter((r) => r !== top).slice(0, 2).map(([k, n]) => [k, `${fmt(n)}건`]);
    // 비교 줄이 건수 줄 자리를 쓰므로, 비교가 있으면 건수·비중을 보조 줄 맨 앞으로 옮긴다
    if ((cmpLabel || !items.length) && top) items.unshift(['건수', `${fmt(top[1])}건 (${fmtShare((top[1] / result.quotes.length) * 100)})`]);
    return items.length ? <KpiDetailItems items={items} /> : <KpiDetailItems items={[['건수', '0건']]} />;
  };
  // 자동 인사이트 — 위 KPI 와 같은 값으로 요약하고, 검색 범위 CPA 를 같은 기간 전체 평균과 비교한다.
  // 유입 매체 검색은 광고비·CPA 가 없어 견적만, 키워드는 달 단위라 일·기간 보기에서는 뺀다
  const scopeCpa = !sourceScope && !result.cpaHidden ? result.cpa : 0;
  const overallCpa = months ? cpaInMonths(data.spend, quoteStats.quotes, months, cpaFrom) : cpaSince(data.spend, quoteStats.quotes, cpaFrom).cpa;
  const searchSummary = summaryInsight({
    spend: sourceScope ? 0 : result.cost,
    prevSpend: prevResult && !sourceScope ? prevResult.cost : null,
    quotes: result.quotes.length,
    prevQuotes: prevResult ? prevResult.quotes.length : null,
    cpa: scopeCpa,
    prevCpa: prevResult && scopeCpa ? prevResult.cpa || null : null,
    cmpLabel,
  });
  const searchCpa = dayRange ? null : scopeCpaInsight(scopedQuery, scopeCpa, overallCpa);
  const searchInsights = [
    ...(searchSummary ? [searchSummary] : []),
    ...(searchCpa ? [searchCpa] : []),
    ...(dayRange || sourceScope ? [] : keywordInsights(result.keywords)),
    ...(prevResult && cmpLabel ? quoteInsights(quoteRowsOfRaw(result.quotes), quoteRowsOfRaw(prevResult.quotes), cmpLabel) : []),
  ];
  const monthlyTotal = axis.map((key) => sumBy(chartQuotesAt(key), (r) => r.count));
  // Claude 분석에 함께 보낼 수치 — KPI·비교·추이·견적 구성·상위 캠페인·키워드 (고객 정보·담당자 이름은 넣지 않는다)
  const searchAi = searchAiData({
    query: scopedQuery,
    result,
    prevResult,
    cmpLabel,
    // 전월 동기간 비교(compare)가 있으면 비교 기간이 이미 같은 날짜까지라 따로 자르지 않는다
    openDay: compare ? undefined : aiOpenDay({ selectedMonth, allPeriod, yearTotal, dayRange }),
    months,
    allSpend: data.spend,
    allQuotes: quoteStats.quotes,
    overallCpa,
    sourceScope,
    trend: { labels: axisLabels, spend: axis.map((key) => sumBy(chartSpendAt(key), (r) => r.cost)), quotes: monthlyTotal },
    breakdowns: breakdowns.slice(0, 3),
    campaigns,
  });

  return (
    <View name="search" title={TITLE}>
      <ViewHeader title={`"${query}" ${TITLE}`} highlight={query} description={DESCRIPTION} status={status} />

      {sourceScope ? (
        <KpiSection id="kpiSearch" cmpLabel={cmpLabel} longLabel={yearTotal || !!dayRange}>
          <KpiCard
            label={`${kpiPeriod} 총 견적/판매`}
            value={<QuoteSalesValue quotes={result.quotes.length} sales={periodSales} />}
            cur={result.quotes.length}
            prev={prevResult?.quotes.length}
            cmpLabel={cmpLabel}
            sub={`${sourceScope} 유입`}
            detail={siteDetail}
          />
          <KpiCard
            label={`${kpiPeriod} 유입 점유율`}
            value={fmtShare(srcShare?.pct ?? null)}
            cur={srcShare?.pct ?? null}
            prev={srcSharePrev?.pct ?? null}
            cmpLabel={srcSharePrev ? cmpLabel : undefined}
            deltaUnit="pp"
            detail={
              srcShare ? (
                <KpiDetailItems items={[['이 매체', `${fmt(srcShare.mine)}건`], ['전체 유입', `${fmt(srcShare.all)}건`]]} />
              ) : null
            }
          />
          <KpiCard
            label={`${kpiPeriod} 최다 카테고리`}
            value={topCat ? topCat[0] : '–'}
            cur={topCat ? topCat[1] : null}
            prev={prevCountOf(catKeyOf, topCat?.[0])}
            cmpLabel={topCat ? cmpLabel : undefined}
            sub={topCat ? `${fmt(topCat[1])}건 (${fmtShare((topCat[1] / result.quotes.length) * 100)})` : '카테고리 정보 없음'}
            detail={topDetail(topCat, breakdowns[0].rows)}
          />
          <KpiCard
            label={`${kpiPeriod} 최다 담당자`}
            value={topRep ? topRep[0] : '–'}
            cur={topRep ? topRep[1] : null}
            prev={prevCountOf(repKeyOf, topRep?.[0])}
            cmpLabel={topRep ? cmpLabel : undefined}
            sub={topRep ? `${fmt(topRep[1])}건 (${fmtShare((topRep[1] / result.quotes.length) * 100)})` : '담당자 정보 없음'}
            detail={topDetail(topRep, breakdowns[3].rows)}
          />
        </KpiSection>
      ) : (
      <KpiSection id="kpiSearch" cmpLabel={cmpLabel} longLabel={yearTotal || !!dayRange}>
        <KpiCard
          label={`${kpiPeriod} 광고비`}
          value={`${fmt(result.cost)}원`}
          cur={result.cost}
          prev={prevResult?.cost}
          cmpLabel={cmpLabel}
          sub={`광고그룹 ${fmt(result.groups.length)}개${result.keywordOnlyGroups ? ` · 키워드만 일치 ${fmt(result.keywordOnlyGroups)}개 그룹${result.keywordSpendOmitted ? '(월 단위라 기간 합계에서 뺌)' : ''}` : ''}`}
          detail={mediaCost.length ? <KpiDetailItems items={mediaCost} /> : `광고그룹 ${fmt(result.groups.length)}개`}
        />
        <KpiCard
          label={`${kpiPeriod} 총 견적/판매`}
          value={<QuoteSalesValue quotes={result.quotes.length} sales={periodSales} />}
          cur={result.quotes.length}
          prev={prevResult?.quotes.length}
          cmpLabel={cmpLabel}
          sub={`전체 ${fmt(result.quotes.length)}건`}
          detail={siteDetail}
        />
        <KpiCard
          label={<>{kpiPeriod} <CpaLabel /></>}
          value={result.cpa ? `${fmt(result.cpa)}원` : '–'}
          cur={result.cpa || null}
          prev={prevResult?.cpa || null}
          cmpLabel={cmpLabel}
          sub={cpaLabel}
          detail={
            result.cpa ? (
              <KpiSpendQuoteDetail spend={result.cpaCost} quotes={result.cpaQuotes} />
            ) : (
              <span>{dayRange && !dayCovered ? cpaLabel : result.cpaHidden ? '추적 기간이 달라 계산하지 않음' : cpaLabel}</span>
            )
          }
        />
        <KpiCard
          label={<span data-tip={colTip('전환당 비용')} data-tip-desc="">{kpiPeriod} 전환당 비용</span>}
          value={result.conv > 0 ? `${fmt(result.cost / result.conv)}원` : '–'}
          cur={convCost(result)}
          prev={prevResult ? convCost(prevResult) : null}
          cmpLabel={cmpLabel}
          sub={result.conv > 0 ? `광고비 ÷ 광고전환 ${fmt(result.conv)}건` : '광고전환이 없어 계산하지 않습니다'}
          detail={<KpiDetailItems items={[['클릭', result.clk], ['광고전환', result.conv], ['CTR', ctrText(result.clk, result.imp)]]} />}
        />
      </KpiSection>
      )}

      <InsightPanel name="search" aiPage={`검색 결과: ${scopedQuery}`} aiData={searchAi} aiClosed={isClosedAiPeriod({ selectedMonth, allPeriod, yearTotal, dayTo: dayRange?.to })} items={searchInsights} basis={periodLabel} foot={INSIGHT_FOOT_SEARCH} />

      {catTabs.length > 0 && (
        <TabBar className="search-cat-tabs" id="searchCatTabs" role="group" aria-label="카테고리별로 보기">
          <TabButton className="btn-search-cat" data-btn="search-cat-all" active={!activeCat} label="전체" count={baseResult?.quotes.length} onClick={() => selectCat(null)} />
          {catTabs.map(([k, n]) => (
            <TabButton key={k} className="btn-search-cat" data-btn="search-cat" active={activeCat === k} label={k} count={n} onClick={() => selectCat(k)} />
          ))}
        </TabBar>
      )}

      {dayRange && (
        <ViewNote>
          {dayCovered
            ? '※ 선택 날짜 기준 · 키워드·소재는 월 단위 · 비교 없음'
            : `※ 광고 지표는 ${monthsOfRange(dayRange).map(mLabel).join('·')} 전체(일별 수집 전) · 비교·CPA 없음`}
        </ViewNote>
      )}

      {sourceScope ? (
        <ViewNote>
          ※ {periodLabel} 기준 · 유입 매체 "{sourceScope}" 견적만 (2026.10.12부터) · 광고비·CPA 없음
        </ViewNote>
      ) : (
      <ViewNote>
          ※ {periodLabel} 기준 · 이름·카테고리·매체 일치 합계 · CPA는 추정({cpaLabel})
      </ViewNote>
      )}

      <ChartTableToggle value={trendMode} onChange={setTrendMode} />
      {trendMode === 'table' ? (
        <>
          {sourceScope ? (
            <TrendTable
              id="tbSearchSourceTotal"
              title={allPeriod ? '연도별 견적 접수' : '월별 견적 접수'}
              subtitle="(단위: 건)"
              nameLabel="유입 매체"
              labels={axisLabels}
              activeColumns={activeColumns}
              series={[{ k: sourceScope, c: sourceColorVar(sourceScope), v: monthlyTotal }].filter((s) => s.v.some((x) => x))}
              restLabels={restLabels}
              emptyMessage="일치하는 견적이 없습니다."
            />
          ) : (
            <TrendTable
              id="tbSearchSpend"
              title={allPeriod ? '연도별 광고비' : '월별 광고비'}
              subtitle="(단위: 원)"
              nameLabel="매체"
              labels={axisLabels}
              activeColumns={activeColumns}
              series={spendSeries.map((s) => ({ k: s.k, c: s.c, v: s.raw }))}
              restLabels={restLabels}
              emptyMessage="일치하는 광고비가 없습니다."
            />
          )}
          <TrendTable
            id="tbSearchQuotes"
            title={sourceScope ? (allPeriod ? '연도별 카테고리별 견적 접수' : '카테고리별 월별 견적 접수') : allPeriod ? '연도별 견적 접수' : '월별 견적 접수'}
            subtitle="(단위: 건)"
            nameLabel="카테고리"
            labels={axisLabels}
            activeColumns={activeColumns}
            series={quoteSeries}
            restLabels={restLabels}
            emptyMessage="일치하는 견적이 없습니다."
          />
        </>
      ) : (
      <div className="grid">
        {sourceScope ? (
          // 광고비는 유입 매체와 이어지지 않으므로, 이 매체의 견적 접수 추이를 왼쪽에 둔다
          <MultiChart
            id="chSearchSourceTotal"
            title={allPeriod ? '연도별 견적 접수' : '월별 견적 접수'}
            labels={axisLabels}
            series={[{ k: sourceScope, c: sourceColorVar(sourceScope), v: monthlyTotal }].filter((s) => s.v.some((x) => x))}
            unit="건"
            partialLast={isOpenPeriod(axis.at(-1))}
            emptyMessage="일치하는 견적이 없습니다."
          />
        ) : (
          <MultiChart
            id="chSearchSpend"
            title={allPeriod ? '연도별 광고비' : '월별 광고비'}
            labels={axisLabels}
            series={spendSeries}
            unit="만원"
            partialLast={isOpenPeriod(axis.at(-1))}
            emptyMessage="일치하는 광고비가 없습니다."
          />
        )}
        <MultiChart
          id="chSearchQuotes"
          title={sourceScope ? (allPeriod ? '연도별 카테고리별 견적 접수' : '카테고리별 월별 견적 접수') : allPeriod ? '연도별 견적 접수' : '월별 견적 접수'}
          labels={axisLabels}
          series={quoteSeries}
          unit="건"
          partialLast={isOpenPeriod(axis.at(-1))}
          emptyMessage="일치하는 견적이 없습니다."
        />
      </div>
      )}

      {proposals.modals}
      <Card name="search-list" id="search-list">
        <h3>일치 항목</h3>
        <TabBar>
          {TABS.map((t) => (
            <TabButton
              key={t.id}
              className="btn-search-tab"
              data-btn={`search-tab-${t.id}`}
              active={activeTab === t.id}
              label={t.label}
              count={counts[t.id]}
              disabled={!counts[t.id]}
              title={counts[t.id] ? undefined : '일치하는 결과가 없습니다'}
              onClick={() => changeTab(t.id)}
            />
          ))}
        </TabBar>

        {activeTab === 'groups' && (
          <KeywordAccordionTable
            title="캠페인·광고그룹"
            detailed
            topGroups={adGroups}
            campaigns={campaigns}
            month={selectedMonth}
            periodLabel={periodLabel}
            media="all"
            type="SA"
            kwTabIdx={campTab}
            onChangeTab={setCampTab}
            proposalCell={proposals.cell}
          />
        )}

        {activeTab === 'ads' && (
          <AdCreativesList site={data.site ?? 'itket'} groups={adCreatives} stats={adStats} loading={false} periodLabel={periodLabel} media="all" type="SA" />
        )}

        {activeTab === 'keywords' && (
          <>
            <SearchKeywordTable keywords={result.keywords} limit={limit} sortKey={kKey} order={kOrd} onSort={kSort} proposalCell={proposals.cell} />
            <ShowMoreButton noun="키워드" total={counts.keywords} expanded={showAll} onToggle={() => setShowAll((v) => !v)} />
            <TableFootnote
              unit="원·회"
              basis={`산출 근거: ${periodLabel} 실적 합계 · 입찰가·품질지수는 최근 달 값 · CTR = 클릭 ÷ 노출 · 평균 CPC = 광고비 ÷ 클릭`}
              sources={[<AdApiSource key="src" prefix="출처:" suffix="API" />]}
            />
          </>
        )}

        {activeTab === 'sales' && (
          // 판매 현황의 '판매 제품' 표를 일치한 주문 줄만으로 — 주문자 정보 규칙도 판매 현황과 같다
          <PurchasedGoodsTable
            key={`${scopedQuery}|${periodLabel}`}
            embedded
            lines={result.salesLines}
            months={[...new Set(result.salesLines.map((l) => l.month))]}
            periodLabel={periodLabel}
          />
        )}

        {activeTab === 'quotes' && (
          <>
            <SearchQuoteBreakdown
              breakdowns={breakdowns}
              expanded={breakdownAll}
              hiddenCount={breakdownHidden}
              onToggle={() => setBreakdownAll((v) => !v)}
              actionOf={refineOf}
              actionTitleOf={(_, k) => `${k} 탭으로 보기`}
            />

            {isLoggedIn ? (
              <>
                {/* 견적 현황의 '견적 접수 목록'과 같은 표·필터·페이지 — 줄을 누르면 상세가 펼쳐진다 */}
                <QuoteListTable
                  embedded
                  tableId="tbSearchQuoteList"
                  rows={result.quotes}
                  periodLabel={periodLabel}
                  resetKey={`${scopedQuery}|${periodLabel}`}
                  initialOrder="desc"
                  renderDetail={(r, id, span) => <SearchQuoteDetailRow quote={r} rowKey={id} detailId={id} colSpan={span} />}
                />
                {result.mentionQuotes.length > 0 && (
                  // 제목·고객 정보에만 검색어가 있고 카테고리가 다른 견적 — 통계(KPI·CPA·추이)에는 넣지 않고 참고로만 펼쳐 본다
                  <div className="search-mention" id="searchMention">
                    <MoreButton
                      label={`통계에서 뺀 다른 카테고리 견적 ${fmt(result.mentionQuotes.length)}건 (참고)`}
                      open={mentionOpen}
                      dataBtn="search-mention"
                      onClick={() => setMentionOpen((v) => !v)}
                    />
                    {mentionOpen && (
                      <SearchQuoteTable
                        id="tbSearchMentionQuotes"
                        quotes={result.mentionQuotes}
                        sortKey={qKey}
                        order={qOrd}
                        onSort={qSort}
                        openQuotes={openQuotes}
                        onToggle={toggleQuote}
                      />
                    )}
                  </div>
                )}
              </>
            ) : (
              <p className="its-legend-note search-login-note">
                견적 제목과 고객 정보는 로그인 후 확인할 수 있습니다.{' '}
                <Button variant="link" className="btn-search-login" id="btn-search-login" data-btn="search-login" onClick={onLogin}>
                  로그인
                </Button>
              </p>
            )}
            <TableFootnote
              unit="건"
              basis="산출 근거: 제목·카테고리·유입 매체·담당자 일치 건 · 카테고리 이름과 맞는 검색어는 그 카테고리 견적만 집계 (매체 추적은 2026.10.12부터)"
            />
          </>
        )}
      </Card>
    </View>
  );
};
