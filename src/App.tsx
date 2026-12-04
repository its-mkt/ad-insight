import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import type { SiteId, ViewId } from './types/dashboard';
import { VALID_VIEWS, VIEW_TITLES } from './utils/constants';
import { normalizeRoutePath, parseRoute, routePath, SITES } from './utils/route';
import { readPeriodQuery, withPeriodQuery } from './utils/periodQuery';
import { prevM, THIS_M, THIS_Y } from './utils/format';
import { fetchDailyHist, siteConnected, useDashboardData } from './hooks/useDashboardData';
import { useCellOverflowTitle } from './hooks/useCellOverflowTitle';
import { Sidebar } from './components/Layout/Sidebar';
import { Header } from './components/Layout/Header';
import { AppShell, TipHost, useSearchHotkey } from '@its-mkt/its-ui';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { Notice } from './components/common/Notice';
import { agoText, sourceDelays } from './utils/freshness';
import { PeriodNav } from './components/common/PeriodNav';
import { lastMonthOfYear, TOTAL_PERIOD_VIEWS } from './utils/allPeriod';

/** 진행 중인 달을 전월 동기간과 비교하는 화면 (광고비·견적 증감을 보여 주는 화면) */
const MTD_COMPARE_VIEWS = ['overview', 'ads', 'cat-efficiency', 'keywords', 'quotes', 'search'];
import { categoryOfQuery, usageSearchTerm, type SearchTab } from './utils/search';
import { addRecentSearch, clearRecentSearches, loadFavoriteSearches, sameSearch, toggleFavoriteSearch } from './utils/recentSearches';
import { Star } from 'lucide-react';
import { SkeletonView } from './components/common/SkeletonView';
import { OverviewView } from './views/OverviewView';
import { AdsView } from './views/AdsView';
import { CatEfficiencyView } from './views/CatEfficiencyView';
import { KeywordsView } from './views/KeywordsView';
import { QuotesView } from './views/QuotesView';
import { PurchasesView } from './views/PurchasesView';
import { SurveyView } from './views/SurveyView';
import { DevicesView } from './views/DevicesView';
import { OncoreView } from './views/OncoreView';
import { SearchView } from './views/SearchView';
import { DataView } from './views/DataView';
import { AdminView } from './views/AdminView';
import { UsageView } from './views/UsageView';
import { MembersView } from './views/MembersView';
import { applyThemeMode, getThemeMode, type ThemeMode } from './utils/theme';
import { trackCategoryOpen, trackPageview, trackSearch } from './lib/usage';
import { LoginModal } from './components/Layout/LoginModal';
import { ToastHost } from './components/common/Toast';
import { SearchDialog } from './components/Layout/SearchDialog';
import { isPermissionView, VIEW_PERMISSION } from './lib/permissions';
import { useAuth } from './context/AuthContext';
import { openPreviewLogin, usePreviewMode } from './context/PreviewModeContext';
import { dayPeriodOf, lastDataDay, lastYearDay, monthToDateCompareOf, rangeDays, rangeLabel, sameRangeLastMonth, type DayRange } from './utils/dayRange';
import { applyDayRange, dailyMonthsToLoad, rangeCovered, withDailyHist, withPrevSamePeriod } from './utils/dayData';
import type { SpendDailyRow } from './types/dashboard';
import { clipForGuest, guestLastDay, todayKey } from './utils/guestCutoff';
import { setSalesCutoff } from './data/godomallOrders';
import { AiInsightContext } from './lib/aiInsight';
import { CategoryHierarchyContext, categoryHierarchyOf } from './utils/categoryHierarchy';

/** 기간 선택 안내문의 비교 구간 — 말일을 맞춰 일수가 줄면 일수도 붙인다 */
const cmpRangeText = (r: DayRange): string => {
  const prev = sameRangeLastMonth(r);
  return `${rangeLabel(prev)}${rangeDays(prev) !== rangeDays(r) ? ` · ${rangeDays(prev)}일` : ''}`;
};

/** 화면별 통계(GA4) — 처음 열 때만 받는다 (예전 analytics 대시보드 코드라 첫 화면 묶음을 키우지 않게) */
const AnalyticsView = lazy(() => import('./views/AnalyticsView').then((m) => ({ default: m.AnalyticsView })));
// 내보내기 창(시트 계산 포함)은 버튼을 눌러야 쓰므로 첫 화면 번들에서 뺀다
const AdExportDialog = lazy(() => import('./components/Layout/AdExportDialog').then((m) => ({ default: m.AdExportDialog })));

/** 브라우저 탭 제목 뒤에 붙는 서비스 이름 */
const APP_TITLE = '아이티스 광고 인사이트';

/** 헤더 엑셀 내보내기 버튼을 두는 화면 (광고비·견적 대시보드) */
const EXPORT_VIEWS: ViewId[] = ['overview', 'ads', 'cat-efficiency', 'keywords', 'quotes', 'purchases', 'devices', 'analytics', 'search'];

