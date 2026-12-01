import { FileSpreadsheet, Moon, Search, Sun } from 'lucide-react';
import { AppHeader, SegmentedControl } from '@its-mkt/its-ui';
import { Button } from './Button';

interface HeaderProps {
  /** 지금 화면 이름 (경로의 마지막 칸) — 화면 머리말과 같은 이름 */
  title: string;
  isDark: boolean;
  onToggleTheme: () => void;
  /** 헤더 검색 버튼 → 검색 창 */
  onSearch: () => void;
  onExportExcel?: () => void;
}

/**
 * 상단 헤더 (its-ui AppHeader) — 왼쪽 '대시보드 이름 / 화면 이름', 오른쪽 검색 · (엑셀) · 테마.
 * 휴대폰 메뉴 버튼은 AppHeader 가 사이드바가 있을 때 알아서 그린다. 마지막 갱신 시각은 사이드바 아래.
 */
export function Header({ title, isDark, onToggleTheme, onSearch, onExportExcel }: HeaderProps) {
  return (
    <AppHeader
      className="top"
      titlePrefix="방문 & 전환 대시보드"
      title={<span id="crumb">{title}</span>}
      actions={
        <>
          <Button
            className="icon top-search"
            id="btnSearch"
            aria-label="검색"
            title="검색 (Ctrl+K)"
            onClick={onSearch}
            icon={<Search size={18} aria-hidden="true" />}
          />

          {onExportExcel && (
            <Button
              className="btn-excel"
              id="btnExportExcel"
              title="현재 화면의 실적 데이터를 엑셀(.xlsx)로 다운로드합니다"
              onClick={onExportExcel}
              icon={<FileSpreadsheet size={15} aria-hidden="true" />}
            >
              엑셀 다운로드
            </Button>
          )}

          {/* 테마 — its-ui 문서 사이트와 같은 아이콘 두 칸 (라이트 · 다크) */}
          <SegmentedControl<'light' | 'dark'>
            className="theme-seg"
            id="theme"
            iconOnly
            aria-label="테마"
            value={isDark ? 'dark' : 'light'}
            onChange={(v) => (v === 'dark') !== isDark && onToggleTheme()}
            options={[
              { value: 'light', title: '라이트 모드', label: <Sun size={14} aria-label="라이트 모드" /> },
              { value: 'dark', title: '다크 모드', label: <Moon size={14} aria-label="다크 모드" /> },
            ]}
          />
        </>
      }
    />
  );
}
