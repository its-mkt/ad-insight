import type { CategoryMap, DashboardData, QuoteRawRow, SiteId, SpendRow } from '../types/dashboard';
import { quoteStatsOf } from './quoteStats';
import { firstMonth, inMonths, periodStartsOf, uncollectedMedia, ymLabel } from './allPeriod';
import { cpaInMonths } from './cpa';
import { catSum, fmt, fmtWon, LEGACY_ONLY_CATS, prevM, quoteCountFor, sumBy, THIS_M } from './format';
import { MEDIA_KO } from './constants';
import { originGroupCounts, sourceLabel } from './quoteOrigin';
import { goodsInMonth, salesInMonths } from '../data/godomallOrders';
import { downloadXlsx, type XlsxSheet } from './xlsx';
import { cat1Stats, categoryInsights, keywordInsights, mediaInsights, quoteInsights, summaryInsight, type Insight } from './insights';
import type { PdfKpi, PdfSection } from './pdfReport';

/**
 * 광고 인사이트 엑셀 내보내기 — 화면과 같은 계산(견적은 다른 사이트·전화 합산, CPA 는 cpaFrom 부터)으로 월 단위 시트를 만든다.
 * 고객 정보(견적 원문)는 넣지 않는다 — 원문은 견적 원본 관리(관리·전체 등급)의 CSV 로만 받는다.
 * data 는 화면이 받은 값(뷰어는 이미 어제까지로 자른 값)을 그대로 받는다.
 */

/** 내보낼 시트 — group 은 창에서 묶어 보여 줄 제목 */
const AD_GROUP = '광고 · 견적 · 판매';
const GA_GROUP = '방문 · 전환 (GA4)';
export const AD_EXPORT_SHEETS = [
  { key: 'kpi', group: AD_GROUP, name: '종합 요약', unit: '월', desc: '광고비(매체별)·견적·CPA·광고전환·판매' },
  // 같은 값을 단위만 달리 나눈 시트는 row 로 한 줄에 합친다 (창에서 단위 단추로 고름, 엑셀에는 시트마다 따로)
  { key: 'spend', group: AD_GROUP, row: '광고 성과', name: '매체 광고비', unit: '월 × 매체', desc: '광고비·노출·클릭·CTR·CPC·전환 (키워드+입찰가·품질)' },
  { key: 'adgroups', group: AD_GROUP, row: '광고 성과', name: '광고그룹별 광고비', unit: '월 × 광고그룹', desc: '매체·유형·캠페인별 광고비·노출·클릭·CTR·CPC·전환' },
  { key: 'keywords', group: AD_GROUP, row: '광고 성과', name: '키워드', unit: '월 × 키워드', desc: '광고비·노출·클릭·CTR·CPC·전환·입찰가·품질지수' },
  { key: 'devicesAd', group: AD_GROUP, row: '광고 성과', name: '기기별 광고', unit: '월 × 기기', desc: '매체 × 기기별 광고비·노출·클릭·CTR·CPC·전환' },
  { key: 'catEff', group: AD_GROUP, name: '카테고리 효율', unit: '월 × 카테고리', desc: '광고비·클릭·전환·견적·CPA (화면과 같은 배분)' },
  { key: 'quotes', group: AD_GROUP, row: '견적', name: '견적 접수처', unit: '월 × 접수처', desc: '견적 건수 (아이티켓·zbyhp·cadkorea·전화)' },
  { key: 'quoteCats', group: AD_GROUP, row: '견적', name: '견적 카테고리 · 유입', unit: '월 × 카테고리·유입', desc: '카테고리 × 유입 경로별 견적 건수' },
  { key: 'goods', group: AD_GROUP, name: '구매 제품', unit: '월 × 제품', desc: '결제 주문·수량·금액 (고도몰 결제완료 기준)' },
  { key: 'gaKpi', group: GA_GROUP, row: 'GA4 방문', name: 'GA4 방문 요약', unit: '월', desc: '방문자·신규·세션·페이지뷰·가입·견적요청·체류시간' },
  { key: 'gaDaily', group: GA_GROUP, row: 'GA4 방문', name: 'GA4 일별 추이', unit: '일', desc: '날짜별 방문자·신규 방문자·세션·페이지뷰·회원가입·견적요청·체류시간' },
  { key: 'gaConv', group: GA_GROUP, name: 'GA4 유입 매체 · 전환', unit: '월 × 소스/매체', desc: '세션·방문자·전환(견적·가입·주문)·전환율' },
  { key: 'gaPages', group: GA_GROUP, row: 'GA4 인기 TOP 50', name: 'GA4 인기 페이지', unit: '월 × 페이지', desc: '조회수 TOP 50 (페이지는 방문자·체류시간 함께)' },
  { key: 'gaGoods', group: GA_GROUP, row: 'GA4 인기 TOP 50', name: 'GA4 조회 상품', unit: '월 × 상품', desc: '쇼핑몰 상품별 조회수 TOP 50' },
  { key: 'gaDevices', group: GA_GROUP, name: 'GA4 기기별', unit: '월 × 기기', desc: '세션·견적 완료·주문 완료' },
] as const;
export type AdExportSheet = (typeof AD_EXPORT_SHEETS)[number]['key'];
/** 화면별 통계 수집기 웹앱에서 받아야 하는 시트 (누를 때 받는다) */
const GA_PAYLOAD_SHEETS: string[] = ['gaKpi', 'gaDaily', 'gaConv', 'gaPages', 'gaGoods'];

