import type { AdRow, CategoryMap, DashboardData, KeywordGroup, KeywordRow, QuoteRawRow, SpendRow } from '../types/dashboard';
import { mergeKeywordMonths, periodStartsOf } from './allPeriod';
import { adStatKey, type AdStat } from './creativeImage';
import { catsOf, parseCatParts, sumBy } from './format';
import { inDayRange, type DayRange } from './dayRange';
import { goodsCategoryOf } from './categoryText';
import { CATEGORY_HIERARCHY, MEDIA_KO } from './constants';
import { GODOMALL_GOODS, GODOMALL_ORDER_LINES, GODOMALL_ORDERS, godoGoodsVersion, salesCutoff, salesInRange, type GodoOrderLine } from '../data/godomallOrders';

export type SearchTab = 'groups' | 'keywords' | 'ads' | 'quotes' | 'sales';

export interface SearchAd {
  ad: AdRow;
  stat?: AdStat;
}

export interface SearchResult {
  /** 이름·카테고리·매체가 일치한 광고그룹, 광고비 큰 순 */
  groups: SpendRow[];
  /** 글자가 일치한 키워드 (달별 실적 합침), 광고비 큰 순 */
  keywords: KeywordRow[];
  /** 제목·설명 또는 소속 광고그룹이 일치한 소재, 광고비 큰 순 */
  ads: SearchAd[];
  /** 일치한 견적, 최신 순 */
  quotes: QuoteRawRow[];
  /** 검색어가 제목·고객 정보 등에만 있거나 제외 카테고리(서버공통 등)라 통계에서 뺀 견적, 최신 순 (목록에 참고로만 보여 준다) */
  mentionQuotes: QuoteRawRow[];
  /** 합계의 원본 행 — 일치한 광고그룹 실적과, 그 밖의 광고그룹에서 일치한 키워드 실적 */
  spendRows: SpendRow[];
  cost: number;
  imp: number;
  clk: number;
  conv: number;
  /** 광고그룹은 일치하지 않고 키워드만 일치한 광고그룹 수 */
  keywordOnlyGroups: number;
  /** 일·기간이라 키워드만 일치한 실적을 합계에서 뺐다 — 키워드 실적은 월 단위라 그 기간만큼 자를 수 없다 */
  keywordSpendOmitted: boolean;
  /** 아이티켓 사이트 견적 수 (구성 표시용 — CPA 는 전체 견적 기준) */
  itketQuotes: number;
  /** 추정 CPA — 광고비와 견적이 모두 있는 달만 계산한다 */
  cpa: number;
  /** 추정 CPA 의 분자·분모 — 광고비와 견적이 모두 있는 달만 */
  cpaCost: number;
  cpaQuotes: number;
  /** 매체·유입 경로로 찾은 결과라 CPA 를 계산하지 않았다 (견적의 유입 추적이 광고비보다 늦게 시작해 기간이 맞지 않는다) */
  cpaHidden: boolean;
  /** 일치한 고도몰 판매 건수 (주문 수) — 판매 자료가 없는 기간이면 null */
  sales: number | null;
  /** 일치한 판매 주문 줄 (주문 × 제품) */
  salesLines: SearchSaleLine[];
}

/** 검색에 일치한 판매 주문 줄 — 제품명과, 제품명으로 찾은 카테고리를 함께 담는다 */
export interface SearchSaleLine extends GodoOrderLine {
  goodsName: string;
  category: string;
}

/** saleLinesWithGoods 결과 — 검색어와 무관해 제품 목록·주문 줄이 바뀔 때만 다시 만든다 (검색 한 번에 여러 번 부른다) */
let saleLinesCache: { version: number; lines: SearchSaleLine[] } | null = null;

/** 판매 주문 줄에 제품명·카테고리를 붙인다 (돌려받은 배열은 읽기만 한다). 제품명은 그 달 판매 제품 목록의 이름, 없으면 다른 달의 이름 */
function saleLinesWithGoods(): SearchSaleLine[] {
  const version = godoGoodsVersion();
  if (saleLinesCache?.version !== version) saleLinesCache = { version, lines: buildSaleLines() };
  return saleLinesCache.lines;
}

