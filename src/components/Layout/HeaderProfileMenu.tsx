import React, { useRef, useState } from 'react';
import { useDismiss } from '../../hooks/useDismiss';
import { useAuth } from '../../context/AuthContext';
import { ArrowLeftRight, LogOut, Palette, Settings, User, Users, type LucideIcon } from 'lucide-react';
import { SkelBar } from '../common/SkeletonView';
import { Avatar } from '../common/Avatar';
import { StatusBadge } from '../common/StatusBadge';
import { SegmentedControl } from '../common/SegmentedControl';
import { AccountSettings } from './AccountSettings';
import { GW_AUTH } from '../../lib/gwAuth';
import { ROLE_LABEL } from '../../lib/permissions';
import type { ThemeMode } from '../../utils/theme';
import type { ViewId } from '../../types/dashboard';

interface HeaderProfileMenuProps {
  /** 미로그인 상태에서 누르면 로그인 모달을 연다 */
  onLogin: () => void;
  /** 지금 고른 테마 */
  themeMode?: ThemeMode;
  /** 메뉴에서 테마를 고를 때 (없으면 테마 줄을 두지 않는다) */
  onThemeMode?: (mode: ThemeMode) => void;
  /** 관리자 바로가기(계정 관리)로 화면을 옮길 때 (없으면 바로가기를 두지 않는다) */
  onNavigate?: (view: ViewId) => void;
}

/** 메뉴 한 줄 — 아이콘 + 이름 */
const MenuItem: React.FC<{ icon: LucideIcon; label: string; btn: string; onClick: () => void }> = ({ icon: Icon, label, btn, onClick }) => (
  <button type="button" role="menuitem" className="pm-item" data-btn={btn} onClick={onClick}>
    <Icon size="1rem" aria-hidden="true" />
    <span>{label}</span>
  </button>
);

/** 테마 고르기 — 라이트·다크 둘만 (2026-11-19 사용자 결정: 시스템을 빼 메뉴 폭을 줄임) */
const THEME_OPTIONS: { value: ThemeMode; label: string; title: string }[] = [
  { value: 'light', label: '라이트', title: '밝은 화면' },
  { value: 'dark', label: '다크', title: '어두운 화면' },
];

/** 아직 고르지 않아 시스템 설정을 따르는 중이면, 지금 보이는 쪽(라이트·다크)을 선택된 것으로 보여 준다 */
const shownThemeMode = (mode: ThemeMode): ThemeMode =>
  mode !== 'system' ? mode : window.matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light';

export const HeaderProfileMenu: React.FC<HeaderProfileMenuProps> = ({ onLogin, themeMode = 'system', onThemeMode, onNavigate }) => {
  const { user, isLoggedIn, role, can, isSignedIn, loading, logout } = useAuth();
  /** cafe24 빌드에서 그룹웨어 로그인으로 보는 중 (앱 계정 없음) */
  const isGroupware = GW_AUTH && !!user?.id.startsWith('gw:');
  // 승인된 일반 계정도 로그인한 상태라 프로필·로그아웃을 보여 준다 (관리자 표시만 다르다)
  const roleLabel = (role && ROLE_LABEL[role]) || ROLE_LABEL.member!;
  const [open, setOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // 바깥 클릭·Esc 로 닫기
  useDismiss(containerRef, open, () => setOpen(false));

  // 저장된 로그인 세션을 확인하는 동안은 버튼 자리만 잡아 둔다
  if (loading) {
    return (
      <div className="profile-menu" aria-busy="true">
        <SkelBar width="2.25rem" height="2.25rem" />
      </div>
    );
  }

  /** 메뉴를 닫고 할 일을 한다 */
  const pick = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };

  return (
    <div ref={containerRef} className="profile-menu">
      {/* 헤더 프로필 트리거 버튼 */}
      <button
        type="button"
        className={`its-btn ic header-profile-btn${isSignedIn ? ' on' : ''}`}
        id="btn-profile"
        data-btn="profile"
        onClick={() => (isSignedIn ? setOpen((v) => !v) : onLogin())}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={isSignedIn ? '사용자 프로필' : '관리자 로그인'}
        title={isSignedIn ? `${user?.name || user?.email} (${roleLabel})` : '관리자 로그인'}
      >
        {isSignedIn ? (
          <>
            <Avatar src={user?.avatarUrl} name={user?.name || user?.email} />
          </>
        ) : (
          <>
            <User size="0.875rem" />
            <span>로그인</span>
          </>
        )}
      </button>

      {/* 계정 메뉴 — 내 정보 · 계정 · 테마 · (관리자 바로가기) · 로그아웃 */}
      {open && isSignedIn && (
        <div role="menu" className="pm-pop" aria-label="계정 메뉴">
          <div className="pm-user">
            <Avatar src={user?.avatarUrl} name={user?.name || user?.email} size="lg" as="div" />
            <div className="pm-user-info">
              {/* 등급 뱃지는 이름 바로 오른쪽에 붙인다 (이메일이 줄 전체 폭을 쓰게) */}
              <div className="pm-user-head">
                <span className="pm-user-name">{user?.name || roleLabel}</span>
                <StatusBadge level={isLoggedIn ? 'ok' : 'neutral'} size="sm">
                  {roleLabel}
                </StatusBadge>
              </div>
              <div className="pm-user-email">{user?.email}</div>
            </div>
          </div>

          <div className="pm-group" role="group" aria-label="계정">
            {/* cafe24 빌드의 그룹웨어 열람은 이 앱 계정이 없다 — 계정 설정 대신 관리자 로그인(기존 계정) */}
            {isGroupware ? (
              <MenuItem icon={User} label="관리자 로그인" btn="admin-login" onClick={pick(onLogin)} />
            ) : (
              <MenuItem icon={Settings} label="내 계정 설정" btn="account-settings" onClick={pick(() => setSettingsOpen(true))} />
            )}
          </div>

          {onThemeMode && (
          <div className="pm-group pm-theme" role="group" aria-label="테마">
            <span className="pm-theme-label">
              <Palette size="1rem" aria-hidden="true" />
              테마
            </span>
            <SegmentedControl<ThemeMode> size="sm" options={THEME_OPTIONS} value={shownThemeMode(themeMode)} onChange={onThemeMode} />
          </div>
          )}

          {can('members') && onNavigate && (
            <div className="pm-group" role="group" aria-label="관리자">
              <MenuItem icon={Users} label="계정 관리" btn="menu-members" onClick={pick(() => onNavigate('members'))} />
            </div>
          )}

          <div className="pm-group" role="group">
            {/* cafe24 의 관리자 로그인은 관리자만 로그아웃하고 그룹웨어 계정(등급은 계정 관리의 그룹웨어 직원 등급)으로 돌아가므로 이름을 그에 맞춘다 (2026-12-02 사용자 결정) */}
            {GW_AUTH && !isGroupware ? (
              <MenuItem icon={ArrowLeftRight} label="그룹웨어 계정으로 전환" btn="logout" onClick={pick(() => void logout())} />
            ) : (
              <MenuItem icon={LogOut} label="로그아웃" btn="logout" onClick={pick(() => void logout())} />
            )}
          </div>
        </div>
      )}

      <AccountSettings open={settingsOpen && isSignedIn} onClose={() => setSettingsOpen(false)} roleLabel={roleLabel} />
    </div>
  );
};
