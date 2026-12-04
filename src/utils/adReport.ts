import type { CategoryMap, DashboardData, SiteId } from '../types/dashboard';
import type { AiInsightFacts } from '../lib/aiInsight';
import { quoteStatsOf } from './quoteStats';
import { firstMonth, inMonths, periodStartsOf, ymLabel } from './allPeriod';
import { cpaInMonths } from './cpa';
import { fmt, fmtWon, sumBy, THIS_M } from './format';
import { mediaKo } from './constants';
import { originGroupCounts } from './quoteOrigin';
import { salesInMonths } from '../data/godomallOrders';
import { cat1Stats, categoryInsights, keywordInsights, mediaInsights, MIN_QUOTES_FOR_SCALE, quoteInsights, summaryInsight, type Insight } from './insights';
import { adPeriodLabel, compareOf, cutoffText, monthsOfPeriod, monthsWithData, SITE_KO } from './adExport';

/**
 * PDF 보고서 내용 — 결론 → 근거 → 제안 순서로 읽히게 숫자를 미리 골라 둔다 (2026-12-03 사용자 요청: 엑셀 표를 옮긴 PDF 가 아니라 정리된 문서).
 * 계산은 화면·엑셀과 같은 기준(견적은 다른 사이트·전화 합산, CPA 는 cpaFrom 부터, 판매는 고도몰 결제완료)이고, 고객 정보는 넣지 않는다.
 * 그리기는 components/report/AdReport, 문장은 utils/insights 규칙 문장 + Claude 요약(ai-insight, 받으면).
 */

/** 앞 기간과의 증감 — 비교하지 않으면 없음. 오르면 up(붉은색)·내리면 down(푸른색), 비용 지표도 반전하지 않는다 */
export interface ReportDelta {
  text: string;
  dir: 'up' | 'down' | 'flat';
  /** 앞 기간 값 (예: '전월 412만원') */
  prev: string;
}

export interface ReportMetric {
  label: string;
  value: string;
  delta?: ReportDelta;
  /** 값 아래 작은 글자 (기준) */
  note?: string;
}

export interface ReportTrendPoint {
  month: string;
  label: string;
  spend: number;
  /** 견적을 모으기 전 달은 null */
  quotes: number | null;
  /** CPA 를 낼 수 없는 달은 null */
  cpa: number | null;
  /** 보고 기간에 든 달 (앞 달은 흐름을 보려고 함께 그린다) */
  inPeriod: boolean;
}

export interface ReportMediaRow {
  name: string;
  cost: number;
  share: number;
  clk: number;
  cpc: number | null;
  conv: number;
  /** 광고전환당 비용 */
  cpConv: number | null;
}

export interface ReportCatRow {
  name: string;
  cost: number;
  quotes: number;
  cpa: number | null;
}

export interface ReportKeywordRow {
  keyword: string;
  media: string;
  cost: number;
  clk: number;
  conv: number;
}

export interface ReportVisit {
  visitors: number;
  newUsers: number;
  revisit: number;
  sessions: number;
  engagedRate: number | null;
  signups: number;
  signupBasis: string;
  sources: { name: string; sessions: number; share: number }[];
}

export interface AdReportModel {
  site: SiteId;
  siteName: string;
  /** 보고 기간 (예: '2026년 11월') */
  periodLabel: string;
  /** 여러 달이면 첫 달 ~ 끝 달 */
  rangeLabel: string;
  /** 비교 기준 (예: '전월') — 진행 중인 기간이면 null */
  cmpLabel: string | null;
  /** 비교한 기간 (예: '2026년 10월') */
  cmpRange: string;
  generatedAt: string;
  updated: string;
  /** 진행 중인 달이 들었을 때 안내 */
  openNote: string;
  /** 돈이 결과로 바뀌는 줄: 광고비 → 클릭 → 견적 → 판매 */
  chain: { spend: ReportMetric; clicks: ReportMetric; quotes: ReportMetric; sales: ReportMetric; cpc: string; cpa: string };
  /** 첫 쪽 아래 지표 */
  metrics: ReportMetric[];
  trend: ReportTrendPoint[];
  media: ReportMediaRow[];
  origins: { name: string; count: number }[];
  catGood: ReportCatRow[];
  catWeak: ReportCatRow[];
  kwWinners: ReportKeywordRow[];
  kwIdle: ReportKeywordRow[];
  /** 유입 · 전환 (GA4) — 받지 못하면 null */
  visit: ReportVisit | null;
  /** 규칙 문장 (utils/insights) — Claude 요약을 받지 못하면 이것으로 쓴다 */
  insights: Insight[];
  /** 같은 규칙 문장을 단락별로 — 표 옆 해석 줄에 쓴다 */
  insightBy: { summary: Insight | null; media: Insight[]; quote: Insight[]; category: Insight[]; keyword: Insight[] };
  /** Claude 에 보낼 자료 (규칙 문장 + 수치 요약, 고객 정보 없음) */
  aiFacts: AiInsightFacts;
  notes: string[];
}