/** 기간 키 — 'YYYY-MM'(한 달) · 'YYYY'(그 해) · 'all'(전체 기간) */
export const adPeriodLabel = (key: string): string =>
  key === 'all' ? '전체 기간' : /^\d{4}$/.test(key) ? `${key}년 전체` : /^\d{4}-\d{2}$/.test(key) ? ymLabel(key) : key;

const SITE_KO: Record<SiteId, string> = { itket: '아이티켓', oncore: '온코어' };
const ORIGIN_KO: Record<string, string> = { itket: '아이티켓', oncore: '온코어' };
const MEDIA_ORDER = ['Naver', 'Google', 'Meta'];
const mediaKo = (m: string) => MEDIA_KO[m] || m;
const mediaRank = (m: string) => (MEDIA_ORDER.includes(m) ? MEDIA_ORDER.indexOf(m) : 9);

/** 데이터가 있는 달 (광고비·견적, 이번 달까지) */
export function adExportMonths(data: DashboardData): string[] {
  const stats = quoteStatsOf(data);
  return [...new Set([...data.spend.map((r) => r.month), ...stats.quotes.map((r) => r.month)])].filter((m) => m && m <= THIS_M).sort();
}

const monthsOfPeriod = (all: string[], key: string): string[] =>
  key === 'all' ? all : /^\d{4}$/.test(key) ? all.filter((m) => m.startsWith(key)) : [key];

const round = (n: number, digits = 0) => {
  const p = 10 ** digits;
  return Math.round(n * p) / p;
};
/** CTR(%) · CPC — 노출·클릭이 없으면 빈칸 */
const ctrOf = (clk: number, imp: number) => (imp > 0 ? round((clk / imp) * 100, 2) : '');
const cpcOf = (cost: number, clk: number) => (clk > 0 ? round(cost / clk) : '');

type Metric = { cost: number; imp: number; clk: number; conv: number };
function groupSpend(rows: SpendRow[], keyOf: (r: SpendRow) => string[]): { key: string[]; m: Metric }[] {
  const map = new Map<string, { key: string[]; m: Metric }>();
  rows.forEach((r) => {
    const key = keyOf(r);
    const k = key.join('\u0001');
    const cur = map.get(k) || { key, m: { cost: 0, imp: 0, clk: 0, conv: 0 } };
    cur.m.cost += r.cost || 0;
    cur.m.imp += r.imp || 0;
    cur.m.clk += r.clk || 0;
    cur.m.conv += r.conv || 0;
    map.set(k, cur);
  });
  return [...map.values()];
}

export interface AdExportOptions {
  site: SiteId;
  /** 광고 → 카테고리 배분표 (카테고리 효율 시트) */
  categoryMap?: CategoryMap;
  /** 기간 키 */
  period: string;
  sheets: string[];
  /** 진행 중인 달을 어디까지 셌는지 (뷰어는 어제 날짜) — 없으면 '오늘 수집분까지' */
  cutoffDay?: string;
}

