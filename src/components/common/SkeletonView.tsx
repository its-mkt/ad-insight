import React from 'react';
import { Heading, SkelBar, SkelTable, SkelChartCard, SkelList } from '@its-mkt/its-ui';
import { KpiSection } from '../charts/KpiCard';

// 자리표시 막대·표 줄·표·차트 카드·막대 목록은 its-ui 것을 그대로 쓴다 (클래스 .its-skeleton*)
export { SkelBar, SkelRows, SkelTable, SkelChartCard, SkelList, type SkelBarProps, type SkelRowsProps } from '@its-mkt/its-ui';
const Bar = SkelBar;

interface SkeletonViewProps {
  /** KPI 자리 수 (기본 4) */
  kpis?: number;
  /** 화면 제목은 데이터 없이도 알 수 있으므로 그대로 보여 준다 */
  title: string;
  /** dashboard: KPI + 차트 2개 + 표 / table: 표 위주 화면 (키워드 · 데이터 연결) */
  variant?: 'dashboard' | 'table';
}

/** KPI 카드 한 칸 자리표시 — 첫 로딩(SkeletonView)과 화면 안에서 값을 받는 동안 같이 쓴다 */
export const SkelKpi: React.FC = () => (
  <div className="its-kpi-card skel-kpi">
    <Bar width="55%" height="0.75rem" />
    <Bar width="70%" height="1.5rem" className="skel-kpi-v" />
    <Bar width="40%" height="0.75rem" />
  </div>
);

const ListCard: React.FC = () => (
  <div className="its-card its-skeleton-card">
    <Bar width="40%" height="1rem" />
    <SkelList />
  </div>
);

/** 표 카드 자리표시 — 카드 안에 제목 막대 + 표 모양 (첫 로딩·화면 안 로딩 공용) */
export const SkelTableCard: React.FC<{
  /** 표 줄 수 */
  rows: number;
  /** 제목 막대를 그릴지 (기본 true) */
  title?: boolean;
}> = ({ rows, title = true }) => (
  <div className="its-card its-skeleton-card">
    {title && <Bar width="30%" height="1rem" />}
    <SkelTable rows={rows} />
  </div>
);
const TableCard = SkelTableCard;

/** 첫 데이터가 오기 전(캐시 없음) 실제 화면과 같은 틀로 회색 자리표시를 보여 준다 */
export const SkeletonView: React.FC<SkeletonViewProps> = ({ title, variant = 'dashboard', kpis = 4 }) => (
  <div className="view on skel-view" aria-busy>
    <span className="its-sr-only" role="status">
      {title} 데이터를 불러오는 중입니다.
    </span>
    <Heading accent size="2xl" aria-hidden="true" description={<Bar width="18rem" height="0.875rem" className="skel-desc" />}>
      {title}
    </Heading>

    <div aria-hidden="true">
      {variant === 'dashboard' && (
        <>
          <KpiSection className={kpis > 4 ? 'kpi-list kpi-folded' : undefined}>
            {Array.from({ length: kpis }, (_, i) => (
              <SkelKpi key={i} />
            ))}
          </KpiSection>
          <div className="grid">
            {Array.from({ length: 2 }, (_, i) => (
              <SkelChartCard key={i} />
            ))}
          </div>
          <div className="grid">
            <ListCard />
            <ListCard />
          </div>
        </>
      )}
      <TableCard rows={variant === 'table' ? 8 : 5} />
    </div>
  </div>
);