function buildSaleLines(): SearchSaleLine[] {
  const byMonth = new Map<string, string>();
  const byNo = new Map<string, string>();
  Object.entries(GODOMALL_GOODS).forEach(([month, rows]) =>
    rows.forEach((g) => {
      byMonth.set(`${month}|${g.no}`, g.name);
      byNo.set(g.no, g.name);
    })
  );
  return GODOMALL_ORDER_LINES.map((line) => {
    const goodsName = byMonth.get(`${line.month}|${line.goodsNo}`) ?? byNo.get(line.goodsNo) ?? '';
    // 견적 제목과 같은 분류 규칙(categoryText)에 판매 제품 보정 규칙을 더해 제품명을 카테고리로 바꾼다
    return { ...line, goodsName, category: goodsCategoryOf(goodsName) };
  });
}

/** 고도몰 판매는 모두 아이티켓 쇼핑몰 주문이다 — "아이티켓"으로 찾으면 견적처럼 접수처로 일치시킨다 */
const SALES_SITE = '아이티켓';

/** 검색 결과를 광고그룹 표로 — 합계에 들어간 실적 그대로 묶어, 표의 합이 위쪽 광고비 카드와 같다. 펼치면 그 그룹의 키워드가 나온다 */
export function resultAdGroups(result: SearchResult): KeywordGroup[] {
  const map = new Map<string, KeywordGroup & { totals: { imp: number; clk: number; conv: number } }>();
  // 이름은 대소문자·공백을 무시해 잇는다 — 네이버 캠페인 이름이 바뀌면("DELL서버" → "Dell 서버") 지난달 광고그룹 실적은 옛 이름,
  // 나중에 채운 키워드 실적은 새 이름으로 남아 같은 광고그룹이 둘로 갈리고 키워드가 붙지 않는다
  const keyOf = (r: { media: string; campaign: string; adgroup: string }) => [r.media, compact(r.campaign), compact(r.adgroup)].join('\u0001');
  result.spendRows.forEach((r) => {
    const k = keyOf(r);
    let g = map.get(k);
    if (!g) {
      g = { media: r.media, campaign: r.campaign, adgroup: r.adgroup, cost: 0, list: [], totals: { imp: 0, clk: 0, conv: 0 } };
      map.set(k, g);
    }
    g.cost += r.cost;
    g.totals.imp += r.imp;
    g.totals.clk += r.clk;
    g.totals.conv += r.conv;
  });
  result.keywords.forEach((kw) => map.get(keyOf(kw))?.list.push(kw));
  return [...map.values()].sort((a, b) => b.cost - a.cost);
}

/** 매체 코드의 한글 이름 — "네이버" 로 찾아도 Naver 광고가 나오게 한다 */

const compact = (s?: string | number): string => String(s ?? '').toLowerCase().replace(/\s+/g, '');

/**
 * 단계 선택 검색 — "캠페인 › 광고그룹 › 키워드" 형태의 검색어.
 * 글자 포함이 아니라 이름이 정확히 같은 항목만 찾는다. 광고그룹·키워드는 생략할 수 있다.
 * 검색어 문자열 하나로 표현하므로 즐겨찾기·최근 검색어·주소(#search?q=)가 그대로 동작한다.
 */
export interface SearchScope {
  campaign: string;
  adgroup?: string;
  keyword?: string;
  /** 표준 카테고리로 찾을 때 — "카테고리: 1차 › 2차". 이때 campaign 은 비어 있다 */
  cat1?: string;
  cat2?: string;
  /** 유입 매체로 찾을 때 — "유입 매체: 구글(광고)". 견적의 유입 매체 값이 정확히 같은 것만 본다. 이때 campaign 은 비어 있다 */
  source?: string;
}

export const SCOPE_SEP = '›';
const CATEGORY_PREFIX = '카테고리:';
const SOURCE_PREFIX = '유입 매체:';

export function parseScope(query: string): SearchScope | null {
  if (query.trim().startsWith(SOURCE_PREFIX)) {
    const source = query.trim().slice(SOURCE_PREFIX.length).trim();
    return source ? { campaign: '', source } : null;
  }
  if (query.trim().startsWith(CATEGORY_PREFIX)) {
    const [cat1, cat2] = query.trim().slice(CATEGORY_PREFIX.length).split(SCOPE_SEP).map((p) => p.trim());
    return cat1 ? { campaign: '', cat1, cat2: cat2 || undefined } : null;
  }
  if (!query.includes(SCOPE_SEP)) return null;
  const [campaign, adgroup, keyword] = query.split(SCOPE_SEP).map((p) => p.trim());
  return campaign ? { campaign, adgroup: adgroup || undefined, keyword: keyword || undefined } : null;
}