/** 시트 내용만 만든다 (내려받기는 exportAdExcel) */
export function buildAdSheets(data: DashboardData, { site, period, sheets, cutoffDay, categoryMap }: AdExportOptions): XlsxSheet[] {
  const stats = quoteStatsOf(data);
  const months = monthsOfPeriod(adExportMonths(data), period);
  const inPeriod = inMonths(months);
  const spend = data.spend.filter(inPeriod);
  const starts = periodStartsOf(data);
  // 합계는 다른 사이트·전화문의까지 포함하므로 시작 달도 같은 데이터에서 구한다 (화면과 같은 기준)
  const quotesFrom = firstMonth(stats.quotes.map((r) => r.month));
  const quoteRaws = (list: string[]): QuoteRawRow[] => stats.quotesRaw.filter((r) => list.includes(r.date?.slice(0, 7)));
  const quotesIn = (list: string[]) => sumBy(stats.quotes.filter(inMonths(list)), (r) => r.count);
  const multi = months.length > 1;
  const out: XlsxSheet[] = [];

  // 안내 — 기간·기준을 첫 시트에 적는다 (숫자만 보고 기준을 오해하지 않게)
  const openNote = months.includes(THIS_M)
    ? [[`진행 중인 달`, `${ymLabel(THIS_M)}은 ${cutoffDay ? `${+cutoffDay.slice(5, 7)}월 ${+cutoffDay.slice(8, 10)}일(어제)까지` : '오늘 수집분까지'} 반영 (마감 전 값)`]]
    : [];
  out.push({
    name: '안내',
    widths: [16, 90],
    rows: [
      ['항목', '내용'],
      ['사이트', SITE_KO[site] || site],
      ['기간', `${adPeriodLabel(period)}${!months.length ? ' — 데이터 없음' : multi ? ` (${ymLabel(months[0])} ~ ${ymLabel(months[months.length - 1])})` : ''}`],
      ['내려받은 시각', new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })],
      ['데이터 갱신', data.updated || '–'],
      ...openNote,
      ['견적 기준', site === 'itket' ? '아이티켓 + 다른 사이트(zbyhp·cadkorea) + 전화문의 합산 — 화면과 같은 값' : '온코어 견적 — 화면과 같은 값'],
      ['CPA 기준', `광고비 ÷ 견적. 광고비와 견적을 모두 모으기 시작한 ${starts.cpaFrom ? ymLabel(starts.cpaFrom) : '달'}부터만 계산 (그 전은 빈칸)`],
      ['미수집', "'미수집'은 그 매체의 광고비를 아직 모으지 않은 기간, 빈칸은 계산할 수 없거나 모으기 전인 값 (추정치로 채우지 않음)"],
      ['단위', '금액 원, CTR %, CPC 원 (반올림). 전환은 구글 부분 전환 때문에 소수가 있어 소수 둘째 자리까지 (화면은 정수로 반올림)'],
      ...(sheets.includes('catEff') ? [['카테고리 효율', '광고비는 캠페인 → 카테고리 배분표(비율)로 나눈 값, 옛 견적 분류(서버·워크스테이션 등)는 화면처럼 광고비 비율로 나눠 셈 — 카테고리 효율 화면과 같은 값']] : []),
      ...(sheets.some((k) => k.startsWith('ga')) ? [['GA4 시트', '화면별 통계·기기별 통계와 같은 수집값. 아이티켓 견적요청은 위 견적 기준과 같은 합산값. 진행 중인 달을 뷰어가 받으면 일별 값만 어제까지 넣고, 달 합계로만 받는 값(유입·페이지·상품·기기)은 마감 후 반영']] : []),
    ],
  });

  if (sheets.includes('kpi')) {
    const hasMeta = spend.some((r) => r.media === 'Meta');
    const medias = hasMeta ? ['Naver', 'Google', 'Meta'] : ['Naver', 'Google'];
    const head = ['월', '광고비 합계', ...medias.map((m) => `${mediaKo(m)} 광고비`), '견적', 'CPA', '광고전환 (SA)', '전환당 비용 (SA)', '판매 (결제완료)'];
    const rowOf = (label: string, list: string[]) => {
      const rows = data.spend.filter(inMonths(list));
      const missing = uncollectedMedia(data.spend, list, medias);
      const q = quotesIn(list);
      const cpa = cpaInMonths(data.spend, stats.quotes, list, starts.cpaFrom);
      const sa = rows.filter((r) => r.type === 'SA');
      const conv = sumBy(sa, (r) => r.conv);
      const sales = salesInMonths(list);
      const quotesKnown = list.some((m) => quotesFrom && m >= quotesFrom);
      return [
        label,
        sumBy(rows, (r) => r.cost),
        ...medias.map((m) => (missing.includes(m) ? '미수집' : sumBy(rows.filter((r) => r.media === m), (r) => r.cost))),
        quotesKnown ? q : '',
        cpa > 0 ? round(cpa) : '',
        sa.length ? round(conv, 2) : '',
        conv > 0 ? round(sumBy(sa, (r) => r.cost) / conv) : '',
        sales ?? '',
      ];
    };
    out.push({ name: '종합 요약', rows: [head, ...months.map((m) => rowOf(ymLabel(m), [m])), ...(multi ? [rowOf('합계', months)] : [])] });
  }

  if (sheets.includes('spend')) {
    const groups = groupSpend(spend, (r) => [r.month, r.media]).sort((a, b) => a.key[0].localeCompare(b.key[0]) || mediaRank(a.key[1]) - mediaRank(b.key[1]));
    const rows = groups.map(({ key: [mo, media], m }) => [ymLabel(mo), mediaKo(media), m.cost, m.imp, m.clk, ctrOf(m.clk, m.imp), cpcOf(m.cost, m.clk), round(m.conv, 2)]);
    const tot = groupSpend(spend, () => ['합계'])[0]?.m;
    out.push({
      name: '매체 광고비',
      rows: [['월', '매체', '광고비', '노출', '클릭', 'CTR (%)', 'CPC', '전환'], ...rows, ...(tot && groups.length > 1 ? [['합계', '', tot.cost, tot.imp, tot.clk, ctrOf(tot.clk, tot.imp), cpcOf(tot.cost, tot.clk), round(tot.conv, 2)]] : [])],
    });
  }

  if (sheets.includes('adgroups')) {
    const groups = groupSpend(spend, (r) => [r.month, r.media, r.type || '', r.campaign || '', r.adgroup || '']).sort(
      (a, b) => a.key[0].localeCompare(b.key[0]) || mediaRank(a.key[1]) - mediaRank(b.key[1]) || b.m.cost - a.m.cost,
    );
    out.push({
      name: '광고그룹별 광고비',
      rows: [
        ['월', '매체', '유형', '캠페인', '광고그룹', '광고비', '노출', '클릭', 'CTR (%)', 'CPC', '전환'],
        ...groups.map(({ key: [mo, media, type, campaign, adgroup], m }) => [ymLabel(mo), mediaKo(media), type, campaign, adgroup, m.cost, m.imp, m.clk, ctrOf(m.clk, m.imp), cpcOf(m.cost, m.clk), round(m.conv, 2)]),
      ],
    });
  }

  if (sheets.includes('catEff') && categoryMap) {
    // 카테고리 효율 화면과 같은 계산 — 달마다 배분한 광고비, 견적은 quoteCountFor(옛 분류는 광고비 비율로 나눔)
    const rows: XlsxSheet['rows'] = [['월', '카테고리', '광고비', '클릭', '전환', '견적', 'CPA']];
    months.forEach((mo) => {
      const sm = data.spend.filter((r) => r.month === mo);
      const qm = stats.quotes.filter((r) => r.month === mo);
      const cost = catSum(categoryMap, sm, (r) => r.cost);
      const clk = catSum(categoryMap, sm, (r) => r.clk);
      const conv = catSum(categoryMap, sm, (r) => r.conv);
      const keys = [...new Set([...Object.keys(cost), ...qm.map((r) => r.category).filter((c) => !!c && !LEGACY_ONLY_CATS.has(c))])];
      keys
        .map((k) => ({ k, cost: cost[k] || 0, q: quoteCountFor(qm, k, cost) }))
        .filter((c) => c.cost >= 0.5 || c.q > 0)
        .sort((a, b) => b.cost - a.cost || b.q - a.q)
        .forEach((c) => rows.push([ymLabel(mo), c.k, round(c.cost), round(clk[c.k] || 0), round(conv[c.k] || 0, 2), c.q, mo >= starts.cpaFrom && c.q > 0 ? round(c.cost / c.q) : '']));
    });
    out.push({ name: '카테고리 효율', rows });
  }

  if (sheets.includes('keywords')) {
    const list = data.keywords.filter(inPeriod).sort((a, b) => a.month.localeCompare(b.month) || mediaRank(a.media) - mediaRank(b.media) || b.cost - a.cost);
    out.push({
      name: '키워드',
      rows: [
        ['월', '매체', '유형', '캠페인', '광고그룹', '키워드', '일치 방식', '광고비', '노출', '클릭', 'CTR (%)', 'CPC', '전환', '입찰가', '품질지수'],
        ...list.map((r) => [ymLabel(r.month), mediaKo(r.media), r.type || '', r.campaign, r.adgroup, r.keyword, r.match || '', r.cost, r.imp, r.clk, ctrOf(r.clk, r.imp), cpcOf(r.cost, r.clk), round(r.conv, 2), r.bid || '', r.quality || '']),
      ],
    });
  }

  if (sheets.includes('quotes')) {
    const labels = originGroupCounts([], site).map(([k]) => k);
    const rowOf = (label: string, list: string[]) => {
      const counts = new Map(originGroupCounts(quoteRaws(list), site));
      return [label, quotesIn(list), ...labels.map((k) => counts.get(k) ?? 0)];
    };
    const known = months.filter((m) => quotesFrom && m >= quotesFrom);
    out.push({
      name: '견적',
      rows: [['월', '견적 합계', ...labels.map((k) => ORIGIN_KO[k] || k)], ...known.map((m) => rowOf(ymLabel(m), [m])), ...(known.length > 1 ? [rowOf('합계', known)] : [])],
    });
  }

  if (sheets.includes('quoteCats')) {
    const rows = stats.quotes
      .filter(inPeriod)
      .filter((r) => r.count > 0)
      .sort((a, b) => a.month.localeCompare(b.month) || b.count - a.count || a.category.localeCompare(b.category));
    out.push({ name: '견적 카테고리·유입', rows: [['월', '카테고리', '유입 경로', '건수'], ...rows.map((r) => [ymLabel(r.month), r.category, sourceLabel(r.source), r.count])] });
  }

  if (sheets.includes('goods')) {
    // 구매 상세 화면과 같은 값 — 뷰어의 진행 중인 달은 어제 결제분까지 (goodsInMonth 가 자른다)
    const rows: XlsxSheet['rows'] = [['월', '제품명', '제품번호', '주문', '수량', '금액']];
    months.forEach((mo) => {
      (goodsInMonth(mo) || [])
        .slice()
        .sort((a, b) => b.amount - a.amount || b.orders - a.orders)
        .forEach((g) => rows.push([ymLabel(mo), g.name, g.no, g.orders, g.qty, g.amount]));
    });
    out.push({ name: '구매 제품', rows });
  }

  return out;
}

