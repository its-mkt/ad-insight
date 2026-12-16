import React from 'react';
import { AppHeader } from '@its-mkt/its-ui';
import { Search, SquareArrowRightExit } from 'lucide-react';
import { HeaderProfileMenu } from './HeaderProfileMenu';
import { Button } from '../common/Button';
import type { ThemeMode } from '../../utils/theme';

interface HeaderProps {
  title: string;
  /** 제목 오른쪽에 함께 보여 줄 값 (예: 검색어) */
  titleDetail?: string;
  /** 제목 오른쪽 값 옆에 둘 버튼 (예: 검색어 즐겨찾기) */
  titleAction?: React.ReactNode;
  /** 수집 상태 (Layout/SyncStatus) — 내보내기 버튼 왼쪽. 로그인 전에는 두지 않는다 */
  syncStatus?: React.ReactNode;
  /** 지금 고른 테마 (프로필 메뉴 표시용) */
  themeMode?: ThemeMode;
  /** 프로필 메뉴에서 테마를 고를 때 (없으면 메뉴에 테마 줄을 두지 않는다) */
  onThemeMode?: (mode: ThemeMode) => void;
  /** 헤더 로그인 버튼 → 로그인 모달 */
  onLogin: () => void;
  /** 헤더 검색 버튼 → 검색창 */
  onSearch: () => void;
  /** 헤더 내보내기(엑셀·PDF) 버튼 → 내보내기 창 (없으면 버튼을 두지 않는다 — 설정·운영 화면, 로그인 전) */
  onExport?: () => void;
}

/**
 * 앱 헤더 (its-ui AppHeader) — "광고 & 견적 대시보드 / 지금 화면" 제목, 오른쪽 수집 상태·내보내기·검색·프로필.
 * 휴대폰 메뉴 버튼은 AppHeader 가 AppShell 의 사이드바를 보고 스스로 그린다
 */
export const Header: React.FC<HeaderProps> = ({ title, titleDetail, titleAction, syncStatus, themeMode, onThemeMode, onLogin, onSearch, onExport }) => (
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
        {syncStatus}
        {onExport && (
          // 아이콘만으로는 업로드·공유로 읽힐 수 있어 PC 는 "내보내기" 글자를 함께 (휴대폰 배치는 아이콘만 — _layout.scss .btn-export)
          <Button icon={SquareArrowRightExit} className="btn-export" id="btn-export" data-btn="export-excel" aria-label="내보내기 (엑셀·PDF)" title="내보내기 (엑셀·PDF)" onClick={onExport}>
            <span className="btn-export-label">내보내기</span>
          </Button>
        )}
        <Button iconOnly icon={Search} className="btn-search" id="btn-search" data-btn="search" aria-label="검색" title="검색 (Ctrl+K)" onClick={onSearch} />
        {/* 헤더 프로필 & 로그인 유도 버튼 (맨 오른쪽) */}
        <HeaderProfileMenu onLogin={onLogin} themeMode={themeMode} onThemeMode={onThemeMode} />
      </>
    }
  />
);
