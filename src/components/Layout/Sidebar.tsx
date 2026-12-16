import React from 'react';
import type { DashboardData, SiteId, SyncStatus, ViewId } from '../../types/dashboard';
import { SegmentedControl, type SegmentOption } from '../common/SegmentedControl';
import { SITE_ENABLED } from '../../utils/route';
import { useAuth } from '../../context/AuthContext';
import { isPermissionView, VIEW_PERMISSION } from '../../lib/permissions';
import { Activity, AppWindow, ChartColumnIncreasing, ChartLine, ClipboardList, Database, DollarSign, FileText, LayoutGrid, Mail, MessageSquareText, MonitorSmartphone, Search, ShoppingCart, SmilePlus, UserCog, type LucideIcon } from 'lucide-react';
import { AppSidebar, LiveStatus, NavItem as ItsNavItem, NavSection } from '@its-mkt/its-ui';
import { useMembers } from '../../hooks/useMembers';
import { reloadProposals, useProposals } from '../../hooks/useProposals';
import { useVisiblePolling } from '../../hooks/useVisiblePolling';
import { ProposalNewDot } from '../proposals/ProposalParts';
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

/** 대시보드 메뉴 묶음 — 묶음 제목은 광고 · 견적 · 판매 · 방문 · 운영 · 관리(ADMIN_NAV_ITEMS) 3개로 둔다 (12-07 '대시보드'·'설정 · 연동'에서 이름 바꿈) (2026-12-04 사용자 지시) */
interface NavGroup {
  /** 묶음 제목 (.its-nav-section-title) */
  title: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    // 순서는 종합 요약 KPI 카드 순서와 같다 — 광고비 → 견적(+고객 설문) → 효율(광고비 ÷ 견적) → 키워드·소재 상세
    title: '광고 · 견적',
    items: [
      { id: 'overview', label: '종합 요약', icon: LayoutGrid },
      { id: 'ads', label: '매체 광고비', icon: DollarSign },
      { id: 'quotes', label: '견적 현황', icon: FileText },
      // 견적 신청서 설문 창의 별점·응답률·개선 의견
      { id: 'survey', label: '고객 설문', icon: SmilePlus },
      { id: 'cat-efficiency', label: '카테고리 효율', icon: ChartLine },
      { id: 'keywords', label: '키워드 · 소재', icon: Search },
    ],
  },
  {
    // 고도몰 판매·기기별 방문·GA4 유입 (유입 · 전환은 예전 analytics 대시보드, 화면 안 탭으로 나뉜다)
    title: '판매 · 방문',
    items: [
      { id: 'purchases', label: '판매 현황', icon: ShoppingCart },
      { id: 'devices', label: '기기별 현황', icon: MonitorSmartphone },
      { id: 'analytics', label: '유입 · 전환', icon: AppWindow },
      // 스티비 주소록 구독자 (2026-12-07)
      { id: 'newsletter', label: '뉴스레터', icon: Mail },
    ],
  },
];

/** 운영 · 관리 메뉴 — 개선 제안은 모든 등급, 나머지는 등급에 있는 화면만 보인다 (권한 표는 lib/permissions) */
const ADMIN_NAV_ITEMS: NavItem[] = [
  // 광고에 남긴 제안·답글·처리 상태 — 뷰어에게는 이 메뉴 하나만 보인다 (2026-12-16)
  { id: 'proposals', label: '개선 제안', icon: MessageSquareText },
  { id: 'data', label: '데이터 연결', icon: Database },
  { id: 'admin', label: '견적 데이터 관리', icon: ClipboardList },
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
  const { can, canView, user } = useAuth();
  // 계정 관리 메뉴 옆 승인 대기 건수 — 계정 관리 권한이 있을 때만 명단을 받는다
  const { pending } = useMembers(can('members'));
  // 개선 제안 메뉴 옆 미처리(대기·검토 중) 건수
  const proposalUser = canView && !preview && user ? user.id : '';
  const { open: openProposals, fresh } = useProposals(site, proposalUser);
  // 다른 직원이 남긴 답글을 메뉴에서 알 수 있게 5분마다 다시 받는다
  useVisiblePolling(() => void reloadProposals(site), 5 * 60 * 1000, { enabled: !!proposalUser, onVisible: false, restartKey: `${site}|${proposalUser}` });
  const proposalTitle = [fresh.size > 0 && `새 글 ${fresh.size}건`, openProposals > 0 && `미처리 ${openProposals}건`].filter(Boolean).join(' · ');
  const countOf = (id: ViewId): number | undefined => (id === 'members' ? pending : id === 'proposals' ? openProposals : undefined);
  // 운영 · 관리 — 권한이 필요 없는 화면(개선 제안)은 늘, 나머지는 등급에 있는 화면만
  const adminItems = ADMIN_NAV_ITEMS.filter((item) => !isPermissionView(item.id) || can(VIEW_PERMISSION[item.id]));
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
      label={
        item.id === 'proposals' && fresh.size > 0 ? (
          <>
            {item.label}
            <ProposalNewDot />
          </>
        ) : (
          item.label
        )
      }
      active={currentView === item.id}
      count={countOf(item.id)}
      title={item.id === 'members' && pending > 0 ? `승인 대기 ${pending}건` : item.id === 'proposals' ? proposalTitle || undefined : undefined}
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
        // 수집 상태 배지(연결된 뒤에만) + 배포 날짜 기준 릴리즈 (같은 날 여러 번이면 -2, -3 …)
        // 잠깐 지나가는 상태(연결 중·연동 지연·동기화 중)는 버전 오른쪽에 둔다
        <>
          {!preview && live && (
            <span className={`upd${!stale ? ' live' : ''}`} data-tip={updTip} data-tip-desc={updTip ? '' : undefined} data-tip-pos="top">
              <span className="upd-body">
                <span>{updated || '취합본'} 수집</span>
                {!isSyncing && stale && (
                  <>
                    <span>최신 동기화 실패 · 이전 데이터 표시 중</span>
                    <Button variant="link" className="btn-reload" id="btn-reload" data-btn="reload" onClick={onReload}>
                      다시 받기
                    </Button>
                  </>
                )}
              </span>
            </span>
          )}
          <span className="sfoot-ver">
            <span className="rel" title={__APP_COMMIT__ ? `커밋 ${__APP_COMMIT__}` : undefined}>
              {__APP_RELEASE__}
            </span>
            {!preview && live && isSyncing && <LiveStatus>동기화 중...</LiveStatus>}
            {!preview && !live && (
              <>
                {status === 'error' ? <span className="sfoot-warn">연동 지연 (자동 재시도 중)</span> : <LiveStatus>실데이터 연결 중...</LiveStatus>}
                <Button variant="link" className="btn-reload" id="btn-reload" data-btn="reload" onClick={onReload}>
                  지금 새로고침
                </Button>
              </>
            )}
          </span>
        </>
      }
    >
      <div className="site-switch">
        <SegmentedControl<SiteId> id="seg-site" options={siteOptions()} value={site} onChange={onSiteChange} />
      </div>
      {NAV_GROUPS.map((g) => (
        <NavSection key={g.title} title={g.title} className="toc">
          {g.items.map(navButton)}
        </NavSection>
      ))}
      {/* 운영 · 관리는 개선 제안 + 등급에 있는 화면만 보인다 (주소로 들어오는 경우는 App 에서 막는다) */}
      {adminItems.length > 0 && (
        <NavSection title="운영 · 관리" className="toc">
          {adminItems.map(navButton)}
        </NavSection>
      )}
    </AppSidebar>
  );
};