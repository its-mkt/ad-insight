import { createContext, useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * 화면별 통계의 KPI 자리 — KPI 는 어느 탭이든 화면 머리말 바로 아래에 둔다 (2026-12-03 사용자 요청, 예외 없음).
 * KPI 는 탭 본문 안에서 계산되므로, 머리말 아래 빈 자리(AnalyticsView)를 알려 주고 KPI 묶음이 그 자리로 옮겨 그린다.
 */
export const KpiSlotContext = createContext<HTMLElement | null>(null);

/** 자리가 있으면 그 자리에, 없으면(자리를 아직 못 받았거나 다른 화면) 제자리에 그린다 */
export function InKpiSlot({ children }: { children: ReactNode }) {
  const slot = useContext(KpiSlotContext);
  return slot ? createPortal(children, slot) : <>{children}</>;
}
