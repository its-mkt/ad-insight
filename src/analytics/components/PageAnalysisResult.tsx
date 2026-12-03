import type { PageAnalysisResult as PageAnalysisData } from '../types/analytics';
import { SUSP_MIN_PV, SUSP_RATIO } from '../utils/metrics';
import { buildPageDailySeries, buildPageKpis } from '../utils/pageAnalysis';
import { rangeLabel } from '../../utils/dayRange';
import { CardChartTableTabs } from '../../components/common/SegmentedControl';
import { useChartTableMode } from '../../hooks/useChartTableMode';
import { DailyChart } from './BarChart';
import { DailyTable } from './DailyTable';
import { Card } from './Card';
import { CardHeader } from './CardHeader';
import { EmptyState } from './EmptyState';
import { KpiCardsGrid } from './KpiCardsGrid';
import { Notice } from '../../components/common/Notice';
import { PageAnalysisDetails } from './PageAnalysisDetails';

interface PageAnalysisResultProps {
  result: PageAnalysisData;
  query: string;
  /** 결과에 month가 없을 때 쓸 월 */
  fallbackMonth: string;
  /** page: URL 분석 화면, drawer: 슬라이드오버 서랍 */
  variant: 'page' | 'drawer';
  onOpenPage: (query: string, month?: string) => void;
}

/** 페이지 분석 결과 본문 (KPI + 일별 조회수 + 상세 표) — URL 분석 화면·서랍 공용 */
export function PageAnalysisResult({
  result: r,
  query,
  fallbackMonth,
  variant,
  onOpenPage,
}: PageAnalysisResultProps) {
  const isDrawer = variant === 'drawer';
  // 화면별 통계는 표를 먼저 보여 주고 그래프는 전환으로 (2026-12-02 사용자 요청)
  const [dailyMode, setDailyMode] = useChartTableMode('table');
  const t = r.total || {};
  const views = t.screenPageViews || 0;
  const rMonth = r.month || fallbackMonth;
  // 일·기간 조회면 '2026.12.01 ~ 12.02', 아니면 달
  const periodText = r.from && r.to ? rangeLabel({ from: r.from, to: r.to }) : rMonth;
  const q = r.q || query;

  if (!views) {
    return (
      <div className="its-card">
        <EmptyState>
          {isDrawer
            ? `“${q}”의 ${periodText} 조회 기록이 없습니다.`
            : `“${q}” 이(가) 포함된 페이지의 ${periodText} 조회 기록이 없습니다.`}
          <br />
          주소 일부나 상품번호를 확인해 보세요.
        </EmptyState>
      </div>
    );
  }

  const { dates, views: sv } = buildPageDailySeries(r, rMonth);
  const ratio = t.activeUsers ? views / t.activeUsers : 0;
  const kpiItems = buildPageKpis(r);

  const ago = r.at
    ? Math.max(0, Math.round((Date.now() - new Date(r.at).getTime()) / 60000))
    : 0;
  const fetchedSub = (
    <>
      {periodText}
      {r.partial ? ' 진행 중' : ''} ·{' '}
      {ago < 1 ? '방금' : `${ago}분 전`} 조회
    </>
  );

  const dailyModeTabs = (
    <CardChartTableTabs id={isDrawer ? 'seg-drawer-daily-mode' : 'seg-page-daily-mode'} value={dailyMode} onChange={setDailyMode} />
  );
  const dailyBody =
    dailyMode === 'chart' ? (
      <DailyChart vals={sv} dates={dates} unit="" />
    ) : (
      <DailyTable dates={dates} columns={[{ key: 'views', label: '조회수', vals: sv }]} footUnit="회" footBasis="산출 근거: GA4 페이지뷰" />
    );

  const body = (
    <>
      {ratio > SUSP_RATIO && views > SUSP_MIN_PV && (
        <Notice tone="warn">
          방문자 1명당 조회수가 {ratio.toFixed(1)}배입니다. 내부 새로고침·자동 접속일 수 있습니다
          {isDrawer ? '.' : '(회사 IP 제외 설정 전 데이터에는 직원 접속이 섞여 있습니다).'}
        </Notice>
      )}
      {r.rangeUnsupported && (
        <Notice tone="warn">
          수집기(Apps Script)가 아직 일·기간 조회를 지원하지 않아 {rMonth} 전체로 표시합니다. 수집기를 새 버전으로 배포하면 고른 기간으로 보입니다.
        </Notice>
      )}
      {r.rangeAdjusted && <Notice tone="warn">고른 기간이 수집 범위(수집 시작~오늘)를 벗어나 {periodText} 로 맞춰 표시합니다.</Notice>}
      {!isDrawer && (r.errors || []).length > 0 && (
        <Notice tone="warn">일부 항목을 가져오지 못했습니다: {(r.errors || []).join(' / ')}</Notice>
      )}

      <KpiCardsGrid
        id={isDrawer ? 'kpisPageDrawer' : 'kpisPageAnalysis'}
        ariaLabel="페이지 분석 핵심 지표"
        items={kpiItems}
      />

      {isDrawer ? (
        <Card
          className="card-page-daily-views"
          id="sectionDrawerDailyViews"
        >
          <CardHeader title="일별 조회수" sub={<>({fetchedSub})</>} actions={dailyModeTabs} />
          {dailyBody}
        </Card>
      ) : (
        <Card
          className="card-page-daily-views"
          id="sectionPageDailyViews"
          labelledBy="headingPageDailyViews"
        >
          <h2 id="headingPageDailyViews">
            <span>
              일별 조회수 — “{q}”{' '}
              <span className="sub-title">{fetchedSub}</span>
            </span>
            {dailyModeTabs}
          </h2>
          {dailyBody}
        </Card>
      )}

      <PageAnalysisDetails
        result={r}
        currentMonth={rMonth}
        query={query}
        onOpenPage={onOpenPage}
      />
    </>
  );

  return isDrawer ? <div className="drawer-body-inner">{body}</div> : body;
}
