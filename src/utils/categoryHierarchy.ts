import { createContext } from 'react';
import type { DashboardData } from '../types/dashboard';
import { CATEGORY_HIERARCHY, ONCORE_CATEGORY_HIERARCHY, type CatHierarchyNode } from './constants';
import { parseCatParts } from './format';

/** 사이트별로 정해 둔 분류표 */
const SITE_HIERARCHY: Record<string, CatHierarchyNode[]> = { oncore: ONCORE_CATEGORY_HIERARCHY };

/**
 * 사이트의 표준 카테고리 분류표 — 카테고리 필터(검색 창 등)·카테고리 지정 목록이 항상 보여 줄 1차·2차 목록.
 * 아이티켓은 CATEGORY_HIERARCHY 그대로. 온코어는 ONCORE_CATEGORY_HIERARCHY 에, 데이터(광고그룹 매핑·견적)에만 있는
 * 분류(예전 값 등)를 뒤에 붙인다. 분류표를 정해 두지 않은 사이트는 데이터에 쓰인 분류를 많이 쓰인 순서로 모은다. '기타'는 맨 뒤.
 */
export function categoryHierarchyOf(site: string, data: DashboardData): CatHierarchyNode[] {
  if (site === 'itket') return CATEGORY_HIERARCHY;
  const fromData = usedHierarchyOf(data);
  const defined = SITE_HIERARCHY[site];
  if (!defined) return fromData;
  // 정해 둔 분류표 뒤에 데이터에만 있는 1차·2차를 붙인다 ('기타'는 맨 뒤 그대로)
  const merged = defined.map((n) => {
    const extra = fromData.find((d) => d.cat1 === n.cat1)?.cat2.filter((c) => !n.cat2.includes(c)) ?? [];
    return { cat1: n.cat1, cat2: [...n.cat2, ...extra] };
  });
  const extras = fromData.filter((d) => !defined.some((n) => n.cat1 === d.cat1));
  const etc = merged.filter((n) => n.cat1 === '기타');
  return [...merged.filter((n) => n.cat1 !== '기타'), ...extras.filter((n) => n.cat1 !== '기타'), ...etc];
}

/**
 * 표 위 1차·2차 카테고리 필터의 선택지 — 실제 행에 붙은 값만, 분류표 순서로(분류표 밖 값은 뒤에). 고른 값은 목록에서 빠져도 남긴다.
 * 2차는 1차를 골랐을 때만, 그 1차에 2차가 있는 행이 있을 때만 주고, 2차가 빈 행이 있거나 '2차 없음'을 골랐으면 none 을 맨 뒤에 붙인다.
 * all·none 은 표마다 쓰는 '전체'·'2차 없음' 값 (견적 목록·견적 데이터 관리)
 */
export function categoryFilterOptions(
  parts: { cat1: string; cat2: string }[],
  hierarchy: CatHierarchyNode[],
  selected: { cat1: string; cat2: string },
  keys: { all: string; none: string }
): { cat1Values: string[]; cat2Values: string[] } {
  const ordered = (used: Set<string>, known: string[]) => [...known.filter((c) => used.has(c)), ...[...used].filter((c) => !known.includes(c))];
  const used1 = new Set(parts.map((p) => p.cat1).filter(Boolean));
  if (selected.cat1 !== keys.all) used1.add(selected.cat1);
  const cat1Values = ordered(used1, hierarchy.map((n) => n.cat1));
  if (selected.cat1 === keys.all) return { cat1Values, cat2Values: [] };
  const inCat1 = parts.filter((p) => p.cat1 === selected.cat1);
  const used2 = new Set(inCat1.map((p) => p.cat2).filter(Boolean));
  if (selected.cat2 !== keys.all && selected.cat2 !== keys.none) used2.add(selected.cat2);
  const list = ordered(used2, hierarchy.find((n) => n.cat1 === selected.cat1)?.cat2 ?? []);
  // 2차가 있는 1차에서만 '2차 없음'이 의미가 있다
  const hasNone = inCat1.some((p) => !p.cat2) || selected.cat2 === keys.none;
  return { cat1Values, cat2Values: list.length ? [...list, ...(hasNone ? [keys.none] : [])] : [] };
}

/** 데이터(광고그룹 매핑·견적)에 쓰인 분류를 많이 쓰인 순서로 — '기타'는 맨 뒤 */
function usedHierarchyOf(data: DashboardData): CatHierarchyNode[] {
  const count = new Map<string, number>();
  const cat2Count = new Map<string, Map<string, number>>();
  const add = (raw?: string) => {
    const cat = String(raw || '').trim();
    if (!cat) return;
    const { cat1, cat2 } = parseCatParts(cat);
    count.set(cat1, (count.get(cat1) || 0) + 1);
    if (cat2) {
      const m = cat2Count.get(cat1) || new Map<string, number>();
      m.set(cat2, (m.get(cat2) || 0) + 1);
      cat2Count.set(cat1, m);
    }
  };
  data.mapping.forEach((r) => add(r.category));
  [data.quotesRaw, data.quotesSites, data.quotesPhone, data.quotesExtra].forEach((rows) => rows.forEach((r) => add(r.category)));
  const byCount = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  return byCount(count)
    .sort((a, b) => Number(a === '기타') - Number(b === '기타'))
    .map((cat1) => ({ cat1, cat2: cat2Count.has(cat1) ? byCount(cat2Count.get(cat1)!) : [] }));
}

/** 지금 사이트의 분류표 — App 이 categoryHierarchyOf 결과를 넣고, useCategoryFilterState 가 읽어 모든 카테고리 필터에 쓴다 */
export const CategoryHierarchyContext = createContext<CatHierarchyNode[]>(CATEGORY_HIERARCHY);

/** 검색 창의 "예:" 검색어 — 아이티켓은 정해 둔 예시, 다른 사이트는 그 사이트에서 많이 쓰인 분류 두 개와 매체 이름 */
export function searchExamplesOf(site: string, hierarchy: CatHierarchyNode[]): string {
  if (site === 'itket') return 'HPE, 워크스테이션, 네이버, cadkorea';
  return [...hierarchy.map((n) => n.cat1).filter((c) => c !== '기타').slice(0, 2), '네이버'].join(', ');
}

