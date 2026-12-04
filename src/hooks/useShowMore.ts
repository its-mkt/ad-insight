import { useRef, useState } from 'react';
import { LIST_LIMIT } from '../components/common/MoreButton';

/**
 * 목록 '더보기·접기' 상태 (ShowMoreButton 과 함께 쓴다).
 * - `shown(list)`: 접혀 있으면 앞 limit 개만
 * - `buttonProps(total)`: ShowMoreButton 에 넘길 total·expanded·onToggle
 * - `resetOn(key)`: 렌더 중에 부른다 — key(기간·필터·탭)가 바뀌면 다시 접는다 (화면이 일찍 끝나는 분기 뒤에서 key 를 계산해도 된다)
 */
export function useShowMore(limit: number = LIST_LIMIT) {
  const [open, setOpen] = useState(false);
  const keyRef = useRef<string | undefined>(undefined);
  return {
    open,
    resetOn(key: string) {
      if (keyRef.current !== undefined && keyRef.current !== key && open) setOpen(false);
      keyRef.current = key;
    },
    shown<T>(list: readonly T[]): T[] {
      return open ? [...list] : list.slice(0, limit);
    },
    buttonProps(total: number) {
      return { total, expanded: open || total <= limit, onToggle: () => setOpen((v) => !v) };
    },
  };
}

/**
 * 목록을 step 개씩 늘려 보는 '더보기' 상태 (MoreButton 과 함께 쓴다).
 * - `count`: 지금 보이는 개수, `shown(list)`: 앞 count 개
 * - `more(total)`: step 개 더 (total 을 넘지 않게), `reset()`: 처음 개수로
 * - `resetOn(key)`: 렌더 중에 부른다 — key(기간·탭·조회 조건)가 바뀌면 처음 개수로
 */
export function useStepMore(step: number = LIST_LIMIT) {
  const [count, setCount] = useState(step);
  const keyRef = useRef<string | undefined>(undefined);
  return {
    count,
    resetOn(key: string) {
      if (keyRef.current !== undefined && keyRef.current !== key && count !== step) setCount(step);
      keyRef.current = key;
    },
    shown<T>(list: readonly T[]): T[] {
      return list.slice(0, count);
    },
    more(total: number) {
      setCount((v) => Math.min(v + step, Math.max(total, step)));
    },
    reset() {
      setCount(step);
    },
  };
}
