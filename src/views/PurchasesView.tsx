import React, { useState } from 'react';
import { TabBar, TabButton } from '../components/common/TabButton';
import type { SiteId, SyncStatus } from '../types/dashboard';
import { MultiChart } from '../components/charts/MultiChart';
import { KpiCard, KpiDetailItems, KpiSection } from '../components/charts/KpiCard';
import { SourceBarChart } from '../components/charts/SourceBarChart';
import { Card } from '../components/common/Card';
import { PendingTag } from '../components/common/Muted';
import { SkelList } from '../components/common/SkeletonView';
import { ViewNote } from '../components/common/Note';
import { View } from '../components/common/View';
import { ViewHeader } from '../components/common/ViewHeader';
import { PurchasedGoodsTable } from '../components/quotes/PurchasedGoodsTable';
import { TrendTable } from '../components/quotes/TrendTable';
import { useChartTableMode } from '../hooks/useChartTableMode';
import { ga4OrderSourceSet, loadGa4OrderSources } from '../data/ga4OrderSources';
import { ga4SourceLabel } from '../utils/ga4Source';
import { GODOMALL_DAILY, GODOMALL_ORDERS, GODOMALL_ORDERS_AS_OF, goodsInMonth, goodsTotalsInRange, salesCutoff, salesInMonths, salesInRange } from '../data/godomallOrders';
import { daysOfMonth, lastYearDay, sameRangeLastMonth } from '../utils/dayRange';
import { fmt, isOpenPeriod, mLabel, prevM, sumBy, THIS_M, ym } from '../utils/format';
import { lastYearMonth, monthsUpTo, ymLabel } from '../utils/allPeriod';
import { useAsyncData } from '../hooks/useAsyncData';

interface PurchasesViewProps {
  status: SyncStatus;
  selectedMonth: string;
  allPeriod?: boolean;
  yearTotal?: boolean;
  /** 이 달까지만 보여 준다 — 로그인하지 않으면 진행 중인 달을 빼고 지난달까지 (빈 값이면 제한 없음) */
  untilMonth?: string;
  /** 이 날까지만 보여 준다 — 로그인하지 않으면 어제. 판매·제품은 이날까지 다시 세고, 오늘 값이 섞인 진행 중인 달의 GA4 월 합계는 마감 후 반영으로 둔다 (빈 값이면 제한 없음) */
  cutoffDay?: string;
  /** 보고 있는 사이트 — 고도몰 주문·GA4 값을 그 사이트 것으로 그린다 */
  site?: SiteId;
}

const TITLE = '판매 현황';

/** 수집 범위 밖의 달은 비교하지 않는다. 판매를 세는 마지막 날이 있으면(비로그인) 그 달은 1일~그날만 센다 */
const known = (month: string) => salesInMonths([month]);
const countOf = (month: string) => known(month) ?? 0;
const totalOf = (months: string[]) => sumBy(months, countOf);
const countText = (n: number) => `${fmt(n)}건`;
const PENDING = '수집 전';
const avgText = (n: number) => `${n.toFixed(1)}건`;

/** 판매를 센 마지막 날 — 수집일, 비로그인이면 어제까지 */
const asOfDate = () => {
  const cut = salesCutoff();
  return cut && cut < GODOMALL_ORDERS_AS_OF ? cut : GODOMALL_ORDERS_AS_OF;
};
// 수집 시점의 달은 그날까지의 값이다
const elapsedDays = (month: string) => (month === asOfDate().slice(0, 7) ? +asOfDate().slice(8, 10) : daysOfMonth(month));
const dailyOf = (month: string) => {
  const n = known(month);
  return n === null ? null : n / elapsedDays(month);
};

/** 건수가 가장 많은 달 */
const peakOf = (months: string[]) => months.reduce((best, m) => (countOf(m) > countOf(best) ? m : best), months[0]);
const peakCard = (months: string[]) => {
  // 고도몰 주문을 아직 수집하지 않은 사이트는 '수집 전'
  if (!months.some((m) => m in GODOMALL_ORDERS)) return <KpiCard label="최다 판매 월" value={PENDING} />;
  const peak = peakOf(months);
  return <KpiCard label="최다 판매 월" value={countText(countOf(peak))} sub={ymLabel(peak)} />;
};

