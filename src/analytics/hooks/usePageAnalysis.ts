import { useEffect, useMemo, useState } from 'react';
import type { MonthData, PageAnalysisResult } from '../types/analytics';
import { isGap, lastCollectedDay, prevKey } from '../utils/metrics';
import { wrongSite } from '../utils/site';
import { fetchWebapp } from '../lib/webapp';
import { compareRangeOf, type DayRange } from '../../utils/dayRange';
import { THIS_M } from '../../utils/format';

const PAGE_CACHE_TTL_MS = 120_000; // 2 minutes
const pageCache: Record<string, { t: number; v: PageAnalysisResult }> = {};

type PrevSame = NonNullable<PageAnalysisResult['prevSame']>;

/** 비교용 페이지 조회 — 캐시에 있으면 그것을, 없으면 받아서 valid 를 통과한 것만 캐시에 둔다. 실패하면 null */
async function cachedPage(liveUrl: string, key: string, query: string, valid: (r: PageAnalysisResult) => boolean): Promise<PageAnalysisResult | null> {
  const hit = pageCache[key]?.v;
  if (hit) return hit;
  const res = await fetchWebapp<PageAnalysisResult>(liveUrl, query).catch(() => undefined);
  if (!res || res.error || wrongSite(liveUrl, res) || !valid(res)) return null;
  pageCache[key] = { t: Date.now(), v: res };
  return res;
}

/** 전월 페이지 조회 (마감된 달이라 수집기가 1시간 캐시) */
function fetchPrevMonth(liveUrl: string, month: string, q: string): Promise<PageAnalysisResult | null> {
  const pm = prevKey(month);
  return cachedPage(liveUrl, `${pm}|${q.toLowerCase()}`, `mode=page&month=${encodeURIComponent(pm)}&q=${encodeURIComponent(q)}`, (r) => r.month === pm);
}

/** 전월 1일~day 일의 조회수·일별 방문자 합 */
function prevSameOf(prev: PageAnalysisResult, day: number): PrevSame {
  const rows = (prev.daily || []).filter((r) => +r.date.slice(8, 10) <= day);
  const hasUsers = rows.every((r) => typeof r.activeUsers === 'number');
  return {
    screenPageViews: rows.reduce((a, r) => a + (r.screenPageViews || 0), 0),
    activeUsers: hasUsers ? rows.reduce((a, r) => a + (r.activeUsers || 0), 0) : null,
  };
}

/** 일·기간 조회 주소 꼬리 (월 단위면 빈 문자열) */
const rangeParam = (range?: DayRange | null) => (range ? `&from=${range.from}&to=${range.to}` : '');

/** 비교 구간(전월 같은 날짜, 31일 넘으면 직전 기간)의 조회수·방문자 — 일·기간을 골랐을 때의 비교 값. 수집기가 기간 조회를 모르거나 실패하면 null */
async function fetchPrevRange(liveUrl: string, q: string, range: DayRange): Promise<PrevSame | null> {
  const pr = compareRangeOf(range);
  const prev = await cachedPage(
    liveUrl,
    `${pr.from}~${pr.to}|${q.toLowerCase()}`,
    `mode=page&month=${pr.to.slice(0, 7)}&q=${encodeURIComponent(q)}${rangeParam(pr)}`,
    (r) => r.from === pr.from && r.to === pr.to,
  );
  return prev && wholePrevOf(prev);
}