export interface AdReportOptions {
  site: SiteId;
  period: string;
  categoryMap?: CategoryMap;
  cutoffDay?: string;
}

const won = (n: number) => `${fmt(Math.round(n))}원`;
const cnt = (n: number) => `${fmt(Math.round(n))}건`;
const times = (n: number) => `${fmt(Math.round(n))}회`;

function deltaOf(cur: number, prev: number | null | undefined, label: string | null, format: (n: number) => string): ReportDelta | undefined {
  if (!label || prev == null || prev <= 0) return undefined;
  const p = ((cur - prev) / prev) * 100;
  return { text: `${p > 0 ? '▲' : p < 0 ? '▼' : ''}${Math.abs(p).toFixed(1)}%`, dir: p > 0.05 ? 'up' : p < -0.05 ? 'down' : 'flat', prev: `${label} ${format(prev)}` };
}

/** 추이에 함께 그릴 달 — 한 달이면 그 달까지 6개월, 한 해면 그 해, 전체 기간이면 최근 24개월 */
function trendMonthsOf(all: string[], period: string, months: string[]): string[] {
  if (/^\d{4}-\d{2}$/.test(period)) {
    const end = all.indexOf(period);
    return end < 0 ? months : all.slice(Math.max(0, end - 5), end + 1);
  }
  return period === 'all' ? all.slice(-24) : months;
}

/** 유입 · 전환 (GA4) 요약 — 수집기 웹앱에서 받는다 (실패하면 null, 보고서는 광고·견적만으로 만든다) */
async function visitOf(site: SiteId, months: string[]): Promise<ReportVisit | null> {
  const [{ loadSitePayload }, { godoCount, metricOf }] = await Promise.all([import('../analytics/hooks/useDashboardData'), import('../analytics/utils/metrics')]);
  const res = await loadSitePayload(site);
  if (!res.data) return null;
  const list = months.map((m) => res.data!.months[m]).filter((m): m is NonNullable<typeof m> => !!m);
  if (!list.length) return null;
  const sum = (f: (m: (typeof list)[number]) => number) => list.reduce((a, m) => a + (f(m) || 0), 0);
  const visitors = sum((m) => metricOf(m, 'activeUsers'));
  const newUsers = sum((m) => metricOf(m, 'newUsers'));
  const sessions = sum((m) => metricOf(m, 'sessions'));
  const engaged = sum((m) => m.total.engagedSessions || 0);
  const totalSessions = sum((m) => m.total.sessions);
  // 회원가입 — 회원 DB(아이티켓) 값이 있으면 그것, 없으면 GA4 가입 완료 화면 (유입 · 전환 화면과 같은 기준)
  const godo = list.map((m) => godoCount(res.data!.godoSignups, m.month, null));
  const useGodo = godo.every((v) => v != null);
  const signups = useGodo ? godo.reduce<number>((a, v) => a + (v || 0), 0) : sum((m) => metricOf(m, 'signups'));
  const bySource = new Map<string, number>();
  list.forEach((m) => (m.sources || []).forEach((r) => bySource.set(r.sessionSourceMedium, (bySource.get(r.sessionSourceMedium) || 0) + r.sessions)));
  const srcTotal = [...bySource.values()].reduce((a, b) => a + b, 0);
  return {
    visitors,
    newUsers,
    revisit: Math.max(0, visitors - newUsers),
    sessions,
    engagedRate: totalSessions > 0 ? (engaged / totalSessions) * 100 : null,
    signups,
    signupBasis: useGodo ? '고도몰 회원 DB 가입일 기준' : 'GA4 가입 완료 화면 기준',
    sources: [...bySource.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([name, s]) => ({ name, sessions: s, share: srcTotal ? (s / srcTotal) * 100 : 0 })),
  };
}

