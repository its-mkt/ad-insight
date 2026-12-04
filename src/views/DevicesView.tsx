import React, { useMemo, useState } from 'react';
import type { SiteId, SyncStatus } from '../types/dashboard';
import { KpiCard, KpiDetailItems, KpiSection } from '../components/charts/KpiCard';
import { MultiChart } from '../components/charts/MultiChart';
import { CardChartTableTabs, ChartTableToggle, SegmentedControl } from '../components/common/SegmentedControl';
import { useChartTableMode } from '../hooks/useChartTableMode';
import { RowBarsChart, type RowBarsRow, type RowBarsSeries } from '../components/charts/RowBarsChart';
import { TrendTable } from '../components/quotes/TrendTable';
import { TabBar, TabButton } from '../components/common/TabButton';
import { Card } from '../components/common/Card';
import { EmptyState } from '../components/common/EmptyState';
import { MediaPill } from '../components/common/MediaPill';
import { PendingTag } from '../components/common/Muted';
import { ViewNote } from '../components/common/Note';
import { TableFootnote } from '../components/common/TableFootnote';
import { NumTd, TotalRow } from '../components/common/TableRows';
import { Th } from '../components/common/Th';
import { View } from '../components/common/View';
import { ViewHeader } from '../components/common/ViewHeader';
import { AdApiSource } from '../components/common/ExtLink';
import { SkelChartCard, SkelKpi, SkelTable } from '../components/common/SkeletonView';
import {
  AD_DEVICE_FROM,
  AD_DEVICE_MONTHS,
  AD_DEVICE_ROWS,
  channelLabelOf,
  DEVICE_COLORS,
  DEVICE_KEYS,
  DEVICE_LABELS,
  GA4_FIRST_MONTH,
  loadGa4Devices,
  orderDeviceLabel,
  type DeviceKey,
  type Ga4ConvId,
  type Ga4DeviceMonth,
} from '../data/deviceStats';
import { GODOMALL_ORDER_LINES, GODOMALL_ORDERS, lineInCutoff } from '../data/godomallOrders';
import { usePreviewMode } from '../context/PreviewModeContext';
import { previewRealDevices } from '../data/previewPayload';
import { compareMonthsOf, monthsAfter, monthsUpTo, periodMonthsOf } from '../utils/allPeriod';
import { activeMonthsOf, toDayKey } from '../utils/dayRange';
import { ctrText, fmt, isOpenPeriod, mLabel, sumBy, THIS_M, ym } from '../utils/format';
import { useAsyncData } from '../hooks/useAsyncData';

interface DevicesViewProps {
  status: SyncStatus;
  selectedMonth: string;
  allPeriod?: boolean;
  yearTotal?: boolean;
  /** 이 달까지만 보여 준다 — 로그인하지 않으면 진행 중인 달을 빼고 지난달까지 (빈 값이면 제한 없음) */
  untilMonth?: string;
  /** 이 날까지만 보여 준다 — 로그인하지 않으면 어제. 판매는 이날까지 결제된 주문만, 오늘 값이 섞인 진행 중인 달의 월 합계(GA4·구글 광고)는 마감 후 반영으로 둔다 (빈 값이면 제한 없음) */
  cutoffDay?: string;
  /** 보고 있는 사이트 — GA4·고도몰 값을 그 사이트 것으로 그린다 (화면 구성·문구는 사이트와 상관없이 같다) */
  site?: SiteId;
}

const TITLE = '기기별 통계';
/** KPI 로 보여 주는 기기 — GA4 의 기타(스마트 TV 등)는 거의 없어 표에서만 보인다 */
const KPI_DEVICES: DeviceKey[] = ['desktop', 'mobile', 'tablet'];
const PENDING = '수집 전';
const CLOSED = '마감 후 반영';
/** 전환 종류의 화면 이름과, 그 전환을 세는 화면 (표 산출 근거) */
const CONV_NAMES: Record<Ga4ConvId, string> = { estimate: '견적 완료', order: '주문 완료' };
const CONV_BASIS: Record<Ga4ConvId, string> = { estimate: '견적 요청 완료 화면을 본 세션', order: '주문 완료 화면을 본 세션' };
const pctText = (n: number | null) => (n === null ? '–' : `${n.toFixed(1)}%`);
const share = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : null);

/** 여러 달의 GA4 값을 합친다. 그 항목이 수집된 달만 더하고, 수집된 달 수를 함께 돌려준다 */
function sumGa4<T>(ga4: Record<string, Ga4DeviceMonth>, months: string[], pick: (m: Ga4DeviceMonth) => T | null, add: (acc: Map<string, number>, v: T) => void) {
  const acc = new Map<string, number>();
  let measured = 0;
  months.forEach((mo) => {
    const v = ga4[mo] ? pick(ga4[mo]) : null;
    if (v === null) return;
    measured++;
    add(acc, v);
  });
  return { acc, measured };
}
const addDevices = (acc: Map<string, number>, v: Partial<Record<DeviceKey, number>>) =>
  Object.entries(v).forEach(([d, n]) => acc.set(d, (acc.get(d) ?? 0) + (n ?? 0)));

