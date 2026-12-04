import { useCallback, useMemo, useState } from 'react';
import type { DashboardPayload, GodomallQuotes, GodomallSignups, MonthData, NamesMap, SiteId, SiteVisitors } from '../types/analytics';
import { analyticsWebappUrl, ANALYTICS_SITES } from '../config';
import { mergeSignups } from '../utils/metrics';
import { wrongSite } from '../utils/site';
import { fetchWebapp } from '../lib/webapp';
import { useVisiblePolling } from '../../hooks/useVisiblePolling';

const CURRENT_MONTH_POLL_MS = 300_000; // 5 minutes

/** 그 사이트의 공개 값(제목·주소·수집 시작 달·이름표, analytics/config) — 실적(월별 값·견적·가입)은 들어 있지 않다 */
export function baseData(site: SiteId): DashboardPayload {
  const cfg = ANALYTICS_SITES[site];
  return {
    site,
    names: cfg.names,
    godoSignups: null,
    godoQuotes: null,
    title: cfg.title,
    siteUrl: cfg.siteUrl,
    startMonth: cfg.startMonth,
    internal: cfg.internal,
    meta: { updated: null },
    months: {},
    liveUrl: analyticsWebappUrl(site),
  };
}

// 수집기가 쇼핑몰 공통 창(장바구니·찜)이나 숨은 제목을 이름으로 잘못 읽어 둔 값 — 덮지 않는다 (수집기 NAME_NOT_TITLE_ 와 같은 목록)
const NOT_A_NAME = /^(장바구니 담기|찜 리스트 담기|상품 목록|상품 리스트)$/;

/** 이름표 합치기 — 처음 값(config) 위에 웹앱이 새로 읽어 둔 이름을 덮는다. 빈 이름('')·공통 창 제목은 덮지 않는다 */
function mergeNames(base: NamesMap, fresh?: NamesMap | null): NamesMap {
  if (!fresh) return base;
  const out: NamesMap = {};
  for (const k of ['goods', 'categories', 'boards'] as const) {
    const add = Object.fromEntries(Object.entries(fresh[k] || {}).filter(([, v]) => !!v && !NOT_A_NAME.test(v)));
    out[k] = { ...(base[k] || {}), ...add };
  }
  return out;
}

/** 수집기 웹앱 전체 응답 (기본 모드) */
interface WebappStore {
  error?: string;
  site?: string;
  updated?: string;
  errors?: string[];
  months?: Record<string, MonthData>;
  godoQuotes?: GodomallQuotes | null;
  godoSignups?: GodomallSignups | null;
  /** 수집기가 쇼핑몰에서 읽어 둔 이름표 (웹앱이 이름표를 주기 시작한 뒤부터, collectors/analytics/apps-script updateNames) */
  names?: NamesMap | null;
  /** zbyhp·cadkorea 방문자 (2026-12-03 부터 웹앱이 줌) */
  siteVisitors?: SiteVisitors | null;
}

/** 5분마다 받는 당월·전월 방문자를 받아 둔 값 위에 덮는다 (사이트·달 단위) */
function mergeSiteVisitors(prev: SiteVisitors | null | undefined, fresh: SiteVisitors): SiteVisitors {
  const out: SiteVisitors = { ...(prev || {}) };
  for (const [site, months] of Object.entries(fresh)) out[site] = { ...(out[site] || {}), ...months };
  return out;
}

/** 화면이 그릴 달만 남긴다 — 온코어는 수집 시작 달 이후 세션이 있고 pages 가 있는 달만 (처음 받을 때·주기적으로 다시 받을 때 같게) */
function siteMonths(site: SiteId | undefined, startMonth: string | undefined, months: Record<string, MonthData>): Record<string, MonthData> {
  if (site !== 'oncore') return months;
  const from = startMonth || '0000-00';
  return Object.fromEntries(Object.entries(months).filter(([m, v]) => m >= from && v.total?.sessions > 0 && !(v as { empty?: boolean }).empty && v.pages));
}

/**
 * 그 사이트의 대시보드 데이터를 받는다 — 수집기 웹앱에서 전체 달을 받는다 (로그인 없이 공개, 예전에는 빌드가 화면에 심었다).
 * 온코어는 수집 시작 달(startMonth) 이후 세션이 있고 화면이 그릴 수 있는 형식(pages 있음)인 달만 남긴다 (예전 collect.mjs 기준 그대로).
 */