/** 보고서 내용을 만든다 (GA4 는 웹앱에서 받는 동안 기다린다) */
export async function buildAdReport(data: DashboardData, { site, period, categoryMap, cutoffDay }: AdReportOptions): Promise<AdReportModel> {
  const stats = quoteStatsOf(data);
  const starts = periodStartsOf(data);
  const allMonths = monthsWithData(data, stats);
  const months = monthsOfPeriod(allMonths, period);
  const quotesFrom = firstMonth(stats.quotes.map((r) => r.month));
  const spendRows = (list: string[]) => data.spend.filter(inMonths(list));
  const spendIn = (list: string[]) => sumBy(spendRows(list), (r) => r.cost);
  const clkIn = (list: string[]) => sumBy(spendRows(list), (r) => r.clk);
  const quotesIn = (list: string[]) => sumBy(stats.quotes.filter(inMonths(list)), (r) => r.count);
  const quotesKnown = (list: string[]) => list.some((m) => !!quotesFrom && m >= quotesFrom);
  const cpaIn = (list: string[]) => cpaInMonths(data.spend, stats.quotes, list, starts.cpaFrom);

  const cmp = compareOf(period, allMonths);
  const cmpLabel = cmp?.label ?? null;
  const cur = { spend: spendIn(months), clk: clkIn(months), quotes: quotesIn(months), cpa: cpaIn(months), sales: salesInMonths(months) };
  const prev = cmp
    ? {
        spend: spendIn(cmp.months),
        clk: clkIn(cmp.months),
        quotes: quotesKnown(cmp.months) ? quotesIn(cmp.months) : null,
        cpa: cmp.months[0] >= starts.cpaFrom ? cpaIn(cmp.months) : null,
        sales: salesInMonths(cmp.months),
      }
    : null;
  const hasQuotes = quotesKnown(months);
  const cpc = cur.clk > 0 ? cur.spend / cur.clk : 0;
  const prevCpc = prev && prev.clk > 0 ? prev.spend / prev.clk : null;

  // 매체별 — 광고비 큰 순 (광고비 칸의 '합계' 설명도 실제로 더한 매체 이름으로)
  const mediaMap = new Map<string, { cost: number; clk: number; conv: number }>();
  spendRows(months).forEach((r) => {
    const m = mediaMap.get(r.media) || { cost: 0, clk: 0, conv: 0 };
    m.cost += r.cost;
    m.clk += r.clk;
    m.conv += r.conv;
    mediaMap.set(r.media, m);
  });
  const media: ReportMediaRow[] = [...mediaMap.entries()]
    .filter(([, m]) => m.cost > 0)
    .sort((a, b) => b[1].cost - a[1].cost)
    .map(([k, m]) => ({ name: mediaKo(k), cost: m.cost, share: cur.spend ? (m.cost / cur.spend) * 100 : 0, clk: m.clk, cpc: m.clk ? m.cost / m.clk : null, conv: m.conv, cpConv: m.conv >= 1 ? m.cost / m.conv : null }));
  const conv = sumBy(media, (m) => m.conv);

  const chain: AdReportModel['chain'] = {
    spend: { label: '광고비', value: fmtWon(cur.spend), delta: deltaOf(cur.spend, prev?.spend, cmpLabel, fmtWon), note: media.length > 1 ? `${media.map((m) => m.name).join('·')} 합계` : undefined },
    clicks: { label: '광고 클릭', value: times(cur.clk), delta: deltaOf(cur.clk, prev?.clk, cmpLabel, times) },
    quotes: { label: '견적', value: hasQuotes ? cnt(cur.quotes) : '–', delta: hasQuotes ? deltaOf(cur.quotes, prev?.quotes, cmpLabel, cnt) : undefined, note: site === 'itket' ? '다른 사이트·전화 합산' : undefined },
    sales: { label: '판매', value: cur.sales != null ? cnt(cur.sales) : '–', delta: cur.sales != null ? deltaOf(cur.sales, prev?.sales, cmpLabel, cnt) : undefined, note: '고도몰 결제완료' },
    cpc: cpc > 0 ? won(cpc) : '–',
    cpa: cur.cpa > 0 ? won(cur.cpa) : '–',
  };

  const metrics: ReportMetric[] = [
    { label: '견적당 광고비 (CPA)', value: chain.cpa, delta: cur.cpa > 0 ? deltaOf(cur.cpa, prev?.cpa, cmpLabel, won) : undefined, note: '광고비 ÷ 견적' },
    { label: '클릭당 광고비 (CPC)', value: chain.cpc, delta: cpc > 0 ? deltaOf(cpc, prevCpc, cmpLabel, won) : undefined },
    { label: '광고전환', value: conv > 0 ? `${fmt(Math.round(conv))}건` : '–', note: '광고 플랫폼이 집계한 전환' },
    { label: '전환당 비용', value: conv >= 1 ? won(cur.spend / conv) : '–' },
  ];

  const trend: ReportTrendPoint[] = trendMonthsOf(allMonths, period, months).map((m) => {
    const cpa = m >= starts.cpaFrom ? cpaIn([m]) : 0;
    return { month: m, label: `${+m.slice(5)}월`, spend: spendIn([m]), quotes: quotesKnown([m]) ? quotesIn([m]) : null, cpa: cpa > 0 ? cpa : null, inPeriod: months.includes(m) };
  });

  const origins = originGroupCounts(
    stats.quotesRaw.filter((r) => months.includes(r.date?.slice(0, 7))),
    site,
  )
    .map(([name, count]) => ({ name, count }))
    .filter((o) => o.count > 0);

  // 카테고리 — CPA 를 낼 수 있는 달만 (화면 추천과 같은 기준)
  const insightMonths = months.filter((m) => m >= starts.cpaFrom);
  const cats = categoryMap && insightMonths.length ? cat1Stats(categoryMap, data.spend, stats.quotes, insightMonths).filter((c) => c.k !== '기타') : [];
  const catRow = (c: { k: string; cost: number; quotes: number }): ReportCatRow => ({ name: c.k, cost: c.cost, quotes: c.quotes, cpa: c.quotes > 0 && c.cost > 0 ? c.cost / c.quotes : null });
  // 견적당 광고비가 낮은 곳 — 견적 3건 이상·광고비 비중 3% 이상 중 CPA 낮은 순 (광고비가 거의 없는 곳이 맨 위에 오지 않게, 화면 추천과 같은 문턱)
  const catSpendTotal = sumBy(cats, (c) => c.cost);
  const catGood = cats
    .filter((c) => c.quotes >= MIN_QUOTES_FOR_SCALE && c.cost >= catSpendTotal * 0.03)
    .sort((a, b) => a.cost / a.quotes - b.cost / b.quotes)
    .slice(0, 5)
    .map(catRow);
  // 비용 대비 견적이 적은 곳 — 광고비 비중 3% 이상 중 CPA 높은 순 (견적 0건이 맨 앞), 같으면 광고비 큰 순
  const cpaKey = (c: { cost: number; quotes: number }) => (c.quotes ? c.cost / c.quotes : Infinity);
  const catWeak = cats
    .filter((c) => c.cost >= catSpendTotal * 0.03 && !catGood.some((g) => g.name === c.k))
    .sort((a, b) => (cpaKey(b) === cpaKey(a) ? b.cost - a.cost : cpaKey(b) > cpaKey(a) ? 1 : -1))
    .slice(0, 5)
    .map(catRow);

  // 키워드 — 기간 안 같은 키워드(매체별)를 합쳐서
  const kwMap = new Map<string, ReportKeywordRow>();
  data.keywords.filter(inMonths(months)).forEach((r) => {
    const k = `${r.media}\u0001${r.keyword}`;
    const x = kwMap.get(k) || { keyword: r.keyword, media: mediaKo(r.media), cost: 0, clk: 0, conv: 0 };
    x.cost += r.cost;
    x.clk += r.clk;
    x.conv += r.conv;
    kwMap.set(k, x);
  });
  const kws = [...kwMap.values()];
  const kwWinners = kws.filter((k) => k.conv >= 1).sort((a, b) => b.conv - a.conv || a.cost - b.cost).slice(0, 5);
  const kwIdle = kws.filter((k) => k.conv < 0.5 && k.cost > 0).sort((a, b) => b.cost - a.cost).slice(0, 5);

  const summary = summaryInsight({ spend: cur.spend, prevSpend: prev?.spend ?? null, quotes: cur.quotes, prevQuotes: prev?.quotes ?? null, cpa: cur.cpa, prevCpa: prev?.cpa || null, cmpLabel: cmpLabel ?? undefined });
  const insightBy: AdReportModel['insightBy'] = {
    summary,
    media: mediaInsights(spendRows(months), cmp ? spendRows(cmp.months) : null, cmpLabel ?? undefined),
    quote: cmp ? quoteInsights(stats.quotes.filter(inMonths(months)), stats.quotes.filter(inMonths(cmp.months)), cmp.label) : [],
    category: cats.length ? categoryInsights(cats) : [],
    keyword: insightMonths.length ? keywordInsights(data.keywords, insightMonths) : [],
  };
  const insights: Insight[] = [...(summary ? [summary] : []), ...insightBy.media, ...insightBy.quote, ...insightBy.category, ...insightBy.keyword];

  const visit = await visitOf(site, months).catch(() => null);

  const periodLabel = adPeriodLabel(period);
  const rangeLabel = months.length > 1 ? `${ymLabel(months[0])} ~ ${ymLabel(months[months.length - 1])}` : '';
  const open = months.includes(THIS_M);
  const basis = `${periodLabel}${rangeLabel ? ` (${rangeLabel})` : ''}${cmpLabel ? `, ${cmpLabel} 대비` : ''}`;
  const aiFacts: AiInsightFacts = {
    page: 'PDF 보고서',
    basis,
    ...(open ? { today: new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' }) } : { 기간상태: '마감' as const }),
    insights: insights.map((it) => ({ type: it.tone, head: it.head, target: it.target, text: it.text })),
    data: {
      광고비: Math.round(cur.spend),
      클릭: cur.clk,
      견적: hasQuotes ? cur.quotes : null,
      CPA: cur.cpa > 0 ? Math.round(cur.cpa) : null,
      판매: cur.sales,
      ...(prev && { 비교: { 기준: cmpLabel, 광고비: Math.round(prev.spend), 클릭: prev.clk, 견적: prev.quotes, CPA: prev.cpa ? Math.round(prev.cpa) : null, 판매: prev.sales } }),
      매체: media.map((m) => ({ 매체: m.name, 광고비: Math.round(m.cost), 비중: Math.round(m.share), 클릭: m.clk, 광고전환: Math.round(m.conv * 10) / 10 })),
      월별: trend.map((t) => ({ 월: t.month, 광고비: Math.round(t.spend), 견적: t.quotes, CPA: t.cpa ? Math.round(t.cpa) : null })),
      효율좋은카테고리: catGood.map((c) => ({ 이름: c.name, 광고비: Math.round(c.cost), 견적: c.quotes })),
      전환없는키워드: kwIdle.map((k) => ({ 키워드: k.keyword, 매체: k.media, 광고비: Math.round(k.cost), 클릭: k.clk })),
      ...(visit && { 방문: { 방문자: visit.visitors, 신규: visit.newUsers, 세션: visit.sessions, 참여율: visit.engagedRate ? Math.round(visit.engagedRate) : null, 회원가입: visit.signups } }),
    },
  };

  return {
    site,
    siteName: SITE_KO[site] || site,
    periodLabel,
    rangeLabel,
    cmpLabel,
    cmpRange: cmp ? (cmp.months.length > 1 ? `${cmp.months[0].slice(0, 4)}년` : ymLabel(cmp.months[0])) : '',
    generatedAt: new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'long', timeStyle: 'short' }),
    updated: data.updated || '–',
    openNote: open ? `${ymLabel(THIS_M)}은 ${cutoffText(cutoffDay)} 반영한 마감 전 값이라 앞 기간과 비교하지 않았습니다.` : '',
    chain,
    metrics,
    trend,
    media,
    origins,
    catGood,
    catWeak,
    kwWinners,
    kwIdle,
    visit,
    insights,
    insightBy,
    aiFacts,
    notes: [
      site === 'itket' ? '견적은 아이티켓, 다른 사이트(zbyhp·cadkorea), 전화문의를 합친 값으로 대시보드와 같습니다.' : '견적은 대시보드 온코어 화면과 같은 값입니다.',
      `CPA는 광고비를 견적으로 나눈 값이며, 광고비와 견적을 함께 모으기 시작한 ${starts.cpaFrom ? ymLabel(starts.cpaFrom) : '달'}부터 계산합니다.`,
      '광고전환은 네이버·구글이 집계한 전환으로, 견적 건수와 다릅니다.',
      '증감은 오르면 붉은색 ▲, 내리면 푸른색 ▼입니다. 비용 지표도 같은 방향으로 표시합니다.',
      '고객 정보는 넣지 않았습니다. 전체 표는 같은 창의 엑셀 내보내기로 받을 수 있습니다.',
    ],
  };
}
