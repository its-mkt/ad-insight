import React from 'react';
import { AppHeader } from '@its-mkt/its-ui';
import { Search } from 'lucide-react';
import { HeaderProfileMenu } from './HeaderProfileMenu';
import { Button } from '../common/Button';
import type { ThemeMode } from '../../utils/theme';
import type { ViewId } from '../../types/dashboard';

interface HeaderProps {
  title: string;
  /** 제목 오른쪽에 함께 보여 줄 값 (예: 검색어) */
  titleDetail?: string;
  /** 제목 오른쪽 값 옆에 둘 버튼 (예: 검색어 즐겨찾기) */
  titleAction?: React.ReactNode;
  /** 지금 고른 테마 (프로필 메뉴 표시용) */
  themeMode?: ThemeMode;
  /** 프로필 메뉴에서 테마를 고를 때 (없으면 메뉴에 테마 줄을 두지 않는다) */
  onThemeMode?: (mode: ThemeMode) => void;
  /** 프로필 메뉴의 바로가기(계정 관리 등)로 화면을 옮길 때 (없으면 바로가기를 두지 않는다) */
  onNavigate?: (view: ViewId) => void;
  /** 헤더 로그인 버튼 → 로그인 모달 */
  onLogin: () => void;
  /** 헤더 검색 버튼 → 검색창 */
  onSearch: () => void;
}

/**
 * 앱 헤더 (its-ui AppHeader) — "광고 & 견적 대시보드 / 지금 화면" 제목, 오른쪽 검색·프로필.
 * 휴대폰 메뉴 버튼은 AppHeader 가 AppShell 의 사이드바를 보고 스스로 그린다
 */
export const Header: React.FC<HeaderProps> = ({ title, titleDetail, titleAction, themeMode, onThemeMode, onNavigate, onLogin, onSearch }) => (
  <AppHeader
    titlePrefix="광고 & 견적 대시보드"
    title={
      <span className="crumb" id="crumb">
        {title}
        {titleDetail && (
          <span className="crumb-detail" title={titleDetail}>
            &quot;{titleDetail}&quot;
          </span>
        )}
        {titleAction}
      </span>
    }
    actions={
      <>
        <Button iconOnly icon={Search} className="btn-search" id="btn-search" data-btn="search" aria-label="검색" title="검색 (Ctrl+K)" onClick={onSearch} />
        {/* 헤더 프로필 & 로그인 유도 버튼 (맨 오른쪽) */}
        <HeaderProfileMenu onLogin={onLogin} themeMode={themeMode} onThemeMode={onThemeMode} onNavigate={onNavigate} />
      </>
    }
  />
);
