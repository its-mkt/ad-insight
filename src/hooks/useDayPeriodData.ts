import { useEffect, useMemo, useRef, useState } from 'react';
import type { DashboardData, SiteId, SpendDailyRow, ViewId } from '../types/dashboard';
import { THIS_M } from '../utils/format';
import { fetchDailyHist } from './useDashboardData';
import { dayPeriodOf, lastDataDay, lastYearDay, lastYearRange, monthToDateCompareOf, monthsOfRange, type DayRange } from '../utils/dayRange';
import { applyDayRange, dailyMonthsToLoad, rangeCovered, withDailyHist, withPrevSamePeriod } from '../utils/dayData';

/** 일별 자료로 다시 계산하는 화면 — 진행 중인 달을 전월 동기간과 비교하고, 일·기간을 고르면 일별 자료를 받는 동안 스켈레톤 (구매·기기·설문·유입 · 전환은 월 단위이거나 따로 받는다) */
const DAY_DATA_VIEWS: ViewId[] = ['overview', 'ads', 'cat-efficiency', 'keywords', 'quotes', 'search'];

interface DayPeriodOptions {
  /** 비로그인 자르기까지 거친 대시보드 자료 */
  baseData: DashboardData;
  /** 사이트 — 바뀌면 받아 둔 일별 과거분을 버린다 */
  site: SiteId;
  currentView: ViewId;
  /** 고른 일·기간 (없으면 월 단위) */
  searchDay: DayRange | null;
  /** 기간 선택 '전체' */
  allPeriod: boolean;
  /** 연도 합계 */
  yearTotal: boolean;
  /** 화면에 넘기는 기준월 */
  viewMonth: string;
}

/**
 * 일·기간 선택과 진행 중인 달의 전월 동기간 비교에 쓰는 자료 (App 에서 옮김, 2026-12-04).
 * 고른 기간·비교 구간이 최근 일별 광고비보다 앞서면 그 달들의 일별 광고비를 더 받아 합친다.
 * viewData 는 화면에 줄 자료, fullData 는 일·기간·동기간을 적용하기 전 값 (일별 과거분은 합친 것)
 */
