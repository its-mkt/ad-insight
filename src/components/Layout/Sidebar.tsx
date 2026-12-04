import React from 'react';
import type { DashboardData, SiteId, SyncStatus, ViewId } from '../../types/dashboard';
import { SegmentedControl, type SegmentOption } from '../common/SegmentedControl';
import { SITE_ENABLED } from '../../utils/route';
import { useAuth } from '../../context/AuthContext';
import { isPermissionView, VIEW_PERMISSION } from '../../lib/permissions';
import { Activity, AppWindow, ChartColumnIncreasing, ChartLine, ClipboardList, Database, DollarSign, FileText, LayoutGrid, MonitorSmartphone, Search, ShoppingCart, SmilePlus, UserCog, type LucideIcon } from 'lucide-react';
import { AppSidebar, LiveStatus, NavItem as ItsNavItem, NavSection } from '@its-mkt/its-ui';
import { useMembers } from '../../hooks/useMembers';
import { Button } from '../common/Button';

interface SidebarProps {
  currentView: ViewId;
  status: SyncStatus;
  updated: string;
  /** 매체별 마지막 수집 시각 — 수집 배지에 마우스를 올리면 툴팁으로 보여 준다 */
  sources?: DashboardData['sources'];
  isSyncing: boolean;
  /** 화면 데이터는 있는데 마지막 동기화가 실패함 — 배지를 경고색으로 바꾸고 다시 받기 버튼을 둔다 */
  syncFailed?: boolean;
  onNavigate: (view: ViewId) => void;
  onReload: () => void;
  /** 보고 있는 사이트 (아이티켓 / 온코어) */
  site: SiteId;
  onSiteChange: (site: SiteId) => void;
  /** 로그인 전 둘러보기 — 수집 시각 배지를 빼고 버전만 둔다 */
  preview?: boolean;
}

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

interface NavItem {
  id: ViewId;
  label: string;
  icon: LucideIcon;
}

/** 대시보드 메뉴 묶음 — 데이터 출처별로 나눈다 (2026-12-04). 종합 요약은 제목 없이 맨 위, 설정 · 연동은 아래 ADMIN_NAV_ITEMS */
interface NavGroup {
  /** 묶음 제목 (.its-nav-section-title) — 없으면 제목 없이 항목만 */
  title?: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  { items: [{ id: 'overview', label: '종합 요약', icon: LayoutGrid }] },
  {
    // 광고 API — 광고비 → 효율(광고비 ÷ 견적) → 키워드·소재 상세
    title: '광고 성과',
    items: [
      { id: 'ads', label: '매체 광고비', icon: DollarSign },
      { id: 'cat-efficiency', label: '카테고리 효율', icon: ChartLine },
      { id: 'keywords', label: '키워드 · 소재', icon: Search },
    ],
  },
  {
    // 견적 시트·견적 신청서 설문(별점·응답률·개선 의견)·고도몰 주문
    title: '견적 · 판매',
    items: [
      { id: 'quotes', label: '견적 상세', icon: FileText },
      { id: 'survey', label: '고객 설문', icon: SmilePlus },
      { id: 'purchases', label: '구매 상세', icon: ShoppingCart },
    ],
  },
  {
    // GA4 — 유입 · 전환은 예전 analytics 대시보드(화면 안 탭), 기기별 통계는 방문·견적·주문을 기기로 나눠 본다
    title: '방문 분석',
    items: [
      { id: 'analytics', label: '유입 · 전환', icon: AppWindow },
      { id: 'devices', label: '기기별 통계', icon: MonitorSmartphone },
    ],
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
  syncFailed,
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
  // 데이터는 있지만 마지막 동기화가 실패 — 받아 둔 시각의 데이터를 그대로 보여 주되, 최신이 아님을 알린다
  const stale = live && !!syncFailed;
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
        // 브랜드: 아이콘·이름 모두 종합 요약으로 (예전 analytics 대시보드는 '화면별 통계' 메뉴로 합쳐 선택 박스를 없앴다, 2026-12-02)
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
            <span className="brand-name">광고 인사이트</span>
          </a>
        </div>
      }
      footer={
        // 마케팅팀 · 배포 날짜 기준 릴리즈 (같은 날 여러 번이면 -2, -3 …)
        <>
          {!preview && (
            <span className={`upd${live && !stale ? ' live' : ''}`} data-tip={updTip} data-tip-desc={updTip ? '' : undefined} data-tip-pos="top">
              {live ? (
                <span className="upd-body">
                  <span>{updated || '취합본'} 수집</span>
                  {isSyncing ? (
                    <LiveStatus>동기화 중...</LiveStatus>
                  ) : (
                    stale && (
                      <>
                        <span>최신 동기화 실패 · 이전 데이터 표시 중</span>
                        <Button variant="link" className="btn-reload" id="btn-reload" data-btn="reload" onClick={onReload}>
                          다시 받기
                        </Button>
                      </>
                    )
                  )}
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
      {NAV_GROUPS.map((g) => (
        <NavSection key={g.title ?? 'top'} title={g.title} className="toc">
          {g.items.map(navButton)}
        </NavSection>
      ))}
      {/* 설정·연동은 등급에 있는 화면만 보인다 (주소로 들어오는 경우는 App 에서 막는다) */}
      {adminItems.length > 0 && (
        <NavSection title="설정 · 연동" className="toc">
          {adminItems.map(navButton)}
        </NavSection>
      )}
    </AppSidebar>
  );
};