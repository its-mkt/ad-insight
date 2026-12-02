import { useEffect, useMemo, useState } from 'react';
import type { MonthData, PageAnalysisResult } from '../types/analytics';
import { isGap, prevKey } from '../utils/metrics';
import { wrongSite } from '../utils/site';
import { fetchWebapp } from '../lib/webapp';

const PAGE_CACHE_TTL_MS = 120_000; // 2 minutes
const pageCache: Record<string, { t: number; v: PageAnalysisResult }> = {};

/** 전월 1일~day 일의 조회수·일별 방문자 합 — 전월 페이지 조회(마감된 달이라 수집기가 1시간 캐시)로 센다. 실패하면 null */
async function fetchPrevSame(liveUrl: string, month: string, q: string, day: number): Promise<PageAnalysisResult['prevSame'] | null> {
  const pm = prevKey(month);
  const key = `${pm}|${q.toLowerCase()}`;
  let prev: PageAnalysisResult | undefined = pageCache[key]?.v;
  if (!prev) {
    prev = await fetchWebapp<PageAnalysisResult>(liveUrl, `mode=page&month=${encodeURIComponent(pm)}&q=${encodeURIComponent(q)}`).catch(() => undefined);
    if (!prev || prev.error || wrongSite(liveUrl, prev) || prev.month !== pm) return null;
    pageCache[key] = { t: Date.now(), v: prev };
  }
  const rows = (prev.daily || []).filter((r) => +r.date.slice(8, 10) <= day);
  const hasUsers = rows.every((r) => typeof r.activeUsers === 'number');
  return {
    screenPageViews: rows.reduce((a, r) => a + (r.screenPageViews || 0), 0),
    activeUsers: hasUsers ? rows.reduce((a, r) => a + (r.activeUsers || 0), 0) : null,
  };
}

export interface PathStoreSeriesItem {
  month: string;
  ok: boolean;
  views: number | null;
  users: number | null;
}

export function usePageAnalysis(
  pageQ: string,
  pageM: string,
  liveUrl: string,
  keys: string[],
  months: Record<string, MonthData>,
) {
  const [pageRes, setPageRes] = useState<PageAnalysisResult | null>(null);
  const [pageBusy, setPageBusy] = useState(false);

  useEffect(() => {
    if (!pageQ) {
      setPageRes(null);
      setPageBusy(false);
      return;
    }

    const cacheKey = `${pageM}|${pageQ.toLowerCase()}`;
    const cached = pageCache[cacheKey];
    if (cached && Date.now() - cached.t < PAGE_CACHE_TTL_MS) {
      setPageRes(cached.v);
      setPageBusy(false);
      return;
    }

    if (!liveUrl) {
      setPageRes({ offline: true });
      setPageBusy(false);
      return;
    }

    let cancelled = false;
    setPageBusy(true);
    setPageRes(null);

    fetchWebapp<PageAnalysisResult>(liveUrl, `mode=page&month=${encodeURIComponent(pageM)}&q=${encodeURIComponent(pageQ)}`)
      .then((result) => {
        if (cancelled) return;
        if (wrongSite(liveUrl, result)) {
          result = { error: '수집기(Apps Script)가 아직 온코어 페이지 분석을 지원하지 않습니다. Code.gs 새 버전을 배포하면 사용할 수 있습니다.' };
        } else if (!result.error && !result.total) {
          result.error =
            '수집기(Apps Script)가 아직 새 버전이 아닙니다. README의 “수집기 업데이트” 순서대로 새 버전으로 배포하면 사용할 수 있습니다.';
        }
        if (!result.error) {
          pageCache[cacheKey] = { t: Date.now(), v: result };
        }
        setPageRes(result);
        setPageBusy(false);
        // 진행 중인 달은 전월 같은 날짜까지와 비교한다 (2026-11-19 사용자 결정) — 전월 조회를 한 번 더 받아 일별 값을 같은 날짜까지 더한다
        const base = result;
        if (!base.error && base.partial && base.daily?.length) {
          const day = base.daily.reduce((a, r) => Math.max(a, +r.date.slice(8, 10) || 0), 0);
          fetchPrevSame(liveUrl, pageM, pageQ, day).then((prevSame) => {
            if (cancelled || !prevSame) return;
            const next = { ...base, prevSame };
            pageCache[cacheKey] = { t: Date.now(), v: next };
            setPageRes(next);
          });
        }
      })
      .catch(() => {
        if (cancelled) return;
        setPageRes({
          error: '수집기에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.',
        });
        setPageBusy(false);
      });

    return () => {
      cancelled = true;
    };
  }, [pageQ, pageM, liveUrl]);

  const fallbackSeries = useMemo<PathStoreSeriesItem[]>(() => {
    if (!pageQ) return [];
    return keys.map((k) => {
      const m = months[k];
      const p = (m?.pages || []).find((x) => x.pagePath === pageQ);
      return {
        month: k,
        ok: !isGap(m),
        views: p ? p.screenPageViews : null,
        users: p ? p.activeUsers : null,
      };
    });
  }, [pageQ, keys, months]);

  return { pageRes, pageBusy, fallbackSeries };
}
