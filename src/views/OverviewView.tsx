import React, { useRef, useState } from 'react';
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
import { cmpCaptionOf, type DayPeriod, type DayRange, type MonthToDateCompare } from '../utils/dayRange';
import { View } from '../components/common/View';
import { PendingTag } from '../components/common/Muted';
import { ViewNote } from '../components/common/Note';
import { ViewHeader, SecSrc, type SourceLinkItem } from '../components/common/ViewHeader';
import { KpiCard, KpiDetailItems, KpiSpendQuoteDetail, KpiPlaceholder, KpiSection, QuoteSalesValue } from '../components/charts/KpiCard';
import { originGroupCounts } from '../utils/quoteOrigin';
import { colTip } from '../utils/columnTips';
import { GODOMALL_GOODS, GODOMALL_ORDERS, goodsInMonth, goodsTotalsInRange, salesInMonths, salesInRange } from '../data/godomallOrders';
import { MultiChart } from '../components/charts/MultiChart';
import { ChartTableToggle } from '../components/common/SegmentedControl';
import { useChartTableMode } from '../hooks/useChartTableMode';
import { TrendTable } from '../components/quotes/TrendTable';
import { CategoryBarChart } from '../components/charts/CategoryBarChart';
import { SourceBarChart } from '../components/charts/SourceBarChart';
import { categoryKeyScope, formatSourceScope } from '../utils/search';
import { LIST_LIMIT, ShowMoreButton } from '../components/common/MoreButton';
import { Card } from '../components/common/Card';
import { cmpLabelOf, dotYm, firstMonth, inMonths, monthsUpTo, periodStartsOf, sameMonthsLastYear, yearRangeLabel, yearsOf } from '../utils/allPeriod';
import { quoteSeriesOf, spendSeriesOf } from '../utils/chartSeries';
import { cpaInMonths, cpaSince } from '../utils/cpa';
import { cat1Stats, categoryInsights, keywordInsights, summaryInsight, INSIGHT_FOOT_CAT_KW, type InsightTotals } from '../utils/insights';
import { InsightPanel } from '../components/common/InsightPanel';
import { isClosedAiPeriod } from '../utils/aiFacts';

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
  /** 진행 중인 달을 전월 같은 날짜와 비교할 때의 기준 */
}

