import { useEffect, useRef } from 'react';

interface VisiblePollingOptions {
  /** false 면 멈춘다 (주소가 없을 때 등). 기본 true */
  enabled?: boolean;
  /** 켜자마자 한 번 부를지. 기본 false */
  immediate?: boolean;
  /** 숨겨 둔 탭에서는 주기 호출을 건너뛸지. 기본 true (웹앱 UrlFetch 한도를 아낀다) */
  skipHidden?: boolean;
  /** 탭으로 돌아왔을 때 부를지 — true: 늘, 함수: true 를 돌려줄 때만 (예: 마지막으로 받은 지 15분이 지났으면), false: 부르지 않음. 기본 true */
  onVisible?: boolean | (() => boolean);
  /** 이 값이 바뀌면 타이머를 처음부터 다시 건다 (immediate 면 바로 한 번 부른다) — 사이트·계정처럼 받을 대상이 바뀔 때 */
  restartKey?: string;
}

/**
 * ms 마다 fn 을 부른다. 숨겨 둔 탭에서는 건너뛰고, 탭으로 돌아오면 바로 부른다.
 * fn 은 늘 최신 것을 쓰므로 바뀔 때마다 타이머를 다시 걸지 않는다
 */
export function useVisiblePolling(fn: () => void, ms: number, { enabled = true, immediate = false, skipHidden = true, onVisible = true, restartKey = '' }: VisiblePollingOptions = {}): void {
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const onVisibleRef = useRef(onVisible);
  onVisibleRef.current = onVisible;

  useEffect(() => {
    if (!enabled) return;
    if (immediate) fnRef.current();
    const timer = window.setInterval(() => {
      if (!skipHidden || document.visibilityState !== 'hidden') fnRef.current();
    }, ms);
    const handleVisible = () => {
      if (document.visibilityState !== 'visible') return;
      const v = onVisibleRef.current;
      if (v === true || (typeof v === 'function' && v())) fnRef.current();
    };
    document.addEventListener('visibilitychange', handleVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisible);
    };
  }, [enabled, immediate, skipHidden, ms, restartKey]);
}
