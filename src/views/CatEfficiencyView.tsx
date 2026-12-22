import React, { useMemo, useState } from 'react';
import { TabBar, TabButton } from '../components/common/TabButton';
import type { CategoryMap, DashboardData, SiteId, SyncStatus } from '../types/dashboard';
import {
  buildCategoryBarItems,
  catSum,
  cpaRankByCat1,
  fmt,
  fmtWon,
  mLabel,
  prevM,
  LEGACY_ONLY_CATS,
  quoteCountFor,
  sumBy,
  THIS_M,
} from '../utils/format';
import { SOURCE_LINKS } from '../utils/constants';
import { CompareLegend } from '../components/common/Legend';
import type { DayPeriod, MonthToDateCompare } from '../utils/dayRange';
import { View } from '../components/common/View';
import { ViewNote } from '../components/common/Note';
import { ViewHeader, SecSrc, type SourceLinkItem } from '../components/common/ViewHeader';
import { KpiCard, KpiDetailItems, KpiPlaceholder, KpiSection } from '../components/charts/KpiCard';
import { CategoryBarChart } from '../components/charts/CategoryBarChart';
import {
  CategoryFilter,
  buildCategoryFilter,
  filterByCategory,
  matchesCategory,
  useCategoryFilterState,
} from '../components/common/CategoryFilter';
import { PeriodNavSlot } from '../components/common/PeriodNav';
import { CpaRankList } from '../components/cat-efficiency/CpaRankList';
import { CatEfficiencyTable } from '../components/cat-efficiency/CatEfficiencyTable';
import { ShowMoreButton } from '../components/common/MoreButton';
import { Card } from '../components/common/Card';
import { EmptyState } from '../components/common/EmptyState';
import { cmpLabelOf, compareMonthsOf, dotYm, inMonths, periodMonthsOf, periodStartsOf, yearRangeLabel, ymLabel } from '../utils/allPeriod';
import { useQuoteStats } from '../hooks/useQuoteStats';
import { adQuoteFirstMonth, isAdQuoteSource } from '../utils/quoteOrigin';
import { InsightPanel } from '../components/common/InsightPanel';
import { isClosedAiPeriod } from '../utils/aiFacts';
import { categoryInsights, groupCat1, INSIGHT_FOOT_CAT, MIN_QUOTES_FOR_SCALE } from '../utils/insights';
import { categoryKeyScope } from '../utils/search';
import { useShowMore } from '../hooks/useShowMore';

interface CatEfficiencyViewProps {
  /** 이름(카테고리·키워드·캠페인)을 누르면 그 이름으로 검색 결과를 연다 — App 의 searchFromName */
  onSearchName?: (query: string) => void;
  data: DashboardData;
  categoryMap: CategoryMap;
  status: SyncStatus;
  selectedMonth?: string;
  /** 기간 선택이 '전체' */
  allPeriod?: boolean;
  /** 월 선택이 '전체' — selectedMonth 는 그 연도의 마지막 달이다 */
  yearTotal?: boolean;
  /** 일·기간 보기일 때 기간 문구·일수 (월 단위 보기면 없음) */
  period?: DayPeriod;
  /** 진행 중인 달 보기의 비교 기준 — 주면 증감을 전월 동기간(전월 1일~같은 날짜)과 비교한 것으로 표기한다 */
  compare?: MonthToDateCompare;
  /** 연도 합계의 진행 중인 달을 작년 같은 날짜까지로 자르지 못해 전년 비교를 숨긴다 (useDayPeriodData) */
  noYearCompare?: boolean;
  /** 진행 중인 달을 전월 같은 날짜와 비교할 때의 기준 */
}

const CAT_EFF_SOURCES: SourceLinkItem[] = [
  SOURCE_LINKS.googleAds,
  SOURCE_LINKS.naverSearchAd,
  SOURCE_LINKS.masterSheet,
  { label: '광고비·클릭·전환 + 고도몰 견적 시트 교차 집계' },
];

/** 행을 month 값별로 나눈다 */
function groupByMonth<T extends { month: string }>(rows: T[]): Map<string, T[]> {
  const out = new Map<string, T[]>();
  rows.forEach((r) => {
    const list = out.get(r.month);
    if (list) list.push(r);
    else out.set(r.month, [r]);
  });
  return out;
}