/** 이용 현황 '검색어별' 에 남길 검색어 — 화면에 있는 이름(키워드·광고그룹·캠페인·소재·판매 제품·카테고리)과 맞을 때만 검색어 그대로, 아니면 '기타'.
 *  견적은 고객사·담당자 이름으로도 찾히므로, 견적에서만 찾힌 검색어는 남기지 않는다 (2026-12-03 사용자 결정) */
export const USAGE_SEARCH_OTHER = '기타';
export function usageSearchTerm(query: string, data: DashboardData, categoryMap: CategoryMap): string {
  const q = query.trim().replace(/\s+/g, ' ');
  if (!q || q.length > 40) return USAGE_SEARCH_OTHER;
  if (parseScope(q) || categoryOfQuery(q)) return q;
  const r = searchDashboard(data, categoryMap, q, null);
  return r.groups.length || r.keywords.length || r.ads.length || r.salesLines.length ? q : USAGE_SEARCH_OTHER;
}

export const formatScope = (parts: (string | undefined)[]): string =>
  parts.filter(Boolean).join(` ${SCOPE_SEP} `);

/**
 * 검색어가 가리키는 표준 카테고리 — 이용 현황 '카테고리별 이용' 기록용 ('1차' 또는 '1차 > 2차', 아니면 null).
 * "카테고리: 1차 › 2차" 단계 검색어와, 분류표의 1차·2차 이름을 그대로 입력한 검색어(공백·대소문자 무시)를 카테고리로 본다
 */
export function categoryOfQuery(query: string): string | null {
  const scope = parseScope(query);
  if (scope?.cat1) return scope.cat2 ? `${scope.cat1} > ${scope.cat2}` : scope.cat1;
  if (scope) return null;
  const q = compact(query);
  if (!q) return null;
  const node = CATEGORY_HIERARCHY.find((n) => compact(n.cat1) === q);
  if (node) return node.cat1;
  for (const n of CATEGORY_HIERARCHY) {
    const cat2 = n.cat2.find((c) => compact(c) === q);
    if (cat2) return `${n.cat1} > ${cat2}`;
  }
  return null;
}

/** 표준 카테고리 단계 검색어 — "카테고리: HPE 서버" 또는 "카테고리: 노트북 › HP 노트북" */
export const formatCategoryScope = (cat1: string, cat2?: string): string =>
  `${CATEGORY_PREFIX} ${formatScope([cat1, cat2])}`;

/** 카테고리 키('1차' 또는 '1차 > 2차', 분류표·막대 목록의 키) → 카테고리 단계 검색어. 키의 ' > ' 를 검색 구분자로 바꿔 2차까지 찾게 한다 */
export const categoryKeyScope = (key: string): string => {
  const { cat1, cat2 } = parseCatParts(key);
  return formatCategoryScope(cat1, cat2 || undefined);
};

/** 유입 매체 단계 검색어 — "유입 매체: 구글(광고)". 종합 요약의 유입 매체 표 이름을 눌렀을 때 쓴다 */
export const formatSourceScope = (source: string): string => `${SOURCE_PREFIX} ${source}`;

/** 검색어를 띄어쓰기로 나눈다. 비교할 때 양쪽 공백을 무시하므로 "HP 서버" 는 "HP서버" 도 찾는다 */
export const searchTokens = (query: string): string[] =>
  query.toLowerCase().split(/\s+/).filter(Boolean);

/**
 * 검색어 한 개를 찾는 정규식 — 글자 사이 공백은 무시하고("HP서버" 로 "HP 서버" 찾기), 다른 말의 앞부분으로 걸리지 않게 끝을 본다.
 * - 3글자 이하 영문·숫자 검색어는 바로 뒤에 영문 낱말이 이어지면 다른 말로 본다: "HP" 는 "HPE" 에, "HPE" 는 "HPELITEBOOK" 에,
 *   "AI" 는 "AIX"·"email" 에, "UPS" 는 "BACKUPSERVER" 에 걸리지 않는다. 키워드는 붙여 쓰는 일이 많아 앞쪽은 보지 않는다 ("RTX" → "NVIDIARTX3090" 은 찾는다)
 * - 숫자로 끝나면 뒤에 숫자가, 숫자로 시작하면 앞에 숫자가 이어지지 않아야 한다: "Z8" 은 "Z800" 에 걸리지 않고 "HPZ8FURYG5" 는 찾는다
 * - 4글자 이상 영문("NVIDIA", "Lenovo")과 한글("화상회의솔루션", "MS서피스")은 붙여 쓴 말도 찾도록 포함 여부로 본다
 */