/** 기기별 광고·GA4 기기별 시트 — 기기 자료 모듈은 누를 때 받는다 */
async function buildDeviceSheets(months: string[], { site, sheets, cutoffDay }: AdExportOptions): Promise<XlsxSheet[]> {
  const { AD_DEVICE_ROWS, DEVICE_KEYS, DEVICE_LABELS, loadGa4Devices } = await import('../data/deviceStats');
  // 달 합계로만 받는 값(구글 기기별 광고·GA4)은 뷰어가 받으면 진행 중인 달을 뺀다 — 네이버 기기별 광고는 어제까지 일별로 쌓아 그대로 쓴다 (기기별 통계 화면과 같음)
  const live = (mo: string) => !!cutoffDay && mo === THIS_M;
  const out: XlsxSheet[] = [];
  if (sheets.includes('devicesAd')) {
    const set = new Set(months);
    const map = new Map<string, Metric & { month: string; media: string; device: (typeof DEVICE_KEYS)[number] }>();
    AD_DEVICE_ROWS.forEach((r) => {
      if (!set.has(r.month) || (r.media === 'Google' && live(r.month))) return;
      const k = `${r.month}|${r.media}|${r.device}`;
      const cur = map.get(k) || { month: r.month, media: r.media, device: r.device, cost: 0, imp: 0, clk: 0, conv: 0 };
      cur.cost += r.cost;
      cur.imp += r.imp;
      cur.clk += r.clk;
      cur.conv += r.conv;
      map.set(k, cur);
    });
    const list = [...map.values()].sort((a, b) => a.month.localeCompare(b.month) || mediaRank(a.media) - mediaRank(b.media) || DEVICE_KEYS.indexOf(a.device) - DEVICE_KEYS.indexOf(b.device));
    out.push({
      name: '기기별 광고',
      rows: [
        ['월', '매체', '기기', '광고비', '노출', '클릭', 'CTR (%)', 'CPC', '전환'],
        ...list.map((m) => [ymLabel(m.month), mediaKo(m.media), DEVICE_LABELS[m.device], round(m.cost), m.imp, m.clk, ctrOf(m.clk, m.imp), cpcOf(m.cost, m.clk), round(m.conv, 2)]),
      ],
    });
  }
  if (sheets.includes('gaDevices')) {
    const got = await loadGa4Devices(months, site);
    const rows: XlsxSheet['rows'] = [['월', '기기', '세션', '견적 완료', '주문 완료']];
    months.forEach((mo) => {
      const g = got[mo];
      if (!g || live(mo) || !Object.keys(g.sessions).length) return;
      DEVICE_KEYS.forEach((d) => {
        const sessions = g.sessions[d];
        if (sessions == null) return;
        const est = g.conv?.estimate;
        const ord = g.conv?.order;
        rows.push([ymLabel(mo), DEVICE_LABELS[d], sessions, est ? est[d] ?? 0 : '', ord ? ord[d] ?? 0 : '']);
      });
    });
    out.push({ name: 'GA4 기기별', rows });
  }
  return out;
}

