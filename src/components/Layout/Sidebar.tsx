import React from 'react';
import type { DashboardData, SiteId, SyncStatus, ViewId } from '../../types/dashboard';
import { SegmentedControl, type SegmentOption } from '../common/SegmentedControl';
import { SITE_ENABLED } from '../../utils/route';
import { useAuth } from '../../context/AuthContext';
import { isPermissionView, VIEW_PERMISSION } from '../../lib/permissions';
import { Activity, ChartColumnIncreasing, ChartLine, ClipboardList, Database, DollarSign, FileText, LayoutGrid, MonitorSmartphone, Search, ShoppingCart, UserCog, type LucideIcon } from 'lucide-react';
import { AppSidebar, NavItem as ItsNavItem, NavSection } from '@its-mkt/its-ui';
import { useMembers } from '../../hooks/useMembers';
import { Button } from '../common/Button';
import { Dropdown, type DropdownOption } from '../common/Dropdown';

interface SidebarProps {
  currentView: ViewId;
  status: SyncStatus;
  updated: string;
  /** 매체별 마지막 수집 시각 — 수집 배지에 마우스를 올리면 툴팁으로 보여 준다 */
  sources?: DashboardData['sources'];
  isSyncing: boolean;
  onNavigate: (view: ViewId) => void;
  onReload: () => void;
  /** 보고 있는 사이트 (아이티켓 / 온코어) */
  site: SiteId;
  onSiteChange: (site: SiteId) => void;
  /** 로그인 전 둘러보기 — 수집 시각 배지를 빼고 버전만 둔다 */
  preview?: boolean;
}

type DashboardId = 'ad-insight' | 'analytics';

/** 브랜드 선택 박스로 오가는 대시보드 — 개발 서버에서는 각 프로젝트의 로컬 서버, 배포본에서는 운영 주소로 간다 */
const DASHBOARDS: { id: DashboardId; label: string; local: string; live: string }[] = [
  // 광고 인사이트는 its.itket.com·cafe24 두 곳에 배포되므로 지금 연 곳의 앱 경로로 간다
  { id: 'ad-insight', label: 'ad-insight', local: 'http://localhost:2000/ad-insight/', live: new URL(import.meta.env.BASE_URL, window.location.origin).href },
  { id: 'analytics', label: 'analytics', local: 'http://localhost:1000/', live: 'https://its.itket.com/analytics/' },
];
const DASHBOARD_OPTIONS: DropdownOption<DashboardId>[] = DASHBOARDS.map((d) => ({ value: d.id, label: d.label, title: import.meta.env.DEV ? d.local : d.live }));
const goDashboard = (id: DashboardId) => {
  const d = DASHBOARDS.find((x) => x.id === id);
  if (d) window.location.href = import.meta.env.DEV ? d.local : d.live;
};

/** 사이트 선택 — 막아 둔 사이트(route.ts SITE_ENABLED)만 고를 수 없게 둔다. 로그인 전에도 온코어 미리보기(예시 데이터)를 볼 수 있다 (2026-11-19) */
const siteOptions = (): SegmentOption<SiteId>[] => [
  { value: 'itket', label: '아이티켓' },
  {
    value: 'oncore',
    label: '온코어',
    title: !SITE_ENABLED.oncore ? '온코어 데이터 연결 준비 중' : undefined,
    disabled: !SITE_ENABLED.oncore,
  },
];

// 순서는 종합 요약 KPI 카드 순서와 같다 — 광고비 → 견적 → 효율(광고비 ÷ 견적) → 키워드·소재 상세, 구매 상세·기기별 통계는 맨 아래
interface NavItem {
  id: ViewId;
  label: string;
  icon: LucideIcon;
}

const NAV_ITEMS: NavItem[] = [
  {
    id: 'overview',
    label: '종합 요약',
    icon: LayoutGrid,
  },
  {
    id: 'ads',
    label: '매체 광고비',
    icon: DollarSign,
  },
  {
    id: 'quotes',
    label: '견적 상세',
    icon: FileText,
  },
  {
    id: 'cat-efficiency',
    label: '카테고리 효율',
    icon: ChartLine,
  },
  {
    id: 'keywords',
    label: '키워드 · 소재',
    icon: Search,
  },
  {
    id: 'purchases',
    label: '구매 상세',
    icon: ShoppingCart,
  },
  {
    id: 'devices',
    label: '기기별 통계',
    icon: MonitorSmartphone,
  },
];

/** 설정·연동 메뉴 — 최고 관리자·관리자에게 보인다 (견적 원본 관리는 최고 관리자만) */
const ADMIN_NAV_ITEMS: NavItem[] = [
  { id: 'data', label: '데이터 연결', icon: Database },
  { id: 'admin', label: '견적 원본 관리', icon: ClipboardList },
  { id: 'members', label: '계정 관리', icon: UserCog },
  { id: 'usage', label: '이용 현황', icon: Activity },
];

