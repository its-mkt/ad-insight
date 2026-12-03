import { KpiSection } from '../../components/charts/KpiCard';
import { SkelChartCard, SkelKpi, SkelTableCard } from '../../components/common/SkeletonView';
import { InKpiSlot } from './KpiSlot';

// 화면별 통계 첫 로딩 틀 — 다른 메뉴와 같은 공용 자리표시(its-ui)로 그린다. 막대 하나는 공용 SkelBar

/** KPI 카드 자리표시 묶음 — 실제 KPI(KpiSection·KpiCard)와 같은 배치, 실제 KPI 처럼 머리말 아래 자리에 그린다 */
export function SkeletonKpiCards({ count = 4 }: { /** 카드 수 */ count?: number }) {
  return (
    <InKpiSlot>
      <KpiSection>
        {Array.from({ length: count }, (_, i) => (
          <SkelKpi key={i} />
        ))}
      </KpiSection>
    </InKpiSlot>
  );
}

/** 차트 카드 자리표시 (제목 · 그래프 · 범례 자리) */
export function SkeletonChartCard(_props: { /** 예전 막대 수 (공용 자리표시는 쓰지 않는다) */ barCount?: number; title?: string }) {
  return <SkelChartCard />;
}

/** 표 카드 자리표시 — 제목 막대 + 표 줄 */
export function SkeletonTableCard({ rowCount = 5, hasHeader = true }: { /** 표 줄 수 */ rowCount?: number; /** 제목 막대를 그릴지 */ hasHeader?: boolean }) {
  return <SkelTableCard rows={rowCount} title={hasHeader} />;
}