/** 화면별 통계 시트 — 수집기 웹앱에서 받는다 (화면별 통계 화면과 같은 값, 아이티켓 견적은 광고 인사이트 합산값) */
async function buildGaPayloadSheets(data: DashboardData, { site, period, sheets, cutoffDay }: AdExportOptions): Promise<XlsxSheet[]> {
  const [{ loadSitePayload }, { buildGaSheets }] = await Promise.all([import('../analytics/hooks/useDashboardData'), import('../analytics/utils/exportExcel')]);
  const res = await loadSitePayload(site);
  if (!res.data) throw new Error(`화면별 통계 데이터를 받지 못했습니다 (${res.error || 'unknown'})`);
  const months = monthsOfPeriod(Object.keys(res.data.months).filter((m) => m <= THIS_M).sort(), period);
  let quotes: { monthly: Record<string, number>; daily: Record<string, number> } | null = null;
  if (site === 'itket' && data.quotes.length) {
    const stats = quoteStatsOf(data);
    const monthly: Record<string, number> = {};
    const daily: Record<string, number> = {};
    stats.quotes.forEach((r) => (monthly[r.month] = (monthly[r.month] || 0) + r.count));
    stats.quotesRaw.forEach((r) => {
      const d = (r.date || '').slice(0, 10);
      if (d) daily[d] = (daily[d] || 0) + 1;
    });
    quotes = { monthly, daily };
  }
  return buildGaSheets(res.data, { months, sheets, quotes, cutoffDay });
}

