export type MetricKey = 'activeUsers' | 'sessions' | 'screenPageViews' | 'newUsers' | 'signups';
export type ShopTabKey = 'goods' | 'categories' | 'boards';
/** 페이지·상품 탭 안의 표 고르기 — 인기 페이지 또는 고도몰 인기 항목(상품·카테고리·게시판) */
export type ContentTabKey = 'pages' | ShopTabKey;
export type ConvByKey = 'byMedium' | 'byChannel' | 'byCampaign' | 'byLanding' | 'byGoods' | 'byDate';
// GA4 요약(overview) 탭은 2026-12-03 없앰 — 일별 추이는 전환 분석의 '날짜' 보기로 합침
export type ViewTab = 'conversion' | 'content' | 'live';

export interface TotalMetrics {
  activeUsers: number;
  newUsers: number;
  sessions: number;
  screenPageViews: number;
  userEngagementDuration: number;
  engagedSessions: number;
}

export interface DailyMetric extends TotalMetrics {
  date: string;
}

export interface DailyMetricWithSignups extends DailyMetric {
  signups: number;
}

export interface PageRow {
  pagePath: string;
  screenPageViews: number;
  activeUsers: number;
  userEngagementDuration: number;
}

export interface SourceRow {
  sessionSourceMedium: string;
  sessions: number;
  activeUsers: number;
  newUsers?: number;
  engagedSessions?: number;
}

export interface ChannelRow {
  sessionDefaultChannelGroup: string;
  sessions: number;
  activeUsers: number;
}

export interface CampaignRow {
  sessionCampaignName: string;
  sessionSourceMedium: string;
  sessions: number;
  activeUsers: number;
}

export interface DeviceRow {
  deviceCategory: string;
  activeUsers: number;
  sessions: number;
}

export interface SignupRow {
  date: string;
  count: number;
}

export interface ConversionDef {
  id: string;
  name: string;
  path: string;
}

export interface ConversionTotalItem {
  sessions: number;
  users?: number;
}

export interface ConversionRow {
  k: string;
  s: number;
  n: number;
  u?: number;
}

export interface ConversionData {
  defs: ConversionDef[];
  total: Record<string, ConversionTotalItem>;
  daily: Record<string, SignupRow[]>;
  byMedium?: Record<string, ConversionRow[]>;
  byChannel?: Record<string, ConversionRow[]>;
  byCampaign?: Record<string, ConversionRow[]>;
  byLanding?: Record<string, ConversionRow[]>;
  byGoods?: Record<string, ConversionRow[]>;
  byDevice?: Record<string, ConversionRow[]>;
}

export interface EventRow {
  eventName: string;
  eventCount: number;
  totalUsers: number;
  keyEvents?: number;
}

export interface KeyBySourceRow {
  sessionSourceMedium: string;
  sessions: number;
  keyEvents: number;
}

export interface EcomRow {
  name: string;
  viewed: number;
  cart: number;
  bought: number;
}

export interface ShopItem {
  id: string;
  title?: string;
  views: number;
}

export interface MonthData {
  v?: number;
  month: string;
  partial?: boolean;
  updated?: string;
  total: TotalMetrics;
  daily: DailyMetric[];
  pages: PageRow[];
  sources?: SourceRow[];
  channels?: ChannelRow[];
  campaigns?: CampaignRow[];
  devices?: DeviceRow[];
  signups?: SignupRow[];
  signupSource?: string;
  conv?: ConversionData;
  events?: EventRow[];
  keyBySource?: KeyBySourceRow[];
  ecom?: EcomRow[];
  goods?: ShopItem[];
  categories?: ShopItem[];
  boards?: ShopItem[];
  shopUpdated?: string;
}

export interface NamesMap {
  goods?: Record<string, string>;
  categories?: Record<string, string>;
  boards?: Record<string, string>;
}

export interface GodomallSignups {
  checkedAt?: string;
  monthly: Record<string, number>;
  daily?: Record<string, number>;
}

export interface GodomallQuotes {
  asOf?: string;
  source?: string;
  note?: string;
  monthly: Record<string, number>;
  daily?: Record<string, number>;
  byCategory?: Record<string, Record<string, number>>;
  /** 달 → 접수처(itket·zbyhp·cadkorea·전화/톡플러스) → 건수 — ad-insight 견적 통계로 채운 경우 (utils/siteQuotes) */
  bySite?: Record<string, Record<string, number>>;
}

export interface InternalFilterConfig {
  state: 'pending' | 'testing' | 'active';
  since: string | null;
}

export interface MetaInfo {
  updated: string | null;
  failed?: number;
}

/** 보고 있는 사이트 — 아이티켓(itket.com) / 온코어(on-core.co.kr) */
export type SiteId = 'itket' | 'oncore';

/** zbyhp·cadkorea 한 달 방문자 — 수집기(collectSiteVisitors_)가 GA4 에서 받은 값 그대로 (2026-12-02 측정 시작) */
export interface SiteVisitorsMonth {
  month: string;
  partial?: boolean;
  updated?: string;
  /** 그 달 순 방문자(월 중복제거)·신규 방문자 */
  total: { activeUsers: number; newUsers: number };
  daily: Array<{ date: string; activeUsers: number; newUsers: number }>;
}
/** 사이트(zbyhp·cadkorea) → 달 → 방문자 */
export type SiteVisitors = Record<string, Record<string, SiteVisitorsMonth>>;

