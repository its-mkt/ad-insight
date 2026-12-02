import type { DashboardData, QuoteRawRow, SiteId, SpendRow } from '../types/dashboard';
import { quoteStatsOf } from './quoteStats';
import { firstMonth, inMonths, periodStartsOf, uncollectedMedia, ymLabel } from './allPeriod';
import { cpaInMonths } from './cpa';
import { sumBy, THIS_M } from './format';
import { MEDIA_KO } from './constants';
import { originGroupCounts, sourceLabel } from './quoteOrigin';
import { salesInMonths } from '../data/godomallOrders';
import { downloadXlsx, type XlsxSheet } from './xlsx';

/**
 * 광고 인사이트 엑셀 내보내기 — 화면과 같은 계산(견적은 다른 사이트·전화 합산, CPA 는 cpaFrom 부터)으로 월 단위 시트를 만든다.
 * 고객 정보(견적 원문)는 넣지 않는다 — 원문은 견적 원본 관리(관리·전체 등급)의 CSV 로만 받는다.
 * data 는 화면이 받은 값(뷰어는 이미 어제까지로 자른 값)을 그대로 받는다.
 */

/** 내보낼 시트 */
export const AD_EXPORT_SHEETS = [
  { key: 'kpi', name: '종합 요약 (월별)', desc: '월별 광고비(매체별)·견적·CPA·광고전환(SA)·판매 건수' },
  { key: 'spend', name: '매체 광고비 (월별)', desc: '월 × 매체 광고비·노출·클릭·CTR·CPC·전환' },
  { key: 'adgroups', name: '광고그룹별 광고비', desc: '월 × 매체·유형·캠페인·광고그룹별 광고비·노출·클릭·CTR·CPC·전환' },
  { key: 'quotes', name: '견적 (월별 · 접수처별)', desc: '월별 견적 건수와 접수처(아이티켓·zbyhp·cadkorea·전화) 나눔 — 고객 정보 없음' },
  { key: 'quoteCats', name: '견적 카테고리 · 유입 경로', desc: '월 × 카테고리 × 유입 경로별 견적 건수' },
] as const;
export type AdExportSheet = (typeof AD_EXPORT_SHEETS)[number]['key'];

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
  /** 기간 키 */
  period: string;
  sheets: string[];
  /** 진행 중인 달을 어디까지 셌는지 (뷰어는 어제 날짜) — 없으면 '오늘 수집분까지' */
  cutoffDay?: string;
}

/** 시트 내용만 만든다 (내려받기는 exportAdExcel) */
export function buildAdSheets(data: DashboardData, { site, period, sheets, cutoffDay }: AdExportOptions): XlsxSheet[] {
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

  return out;
}

/** 시트를 만들어 내려받는다 — 파일 이름: 광고인사이트_아이티켓_2026-11.xlsx */
export async function exportAdExcel(data: DashboardData, options: AdExportOptions): Promise<void> {
  const tag = options.period === 'all' ? '전체기간' : options.period;
  await downloadXlsx(`광고인사이트_${SITE_KO[options.site] || options.site}_${tag}.xlsx`, buildAdSheets(data, options));
}
