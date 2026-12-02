import { ExternalLink } from 'lucide-react';
import { usePageAnalysis } from '../hooks/usePageAnalysis';
import type { MonthData, NamesMap } from '../types/analytics';
import { resolvePageTitle } from '../utils/pageAnalysis';
import { Modal } from '@its-mkt/its-ui';
import { Button } from './Button';
import { PageAnalysisResult } from './PageAnalysisResult';
import { PageAnalysisSkeleton } from './PageAnalysisSkeleton';

interface PageDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  pageQ: string;
  pageM: string;
  keys: string[];
  months: Record<string, MonthData>;
  names: NamesMap;
  liveUrl: string;
  onOpenFullPage?: (q: string, m?: string) => void;
}

export function PageDrawer({
  isOpen,
  onClose,
  pageQ,
  pageM,
  keys,
  months,
  names,
  liveUrl,
  onOpenFullPage,
}: PageDrawerProps) {
  const { pageRes, pageBusy } = usePageAnalysis(
    isOpen ? pageQ : '',
    pageM,
    liveUrl,
    keys,
    months,
  );

  if (!isOpen) return null;

  const { title, sub } = resolvePageTitle(pageQ, names);

  return (
    // its-ui Modal 을 오른쪽 서랍 모양으로 — 바탕·Esc·닫기 버튼·뒤 화면 스크롤 잠금·포커스 가두기는 Modal 이 맡는다
    <Modal open onClose={onClose} labelledBy="pageDrawerTitle" className="page-drawer" backdropClassName="page-drawer-backdrop analytics-layer">
        {/* 드로어 헤더 */}
        <div className="drawer-header">
          <div className="drawer-title-group">
            <span className="drawer-badge">상세 성과 분석</span>
            <h3 className="drawer-title" id="pageDrawerTitle" title={title}>
              {title}
            </h3>
            {sub && <span className="drawer-sub">{sub}</span>}
          </div>

          <div className="drawer-actions">
            {onOpenFullPage && (
              <Button
                className="btn-drawer-ext"
                title="전체 페이지 분석 화면으로 이동"
                onClick={() => {
                  onClose();
                  onOpenFullPage(pageQ, pageM);
                }}
                icon={<ExternalLink size={15} />}
              >
                전체 화면
              </Button>
            )}
          </div>
        </div>

        {/* 드로어 본문 콘텐츠 */}
        <div className="drawer-content">
          {/* 조회 중이거나 첫 결과가 오기 전(창이 막 열린 순간)은 같은 로딩 모양 */}
          {pageBusy || !pageRes ? (
            <PageAnalysisSkeleton query={pageQ} />
          ) : (
            <PageAnalysisResult
              result={pageRes}
              query={pageQ}
              fallbackMonth={pageM}
              variant="drawer"
              onOpenPage={(q, m) => {
                if (onOpenFullPage) {
                  onClose();
                  onOpenFullPage(q, m);
                }
              }}
            />
          )}
        </div>
    </Modal>
  );
}
