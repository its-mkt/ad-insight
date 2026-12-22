import React, { useMemo, useState } from 'react';
import type {
  AdRow,
  CategoryMap,
  DashboardData,
  SyncStatus,
} from '../types/dashboard';
import { catSum, catsOf, ctrText, fmt, fmtWon, sumBy, THIS_M } from '../utils/format';
import { adStatKey, groupAdsByAdgroup, selectRoundRobinAds, type AdStat } from '../utils/creativeImage';
import { SOURCE_LINKS } from '../utils/constants';
import type { DayPeriod, MonthToDateCompare } from '../utils/dayRange';
import { View } from '../components/common/View';
import { ViewNote } from '../components/common/Note';
import { ViewHeader, SecSrc, type SourceLinkItem } from '../components/common/ViewHeader';
import { SegmentedControl } from '../components/common/SegmentedControl';
import { TabBar, TabButton } from '../components/common/TabButton';
import {
  CategoryFilter,
  buildCategoryFilter,
  matchesCategory,
  useCategoryFilterState,
} from '../components/common/CategoryFilter';
import { PeriodNavSlot } from '../components/common/PeriodNav';
import { useKeywordProposals } from '../components/proposals/KeywordProposals';
import { KeywordAccordionTable } from '../components/keywords/KeywordAccordionTable';
import { AdCreativesList } from '../components/keywords/AdCreativesList';
import { KpiCard, KpiDetailItems, KpiSection } from '../components/charts/KpiCard';
import { Card } from '../components/common/Card';
import { EmptyState } from '../components/common/EmptyState';
import { cmpLabelOf, compareMonthsOf, dotYm, inMonths, mergeKeywordMonths, monthsUpTo, uncollectedItems, yearRangeLabel, ymLabel } from '../utils/allPeriod';
import { campaignBuckets, groupKeywordRows, withGroupTotals } from '../utils/keywordGroups';
import { InsightPanel } from '../components/common/InsightPanel';
import { isClosedAiPeriod } from '../utils/aiFacts';
import { adTotalsInsight, keywordInsights, INSIGHT_FOOT_KW } from '../utils/insights';
import { categoryKeyScope } from '../utils/search';