/** 고른 시트를 모두 만든다 (엑셀·PDF 공용) — 기기·GA4 시트는 고른 경우에만 그 자료를 받는다 */
async function buildAllSheets(data: DashboardData, options: AdExportOptions): Promise<XlsxSheet[]> {
  const { sheets } = options;
  const months = monthsOfPeriod(adExportMonths(data), options.period);
  const [devices, ga] = await Promise.all([
    sheets.some((k) => k === 'devicesAd' || k === 'gaDevices') ? buildDeviceSheets(months, options) : Promise.resolve([]),
    sheets.some((k) => GA_PAYLOAD_SHEETS.includes(k)) ? buildGaPayloadSheets(data, options) : Promise.resolve([]),
  ]);
  // 시트 순서: 광고 시트 → 기기별 광고 → GA4 (방문 요약·일별·유입·페이지·상품) → GA4 기기별
  const gaDevice = devices.filter((s) => s.name.startsWith('GA4'));
  const adDevice = devices.filter((s) => !s.name.startsWith('GA4'));
  return [...buildAdSheets(data, options), ...adDevice, ...ga, ...gaDevice];
}

/** 파일 이름 가운데 — 아이티켓_2026-11 · 아이티켓_전체기간 */
const fileTag = (options: AdExportOptions) => `${SITE_KO[options.site] || options.site}_${options.period === 'all' ? '전체기간' : options.period}`;