const OVERVIEW_SOURCES: SourceLinkItem[] = [
  SOURCE_LINKS.googleAds,
  SOURCE_LINKS.naverSearchAd,
  SOURCE_LINKS.masterSheet,
  { label: '1시간 자동 동기화' },
];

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
}) => {
  // 견적은 건수·CPA 모두 아이티켓에 다른 사이트(zbyhp·cadkorea)·전화문의를 더한 값으로 센다 (2026-11-06 사용자 결정)
  const stats = useQuoteStats(data);
  const trendStats = useQuoteStats(monthly ?? data);
  const hasSpend = data.spend.length > 0;
  const hasQuotes = data.quotes.length > 0;
  const [visibleCount, setVisibleCount] = useState(LIST_LIMIT);
  const [trendMode, setTrendMode] = useChartTableMode();
  const prevMonthRef = useRef('');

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
  // CPA 는 광고비와 견적이 모두 있는 달(cpaFrom)부터만 계산한다 — 견적 상세 화면과 같은 기준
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
  const { spend: cpaSpend, quotes: cpaQuotes, cpa: allCpa } = cpaSince(data.spend, stats.quotes, starts.cpaFrom);

  // 연도 합계: 1월~선택 연도 최신 달을 전년 같은 달들과 비교한다. CPA 는 전체 기간과 같은 기준으로 계산한다
  const lastYrMonths = sameMonthsLastYear(months);
  const yearLabel = yearRangeLabel(curM);
  const quotesIn = (list: string[]) => sumBy(stats.quotes.filter(inMonths(list)), (r) => r.count);
  const cpaIn = (list: string[]) => cpaInMonths(data.spend, stats.quotes, list, starts.cpaFrom);
  const ytdQuotes = quotesIn(months);
  const ytdCpa = cpaIn(months);
  const ytdValidMonths = months.filter((mo) => mo >= starts.cpaFrom);
  const ytdCpaSpend = sumBy(data.spend.filter(inMonths(ytdValidMonths)), (r) => r.cost);
  const ytdAdQuotes = sumBy(stats.quotes.filter(inMonths(ytdValidMonths)), (r) => r.count);

  // 견적 카드에 함께 보여 줄 고도몰 판매 건수 (구매 상세와 같은 결제완료 기준). 수집 범위 밖의 달은 '–'
  // 일·기간을 고르면 견적도 그 기간만 세므로 판매도 일별 값으로 센다
  const curSales = period ? salesInRange(period.range.from, period.range.to) : salesInMonths([curM]);
  const ytdSales = salesInMonths(months);
  // 전체 누적은 견적과 같은 시작 달부터 센다
  const allSales = salesInMonths(Object.keys(GODOMALL_ORDERS).filter((mo) => mo >= quotesFrom));

  // 광고비 대비 매출 (ROAS) — 쇼핑몰 전체 결제 매출 ÷ 같은 기간 광고비 (2026-12-03).
  // 광고 유입 주문만 가려낸 값이 아니다: 유입 경로 기록은 11-09 부터 일부 주문에만 있어, 추정 없이 셀 수 있는 전체 매출을 쓰고 기준을 툴팁에 밝힌다.
  // 매출은 구매 상세와 같은 결제완료 주문 금액. 수집 범위 밖이면 null('–')
  const amountIn = (list: string[]): number | null => {
    const parts = list.map(goodsInMonth);
    return parts.some(Boolean) ? sumBy(parts, (g) => (g ? sumBy(g, (r) => r.amount) : 0)) : null;
  };
  // 일·기간·전월 동기간 — 주문 줄(결제일)로 다시 센다. 한 달 안의 구간만 (주문 줄을 받은 달만)
  const amountInRange = (r: DayRange): number | null => (r.from.slice(0, 7) === r.to.slice(0, 7) ? goodsTotalsInRange(r.from, r.to)?.amount ?? null : null);
  const roasOf = (amount: number | null, spend: number) => (amount !== null && spend > 0 ? (amount / spend) * 100 : null);
  const curAmount = period ? amountInRange(period.range) : amountIn([curM]);
  const pvAmount = period ? amountInRange(period.prevRange) : compare ? amountInRange(compare.prevRange) : amountIn([pv]);
  const ytdAmount = amountIn(months);
  // 연도 합계에 진행 중인 달이 들면 작년 그 달을 같은 날짜로 자를 주문 줄이 없어 비교하지 않는다
  const lastYrAmount = curM === THIS_M ? null : amountIn(lastYrMonths);
  // 전체 기간 — 매출을 수집한 달끼리만 광고비와 맞춘다 (광고비는 매출 수집 전부터 있다)
  const goodsMonths = Object.keys(GODOMALL_GOODS).filter((mo) => mo >= quotesFrom);
  const allAmount = amountIn(goodsMonths);
  const allAmountSpend = sumBy(data.spend.filter(inMonths(goodsMonths)), (r) => r.cost);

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

  // 광고전환 KPI — 키워드·소재 화면의 기본 보기(전체 매체 · 검색광고 SA)와 같은 기준이라 눌러서 가면 같은 숫자가 보인다
  const convOf = (pred: (mo: string) => boolean) => {
    const rows = data.spend.filter((r) => r.type === 'SA' && pred(r.month));
    const conv = sumBy(rows, (r) => r.conv);
    const cost = sumBy(rows, (r) => r.cost);
    return {
      has: rows.length > 0,
      conv,
      convCost: conv > 0 ? cost / conv : 0,
      naver: sumBy(rows.filter((r) => r.media === 'Naver'), (r) => r.conv),
      google: sumBy(rows.filter((r) => r.media === 'Google'), (r) => r.conv),
    };
  };
  const convCur = convOf(allPeriod ? () => true : yearTotal ? (mo) => months.includes(mo) : (mo) => mo === curM);
  const convPv = allPeriod ? null : convOf(yearTotal ? (mo) => lastYrMonths.includes(mo) : (mo) => mo === pv);
  const convDetail = convCur.conv > 0 ? (
    <KpiDetailItems
      items={[
        ['전환당 비용', `${fmt(convCur.convCost)}원`],
        ['네이버', convCur.naver],
        ['구글', convCur.google],
      ]}
    />
  ) : (
    <KpiDetailItems items={[['전환당 비용', '0원'], ['네이버', convCur.naver], ['구글', convCur.google]]} />
  );
  const convCard = (label: string, cmpLabel?: string) => (
    <KpiCard
      to="keywords"
      label={<span data-tip={colTip('광고전환')} data-tip-desc="">{label}</span>}
      value={convCur.has ? `${fmt(convCur.conv)}건` : '–'}
      cur={cmpLabel && convCur.has ? convCur.conv : null}
      prev={cmpLabel && convPv?.has ? convPv.conv : null}
      cmpLabel={cmpLabel}
      sub="검색광고(SA) 기준"
      detail={convDetail}
    />
  );

  const roasTip = '쇼핑몰(고도몰) 전체 결제 매출 ÷ 같은 기간 광고비. 광고로 들어온 주문만 가려낸 값이 아니라 참고 지표입니다';
  const roasCard = (label: string, amount: number | null, spend: number, sales: number | null, prev?: { amount: number | null; spend: number; cmpLabel?: string }) => {
    const roas = roasOf(amount, spend);
    const pvRoas = prev?.cmpLabel ? roasOf(prev.amount, prev.spend) : null;
    return (
      <KpiCard
        to="purchases"
        label={<span data-tip={roasTip} data-tip-desc="">{label}</span>}
        value={roas === null ? '–' : `${fmt(Math.round(roas))}%`}
        cur={pvRoas === null ? null : roas}
        prev={pvRoas}
        cmpLabel={pvRoas === null ? undefined : prev?.cmpLabel}
        sub="전체 매출 기준"
        detail={<KpiDetailItems items={[['매출', amount === null ? '–' : fmtWon(amount)], ['판매당 광고비', sales ? fmtWon(spend / sales) : '–']]} />}
      />
    );
  };

  const fullList = buildCategoryBarItems(
    catSpendCur,
    allPeriod ? {} : yearTotal ? spendIn(lastYrMonths) : catsMap(pv),
    () => 0,
    false,
    Infinity
  );

  // 월 변경 시 visibleCount 리셋
  const listKey = allPeriod ? 'ALL' : yearTotal ? `Y${curM}` : curM;
  if (prevMonthRef.current !== listKey) {
    prevMonthRef.current = listKey;
    setVisibleCount(LIST_LIMIT);
  }
  const list = fullList.slice(0, visibleCount);

  // 유입 매체 비중
  // 월별: 선택한 달 vs 전월 / 연간: 1~선택월 vs 전년 동기 / 전체 기간: 비교 없음
  const srcRaw = stats.quotesRaw || [];
  const srcCompareLabel = cmpLabelOf({ allPeriod, yearTotal, period: period ?? compare });
  const srcCur = allPeriod
    ? buildSourceShareData(srcRaw, '', stats.quotes)
    : yearTotal
      ? buildSourceShareData(srcRaw, yr, stats.quotes, curM)
      : buildSourceShareData(srcRaw, curM, stats.quotes, curM);
  const srcPrev = allPeriod
    ? undefined
    : yearTotal
      ? buildSourceShareData(srcRaw, String(+yr - 1), stats.quotes, ym(String(+yr - 1), mm))
      : buildSourceShareData(srcRaw, pv, stats.quotes, pv);
  const srcItems = srcPrev ? withSourceCompare(srcCur.items, srcPrev.items) : srcCur.items;

  // 자동 인사이트: KPI 카드와 같은 합계로 요약하고, CPA 를 낼 수 있는 달만으로 카테고리·키워드 추천을 만든다
  const insightTotals: InsightTotals = allPeriod
    ? { spend: allSpend, prevSpend: null, quotes: allQuotes, prevQuotes: null, cpa: allCpa, prevCpa: null }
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

      <KpiSection id="kpiOverview">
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
              detail={<KpiSpendQuoteDetail spend={cpaSpend} quotes={cpaQuotes} />}
            />
            {convCard('전체 광고전환')}
            {roasCard('광고비 대비 매출', allAmount, allAmountSpend, salesInMonths(goodsMonths))}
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
              cmpLabel="전년 동기"
              detail={spendMediaDetail(data.spend.filter((r) => r.month >= ym(yr, 1) && r.month <= curM))}
            />
            <KpiCard to="quotes"
              label={`${yearLabel} 총 견적/판매`}
              value={<QuoteSalesValue quotes={ytdQuotes} sales={ytdSales} />}
              cur={ytdQuotes}
              prev={quotesIn(lastYrMonths)}
              cmpLabel="전년 동기"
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
              cmpLabel="전년 동기"
              detail={<KpiSpendQuoteDetail spend={ytdCpaSpend} quotes={ytdAdQuotes} />}
            />
            {convCard(`${yearLabel} 광고전환`, '전년 동기')}
            {roasCard(`${yearLabel} 광고비 대비 매출`, ytdAmount, ytdSpend, ytdSales, { amount: lastYrAmount, spend: lastYrSpend, cmpLabel: '전년 동기' })}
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
          detail={<KpiSpendQuoteDetail spend={curSpendTot} quotes={curAdQuotes} />}
        />
        {convCard(`${curCaption} 광고전환`, cmp)}
        {roasCard(`${curCaption} 광고비 대비 매출`, curAmount, curSpendTot, curSales, { amount: pvAmount, spend: pvSpendTot, cmpLabel: cmp })}
          </>
        )}
      </KpiSection>

      {allPeriod && (
        <ViewNote>
          ※ 전체 기간 합산. 집계 시작: 견적 {dotYm(quotesFrom)}, 구글 {dotYm(starts.google)}, 네이버 {dotYm(starts.naver)}
          {starts.meta && `, 메타 ${dotYm(starts.meta)}`}. CPA는 {dotYm(starts.cpaFrom)} 이후만 계산합니다.
        </ViewNote>
      )}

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

      <ChartTableToggle value={trendMode} onChange={setTrendMode} />
      {trendMode === 'chart' ? (
      <div className="grid">
        <MultiChart
          id="chOverviewSpend"
          title={allPeriod ? '연도별 광고비 추이' : '월별 광고비 추이'}
          labels={allPeriod ? spendYears.map((y) => `${y}년`) : months.map(mLabel)}
          series={spendSeries}
          unit="만원"
          partialLast={isOpenPeriod(allPeriod ? spendYears.at(-1) : months.at(-1))}
          emptyMessage="취합된 광고비 데이터가 없습니다."
        />
        <MultiChart
          id="chOverviewQuotes"
          title={allPeriod ? '연도별 견적 접수 추이' : '월별 견적 접수 추이'}
          labels={allPeriod ? quoteYears.map((y) => `${y}년`) : months.map(mLabel)}
          series={quoteSeries}
          unit="건"
          partialLast={isOpenPeriod(allPeriod ? quoteYears.at(-1) : months.at(-1))}
          emptyMessage="취합된 견적 데이터가 없습니다."
        />
      </div>
      ) : (
        <>
          {/* 표는 열이 많아 반 칸 대신 한 줄씩. 광고비는 그래프의 만원 대신 원 단위 그대로 */}
          <TrendTable
            id="tbOverviewSpend"
            title={allPeriod ? '연도별 광고비' : '월별 광고비'}
            subtitle="(단위: 원)"
            nameLabel="매체"
            labels={allPeriod ? spendYears.map((y) => `${y}년`) : months.map(mLabel)}
            series={spendSeries.map((s) => ({ k: s.k, c: s.c, v: s.raw }))}
            emptyMessage="취합된 광고비 데이터가 없습니다."
          />
          <TrendTable
            id="tbOverviewQuotes"
            title={allPeriod ? '연도별 견적 접수' : '월별 견적 접수'}
            subtitle="(단위: 건)"
            nameLabel="카테고리"
            labels={allPeriod ? quoteYears.map((y) => `${y}년`) : months.map(mLabel)}
            series={quoteSeries}
            emptyMessage="취합된 견적 데이터가 없습니다."
          />
        </>
      )}

      <div className="grid">
        <Card
          name="overview-cat"
          id="overview-cat"
          titleId="ttOverviewCat"
          title={<>카테고리별 소진 ({allPeriod ? '전체 기간' : yearTotal ? `${yearLabel} vs 전년 동기` : `${curCaption} vs ${pvCaption}`})</>}
        >
          <CategoryBarChart
            id="chOverviewCat"
            list={list}
            hidePrev={allPeriod}
            curLabel={yearTotal ? yearLabel : undefined}
            totalCur={sumBy(fullList, (c) => c.cur)}
            totalPrev={sumBy(fullList, (c) => c.prev)}
            prevLabel={yearTotal ? '전년 동기' : period || compare ? cmp : undefined}
            emptyMessage="취합된 카테고리 데이터가 없습니다."
            onSelect={onSearchName && ((k) => onSearchName(categoryKeyScope(k)))}
          />
          <CompareLegend
            id="lgOverviewCat"
            unit="만원"
            curLabel={allPeriod ? '전체 기간' : `${yearTotal ? yearLabel : period ? period.label : '기준월'} (굵은 막대)`}
            prevLabel={srcCompareLabel}
          />
          <ShowMoreButton
            total={fullList.length}
            expanded={visibleCount >= fullList.length}
            onToggle={() => setVisibleCount((v) => (v >= fullList.length ? LIST_LIMIT : fullList.length))}
          />
        </Card>
        <Card
          name="overview-src"
          id="overview-src"
          title={`유입 매체 비중${allPeriod ? '' : yearTotal ? ` (${yearLabel} vs 전년 동기)` : ` (${curCaption} vs ${pvCaption})`}`}
        >
          <SourceBarChart
            id="chOverviewSrc"
            items={srcItems}
            compareLabel={srcCompareLabel ? (yearTotal ? '전년 동기' : pvCaption) : undefined}
            curLabel={allPeriod ? '전체 기간' : yearTotal ? yearLabel : curCaption}
            emptyMessage="취합된 유입 매체 데이터가 없습니다."
            onSelect={onSearchName && ((k) => onSearchName(formatSourceScope(k)))}
          />
          {srcCompareLabel && (
            <CompareLegend
              className="src-bar-leg"
              curLabel={`${yearTotal ? yearLabel : curCaption} (굵은 막대)`}
              prevLabel={`${yearTotal ? '전년 동기' : pvCaption} (얇은 막대)`}
            />
          )}
        </Card>
      </div>
      <SecSrc sources={OVERVIEW_SOURCES} />
    </View>
  );
};
