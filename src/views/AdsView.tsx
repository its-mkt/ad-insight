import React, { useState } from 'react';
import type { DashboardData, SpendRow, SyncStatus } from '../types/dashboard';
import {
  rowsByPeriod,
  fmt,
  fmtWon,
  mLabel,
  NOW_MONTH,
  prevM,
  sumBy,
  THIS_M,
  THIS_Y,
  ym,
} from '../utils/format';
import { EXTERNAL_LINKS, SOURCE_LINKS } from '../utils/constants';
import { activeMonthsOf, cmpCaptionOf, daysOfMonth, lastDataDay, lastYearRange, type DayPeriod, type MonthToDateCompare } from '../utils/dayRange';
import { rangeCovered, spendRowsInRange } from '../utils/dayData';
import { isMdfRow, isStoreRow, type SpendSide } from '../components/ads/SpendMonthTable';
import { View } from '../components/common/View';
import { PendingTag } from '../components/common/Muted';
import { ViewNote } from '../components/common/Note';
import { ViewHeader, SecSrc, type SourceLinkItem } from '../components/common/ViewHeader';
import { KpiCard, KpiDetailItems, KpiPlaceholder, KpiSection } from '../components/charts/KpiCard';
import { SegmentedControl } from '../components/common/SegmentedControl';
import { TabBar, TabButton } from '../components/common/TabButton';
import { SpendDetailTable } from '../components/ads/SpendDetailTable';
import { MediaCompareTable, MediaStatsTabs } from '../components/ads/MediaStatsTable';
import { AdQuoteCpaTable } from '../components/ads/AdQuoteCpaTable';
import { useQuoteStats } from '../hooks/useQuoteStats';
import { adQuoteFirstMonth } from '../utils/quoteOrigin';
import { Card } from '../components/common/Card';
import { EmptyState } from '../components/common/EmptyState';
import { dotYm, monthsUpTo, periodStartsOf, sameMonthsLastYear, uncollectedMedia, yearRangeLabel, ymLabel } from '../utils/allPeriod';
import { InsightPanel } from '../components/common/InsightPanel';
import { isClosedAiPeriod } from '../utils/aiFacts';
import { mediaInsights, INSIGHT_FOOT_MEDIA } from '../utils/insights';
import { spendSeriesOf } from '../utils/chartSeries';
import { categoryKeyScope } from '../utils/search';

interface AdsViewProps {
  /** 이름(카테고리·키워드·캠페인)을 누르면 그 이름으로 검색 결과를 연다 — App 의 searchFromName */
  onSearchName?: (query: string) => void;
  data: DashboardData;
  status: SyncStatus;
  selectedMonth?: string;
  /** 기간 선택이 '전체' — 표·그래프의 열이 달 대신 연도(YYYY)가 된다 */
  allPeriod?: boolean;
  /** 월 선택이 '전체' — selectedMonth 는 그 연도의 마지막 달이다 */
  yearTotal?: boolean;
  /** 일·기간 보기에서도 월별 추이 차트·표는 이 원본 월 데이터로 그린다 */
  monthly?: DashboardData;
  /** 일·기간 보기일 때 기간 문구·일수 (월 단위 보기면 없음) */
  period?: DayPeriod;
  /** 진행 중인 달 보기의 비교 기준 — 주면 증감을 전월 동기간(전월 1일~같은 날짜)과 비교한 것으로 표기한다 */
  compare?: MonthToDateCompare;
  /** 연도 합계의 진행 중인 달을 작년 같은 날짜까지로 자르지 못해 전년 비교를 숨긴다 (useDayPeriodData) */
  noYearCompare?: boolean;
  /** 진행 중인 달을 전월 같은 날짜와 비교할 때의 기준 */
}

const ADS_SOURCES: SourceLinkItem[] = [
  SOURCE_LINKS.googleAds,
  SOURCE_LINKS.naverSearchAd,
  { label: 'Meta Ads 시트 (수동 입력)' },
  { label: '네이버 커머스 API', href: EXTERNAL_LINKS.naverSmartStore },
  { label: 'MDF 업로드 시트' },
  SOURCE_LINKS.masterSheet,
];