export const Sidebar: React.FC<SidebarProps> = ({
  currentView,
  status,
  updated,
  sources,
  isSyncing,
  onNavigate,
  onReload,
  site,
  onSiteChange,
  preview,
}) => {
  const { can } = useAuth();
  // 계정 관리 메뉴 옆 승인 대기 건수 — 계정 관리 권한이 있을 때만 명단을 받는다
  const { pending } = useMembers(can('members'));
  // 설정 · 연동 — 등급에 있는 화면만 (권한 표는 lib/permissions)
  const adminItems = ADMIN_NAV_ITEMS.filter((item) => isPermissionView(item.id) && can(VIEW_PERMISSION[item.id]));
  const live = status === 'live';
  const navButton = (item: NavItem) => (
    <ItsNavItem
      key={item.id}
      className={`nv-${item.id}`}
      id={`nav-${item.id}`}
      data-v={item.id}
      data-btn={item.id}
      icon={item.icon}
      label={item.label}
      active={currentView === item.id}
      count={item.id === 'members' ? pending : undefined}
      title={item.id === 'members' && pending > 0 ? `승인 대기 ${pending}건` : undefined}
      onClick={() => onNavigate(item.id)}
    />
  );
  // 배지 시각은 화면이 데이터를 받아 온 시각이다. 실제로 수집한 시각은 매체마다 다르므로 툴팁에서 나눠 보여 준다
  const sourceLines = [
    ['Google 광고비·키워드', sources?.google],
    ['네이버 광고비·키워드', sources?.naver],
    ['아이티켓 견적 접수', sources?.quote],
    // 고도몰 수집 시각은 수집기가 기록하기 시작한 뒤부터 있다
    ...(sources?.godo ? [['고도몰 주문·제품', sources.godo]] : []),
  ]
    .map(([label, at]) => `${label} · ${at || '기록 없음'}`)
    .join('\n');
  const restNote = `${sources?.godo ? '' : '고도몰 주문·'}GA4 등 나머지 값은 각 화면 안내 문구의 기준일을 따릅니다`;
  const updTip = live ? `${updated || '취합본'} 기준 데이터|${sourceLines}\n${restNote}` : undefined;
  return (
    <AppSidebar
      className="side"
      aria-label="대시보드 메뉴"
      brand={
        // 브랜드: 아이콘은 종합 요약으로, 이름은 대시보드 선택 박스 (ad-insight ↔ analytics) — its-ui AppBrand 는 이름 자리에 선택 박스를 둘 수 없어 이 서비스 모양을 둔다
        <div className="brand" id="brand">
          <a
            className="brand-home"
            href={import.meta.env.BASE_URL}
            title="종합 요약으로"
            aria-label="종합 요약으로"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
              e.preventDefault();
              onNavigate('overview');
            }}
          >
            <i>
              <ChartColumnIncreasing />
            </i>
          </a>
          <Dropdown<DashboardId> className="brand-dd" id="dd-dashboard" aria-label="대시보드 선택" options={DASHBOARD_OPTIONS} value="ad-insight" onChange={goDashboard} />
        </div>
      }
      footer={
        // 마케팅팀 · 배포 날짜 기준 릴리즈 (같은 날 여러 번이면 -2, -3 …)
        <>
          {!preview && (
            <span className={`upd${live ? ' live' : ''}`} data-tip={updTip} data-tip-desc={updTip ? '' : undefined} data-tip-pos="top">
              {live ? (
                <span className="upd-body">
                  <span>{updated || '취합본'} 수집</span>
                  {isSyncing && <span className="sync-pulse">동기화 중...</span>}
                </span>
              ) : (
                <span className="upd-body">
                  <span>{status === 'error' ? '연동 지연 (자동 재시도 중)' : '실데이터 자동 연결 중...'}</span>
                  <Button variant="link" className="btn-reload" id="btn-reload" data-btn="reload" onClick={onReload}>
                    지금 새로고침
                  </Button>
                </span>
              )}
            </span>
          )}
          <span className="sfoot-ver">
            마케팅팀 ·{' '}
            <span className="rel" title={__APP_COMMIT__ ? `커밋 ${__APP_COMMIT__}` : undefined}>
              {__APP_RELEASE__}
            </span>
          </span>
        </>
      }
    >
      <div className="site-switch">
        <SegmentedControl<SiteId> id="seg-site" options={siteOptions()} value={site} onChange={onSiteChange} />
      </div>
      <NavSection title="대시보드" className="toc">
        {NAV_ITEMS.map(navButton)}
      </NavSection>
      {/* 설정·연동은 등급에 있는 화면만 보인다 (주소로 들어오는 경우는 App 에서 막는다) */}
      {adminItems.length > 0 && (
        <NavSection title="설정 · 연동" className="toc">
          {adminItems.map(navButton)}
        </NavSection>
      )}
    </AppSidebar>
  );
};