export interface DashboardPayload {
  /** 빌드가 넣는 사이트 구분 (예전 빌드에는 없음 = 아이티켓) */
  site?: SiteId;
  names: NamesMap;
  godoSignups: GodomallSignups | null;
  /** 고도몰 관리자 통계의 월별 신규회원 수 (data/ref/godomall-signups-admin.json) — 회원 DB 값이 휴면 분리로 줄어든 과거 달을 채운다 */
  godoSignupsAdmin?: GodomallSignups | null;
  /** 화면이 쓰는 회원가입 바닥값 — 빌드 저장본(수집 때마다 달별 최댓값)과 관리자 통계 중 큰 값. 실시간 DB 값이 휴면 분리로 줄어도 이 아래로 내려가지 않는다 */
  godoSignupsFloor?: GodomallSignups | null;
  godoQuotes: GodomallQuotes | null;
  /** 아이티켓 화면의 다른 쇼핑몰(zbyhp·cadkorea) 방문자 — 방문자·재방문자 카드의 사이트별 줄 (수집기 웹앱 siteVisitors, 없으면 줄을 두지 않음) */
  siteVisitors?: SiteVisitors | null;
  title: string;
  siteUrl: string;
  internal: InternalFilterConfig;
  meta: MetaInfo;
  months: Record<string, MonthData>;
  liveUrl: string;
  /** 수집 시작 달 (config startMonth · 온코어는 oncore.startMonth) — 온코어는 이 달부터 화면에 보이고, 로딩 중 기간 줄의 고를 수 있는 처음 달로 쓴다 */
  startMonth?: string;
}

export interface LiveMinuteRow {
  minutesAgo: number | string;
  activeUsers: number;
}

export interface LivePageRow {
  unifiedScreenName: string;
  activeUsers: number;
}

export interface LiveDeviceRow {
  deviceCategory: string;
  activeUsers: number;
}

export interface LivePayload {
  at: string;
  activeUsers: number;
  stale?: boolean;
  minutes?: LiveMinuteRow[];
  pages?: LivePageRow[];
  devices?: LiveDeviceRow[];
  error?: string;
}

export interface PageAnalysisUrlRow {
  pagePathPlusQueryString: string;
  screenPageViews: number;
  activeUsers: number;
}

export interface PageAnalysisMonthlyRow {
  month: string;
  screenPageViews: number;
  activeUsers: number;
}

export interface PageAnalysisSourceRow {
  sessionSourceMedium: string;
  sessions: number;
  screenPageViews: number;
}

export interface PageAnalysisDeviceRow {
  deviceCategory: string;
  activeUsers: number;
  screenPageViews: number;
}

export interface PageAnalysisEventRow {
  eventName: string;
  eventCount: number;
}

export interface PageAnalysisEntry {
  sessions: number;
  conv: Record<string, number>;
  byMedium: Record<string, Array<{ k: string; s: number }>>;
}

export interface PageAnalysisResult {
  q?: string;
  month?: string;
  /** 일·기간 조회일 때 시작·끝 날 (YYYY-MM-DD, 수집기가 붙인다) — 없으면 month 한 달 */
  from?: string;
  to?: string;
  /** 일·기간을 골랐지만 수집기가 아직 기간 조회를 몰라 월 전체로 답했다 (화면이 붙인다) */
  rangeUnsupported?: boolean;
  /** 수집기가 고른 기간을 수집 범위(수집 시작~오늘)에 맞춰 줄여 답했다 — 실제 기간은 from·to (화면이 붙인다) */
  rangeAdjusted?: boolean;
  partial?: boolean;
  at?: string;
  offline?: boolean;
  error?: string;
  errors?: string[];
  total?: {
    screenPageViews?: number;
    activeUsers?: number;
    sessions?: number;
    userEngagementDuration?: number;
  };
  daily?: Array<{ date: string; screenPageViews: number; activeUsers?: number }>;
  monthly?: PageAnalysisMonthlyRow[];
  /** 전월 동기간 비교 값 (화면이 전월 조회로 채운다, hooks/usePageAnalysis)
   *  — 진행 중인 달: 전월 1일~같은 날짜의 조회수·일별 방문자 합 / 일·기간: 전월 같은 날짜 구간의 조회수·방문자 */
  prevSame?: {
    screenPageViews: number;
    activeUsers: number | null;
    /** 비교 기간에 이 페이지로 처음 들어온 세션 — 일·기간·마감된 달만 (진행 중인 달은 같은 날짜까지 자를 수 없어 없음) */
    entrySessions?: number | null;
    /** 비교 기간의 방문자당 체류(초) — 일·기간·마감된 달만 */
    engagePerUser?: number | null;
  };
  sources?: PageAnalysisSourceRow[];
  devices?: PageAnalysisDeviceRow[];
  urls?: PageAnalysisUrlRow[];
  events?: PageAnalysisEventRow[];
  defs?: ConversionDef[];
  entry?: PageAnalysisEntry;
}

declare global {
  interface Window {
    __DATA__?: DashboardPayload;
  }
}
