import type { SortOrder } from '../hooks/useSort';

/** 정렬에 쓰는 값 — 없으면(null·undefined·빈 글자) 방향과 관계없이 맨 뒤 */
export type SortValue = number | string | null | undefined;

/**
 * 정렬한 새 배열 (원본은 그대로). 값이 없는 줄은 맨 뒤, 같은 값은 tie 순서(없으면 원래 순서)
 * @param value 줄의 정렬 값
 * @param order desc: 큰 값(최근)부터 · asc: 작은 값부터
 * @param tie 값이 같을 때 순서 — 방향과 관계없이 그대로 쓴다
 */
export function sortRows<T>(rows: readonly T[], value: (r: T) => SortValue, order: SortOrder, tie?: (a: T, b: T) => number): T[] {
  const empty = (v: SortValue) => v === null || v === undefined || v === '' || (typeof v === 'number' && Number.isNaN(v));
  return rows
    .map((r, i) => ({ r, i, v: value(r) }))
    .sort((x, y) => {
      const ex = empty(x.v);
      const ey = empty(y.v);
      if (ex || ey) return ex === ey ? (tie?.(x.r, y.r) || x.i - y.i) : ex ? 1 : -1;
      const diff = (x.v as number | string) < (y.v as number | string) ? -1 : (x.v as number | string) > (y.v as number | string) ? 1 : 0;
      return (order === 'desc' ? -diff : diff) || tie?.(x.r, y.r) || x.i - y.i;
    })
    .map((x) => x.r);
}

/** useSort 상태 → SortableTh 의 activeKey·order·onSort (머리글마다 같은 세 줄을 쓰지 않게) */
export const sortThProps = <K extends string>(s: { sortKey: K; sortOrder: SortOrder; toggleSort: (key: K) => void }) => ({
  activeKey: s.sortKey,
  order: s.sortOrder,
  onSort: s.toggleSort,
});

/** 카드 제목에 보일 정렬 설명 — labels[키] = [내림차순 설명, 오름차순 설명] */
export const sortLabelOf = <K extends string>(labels: Record<K, readonly [string, string]>, s: { sortKey: K; sortOrder: SortOrder }): string =>
  labels[s.sortKey][s.sortOrder === 'desc' ? 0 : 1];