const tokenPatterns = new Map<string, RegExp>();
const tokenPattern = (token: string): RegExp => {
  const known = tokenPatterns.get(token);
  if (known) return known;
  const chars = [...token];
  const first = chars[0];
  const last = chars[chars.length - 1];
  const shortLatin = /^[a-z0-9]{1,3}$/.test(token);
  const before = /[0-9]/.test(first) ? '(?<![0-9])' : '';
  // 짧은 영문 뒤에 붙은 영문이 숫자로 이어지면 모델명으로 보고 찾는다 ("RTX" → "RTXA5500"·"RTXPRO6000")
  const after = /[0-9]/.test(last) ? '(?![0-9])' : shortLatin ? '(?![a-z]+(?:[^a-z0-9]|$))' : '';
  const body = chars.map((ch) => ch.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&')).join('\\s*');
  const re = new RegExp(before + body + after);
  tokenPatterns.set(token, re);
  return re;
};
/** 칸 하나라도 검색어를 담고 있는지 (검색어는 searchTokens 로 나눈 소문자 한 개) */
const hasToken = (token: string, fields: (string | number | undefined)[]): boolean =>
  tokenPattern(token).test(fields.map((f) => String(f ?? '').toLowerCase()).join('\u0001'));

const matches = (tokens: string[], fields: (string | number | undefined)[]): boolean => tokens.every((t) => hasToken(t, fields));

const groupKey = (r: { media: string; type: string; campaign: string; adgroup: string }): string =>
  [r.media, r.type, r.campaign.trim(), r.adgroup.trim()].join('\u0001');

/** 견적이 들어온 사이트 이름 — 아이티켓 원장은 비어 있고, 전화문의는 문의 유형으로 찾는다 */
const siteNameOf = (r: QuoteRawRow): string => (!r.site ? '아이티켓' : r.site === 'phone' ? '' : r.site);

const sumInto = (a: SpendRow, b: SpendRow): void => {
  a.cost += b.cost;
  a.imp += b.imp;
  a.clk += b.clk;
  a.conv += b.conv;
};

/** 카테고리 값이 찾는 표준 카테고리(1차, 2차를 골랐으면 2차까지)에 드는지 */
const inScopeCat = (category: string, scope: SearchScope): boolean => {
  const p = parseCatParts(category);
  return p.cat1 === scope.cat1 && (!scope.cat2 || p.cat2 === scope.cat2);
};

/**
 * 이름에 검색어가 들어 있어도 그 검색어의 제품으로 치지 않는 카테고리 (1차 이름 → 검색어 낱말).
 * 서버공통(주변장비)는 랙·부품 같은 주변장비라 "서버" 검색 통계에 넣지 않는다 (2026-12-01 사용자 결정) — 이 카테고리 견적은 참고 목록으로 간다
 */
const CAT_WORD_EXCLUDE: Record<string, string[]> = { '서버공통(주변장비)': ['서버'] };

/** 검색어로 카테고리를 비교할 때 쓸 이름 — 위 예외에 걸리면 빈 이름(어떤 검색어와도 맞지 않음) */
const catTextFor = (tokens: string[], category: string): string =>
  tokens.some((t) => CAT_WORD_EXCLUDE[parseCatParts(category).cat1]?.includes(t)) ? '' : category;

/** 카테고리 이름의 낱말 (소문자) — "HPE 서버" → ['hpe', '서버'] */
const catWords = (name: string): string[] => searchTokens(name);

/**
 * 글자 검색어 안의 카테고리 — 카테고리 이름의 낱말이 모두 검색어에 있고, 그 밖의 낱말도 남아 있을 때만 고른다.
 * 낱말이 가장 많은 이름을 먼저 본다: "HP 노트북" 은 2차 'HP 노트북' 이 통째로 맞아 남는 낱말이 없으므로 고르지 않고(평소 검색 그대로),
 * "HP 데스크탑 워크스테이션" 은 '데스크탑 워크스테이션' + 'hp', "HP HPE 서버" 는 'HPE 서버' + 'hp' 로 고른다
 */
function pickCategory(rows: QuoteRawRow[], tokens: string[]): SearchScope | null {
  if (tokens.length < 2) return null;
  const names = new Map<string, SearchScope>();
  rows.forEach((r) => {
    if (!r.category) return;
    const { cat1, cat2 } = parseCatParts(r.category);
    if (!names.has(cat1)) names.set(cat1, { campaign: '', cat1 });
    if (cat2 && !names.has(cat2)) names.set(cat2, { campaign: '', cat1, cat2 });
  });
  const set = new Set(tokens);
  const hit = [...names.entries()]
    .map(([name, s]) => ({ words: catWords(name), s }))
    .filter(({ words }) => words.length > 0 && words.every((w) => set.has(w)))
    .sort((a, b) => b.words.length - a.words.length)[0];
  if (!hit) return null;
  return tokens.some((t) => !hit.words.includes(t)) ? hit.s : null;
}

/**
 * 검색 결과의 견적 구성에서 카테고리를 눌렀을 때 이어서 볼 검색어 — 단계 검색(카테고리·캠페인·유입 매체)은 좁히지 않는다(null).
 * 검색어 낱말이 모두 그 카테고리 이름에 들어 있으면("서버" → 'HPE 서버') 카테고리 검색("카테고리: HPE 서버"),
 * 아니면 검색어 뒤에 카테고리 이름을 붙인다("HP" → "HP 데스크탑 워크스테이션")
 */
export function refineQueryByCategory(query: string, cat1: string): string | null {
  if (parseScope(query)) return null;
  const tokens = searchTokens(query);
  if (!tokens.length || !cat1) return null;
  // 낱말 비교는 검색과 같은 규칙 — "HP" 는 'HPE 서버' 에 들어 있지 않으므로 "HP HPE 서버" 로 이어진다
  if (tokens.every((t) => hasToken(t, [cat1]))) return formatCategoryScope(cat1);
  const words = catWords(cat1);
  if (words.every((w) => tokens.includes(w))) return null; // 이미 그 카테고리로 좁힌 검색어
  return `${query.trim()} ${cat1}`;
}

/** 이름이 일치하는 견적을 찾을 행 — 어드민 원본이 내려오면 그쪽(제목·고객 정보 있음), 아니면 통계용 행을 쓴다 */
const quoteRowsOf = (data: DashboardData): QuoteRawRow[] => {
  const adminRows = [...(data.quotesSites || []), ...(data.quotesPhone || [])];
  return [...data.quotesRaw, ...(adminRows.length ? adminRows : data.quotesExtra || [])];
};

/**
 * 검색어에 맞는 광고·견적을 모아 요약한다. months 가 null 이면 전체 기간이다.
 * 광고비는 일치한 광고그룹과, 그 밖의 광고그룹에서 일치한 키워드만 더해 같은 금액을 두 번 세지 않는다.
  * 카테고리로만 일치한 광고그룹은 분류표의 비율만큼만 더해 카테고리 효율 화면의 금액과 맞춘다.
 * range 가 있으면 견적은 그 날짜 안의 것만 본다. 광고비(data.spend)가 이미 그 기간의 일별 합계로 바뀌어 있으면(exactSpend) 기간이 맞으므로 CPA 도 계산하고,
 * 아니면 광고는 월 단위(범위가 걸친 달 전체)라 CPA 를 계산하지 않는다.
 */
export function searchDashboard(
  data: DashboardData,
  categoryMap: CategoryMap,
  query: string,
  months: string[] | null,
  range: DayRange | null = null,
  exactSpend = false
): SearchResult {
  // 단계 선택 검색이면 글자 검색 대신 이름이 같은 항목만 본다
  const scope = parseScope(query);
  const sameName = (a?: string, b?: string) => compact(a) === compact(b);
  const inScope = (r: { campaign: string; adgroup: string }) =>
    !!scope && sameName(r.campaign, scope.campaign) && (!scope.adgroup || sameName(r.adgroup, scope.adgroup));
  // SA·DA 는 글자 포함으로 찾으면 "samsung" 같은 이름까지 걸리므로 광고 구분으로만 본다
  const allTokens = scope ? [] : searchTokens(query);
  const typeTokens = allTokens.filter((t) => t === 'sa' || t === 'da');
  const tokens = allTokens.filter((t) => t !== 'sa' && t !== 'da');
  const typeOk = (type: string) => typeTokens.length === 0 || typeTokens.some((t) => t === type.toLowerCase());
  const textHit = (type: string, fields: (string | undefined)[]) =>
    tokens.length > 0 && typeOk(type) && matches(tokens, fields);
  const set = months && new Set(months);
  const inPeriod = (month: string) => !set || set.has(month);

  // 광고그룹
  let channelSearch = false;
  const weights = new Map<string, number>();
  /** 광고그룹이 검색어에 해당하는 비율 — 이름·매체·SA/DA 가 맞으면 1, 카테고리만 맞으면 그 카테고리의 비율, 아니면 0 */
  const groupWeight = (r: { media: string; type: string; campaign: string; adgroup: string }): number => {
    const k = groupKey(r);
    const known = weights.get(k);
    if (known !== undefined) return known;
    // 유입 매체 검색은 견적만 본다 — 광고그룹·키워드·소재는 유입 매체 값과 이어지지 않는다
    if (scope?.source) {
      weights.set(k, 0);
      return 0;
    }
    if (scope?.cat1) {
      // 표준 카테고리로 찾기 — 분류표 비율만큼만 더한다 (카테고리 효율 화면의 금액과 맞춘다)
      const cats = catsOf(categoryMap, { ...r, month: '', cost: 0, imp: 0, clk: 0, conv: 0 });
      const w = cats
        .filter(({ c }) => inScopeCat(c, scope))
        .reduce((a, { w: cw }) => a + cw, 0);
      weights.set(k, w);
      return w;
    }
    if (scope) {
      // 키워드까지 골랐으면 광고그룹 전체가 아니라 그 키워드의 실적만 더하므로, 광고그룹은 일치로 치지 않는다
      const w = !scope.keyword && inScope(r) ? 1 : 0;
      weights.set(k, w);
      return w;
    }
    const names = [r.media, MEDIA_KO[r.media], r.campaign, r.adgroup];
    const cats = catsOf(categoryMap, { ...r, month: '', cost: 0, imp: 0, clk: 0, conv: 0 });
    let weight = 0;
    if (!typeOk(r.type)) weight = 0;
    else if (matches(tokens, names)) weight = 1;
    else if (matches(tokens, [...names, ...cats.map(({ c }) => catTextFor(tokens, c))])) {
      const catWeight = cats.filter(({ c }) => matches(tokens, [catTextFor(tokens, c)])).reduce((a, { w }) => a + w, 0);
      // catWeight=0: 토큰이 이름·카테고리에 나뉘어 맞는 경우 → 비율 미정이므로 전체(1)
      // catWeight<0.2: 카테고리 연결 비율이 낮아 관련성이 약한 그룹 → 제외
      weight = catWeight === 0 ? 1 : catWeight >= 0.2 ? catWeight : 0;
    }
    // 이름·카테고리로는 안 맞고 매체 덕분에 맞았다
    if (weight && !matches(tokens, [r.campaign, r.adgroup, ...cats.map(({ c }) => catTextFor(tokens, c))])) channelSearch = true;
    weights.set(k, weight);
    return weight;
  };
  const groupMap = new Map<string, SpendRow>();
  const spendRows: SpendRow[] = [];
  data.spend.forEach((r) => {
    if (!inPeriod(r.month)) return;
    const w = groupWeight(r);
    if (!w) return;
    const row = w === 1 ? r : { ...r, cost: r.cost * w, imp: r.imp * w, clk: r.clk * w, conv: r.conv * w };
    spendRows.push(row);
    const k = groupKey(r);
    const cur = groupMap.get(k);
    if (cur) sumInto(cur, row);
    else groupMap.set(k, { ...row });
  });
  const groups = [...groupMap.values()].sort((a, b) => b.cost - a.cost);

  // 키워드 — 글자가 맞거나 일치한 광고그룹에 속한 것. 합계에는 일치하지 않은 광고그룹의 것만 더한다 (광고그룹 실적에 이미 들어 있다)
  const keywordHits = data.keywords.filter(
    (k) =>
      inPeriod(k.month) &&
      (scope
        ? scope.source
          ? false
          : scope.cat1
            ? groupWeight(k) > 0
            : inScope(k) && (!scope.keyword || sameName(k.keyword, scope.keyword))
        : groupWeight(k) > 0 || textHit(k.type, [k.keyword]))
  );
  const keywordOnly = new Set<string>();
  // 일·기간(일별 광고비로 자른 경우)이면 광고그룹 광고비는 그 기간의 일별 합계인데 키워드 실적은 달 전체라, 더하면 기간 밖 금액이 섞인다 — 합계·CPA 에서 뺀다 (키워드 목록에는 남김)
  const keywordSpendOmitted = !!range && exactSpend;
  keywordHits.forEach((k) => {
    if (groupWeight(k)) return;
    keywordOnly.add(groupKey(k));
    if (keywordSpendOmitted) return;
    spendRows.push({
      month: k.month,
      media: k.media,
      type: k.type,
      campaign: k.campaign,
      adgroup: k.adgroup,
      cost: k.cost,
      imp: k.imp,
      clk: k.clk,
      conv: k.conv,
    });
  });
  const keywords = mergeKeywordMonths(keywordHits).sort((a, b) => b.cost - a.cost || b.clk - a.clk);

  // 소재
  const stats = new Map<string, AdStat>();
  (data.adStats || []).forEach((s) => {
    if (!inPeriod(s.month)) return;
    const k = adStatKey(s.media, s.adId);
    const cur = stats.get(k);
    if (cur) {
      cur.cost += s.cost;
      cur.imp += s.imp;
      cur.clk += s.clk;
      cur.conv += s.conv;
    } else {
      stats.set(k, { cost: s.cost, imp: s.imp, clk: s.clk, conv: s.conv });
    }
  });
  const ads = data.ads
    .filter((a) => groupWeight(a) > 0 || textHit(a.type, [a.title, ...(a.titles || []), ...(a.descs || [])]))
    .map((ad) => ({ ad, stat: stats.get(adStatKey(ad.media, ad.adId)) }))
    .sort((a, b) => (b.stat?.cost || 0) - (a.stat?.cost || 0));

  // 견적 — 고객 정보는 로그인한 관리자에게만 내려오므로 없으면 찾지 못한다.
  // 단계 선택 검색은 가장 아래 단계의 이름(키워드 > 광고그룹 > 캠페인)이 견적의 유입 상세·제목에 들어 있는 것만 본다
  const quoteTokens = scope ? [compact(scope.keyword || scope.adgroup || scope.campaign)] : tokens;
  const textQuotes = quoteRowsOf(data)
    .filter((r) => {
      // 유입 매체 검색: 견적의 유입 매체가 정확히 같은 것. 광고비 없이 견적만이라 CPA 는 계산하지 않는다
      if (scope?.source) {
        if (!r.date || !inPeriod(r.date.slice(0, 7)) || !r.source) return false;
        const hit = sameName(r.source, scope.source);
        if (hit) channelSearch = true;
        return hit;
      }
      // 표준 카테고리 검색: 견적의 카테고리가 같은 1차(·2차)인 것
      if (scope?.cat1) {
        if (!r.date || !inPeriod(r.date.slice(0, 7)) || !r.category) return false;
        return inScopeCat(r.category, scope);
      }
      if (!quoteTokens.length || !r.date || !inPeriod(r.date.slice(0, 7))) return false;
      const plain = [r.subject, r.category, r.sourceDetail, r.salesRep, r.sno, r.company, r.name, r.receiver];
      if (matches(quoteTokens, plain)) return true;
      if (scope) return false;
      // 사이트 이름은 통째로 같을 때만 — "HP" 가 'zbyhp' 사이트 견적 전부에 걸리지 않게 한다
      const site = compact(siteNameOf(r));
      const channel = tokens.every((t) => t === site || hasToken(t, [...plain, r.source, r.inquiryType]));
      if (channel) channelSearch = true;
      return channel;
    })
    .filter((r) => !range || inDayRange(r.date, range))
    .sort((a, b) => b.date.localeCompare(a.date));
  // 글자 검색에서 카테고리명이 검색어와 맞는 견적이 (전체 기간에서) 20% 이상이면 제품 검색으로 보고, 제목 등에만 들어 있는
  // 다른 카테고리 견적은 뺀다 (예: "노트북" → 노트북 카테고리만, 견적 현황의 카테고리 건수와 같게).
  // 20% 미만이면 브랜드·고객 검색으로 보고 모든 카테고리를 그대로 둔다
  // 검색어에 카테고리 이름 전체와 다른 낱말이 함께 있으면("HP 데스크탑 워크스테이션", "HP HPE 서버") 그 카테고리 견적 중
  // 나머지 낱말이 들어 있는 것만 본다 — 견적 구성의 카테고리를 눌러 좁혀 볼 때 쓰는 검색어다
  const picked = scope ? null : pickCategory(quoteRowsOf(data), tokens);
  const isCatHit = picked
    ? (r: QuoteRawRow) => inScopeCat(r.category || '', picked)
    : (r: QuoteRawRow) => tokens.some((t) => hasToken(t, [catTextFor(tokens, r.category || '')]));
  const catHits = scope ? [] : textQuotes.filter(isCatHit);
  // 제품 검색인지는 기간과 상관없이 전체 견적으로 한 번만 정한다 — 달마다 비율이 달라 "HP" 가 어떤 달은 HP 노트북만,
  // 어떤 달은 전부로 바뀌지 않게 한다
  const allTextHits = (): QuoteRawRow[] =>
    quoteRowsOf(data).filter((r) => {
      if (!r.date) return false;
      const plain = [r.subject, r.category, r.sourceDetail, r.salesRep, r.sno, r.company, r.name, r.receiver];
      const site = compact(siteNameOf(r));
      return tokens.every((t) => t === site || hasToken(t, [...plain, r.source, r.inquiryType]));
    });
  const productSearch = (): boolean => {
    const all = allTextHits();
    const hits = all.filter(isCatHit).length;
    return hits > 0 && hits >= all.length * 0.2;
  };
  const catOnly = !scope && tokens.length > 0 && (!!picked || productSearch());
  const quotes = catOnly ? catHits : textQuotes;
  const mentionQuotes = catOnly ? textQuotes.filter((r) => !isCatHit(r)) : [];

  // 판매 — 견적과 같은 규칙으로 고도몰 결제 주문을 거른다. 주문의 유입 경로·상세가 기록돼 있지 않으면(현재 전부 미수집)
  // 캠페인·광고그룹·키워드와는 제품명·제품 카테고리에 그 이름이 들어 있을 때만 이어진다
  const cutoff = salesCutoff();
  const saleInPeriod = (l: GodoOrderLine) => (!cutoff || l.paid.slice(0, 10) <= cutoff) && (range ? inDayRange(l.paid, range) : inPeriod(l.month));
  const salesLines = saleLinesWithGoods()
    .filter((l) => {
      if (!saleInPeriod(l)) return false;
      if (scope?.source) return sameName(l.source, scope.source);
      if (scope?.cat1) {
        return inScopeCat(l.category, scope);
      }
      if (!quoteTokens.length) return false;
      const plain = [l.goodsName, l.category, l.detail];
      if (matches(quoteTokens, plain)) return true;
      if (scope) return false;
      return matches(tokens, [...plain, l.source === '미수집' ? '' : l.source, SALES_SITE]);
    })
    .sort((a, b) => b.paid.localeCompare(a.paid));
  // 판매 건수는 주문 수 — 한 주문에 제품이 여럿이면 한 번만 센다 (월별 판매 건수와 같은 기준)
  const salesCovered =
    GODOMALL_ORDER_LINES.length > 0 &&
    (range ? salesInRange(range.from, range.to) !== null : !months || months.some((m) => m in GODOMALL_ORDERS));
  const sales = salesCovered ? new Set(salesLines.map((l) => l.key)).size : null;

  const sum = (f: (r: SpendRow) => number) => sumBy(spendRows, f);
  const isItket = (r: QuoteRawRow) => !r.site && !r.inquiryType;
  const cpaFrom = periodStartsOf(data).cpaFrom;
  const cpaCost = sumBy(spendRows.filter((r) => r.month >= cpaFrom), (r) => r.cost);
  // CPA 는 아이티켓·다른 사이트·전화문의를 모두 더한 견적 수로 나눈다 (2026-11-06 사용자 결정)
  const cpaQuotes = quotes.filter((r) => r.date.slice(0, 7) >= cpaFrom).length;

  return {
    groups,
    keywords,
    ads,
    quotes,
    mentionQuotes,
    spendRows,
    cost: sum((r) => r.cost),
    imp: sum((r) => r.imp),
    clk: sum((r) => r.clk),
    conv: sum((r) => r.conv),
    keywordOnlyGroups: keywordOnly.size,
    keywordSpendOmitted: keywordSpendOmitted && keywordOnly.size > 0,
    itketQuotes: quotes.filter(isItket).length,
    cpa: !channelSearch && (!range || exactSpend) && cpaQuotes > 0 ? cpaCost / cpaQuotes : 0,
    cpaCost,
    cpaQuotes,
    cpaHidden: channelSearch || (!!range && !exactSpend),
    sales,
    salesLines,
  };
}
