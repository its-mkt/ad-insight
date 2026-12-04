import { useEffect, useState, type DependencyList } from 'react';

/**
 * load 가 돌려주는 값을 받아 둔다 — 받는 동안은 undefined, deps 가 바뀌면 다시 받는다.
 * 늦게 도착한 옛 답(deps 가 이미 바뀐 뒤)은 버린다.
 * keep(prev) 가 true 면 다시 받는 동안 이전 값을 그대로 보여 준다 (예: 새로 고른 달이 이미 받아 둔 범위 안일 때)
 */
export function useAsyncData<T>(load: () => Promise<T>, deps: DependencyList, keep?: (prev: T) => boolean): T | undefined {
  const [state, setState] = useState<{ value?: T }>({});
  useEffect(() => {
    let alive = true;
    setState((s) => (s.value !== undefined && keep?.(s.value) ? s : {}));
    load().then((value) => alive && setState({ value }));
    return () => {
      alive = false;
    };
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return state.value;
}
