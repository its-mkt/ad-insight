import React from 'react';
import type { SiteId } from '../../types/dashboard';
import { DEVICE_COLORS, DEVICE_KEYS, DEVICE_LABELS, ga4MonthsUntil, loadGa4Devices, type Ga4DeviceMonth } from '../../data/deviceStats';
import { useAsyncData } from '../../hooks/useAsyncData';
import { fmt, mLabel, sumBy, THIS_M } from '../../utils/format';
import { SourceBarChart } from '../charts/SourceBarChart';
import { Card } from '../common/Card';
import { SkelList } from '../common/SkeletonView';
import { ViewLink } from '../common/ViewLink';

interface DeviceShareCardProps {
  site: SiteId;
  /** 기간의 달들 — 없으면 수집된 모든 달 (전체 기간) */
  months?: string[];
  /** 카드 부제의 기간 글자 (GA4 기기 값은 달 단위로만 수집된다) */
  periodLabel: string;
  /** 진행 중인 달을 뺀다 — 뷰어는 오늘 값이 섞인 달 합계를 보지 않는다 (기기별 현황과 같은 기준) */
  hideLiveMonth?: boolean;
}

/** 기기별 방문 비중 — 기기별 현황 KPI 와 같은 GA4 방문(세션) 합 */
export const DeviceShareCard: React.FC<DeviceShareCardProps> = ({ site, months, periodLabel, hideLiveMonth = false }) => {
  const all = months ?? ga4MonthsUntil(THIS_M);
  const scope = all.filter((mo) => !hideLiveMonth || mo !== THIS_M);
  // 여러 달을 합칠 때 진행 중인 달을 뺐으면 부제에 밝힌다
  const dropped = scope.length > 0 && scope.length < all.length ? ` · ${mLabel(THIS_M)} 제외` : '';
  const ga4 = useAsyncData<Record<string, Ga4DeviceMonth>>(() => loadGa4Devices(scope, site).catch(() => ({})), [scope.join(), site]);
  const visits = DEVICE_KEYS.map((d) => ({ d, n: sumBy(Object.values(ga4 ?? {}), (m) => m.sessions[d] ?? 0) }));
  const total = sumBy(visits, (v) => v.n);
  const closed = !scope.length;
  return (
    <Card name="overview-device" id="overview-device" title="기기별 방문 비중" subtitle={`(${periodLabel}${dropped}${total ? ` · 방문 ${fmt(total)}회` : ''})`} tools={<ViewLink to="devices" />}>
      {!ga4 ? (
        <SkelList />
      ) : (
        <SourceBarChart
          id="chOverviewDevice"
          nameLabel="기기"
          countLabel="방문"
          countUnit="회"
          itemColors
          items={visits.map(({ d, n }) => ({ k: DEVICE_LABELS[d], c: DEVICE_COLORS[d], count: n, v: total ? Math.round((n / total) * 1000) / 10 : 0 }))}
          emptyMessage={closed ? '진행 중인 달의 GA4 방문은 마감 후 반영합니다.' : '이 기간의 GA4 방문 값이 없습니다.'}
        />
      )}
    </Card>
  );
};
