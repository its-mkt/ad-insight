import React from 'react';
import type { DashboardData, QuoteRawRow, QuoteRow, SiteId, SourceShareItem, SyncStatus } from '../types/dashboard';
import {
  rowsByPeriod,
  buildSourceShareData,
  fmt,
  mLabel,
  prevM,
  cat1Of,
  quoteCat1Order,
  sumBy,
  ym,
  isOpenPeriod,
  pctLabel,
} from '../utils/format';
import { EXTERNAL_LINKS, SOURCE_LINKS } from '../utils/constants';
import { useQuoteStats } from '../hooks/useQuoteStats';
import { InsightPanel } from '../components/common/InsightPanel';
import { isClosedAiPeriod } from '../utils/aiFacts';
import { quoteInsights, INSIGHT_FOOT_QUOTE } from '../utils/insights';
import { categoryKeyScope } from '../utils/search';
import { quoteDetailsPending } from '../utils/quoteStats';
import { cmpCaptionOf, daysBetween, inDayRange, isLongRange, lastDayOf, type DayPeriod, type MonthToDateCompare } from '../utils/dayRange';
import { todayKey } from '../utils/guestCutoff';
import { QuoteListTable } from '../components/quotes/QuoteListTable';
import { adQuoteFirstMonth, isAdQuoteSource, originGroupCounts, originOf, PHONE_ORIGIN_GROUP, SOURCE_UNTRACKED_LABEL } from '../utils/quoteOrigin';
import { TrendTable } from '../components/quotes/TrendTable';
import { SourceShareTable } from '../components/quotes/SourceShareTable';
import { QuoteHourPanel } from '../components/quotes/QuoteHourPanel';
import { ChartTableToggle } from '../components/common/SegmentedControl';
import { TabBar, TabButton } from '../components/common/TabButton';
import { useChartTableMode } from '../hooks/useChartTableMode';
import { View } from '../components/common/View';
import { ViewNote } from '../components/common/Note';
import { ViewHeader, SecSrc, type SourceLinkItem } from '../components/common/ViewHeader';
import { KpiCard, KpiDetailItems, KpiSubValue, KpiSpendQuoteDetail, KpiPlaceholder, KpiSection, QuoteSalesValue } from '../components/charts/KpiCard';
import { GODOMALL_ORDERS, salesInMonths, salesInRange } from '../data/godomallOrders';
import { MultiChart } from '../components/charts/MultiChart';
import { SourceBarChart } from '../components/charts/SourceBarChart';
import { MonthlyQuotesTable } from '../components/quotes/MonthlyQuotesTable';
import { Card } from '../components/common/Card';
import { EmptyState } from '../components/common/EmptyState';
import { dotYm, inMonths, monthsAfter, monthsUpTo, periodStartsOf, sameMonthsLastYear, yearsOf } from '../utils/allPeriod';
import { quoteSeriesOf } from '../utils/chartSeries';
import { cpaInMonths, cpaSince } from '../utils/cpa';