/** 매체 광고비 아래 내용 탭 — 집행 · 매체 비교(추이·SA 비교·광고 유입 견적) / 캠페인 성과 */
type AdsTab = 'trend' | 'campaign';

export const AdsView: React.FC<AdsViewProps> = ({ data, status, selectedMonth, allPeriod = false, yearTotal = false, monthly, period, compare, noYearCompare = false, onSearchName }) => {
  // 집행 상세는 표로만 — 선택 기간은 당월(기간 바로 고른 달·일) 한 칸, 연간 추이는 1~12월 열 + 합계 (구간 이름 12-07 변경) (2026-12-07 사용자 결정, 그래프 없앰)
  const [detailUnit, setDetailUnit] = useState<'month' | 'year'>('month');
  // 아래 내용은 보는 대상별 탭으로 나눈다 (견적 현황·유입 · 전환처럼, 2026-12-04 탭·구간 선택 기준) — 기간을 바꿔도 고른 탭은 그대로
  const [tab, setTab] = useState<AdsTab>('trend');
  // 매체별 광고 유입 견적 표가 쓰는 견적 통계 (다른 사이트·전화 합산) — 훅이라 아래 조기 return 보다 먼저
  const quoteStats = useQuoteStats(data);
  const years = [...new Set(data.spend.map((r) => Number(r.month.slice(0, 4))))].sort(
    (a, b) => b - a
  );
  const availableYears = years.length ? years : [THIS_Y];
  const trendSpend = (monthly ?? data).spend;

  const targetYear = selectedMonth ? Number(selectedMonth.slice(0, 4)) : availableYears[0];
  const Y = availableYears.includes(targetYear) ? targetYear : availableYears[0];

  if (!data.spend.length) {
    return (
      <View name="ads" title="매체 광고비">
        <ViewHeader
          title="매체 광고비"
          description="매체별·구분별 월간 광고비 집행 추이 및 소진 내역"
          status={status}
        />
        <KpiSection id="kpiAds">
          <KpiPlaceholder label="실제 광고비 데이터" message="데이터 연결 필요" />
        </KpiSection>
        <Card name="empty" id="ads-empty">
          <EmptyState message="취합된 실제 광고비 데이터가 없습니다. 상단 [연결 설정] 버튼에서 데이터 연결을 완료해 주세요." />
        </Card>
      </View>
    );
  }

  const yearKeys = availableYears.map(String).sort();
  const yearMonths12 = Array.from({ length: 12 }, (_, i) => ym(Y, i + 1));
  const monthsOfY = Array.from({ length: Y === THIS_Y ? NOW_MONTH : 12 }, (_, i) => ym(Y, i + 1));
  const months = allPeriod ? yearKeys : monthsOfY;
  const allMonths12 = allPeriod ? yearKeys : yearMonths12;
  const isFuture = (mo: string) => !allPeriod && Y === THIS_Y && mo > months[months.length - 1];
  // 키는 달(YYYY-MM) 또는 전체 기간의 연도(YYYY)
  const at = rowsByPeriod(data.spend);
  const colLabel = (key: string) => (key.length === 4 ? `${key}년` : mLabel(key));
  const tot = (mo: string) => sumBy(at(mo), (r) => r.cost);
  const trendAt = rowsByPeriod(trendSpend);
  const trendTot = (mo: string) => sumBy(trendAt(mo), (r) => r.cost);
  const man = (mo: string, item: string) =>
    sumBy(
      data.manual.filter((r) => r.month === mo && r.item === item),
      (r) => r.amount
    );

  // MDF·스토어는 달마다 API 값과 시트 값 중 하나를 고르므로, 연도는 달별 값을 더한다
  const byMonthOrYear = (f: (mo: string) => number) => (key: string) =>
    key.length === 4 ? sumBy(Array.from({ length: 12 }, (_, i) => ym(key, i + 1)), f) : f(key);

  const storeCost = byMonthOrYear((mo: string) => {
    const apiStore = sumBy(
      trendSpend.filter(
        (r) => r.month === mo && (r.campaign.includes('스마트스토어') || r.campaign.includes('스토어'))
      ),
      (r) => r.cost
    );
    return apiStore || man(mo, 'STORE');
  });

  // 수동 입력 MDF 는 달 전체 금액이라 일·기간 보기에서는 쓰지 않는다
  const mdfOf = (spend: SpendRow[], useManual: boolean) => byMonthOrYear((mo: string) => {
    const manMdf = useManual ? man(mo, 'MDF') : 0;
    const apiMdf = sumBy(
      spend.filter((r) => r.month === mo && r.campaign.includes('MDF')),
      (r) => r.cost
    );
    return manMdf || apiMdf;
  });
  const mdfCost = mdfOf(data.spend, !period);
  const trendMdf = mdfOf(trendSpend, true);

  const curM =
    selectedMonth && selectedMonth.startsWith(String(Y))
      ? selectedMonth
      : monthsOfY[monthsOfY.length - 1];
  const pv = prevM(curM);
  const curCaption = period ? period.label : mLabel(curM);
  const cmp = cmpCaptionOf(period, compare);
  // 전환이 없으면 0원이 아니라 '–' 로 보여 준다 (0원은 공짜 전환처럼 읽힌다)
  const cpaText = (v: number) => (v > 0 ? `${fmt(v)}원` : '–');
  const cpa = (mo: string) => {
    const c = sumBy(at(mo), (r) => r.conv);
    return c ? tot(mo) / c : 0;
  };

  const series = spendSeriesOf(trendAt, months);

  // 전년 동월 — 마감된 달은 작년 같은 달 전체, 진행 중인 달은 작년 같은 날짜(1일~마지막 자료 날짜)까지. 자를 일별 자료가 없으면 null(비교 안 함) (2026-12-07)
  const openLyCost = (() => {
    if (Y !== THIS_Y) return null;
    const to = lastDataDay(data.spendDaily, data.quotesRaw, THIS_M);
    const rows = to ? spendRowsInRange(data, lastYearRange({ from: `${THIS_M}-01`, to }), ym(Y - 1, +THIS_M.slice(5))) : null;
    return rows ? sumBy(rows, (r) => r.cost) : null;
  })();
  const lastY = (mo: string): number | null => (mo === THIS_M ? openLyCost : trendTot(ym(Y - 1, +mo.slice(5))));


  // 연도 합계: 1월~마지막 달을 전년 같은 달들과 비교한다
  const yearMonths = monthsUpTo(curM);
  const starts = periodStartsOf(data);
  const allSpendMonths = new Set(data.spend.filter((r) => r.cost > 0).map((r) => r.month)).size;
  const lastYrMonths = sameMonthsLastYear(yearMonths);
  // 진행 중인 달을 작년 같은 날짜까지로 자르지 못하면 전년 비교를 숨긴다 (2026-12-04 사용자 결정)
  const hideYearCmp = yearTotal && noYearCompare;
  const yearCmp = hideYearCmp ? undefined : '전년 동기';
  const yearLabel = yearRangeLabel(curM);
  const costIn = (list: string[]) => sumBy(list, tot);
  const mdfIn = (list: string[]) => sumBy(list, mdfCost);
  const cpaIn = (list: string[]) => {
    const c = sumBy(list, (mo) => sumBy(at(mo), (r) => r.conv));
    return c ? costIn(list) / c : 0;
  };
  const spendMonths = yearMonths.filter((mo) => tot(mo) > 0).length;
  // 전년 동기 월평균 — 같은 달들 중 집행한 달 수로 나눈다 (월평균 카드의 비교 값)
  const lastYrSpendMonths = lastYrMonths.filter((mo) => tot(mo) > 0).length;
  // 연도 합계·전체 기간 카드 하단 — 달 또는 연도 목록의 합계로 만든다
  const convIn = (list: string[]) => sumBy(list, (mo) => sumBy(at(mo), (r) => r.conv));
  const mediaDetailOf = (list: string[]) => {
    const items = ['Google', 'Naver', 'Meta']
      .map((m): [string, number] => [m, sumBy(list, (mo) => sumBy(at(mo).filter((r) => r.media === m), (r) => r.cost))])
      .filter(([m, v]) => v > 0 || m !== 'Meta'); // 집행이 없어도 구글·네이버는 0 으로 보여 준다
    return <KpiDetailItems items={items} />;
  };
  const mdfShareOf = (list: string[]) =>
    costIn(list) > 0 ? <p>광고비 대비 <b>{((mdfIn(list) / costIn(list)) * 100).toFixed(1)}%</b></p> : <p>광고비 대비 <b>0%</b></p>;
  const monthAvgDetail = (list: string[], count: number) => <KpiDetailItems items={[['광고비 합계', fmtWon(costIn(list))], ['집행', `${fmt(count)}개월`]]} />;
  const curConv       = sumBy(at(curM), (r) => r.conv);
  const curGoogleCost = sumBy(at(curM).filter((r) => r.media === 'Google'), (r) => r.cost);
  const curNaverCost  = sumBy(at(curM).filter((r) => r.media === 'Naver'),  (r) => r.cost);
  const curMetaCost   = sumBy(at(curM).filter((r) => r.media === 'Meta'),   (r) => r.cost);
  const mdfRatioPct   = tot(curM) > 0 ? ((mdfCost(curM) / tot(curM)) * 100).toFixed(1) : null;
  // 일평균: 진행 중인 달은 자료가 있는 마지막 날까지의 날짜 수로 나눈다 — 뷰어는 화면이 어제까지로 잘라 두므로(clipForGuest) 오늘 날짜로 나누면 하루치만큼 낮게 나온다.
  // 전월 동기간 비교(compare.prevDays)도 같은 마지막 날을 기준으로 잡는다 (App 의 mtdTo). 자료가 없으면 오늘 날짜
  const thisMonthDays = +(lastDataDay(data.spendDaily, data.quotesRaw, THIS_M).slice(8, 10) || new Date().getDate());
  const elapsedDays = (mo: string) => (mo === THIS_M ? thisMonthDays : daysOfMonth(mo));
  const dailySpend = (mo: string) => tot(mo) / (period ? (mo === pv ? period.prevDays : period.days) : compare && mo === pv ? compare.prevDays : elapsedDays(mo));
  // 수동 입력 MDF 는 달 전체 금액이다. 이번 달도 수동 입력이면 달 전체끼리 비교하고,
  // 이번 달이 API 값(1일~마지막 자료 날짜)인데 전월이 수동 금액이면 전월 동기간으로 자를 수 없어 비교하지 않는다
  // (예전에는 일수 비율로 나눈 추정치와 비교 — 실제 수집값만 쓴다, 2026-12-04 사용자 결정)
  const mdfNoCmp = !!compare && !period && !man(curM, 'MDF') && !!man(pv, 'MDF');
  const missing = uncollectedMedia(data.spend, [curM]).map((m): [string, string] => [m, '미수집']);
  // 매체별 성과 표 — 위 KPI 와 같은 기간 (전체 / 연도 합계 / 선택한 달·일 기간)
  const statsRows = allPeriod ? data.spend : data.spend.filter((r) => (yearTotal ? yearMonths : [curM]).includes(r.month));
  // 증감 비교 기간 — KPI 카드와 같다 (연도 합계는 전년 동기, 달·일 기간은 전월·직전 같은 일수). 전체 기간은 비교하지 않는다
  const statsPrev = allPeriod || hideYearCmp ? null : data.spend.filter((r) => (yearTotal ? lastYrMonths : [pv]).includes(r.month));
  const statsCmp = yearTotal ? '전년 동기' : cmp;
  // 매체별 광고 유입 견적 — 위 표와 같은 기간의 견적 (다른 사이트·전화 합산). 광고 유입 경로가 처음 기록된 달부터
  const adQuoteFrom = adQuoteFirstMonth(quoteStats.quotes);
  const statsQuotes = allPeriod ? quoteStats.quotes : quoteStats.quotes.filter((r) => (yearTotal ? yearMonths : [curM]).includes(r.month));
  const statsPrevQuotes = allPeriod || hideYearCmp ? null : quoteStats.quotes.filter((r) => (yearTotal ? lastYrMonths : [pv]).includes(r.month));
  const statsLabel = allPeriod ? '전체 기간' : yearTotal ? yearLabel : period ? period.label : ymLabel(curM);

  // 집행 상세 월별 보기 — 당월(또는 고른 일·기간) 한 달을 전월·전년과 비교한다 (2026-12-07 사용자 결정).
  // 진행 중인 달·일·기간은 같은 날짜 구간끼리만 비교하고, 날짜로 자를 수 없는 값은 비교하지 않는다(실제 수집값만)
  const activeMonths = activeMonthsOf({ allPeriod, yearTotal, period, curM });
  const monthView = !allPeriod && !yearTotal && detailUnit === 'month';
  const lyM = ym(Y - 1, +curM.slice(5));
  const sumRows = (rows: SpendRow[], f: (r: SpendRow) => boolean) => sumBy(rows.filter(f), (r) => r.cost);
  // 스토어 — API 값, 없으면 시트 값(달 전체 금액이라 일·기간 보기에서는 쓰지 않는다). 수동 입력 여부는 비교 가능 판단에 쓴다
  const storeManual = (mo: string) => !period && !sumRows(at(mo), isStoreRow) && !!man(mo, 'STORE');
  const storeOfView = (mo: string) => sumRows(at(mo), isStoreRow) || (!period ? man(mo, 'STORE') : 0);
  const mdfManual = (mo: string) => !period && !!man(mo, 'MDF');
  const openMonth = !period && curM === THIS_M;
  const cutMode = !!period || !!compare;
  const sideOfMonth = (mo: string, cut: boolean): SpendSide => ({ rows: at(mo), mdf: mdfCost(mo), store: storeOfView(mo), cut });
  const curSide = sideOfMonth(curM, cutMode);
  // 전월 — 진행 중인 달·일·기간은 앱이 같은 날짜 구간으로 바꿔 둔 값(전월 동기간). 그렇게 못 했으면 비교하지 않는다
  const prevCovered = period ? rangeCovered(data, period.prevRange) : !openMonth || !!compare;
  const prevBase = prevCovered ? sideOfMonth(pv, cutMode) : null;
  // MDF·스토어 수동 입력은 달 전체 금액 — 양쪽 다 수동이면 달 전체끼리, 한쪽만이면 비교하지 않는다
  const prevSide: SpendSide | null = prevBase && {
    ...prevBase,
    mdf: mdfManual(curM) === mdfManual(pv) ? prevBase.mdf : null,
    store: storeManual(curM) === storeManual(pv) ? prevBase.store : null,
  };
  // 전년 — 마감된 달은 작년 같은 달 전체, 진행 중인 달·일·기간은 작년 같은 날짜 구간의 일별 자료 (없으면 비교하지 않음)
  const curRange = period ? period.range : compare ? { from: `${curM}-01`, to: lastDataDay(data.spendDaily, data.quotesRaw, curM) } : null;
  const lyRows = curRange ? spendRowsInRange(data, lastYearRange(curRange), lyM) : null;
  const lySide: SpendSide | null = !cutMode
    ? openMonth
      ? null
      : sideOfMonth(lyM, false)
    : lyRows && {
        rows: lyRows,
        mdf: !mdfManual(curM) && !mdfManual(lyM) ? sumRows(lyRows, isMdfRow) : null,
        store: !storeManual(curM) && !storeManual(lyM) ? sumRows(lyRows, isStoreRow) : null,
        cut: true,
      };
  const monthCaption = period ? period.label : compare && curRange ? `${ymLabel(curM)} 1~${+curRange.to.slice(8, 10)}일` : ymLabel(curM);

  return (
    <View name="ads" title="매체 광고비">
      <ViewHeader
        title="매체 광고비"
        description="매체별·구분별 월간 광고비 집행 추이 및 소진 내역"
        status={status}
      />

      <KpiSection id="kpiAds" cmpLabel={allPeriod ? undefined : yearTotal ? yearCmp : cmp} pending={!allPeriod && !period && curM === THIS_M} longLabel={yearTotal || !!period}>
        {allPeriod ? (
          <>
            <KpiCard
              label="전체 누적 광고비"
              value={`${fmt(costIn(yearKeys))}원`}
              sub={`구글 ${dotYm(starts.google)}~ · 네이버 ${dotYm(starts.naver)}~${starts.meta ? ` · 메타 ${dotYm(starts.meta)}~` : ''}`}
              detail={mediaDetailOf(yearKeys)}
            />
            <KpiCard
              label="월평균 광고비"
              value={`${fmt(allSpendMonths ? Math.round(costIn(yearKeys) / allSpendMonths) : 0)}원`}
              sub={`${fmt(allSpendMonths)}개월 기준`}
              detail={monthAvgDetail(yearKeys, allSpendMonths)}
            />
            <KpiCard label="전체 MDF 소진" value={`${fmt(mdfIn(yearKeys))}원`} sub="전체 기간 합계" detail={mdfShareOf(yearKeys)} />
            <KpiCard label="전체 전환당 비용" value={cpaText(cpaIn(yearKeys))} sub="전체 기간 기준" detail={<KpiDetailItems items={[['광고전환', convIn(yearKeys)]]} />} />
          </>
        ) : yearTotal ? (
          <>
            <KpiCard
              label={
                <>
                  {yearLabel} 광고비
                  {curM === THIS_M && !period && (
                    <PendingTag />
                  )}
                </>
              }
              value={`${fmt(costIn(yearMonths))}원`}
              cur={costIn(yearMonths)}
              prev={costIn(lastYrMonths)}
              cmpLabel={yearCmp}
              detail={mediaDetailOf(yearMonths)}
            />
            <KpiCard
              label="월평균 광고비"
              value={`${fmt(spendMonths ? Math.round(costIn(yearMonths) / spendMonths) : 0)}원`}
              cur={spendMonths ? costIn(yearMonths) / spendMonths : null}
              prev={lastYrSpendMonths ? costIn(lastYrMonths) / lastYrSpendMonths : null}
              cmpLabel={yearCmp}
              detail={monthAvgDetail(yearMonths, spendMonths)}
            />
            <KpiCard
              label={`${yearLabel} MDF 소진`}
              value={`${fmt(mdfIn(yearMonths))}원`}
              cur={mdfIn(yearMonths)}
              prev={mdfIn(lastYrMonths)}
              cmpLabel={yearCmp}
              detail={mdfShareOf(yearMonths)}
            />
            <KpiCard
              label={`${yearLabel} 전환당 비용`}
              value={cpaText(cpaIn(yearMonths))}
              cur={cpaIn(yearMonths) || null}
              prev={cpaIn(lastYrMonths) || null}
              cmpLabel={yearCmp}
              detail={<KpiDetailItems items={[['광고전환', convIn(yearMonths)]]} />}
            />
          </>
        ) : (
          <>
        <KpiCard
          label={
            <>
              {curCaption} 광고비
              {curM === THIS_M && !period && (
                <PendingTag />
              )}
            </>
          }
          value={`${fmt(tot(curM))}원`}
          cur={tot(curM)}
          prev={tot(pv)}
          cmpLabel={cmp}
          detail={(() => {
            const items: [string, number | string][] = [];
            if (curGoogleCost > 0 || !missing.some(([m]) => m === 'Google')) items.push(['Google', curGoogleCost]);
            if (curNaverCost  > 0 || !missing.some(([m]) => m === 'Naver')) items.push(['Naver',  curNaverCost]);
            if (curMetaCost   > 0) items.push(['Meta',   curMetaCost]);
            if (items.length) items.push(...missing);
            return <KpiDetailItems items={items.length ? items : [['Google', 0], ['Naver', 0]]} />;
          })()}
        />
        <KpiCard
          label={
            <>
              {curCaption} 일평균 광고비
              {curM === THIS_M && !period && (
                <PendingTag />
              )}
            </>
          }
          value={`${fmt(dailySpend(curM))}원`}
          cur={dailySpend(curM)}
          prev={dailySpend(pv)}
          cmpLabel={cmp}
          detail={
            <KpiDetailItems
              items={[
                ...(curM === THIS_M && !period
                  ? ([
                      ['경과', `${elapsedDays(curM)}/${daysOfMonth(curM)}일`],
                    ] as [string, string][])
                  : ([['기간', `${period ? period.days : daysOfMonth(curM)}일`]] as [string, string][])),
              ]}
            />
          }
        />
        <KpiCard
          label={`${curCaption} MDF 소진`}
          value={`${fmt(mdfCost(curM))}원`}
          cur={mdfCost(curM)}
          prev={mdfCost(pv)}
          cmpLabel={mdfNoCmp ? undefined : cmp}
          detail={mdfRatioPct ? <p>광고비 대비 <b>{mdfRatioPct}%</b></p> : <p>광고비 대비 <b>0%</b></p>}
        />
        <KpiCard
          label={`${curCaption} 전환당 비용`}
          value={cpaText(cpa(curM))}
          cur={cpa(curM) || null}
          prev={cpa(pv) || null}
          cmpLabel={cmp}
          detail={<KpiDetailItems items={[['광고전환', curConv]]} />}
        />
          </>
        )}
      </KpiSection>

      {/* 아래 매체별 성과 표와 같은 기간·비교 기준 */}
      <InsightPanel
        name="ads"
        aiPage="매체 광고비"
        aiClosed={isClosedAiPeriod({ selectedMonth, allPeriod, yearTotal, dayTo: period?.range.to })}
        items={mediaInsights(statsRows, statsPrev, allPeriod ? undefined : statsCmp)}
        basis={statsLabel}
        foot={INSIGHT_FOOT_MEDIA}
        onSelectCategory={onSearchName && ((k: string) => onSearchName(categoryKeyScope(k)))}
        onSelectKeyword={onSearchName}
      />

      {allPeriod && (
        <ViewNote>
          ※ 전체 기간 합산 · 집계 시작 구글 {dotYm(starts.google)} · 네이버 {dotYm(starts.naver)}
          {starts.meta && ` · 메타 ${dotYm(starts.meta)}`}
        </ViewNote>
      )}

      {/* 보는 대상이 다른 묶음 → 탭. 집행 상세의 선택 기간/연간 추이는 카드 제목 줄의 구간 선택 */}
      <TabBar className="ads-tabs" id="adsTabs" role="group" aria-label="매체 광고비 보기">
        <TabButton className="btn-ads-tab" data-btn="ads-trend" active={tab === 'trend'} label="집행 · 매체 비교" onClick={() => setTab('trend')} />
        <TabButton className="btn-ads-tab" data-btn="ads-campaign" active={tab === 'campaign'} label="캠페인 성과" onClick={() => setTab('campaign')} />
      </TabBar>

      {tab === 'trend' && (
        <>
          <SpendDetailTable
            series={series}
            allMonths12={allMonths12}
            months={months}
            isFuture={isFuture}
            at={trendAt}
            mdfCost={trendMdf}
            storeCost={storeCost}
            lastY={lastY}
            allPeriod={allPeriod}
            month={
              monthView
                ? {
                    cur: curSide,
                    prev: prevSide,
                    ly: lySide,
                    prevLabel: cutMode ? (period ? period.cmpLabel : '전월 동기간') : '전월',
                    lyLabel: cutMode ? '전년 동기간' : '전년 동월',
                  }
                : undefined
            }
            subtitle={monthView ? `(${monthCaption})` : allPeriod ? undefined : `(${Y}년)`}
            colLabel={colLabel}
            activeMonths={activeMonths}
            tools={
              // 전체 기간·연도 합계는 당월이 없어 고를 것이 없다 — 단추를 숨긴다
              allPeriod || yearTotal ? undefined : (
                <SegmentedControl<'month' | 'year'>
                  size="sm"
                  options={[
                    { value: 'month', label: '선택 기간' },
                    { value: 'year', label: '연간 추이' },
                  ]}
                  value={detailUnit}
                  onChange={setDetailUnit}
                />
              )
            }
          />
          <MediaCompareTable rows={statsRows} prevRows={statsPrev} cmpLabel={statsCmp} periodLabel={statsLabel} />
          <AdQuoteCpaTable spend={statsRows} quotes={statsQuotes} prevSpend={statsPrev} prevQuotes={statsPrevQuotes} cmpLabel={statsCmp} periodLabel={statsLabel} trackedFrom={adQuoteFrom} />
        </>
      )}

      {tab === 'campaign' && <MediaStatsTabs site={data.site ?? 'itket'} rows={statsRows} prevRows={statsPrev} cmpLabel={statsCmp} periodLabel={statsLabel} />}
      <SecSrc sources={ADS_SOURCES} />
    </View>
  );
};
