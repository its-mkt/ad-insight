import { useEffect, useMemo, useState } from 'react';
import { usePageAnalysis } from '../hooks/usePageAnalysis';
import type { MonthData, NamesMap } from '../types/analytics';
import type { DayRange } from '../../utils/dayRange';
import { resolvePageTitle } from '../utils/pageAnalysis';
import { Modal } from '@its-mkt/its-ui';
import { EmptyState } from './EmptyState';
import { Notice } from '../../components/common/Notice';
import { PageAnalysisResult } from './PageAnalysisResult';
import { PageAnalysisSkeleton } from './PageAnalysisSkeleton';
import { PageSearchCard } from './PageSearchCard';
import { KpiSlotContext } from './KpiSlot';

interface PageDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  /** 조회할 주소·상품번호 — 빈 문자열이면 검색칸만 보인다 */
  pageQ: string;
  pageM: string;
  /** 기간 선택 바의 일·기간 — 있으면 그 기간으로 조회 (없으면 pageM 한 달) */
  range?: DayRange | null;
  keys: string[];
  months: Record<string, MonthData>;
  names: NamesMap;
  liveUrl: string;
  /** 서랍 안에서 다른 주소를 조회할 때 (검색칸·빠른 선택·상세 표의 페이지) */
  onChangeQuery: (q: string) => void;
  /** 상세 표에서 다른 달의 페이지를 눌렀을 때 그 달로 옮긴다 */
  onSelectMonth?: (month: string) => void;
}

/**
 * URL 분석 서랍 — 주소·상품번호 하나의 조회·유입·전환을 GA4 에서 바로 조회한다.
 * 2026-12-03 'URL 분석' 탭을 없애고 이 서랍으로 합쳤다 (페이지 · 상품 탭의 버튼이나 표의 줄을 눌러 연다).
 */
export function PageDrawer({
  isOpen,
  onClose,
  pageQ,
  pageM,
  range,
  keys,
  months,
  names,
  liveUrl,
  onChangeQuery,
  onSelectMonth,
}: PageDrawerProps) {
  const [inputQ, setInputQ] = useState(pageQ);
  useEffect(() => {
    setInputQ(pageQ);
  }, [pageQ]);

  const { pageRes, pageBusy } = usePageAnalysis(
    isOpen ? pageQ : '',
    pageM,
    liveUrl,
    keys,
    months,
    range,
  );

  // 빠른 선택 — 최신 달의 많이 본 페이지·상품
  const { topPages, topGoods } = useMemo(() => {
    const latest = months[keys[keys.length - 1]];
    return {
      topPages: (latest?.pages || []).slice(0, 8).map((p) => p.pagePath),
      topGoods: (latest?.goods || []).slice(0, 5).map((g) => [g.id, names?.goods?.[g.id] || `상품 #${g.id}`] as const),
    };
  }, [months, keys, names]);

  if (!isOpen) return null;

  const { title, sub } = pageQ ? resolvePageTitle(pageQ, names) : { title: '주소 · 상품번호 조회', sub: null };
  const open = (q: string) => onChangeQuery(q);

  let body: React.ReactNode;
  if (!pageQ) {
    body = <EmptyState>위에서 페이지를 고르거나 주소·상품번호를 입력해 조회하세요.</EmptyState>;
  } else if (pageBusy || !pageRes) {
    // 조회 중이거나 첫 결과가 오기 전(창이 막 열린 순간)은 같은 로딩 모양
    body = <PageAnalysisSkeleton query={pageQ} />;
  } else if (pageRes.offline || pageRes.error) {
    body = (
      <Notice tone="warn">
        {pageRes.offline ? '이 화면에는 수집기 주소가 없어 실시간 조회를 할 수 없습니다(로컬 빌드).' : pageRes.error}
      </Notice>
    );
  } else {
    body = (
      <PageAnalysisResult
        result={pageRes}
        query={pageQ}
        fallbackMonth={pageM}
        onOpenPage={(q, m) => {
          open(q);
          if (m) onSelectMonth?.(m);
        }}
      />
    );
  }

  return (
    // its-ui Modal 을 오른쪽 서랍 모양으로 — 바탕·Esc·닫기 버튼·뒤 화면 스크롤 잠금·포커스 가두기는 Modal 이 맡는다
    <Modal open onClose={onClose} labelledBy="pageDrawerTitle" className="page-drawer" backdropClassName="page-drawer-backdrop analytics-layer">
      {/* 드로어 헤더 */}
      <div className="drawer-header">
        <div className="drawer-title-group">
          <span className="drawer-badge">URL 분석</span>
          <h3 className="drawer-title" id="pageDrawerTitle" title={title}>
            {title}
          </h3>
          {sub && <span className="drawer-sub">{sub}</span>}
        </div>
      </div>

      {/* 드로어 본문 — 검색칸 + 결과. 결과의 KPI 는 화면 머리말 아래 자리(KpiSlot)로 옮기지 않고 서랍 안에 그린다 */}
      <KpiSlotContext.Provider value={null}>
      <div className="drawer-content">
        <PageSearchCard
          inputQ={inputQ}
          topPages={topPages}
          topGoods={topGoods}
          topCategories={[]}
          onInputChange={setInputQ}
          onSubmit={open}
          onSelectQuickTag={open}
        />
        {body}
      </div>
      </KpiSlotContext.Provider>
    </Modal>
  );
}