/** 시트를 만들어 내려받는다 — 파일 이름: 광고인사이트_아이티켓_2026-11.xlsx */
export async function exportAdExcel(data: DashboardData, options: AdExportOptions): Promise<void> {
  await downloadXlsx(`광고인사이트_${fileTag(options)}.xlsx`, await buildAllSheets(data, options));
}

/** PDF 에서 시간 순서(월별·일별)로 두는 표 — 줄이 많으면 최근 줄을 남긴다 */
const TIME_SERIES_SHEETS = new Set(['종합 요약', '견적', 'GA4 방문 요약', 'GA4 일별 추이']);
/** 안내 시트에서 PDF 맨 끝 '기준'으로 옮길 항목 */
const PDF_NOTE_KEYS = ['견적 기준', 'CPA 기준', '미수집', '단위', '카테고리 효율', 'GA4 시트'];

/**
 * 비교 기간 — 마감된 기간만 비교한다: 한 달은 전월 전체, 한 해는 전년 전체 (2026-11-19 증감 비교 기준).
 * 진행 중인 달이 든 기간은 전월 동기간 비교에 일별 값이 필요해 보고서에서는 비교하지 않는다 (화면에서 확인).
 */
function compareOf(period: string, allMonths: string[]): { months: string[]; label: string } | null {
  if (/^\d{4}-\d{2}$/.test(period)) {
    if (period >= THIS_M) return null;
    const pv = prevM(period);
    return allMonths.includes(pv) ? { months: [pv], label: '전월' } : null;
  }
  if (/^\d{4}$/.test(period)) {
    if (THIS_M.startsWith(period)) return null;
    const list = allMonths.filter((m) => m.startsWith(String(+period - 1)));
    return list.length === 12 ? { months: list, label: '전년' } : null;
  }
  return null;
}

/** KPI 증감 — 앞 기간 값이 없거나 0 이면 비교하지 않는다 */
function deltaOf(cur: number, prev: number | null | undefined, label: string | undefined, format: (n: number) => string): Pick<PdfKpi, 'delta' | 'dir' | 'sub'> {
  if (!label || prev == null || prev <= 0) return {};
  const p = ((cur - prev) / prev) * 100;
  return { delta: `${p > 0 ? '▲' : p < 0 ? '▼' : ''}${Math.abs(p).toFixed(1)}%`, dir: p > 0 ? 'up' : p < 0 ? 'down' : 'flat', sub: `${label} ${format(prev)}` };
}

/**
 * 요약 보고서 PDF — 핵심 지표(광고비·견적·CPA·판매) → 자동 요약 문장(종합 요약 화면과 같은 규칙) → 고른 항목의 주요 표(엑셀과 같은 시트에서 상위 줄).
 * 파일 이름: 광고인사이트_아이티켓_2026-11_보고서.pdf
 */