/** 비교 조회 결과 전체를 비교 값으로 — 기간 합계가 그대로 맞는 경우(일·기간, 마감된 달)에만 쓴다 */
function wholePrevOf(prev: PageAnalysisResult): PrevSame {
  const t = prev.total || {};
  return {
    screenPageViews: t.screenPageViews || 0,
    activeUsers: t.activeUsers ?? null,
    entrySessions: prev.entry ? prev.entry.sessions : null,
    engagePerUser: t.activeUsers ? (t.userEngagementDuration || 0) / t.activeUsers : null,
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
  /** 기간 선택 바에서 고른 일·기간 — 있으면 그 기간으로 조회하고 비교 구간(전월 같은 날짜, 31일 넘으면 직전 기간)과 비교한다 (없으면 pageM 한 달) */
  range?: DayRange | null,
) {
  const rangeKey = range ? `${range.from}~${range.to}` : '';
  const [pageRes, setPageRes] = useState<PageAnalysisResult | null>(null);
  const [pageBusy, setPageBusy] = useState(false);

  useEffect(() => {
    if (!pageQ) {
      setPageRes(null);
      setPageBusy(false);
      return;
    }

    const cacheKey = `${rangeKey || pageM}|${pageQ.toLowerCase()}`;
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

    const month = range ? range.to.slice(0, 7) : pageM;
    // 비교 조회는 본 조회와 함께 시작한다 (붙일지는 본 조회 결과를 보고 정한다) — 일·기간은 전월 같은 날짜 구간, 진행 중인 달은 전월 한 달
    const prevRangeP = range ? fetchPrevRange(liveUrl, pageQ, range) : null;
    const prevMonthP = !range && pageM === THIS_M ? fetchPrevMonth(liveUrl, pageM, pageQ) : null;
    fetchWebapp<PageAnalysisResult>(liveUrl, `mode=page&month=${encodeURIComponent(month)}&q=${encodeURIComponent(pageQ)}${rangeParam(range)}`)
      .then((result) => {
        if (cancelled) return;
        if (wrongSite(liveUrl, result)) {
          result = { error: '수집기(Apps Script)가 아직 온코어 페이지 분석을 지원하지 않습니다. Code.gs 새 버전을 배포하면 사용할 수 있습니다.' };
        } else if (!result.error && !result.total) {
          result.error =
            '수집기(Apps Script)가 아직 새 버전이 아닙니다. README의 “수집기 업데이트” 순서대로 새 버전으로 배포하면 사용할 수 있습니다.';
        }
        // 예전 수집기는 from·to 를 몰라 그 달 전체로 답한다 — 숫자는 그대로 두고 화면에 알린다
        // 새 수집기는 기간을 수집 범위에 맞춰 줄이거나(from·to 가 다름), 범위 밖이면 월 단위로 답한다 — from 이 없을 때만 미지원으로 본다
        if (range && !result.error) {
          if (!result.from) result = { ...result, rangeUnsupported: true };
          else if (result.from !== range.from || result.to !== range.to) result = { ...result, rangeAdjusted: true };
        }
        if (!result.error) {
          pageCache[cacheKey] = { t: Date.now(), v: result };
        }
        setPageRes(result);
        setPageBusy(false);
        // 진행 중인 달은 전월 같은 날짜까지와 비교한다 (2026-11-19 사용자 결정) — 전월 조회를 한 번 더 받아 일별 값을 같은 날짜까지 더한다
        const base = result;
        if (base.error) return;
        const apply = (prevSame: PrevSame | null) => {
          if (cancelled || !prevSame) return;
          const next = { ...base, prevSame };
          pageCache[cacheKey] = { t: Date.now(), v: next };
          setPageRes(next);
        };
        if (prevRangeP && !base.rangeUnsupported && !base.rangeAdjusted) {
          // 일·기간은 비교 구간(전월 같은 날짜, 31일 넘으면 직전 기간)과 비교한다 (다른 메뉴의 일·기간 비교와 같은 규칙)
          prevRangeP.then(apply);
        } else if (base.partial && base.daily?.length) {
          const day = lastCollectedDay({ daily: base.daily });
          // 월 단위로 답했으면 수집기가 고른 달(base.month) 기준으로 비교한다
          (prevMonthP ?? fetchPrevMonth(liveUrl, base.month || pageM, pageQ)).then((prev) => apply(prev && prevSameOf(prev, day)));
        } else if (!range && !base.partial && base.month) {
          // 마감된 달 — 처음 들어온 방문·방문자당 체류는 월별 값(monthly)에 없어 전월 조회를 받아 비교한다 (마감된 달이라 수집기가 1시간 캐시)
          fetchPrevMonth(liveUrl, base.month, pageQ).then((prev) => apply(prev && wholePrevOf(prev)));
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
    // range 는 rangeKey 로 본다 (같은 기간을 새 객체로 받아도 다시 조회하지 않게)
  }, [pageQ, pageM, liveUrl, rangeKey]);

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