export function useDayPeriodData({ baseData, site, currentView, searchDay, allPeriod, yearTotal, viewMonth }: DayPeriodOptions) {
  // 일·기간 — 일별 광고비 구간 안이면 그 기간의 광고비·견적으로 다시 모은 자료를 화면에 준다 (구간 밖이면 월 단위)
  // 최근 구간보다 앞선 날짜를 고르면 그 달의 일별 광고비를 추가로 받아 합친다
  const [dailyHist, setDailyHist] = useState<{ rows: SpendDailyRow[]; months: string[] }>({ rows: [], months: [] });
  const [dailyLoading, setDailyLoading] = useState(false);
  const dailyFailed = useRef(new Set<string>());
  const fullData = useMemo(() => withDailyHist(baseData, dailyHist.rows, dailyHist.months), [baseData, dailyHist]);
  // 사이트가 바뀌면 받아 둔 일별 과거분도 버린다
  useEffect(() => {
    setDailyHist({ rows: [], months: [] });
    dailyFailed.current.clear();
  }, [site]);
  // 진행 중인 달 보기 — 당월 1일~마지막 자료 날짜를 전월 같은 날짜와 비교한다 (2026-11-19 사용자 요청, 전월 전체와 비교하면 늘 하락으로 보임).
  // 마지막 자료 날짜는 일별 광고비·견적 중 늦은 날 (뷰어는 화면이 어제까지로 잘라 둔 값이라(App clipForGuest) 저절로 어제가 된다)
  const mtdTo = useMemo(() => {
    if (searchDay || allPeriod || yearTotal || viewMonth !== THIS_M || !DAY_DATA_VIEWS.includes(currentView)) return null;
    return lastDataDay(fullData.spendDaily, fullData.quotesRaw, THIS_M) || null;
  }, [searchDay, allPeriod, yearTotal, viewMonth, currentView, fullData]);
  const mtdPrevRange = useMemo(() => (mtdTo ? monthToDateCompareOf(mtdTo).prevRange : null), [mtdTo]);
  // 연도 합계에 진행 중인 달이 들어 있으면 작년 같은 달도 1일~같은 날짜까지만 센다 (2026-12-03 사용자 결정 — 작년 달 전체와 비교하면 늘 하락으로 보임).
  // 전월 동기간과 같은 방식으로 작년 그 달 자리만 그 구간 값으로 바꾼다. 일별 광고비가 그 구간을 덮지 못하면 전년 비교를 숨긴다(noYearCompare)
  // — 작년 그 달 전체와 비교하면 늘 하락으로 보이므로 자를 수 없으면 비교하지 않는다 (2026-12-04 사용자 결정)
  const ytdPrevRange = useMemo((): DayRange | null => {
    if (searchDay || allPeriod || !yearTotal || viewMonth !== THIS_M || !DAY_DATA_VIEWS.includes(currentView)) return null;
    const to = lastDataDay(fullData.spendDaily, fullData.quotesRaw, THIS_M);
    return to ? { from: `${lastYearDay(to).slice(0, 7)}-01`, to: lastYearDay(to) } : null;
  }, [searchDay, allPeriod, yearTotal, viewMonth, currentView, fullData]);
  const samePeriodRange = mtdPrevRange ?? ytdPrevRange;
  // 매체 광고비 월별 집행 상세의 전년 동기간 — 고른 일·기간 또는 당월 1일~마지막 자료 날짜를 작년 같은 날짜로 (2026-12-07). 일별 과거분이 있는 달만 받는다
  const lyRange = useMemo((): DayRange | null => {
    if (currentView !== 'ads') return null;
    const cur = searchDay ?? (mtdTo ? { from: `${mtdTo.slice(0, 7)}-01`, to: mtdTo } : null);
    return cur ? lastYearRange(cur) : null;
  }, [currentView, searchDay, mtdTo]);
  useEffect(() => {
    const range = searchDay ?? samePeriodRange;
    const lyMonths = lyRange ? dailyMonthsToLoad(fullData, lyRange).filter((m) => monthsOfRange(lyRange).includes(m)) : [];
    const need = [...new Set([...(range ? dailyMonthsToLoad(fullData, range) : []), ...lyMonths])].filter((m) => !dailyFailed.current.has(m)).slice(0, 48);
    if (!need.length) {
      setDailyLoading(false);
      return;
    }
    let alive = true;
    setDailyLoading(true);
    fetchDailyHist(need, site)
      .then((rows) => {
        if (alive) setDailyHist((p) => ({ rows: [...p.rows, ...rows], months: [...p.months, ...need] }));
      })
      .catch((err) => {
        console.warn('일별 과거분 불러오기 실패', err);
        // 사이트를 바꾼 뒤 늦게 실패한 이전 사이트 요청은 새 사이트의 그 달 받기를 막지 않게 버린다
        if (!alive) return;
        need.forEach((m) => dailyFailed.current.add(m));
        setDailyLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [searchDay, samePeriodRange, lyRange, fullData]);
  const dayCovered = !!searchDay && rangeCovered(fullData, searchDay);
  // 고른 일·기간에 아직 받을 일별 자료가 남았는지(일별 자료 화면만) — 그리는 시점에 바로 따져 받기를 시작하기 전 한 번 그려지는 순간에도 맞게 (받기에 실패한 달은 달 전체 값으로 보여 주므로 뺀다)
  const dayPending = !!searchDay && DAY_DATA_VIEWS.includes(currentView) && !dayCovered && dailyMonthsToLoad(fullData, searchDay).some((m) => !dailyFailed.current.has(m));
  // 진행 중인 달은 전월 동기간(전월 1일~같은 날짜)과 비교한다 — 전달 자리만 그 구간 값으로 바꾸고, 추이 그래프는 월 합계(monthly)로 그린다
  const mtdData = useMemo(() => (samePeriodRange ? withPrevSamePeriod(fullData, samePeriodRange) : null), [fullData, samePeriodRange]);
  const mtdCompare = useMemo(() => (mtdData && mtdTo ? monthToDateCompareOf(mtdTo) : undefined), [mtdData, mtdTo]);
  const viewData = useMemo(
    () => (searchDay && currentView !== 'admin' && currentView !== 'data' ? applyDayRange(fullData, searchDay, { quotes: currentView !== 'search' }) : mtdData ?? baseData),
    [baseData, fullData, searchDay, currentView, mtdData]
  );
  const period = useMemo(() => (searchDay && dayCovered ? dayPeriodOf(searchDay) : undefined), [searchDay, dayCovered]);
  // 연도 합계의 진행 중인 달을 작년 같은 날짜까지로 자르지 못했다 (일별 자료를 받는 중이거나 그 구간 일별 자료가 없음) — 화면은 전년 비교를 숨긴다
  const noYearCompare = !!ytdPrevRange && !mtdData;

  return { fullData, dailyLoading, dayCovered, dayPending, mtdData, mtdCompare, viewData, period, noYearCompare };
}