export async function exportAdPdf(data: DashboardData, options: AdExportOptions): Promise<void> {
  const { site, period, cutoffDay, categoryMap } = options;
  const [{ downloadPdfReport }, sheets] = await Promise.all([import('./pdfReport'), buildAllSheets(data, options)]);
  const stats = quoteStatsOf(data);
  const starts = periodStartsOf(data);
  const allMonths = adExportMonths(data);
  const months = monthsOfPeriod(allMonths, period);
  const quotesFrom = firstMonth(stats.quotes.map((r) => r.month));
  const spendIn = (list: string[]) => sumBy(data.spend.filter(inMonths(list)), (r) => r.cost);
  const quotesIn = (list: string[]) => sumBy(stats.quotes.filter(inMonths(list)), (r) => r.count);
  const quotesKnown = (list: string[]) => list.some((m) => quotesFrom && m >= quotesFrom);
  const cpaIn = (list: string[]) => cpaInMonths(data.spend, stats.quotes, list, starts.cpaFrom);

  const cmp = compareOf(period, allMonths);
  const cur = { spend: spendIn(months), quotes: quotesIn(months), cpa: cpaIn(months), sales: salesInMonths(months) };
  const prev = cmp
    ? {
        spend: spendIn(cmp.months),
        quotes: quotesKnown(cmp.months) ? quotesIn(cmp.months) : null,
        cpa: cmp.months[0] >= starts.cpaFrom ? cpaIn(cmp.months) : null,
        sales: salesInMonths(cmp.months),
      }
    : null;
  const won = (n: number) => `${fmt(n)}원`;
  const cnt = (n: number) => `${fmt(n)}건`;

  const kpis: PdfKpi[] = [
    { label: '광고비', value: won(cur.spend), ...deltaOf(cur.spend, prev?.spend, cmp?.label, fmtWon) },
    { label: '견적', value: quotesKnown(months) ? cnt(cur.quotes) : '–', ...deltaOf(cur.quotes, prev?.quotes, cmp?.label, cnt) },
    { label: 'CPA (광고비 ÷ 견적)', value: cur.cpa > 0 ? won(cur.cpa) : '–', ...(cur.cpa > 0 ? deltaOf(cur.cpa, prev?.cpa, cmp?.label, won) : {}) },
    { label: '판매 (결제완료)', value: cur.sales != null ? cnt(cur.sales) : '–', ...(cur.sales != null ? deltaOf(cur.sales, prev?.sales, cmp?.label, cnt) : {}) },
  ];

  // 자동 요약 — 종합 요약·매체·견적 화면과 같은 규칙 문장 (CPA 를 낼 수 있는 달만으로 카테고리·키워드 추천)
  const insightMonths = months.filter((m) => m >= starts.cpaFrom);
  const summary = summaryInsight({ spend: cur.spend, prevSpend: prev?.spend ?? null, quotes: cur.quotes, prevQuotes: prev?.quotes ?? null, cpa: cur.cpa, prevCpa: prev?.cpa || null, cmpLabel: cmp?.label });
  const items: Insight[] = [
    ...(summary ? [summary] : []),
    ...mediaInsights(data.spend.filter(inMonths(months)), cmp ? data.spend.filter(inMonths(cmp.months)) : null, cmp?.label),
    ...(cmp ? quoteInsights(stats.quotes.filter(inMonths(months)), stats.quotes.filter(inMonths(cmp.months)), cmp.label) : []),
    ...(categoryMap && insightMonths.length ? categoryInsights(cat1Stats(categoryMap, data.spend, stats.quotes, insightMonths)) : []),
    ...(insightMonths.length ? keywordInsights(data.keywords, insightMonths) : []),
  ];

  const guide = sheets.find((s) => s.name === '안내');
  const notes = PDF_NOTE_KEYS.map((k) => guide?.rows.find((r) => r[0] === k)).filter((r): r is XlsxSheet['rows'][number] => !!r).map((r) => `${r[0]}: ${r[1]}`);
  const sections: PdfSection[] = sheets
    .filter((s) => s.name !== '안내')
    .map((s) => ({ title: s.name, sheet: s, timeSeries: TIME_SERIES_SHEETS.has(s.name), limit: s.name === 'GA4 일별 추이' ? 31 : 30 }));

  const range = months.length > 1 ? ` (${ymLabel(months[0])} ~ ${ymLabel(months[months.length - 1])})` : '';
  const cmpText = cmp ? ` · 비교 ${cmp.label} (${cmp.months.length > 1 ? `${cmp.months[0].slice(0, 4)}년` : ymLabel(cmp.months[0])})` : '';
  const openNote = months.includes(THIS_M)
    ? `${ymLabel(THIS_M)}은 ${cutoffDay ? `${+cutoffDay.slice(5, 7)}월 ${+cutoffDay.slice(8, 10)}일(어제)까지` : '오늘 수집분까지'} 반영한 마감 전 값이라 증감을 비교하지 않습니다 (전월 동기간 비교는 화면에서 확인)`
    : '';
  await downloadPdfReport({
    filename: `광고인사이트_${fileTag(options)}_보고서.pdf`,
    title: `${SITE_KO[site] || site} 광고 인사이트 보고서`,
    meta: [`기간 ${adPeriodLabel(period)}${range}${cmpText}`, `만든 시각 ${new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })} · 데이터 갱신 ${data.updated || '–'}`, ...(openNote ? [openNote] : [])],
    kpis,
    insights: items.map((it) => ({ head: it.head, text: it.target ? `${it.target} — ${it.text}` : it.text })),
    sections,
    notes: [
      ...notes,
      '증감: 오르면 ▲(붉은색)·내리면 ▼(푸른색) — 비용 지표도 같은 방향으로 표시',
      '고객 정보(견적 원문)는 넣지 않음. 줄이 많은 표는 상위 줄만 실었고, 전체는 같은 창에서 엑셀로 받을 수 있음',
    ],
  });
}
