import { useCallback, useEffect, useRef, useState } from 'react';
import type { LivePayload } from '../types/analytics';
import { wrongSite } from '../utils/site';
import { fetchWebapp } from '../lib/webapp';
import { useVisiblePolling } from '../../hooks/useVisiblePolling';

const IDLE_MS = 15 * 60 * 1000; // 15 minutes
const POLL_INTERVAL_MS = 15_000; // 15 seconds
const DELTA_BADGE_DURATION_MS = 15_000;
const ROLL_ANIMATION_MS = 700;

export function useLivePolling(liveUrl: string) {
  const [live, setLive] = useState<LivePayload | null>(null);
  const [err, setErr] = useState(false);
  const [paused, setPaused] = useState(false);
  const [rollFrom, setRollFrom] = useState<number | null>(null);
  const [deltaInfo, setDeltaInfo] = useState<{ d: number; until: number } | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const lastActRef = useRef(Date.now());
  const lastLiveOkRef = useRef(0);
  const lastLiveRef = useRef<LivePayload | null>(null);
  const pausedRef = useRef(false);
  // 지금 보는 사이트의 주소 — 사이트를 바꾼 뒤 늦게 온 이전 사이트 답은 버린다
  const urlRef = useRef(liveUrl);
  urlRef.current = liveUrl;

  const pollLive = useCallback(async () => {
    if (!liveUrl || document.visibilityState === 'hidden') return;
    if (Date.now() - lastActRef.current > IDLE_MS) {
      if (!pausedRef.current) {
        pausedRef.current = true;
        setPaused(true);
      }
      return;
    }

    try {
      const payload = await fetchWebapp<LivePayload>(liveUrl, 'mode=live');
      if (urlRef.current !== liveUrl) return;
      if (wrongSite(liveUrl, payload)) throw new Error('collector has no oncore mode');
      if (payload.error || typeof payload.activeUsers !== 'number') {
        throw new Error(payload.error || 'bad live payload');
      }

      lastLiveOkRef.current = Date.now();
      const prev = lastLiveRef.current;
      if (
        prev &&
        prev.at === payload.at &&
        Boolean(prev.stale) === Boolean(payload.stale)
      ) {
        return;
      }

      if (!prev || prev.at !== payload.at) {
        if (
          prev &&
          typeof prev.activeUsers === 'number' &&
          payload.activeUsers !== prev.activeUsers
        ) {
          setDeltaInfo({
            d: payload.activeUsers - prev.activeUsers,
            until: Date.now() + DELTA_BADGE_DURATION_MS,
          });
          setRollFrom(prev.activeUsers);
          setTimeout(() => setRollFrom(null), ROLL_ANIMATION_MS);
        } else {
          setRollFrom(null);
        }
        lastLiveRef.current = payload;
      }

      setErr(false);
      setLive(payload);
    } catch {
      if (!lastLiveOkRef.current) {
        setErr(true);
      }
    }
  }, [liveUrl]);

  // 사이트(주소)가 바뀌면 이전 사이트 값을 버린다 — 새 값을 이전 사이트 값과 비교해 증감 배지를 띄우지 않게
  const [shownUrl, setShownUrl] = useState(liveUrl);
  if (shownUrl !== liveUrl) {
    setShownUrl(liveUrl);
    lastLiveRef.current = null;
    lastLiveOkRef.current = 0;
    setLive(null);
    setErr(false);
    setRollFrom(null);
    setDeltaInfo(null);
  }

  // 실시간 접속은 POLL_INTERVAL_MS 마다 — 숨겨 둔 탭에서는 쉬고, 돌아오면 바로 받는다. 사이트가 바뀌면 바로 다시 받는다
  useVisiblePolling(() => void pollLive(), POLL_INTERVAL_MS, { enabled: !!liveUrl, immediate: true, restartKey: liveUrl });

  useEffect(() => {
    if (!liveUrl) return;

    const tickTimer = setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      setDeltaInfo((cur) => (cur && cur.until <= now ? null : cur));
    }, 1000);

    const onUserActivity = () => {
      lastActRef.current = Date.now();
      if (pausedRef.current) {
        pausedRef.current = false;
        setPaused(false);
        pollLive();
      }
    };

    const activityEvents = [
      'mousemove',
      'keydown',
      'click',
      'scroll',
      'touchstart',
    ] as const;
    activityEvents.forEach((ev) =>
      window.addEventListener(ev, onUserActivity, { passive: true }),
    );

    return () => {
      clearInterval(tickTimer);
      activityEvents.forEach((ev) =>
        window.removeEventListener(ev, onUserActivity),
      );
    };
  }, [liveUrl, pollLive]);

  return { live, err, paused, rollFrom, deltaInfo, nowMs };
}