interface KeywordsViewProps {
  /** 이름(카테고리·키워드·캠페인)을 누르면 그 이름으로 검색 결과를 연다 — App 의 searchFromName */
  onSearchName?: (query: string) => void;
  data: DashboardData;
  categoryMap: CategoryMap;
  status: SyncStatus;
  /** 실데이터를 받는 중 (화면은 저장해 둔 이전 데이터로 먼저 그린다) */
  isSyncing?: boolean;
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

const KEYWORDS_SOURCES: SourceLinkItem[] = [
  SOURCE_LINKS.googleAds,
  SOURCE_LINKS.naverSearchAd,
  SOURCE_LINKS.masterSheet,
  { label: '키워드·소재·입찰가·품질지수 포함' },
];

export const KeywordsView: React.FC<KeywordsViewProps> = ({
  data,
  onSearchName,
  categoryMap,
  status,
  isSyncing = false,
  selectedMonth,
  allPeriod = false,
  yearTotal = false,
  period,
  compare,
  noYearCompare = false,
}) => {
  const [media, setMedia] = useState<'all' | 'Google' | 'Naver'>('all');
  const [type, setType] = useState<'SA' | 'DA'>('SA');
  const [kwTabIdx, setKwTabIdx] = useState<number>(0);
  // 키워드 표와 소재 목록은 보는 대상이 달라 탭으로 나눈다 (2026-12-04 탭·구간 선택 기준). DA 는 키워드 표가 없어 소재만 — 탭 줄도 숨긴다
  const [view, setView] = useState<'keyword' | 'creative'>('keyword');
  const shownView = type === 'DA' ? 'creative' : view;
  const catState = useCategoryFilterState();

  const pass = (r: { media: string; type: string }) =>
    (media === 'all' || r.media === media) && r.type === type;

  // 기준월·기간 행·키워드 그룹은 캠페인 탭·카테고리 필터를 바꿀 때 다시 셀 필요가 없어 기간·매체·유형이 바뀔 때만 계산한다
  const base = useMemo(() => {
    const ms = [...new Set(data.spend.map((r) => r.month))].sort();
    const mo =
      (selectedMonth && ms.includes(selectedMonth) ? selectedMonth : undefined) ||
      selectedMonth ||
      ms.filter((m) => m <= THIS_M).pop() ||
      ms[ms.length - 1] ||
      THIS_M;
    const periodMonths = yearTotal ? monthsUpTo(mo) : [mo];
    const inPeriod = allPeriod ? () => true : inMonths(periodMonths);
    const rows = data.spend.filter((r) => inPeriod(r) && pass(r));
    // 키워드 그룹 집계 (SA) - 선택된 기간 기준 집계
    const monthKs = data.keywords.filter((k) => inPeriod(k) && pass(k));
    const ks = allPeriod || yearTotal ? mergeKeywordMonths(monthKs) : monthKs;
    // 키워드 실적이 있는 가장 이른 달 — 이보다 앞선 달은 키워드 재구성 전이라 비어 있다
    const kwFirstMonth = data.keywords.reduce<string | undefined>((min, k) => (pass(k) && (min === undefined || k.month < min) ? k.month : min), undefined);
    // 그룹 줄은 광고그룹 전체 실적(위 KPI 와 같은 값)으로 — 네이버는 키워드 확장·중지·삭제 키워드 실적이 키워드 목록에 없어 키워드 합이 더 작다.
    // 일·기간 보기는 광고비만 그 기간으로 바뀌고 키워드는 월 단위라 맞지 않으므로 키워드 합을 그대로 쓴다
    const allGroups = period || !ks.length ? groupKeywordRows(ks) : withGroupTotals(groupKeywordRows(ks), rows, true);
    return { mo, periodMonths, inPeriod, rows, kwFirstMonth, allGroups };
    // pass 는 media·type 으로만 정해진다
  }, [data.spend, data.keywords, media, type, selectedMonth, allPeriod, yearTotal, period]);
  const { mo, periodMonths, inPeriod, rows, kwFirstMonth, allGroups } = base;

  // 펼친 키워드 옆 개선 제안 버튼·창 — 함께 저장하는 기간은 표에 보이는 기간
  const proposals = useKeywordProposals(data.site ?? 'itket', allPeriod ? '전체 기간' : yearTotal ? yearRangeLabel(mo) : ymLabel(mo));

  if (!data.keywords.length && !data.spend.length) {
    return (
      <View name="keywords" title="키워드 · 소재">
        <ViewHeader
          title="키워드 · 소재 성과"
          description="광고그룹별 검색 키워드 입찰/품질/전환 지표 및 배너·확장 소재 현황"
          status={status}
        />
        <Card name="empty" id="kw-empty">
          <EmptyState message="취합된 키워드 및 소재 데이터가 없습니다. 상단 [연결 설정] 버튼에서 데이터 연결을 완료해 주세요." />
        </Card>
        <SecSrc sources={KEYWORDS_SOURCES} />
      </View>
    );
  }

  const totalCost = sumBy(rows, (r) => r.cost);
  const totalClk  = sumBy(rows, (r) => r.clk);
  const totalImp  = sumBy(rows, (r) => r.imp);
  const totalConv = sumBy(rows, (r) => r.conv);
  const kpiCtr = ctrText(totalClk, totalImp);
  const kpiCpc = totalClk > 0 ? Math.round(totalCost / totalClk) : 0;
  const kpiAdCpa = totalConv > 0 ? Math.round(totalCost / totalConv) : 0;

  // 비교 기간 계산 (전월 / 전년 동기) — 연도 합계의 진행 중인 달을 작년 같은 날짜까지로 자르지 못하면 비교하지 않는다 (2026-12-04 사용자 결정)
  const noCmp = allPeriod || (yearTotal && noYearCompare);
  const inPv = inMonths(compareMonthsOf({ allPeriod: noCmp, yearTotal, months: periodMonths, curM: mo }));
  const pvRows = noCmp ? [] : data.spend.filter((r) => inPv(r) && pass(r));
  const hasPvData = pvRows.length > 0;
  const pvCost = sumBy(pvRows, (r) => r.cost);
  const pvClk  = sumBy(pvRows, (r) => r.clk);
  const pvConv = sumBy(pvRows, (r) => r.conv);
  const pvCpc  = pvClk > 0 ? Math.round(pvCost / pvClk) : 0;
  const cmpLabel = cmpLabelOf({ allPeriod: noCmp, yearTotal, period: period ?? compare });

  // 매체별 집계
  const naverRows  = rows.filter((r) => r.media === 'Naver');
  const googleRows = rows.filter((r) => r.media === 'Google');
  const naverCost  = sumBy(naverRows, (r) => r.cost);
  const googleCost = sumBy(googleRows, (r) => r.cost);
  const naverClk   = sumBy(naverRows, (r) => r.clk);
  const googleClk  = sumBy(googleRows, (r) => r.clk);
  const naverCpc   = naverClk  > 0 ? Math.round(naverCost  / naverClk)  : 0;
  const googleCpc  = googleClk > 0 ? Math.round(googleCost / googleClk) : 0;
  // 광고비 비교 모드 detail: 클릭·전환 / allPeriod detail: 매체별 비용
  const mediaDetail = naverCost > 0 && googleCost > 0
    ? <KpiDetailItems items={[['네이버', fmtWon(naverCost)], ['구글', fmtWon(googleCost)]]} />
    : null;
  const missing = uncollectedItems(data.spend, allPeriod ? [] : periodMonths, media === 'all' ? undefined : [media]);
  const cpcItems: [string, number | string][] = [];
  if (naverCpc  > 0 || (media !== 'Google' && !missing.some(([k]) => k === '네이버'))) cpcItems.push(['네이버', `${fmt(naverCpc)}원`]);
  if (googleCpc > 0 || (media !== 'Naver' && !missing.some(([k]) => k === '구글'))) cpcItems.push(['구글',   `${fmt(googleCpc)}원`]);
  if (cpcItems.length) cpcItems.push(...missing);
  const cpcDetail = cpcItems.length > 0 ? <KpiDetailItems items={cpcItems} /> : null;

  // 카테고리 필터 목록 — 이 기간 광고비가 있는 카테고리를 광고비 큰 순으로
  const cost = catSum(categoryMap, rows, (r) => r.cost);
  const ck = Object.keys(cost).sort((a, b) => cost[b] - cost[a]);

  // 1차/2차 카테고리 필터 — ck에 실제로 존재하는 값만 노출
  const catFilter = buildCategoryFilter(ck, catState);


  // 카테고리 필터 — 광고그룹의 매핑 카테고리로 판단해 키워드 그룹과 주요 · 확장 소재에 똑같이 적용
  const inCategory = (g: { media: string; campaign: string; adgroup: string }) =>
    !catFilter.cat1 ||
    catsOf(categoryMap, {
      month: mo, media: g.media, type,
      campaign: g.campaign, adgroup: g.adgroup,
      cost: 0, imp: 0, clk: 0, conv: 0,
    }).some(({ c }) => matchesCategory(c, catFilter.cat1, catFilter.cat2));
  const activeGroups = allGroups.filter(inCategory);
  const topGroups = activeGroups;

  // 캠페인 탭: 캠페인명 단위로 묶고(같은 이름은 Google·Naver 합산) 광고비 상위 10개 캠페인
  // 전부 넘기고, 상위 10개만 탭으로 보이며 나머지는 '더보기' 목록에 둔다
  const campaigns = campaignBuckets(activeGroups);

  // 주요 소재: 기준월 광고비가 큰 캠페인의 소재부터
  const campCost: Record<string, number> = {};
  rows.forEach((r) => {
    const k = `${r.media}\u0001${r.campaign}`;
    campCost[k] = (campCost[k] || 0) + r.cost;
  });
  // 소재별 기준월 실적 — 캠페인 안에서는 비용(없으면 노출)이 큰 소재부터 고른다
  const adStats: Record<string, AdStat> = {};
  (data.adStats || [])
    .filter(inPeriod)
    .forEach((s) => {
      const k = adStatKey(s.media, s.adId);
      const cur = adStats[k] || (adStats[k] = { cost: 0, imp: 0, clk: 0, conv: 0 });
      cur.cost += s.cost;
      cur.imp += s.imp;
      cur.clk += s.clk;
      cur.conv += s.conv;
    });
  const adWeight = (a: AdRow) => {
    const s = adStats[adStatKey(a.media, a.adId)];
    return s ? s.cost * 1e3 + s.imp : 0;
  };
  // 광고그룹 단위로 묶어(그룹 안 소재마다 제목·설명·링크가 다를 수 있다) 캠페인마다 돌아가며 모두 넘긴다 — 개수 제한은 목록의 더보기가 맡는다
  const adGroups = selectRoundRobinAds(
    groupAdsByAdgroup(data.ads.filter((a) => pass(a) && inCategory(a)).sort((a, b) => adWeight(b) - adWeight(a))),
    Infinity,
    (g) => campCost[`${g.media}\u0001${g.campaign}`] || 0
  );

  const periodLabel = allPeriod ? '전체 기간' : yearTotal ? yearRangeLabel(mo) : ymLabel(mo);

  return (
    <View name="keywords" title="키워드 · 소재">
      <ViewHeader
        title="키워드 · 소재 성과"
        description="광고그룹별 검색 키워드 입찰/품질/전환 지표 및 배너·확장 소재 현황"
        status={status}
      />

      <KpiSection id="kpiKeywords" cmpLabel={cmpLabel}>
        <KpiCard
          label="광고비"
          value={`${fmt(totalCost)}원`}
          cur={totalCost || null}
          prev={hasPvData ? pvCost : null}
          cmpLabel={cmpLabel}
          sub={`클릭 ${fmt(totalClk)} · 광고전환 ${fmt(totalConv)}`}
          detail={cmpLabel
            ? <KpiDetailItems items={[['클릭', totalClk], ['광고전환', totalConv]]} />
            : mediaDetail ?? <KpiDetailItems items={[['클릭', totalClk], ['광고전환', totalConv]]} />}
        />
        <KpiCard
          label="클릭수"
          value={fmt(totalClk)}
          cur={totalClk || null}
          prev={hasPvData ? pvClk : null}
          cmpLabel={cmpLabel}
          sub={`노출 ${fmt(totalImp)} · CTR ${kpiCtr}`}
          detail={<KpiDetailItems items={[['노출', totalImp], ['CTR', kpiCtr]]} />}
        />
        <KpiCard
          label="클릭당 비용 (CPC)"
          value={kpiCpc ? `${fmt(kpiCpc)}원` : '–'}
          cur={kpiCpc || null}
          prev={hasPvData && pvCpc ? pvCpc : null}
          cmpLabel={cmpLabel}
          sub={`${fmt(totalClk)}클릭 기준`}
          detail={cpcDetail ?? <KpiDetailItems items={[['네이버', '–'], ['구글', '–']]} />}
        />
        <KpiCard
          label="광고전환"
          value={fmt(totalConv)}
          cur={totalConv || null}
          prev={hasPvData ? pvConv : null}
          cmpLabel={cmpLabel}
          sub={kpiAdCpa ? `건당 ${fmt(kpiAdCpa)}원` : '견적 CPA는 카테고리 효율 참고'}
          detail={<KpiDetailItems items={[['건당', kpiAdCpa ? `${fmt(kpiAdCpa)}원` : '–']]} />}
        />
      </KpiSection>

      {/* 요약은 위 KPI 와 같은 값, 키워드 추천은 아래 키워드 표와 같은 범위(매체·유형·카테고리 필터). 키워드는 달 단위라 일·기간 보기에서는 요약만 */}
      <InsightPanel
        name="keywords"
        aiPage="키워드·소재"
        aiScope={[media, type, catFilter.cat1, catFilter.cat2].join('/')}
        aiClosed={isClosedAiPeriod({ selectedMonth, allPeriod, yearTotal, dayTo: period?.range.to })}
        items={[
          ...[adTotalsInsight({ cost: totalCost, clk: totalClk, conv: totalConv }, hasPvData ? { cost: pvCost, clk: pvClk, conv: pvConv } : null, cmpLabel)].filter((x) => x != null),
          ...(period ? [] : keywordInsights(activeGroups.flatMap((g) => g.list))),
        ]}
        basis={period ? period.label : periodLabel}
        foot={INSIGHT_FOOT_KW}
        onSelectCategory={onSearchName && ((k: string) => onSearchName(categoryKeyScope(k)))}
        onSelectKeyword={onSearchName}
      />

      {allPeriod && (
        <ViewNote>
          ※ 전체 기간 합산
          {type === 'SA' && kwFirstMonth && ` · 키워드 실적은 ${dotYm(kwFirstMonth)}부터 (카테고리 표와 기간 다름)`}
        </ViewNote>
      )}

      {type === 'SA' && (
        <TabBar className="kw-view-tabs" id="kwViewTabs" role="group" aria-label="키워드 · 소재 보기">
          <TabButton className="btn-kw-view" data-btn="kw-view-keyword" active={shownView === 'keyword'} label="키워드" onClick={() => setView('keyword')} />
          <TabButton className="btn-kw-view" data-btn="kw-view-creative" active={shownView === 'creative'} label="소재" onClick={() => setView('creative')} />
        </TabBar>
      )}

      {/* 매체·유형·카테고리는 두 탭에 함께 걸리는 거르는 값 — 탭 아래 툴바의 구간 선택 */}
      <div className="mock-bar">
        <SegmentedControl<'all' | 'Google' | 'Naver'>
          options={[
            { value: 'all', label: '전체' },
            { value: 'Google', label: 'Google' },
            { value: 'Naver', label: 'Naver' },
          ]}
          value={media}
          onChange={(m) => {
            setMedia(m);
            setKwTabIdx(0);
          }}
        />
        <SegmentedControl<'SA' | 'DA'>
          options={[
            { value: 'SA', label: 'SA' },
            { value: 'DA', label: 'DA' },
          ]}
          value={type}
          onChange={(t) => {
            setType(t);
            setKwTabIdx(0);
          }}
        />
        <PeriodNavSlot active={!!catFilter.cat1} onReset={() => catState.setCat1('')}>
          <CategoryFilter filter={catFilter} />
        </PeriodNavSlot>
      </div>

      {proposals.modals}
      {shownView === 'keyword' && (
        <KeywordAccordionTable
          topGroups={topGroups}
          campaigns={campaigns}
          month={mo}
          periodLabel={periodLabel}
          firstMonth={kwFirstMonth}
          media={media}
          type={type}
          kwTabIdx={kwTabIdx}
          onChangeTab={setKwTabIdx}
          proposalCell={proposals.cell}
        />
      )}

      {shownView === 'creative' && (type === 'SA' || adGroups.length > 0) && (
        <AdCreativesList site={data.site ?? 'itket'} groups={adGroups} stats={adStats} loading={isSyncing} periodLabel={periodLabel} media={media} type={type} />
      )}
      <SecSrc sources={KEYWORDS_SOURCES} />
    </View>
  );
};
