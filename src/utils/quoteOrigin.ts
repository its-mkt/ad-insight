import type { QuoteRawRow, SiteId } from '../types/dashboard';

/** 견적이 들어온 사이트 — zbyhp·cadkorea·oncore 가 아니면 아이티켓(사이트 값이 비어 있는 옛 행 포함) */
export const siteOriginOf = (r: QuoteRawRow): string =>
  r.site === 'zbyhp' || r.site === 'cadkorea' || r.site === 'oncore' ? r.site : 'itket';

/** 접수처 — 전화문의 시트 건은 시트의 경로(전화·톡플러스·메일, 그 밖은 '기타')로 나눈다 (견적 접수 목록·접수처 비중) */
export const originOf = (r: QuoteRawRow): string => r.inquiryType || siteOriginOf(r);

/** KPI 카드 하단의 접수처 묶음 — 전화문의 시트 건은 경로와 상관없이 한 칸으로 묶는다 */
export const PHONE_ORIGIN_GROUP = '전화/톡플러스';
export const ORIGIN_GROUPS = ['itket', 'zbyhp', 'cadkorea', PHONE_ORIGIN_GROUP];
export const originGroupOf = (r: QuoteRawRow): string => (r.inquiryType ? PHONE_ORIGIN_GROUP : siteOriginOf(r));

/** 접수처 묶음별 건수 — 0건인 묶음도 순서대로 남긴다 (KpiDetailItems 용). 아이티켓이 아닌 사이트는 그 사이트 한 칸 */
export const originGroupCounts = (rows: QuoteRawRow[], site: SiteId = 'itket'): [string, number][] => {
  if (site !== 'itket') return [[site, rows.length]];
  const counts: Record<string, number> = {};
  rows.forEach((r) => {
    const k = originGroupOf(r);
    counts[k] = (counts[k] || 0) + 1;
  });
  return ORIGIN_GROUPS.map((k): [string, number] => [k, counts[k] ?? 0]);
};

/** 유입경로가 기록되지 않은 견적의 화면 이름 — 데이터 값은 '미수집'(또는 빈 값)이고 화면에서만 바꿔 보여 준다 */
export const SOURCE_UNTRACKED_LABEL = '수집 불가';
export const sourceLabel = (source?: string): string => (!source || source === '미수집' ? SOURCE_UNTRACKED_LABEL : source);

/** AI 서비스(ChatGPT·Gemini 등) 답변 속 링크로 들어온 견적의 유입경로 — 수집기 quoteSource_ 가 시트에 같은 값을 쓴다 (AI_ANSWER_SOURCE_·REFERRER_NAMES_, 2026-12-09) */
export const AI_ANSWER_SOURCE = 'AI 답변';

/** 시트의 유입경로 값 → 화면 값 (견적·주문 공통). 옛 값 '직접·기타'는 '기타' */
export const quoteSourceOf = (source: string): string => (source === '직접·기타' ? '기타' : source);

/** 주문 유입경로 → 화면 값. 수집기 orderSource_ 는 GA4 이름에 맞춰 ChatGPT 를 따로 두지만, 화면은 견적처럼 'AI 답변' 하나로 묶는다 */
export const orderSourceOf = (source: string): string => (source === 'ChatGPT' ? AI_ANSWER_SOURCE : quoteSourceOf(source));

/** 견적 유입 경로 중 매체 광고 클릭으로 들어온 값 — '네이버(광고) - 꼬리표' 처럼 뒤에 꼬리표가 붙어도 앞부분으로 본다 */
export const AD_QUOTE_SOURCE = { Naver: '네이버(광고)', Google: '구글(광고)' } as const;

/** 광고 유입 견적인지 — media 를 주면 그 매체 광고만 */
export const isAdQuoteSource = (source: string | undefined, media?: keyof typeof AD_QUOTE_SOURCE): boolean =>
  !!source && (media ? [AD_QUOTE_SOURCE[media]] : Object.values(AD_QUOTE_SOURCE)).some((s) => source.startsWith(s));

/** 광고 유입 경로가 처음 기록된 달 (YYYY-MM) — 그 전 달은 광고 유입 견적이 0 으로 보이므로 견적당 광고비 계산에서 뺀다 */
export const adQuoteFirstMonth = (rows: { month: string; source?: string }[]): string | undefined =>
  rows.reduce<string | undefined>((min, r) => (isAdQuoteSource(r.source) && (!min || r.month < min) ? r.month : min), undefined);