interface QuotesViewProps {
  /** 이름(카테고리·키워드·캠페인)을 누르면 그 이름으로 검색 결과를 연다 — App 의 searchFromName */
  onSearchName?: (query: string) => void;
  data: DashboardData;
  status: SyncStatus;
  /** 실데이터를 받는 중 */
  isSyncing?: boolean;
  selectedMonth?: string;
  /** 기간 선택이 '전체' */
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

const QUOTES_SOURCES: SourceLinkItem[] = [
  { label: '아이티켓 고도몰 견적 목록', href: EXTERNAL_LINKS.itketEstimateList },
  SOURCE_LINKS.masterSheet,
  { label: '견적 접수 원본 시트', href: EXTERNAL_LINKS.quotesRawSheet },
  { label: '1시간 자동 동기화' },
];

/** 견적 현황 아래 내용 탭 — 추이·비중(카테고리·담당자별 포함) / 접수 목록 / 접수 시간대(시간대·요일·날짜) */
type QuotesTab = 'trend' | 'list' | 'hour';

/** 견적 현황 제목·설명 — 아이티켓은 zbyhp·cadkorea·전화문의를 합산하고, 다른 사이트는 그 사이트 견적만 */
const quotesTitle = (site?: SiteId) => (site === 'oncore' ? '온코어 견적 현황' : '아이티켓 견적 현황');
const quotesDescription = (site?: SiteId) =>
  site === 'oncore' ? '온코어 견적의 월별·카테고리별 유입 추이' : '아이티켓·zbyhp·cadkorea 견적과 전화문의의 월별·카테고리별 유입 추이';

const ORIGIN_COLORS: Record<string, string> = {
  itket: '--c-it',
  zbyhp: '--c-n',
  cadkorea: '--c-m',
  전화: '--c-g',
  톡플러스: '--c-ka',
};

export const QuotesView: React.FC<QuotesViewProps> = ({ data, status, isSyncing = false, selectedMonth, allPeriod = false, yearTotal = false, monthly, period, compare, noYearCompare = false, onSearchName }) => {
  // 건수·CPA 모두 아이티켓에 다른 사이트(zbyhp·cadkorea)·전화문의를 더해 센다 (2026-11-06 사용자 결정)
  const { quotes, quotesRaw } = useQuoteStats(data);
  const { quotes: trendQuotes, quotesRaw: trendRaw } = useQuoteStats(monthly ?? data);
  // 추이·비중 탭은 흐름과 막대 비중을 한눈에 보는 그래프가 읽기 쉬워 그래프 먼저 (휴대폰 배치는 표, 2026-12-04 사용자 결정)
  const [mode, setMode] = useChartTableMode();
  // 아래 내용은 보는 대상별 탭으로 나눈다 (유입 · 전환 화면처럼, 2026-12-04 탭·구간 선택 기준) — 기간을 바꿔도 고른 탭은 그대로
  const [tab, setTab] = React.useState<QuotesTab>('trend');

  if (!quotes.length) {
    return (
      <View name="quotes" title="견적 현황">
        <ViewHeader
          title={quotesTitle(data.site)}
          description={quotesDescription(data.site)}
          status={status}
        />
        <KpiSection id="kpiQuotes">
          <KpiPlaceholder label="견적 데이터" message="데이터 연결 필요" />
        </KpiSection>
        <Card name="empty" id="quotes-empty">
          <EmptyState message="취합된 실제 견적 데이터가 없습니다. 상단 [연결 설정] 버튼에서 데이터 연결을 완료해 주세요." />
        </Card>
      </View>
    );
  }

  const allAvailable = quotes.map((r) => r.month).filter(Boolean).sort();
  const fallbackLast = quotes.reduce((m, r) => (r.month > m ? r.month : m), '');
  const last = allPeriod ? fallbackLast :
    (selectedMonth && allAvailable.includes(selectedMonth) ? selectedMonth : undefined) ||
    selectedMonth ||
    fallbackLast;
  const years = yearsOf(allAvailable);
  const yr = allPeriod ? '' : last.slice(0, 4);
  const mm = +last.slice(5, 7);
  const curM = last.slice(0, 7);
  const pv = prevM(curM);
  // 전체 기간이면 달 대신 연도 단위로 본다
  const labels = allPeriod ? years.map((y) => `${y}년`) : Array.from({ length: mm }, (_, i) => `${i + 1}월`);
  const axisKeys = allPeriod ? years : monthsUpTo(last);
  // 월별 표는 기준월 뒤 남은 달(그해 12월까지)도 `–` 열로 (2026-12-04 사용자 요청, 그래프는 그대로)
  const restLabels = allPeriod ? [] : monthsAfter(curM).map((m) => `${+m.slice(5, 7)}월`);
  const months = axisKeys;
  const allMonths = allPeriod ? years : Array.from({ length: 12 }, (_, i) => ym(yr, i + 1));
  const firstM = allAvailable[0] || '';

  const allTotal = sumBy(quotes, (r) => r.count);

  const totM = (mo: string) =>
    sumBy(quotes.filter((r) => r.month === mo), (r) => r.count);
  const curTot = totM(curM);
  const pvTot = totM(pv);
  const ytdQuotes = sumBy(
    quotes.filter((r) => r.month >= ym(yr, 1) && r.month <= curM),
    (r) => r.count
  );
  // 견적 카드에 함께 보여 줄 고도몰 판매 건수 — 일·기간 보기는 그 기간, 전체는 견적과 같은 시작 달부터
  const curSales = period ? salesInRange(period.range.from, period.range.to) : salesInMonths([curM]);
  const ytdSales = salesInMonths(Array.from({ length: mm }, (_, i) => ym(yr, i + 1)));
  const allSales = salesInMonths(Object.keys(GODOMALL_ORDERS).filter((mo) => mo >= firstM && mo <= curM));



  const starts = periodStartsOf(data);
  const cpaMonths = yr ? monthsUpTo(last) : [];
  const lastYrMonths = sameMonthsLastYear(cpaMonths);
  // 진행 중인 달을 작년 같은 날짜까지로 자르지 못하면 전년 비교를 숨긴다 (2026-12-04 사용자 결정)
  const hideYearCmp = yearTotal && noYearCompare;
  const yearCmp = hideYearCmp ? undefined : '전년 동기';
  const ytdCpa = cpaInMonths(data.spend, quotes, cpaMonths, starts.cpaFrom);
  const lastYrCpa = cpaInMonths(data.spend, quotes, lastYrMonths, starts.cpaFrom);
  const { spend: cpaSpend, quotes: cpaQuotesCount, cpa: allCpa } = cpaSince(data.spend, quotes, starts.cpaFrom);

  /** 최다 접수 담당자 카드 — 미지정은 순위·평균에서 빼고, 하단 줄에는 담당 현황만 보여 준다 */
  const repCard = (label: string, rows: QuoteRawRow[], prevRows: QuoteRawRow[] | null = null, withAverage = true) => {
    const counts = new Map<string, number>();
    rows.forEach((r) => {
      if (r.salesRep) counts.set(r.salesRep, (counts.get(r.salesRep) || 0) + 1);
    });
    const ranked = [...counts.entries()].sort(([a, x], [b, y]) => y - x || a.localeCompare(b, 'ko'));
    const top = ranked[0];
    const assigned = sumBy(ranked, ([, n]) => n);
    const average = assigned / ranked.length;
    const unassigned = rows.length - assigned;
    const prevTopCount = prevRows && top
      ? prevRows.filter((r) => r.salesRep === top[0]).length || null
      : null;
    const items: [string, string][] = [
      ...(top ? ([['최다 접수', `${top[1]}건`]] as [string, string][]) : []),
      ...(withAverage ? ([['1인 평균', `${average < 10 ? average.toFixed(1) : fmt(average)}건`]] as [string, string][]) : []),
      ...(unassigned ? ([['미지정', `${fmt(unassigned)}건`]] as [string, string][]) : []),
    ];
    return (
      <KpiCard
        label={label}
        value={top?.[0] || '–'}
        cur={top?.[1] ?? null}
        prev={prevTopCount}
        cmpLabel={prevRows ? (yearTotal ? '전년 동기' : cmp) : undefined}
        detail={top ? <KpiDetailItems items={items} /> : <KpiDetailItems items={[['최다 접수', '0건']]} />}
      />
    );
  };

  const siteBreak = (rows: QuoteRawRow[]): React.ReactNode => <KpiDetailItems items={originGroupCounts(rows, data.site)} />;
  const curSiteDetail = siteBreak(quotesRaw.filter((r) => r.date?.slice(0, 7) === curM));
  const allSiteDetail = siteBreak(quotesRaw);

  const { items: srcItems, excluded: srcExcluded } = buildSourceShareData(
    quotesRaw,
    allPeriod || yearTotal ? yr : curM, // 월·일 기간을 고르면 그 달, 연도 합계·전체 기간이면 누적
    quotes,
    allPeriod ? undefined : curM
  );
  // 유입 매체 비중 — 경로가 확인된 매체에 전화/톡플러스(문의 방법)·수집 불가(경로 없음)를 더해 총 견적 기준으로 본다
  const srcTotal = sumBy(srcItems, (s) => s.count ?? 0) + srcExcluded.phone + srcExcluded.site;
  const srcShareItems: SourceShareItem[] = [
    ...srcItems.map((s) => ({ ...s, k: s.k === '기타' ? '기타 (GPT, Gemini 등)' : s.k })),
    { k: PHONE_ORIGIN_GROUP, c: '--c-ka', count: srcExcluded.phone, v: 0 },
    { k: SOURCE_UNTRACKED_LABEL, c: '--c-rest', count: srcExcluded.site, v: 0 },
  ]
    .filter((s) => (s.count ?? 0) > 0)
    .map((s) => ({ ...s, v: srcTotal ? Math.round(((s.count ?? 0) / srcTotal) * 1000) / 10 : 0 }))
    .sort((a, b) => (b.count ?? 0) - (a.count ?? 0));
  const srcNote = `※ ${PHONE_ORIGIN_GROUP}: 문의 방법 · ${SOURCE_UNTRACKED_LABEL}: 경로 기록 없음`;

  // 추이 차트·표의 견적 — 선택한 달까지만 본다
  const yrQuotes = rowsByPeriod(trendQuotes)(yr).filter((r) => r.month <= curM);
  // KPI 카드 범위: 월 선택 → 당월, 연도 전체 → 연간 (차트는 항상 yrQuotes 사용)
  const kpiQuotes = yearTotal
    ? rowsByPeriod(quotes)(yr).filter((r) => r.month <= curM)
    : quotes.filter((r) => r.month === curM);
  const kpiLabel = yearTotal ? `${yr}년` : period ? period.label : mLabel(curM);
  const cmp = cmpCaptionOf(period, compare);

  // KPI CPA: 월 선택 → 당월 / 전월 비교, 연도 전체 → 연간 / 전년 동기 비교
  const curSpendTot = sumBy(data.spend.filter((r) => r.month === curM), (r) => r.cost);
  const curAdQuotes = sumBy(quotes.filter((r) => r.month === curM), (r) => r.count);
  const pvSpendTot = sumBy(data.spend.filter((r) => r.month === pv), (r) => r.cost);
  const pvAdQuotes = sumBy(quotes.filter((r) => r.month === pv), (r) => r.count);
  const curCpa = curM >= starts.cpaFrom && curAdQuotes > 0 ? curSpendTot / curAdQuotes : 0;
  const pvCpa = pv >= starts.cpaFrom && pvAdQuotes > 0 ? pvSpendTot / pvAdQuotes : 0;
  const kpiCpa = yearTotal ? ytdCpa : curCpa;
  const kpiPrevCpa = yearTotal ? (lastYrMonths[0] >= starts.cpaFrom ? lastYrCpa : null) : (pvCpa || null);
  const kpiCpaCompLabel = yearTotal ? yearCmp : cmp;
  const ytdValidMonths = cpaMonths.filter((mo) => mo >= starts.cpaFrom);
  const kpiSpend = yearTotal
    ? sumBy(data.spend.filter(inMonths(ytdValidMonths)), (r) => r.cost)
    : curM >= starts.cpaFrom ? curSpendTot : 0;
  const kpiAdQuotes = yearTotal
    ? sumBy(quotes.filter(inMonths(ytdValidMonths)), (r) => r.count)
    : curM >= starts.cpaFrom ? curAdQuotes : 0;
  const kpiCpaDetail = (
    <KpiSpendQuoteDetail spend={kpiSpend} quotes={kpiAdQuotes} />
  );

  // 광고 유입 견적 — 유입 경로가 네이버(광고)·구글(광고)인 견적. 경로는 adFrom 달부터 기록돼 그 전 달은 세지 않는다 (0건으로 보이지 않게 '–', 비교도 안 함).
  // 견적당 광고비의 광고비도 기록한 달만 센다 — 카테고리 효율 화면의 '광고 유입 CPA' 와 같은 기준
  const adFrom = adQuoteFirstMonth(trendQuotes);
  const adTracked = (mo: string) => !!adFrom && mo >= adFrom;
  const adCard = (label: string, rows: QuoteRow[], spend: number, prevRows: QuoteRow[] | null, cmpLabel?: string) => {
    const tracked = rows.filter((r) => adTracked(r.month));
    const adRows = tracked.filter((r) => isAdQuoteSource(r.source));
    const count = sumBy(adRows, (r) => r.count);
    const total = sumBy(tracked, (r) => r.count);
    const has = tracked.length > 0;
    // 비교 기간이 기록 시작 전에 걸치면 비교하지 않는다
    const prevCount = prevRows && prevRows.length && prevRows.every((r) => adTracked(r.month))
      ? sumBy(prevRows.filter((r) => isAdQuoteSource(r.source)), (r) => r.count)
      : null;
    const mediaCount = (media: 'Naver' | 'Google') => sumBy(adRows.filter((r) => isAdQuoteSource(r.source, media)), (r) => r.count);
    return (
      <KpiCard to="cat-efficiency"
        label={<span data-tip={`유입 경로가 네이버(광고)·구글(광고)인 견적, 괄호는 전체 견적 중 비중. 유입 경로는 ${adFrom ? dotYm(adFrom) : '–'}부터 기록됩니다`} data-tip-desc="">{label}</span>}
        value={has ? <KpiSubValue main={`${fmt(count)}건`} sub={total > 0 ? ` (${pctLabel(Math.round((count / total) * 1000) / 10)})` : ''} /> : '–'}
        cur={has && prevCount !== null ? count : null}
        prev={prevCount || null}
        cmpLabel={prevCount !== null ? cmpLabel : undefined}
        detail={
          <KpiDetailItems
            items={[
              ['네이버', has ? mediaCount('Naver') : '–'],
              ['구글', has ? mediaCount('Google') : '–'],
              ['견적당 광고비', has && count > 0 && spend > 0 ? `${fmt(spend / count)}원` : '–'],
            ]}
          />
        }
      />
    );
  };
  const spendOfMonths = (list: string[]) => sumBy(data.spend.filter((r) => list.includes(r.month) && adTracked(r.month)), (r) => r.cost);

  // 접수 목록 — 기간 보기에서는 날짜를 옮기지 않은 원본(trendRaw)에서 실제 날짜로 고른다
  const listRows = trendRaw.filter((r) => {
    if (period) return inDayRange(r.date, period.range);
    if (allPeriod) return true;
    const mo = r.date?.slice(0, 7) ?? '';
    return yearTotal ? mo.startsWith(yr) && mo <= curM : mo === curM;
  });
  const listPeriod = period ? period.label : allPeriod ? '전체 기간' : kpiLabel;
  // 접수 시간대 탭의 날짜별 막대 — 한 달·31일까지의 일·기간 보기만 (연도·전체 기간·긴 기간은 날짜가 너무 많아 요일별만). 오늘 뒤 날짜는 그리지 않는다
  const today = todayKey();
  const hourDays = period
    ? isLongRange(period.range)
      ? undefined
      : daysBetween(period.range.from, period.range.to).filter((d) => d <= today)
    : allPeriod || yearTotal
      ? undefined
      : daysBetween(`${curM}-01`, lastDayOf(curM)).filter((d) => d <= today);
  // 접수처 비중 — 아래 접수 목록과 같은 기간·같은 행으로 센다. 전화문의 시트 건은 시트의 경로(전화·톡플러스·메일)로 나눈다
  // 건이 있는 접수처만 보인다 (0건은 막대·표 공용 컴포넌트에서도 숨긴다)
  const originCounts = new Map<string, number>();
  listRows.forEach((r) => {
    const o = originOf(r);
    originCounts.set(o, (originCounts.get(o) || 0) + 1);
  });
  const originItems = [...originCounts.keys()]
    .map((k) => {
      const count = originCounts.get(k) || 0;
      return { k, c: ORIGIN_COLORS[k] || '--c-etc', count, v: listRows.length ? Math.round((count / listRows.length) * 1000) / 10 : 0 };
    })
    .sort((a, b) => b.count - a.count);
  const showTrendChart = allPeriod || yearTotal;
  const trendTitle = allPeriod ? '연도별 견적 접수 수' : '월별 견적 접수 수';

  // 추이 차트: 건수 상위 6개 1차 카테고리 + 그 외
  const yrQuotesAt = rowsByPeriod(yrQuotes);
  const series = quoteSeriesOf(yrQuotes, axisKeys, yrQuotesAt);

  // 추이 표: 차트와 달리 '그 외'로 묶지 않고 1차 카테고리를 모두 펼친다
  const trendTableSeries = quoteCat1Order(yrQuotes)
    .map((k) => ({
      k,
      c: '--acc',
      v: axisKeys.map((key) =>
        sumBy(
          yrQuotesAt(key).filter((r) => cat1Of(r.category || '기타') === k),
          (r) => r.count
        )
      ),
    }))
    .filter((s) => s.v.some((x) => x));

  return (
    <View name="quotes" title="견적 현황">
      <ViewHeader
        title={quotesTitle(data.site)}
        description={quotesDescription(data.site)}
        status={status}
      />

      <KpiSection id="kpiQuotes">
        {allPeriod ? (
          <>
            <KpiCard label="전체 누적 견적/판매" value={<QuoteSalesValue quotes={allTotal} sales={allSales} />} sub={`${dotYm(firstM)} ~ ${dotYm(curM)}`} detail={allSiteDetail} />
            <KpiCard to="cat-efficiency"
              label={<>견적당 광고비 (CPA)</>}
              value={allCpa ? `${fmt(allCpa)}원` : '–'}
              sub={`${dotYm(starts.cpaFrom)} 이후 기준`}
              detail={<KpiSpendQuoteDetail spend={cpaSpend} quotes={cpaQuotesCount} />}
            />
            {repCard('전체 최다 접수 담당자', quotesRaw, null, false)}
            {adCard('전체 광고 유입 견적', quotes, spendOfMonths([...new Set(data.spend.map((r) => r.month))]), null)}
          </>
        ) : (
          <>
        {!yearTotal && (
          <KpiCard
            label={`${kpiLabel} 총 견적/판매`}
            value={<QuoteSalesValue quotes={curTot} sales={curSales} />}
            cur={curTot}
            prev={pvTot}
            cmpLabel={cmp}
            detail={curSiteDetail}
          />
        )}
        {yearTotal && (
          <KpiCard
            label={<>{yr}년 누적 견적/판매 (1~{mm}월)</>}
            value={<QuoteSalesValue quotes={ytdQuotes} sales={ytdSales} />}
            cur={ytdQuotes}
            prev={sumBy(quotes.filter((r) => r.month >= ym(+yr - 1, 1) && r.month <= ym(+yr - 1, mm)), (r) => r.count)}
            cmpLabel={yearCmp}
            detail={siteBreak(quotesRaw.filter((r) => r.date?.slice(0, 4) === yr && r.date.slice(0, 7) <= curM))}
          />
        )}
        <KpiCard to="cat-efficiency"
          label={<>{kpiLabel} 견적당 광고비 (CPA)</>}
          value={kpiCpa ? `${fmt(kpiCpa)}원` : '–'}
          cur={kpiCpa || null}
          prev={kpiPrevCpa}
          cmpLabel={kpiCpaCompLabel}
          detail={kpiCpaDetail}
        />
        {repCard(
          `${kpiLabel} 최다 접수 담당자`,
          quotesRaw.filter((r) => {
            const mo = r.date?.slice(0, 7) ?? '';
            return yearTotal ? mo.startsWith(yr) && mo <= curM : mo === curM;
          }),
          // 연간은 전년 같은 달들과 비교한다 (다른 연간 KPI 와 같은 '전년 동기')
          hideYearCmp ? null : yearTotal ? quotesRaw.filter((r) => lastYrMonths.includes(r.date?.slice(0, 7) ?? '')) : quotesRaw.filter((r) => r.date?.slice(0, 7) === pv),
        )}
        {adCard(
          `${kpiLabel} 광고 유입 견적`,
          kpiQuotes,
          // 달·기간은 그 달 광고비(기간 보기면 그 기간), 연간은 1~선택 월 중 기록한 달
          yearTotal ? spendOfMonths(cpaMonths) : spendOfMonths([curM]),
          hideYearCmp ? null : yearTotal ? quotes.filter(inMonths(lastYrMonths)) : quotes.filter((r) => r.month === pv),
          yearTotal ? yearCmp : cmp,
        )}
          </>
        )}
      </KpiSection>

      {/* KPI 와 같은 범위(달 → 전월·전월 동기간, 연도 → 전년 동기). 전체 기간·전년 비교를 숨긴 연도 합계는 비교 대상이 없어 뺀다 */}
      {!allPeriod && !hideYearCmp && (
        <InsightPanel
          name="quotes"
          aiPage="견적 현황"
          aiClosed={isClosedAiPeriod({ selectedMonth, yearTotal, dayTo: period?.range.to })}
          items={quoteInsights(
            kpiQuotes,
            yearTotal ? quotes.filter(inMonths(lastYrMonths)) : quotes.filter((r) => r.month === pv),
            yearTotal ? '전년 동기' : cmp
          )}
          basis={kpiLabel}
          foot={INSIGHT_FOOT_QUOTE}
          onSelectCategory={onSearchName && ((k: string) => onSearchName(categoryKeyScope(k)))}
          onSelectKeyword={onSearchName}
        />
      )}

      {allPeriod && (
        <ViewNote>
          ※ 전체 기간 합산 · 견적 {dotYm(firstM)}부터 · 유입 매체 2026.10.12부터
        </ViewNote>
      )}

      {/* 보는 대상이 다른 묶음 → 탭. 탭 안의 그래프/표는 구간 선택 (탭 안에서 또 나눌 때는 구간 선택) */}
      <TabBar className="quotes-tabs" id="quotesTabs" role="group" aria-label="견적 현황 보기">
        <TabButton className="btn-quotes-tab" data-btn="quotes-trend" active={tab === 'trend'} label="추이 · 비중" onClick={() => setTab('trend')} />
        <TabButton className="btn-quotes-tab" data-btn="quotes-list" active={tab === 'list'} label="접수 목록" count={listRows.length} onClick={() => setTab('list')} />
        <TabButton className="btn-quotes-tab" data-btn="quotes-hour" active={tab === 'hour'} label="접수 시간대" onClick={() => setTab('hour')} />
      </TabBar>

      {tab === 'trend' && <ChartTableToggle value={mode} onChange={setMode} />}

      {tab === 'trend' && (
        <>
          {/* 추이는 여러 기간을 비교할 때만 의미가 있어 '전체'(연도 합계·전체 기간)에서만 보여 준다 */}
          {showTrendChart && (mode === 'chart' ? (
            <MultiChart id="chQuote" title={trendTitle} labels={labels} series={series} unit="건" partialLast={isOpenPeriod(axisKeys.at(-1))} />
          ) : (
            <TrendTable id="quotes-trend" title={trendTitle} nameLabel="카테고리" labels={labels} series={trendTableSeries} restLabels={restLabels} totalShare />
          ))}

          <div className="grid grid-4">
            <Card name="quotes-src" id="quotes-src" title="유입 매체 비중" subtitle={`(${listPeriod} · ${fmt(srcTotal)}건)`}>
              {mode === 'chart' ? (
                <SourceBarChart id="chSrc" colorTop={5} items={srcShareItems} emptyMessage="취합된 실제 유입 매체 데이터가 없습니다." />
              ) : (
                <SourceShareTable items={srcShareItems} emptyMessage="취합된 실제 유입 매체 데이터가 없습니다." />
              )}
              <ViewNote>{srcNote}</ViewNote>
            </Card>
            <Card name="quotes-origin" id="quotes-origin" title="접수처 비중" subtitle={`(${listPeriod} · ${fmt(listRows.length)}건)`}>
              {mode === 'chart' ? (
                <SourceBarChart id="chOrigin" nameLabel="접수처" itemColors colorTop={5} items={listRows.length ? originItems : []} emptyMessage="선택한 기간의 접수 내역이 없습니다." />
              ) : (
                <SourceShareTable tableId="tbQuoteOrigin" nameLabel="접수처" items={listRows.length ? originItems : []} emptyMessage="선택한 기간의 접수 내역이 없습니다." />
              )}
              <ViewNote>※ 전화·톡플러스·메일은 수기 기록 건만 집계 (2024.07~)</ViewNote>
            </Card>
            {(['cat', 'rep'] as const).map((group) => (
              <MonthlyQuotesTable
                key={group}
                group={group}
                quotes={period ? quotes : trendQuotes}
                quotesRaw={period ? quotesRaw : trendRaw}
                yr={yr}
                curM={curM}
                months={months}
                allMonths={allMonths}
                allPeriod={allPeriod}
                yearTotal={yearTotal}
                viewMode={mode}
                periodLabel={listPeriod}
                isRange={!!period}
              />
            ))}
          </div>
        </>
      )}

      {/* 접수 목록과 같은 기간·같은 행 — 시간대별·요일별(날짜별) 막대 — 그래프만 있어 그래프/표 전환은 숨긴다 */}
      {tab === 'hour' && <QuoteHourPanel rows={listRows} periodLabel={listPeriod} days={hourDays} today={today} />}

      {tab === 'list' && (
        <QuoteListTable rows={listRows} periodLabel={listPeriod} detailsPending={quoteDetailsPending(data, isSyncing)} resetKey={`${curM}|${allPeriod}|${yearTotal}|${period?.label ?? ''}`} />
      )}
      <SecSrc sources={QUOTES_SOURCES} />
    </View>
  );
};