/** 표 제목 옆 보조 글자 — 고른 기간 중 일부 달만 수집됐으면 몇 달인지 밝힌다 */
const coverText = (measured: number, total: number) => (measured === 0 ? PENDING : measured < total ? `${total}개월 중 ${measured}개월 수집` : '');

/** 기기별 통계 화면 탭 — 방문 · 전환(GA4: 추이·유입 채널) / 광고 · 판매(매체 API·고도몰) */
type DeviceTab = 'visit' | 'sales';

export const DevicesView: React.FC<DevicesViewProps> = ({ status, selectedMonth, allPeriod = false, yearTotal = false, untilMonth, cutoffDay, site = 'itket' }) => {
  // 로그인 전 미리보기 — 기기 비중만 실제 값이라 광고·판매 표의 비중 칸만 흐림 없이 보여 준다 (절대값 칸은 예시 숫자라 흐리게)
  const reveal = usePreviewMode() && previewRealDevices();
  // 실제 비중을 받으면 두 표를 새로 그린다 — 먼저 그린 예시 칸의 * 처리가 같은 글자(100% 등)에 남지 않게 (key)
  const yr = selectedMonth.slice(0, 4);
  // GA4 수집 첫 달부터 이번 달까지
  const allMonths = useMemo(() => {
    const out: string[] = [];
    for (let y = +GA4_FIRST_MONTH.slice(0, 4); y <= +THIS_M.slice(0, 4); y++) for (let m = 1; m <= 12; m++) out.push(ym(y, m));
    return out.filter((mo) => mo >= GA4_FIRST_MONTH && mo <= (untilMonth || THIS_M));
  }, [untilMonth]);
  const scope = useMemo(() => periodMonthsOf({ allPeriod, yearTotal, all: allMonths, curM: selectedMonth }), [allPeriod, yearTotal, selectedMonth, allMonths]);
  const prevScope = useMemo(() => compareMonthsOf({ allPeriod, yearTotal, months: scope, curM: selectedMonth }), [allPeriod, yearTotal, scope, selectedMonth]);
  // 추이 차트: 전체 기간은 수집된 모든 달, 그 밖에는 그 해 1월~기준월
  const chartMonths = useMemo(() => (allPeriod ? allMonths : monthsUpTo(selectedMonth)), [allPeriod, allMonths, selectedMonth]);

  // 처음 보기는 표 — 기기 세 줄 × 월 숫자를 바로 읽는 표가 편하다 (2026-12-04 사용자 결정)
  const [trendMode, setTrendMode] = useChartTableMode('table');
  // 화면 탭 — 방문 · 전환 / 광고 · 판매 (보는 대상별, 탭은 꼭 필요한 만큼만 — 2026-12-04 사용자 지시). 기간을 바꿔도 고른 탭은 그대로
  const [pageTab, setPageTab] = useState<DeviceTab>('visit');
  // 추이 카드 안 방문·전환 전환 — 탭 안에서 또 나누는 것이라 카드 제목 줄의 구간 선택
  const [trendTab, setTrendTab] = useState<'visit' | 'conv'>('visit');
  // 아직 안 받은 달로 바꾸면 받는 동안 '수집 전' 대신 불러오는 중으로 보여 준다 (이미 받은 달 안이면 이전 값을 그대로 둔다)
  const ga4Months = [...new Set([...scope, ...prevScope, ...chartMonths])];
  const ga4: Record<string, Ga4DeviceMonth> | null =
    useAsyncData(() => loadGa4Devices(ga4Months, site), [scope, prevScope, chartMonths, site], (g) => ga4Months.every((m) => m in g)) ?? null;

  const periodLabel = allPeriod ? '전체 기간' : yearTotal ? `${yr}년` : mLabel(selectedMonth);
  const partial = scope.includes(THIS_M);
  // 달 합계로만 받는 값(GA4·구글 기기별 광고)은 진행 중인 달에 오늘 값이 섞여 있다 — 마지막 날이 있으면(비로그인) 그 달은 빼고 마감 후 반영으로 둔다
  const liveHidden = !!cutoffDay && partial;
  const g = useMemo(() => {
    const all = ga4 ?? {};
    return cutoffDay ? Object.fromEntries(Object.entries(all).filter(([mo]) => mo !== THIS_M)) : all;
  }, [ga4, cutoffDay]);
  // 비교 기준 — 마감된 달은 전월 전체, 진행 중인 달 하나는 전월 동기간 (2026-12-03 사용자 요청: 당월만 증감이 없던 것).
  // GA4 기기 값은 달 합계라 수집기가 진행 중인 달에 넣어 둔 전월 같은 기간 값(prevSame)으로 비교하고, 없으면 비교하지 않는다.
  // 연도 합계·전체 기간에 진행 중인 달이 들면 작년 같은 날짜로 자를 값이 없어 비교하지 않는다
  const liveMonth = partial && !allPeriod && !yearTotal && !liveHidden;
  const sameDay = liveMonth ? g[THIS_M]?.prevSame ?? null : null;
  const cmpLabel = allPeriod || (partial && !sameDay) ? undefined : sameDay ? '전월 동기간' : yearTotal ? '전년 동기' : '전월';
  // 판매는 주문마다 결제일이 있어 GA4 와 따로 오늘 날짜까지 자른다
  const saleCmpDay = liveMonth ? toDayKey(new Date()).slice(8, 10) : null;
  const saleCmpLabel = allPeriod || (partial && !saleCmpDay) ? undefined : saleCmpDay ? '전월 동기간' : yearTotal ? '전년 동기' : '전월';
  /** GA4 값이 없을 때의 글자 */
  const gaWait = liveHidden ? CLOSED : PENDING;

  // GA4 방문·전환
  const pickSessions = (m: Ga4DeviceMonth) => (Object.keys(m.sessions).length ? m.sessions : null);
  const visits = sumGa4(g, scope, pickSessions, addDevices);
  const prevVisits = sameDay
    ? { acc: new Map(Object.entries(sameDay.sessions) as [string, number][]), measured: 1 }
    : sumGa4(g, prevScope, (m) => (Object.keys(m.sessions).length ? m.sessions : null), addDevices);
  const conv = (id: Ga4ConvId, months: string[]) => sumGa4(g, months, (m) => m.conv?.[id] ?? null, addDevices);
  // 전환을 받은 달이 있는데 견적 완료가 한 번도 없으면 그 사이트는 견적 완료를 세지 않는다 (견적 완료 화면이 없는 온코어) —
  // 그때는 '수집 전' 대신 실제로 세는 주문 완료를 기준 전환으로 보여 준다 (사이트 이름이 아니라 받은 데이터로 판단)
  const loaded = Object.values(g);
  const estimateUntracked = loaded.some((m) => m.conv) && !loaded.some((m) => m.conv?.estimate != null) && loaded.some((m) => m.conv?.order != null);
  const mainConv: Ga4ConvId = estimateUntracked ? 'order' : 'estimate';
  const convName = CONV_NAMES[mainConv];
  const estimates = conv('estimate', scope);
  const orders = conv('order', scope);
  const visitTotal = sumBy([...visits.acc.values()], (n) => n);
  // 전환율의 분모 — 기준 전환이 수집된 달의 방문만 더한다 (방문은 더 일찍부터 수집돼 여러 달을 합치면 전환율이 낮게 나온다)
  const visitsForConv = sumGa4(g, scope.filter((mo) => g[mo]?.conv?.[mainConv] != null), pickSessions, addDevices);

  // 기기 × 채널 (방문·기준 전환)
  const addChannelVisits = (acc: Map<string, number>, rows: NonNullable<Ga4DeviceMonth['channels']>) => rows.forEach((r) => acc.set(`${r.device}|${r.channel}`, (acc.get(`${r.device}|${r.channel}`) ?? 0) + r.sessions));
  const chVisits = sumGa4(g, scope, (m) => m.channels, addChannelVisits);
  const chVisitsForEst = sumGa4(g, scope.filter((mo) => g[mo]?.convChannels?.[mainConv] != null), (m) => m.channels, addChannelVisits);
  const chEst = sumGa4(g, scope, (m) => m.convChannels?.[mainConv] ?? null, (acc, rows) => rows.forEach((r) => acc.set(`${r.device}|${r.channel}`, (acc.get(`${r.device}|${r.channel}`) ?? 0) + r.s)));
  const channelNames = [...new Set([...chVisits.acc.keys()].map((k) => k.slice(k.indexOf('|') + 1)))].sort(
    (a, b) => sumBy(DEVICE_KEYS, (d) => chVisits.acc.get(`${d}|${b}`) ?? 0) - sumBy(DEVICE_KEYS, (d) => chVisits.acc.get(`${d}|${a}`) ?? 0)
  );
  const tableDevices = KPI_DEVICES;

  // 광고 — 매체마다 기기 자료가 있는 달만
  // 네이버는 어제까지의 일별 값을 쌓으므로 진행 중인 달도 그대로 쓴다
  const adMonths = (media: 'Google' | 'Naver') => scope.filter((m) => AD_DEVICE_MONTHS[media].has(m) && !(media === 'Google' && liveHidden && m === THIS_M));
  const googleClosed = liveHidden && AD_DEVICE_MONTHS.Google.has(THIS_M) && adMonths('Google').length === 0;
  const adRows = (['Google', 'Naver'] as const).flatMap((media) => {
    const months = new Set(adMonths(media));
    return DEVICE_KEYS.map((device) => {
      const rows = AD_DEVICE_ROWS.filter((r) => r.media === media && r.device === device && months.has(r.month));
      return { media, device, cost: sumBy(rows, (r) => r.cost), imp: sumBy(rows, (r) => r.imp), clk: sumBy(rows, (r) => r.clk), conv: sumBy(rows, (r) => r.conv), n: rows.length };
    }).filter((r) => r.n > 0);
  });
  /** 매체 안에서의 지표 합 — 미리보기는 기기 비중을 매체마다 낸다 */
  const adMediaTotal = (media: string, k: 'cost' | 'imp' | 'clk' | 'conv') => sumBy(adRows.filter((r) => r.media === media), (r) => r[k]);
  const adTotal = { cost: sumBy(adRows, (r) => r.cost), imp: sumBy(adRows, (r) => r.imp), clk: sumBy(adRows, (r) => r.clk), conv: sumBy(adRows, (r) => r.conv) };
  // 네이버는 날마다 쌓아 첫 수집일이 고른 기간 안이면 그날부터의 값이다
  const naverFrom = AD_DEVICE_FROM.Naver && scope.includes(AD_DEVICE_FROM.Naver.slice(0, 7)) ? ` (${+AD_DEVICE_FROM.Naver.slice(5, 7)}/${+AD_DEVICE_FROM.Naver.slice(8, 10)}부터)` : '';
  const adCover = [`구글 ${googleClosed ? CLOSED : coverText(adMonths('Google').length, scope.length) || '수집됨'}`, `네이버 ${coverText(adMonths('Naver').length, scope.length) || '수집됨'}${adMonths('Naver').length ? naverFrom : ''}`].join(' · ');

  // 판매 — 고도몰 주문 형태별 주문 수·금액 (주문 키로 한 번만 센다)
  const scopeSet = new Set(scope);
  const saleByLabel = new Map<string, { orders: Set<string>; amount: number }>();
  GODOMALL_ORDER_LINES.filter((l) => scopeSet.has(l.month) && lineInCutoff(l)).forEach((l) => {
    const label = orderDeviceLabel(l.device);
    const cur = saleByLabel.get(label) ?? { orders: new Set<string>(), amount: 0 };
    cur.orders.add(l.key);
    cur.amount += l.amount;
    saleByLabel.set(label, cur);
  });
  const saleRows = [...saleByLabel].map(([label, v]) => ({ label, orders: v.orders.size, amount: v.amount })).sort((a, b) => (a.label === '미수집' ? 1 : b.label === '미수집' ? -1 : b.orders - a.orders));
  const saleTotal = sumBy(saleRows, (r) => r.orders);
  const saleKnown = saleRows.filter((r) => r.label !== '미수집');
  const saleCollected = saleKnown.length > 0;
  // 그 사이트 고도몰 주문을 아직 하나도 받지 않았으면 판매 0건이 아니라 수집 전이다
  const noOrders = GODOMALL_ORDER_LINES.length === 0 && Object.keys(GODOMALL_ORDERS).length === 0;
  // 고른 달이 모두 수집됐고 결제 주문이 0건이면 '수집 전'이 아니라 0건이다 (월별 건수 기준)
  const noSales = !noOrders && scope.every((m) => GODOMALL_ORDERS[m] === 0);
  // 비교 기간 판매 건수 (saleCmpLabel, 진행 중인 달은 전월 1일~오늘 날짜). 비교 달 중 하나라도 수집 전이면 비교하지 않는다
  const prevSaleTotal = (() => {
    // 월 건수는 있는데 주문 줄을 아직 받지 않은 달이 끼면 0건으로 세지 않는다
    if (!saleCmpLabel || !prevScope.length || prevScope.some((m) => typeof GODOMALL_ORDERS[m] !== 'number' || (GODOMALL_ORDERS[m] > 0 && !GODOMALL_ORDER_LINES.some((l) => l.month === m)))) return null;
    const set = new Set(prevScope);
    const inDay = (l: (typeof GODOMALL_ORDER_LINES)[number]) => !saleCmpDay || l.paid.slice(8, 10) <= saleCmpDay;
    return new Set(GODOMALL_ORDER_LINES.filter((l) => set.has(l.month) && lineInCutoff(l) && inDay(l)).map((l) => l.key)).size;
  })();

  // 추이 차트 — 전체 기간은 연도별 합계
  const years = [...new Set(chartMonths.map((m) => m.slice(0, 4)))];
  const axis = allPeriod ? years : chartMonths;
  const inKey = (m: string, k: string) => (allPeriod ? m.startsWith(k) : m === k);
  /** 그 항목이 수집된 달만 가로축에 둔다 — 수집 전 달을 0 으로 그리지 않으려고 (차트는 빈 값을 그리지 못한다) */
  const trend = (pick: (m: Ga4DeviceMonth) => Partial<Record<DeviceKey, number>> | null | undefined) => {
    const keys = axis.filter((key) => chartMonths.some((m) => inKey(m, key) && g[m] && pick(g[m])));
    return {
      labels: keys.map((k) => (allPeriod ? `${k}년` : mLabel(k))),
      // 표 보기에서 옅은 바탕으로 강조할 열 — 기간 바로 고른 달
      activeColumns: activeMonthsOf({ allPeriod, yearTotal, curM: selectedMonth }).map((m) => keys.indexOf(m)).filter((i) => i >= 0),
      partialLast: isOpenPeriod(keys.at(-1)),
      series: KPI_DEVICES.map((d) => ({
        k: DEVICE_LABELS[d],
        c: DEVICE_COLORS[d],
        v: keys.map((key) => sumBy(chartMonths.filter((m) => inKey(m, key) && g[m]), (m) => pick(g[m])?.[d] ?? 0)),
      })).filter((s) => s.v.some((x) => x)),
    };
  };
  // 표 보기는 기준월 뒤 남은 달(그해 12월까지)도 `–` 열로 (2026-12-04 사용자 요청, 그래프는 그대로). 전체 기간(연도 열)은 없음
  const restLabels = allPeriod ? [] : monthsAfter(selectedMonth).map(mLabel);
  const visitTrend = trend((m) => (Object.keys(m.sessions).length ? m.sessions : null));
  const convTrend = trend((m) => m.conv?.[mainConv]);

  const loading = ga4 === null;
  const kpiValue = (n: number | undefined) => (visits.measured ? `${fmt(n ?? 0)}회` : gaWait);

  // 표만 있던 세 카드의 그래프 보기 — 줄마다 기기 비중을 100% 누적 막대로 (사용자 요청 2026-11-19, 표/그래프 탭 — 숫자를 정확히 비교하는 데이터라 처음에는 표)
  const deviceSeries = (keys: DeviceKey[]): RowBarsSeries[] => keys.map((d) => ({ key: d, label: DEVICE_LABELS[d], color: DEVICE_COLORS[d] }));
  const channelChartRows: RowBarsRow[] = channelNames.map((ch) => {
    const total = sumBy(tableDevices, (d) => chVisits.acc.get(`${d}|${ch}`) ?? 0);
    return { key: ch, label: channelLabelOf(ch), sub: `방문 ${fmt(total)}회`, values: Object.fromEntries(tableDevices.map((d) => [d, chVisits.acc.get(`${d}|${ch}`) ?? 0])) };
  });
  const adDevices = DEVICE_KEYS.filter((d) => adRows.some((r) => r.device === d));
  const AD_METRICS = [
    { k: 'cost', label: '광고비', fmt: (v: number) => `${fmt(v)}원` },
    { k: 'clk', label: '클릭', fmt: (v: number) => `${fmt(v)}회` },
    { k: 'imp', label: '노출', fmt: (v: number) => `${fmt(v)}회` },
    { k: 'conv', label: '광고전환', fmt: (v: number) => `${fmt(v)}회` },
  ] as const;
  // 매체마다 기기 구분이 달라(네이버는 태블릿을 모바일에 포함) 합치지 않고 매체·지표별 줄로 둔다
  const adChartRows: RowBarsRow[] = (['Google', 'Naver'] as const).flatMap((media) =>
    adRows.some((r) => r.media === media)
      ? AD_METRICS.map((m) => ({
          key: `${media}|${m.k}`,
          label: (
            <>
              <MediaPill media={media} iconOnly size="0.875rem" />
              {m.label}
            </>
          ),
          format: m.fmt,
          values: Object.fromEntries(adRows.filter((r) => r.media === media).map((r) => [r.device, r[m.k]])),
        }))
      : []
  );
  // 판매 — 주문 형태(PC·모바일·수기 주문)별 비중, 미수집은 빼고 그린다
  const SALE_COLORS: Record<string, string> = { [DEVICE_LABELS.desktop]: DEVICE_COLORS.desktop, [DEVICE_LABELS.mobile]: DEVICE_COLORS.mobile, '수기 주문': DEVICE_COLORS.tablet };
  const saleSeries: RowBarsSeries[] = saleKnown.map((r) => ({ key: r.label, label: r.label, color: SALE_COLORS[r.label] || DEVICE_COLORS.other }));
  const saleChartRows: RowBarsRow[] = [
    { key: 'orders', label: '판매 건수', format: (v) => `${fmt(v)}건`, values: Object.fromEntries(saleKnown.map((r) => [r.label, r.orders])) },
    { key: 'amount', label: '판매 금액', format: (v) => `${fmt(v)}원`, values: Object.fromEntries(saleKnown.map((r) => [r.label, r.amount])) },
  ];
  const [channelMode, setChannelMode] = useChartTableMode('table');
  const [adMode, setAdMode] = useChartTableMode('table');
  const [saleMode, setSaleMode] = useChartTableMode('table');

  return (
    <View name="devices" title={TITLE}>
      <ViewHeader title={TITLE} description="PC·모바일·태블릿별 방문, 견적·주문 전환, 광고 성과와 판매를 한 화면에 봅니다" status={status} />

      <KpiSection id="kpiDevices">
        {KPI_DEVICES.map((d) => {
          // GA4 값을 받는 동안은 공용 자리표시 (값·보조 줄을 '수집 전'으로 잘못 보이지 않게)
          if (loading) return <SkelKpi key={d} />;
          const n = visits.acc.get(d);
          const est = estimates.measured ? estimates.acc.get(d) ?? 0 : null;
          const ord = orders.measured ? orders.acc.get(d) ?? 0 : null;
          return (
            <KpiCard
              key={d}
              label={<>{periodLabel} {DEVICE_LABELS[d]} 방문{partial && <PendingTag />}</>}
              value={kpiValue(n)}
              cur={visits.measured ? n ?? 0 : null}
              prev={cmpLabel && prevVisits.measured ? prevVisits.acc.get(d) ?? 0 : null}
              cmpLabel={cmpLabel}
              detail={
                <KpiDetailItems
                  items={[
                    ['비중', pctText(share(n ?? 0, visitTotal))],
                    // 괄호 안은 기준 전환의 전환율 (전환 ÷ 방문). 견적 완료를 세지 않는 사이트는 견적 완료 줄을 두지 않는다
                    ...(estimateUntracked
                      ? [['주문 완료', ord === null ? gaWait : `${fmt(ord)}회 (${pctText(share(ord, visitsForConv.acc.get(d) ?? 0))})`] as [string, string]]
                      : [
                          ['견적 완료', est === null ? gaWait : `${fmt(est)}회 (${pctText(share(est, visitsForConv.acc.get(d) ?? 0))})`] as [string, string],
                          ['주문 완료', ord === null ? gaWait : `${fmt(ord)}회`] as [string, string],
                        ]),
                  ]}
                />
              }
            />
          );
        })}
        <KpiCard
          label={<>{periodLabel} 판매 (고도몰){partial && <PendingTag />}</>}
          value={saleCollected || noSales ? `${fmt(saleTotal)}건` : PENDING}
          cur={saleCollected || noSales ? saleTotal : null}
          prev={prevSaleTotal}
          cmpLabel={saleCmpLabel}
          detail={
            saleCollected ? (
              <KpiDetailItems items={saleRows.slice(0, 4).map((r): [string, string] => [r.label, `${fmt(r.orders)}건`])} />
            ) : (
              <KpiDetailItems items={noSales ? [['판매', '0건']] : [['판매', noOrders ? PENDING : `${fmt(saleTotal)}건`], ['기기', PENDING]]} />
            )
          }
        />
      </KpiSection>
      <ViewNote>
        ※ {periodLabel} 기준 · 방문·전환 GA4 · 광고 구글·네이버 · 판매 고도몰
        {estimateUntracked && ' · 전환은 주문 완료 기준'}
      </ViewNote>

      {/* 보는 대상별 탭 — 각 카드의 그래프/표·방문/전환 전환은 탭 안의 구간 선택 */}
      <TabBar className="device-tabs" id="deviceTabs" role="group" aria-label="기기별 통계 보기">
        <TabButton className="btn-device-tab" data-btn="device-visit" active={pageTab === 'visit'} label="방문 · 전환" onClick={() => setPageTab('visit')} />
        <TabButton className="btn-device-tab" data-btn="device-sales" active={pageTab === 'sales'} label="광고 · 판매" onClick={() => setPageTab('sales')} />
      </TabBar>

      {pageTab === 'visit' && <ChartTableToggle value={trendMode} onChange={setTrendMode} />}
      {pageTab === 'visit' && (() => {
        // 방문 · 전환 한 카드 — 카드 제목 줄의 구간 선택이 그래프·표 보기 모두의 내용을 바꾼다
        const span = allPeriod ? '연도별' : '월별';
        const trend =
          trendTab === 'visit'
            ? { id: 'DeviceVisits', title: `${span} 기기별 방문`, data: visitTrend, empty: 'GA4 방문 값이 없습니다.' }
            : {
                id: 'DeviceEstimates',
                title: `${span} 기기별 ${convName}`,
                data: convTrend,
                empty: estimateUntracked ? `이 기간에 기기별 ${convName}가 없습니다.` : `기기별 ${convName}는 ${PENDING}입니다 (GA4 기기별 전환 수집을 반영하면 채워집니다).`,
              };
        const tools = (
          <SegmentedControl<'visit' | 'conv'>
            size="sm"
            id="seg-device-trend"
            options={[
              { value: 'visit', label: '방문' },
              { value: 'conv', label: convName },
            ]}
            value={trendTab}
            onChange={setTrendTab}
          />
        );
        return (
          <>
            {loading ? (
              <SkelChartCard />
            ) : trendMode === 'table' ? (
              <TrendTable
                key={trend.id}
                shortName
                id={`tb${trend.id}`}
                title={trend.title}
                subtitle="(단위: 회)"
                nameLabel="기기"
                labels={trend.data.labels}
                activeColumns={trend.data.activeColumns}
                series={trend.data.series}
                restLabels={restLabels}
                emptyMessage={trend.empty}
                tools={tools}
              />
            ) : (
              <MultiChart
                key={trend.id}
                id={`ch${trend.id}`}
                title={trend.title}
                labels={trend.data.labels}
                series={trend.data.series}
                unit="회"
                partialLast={trend.data.partialLast}
                emptyMessage={trend.empty}
                tools={tools}
              />
            )}
          </>
        );
      })()}

      {pageTab === 'visit' && (
        <Card name="device-channels" id="device-channels" title="기기 × 유입 채널" subtitle={`(${periodLabel}${!loading && coverText(chVisits.measured, scope.length) ? ` · ${liveHidden && !chVisits.measured ? CLOSED : coverText(chVisits.measured, scope.length)}` : ''})`} tableWrap tools={<CardChartTableTabs id="seg-device-channels" value={channelMode} onChange={setChannelMode} />}>
          {loading ? (
            <SkelTable rows={5} />
          ) : chVisits.measured && channelMode === 'chart' ? (
            <RowBarsChart id="chDeviceChannels" mode="share" series={deviceSeries(tableDevices)} rows={channelChartRows} unit="%" />
          ) : chVisits.measured ? (
            <table className="its-table-hover" id="tbDeviceChannels">
              <colgroup>
                <col />
                {tableDevices.map((d) => (
                  <React.Fragment key={d}>
                    <col className="col-dev-count" />
                    <col className="col-dev-count" />
                    <col className="col-dev-rate" />
                  </React.Fragment>
                ))}
              </colgroup>
              <thead>
                <tr>
                  <Th rowSpan={2}>채널</Th>
                  {tableDevices.map((d) => (
                    <Th key={d} colSpan={3} className="its-center">{DEVICE_LABELS[d]}</Th>
                  ))}
                </tr>
                <tr>
                  {tableDevices.map((d) => (
                    <React.Fragment key={d}>
                      <Th className="its-num">방문</Th>
                      <Th className="its-num">{convName}</Th>
                      <Th className="its-num">전환율</Th>
                    </React.Fragment>
                  ))}
                </tr>
              </thead>
              <tbody>
                {channelNames.map((ch) => (
                  <tr key={ch}>
                    <td title={`GA4 채널: ${ch}`}>{channelLabelOf(ch)}</td>
                    {tableDevices.map((d) => {
                      const v = chVisits.acc.get(`${d}|${ch}`) ?? 0;
                      const e = chEst.measured ? chEst.acc.get(`${d}|${ch}`) ?? 0 : null;
                      return (
                        <React.Fragment key={d}>
                          <NumTd value={v} />
                          <NumTd value={e} fallback={gaWait} />
                          <NumTd>{e === null ? '–' : pctText(share(e, chVisitsForEst.acc.get(`${d}|${ch}`) ?? 0))}</NumTd>
                        </React.Fragment>
                      );
                    })}
                  </tr>
                ))}
                <TotalRow>
                  {tableDevices.map((d) => {
                    const v = sumBy(channelNames, (ch) => chVisits.acc.get(`${d}|${ch}`) ?? 0);
                    const e = chEst.measured ? sumBy(channelNames, (ch) => chEst.acc.get(`${d}|${ch}`) ?? 0) : null;
                    return (
                      <React.Fragment key={d}>
                        <NumTd value={v} bold />
                        <NumTd value={e} fallback={gaWait} bold />
                        <NumTd bold>{e === null ? '–' : pctText(share(e, sumBy(channelNames, (ch) => chVisitsForEst.acc.get(`${d}|${ch}`) ?? 0)))}</NumTd>
                      </React.Fragment>
                    );
                  })}
                </TotalRow>
              </tbody>
            </table>
          ) : liveHidden ? (
            <EmptyState message="진행 중인 달의 GA4 값은 달 합계로만 받아서 오늘 값이 섞여 있어, 마감 후 반영합니다." />
          ) : (
            <EmptyState message={`기기 × 채널 유입은 ${PENDING}입니다.`} description="GA4 수집기에 기기별 유입·전환 수집을 반영하면 지난 달까지 채워집니다." />
          )}
          <TableFootnote unit="회" basis={`산출 근거: GA4 세션 · ${convName} = ${CONV_BASIS[mainConv]} · 전환율 = ${convName} ÷ 방문`} sources={['출처: GA4 (itket-analytics 수집)']} />
        </Card>
      )}

      {pageTab === 'sales' && (
        <Card key={reveal ? 'ads-real' : 'ads'} name="device-ads" id="device-ads" className={reveal ? 'preview-real' : undefined} title="기기별 광고 성과" subtitle={`(${periodLabel} · ${adCover})`} tableWrap tools={<CardChartTableTabs id="seg-device-ads" value={adMode} onChange={setAdMode} />}>
          {adRows.length && adMode === 'chart' ? (
            <RowBarsChart id="chDeviceAds" mode="share" series={deviceSeries(adDevices)} rows={adChartRows} unit="%" valuesHidden={reveal} />
          ) : adRows.length ? (
            <table className="its-table-hover" id="tbDeviceAds">
              <colgroup>
                <col />
                <col className="col-dev-count" />
                <col className="col-dev-count" />
                <col className="col-dev-rate" />
                <col className="col-dev-count" />
                <col className="col-dev-unit" />
                <col className="col-dev-amount" />
              </colgroup>
              <thead>
                <tr>
                  <Th>매체 · 기기</Th>
                  <Th className="its-num">{reveal ? '노출 비중' : '노출'}</Th>
                  <Th className="its-num">{reveal ? '클릭 비중' : '클릭'}</Th>
                  <Th className="its-num">CTR</Th>
                  <Th className="its-num">{reveal ? '광고전환 비중' : '광고전환'}</Th>
                  <Th className="its-num">평균 CPC</Th>
                  <Th className="its-num">{reveal ? '광고비 비중' : '광고비'}</Th>
                </tr>
              </thead>
              <tbody>
                {adRows.map((r) => (
                  <tr key={`${r.media}|${r.device}`}>
                    <td>
                      <span className="s-media-row">
                        <MediaPill media={r.media} iconOnly size="0.875rem" />
                        {DEVICE_LABELS[r.device]}
                      </span>
                    </td>
                    {reveal ? (
                      <>
                        <NumTd className="reveal">{pctText(share(r.imp, adMediaTotal(r.media, 'imp')))}</NumTd>
                        <NumTd className="reveal">{pctText(share(r.clk, adMediaTotal(r.media, 'clk')))}</NumTd>
                        <NumTd>{ctrText(r.clk, r.imp)}</NumTd>
                        <NumTd className="reveal">{pctText(share(r.conv, adMediaTotal(r.media, 'conv')))}</NumTd>
                        <NumTd value={r.clk > 0 ? r.cost / r.clk : null} unit="원" />
                        <NumTd className="reveal">{pctText(share(r.cost, adMediaTotal(r.media, 'cost')))}</NumTd>
                      </>
                    ) : (
                      <>
                        <NumTd value={r.imp} />
                        <NumTd value={r.clk} />
                        <NumTd>{ctrText(r.clk, r.imp)}</NumTd>
                        <NumTd value={r.conv} />
                        <NumTd value={r.clk > 0 ? r.cost / r.clk : null} unit="원" />
                        <NumTd value={r.cost} unit="원" />
                      </>
                    )}
                  </tr>
                ))}
                <TotalRow>
                  <NumTd value={adTotal.imp} bold />
                  <NumTd value={adTotal.clk} bold />
                  <NumTd bold>{ctrText(adTotal.clk, adTotal.imp)}</NumTd>
                  <NumTd value={adTotal.conv} bold />
                  <NumTd value={adTotal.clk > 0 ? adTotal.cost / adTotal.clk : null} unit="원" bold />
                  <NumTd value={adTotal.cost} unit="원" bold />
                </TotalRow>
              </tbody>
            </table>
          ) : (
            <EmptyState message={googleClosed ? `진행 중인 달의 구글 기기별 광고는 ${CLOSED}합니다.` : `기기별 광고 성과는 ${PENDING}입니다.`} description="구글 광고 스크립트와 네이버 수집에 기기별 수집을 반영하면 채워집니다." />
          )}
          <TableFootnote
            unit="원·회"
            basis="산출 근거: 매체 API 기기별 실적 · 네이버는 태블릿을 모바일에 포함하고, 기기 구분을 최근 7일만 조회할 수 있어 2026-11부터 날마다 쌓은 값 · 광고전환은 매체가 집계한 전환"
            sources={[<AdApiSource key="src" prefix="출처:" suffix="API" />]}
          />
        </Card>
      )}

      {pageTab === 'sales' && (
        <Card key={reveal ? 'sales-real' : 'sales'} name="device-sales" id="device-sales" className={reveal ? 'preview-real' : undefined} title="기기별 판매 (고도몰)" subtitle={`(${periodLabel}${saleCollected || noSales ? '' : ` · 기기 ${PENDING}`})`} tableWrap tools={<CardChartTableTabs id="seg-device-sales" value={saleMode} onChange={setSaleMode} />}>
          {saleCollected && saleMode === 'chart' ? (
            <RowBarsChart id="chDeviceSales" mode="share" series={saleSeries} rows={saleChartRows} unit="%" valuesHidden={reveal} />
          ) : saleCollected ? (
            <table className="its-table-hover" id="tbDeviceSales">
              <colgroup>
                <col />
                <col className="col-dev-count" />
                <col className="col-dev-rate" />
                <col className="col-dev-amount" />
              </colgroup>
              <thead>
                <tr>
                  <Th>주문 형태</Th>
                  <Th className="its-num">판매 건수</Th>
                  <Th className="its-num">비중</Th>
                  <Th className="its-num">판매 금액</Th>
                </tr>
              </thead>
              <tbody>
                {saleRows.map((r) => (
                  <tr key={r.label}>
                    <td>{r.label}</td>
                    <NumTd value={r.orders} unit="건" />
                    <NumTd className="reveal">{pctText(share(r.orders, saleTotal))}</NumTd>
                    <NumTd value={r.amount} unit="원" />
                  </tr>
                ))}
                <TotalRow>
                  <NumTd value={saleTotal} unit="건" bold />
                  <NumTd className="reveal" bold>100%</NumTd>
                  <NumTd value={sumBy(saleRows, (r) => r.amount)} unit="원" bold />
                </TotalRow>
              </tbody>
            </table>
          ) : (
            noSales ? (
              <EmptyState message="이 기간에 결제된 고도몰 주문이 없습니다." />
            ) : (
              <EmptyState message={noOrders ? `고도몰 판매는 ${PENDING}입니다.` : `판매 ${fmt(saleTotal)}건의 기기 구분은 ${PENDING}입니다.`} description="고도몰 주문 수집에 주문 형태(PC·모바일)를 반영한 뒤 주문 줄을 다시 만들면 지난 주문까지 채워집니다." />
            )
          )}
          <TableFootnote unit="건·원" basis="산출 근거: 고도몰 결제완료 주문 (주문 1건에 제품이 여럿이어도 1건) · 수기 주문은 관리자가 직접 넣은 주문" sources={['출처: 고도몰 주문 API']} />
        </Card>
      )}
    </View>
  );
};