/** 고도몰 주문통계의 구매건수 (결제완료일 기준) */
export const PurchasesView: React.FC<PurchasesViewProps> = ({ status, selectedMonth, allPeriod = false, yearTotal = false, untilMonth, cutoffDay, site = 'itket' }) => {
  // 판매 건수 추이 그래프 — PC 는 그래프+표, 휴대폰 배치는 표만 (useChartTableMode 의 처음 보기)
  const [trendMode] = useChartTableMode();
  // 판매 추이 / 판매 제품(제품 표·유입 매체 참고값) 탭 (2026-12-04). 한 달 보기는 추이가 없어 탭 줄을 숨기고 판매 제품만
  const [tab, setTab] = useState<'trend' | 'goods'>('trend');
  // 최신 GA4 값을 받으면 다시 그린다. 받는 중인지(받은 값이 아직 하나도 없으면 그동안 자리표시)는 답이 왔는지로 본다 — 실패해도 끝난 것으로 본다
  const ga4Done = useAsyncData(() => loadGa4OrderSources(site).catch(() => false), [site]) !== undefined;
  const ga = ga4OrderSourceSet(site);

  // 시트 값을 받으면 달·기준일이 바뀌므로 그릴 때마다 읽는다
  const ALL_MONTHS = Object.keys(GODOMALL_ORDERS).filter((m) => !untilMonth || m <= untilMonth).sort();
  // 그 사이트 고도몰 주문을 아직 수집하지 않았으면 0건이 아니라 '수집 전'으로 둔다
  const hasOrders = ALL_MONTHS.length > 0;
  const YEARS = [...new Set(ALL_MONTHS.map((m) => m.slice(0, 4)))];
  const AS_OF = asOfDate();
  const AS_OF_MONTH = AS_OF.slice(0, 7);
  const AS_OF_DAY = +AS_OF.slice(8, 10);
  const yr = selectedMonth.slice(0, 4);
  const mm = +selectedMonth.slice(5, 7);
  const ytd = monthsUpTo(selectedMonth);
  const ytdTotal = totalOf(ytd);
  const lastYtd = ytd.map(lastYearMonth);
  const hasLastYtd = lastYtd.some((m) => m in GODOMALL_ORDERS);
  const lastYtdTotal = hasLastYtd ? totalOf(lastYtd) : null;
  const monthCount = countOf(selectedMonth);
  // 그래프·표는 고른 기간의 값만 그린다 (월은 그 달, 연도 전체는 그 해, 전체 기간은 모든 연도)
  const isMonth = !allPeriod && !yearTotal;
  const shownTab = isMonth ? 'goods' : tab;

  const labels = allPeriod ? YEARS.map((y) => `${y}년`) : ytd.map((_, i) => `${i + 1}월`);
  // 수집 전이면 그래프·표에 0 을 그리지 않고 공용 빈 상태로 둔다
  const series = !hasOrders ? [] : allPeriod
    ? [{ k: '판매 건수', c: '--acc', v: YEARS.map((y) => totalOf(ALL_MONTHS.filter((m) => m.startsWith(y)))) }]
    : [{ k: `${yr}년`, c: '--acc', v: ytd.map(countOf) }];

  // 표는 항상 12칸으로 그려 기간을 바꿔도 월 칸 너비가 같다
  const monthKeys = Array.from({ length: 12 }, (_, i) => i + 1);
  const tableSeries = !hasOrders ? [] : (allPeriod ? [...YEARS].reverse() : [yr]).map((y) => ({ k: `${y}년`, c: '--acc', v: monthKeys.map((m) => (untilMonth && ym(y, m) > untilMonth ? 0 : countOf(ym(y, m)))) }));

  // 월 보기 — 쇼핑몰에서 결제된 주문의 값만 쓴다 (견적·광고비와 섞지 않는다)
  const monthName = mLabel(selectedMonth);
  const pv = prevM(selectedMonth);
  const lastYear = lastYearMonth(selectedMonth);
  // 비로그인 매월 1일처럼 마지막 날이 그 달 말일이면 끝난 달이다
  const partial = selectedMonth === AS_OF_MONTH && !(AS_OF === cutoffDay && AS_OF_DAY === daysOfMonth(AS_OF_MONTH));
  const amountOf = (mo: string) => {
    const goods = goodsInMonth(mo);
    return goods ? sumBy(goods, (g) => g.amount) : null;
  };
  const qtyOf = (mo: string) => {
    const goods = goodsInMonth(mo);
    return goods ? sumBy(goods, (g) => g.qty) : null;
  };
  const orDash = (v: number | null, text: (n: number) => string) => (v === null ? '–' : text(v));
  const wonText = (v: number) => `${fmt(v)}원`;
  const qtyText = (v: number) => `${fmt(v)}개`;
  const curAmount = amountOf(selectedMonth);
  const curQty = qtyOf(selectedMonth);
  // 진행 중인 달은 전월 동기간(전월 1일~같은 날짜, 말일은 전월 말일)과 비교한다 (2026-11-19 사용자 요청).
  // 건수는 일별 판매, 금액·개수는 주문 줄(결제일)로 다시 센다. 전월 값을 그 날짜로 자를 수 없으면 비교하지 않고 집계일만 적는다
  const pvRange = sameRangeLastMonth({ from: `${selectedMonth}-01`, to: AS_OF });
  // 일별 판매 수집이 전월 구간 도중에 시작했으면 덜 세므로 비교하지 않는다
  const pvSameCount = partial && GODOMALL_DAILY.some((r) => r.date <= pvRange.from) ? salesInRange(pvRange.from, pvRange.to) : null;
  const pvSameGoods = partial ? goodsTotalsInRange(pvRange.from, pvRange.to) : null;
  // 연도 합계도 마지막 달이 진행 중이면 작년 그 달은 1일~같은 날짜까지만 센다 (2026-12-03 사용자 결정).
  // 작년 그 달을 일별 판매로 자를 수 없으면 달 전체와 비교하지 않고 집계일만 적는다 (월 보기와 같은 규칙)
  const lyRange = { from: `${lastYear}-01`, to: lastYearDay(AS_OF) };
  const lySame = partial && GODOMALL_DAILY.some((r) => r.date <= lyRange.from) ? salesInRange(lyRange.from, lyRange.to) : null;
  const ytdPrev = !partial ? lastYtdTotal : lastYtdTotal === null || lySame === null ? null : totalOf(lastYtd.slice(0, -1)) + lySame;
  const ytdCmp = (scale = 1) => (partial && ytdPrev === null ? { sub: `${AS_OF_DAY}일까지 집계` } : { prev: ytdPrev === null ? null : ytdPrev / scale, cmpLabel: '전년 동기' });
  const monthCompare = (cur: number | null, prev: number | null, pvSame: number | null | undefined) =>
    !partial ? { cur, prev, cmpLabel: '전월' } : pvSame == null ? { sub: `${AS_OF_DAY}일까지 집계` } : { cur, prev: pvSame, cmpLabel: '전월 동기간' };

  // 유입 매체별 판매 참고값 — GA4 가 실제로 측정한 '주문 완료' 화면 방문 수를 그대로 그린다 (추정·보정 없음).
  // 판매는 비교용으로 GA4 가 측정한 기간에 결제된 건수만 센다. 측정 시작일이 있는 달은 고도몰 일별 실측값으로 그 날부터 센다
  const scopeMonths = allPeriod ? ALL_MONTHS : yearTotal ? ytd : [selectedMonth];
  // GA4 는 달 합계로만 받아 진행 중인 달에는 오늘 값이 섞여 있다 — 마지막 날이 있으면(비로그인) 그 달은 마감 후 반영
  const ga4LiveHidden = (mo: string) => !!cutoffDay && mo === THIS_M;
  const measuredMonths = scopeMonths.filter((mo) => mo in ga.sources && !ga4LiveHidden(mo));
  const purchaseBasis = measuredMonths.length > 0 && measuredMonths.every((mo) => ga.purchaseMonths.has(mo));
  const sourceCounts = new Map<string, number>();
  measuredMonths.forEach((mo) =>
    Object.entries(ga.sources[mo] ?? {}).forEach(([raw, n]) => {
      // 이름을 붙이지 못한 값(원래 값 그대로)은 지금처럼 '기타'로 묶는다
      const named = ga4SourceLabel(raw);
      const label = named === raw ? '기타' : named;
      sourceCounts.set(label, (sourceCounts.get(label) ?? 0) + n);
    }),
  );
  const sourceTotal = sumBy([...sourceCounts.values()], (n) => n);
  const hasDaily = GODOMALL_DAILY.length > 0;
  const measuredSales = sumBy(measuredMonths, (mo) => {
    const from = ga.partialStart[mo]?.from;
    return from && hasDaily ? sumBy(GODOMALL_DAILY.filter((r) => r.date.slice(0, 7) === mo && +r.date.slice(8) >= from), (r) => r.paid) : countOf(mo);
  });
  const sourceItems = [...sourceCounts]
    .sort((a, b) => b[1] - a[1])
    .map(([k, count]) => ({ k, c: '--acc', count, v: Math.round((count / sourceTotal) * 1000) / 10 }));
  // GA4 값이 도중에 멈춘 달은 어디까지인지 제목에 밝힌다
  const sourceCutoff = measuredMonths.includes(ga.asOf.slice(0, 7)) && ga.asOf < GODOMALL_ORDERS_AS_OF ? `, ${+ga.asOf.slice(8, 10)}일까지` : '';
  const sourcePeriod = allPeriod ? '전체 기간' : yearTotal ? `${yr}년` : monthName;
  const sourceStart = isMonth && hasDaily && ga.partialStart[selectedMonth] ? ` ${ga.partialStart[selectedMonth].from}일부터` : '';
  const sourceScope = isMonth ? `${sourcePeriod}${sourceStart}` : `${sourcePeriod} 중 측정된 ${measuredMonths.length}개월`;
  // GA4 기준일보다 뒤의 달은 측정이 없는 것이 아니라 값을 아직 받지 못한 것이다
  const ga4NotYet = isMonth && selectedMonth > ga.asOf.slice(0, 7);
  const ga4Closed = isMonth && ga4LiveHidden(selectedMonth);
  // GA4 값을 받는 동안은 자리표시 — 코드에 묶어 둔 값(기준일 ga.asOf 까지)은 그 기준 달부터 뒤가 덜 찬 값이라, 그 달이 기간에 들면 받은 뒤에 그린다 (옛 값이 실제 값처럼 보이지 않게, 2026-12-04)
  // 받기 전에는 ga.asOf 가 묶어 둔 기준일이다
  const sourceLoading = !ga4Done && !ga4Closed && (measuredMonths.length === 0 || scopeMonths.some((mo) => mo >= ga.asOf.slice(0, 7)));
  const sourceSubtitle = measuredMonths.length
    ? `(${sourceScope} · 판매 ${hasOrders ? `${fmt(measuredSales)}건` : '수집 전'} · GA4 측정 ${fmt(sourceTotal)}건${sourceCutoff})`
    : `(${sourcePeriod} · ${ga4Closed ? '마감 후 반영' : ga4NotYet ? '집계 전' : '미측정'})`;

  return (
    <View name="purchases" title={TITLE}>
      <ViewHeader title={TITLE} description="고도몰 기준 판매 건수" status={status} />

      <KpiSection id="kpiPurchases" cmpLabel={allPeriod ? undefined : yearTotal ? ytdCmp().cmpLabel : partial ? '전월 동기간' : '전월'} pending={!allPeriod && !yearTotal && partial}>
        {allPeriod ? (
          <>
            <KpiCard label="전체 기간 판매 건수" value={hasOrders ? countText(totalOf(ALL_MONTHS)) : PENDING} sub={hasOrders ? `${ALL_MONTHS[0]} ~ ${ALL_MONTHS[ALL_MONTHS.length - 1]}` : undefined} />
            <KpiCard label="월평균" value={hasOrders ? avgText(totalOf(ALL_MONTHS) / ALL_MONTHS.length) : PENDING} />
            {peakCard(ALL_MONTHS)}
          </>
        ) : yearTotal ? (
          <>
            <KpiCard label={`${yr}년 판매 건수`} value={hasOrders ? countText(ytdTotal) : PENDING} cur={hasOrders ? ytdTotal : null} {...ytdCmp()} />
            <KpiCard label="월평균" value={hasOrders ? avgText(ytdTotal / mm) : PENDING} cur={hasOrders ? ytdTotal / mm : null} {...ytdCmp(mm)} />
            {peakCard(ytd)}
          </>
        ) : (
          <>
            {/* 진행 중인 달의 건수·금액·개수는 전월 동기간과 비교한다. 일평균·비율은 기간이 달라도 비교할 수 있어 전월 전체와 비교한다 */}
            <KpiCard
              label={<>{monthName} 판매 건수{partial && <PendingTag />}</>}
              value={hasOrders ? countText(monthCount) : PENDING}
              {...monthCompare(hasOrders ? monthCount : null, known(pv), pvSameCount)}
              detail={<KpiDetailItems items={[['전월', orDash(known(pv), countText)], ['전년 동월', orDash(known(lastYear), countText)]]} />}
            />
            <KpiCard
              label={<>{monthName} 일평균 판매{partial && <PendingTag />}</>}
              value={hasOrders ? orDash(dailyOf(selectedMonth), (v) => `${v.toFixed(2)}건`) : PENDING}
              cur={dailyOf(selectedMonth)}
              prev={dailyOf(pv)}
              cmpLabel="전월"
              detail={
                <KpiDetailItems
                  items={
                    partial
                      ? [['경과', `${AS_OF_DAY}/${daysOfMonth(selectedMonth)}일`]]
                      : [['기간', `${daysOfMonth(selectedMonth)}일`]]
                  }
                />
              }
            />
            <KpiCard
              label={<>{monthName} 판매 금액{partial && <PendingTag />}</>}
              value={hasOrders ? orDash(curAmount, wonText) : PENDING}
              {...monthCompare(curAmount, amountOf(pv), pvSameGoods?.amount)}
              detail={<KpiDetailItems items={[['주문 1건당', curAmount !== null && monthCount > 0 ? wonText(curAmount / monthCount) : '–']]} />}
            />
            <KpiCard
              label={<>{monthName} 판매 개수{partial && <PendingTag />}</>}
              value={hasOrders ? orDash(curQty, qtyText) : PENDING}
              {...monthCompare(curQty, qtyOf(pv), pvSameGoods?.qty)}
              detail={<KpiDetailItems items={[['주문 1건당', curQty !== null && monthCount > 0 ? `${(curQty / monthCount).toFixed(1)}개` : '–']]} />}
            />
          </>
        )}
      </KpiSection>
      {/* 온라인 결제만 센다 — 견적을 받고 계좌이체·세금계산서로 따로 마무리한 거래는 고도몰 주문이 아니라 빠진다 (두 사이트 같은 문구) */}
      <ViewNote>※ 고도몰 결제 주문만 (계좌이체·세금계산서 거래 제외) · 결제완료일 기준 · {hasOrders ? `${GODOMALL_ORDERS_AS_OF} 수집` : '수집 전'}</ViewNote>

      {!isMonth && (
        <TabBar className="purchases-tabs" id="purchasesTabs" role="group" aria-label="판매 현황 보기">
          <TabButton className="btn-purchases-tab" data-btn="purchases-trend" active={shownTab === 'trend'} label="판매 추이" onClick={() => setTab('trend')} />
          <TabButton className="btn-purchases-tab" data-btn="purchases-goods" active={shownTab === 'goods'} label="판매 제품" onClick={() => setTab('goods')} />
        </TabBar>
      )}

      {shownTab === 'trend' && (
        <>
          {/* 휴대폰 배치에서는 그래프를 빼고 바로 아래 같은 숫자의 표만 둔다 (다른 화면의 "모바일은 표 먼저"와 같은 기준) */}
          {trendMode === 'chart' && <MultiChart id="chPurchases" title={allPeriod ? '연도별 판매 건수' : '월별 판매 건수'} labels={labels} series={series} unit="건" partialLast={isOpenPeriod(allPeriod ? YEARS.at(-1) : ytd.at(-1))} />}
          <TrendTable id="purchases-table" title={allPeriod ? '연도·월별 판매 건수' : `${yr}년 월별 판매 건수`} nameLabel="연도" labels={monthKeys.map((m) => `${m}월`)} series={tableSeries} isFuture={(i, row) => (allPeriod ? row !== null && ym(row.slice(0, 4), i + 1) > AS_OF_MONTH : i >= mm)} />
        </>
      )}

      {shownTab === 'goods' && (
        <>
          <PurchasedGoodsTable months={allPeriod ? ALL_MONTHS : yearTotal ? ytd : [selectedMonth]} periodLabel={allPeriod ? '전체 기간' : yearTotal ? `${yr}년` : `${monthName}${partial ? ` · ${AS_OF_DAY}일까지` : ''}`} />

          <Card name="purchases-source" id="purchases-source" title="유입 매체별 판매 참고값" subtitle={sourceLoading ? `(${sourcePeriod})` : sourceSubtitle}>
            {sourceLoading ? <SkelList /> : <SourceBarChart id="chPurchaseSource" countLabel="측정" items={sourceItems} emptyMessage={ga4Closed ? '진행 중인 달의 GA4 주문 완료 값은 달 합계로만 받아서 오늘 값이 섞여 있어, 마감 후 반영합니다.' : ga4NotYet ? '이 기간의 GA4 주문 완료 값을 아직 받지 못했습니다.' : '이 기간은 GA4 주문 완료 값이 측정되지 않았습니다.'} />}
            <ViewNote>
              ※ GA4 {purchaseBasis ? '구매 이벤트' : '주문 완료 화면 방문(중복·누락 있음)'} · 판매 고도몰{sourceLoading ? '' : ` · ${ga.asOf || '–'} 수집`}
            </ViewNote>
          </Card>
        </>
      )}
    </View>
  );
};
