import { useEffect, useMemo, useState } from 'react';
import { CategoryFilter, buildCategoryFilter, matchesCategory, useCategoryFilterState } from '../../components/common/CategoryFilter';
import { PeriodNavSlot } from '../../components/common/PeriodNav';
import type { DayRange } from '../../utils/dayRange';
import { categoryFromText, goodsCategoryOf } from '../../utils/categoryText';
import { usePageAnalysis } from '../hooks/usePageAnalysis';
import type { MonthData, NamesMap } from '../types/analytics';
import { fmt } from '../utils/format';
import { EmptyState } from './EmptyState';
import { Card } from './Card';
import { Notice } from '../../components/common/Notice';
import { PageAnalysisResult } from './PageAnalysisResult';
import { PageAnalysisSkeleton } from './PageAnalysisSkeleton';
import { PageSearchCard } from './PageSearchCard';
import { SourceNotice, storeSource, type SourceLinkItem } from './SourceNotice';
import { TableWrap } from './TableWrap';

const pageSources = (siteUrl: string): SourceLinkItem[] => [
  { label: 'Google Analytics 4 API', href: 'https://analytics.google.com/' },
  storeSource(siteUrl),
  { label: 'URL·상품번호 실시간 검색 및 진입 세션별 전환율 집계 (10분 캐시)' },
];

interface PageAnalysisViewProps {
  /** 보고 있는 사이트의 쇼핑몰 주소 (출처 줄) */
  siteUrl: string;
  pageQ: string;
  pageM: string;
  /** 기간 선택 바의 일·기간 — 있으면 그 기간으로 조회 (없으면 pageM 한 달) */
  range?: DayRange | null;
  keys: string[];
  months: Record<string, MonthData>;
  names: NamesMap;
  liveUrl: string;
  onOpenPage: (query: string, month?: string) => void;
}

export function PageAnalysisView({
  siteUrl,
  pageQ,
  pageM,
  range,
  keys,
  months,
  names,
  liveUrl,
  onOpenPage,
}: PageAnalysisViewProps) {
  const [inputQ, setInputQ] = useState(pageQ);
  const catState = useCategoryFilterState();
  const { pageRes, pageBusy, fallbackSeries } = usePageAnalysis(
    pageQ,
    pageM,
    liveUrl,
    keys,
    months,
    range,
  );

  useEffect(() => {
    setInputQ(pageQ);
  }, [pageQ]);

  const latestMonth = months[keys[keys.length - 1]] || ({} as MonthData);

  // 빠른 검색 카테고리 필터 — 상품은 상품명, 카테고리 목록 페이지는 카테고리 이름으로 분류한다 (견적·판매와 같은 규칙)
  // 분류(정규식)는 달·이름표가 바뀔 때만 다시 한다 (검색칸에 칠 때마다 돌지 않게)
  const { goodsAll, catPagesAll, cats } = useMemo(() => {
    const goodsAll = (latestMonth.goods || []).map((g) => {
      const name = names?.goods?.[g.id];
      return { id: g.id, label: name || `상품 #${g.id}`, cat: goodsCategoryOf(name || g.title || '') };
    });
    const catPagesAll = (latestMonth.categories || []).map((c) => {
      const label = names?.categories?.[c.id] || (c.title || '').replace(/\s*\|\s*아이티켓$/, '') || `카테고리 ${c.id}`;
      return { id: c.id, label, cat: categoryFromText(label) };
    });
    const cats = [...goodsAll, ...catPagesAll].map((x) => x.cat).filter((c) => c !== '기타');
    return { goodsAll, catPagesAll, cats };
  }, [latestMonth, names]);
  const catFilter = buildCategoryFilter(cats, catState);
  const filtering = !!catFilter.cat1;
  const inCat = (x: { cat: string }) => !filtering || matchesCategory(x.cat, catFilter.cat1, catFilter.cat2);
  // 페이지 주소는 카테고리를 알 수 없어 카테고리를 고르면 빼고, 그 카테고리의 목록 페이지·상품을 더 많이 보여 준다
  const topPages = filtering ? [] : (latestMonth.pages || []).slice(0, 8).map((p) => p.pagePath);
  const topCategories = filtering
    ? catPagesAll.filter(inCat).slice(0, 5).map((c) => [c.id, c.label] as const)
    : [];
  const topGoods = goodsAll
    .filter(inCat)
    .slice(0, filtering ? 10 : 5)
    .map((g) => [g.id, g.label] as const);

  let bodyContent: React.ReactNode = null;
  if (!pageQ) {
    bodyContent = (
      <Card className="card-empty" id="sectionPageEmpty">
        <EmptyState>
          위에서 페이지를 고르거나 주소·상품번호를 입력해 조회하세요.
        </EmptyState>
      </Card>
    );
  } else if (pageBusy || !pageRes) {
    bodyContent = <PageAnalysisSkeleton query={pageQ} />;
  } else if (pageRes.offline || pageRes.error) {
    const why = pageRes.offline
      ? '이 화면에는 수집기 주소가 없어 실시간 조회를 할 수 없습니다(로컬 빌드). 저장된 상위 50개 페이지 데이터로만 보여 드립니다.'
      : pageRes.error;
    const has = fallbackSeries.some((r) => r.views != null);
    bodyContent = (
      <Card className="card-page-fallback" id="sectionPageFallback">
        <Notice tone="warn" className="mb-sm">{why}</Notice>
        {has ? (
          <TableWrap>
            <table>
              <thead>
                <tr>
                  <th>월</th>
                  <th className="num">조회수</th>
                  <th className="num">방문자</th>
                </tr>
              </thead>
              <tbody>
                {fallbackSeries
                  .filter((r) => r.ok)
                  .map((r) => (
                    <tr key={r.month}>
                      <td>{r.month}</td>
                      <td className="num">{fmt(r.views)}</td>
                      <td className="num">{fmt(r.users)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </TableWrap>
        ) : (
          <EmptyState>저장된 상위 페이지에 없는 주소입니다.</EmptyState>
        )}
      </Card>
    );
  } else {
    bodyContent = (
      <PageAnalysisResult
        result={pageRes}
        query={pageQ}
        fallbackMonth={pageM}
        variant="page"
        onOpenPage={onOpenPage}
      />
    );
  }

  return (
    <>
      {/* 빠른 검색 카테고리 필터는 다른 화면처럼 위 기간 바에 둔다 (월은 기간 바의 기준월을 그대로 쓴다) */}
      <PeriodNavSlot active={!!catFilter.cat1} onReset={() => catState.setCat1('')}>
        <CategoryFilter filter={catFilter} />
      </PeriodNavSlot>

      <PageSearchCard
        inputQ={inputQ}
        topPages={topPages}
        topGoods={topGoods}
        topCategories={topCategories}
        onInputChange={setInputQ}
        onSubmit={(q) => onOpenPage(q, pageM)}
        onSelectQuickTag={(q) => onOpenPage(q, pageM)}
      />

      {bodyContent}

      <SourceNotice sources={pageSources(siteUrl)} />
    </>
  );
}