/** 같은 키로 다시 부르면 처음 계산한 값을 돌려준다 (한 번 렌더하는 동안만 쓴다) */
function memoByKey(f: (k: string) => number): (k: string) => number {
  const cache = new Map<string, number>();
  return (k) => {
    let v = cache.get(k);
    if (v === undefined) {
      v = f(k);
      cache.set(k, v);
    }
    return v;
  };
}

/** 화면 설명 — 아이티켓은 zbyhp·cadkorea·전화문의 견적을 합산하고, 다른 사이트는 그 사이트 견적만 */
const catEffDescription = (site?: SiteId) =>
  `카테고리별 광고비 소진 대비 견적 획득 성과 및 견적당 광고비(CPA) 비교 (견적은 ${site === 'oncore' ? '온코어' : '아이티켓·zbyhp·cadkorea·전화문의 합산'})`;

export const CatEfficiencyView: React.FC<CatEfficiencyViewProps> = ({
  data,
  onSearchName,
  categoryMap,
  status,
  selectedMonth,
  allPeriod = false,
  yearTotal = false,
  period,
  compare,
  noYearCompare = false,
}) => {
  const catState = useCategoryFilterState();
  const more = useShowMore();
  // 요약(소진 비교·CPA 순위) / 상세 표 탭 (2026-12-04) — 카테고리 필터는 두 탭에 함께 걸린다
  const [tab, setTab] = useState<'summary' | 'table'>('summary');
  // 견적은 아이티켓에 다른 사이트(zbyhp·cadkorea)와 전화문의를 더한 값으로 센다 (2026-11-06 사용자 결정: 모든 견적 지표 합산)
  const quoteRows = useQuoteStats(data).quotes;
  // 달별 견적·광고비 행 — 달마다 전체 행을 다시 거르지 않도록 한 번만 나눠 둔다 (달 안의 행 순서는 원본 그대로)
  const quotesByMonth = useMemo(() => groupByMonth(quoteRows), [quoteRows]);
  const spendByMonth = useMemo(() => groupByMonth(data.spend), [data.spend]);

  if (!data.spend.length) {
    return (
      <View name="cat-efficiency" title="카테고리 효율">
        <ViewHeader
          title="카테고리 효율 분석"
          description={catEffDescription(data.site)}
          status={status}
        />
        <KpiSection id="kpiCatEff">
          <KpiPlaceholder label="카테고리 데이터" message="데이터 연결 필요" />
        </KpiSection>
        <Card name="empty" id="cat-empty">
          <EmptyState message="취합된 데이터가 없습니다." />
        </Card>
      </View>
    );
  }

  const allMonths = [...new Set(data.spend.map((r) => r.month))].sort();
  const curM =
    (selectedMonth && allMonths.includes(selectedMonth) ? selectedMonth : undefined) ||
    selectedMonth ||
    allMonths.filter((m) => m <= THIS_M).pop() ||
    allMonths[allMonths.length - 1];
  const pv = prevM(curM);

  // 기준 기간: 한 달, 연도 합계(1월~마지막 달), 또는 전체 기간. 비교 대상은 전월·전년 같은 달들이고 전체 기간은 없다
  // 이 화면은 광고비와 견적을 맞대는 지표가 중심이라, 전체 기간은 둘 다 있는 달부터만 합산한다
  const cpaFrom = periodStartsOf(data).cpaFrom;
  const efficiencyMonths = [...new Set([...data.spend, ...quoteRows].map((r) => r.month))]
    .filter((mo) => mo && mo >= cpaFrom)
    .sort();
  const curMonths = periodMonthsOf({ allPeriod, yearTotal, all: efficiencyMonths, curM });
  // 비교하지 않는 기간 — 전체 기간, 또는 연도 합계의 진행 중인 달을 작년 같은 날짜까지로 자르지 못한 때 (2026-12-04 사용자 결정)
  const noCmp = allPeriod || (yearTotal && noYearCompare);
  const prevMonths = compareMonthsOf({ allPeriod: noCmp, yearTotal, months: curMonths, curM });
  const periodLabel = allPeriod ? `${dotYm(cpaFrom)} 이후` : yearTotal ? yearRangeLabel(curM) : period ? period.label : mLabel(curM);
  const prevLabel = yearTotal ? '전년 동기' : period ? period.cmpLabel : compare ? compare.cmpLabel : mLabel(pv);

  const rowsCur = data.spend.filter(inMonths(curMonths));
  const rowsPrev = data.spend.filter(inMonths(prevMonths));
  const catSpendCur = catSum(categoryMap, rowsCur, (r) => r.cost);
  const catSpendPrev = catSum(categoryMap, rowsPrev, (r) => r.cost);
  const catClk = catSum(categoryMap, rowsCur, (r) => r.clk);
  const catConv = catSum(categoryMap, rowsCur, (r) => r.conv);

  // quoteCountFor 는 한 달 치 기준이라, 여러 달은 달별로 계산해 더한다 (월별 화면의 합과 맞도록)
  const monthlyInputs = curMonths.map((mo) => ({
    rows: quotesByMonth.get(mo) || [],
    spend: allPeriod || yearTotal ? catSum(categoryMap, spendByMonth.get(mo) || [], (r) => r.cost) : catSpendCur,
  }));
  // 카테고리별 견적 수는 정렬 비교·표·차트에서 여러 번 쓰여 한 번만 계산한다
  const qOf = memoByKey((c: string) => sumBy(monthlyInputs, (m) => quoteCountFor(m.rows, c, m.spend)));

  const curQuotes = monthlyInputs.flatMap((m) => m.rows);
  // 견적 시트의 옛 분류(서버·워크스테이션…)는 역매핑(quoteCountFor)으로 처리하므로 allCatKeys에서 제외
  const legacyCatSet = LEGACY_ONLY_CATS;

  const allCatKeys = [
    ...new Set([
      ...Object.keys(catSpendCur),
      ...Object.keys(catSpendPrev),
      ...curQuotes.map((r) => r.category).filter((c): c is string => !!c && !legacyCatSet.has(c)),
    ]),
  ].sort((a, b) => (catSpendCur[b] || 0) - (catSpendCur[a] || 0) || qOf(b) - qOf(a));

  // 1차/2차 카테고리 필터 — 선택하면 표·차트·KPI·합계가 해당 카테고리만으로 다시 계산된다
  const catFilter = buildCategoryFilter(allCatKeys, catState);
  const isFiltered = !!(catFilter.cat1 || catFilter.cat2);
  const catKeys = allCatKeys.filter((k) => matchesCategory(k, catFilter.cat1, catFilter.cat2));

  const totSpend = isFiltered
    ? sumBy(catKeys, (k) => catSpendCur[k] || 0)
    : sumBy(rowsCur, (r) => r.cost);
  const totQuotes = isFiltered
    ? sumBy(catKeys, (k) => qOf(k))
    : sumBy(curQuotes, (r) => r.count);

  // 광고 유입 견적 — 유입 경로가 네이버(광고)·구글(광고)인 견적만, 유입 경로를 처음 기록한 달부터.
  // 그 전 달은 광고 유입이 0 으로 보여 광고비만 남으므로 분자(광고비)도 기록한 달만 센다
  const adFrom = adQuoteFirstMonth(quoteRows);
  const adMonths = adFrom ? curMonths.filter((mo) => mo >= adFrom) : [];
  const adInputs = adMonths.map((mo) => ({
    rows: (quotesByMonth.get(mo) || []).filter((r) => isAdQuoteSource(r.source)),
    spend: catSum(categoryMap, spendByMonth.get(mo) || [], (r) => r.cost),
  }));
  const adQOf = memoByKey((c: string) => sumBy(adInputs, (m) => quoteCountFor(m.rows, c, m.spend)));
  const adCostOf = (c: string) => sumBy(adInputs, (m) => m.spend[c] || 0);
  const totAdQuotes = isFiltered ? sumBy(catKeys, adQOf) : sumBy(adInputs.flatMap((m) => m.rows), (r) => r.count);
  const totAdCost = isFiltered ? sumBy(catKeys, adCostOf) : sumBy(adInputs, (m) => sumBy(Object.values(m.spend), (v) => v));

  const catData = catKeys.map((k) => {
    const cost = catSpendCur[k] || 0;
    const prevCost = catSpendPrev[k] || 0;
    const quotes = qOf(k);
    const clk = catClk[k] || 0;
    const conv = catConv[k] || 0;
    // 광고비가 없으면 CPA 를 내지 않는다 — 0원은 공짜 전환처럼 읽히고 CPA 오름차순 맨 위로 온다 (매체 광고비 화면과 같은 기준)
    const cpa = cost > 0 && quotes > 0 ? cost / quotes : null;
    const adQuotes = adQOf(k);
    const adCost = adCostOf(k);
    return {
      adQuotes,
      adCost,
      adCpa: adCost > 0 && adQuotes > 0 ? adCost / adQuotes : null,
      k,
      cost,
      prevCost,
      quotes,
      clk,
      conv,
      cpa,
      share: totSpend > 0 ? (cost / totSpend) * 100 : 0,
    };
  });

  const topSpendCat = catData[0];
  const topQuoteCat = catData.filter((c) => c.quotes > 0).sort((a, b) => b.quotes - a.quotes)[0]; // 견적이 없으면 '–'
  const cpaRank = cpaRankByCat1(catData);
  // 최고 효율: 평소에는 목록과 같은 1차 기준, 1차를 고르면 그 안의 2차끼리 비교한다. '기타'는 제품군이 아니라 뺀다
  const bestCpaPool = catFilter.cat1
    ? (() => {
        // 1차 필터를 고른 경우: 2차(YYYY > ZZZ 형태)만 비교한다
        // cost>0·quotes>0 조건을 만족하는 2차가 없으면 집계 CPA를 단일 항목으로 반환 (1차 직접 항목의 편향 방지)
        const asSorted = (pool: typeof catData) =>
          pool
            .filter((c) => c.cost > 0 && c.quotes > 0)
            .map((c) => ({ k: c.k, cpa: c.cost / c.quotes, quotes: c.quotes }))
            .sort((a, b) => a.cpa - b.cpa);
        const sub2 = asSorted(catData.filter((c) => c.k.includes(' > ')));
        if (sub2.length) return sub2;
        const aggQ = sumBy(catData, (c) => c.quotes);
        const aggC = sumBy(catData, (c) => c.cost);
        return aggQ > 0 ? [{ k: catFilter.cat1, cpa: aggC / aggQ, quotes: aggQ }] : [];
      })()
    : cpaRank;
  // 1차 필터 활성 시에는 집계 항목 자체가 KPI이므로 '기타' 제외를 적용하지 않는다.
  // 견적 1~2건은 우연일 수 있어 자동 인사이트와 같은 최소 건수(MIN_QUOTES_FOR_SCALE) 이상인 항목을 먼저 고르고, 없으면 전체에서 고른다
  const bestCpaOf = (pool: typeof bestCpaPool) => (catFilter.cat1 ? pool[0] : pool.find((c) => c.k.split(' > ').pop() !== '기타'));
  const bestCpaCat = bestCpaOf(bestCpaPool.filter((c) => c.quotes >= MIN_QUOTES_FOR_SCALE)) || bestCpaOf(bestCpaPool);
  const avgCpa = totQuotes > 0 ? totSpend / totQuotes : 0;

  // KPI 비교 기준: 월 선택은 전월, 연도 전체는 전년 동기. 전체 기간은 비교하지 않는다
  const cmpLabel = cmpLabelOf({ allPeriod: noCmp, yearTotal, period: period ?? compare });
  const prevInputs = prevMonths.map((mo) => ({
    rows: quotesByMonth.get(mo) || [],
    spend: catSum(categoryMap, spendByMonth.get(mo) || [], (r) => r.cost),
  }));
  const qPrevOf = memoByKey((c: string) => sumBy(prevInputs, (m) => quoteCountFor(m.rows, c, m.spend)));
  const cpaOf = (cost: number, quotes: number) => (cost > 0 && quotes > 0 ? cost / quotes : null);
  // 최고 효율은 1차 합산일 수 있어 그 아래 2차까지 더해 같은 기준으로 비교한다
  const bestPrevKeys = bestCpaCat ? allCatKeys.filter((k) => k === bestCpaCat.k || k.startsWith(`${bestCpaCat.k} > `)) : [];
  const bestPrevCpa = cpaOf(sumBy(bestPrevKeys, (k) => catSpendPrev[k] || 0), sumBy(bestPrevKeys, qPrevOf));
  const totSpendPrev = isFiltered ? sumBy(catKeys, (k) => catSpendPrev[k] || 0) : sumBy(rowsPrev, (r) => r.cost);
  const totQuotesPrev = isFiltered ? sumBy(catKeys, qPrevOf) : sumBy(prevInputs.flatMap((m) => m.rows), (r) => r.count);
  const sharePct = (n: number, total: number) => `${(total > 0 ? (n / total) * 100 : 0).toFixed(1)}%`;
  const noCompareSub = noCmp ? periodLabel : undefined;

  const fullList = buildCategoryBarItems(
    filterByCategory(catSpendCur, catFilter.cat1, catFilter.cat2),
    filterByCategory(catSpendPrev, catFilter.cat1, catFilter.cat2),
    qOf,
    true,
    Infinity
  );

  // 기간·카테고리 필터를 바꾸면 다시 접는다
  more.resetOn(`${allPeriod ? 'ALL' : yearTotal ? `Y${curM}` : curM}|${catFilter.cat1}|${catFilter.cat2}`);
  const list = more.shown(fullList);

  const totClk = isFiltered ? sumBy(catKeys, (k) => catClk[k] || 0) : sumBy(rowsCur, (r) => r.clk);
  const totConv = isFiltered ? sumBy(catKeys, (k) => catConv[k] || 0) : sumBy(rowsCur, (r) => r.conv);

  return (
    <View name="cat-efficiency" title="카테고리 효율">
      <ViewHeader
        title="카테고리 효율 분석"
        description={catEffDescription(data.site)}
        status={status}
      />

      <KpiSection id="kpiCatEff" cmpLabel={cmpLabel} longLabel={yearTotal || !!period}>
        <KpiCard
          label="최다 집행 카테고리"
          value={topSpendCat?.k || '–'}
          cur={topSpendCat?.cost}
          prev={topSpendCat?.prevCost}
          cmpLabel={cmpLabel}
          sub={noCompareSub}
          detail={topSpendCat ? <KpiDetailItems items={[['광고비', fmtWon(topSpendCat.cost)], ['비중', sharePct(topSpendCat.cost, totSpend)]]} /> : <KpiDetailItems items={[['광고비', '0원'], ['비중', '0%']]} />}
        />
        <KpiCard
          label="최다 견적 카테고리"
          value={topQuoteCat?.k || '–'}
          cur={topQuoteCat?.quotes}
          prev={topQuoteCat ? qPrevOf(topQuoteCat.k) : null}
          cmpLabel={cmpLabel}
          sub={noCompareSub}
          detail={topQuoteCat ? <KpiDetailItems items={[['견적', `${fmt(topQuoteCat.quotes)}건`], ['비중', sharePct(topQuoteCat.quotes, totQuotes)]]} /> : <KpiDetailItems items={[['견적', '0건'], ['비중', '0%']]} />}
        />
        <KpiCard
          label="최고 효율 (최저 CPA)"
          value={bestCpaCat?.k || '–'}
          cur={bestCpaCat?.cpa}
          prev={bestPrevCpa}
          cmpLabel={cmpLabel}
          sub={noCompareSub}
          detail={bestCpaCat ? <KpiDetailItems items={[['건당', `${fmt(bestCpaCat.cpa)}원`], ['견적', `${fmt(bestCpaCat.quotes)}건`]]} /> : <KpiDetailItems items={[['건당', '–'], ['견적', '0건']]} />}
        />
        <KpiCard
          label={`${periodLabel} 전체 평균 CPA`}
          value={avgCpa ? `${fmt(avgCpa)}원` : '–'}
          cur={avgCpa || null}
          prev={cpaOf(totSpendPrev, totQuotesPrev)}
          cmpLabel={cmpLabel}
          sub={noCompareSub}
          detail={<KpiDetailItems items={[['광고비', fmtWon(totSpend)], ['견적', `${fmt(totQuotes)}건`]]} />}
        />
      </KpiSection>

      {/* 1차를 고르면 그 안의 2차끼리, 아니면 1차끼리 비교한다 (최고 효율 KPI 와 같은 단위) */}
      <InsightPanel
        name="cat-eff"
        aiPage="카테고리 효율"
        aiScope={[catFilter.cat1, catFilter.cat2].join('/')}
        aiClosed={isClosedAiPeriod({ selectedMonth, allPeriod, yearTotal, dayTo: period?.range.to })}
        items={categoryInsights(catFilter.cat1 ? catData.filter((c) => c.k.includes(' > ')) : groupCat1(catData))}
        basis={catFilter.cat1 ? `${periodLabel} · ${catFilter.cat1}` : periodLabel}
        foot={INSIGHT_FOOT_CAT}
        onSelectCategory={onSearchName && ((k: string) => onSearchName(categoryKeyScope(k)))}
        onSelectKeyword={onSearchName}
      />

      <PeriodNavSlot active={!!catFilter.cat1} onReset={() => catState.setCat1('')}>
        <CategoryFilter filter={catFilter} />
      </PeriodNavSlot>

      {allPeriod && (
        <ViewNote>
          ※ {dotYm(cpaFrom)} 이후만 합산 (종합 요약 누적보다 적음)
        </ViewNote>
      )}

      {yearTotal && curMonths[0] < cpaFrom && (
        <ViewNote>
          ※ {dotYm(cpaFrom)} 이전 CPA는 부정확할 수 있음
        </ViewNote>
      )}

      <TabBar className="cat-eff-tabs" id="catEffTabs" role="group" aria-label="카테고리 효율 보기">
        <TabButton className="btn-cat-eff-tab" data-btn="cat-eff-summary" active={tab === 'summary'} label="요약" onClick={() => setTab('summary')} />
        <TabButton className="btn-cat-eff-tab" data-btn="cat-eff-table" active={tab === 'table'} label="상세 표" onClick={() => setTab('table')} />
      </TabBar>

      {tab === 'summary' && (
        <div className="grid">
          <Card
            name="cat-spend"
            id="cat-spend"
            titleId="ttCatEff"
            title="카테고리별 광고비 소진 비교"
            subtitle={noCmp ? `(${periodLabel})` : `(${periodLabel} vs ${prevLabel})`}
          >
            <CategoryBarChart
              id="chCatEff"
              list={list}
              hidePrev={noCmp}
              curLabel={yearTotal ? periodLabel : undefined}
              totalCur={sumBy(fullList, (c) => c.cur)}
              totalPrev={sumBy(fullList, (c) => c.prev)}
              prevLabel={!noCmp && (yearTotal || period || compare) ? prevLabel : undefined}
              onSelect={onSearchName && ((k) => onSearchName(categoryKeyScope(k)))}
            />
            <CompareLegend
              unit="만원"
              curLabel={allPeriod || yearTotal || period ? periodLabel : '기준월'}
              prevLabel={noCmp ? undefined : yearTotal || period || compare ? prevLabel : '전월'}
            />
            <ShowMoreButton {...more.buttonProps(fullList.length)} />
          </Card>
          <CpaRankList sortedCats={cpaRank} periodLabel={periodLabel} />
        </div>
      )}

      {tab === 'table' && (
        <CatEfficiencyTable
          site={data.site ?? 'itket'}
          proposalPeriod={allPeriod || yearTotal || period ? periodLabel : ymLabel(curM)}
          catData={catData}
          periodLabel={periodLabel}
          totSpend={totSpend}
          totClk={totClk}
          totConv={totConv}
          totQuotes={totQuotes}
          avgCpa={avgCpa}
          totAdQuotes={adFrom ? totAdQuotes : undefined}
          totAdCost={totAdCost}
          adFrom={adFrom}
        />
      )}
      <SecSrc sources={CAT_EFF_SOURCES} />
    </View>
  );
};