export const App: React.FC = () => {
  // 사이드바에서 고른 사이트 — 주소 경로 앞부분(/itket·/oncore/…)이 기준이라 링크를 공유해도 같은 사이트로 열린다
  const [site, setSite] = useState<SiteId>(() => parseRoute().site);
  const { data, categoryMap, status, isSyncing, syncFailed, fresh, load, updateQuotesRaw, updateQuotesSites } = useDashboardData(site);
  const [currentView, setCurrentView] = useState<ViewId>(() => parseRoute().view);
  const [searchQuery, setSearchQuery] = useState(() => parseRoute().query);
  const [searchTab, setSearchTab] = useState<SearchTab | undefined>();
  const [searchOpen, setSearchOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const { isLoggedIn, can, canView, loading: authLoading } = useAuth();
  const [loginOpen, setLoginOpen] = useState(false);
  // 로그인 전 미리보기(예시 데이터) — 로그인·검색 버튼은 접속 화면의 로그인·회원가입 창을 연다 (검색 창은 예시 숫자를 가리지 못해 열지 않는다)
  const preview = usePreviewMode();
  const openLogin = preview ? openPreviewLogin : () => setLoginOpen(true);
  const wasLoggedIn = useRef(false);
  const [favorites, setFavorites] = useState<string[]>([]);
  // 로그인 상태마다 목록이 따로라 바뀌면 다시 읽는다
  // 즐겨찾기·최근 검색어는 사이트마다 따로 둔다
  useEffect(() => setFavorites(loadFavoriteSearches(isLoggedIn, site)), [isLoggedIn, site]);
  const toggleFavorite = (query: string) => setFavorites(toggleFavoriteSearch(query, isLoggedIn, site));
  const queryIsFavorite = favorites.some((q) => sameSearch(q, searchQuery));
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [themeMode, setThemeMode] = useState<ThemeMode>(getThemeMode);
  // 처음 열 때 사이트가 없는 주소('/', 예전 '#quotes'·'#itket/quotes')는 같은 화면의 경로 주소로 바꿔 둔다
  useEffect(() => {
    normalizeRoutePath();
  }, []);
  // 사이트를 바꿔도 보던 화면은 그대로 두고 주소 앞부분만 바꾼다 (뒤로 가기로 돌아갈 수 있게 기록을 남긴다)
  const changeSite = (next: SiteId) => {
    if (next === site) return;
    setSite(next);
    // 화면별 통계는 보던 탭(?tab=…)도 그대로 둔다
    window.history.pushState(null, '', routePath(next, currentView, currentView === 'analytics' ? parseRoute().query : searchQuery));
  };
  // 등급별로 여는 설정·운영 화면 (데이터 연결·견적 원본 관리·계정 관리·이용 현황) — 권한 표는 lib/permissions
  const loginOnlyView = isPermissionView(currentView);
  const canOpenView = !isPermissionView(currentView) || can(VIEW_PERMISSION[currentView]);
  // 수집기 웹앱이 아직 연결되지 않은 사이트는 데이터 화면 대신 안내만 보여 준다 (데이터 연결·어드민·이용 현황은 사이트와 상관없다)
  // 화면별 통계는 광고 수집기와 따로 GA4 수집기 웹앱에서 받으므로 이 안내와 상관없다
  const analyticsView = currentView === 'analytics';
  const oncorePending = site === 'oncore' && !siteConnected(site) && !loginOnlyView && !analyticsView;

  // 캐시가 없어 보여 줄 데이터가 하나도 없는 첫 동기화 동안만 스켈레톤 (캐시가 있으면 이전 데이터를 그대로 보여 준다)
  const hasData = data.spend.length > 0 || data.quotes.length > 0;
  // 데이터 연결 화면은 연결 설정을 봐야 하므로 스켈레톤 없이 바로 보여 준다
  // 로그인하지 않으면 진행 중인 달은 어제까지만 보여 준다 — 매체마다 수집 시각이 달라 생기는 오늘 값의 시간차를 오해하지 않게 (사용자 요청 2026-11-11)
  const guest = !isLoggedIn;
  const guestClip = useMemo(() => {
    setSalesCutoff(guest ? guestLastDay() : '');
    return guest ? clipForGuest(data) : null;
  }, [data, guest]);
  const baseData = guestClip ? guestClip.data : data;
  const isLoading = !hasData && (status === 'init' || isSyncing) && !loginOnlyView && !analyticsView;
  // 데이터 화면을 그릴 수 있는 상태 (첫 동기화 스켈레톤·온코어 연결 전 안내가 아닐 때)
  const viewReady = !isLoading && !oncorePending;

  const allMonths = useMemo(() => {
    return [
      ...new Set([
        ...(baseData.spend || []).map((r) => r.month),
        ...(baseData.quotes || []).map((r) => r.month),
      ]),
    ]
      .filter(Boolean)
      .sort();
  }, [baseData.spend, baseData.quotes]);

  const maxAvailableMonth = useMemo(() => {
    return (
      allMonths.filter((m) => m <= THIS_M).pop() ||
      allMonths[allMonths.length - 1] ||
      THIS_M
    );
  }, [allMonths]);

  // 기준월 선택에서 데이터가 없는 이른 달(예: 2021년 1~11월)은 고를 수 없게 한다
  const minAvailableMonth = useMemo(
    () => allMonths.find((m) => /^\d{4}-\d{2}$/.test(m)) || maxAvailableMonth,
    [allMonths, maxAvailableMonth]
  );

  const availableYears = useMemo(() => {
    const yrs = [...new Set(allMonths.map((m) => m.slice(0, 4)))].sort((a, b) =>
      b.localeCompare(a)
    );
    if (!yrs.includes(String(THIS_Y))) {
      yrs.unshift(String(THIS_Y));
    }
    return yrs.length > 0 ? yrs : [String(THIS_Y)];
  }, [allMonths]);

  // 처음 기간은 주소의 기간 매개변수(m·yt·all·from·to)를 따른다 — 새로고침·공유한 링크도 같은 기간으로 연다 (2026-12-03)
  const [initialPeriod] = useState(() => readPeriodQuery(window.location.search));
  const [selectedYear, setSelectedYear] = useState<string>(() => initialPeriod.month?.slice(0, 4) ?? String(THIS_Y));
  const [selectedMonth, setSelectedMonth] = useState<string>(() => initialPeriod.month ?? THIS_M);
  // 기간 선택의 '전체' — 지원하는 화면에서만 켜지고, 달을 고르면 풀린다. 고른 달은 그대로 남겨 다른 화면에서 쓴다
  const [allPeriodOn, setAllPeriodOn] = useState(() => !!initialPeriod.all);
  // 검색 결과도 전체·연도 합계를 고를 수 있다
  const supportsTotal = TOTAL_PERIOD_VIEWS.includes(currentView) || currentView === 'search';
  // 화면별 통계는 연도 합계(연간 요약)만 쓴다 — 전 기간 합계는 없다
  const supportsYearTotal = supportsTotal || currentView === 'analytics';
  const allPeriod = allPeriodOn && supportsTotal;
  // 월 선택의 '전체' — 선택 연도의 1월~최신 달 합계. 화면에는 그 마지막 달을 기준월로 넘긴다
  const [yearTotalOn, setYearTotalOn] = useState(() => !!initialPeriod.year);
  const yearTotal = yearTotalOn && supportsYearTotal && !allPeriod;
  const viewMonth = yearTotal ? lastMonthOfYear(selectedMonth, maxAvailableMonth) : selectedMonth;
  // 기간 선택은 모든 화면·검색 결과가 함께 쓴다 — 검색하거나 메뉴를 옮겨도 고른 기간이 그대로 남는다 (사용자 요청 2026-11-11)
  const isSearchView = currentView === 'search';
  // 일·기간 선택 — 켜져 있으면 월 선택보다 우선한다 (견적은 날짜 그대로, 광고는 걸친 달 전체). 월·연도·전체를 고르면 풀린다
  const [searchDay, setSearchDay] = useState<DayRange | null>(() => initialPeriod.range ?? null);
  // 고른 기간을 주소 끝에 남긴다 (기록은 늘리지 않고 지금 주소만 바꾼다). 메뉴·사이트·검색어가 바뀌어 주소가 새로 써지면 다시 붙인다
  useEffect(() => {
    const { pathname, search, hash } = window.location;
    const next = withPeriodQuery(search, { month: selectedMonth !== THIS_M ? selectedMonth : undefined, year: yearTotalOn, all: allPeriodOn, range: searchDay });
    if (next !== search) window.history.replaceState(window.history.state, '', pathname + next + hash);
  }, [selectedMonth, yearTotalOn, allPeriodOn, searchDay, currentView, site, searchQuery]);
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
  // 마지막 자료 날짜는 일별 광고비·견적 중 늦은 날 (뷰어는 웹앱이 어제까지만 보내므로 저절로 어제가 된다)
  const mtdTo = useMemo(() => {
    if (searchDay || allPeriod || yearTotal || viewMonth !== THIS_M || !MTD_COMPARE_VIEWS.includes(currentView)) return null;
    return lastDataDay(fullData.spendDaily, fullData.quotesRaw, THIS_M) || null;
  }, [searchDay, allPeriod, yearTotal, viewMonth, currentView, fullData]);
  const mtdPrevRange = useMemo(() => (mtdTo ? monthToDateCompareOf(mtdTo).prevRange : null), [mtdTo]);
  // 연도 합계에 진행 중인 달이 들어 있으면 작년 같은 달도 1일~같은 날짜까지만 센다 (2026-12-03 사용자 결정 — 작년 달 전체와 비교하면 늘 하락으로 보임).
  // 전월 동기간과 같은 방식으로 작년 그 달 자리만 그 구간 값으로 바꾼다. 일별 광고비가 그 구간을 덮지 못하면 예전처럼 달 전체끼리 비교한다
  const ytdPrevRange = useMemo((): DayRange | null => {
    if (searchDay || allPeriod || !yearTotal || viewMonth !== THIS_M || !MTD_COMPARE_VIEWS.includes(currentView)) return null;
    const to = lastDataDay(fullData.spendDaily, fullData.quotesRaw, THIS_M);
    return to ? { from: `${lastYearDay(to).slice(0, 7)}-01`, to: lastYearDay(to) } : null;
  }, [searchDay, allPeriod, yearTotal, viewMonth, currentView, fullData]);
  const samePeriodRange = mtdPrevRange ?? ytdPrevRange;
  useEffect(() => {
    const range = searchDay ?? samePeriodRange;
    const need = range ? dailyMonthsToLoad(fullData, range).filter((m) => !dailyFailed.current.has(m)).slice(0, 48) : [];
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
        need.forEach((m) => dailyFailed.current.add(m));
        if (alive) setDailyLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [searchDay, samePeriodRange, fullData]);
  const dayCovered = !!searchDay && rangeCovered(fullData, searchDay);
  // 진행 중인 달은 전월 동기간(전월 1일~같은 날짜)과 비교한다 — 전달 자리만 그 구간 값으로 바꾸고, 추이 그래프는 월 합계(monthly)로 그린다
  const mtdData = useMemo(() => (samePeriodRange ? withPrevSamePeriod(fullData, samePeriodRange) : null), [fullData, samePeriodRange]);
  const mtdCompare = useMemo(() => (mtdData && mtdTo ? monthToDateCompareOf(mtdTo) : undefined), [mtdData, mtdTo]);
  const viewData = useMemo(
    () => (searchDay && currentView !== 'admin' && currentView !== 'data' ? applyDayRange(fullData, searchDay, { quotes: currentView !== 'search' }) : mtdData ?? baseData),
    [baseData, fullData, searchDay, currentView, mtdData]
  );
  const period = useMemo(() => (searchDay && dayCovered ? dayPeriodOf(searchDay) : undefined), [searchDay, dayCovered]);

  useEffect(() => {
    if (maxAvailableMonth) {
      setSelectedYear((prev) => prev || maxAvailableMonth.slice(0, 4));
      setSelectedMonth((prev) => prev || maxAvailableMonth);
    }
  }, [maxAvailableMonth]);
  // 고른 달이 볼 수 있는 마지막 달보다 뒤면 (비로그인 매월 1일 등) 마지막 달로 옮긴다.
  // 오래된 캐시를 먼저 보여 주는 동안 옮기면 최신 자료가 와도 지난달에 머물므로, 동기화가 끝난 뒤에만 옮긴다
  useEffect(() => {
    if (!isSyncing && status === 'live' && maxAvailableMonth && selectedMonth > maxAvailableMonth) {
      setSelectedYear(maxAvailableMonth.slice(0, 4));
      setSelectedMonth(maxAvailableMonth);
    }
  }, [isSyncing, status, maxAvailableMonth, selectedMonth]);

  // 비로그인 — 진행 중인 달은 어제까지만 보여 준다. 구매·기기의 월 보기는 어제까지 다시 센 값을 보여 주고(guestCutDay),
  // 연도 합계·전체 기간은 달 합계끼리 더하므로 지난달까지만 센다
  const guestCutDay = guest ? guestLastDay() : undefined;
  // 헤더 엑셀 내보내기 — 대시보드 화면에서만 (설정·운영 화면과 로그인 전 미리보기는 두지 않는다). 집계 숫자뿐이라 열람 등급이면 모두 받는다
  const canExport = canView && !preview && hasData && EXPORT_VIEWS.includes(currentView);
  // 수집 지연 — 매시간 수집이 몇 시간째 멈춘 매체를 대시보드·데이터 연결 화면 위에 알린다 (화면별 통계는 GA4 라 이 수집과 무관해 뺀다)
  // 실데이터를 받은 뒤에만 판단한다 — 저장해 둔 지난 응답으로 먼저 그리는 동안은 그 응답의 수집 시각이 오래돼 보여 잘못 알린다
  const syncDelays =
    canView && !preview && status === 'live' && fresh && ((EXPORT_VIEWS.includes(currentView) && currentView !== 'analytics') || currentView === 'data') ? sourceDelays(data.sources) : [];
  const guestUntil = guest ? prevM(THIS_M) : undefined;
  const monthlyOnlyView = currentView === 'keywords' || currentView === 'purchases' || currentView === 'devices';
  // 연도 합계는 지난달이 같은 해일 때만 지난달까지로 줄여 보여 준다 (1월이면 1월 1일~어제)
  const guestYearMonth = guestUntil && yearTotal && viewMonth === THIS_M && guestUntil.slice(0, 4) === THIS_M.slice(0, 4) ? guestUntil : undefined;
  const monthlyViewMonth = currentView !== 'keywords' && guestYearMonth ? guestYearMonth : viewMonth;
  // 일·기간, '전체', 연도 합계 선택을 모두 푼다 (달을 고르거나 기간을 되돌릴 때)
  const clearPeriodModes = () => {
    setSearchDay(null);
    setAllPeriodOn(false);
    setYearTotalOn(false);
  };
  const guestNote = (() => {
    if (!guestClip?.range || oncorePending) return undefined;
    if (!(allPeriod || viewMonth === THIS_M)) return undefined;
    const to = guestClip.range.to;
    const m = +to.slice(5, 7);
    const dropped = guestClip.droppedMedia.length ? ` (${guestClip.droppedMedia.join('·')} 당월 금액 제외)` : '';
    const until = `${m}월은 ${+to.slice(8, 10)}일(어제)까지 반영`;
    // 키워드는 네이버만 어제까지로 수집되고, 구글 키워드·소재 성과는 달 합계에 오늘 값이 섞여 당월이 빠진다
    // 구매·기기는 어제까지 다시 셀 수 없는 달 합계(GA4·구글 기기별 광고)만 당월이 빠지고, 연도 합계·전체 기간은 지난달까지다
    const head =
      currentView === 'keywords'
        ? `${m}월 키워드는 네이버만 ${+to.slice(8, 10)}일(어제)까지 반영 (구글 키워드·소재 성과는 마감 후 반영)`
        : monthlyOnlyView && (allPeriod || guestYearMonth)
          ? `${m}월은 마감 후 반영`
          : currentView === 'purchases'
            ? `${until} (GA4 유입 값은 마감 후 반영)`
            : currentView === 'devices'
              ? `${until} (GA4 방문·전환과 구글 광고는 마감 후 반영)`
              : `${until}${dropped}`;
    // 데이터는 승인된 계정만 보므로 '로그인 후 확인' 안내는 붙이지 않는다 — 뷰어도 이미 로그인한 상태다 (2026-11-19 사용자 결정)
    return head;
  })();

  // 일·기간 선택 — 기간 선택 바의 달력 (모든 메뉴가 함께 쓴다)
  const selectDayRange = (r: DayRange | null) => {
    setSearchDay(r);
    if (!r) return;
    const month = r.to.slice(0, 7);
    // 광고 데이터는 월 단위라, 종료일이 속한 달을 기준월로 본다
    setAllPeriodOn(false);
    setYearTotalOn(false);
    setSelectedYear(month.slice(0, 4));
    setSelectedMonth(month);
  };

  const selectAllPeriod = () => {
    setSearchDay(null);
    setAllPeriodOn(true);
    setYearTotalOn(false);
  };

  // 휴대폰 서랍 — 바탕·Esc·뒤 화면 스크롤 잠금·넓은 화면으로 바뀌면 닫기는 its-ui AppShell 이 맡는다
  const closeDrawer = () => setDrawerOpen(false);
  // 검색창 단축키 Ctrl·⌘ + K (한글 입력 상태에서도 키 위치로 본다)
  useSearchHotkey(() => setSearchOpen(true));
  useCellOverflowTitle(); // 말줄임으로 잘린 표 칸 — 마우스를 올리면 전체 글자

  const handleNavigate = (view: ViewId) => {
    const target = VALID_VIEWS.includes(view) ? view : 'overview';
    setCurrentView(target);
    closeDrawer();
    document.title = `${VIEW_TITLES[target]} · ${APP_TITLE}`;
    // 기록을 남겨 브라우저 뒤로 가기로 이전 메뉴로 돌아갈 수 있게 한다 (사이트 변경·검색과 같게)
    window.history.pushState(null, '', routePath(site, target));
    window.scrollTo({ top: 0 });
  };

  const goSearch = (
    query: string,
    tab?: SearchTab,
    opts?: { record?: boolean }
  ) => {
    if (opts?.record !== false) addRecentSearch(query, isLoggedIn, site);
    setSearchQuery(query);
    setSearchTab(tab);
    setSearchOpen(false);
    setCurrentView('search');
    closeDrawer();
    window.history.pushState(null, '', routePath(site, 'search', query));
    window.scrollTo({ top: 0 });
  };

  // 표의 이름(카테고리·유입 매체)을 눌러 검색 결과로 — 기간은 공용이라 그대로 이어지고, 최근 검색 기록에는 남기지 않는다
  const searchFromName = (query: string) => goSearch(query, undefined, { record: false });

  useEffect(() => {
    document.title = `${currentView === 'search' && searchQuery ? `"${searchQuery}" ` : ''}${VIEW_TITLES[currentView]} · ${APP_TITLE}`;
  }, [currentView, searchQuery]);

  // 이용 현황 기록 — 화면(검색은 검색어)이 바뀔 때마다 페이지뷰 1회. 방문은 서버에서 기기당 하루 1회로 센다
  useEffect(() => {
    trackPageview(currentView);
    // 카테고리로 연 검색(검색창 카테고리 필터·종합 요약 카테고리 이름·카테고리 이름 입력)도 카테고리를 고른 것으로 1회 센다
    const category = currentView === 'search' ? categoryOfQuery(searchQuery) : null;
    if (category) trackCategoryOpen(category);
  }, [currentView, currentView === 'search' ? searchQuery : '']);

  // 이용 현황 '검색어별' — 검색 결과를 열 때마다 1회. 이름과 맞는지 보려면 자료가 있어야 하므로 자료를 받은 뒤에 센다
  const trackedSearch = useRef('');
  useEffect(() => {
    if (currentView !== 'search') {
      trackedSearch.current = '';
      return;
    }
    if (!searchQuery || !hasData || trackedSearch.current === searchQuery) return;
    trackedSearch.current = searchQuery;
    trackSearch(usageSearchTerm(searchQuery, data, categoryMap));
  }, [currentView, searchQuery, hasData, data, categoryMap]);

  // 설정·연동(데이터 연결·어드민 관리·이용 현황)은 로그인한 관리자만. 로그아웃하면 종합 요약으로, 로그인 없이 주소(#data·#admin)로 들어오면 종합 요약 + 로그인 모달
  useEffect(() => {
    if (authLoading) return;
    if (loginOnlyView && !isLoggedIn) {
      handleNavigate('overview');
      // 로그인 전 미리보기에는 로그인 카드가 이미 떠 있으므로 관리자 로그인 창을 겹쳐 띄우지 않는다
      if (!wasLoggedIn.current && !preview) setLoginOpen(true);
    }
    // 등급에 없는 화면(예: 전체 등급의 계정 관리, 관리 등급의 견적 원본 관리)을 주소로 들어오면 종합 요약으로
    else if (!canOpenView) handleNavigate('overview');
    // 온코어는 승인된 계정(등급 무관)과 로그인 전 미리보기(예시 데이터)에서 볼 수 있다. 그 밖에는 아이티켓으로 + 로그인 모달
    if (site === 'oncore' && !canView && !preview) {
      setSite('itket');
      window.history.replaceState(null, '', routePath('itket', loginOnlyView ? 'overview' : currentView, searchQuery));
      if (!wasLoggedIn.current && !preview) setLoginOpen(true);
    }
    // 관리자가 찾은 고객사 이름이 로그아웃 상태 화면에 남지 않게 한다
    if (wasLoggedIn.current && !isLoggedIn) SITES.forEach((s) => clearRecentSearches(true, s));
    wasLoggedIn.current = isLoggedIn;
  }, [authLoading, isLoggedIn, canOpenView, canView, currentView, site, preview]);

  useEffect(() => {
    // 뒤로·앞으로 가거나 앱 안 링크(navigateTo)로 주소가 바뀌면 사이트·화면을 주소에 맞춘다
    const onRouteChange = () => {
      // 예전 해시 주소('#quotes')를 직접 입력해도 경로 주소로 맞춘다
      const { site: nextSite, view, query } = normalizeRoutePath();
      setSite(nextSite);
      setCurrentView(view);
      if (view === 'search') setSearchQuery(query);
      // 기간도 그 주소에 남은 값으로 되돌린다
      const period = readPeriodQuery(window.location.search);
      setSelectedMonth(period.month ?? THIS_M);
      setSelectedYear((period.month ?? THIS_M).slice(0, 4));
      setYearTotalOn(!!period.year);
      setAllPeriodOn(!!period.all);
      setSearchDay(period.range ?? null);
    };
    window.addEventListener('popstate', onRouteChange);
    window.addEventListener('hashchange', onRouteChange);

    return () => {
      window.removeEventListener('popstate', onRouteChange);
      window.removeEventListener('hashchange', onRouteChange);
      };
  }, []);

  // 프로필 메뉴의 테마 고르기 (라이트·다크·시스템)
  const handleThemeMode = (mode: ThemeMode) => {
    applyThemeMode(mode);
    setThemeMode(mode);
  };

  // 표준 카테고리 분류표 (검색 창·카테고리 필터) — 아이티켓은 분류표, 온코어는 온코어 데이터에 쓰인 분류
  const categoryHierarchy = useMemo(() => categoryHierarchyOf(site, data), [site, data]);
  // 이용 현황 캠페인별 탭 — 직접 입력한 검색어가 캠페인 이름인지 가린다
  const campaignNames = useMemo(() => [...new Set(data.spend.map((r) => r.campaign).filter(Boolean))], [data.spend]);
  // AI 요약 — 최신 데이터가 왔을 때만 묻고, 답은 사이트별로 서버에 저장한다
  const aiContext = useMemo(() => ({ ready: status === 'live' && !isSyncing, site }), [status, isSyncing, site]);

  return (
    <AiInsightContext.Provider value={aiContext}>
    <CategoryHierarchyContext.Provider value={categoryHierarchy}>
      <AppShell
        drawerOpen={drawerOpen}
        onDrawerOpenChange={setDrawerOpen}
        sidebar={
        <Sidebar
          currentView={currentView}
          status={status}
          updated={data.updated}
          sources={data.sources}
          isSyncing={isSyncing}
          syncFailed={syncFailed}
          onNavigate={handleNavigate}
          onReload={load}
          site={site}
          onSiteChange={changeSite}
          preview={preview}
        />
        }
        header={
        <>
          <Header
            title={VIEW_TITLES[currentView]}
            titleDetail={isSearchView ? searchQuery : undefined}
            titleAction={
              isSearchView && searchQuery ? (
                <button
                  type="button"
                  className={`crumb-star btn-search-star${queryIsFavorite ? ' on' : ''}`}
                  id="btn-search-favorite"
                  data-btn="search-favorite-toggle"
                  aria-pressed={queryIsFavorite}
                  aria-label={queryIsFavorite ? '검색어 즐겨찾기 해제' : '검색어 즐겨찾기'}
                  title={queryIsFavorite ? '즐겨찾기 해제' : '즐겨찾기'}
                  onClick={() => toggleFavorite(searchQuery)}
                >
                  <Star size="1rem" aria-hidden="true" />
                </button>
              ) : undefined
            }
            themeMode={themeMode}
            onThemeMode={handleThemeMode}
            onLogin={openLogin}
            onSearch={preview ? openPreviewLogin : () => setSearchOpen(true)}
            onExport={canExport ? () => setExportOpen(true) : undefined}
          />
          {/* 데이터 연결·계정 관리는 기간과 상관없는 화면이라 기간 바를 두지 않는다 */}
          {currentView !== 'data' && currentView !== 'members' && !oncorePending && (
            <PeriodNav
              years={availableYears}
              selectedYear={selectedYear}
              selectedMonth={selectedMonth}
              minAvailableMonth={minAvailableMonth}
              maxAvailableMonth={maxAvailableMonth}
              onSelectYear={setSelectedYear}
              periodChanged={!!searchDay || allPeriod || yearTotal || selectedMonth !== THIS_M}
              onResetPeriod={() => {
                clearPeriodModes();
                setSelectedYear(String(THIS_Y));
                setSelectedMonth(THIS_M);
              }}
              onSelectMonth={(m: string) => {
                clearPeriodModes();
                setSelectedMonth(m);
              }}
              allPeriod={allPeriod}
              onSelectAll={supportsTotal ? selectAllPeriod : undefined}
              yearTotal={yearTotal}
              dayRange={searchDay}
              note={guestNote}
              maxDay={guest ? guestLastDay() : undefined}
              dayNote={
                searchDay && currentView === 'analytics'
                  ? `페이지 분석은 선택한 기간(비교는 전월 동기간 ${cmpRangeText(searchDay)}), 다른 탭은 월 단위라 ${+searchDay.to.slice(5, 7)}월 전체 기준입니다`
                  : searchDay && currentView === 'survey'
                  ? `설문은 선택한 기간, 비교는 전월 동기간(${cmpRangeText(searchDay)}) 기준입니다`
                  : searchDay && (currentView === 'purchases' || currentView === 'devices')
                  ? `${VIEW_TITLES[currentView]}는 월 단위라 ${+searchDay.to.slice(5, 7)}월 전체 기준으로 표시됩니다`
                  : searchDay && !isSearchView && currentView !== 'admin' && currentView !== 'usage'
                  ? dayCovered
                    ? `광고비·견적은 선택한 기간, 비교는 전월 동기간(${cmpRangeText(searchDay)}) 기준입니다 (키워드·소재 성과는 월 단위)`
                    : dailyLoading
                      ? '일별 데이터를 불러오는 중입니다…'
                      : `이 기간은 일별 광고비 수집 전이라 ${+searchDay.to.slice(5, 7)}월 전체 기준으로 표시됩니다`
                  : undefined
              }
              onSelectDayRange={selectDayRange}
              onSelectYearTotal={
                supportsYearTotal
                  ? (m: string) => {
                      setSearchDay(null);
                      setAllPeriodOn(false);
                      setYearTotalOn(true);
                      setSelectedMonth(m);
                    }
                  : undefined
              }
            />
          )}
        </>
        }
      >
        {/* 화면 하나에서 예외가 나도 메뉴·기간 바는 살려 두고 그 자리만 안내로 바꾼다 (메뉴·사이트를 옮기면 다시 그림) */}
        <ErrorBoundary resetKey={`${site}/${currentView}`}>
              {syncDelays.length > 0 && (
                <Notice tone="warn" className="sync-delay-notice">
                  <b>수집 지연</b> · {syncDelays.map((d) => `${d.label} 마지막 수집 ${d.at} (${agoText(d.hours)})`).join(' · ')} — 그 뒤 값은 아직 반영되지 않았습니다.
                </Notice>
              )}
              {oncorePending && <OncoreView status={status} />}
              {isLoading && !oncorePending && (
                <SkeletonView
                  title={VIEW_TITLES[currentView]}
                  variant={currentView === 'keywords' ? 'table' : 'dashboard'}
                />
              )}
              {viewReady && currentView === 'overview' && (
                <OverviewView monthly={period || mtdData ? baseData : undefined} period={period} compare={mtdCompare}
                  data={viewData}
                  categoryMap={categoryMap}
                  status={status}
                  selectedMonth={viewMonth}
                  allPeriod={allPeriod}
                  yearTotal={yearTotal}
                  onSearchName={searchFromName}
                />
              )}
              {viewReady && currentView === 'ads' && (
                <AdsView onSearchName={searchFromName} monthly={period || mtdData ? baseData : undefined} period={period} compare={mtdCompare}
                  data={viewData}
                  status={status}
                  selectedMonth={viewMonth}
                  allPeriod={allPeriod}
                  yearTotal={yearTotal}
                />
              )}
              {viewReady && currentView === 'cat-efficiency' && (
                <CatEfficiencyView onSearchName={searchFromName} period={period} compare={mtdCompare}
                  data={viewData}
                  categoryMap={categoryMap}
                  status={status}
                  selectedMonth={viewMonth}
                  allPeriod={allPeriod}
                  yearTotal={yearTotal}
                />
              )}
              {viewReady && currentView === 'keywords' && (
                <KeywordsView onSearchName={searchFromName} period={period} compare={mtdCompare}
                  data={viewData}
                  categoryMap={categoryMap}
                  status={status}
                  isSyncing={isSyncing}
                  selectedMonth={viewMonth}
                  allPeriod={allPeriod}
                  yearTotal={yearTotal}
                />
              )}
              {viewReady && currentView === 'quotes' && (
                <QuotesView onSearchName={searchFromName} monthly={period || mtdData ? baseData : undefined} period={period} compare={mtdCompare}
                  data={viewData}
                  status={status}
                  isSyncing={isSyncing}
                  selectedMonth={viewMonth}
                  allPeriod={allPeriod}
                  yearTotal={yearTotal}
                />
              )}
              {/* 고객 설문은 설문·견적 원본을 날짜로 직접 고른다 — 일별 광고비 수집과 상관없이 고른 일·기간 그대로 */}
              {viewReady && currentView === 'survey' && (
                <SurveyView data={baseData} status={status} selectedMonth={viewMonth} allPeriod={allPeriod} yearTotal={yearTotal} dayRange={searchDay} lastDay={guestCutDay ?? todayKey()} rawPending={!fresh && !syncFailed /* 캐시엔 원문이 없어 실데이터가 올 때까지 자리표시 (실패하면 안내로) */} />
              )}
              {/* 구매 상세·기기별 통계는 사이트마다 그 사이트의 고도몰 주문·GA4(온코어는 itket-analytics 의 온코어 수집)로 그린다 */}
              {viewReady && currentView === 'purchases' && <PurchasesView status={status} selectedMonth={monthlyViewMonth} allPeriod={allPeriod} yearTotal={yearTotal} untilMonth={guestUntil} cutoffDay={guestCutDay} site={site} />}
              {viewReady && currentView === 'devices' && <DevicesView status={status} selectedMonth={monthlyViewMonth} allPeriod={allPeriod} yearTotal={yearTotal} untilMonth={guestUntil} cutoffDay={guestCutDay} site={site} />}
              {currentView === 'analytics' && (
                <Suspense fallback={<SkeletonView title={VIEW_TITLES.analytics} />}>
                <AnalyticsView
                  site={site}
                  adData={fullData /* 일·기간·전월 동기간을 적용하기 전 값 — 견적 월 합계는 그대로 두고 비교는 화면이 asOf 로 직접 맞춘다 */}
                  selectedMonth={viewMonth}
                  yearTotal={yearTotal}
                  dayRange={searchDay}
                  onSelectMonth={(m: string) => {
                    clearPeriodModes();
                    setSelectedYear(m.slice(0, 4));
                    setSelectedMonth(m);
                  }}
                />
                </Suspense>
              )}
              {viewReady && currentView === 'search' && (
                <SearchView
                  key={`${searchQuery}|${searchTab || ''}`}
                  data={viewData}
                  categoryMap={categoryMap}
                  status={status}
                  query={searchQuery}
                  initialTab={searchTab}
                  selectedMonth={viewMonth}
                  allPeriod={allPeriod}
                  yearTotal={yearTotal}
                  dayRange={searchDay}
                  dayCovered={dayCovered}
                  compare={mtdCompare}
                  monthly={mtdData ? baseData : undefined}
                  // 승인된 계정(뷰어 포함)은 견적 목록을 본다 — 뷰어는 웹앱이 고객 정보를 *** 로 가려 준다. 로그인 전 미리보기만 로그인 안내
                  isLoggedIn={canView}
                  onLogin={openLogin}
                  onSelectAllPeriod={selectAllPeriod}
                  onSelectMonth={(m: string) => {
                    clearPeriodModes();
                    setSelectedYear(m.slice(0, 4));
                    setSelectedMonth(m);
                  }}
                />
              )}
              {currentView === 'data' && authLoading && <SkeletonView title={VIEW_TITLES.data} variant="table" />}
              {currentView === 'data' && can('data') && (
                <DataView loading={!hasData && (status === 'init' || isSyncing)} fresh={fresh} data={data} categoryMap={categoryMap} status={status} />
              )}
              {/* 로그인 세션을 확인하는 동안은 표 자리표시, 로그인한 경우에만 어드민 화면 */}
              {currentView === 'admin' && authLoading && <SkeletonView title={VIEW_TITLES.admin} variant="table" />}
              {currentView === 'admin' && can('sources') && (
                <AdminView data={data} isSyncing={isSyncing || status === 'init'} selectedMonth={viewMonth} allPeriod={allPeriod} yearTotal={yearTotal} dayRange={searchDay} onUpdateQuotesRaw={updateQuotesRaw} onUpdateQuotesSites={updateQuotesSites} onReload={load} />
              )}
              {currentView === 'members' && authLoading && <SkeletonView title={VIEW_TITLES.members} variant="table" />}
              {currentView === 'members' && can('members') && <MembersView />}
              {currentView === 'usage' && authLoading && <SkeletonView title={VIEW_TITLES.usage} variant="table" />}
              {currentView === 'usage' && can('usage') && <UsageView
                  selectedMonth={viewMonth}
                  allPeriod={allPeriod}
                  yearTotal={yearTotal}
                  dayRange={searchDay}
                  campaigns={campaignNames}
                />}
        </ErrorBoundary>
      </AppShell>
      <TipHost />
      <LoginModal open={loginOpen} onClose={() => setLoginOpen(false)} />
      {/* 저장·승인 결과 알림 (showToast) — 헤더 바로 아래 가운데 */}
      <ToastHost />
      {canExport && exportOpen && (
        <Suspense fallback={null}>
        <AdExportDialog
          open={exportOpen}
          onClose={() => setExportOpen(false)}
          data={baseData}
          site={site}
          categoryMap={categoryMap}
          currentView={currentView}
          currentPeriod={allPeriod ? 'all' : yearTotal ? viewMonth.slice(0, 4) : viewMonth}
          cutoffDay={guestCutDay ?? (can('raw') ? undefined : guestLastDay()) /* 오늘 값(raw) 권한이 없으면 웹앱이 어제까지만 보낸다 — 안내 문구·기기·GA4 시트도 어제까지 */}
        />
        </Suspense>
      )}
      {searchOpen && (
        <SearchDialog
          data={data}
          categoryMap={categoryMap}
          categoryHierarchy={categoryHierarchy}
          site={site}
          favorites={favorites}
          onToggleFavorite={toggleFavorite}
          initialQuery={currentView === 'search' ? searchQuery : ''}
          isLoggedIn={isLoggedIn}
          month={maxAvailableMonth}
          onClose={() => setSearchOpen(false)}
          onSubmit={goSearch}
        />
      )}
    </CategoryHierarchyContext.Provider>
    </AiInsightContext.Provider>
  );
};
