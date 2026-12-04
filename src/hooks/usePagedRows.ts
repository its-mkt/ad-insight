import { useRef, useState } from 'react';

/**
 * 표 페이지 나누기 — 한 페이지 줄 수 선택 포함.
 * resetKey(필터·정렬·기간을 이은 문자열)나 줄 수가 바뀌면 렌더 중에 첫 페이지로 돌린다 — 화면마다 setPage(1) 을 부르지 않게
 */
export function usePagedRows<T>(rows: readonly T[], resetKey: string, initialPageSize: number) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(initialPageSize);
  const keyRef = useRef(`${resetKey}|${pageSize}`);
  const key = `${resetKey}|${pageSize}`;
  if (keyRef.current !== key) {
    keyRef.current = key;
    if (page !== 1) setPage(1);
  }
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(page, totalPages);
  const start = (current - 1) * pageSize;
  return {
    /** 지금 페이지 (1부터, 전체 페이지 수를 넘지 않게 맞춘 값) */
    page: current,
    setPage,
    pageSize,
    setPageSize,
    totalPages,
    /** 이 페이지에 보일 줄 */
    pageRows: rows.slice(start, start + pageSize),
    /** 이 페이지 첫 줄의 순번 (0부터) */
    start,
  };
}