export async function loadSitePayload(site: SiteId): Promise<{ data?: DashboardPayload; error?: string }> {
  const base = baseData(site);
  if (!base.liveUrl) return { error: 'no_webapp' };
  try {
    const store = await fetchWebapp<WebappStore>(base.liveUrl, '');
    if (store.error) return { error: store.error };
    if (!store.months || wrongSite(base.liveUrl, store)) return { error: 'bad_payload' };
    const months = siteMonths(site, base.startMonth, store.months);
    const signups = store.godoSignups ?? null;
    return {
      data: {
        ...base,
        names: mergeNames(base.names, store.names),
        months,
        meta: { updated: store.updated || null, failed: (store.errors || []).length },
        godoQuotes: site === 'itket' ? store.godoQuotes ?? null : null,
        siteVisitors: site === 'itket' ? store.siteVisitors ?? null : null,
        godoSignups: site === 'itket' ? signups : null,
        godoSignupsFloor: site === 'itket' ? signups : null,
      },
    };
  } catch {
    return { error: 'network' };
  }
}

/** 받은 대시보드 데이터(initial)로 화면을 그리고, 당월·전월 값은 5분마다 웹앱에서 새로 받는다 */
export function useDashboardData(initial: DashboardPayload) {
  const [data, setData] = useState<DashboardPayload>(initial);
  const godoQuotesLoading = false;

  const keys = useMemo(() => Object.keys(data.months).sort(), [data.months]);
  const years = useMemo(
    () => [...new Set(keys.map((k) => k.slice(0, 4)))],
    [keys],
  );
  const latestKey = keys[keys.length - 1] || '';

  const pollCur = useCallback(async () => {
    if (!data.liveUrl || document.visibilityState === 'hidden') return;
    try {
      const payload = await fetchWebapp<{
        months?: Record<string, MonthData>;
        updated?: string;
        godoQuotes?: GodomallQuotes | null;
        godoSignups?: GodomallSignups | null;
        siteVisitors?: SiteVisitors | null;
      }>(data.liveUrl, 'mode=cur');
      if (!payload.months || wrongSite(data.liveUrl, payload)) {
        return;
      }

      setData((prev) => {
        let changed = false;
        const nextMonths = { ...prev.months };
        for (const [k, monthVal] of Object.entries(siteMonths(prev.site, prev.startMonth, payload.months!))) {
          const old = nextMonths[k];
          if (!old || old.updated !== monthVal.updated) {
            nextMonths[k] = monthVal;
            changed = true;
          }
        }
        const nextUpdated =
          payload.updated && payload.updated !== prev.meta.updated
            ? payload.updated
            : prev.meta.updated;
        if (nextUpdated !== prev.meta.updated) changed = true;
        const nextGodoQuotes =
          'godoQuotes' in payload ? (payload.godoQuotes ?? null) : prev.godoQuotes;
        if (nextGodoQuotes !== prev.godoQuotes) changed = true;
        // 가입 실데이터(고도몰 DB 일별) — 조회 실패(null)면 빌드 스냅샷(월 합계)을 그대로 둔다
        const nextGodoSignups = payload.godoSignups ? mergeSignups(payload.godoSignups, prev.godoSignupsFloor) : prev.godoSignups;
        if (nextGodoSignups !== prev.godoSignups) changed = true;
        // 다른 쇼핑몰 방문자 — 아이티켓 화면만, 새 값이 있으면 달 단위로 덮는다
        const nextSiteVisitors =
          prev.site !== 'oncore' && payload.siteVisitors ? mergeSiteVisitors(prev.siteVisitors, payload.siteVisitors) : prev.siteVisitors;
        if (nextSiteVisitors !== prev.siteVisitors) changed = true;
        if (!changed) return prev;
        return {
          ...prev,
          months: nextMonths,
          meta: { ...prev.meta, updated: nextUpdated },
          godoQuotes: nextGodoQuotes,
          godoSignups: nextGodoSignups,
          siteVisitors: nextSiteVisitors,
        };
      });
    } catch {
      // Ignore transient network errors during background polling
    }
  }, [data.liveUrl]);

  // 이번 달 값은 주기적으로 다시 받는다 — 숨겨 둔 탭에서는 쉬고, 돌아오면 바로 받는다
  useVisiblePolling(() => void pollCur(), CURRENT_MONTH_POLL_MS, { enabled: !!data.liveUrl, immediate: true });

  return { data, keys, years, latestKey, godoQuotesLoading };
}
