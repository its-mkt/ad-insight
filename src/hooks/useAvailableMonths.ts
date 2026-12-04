import { useMemo } from 'react';
import type { DashboardData } from '../types/dashboard';
import { THIS_M, THIS_Y } from '../utils/format';

/**
 * 기간 선택에 쓸 달·연도 — 광고비·견적 자료에 있는 달에서 만든다.
 * maxAvailableMonth: 이번 달 이하 마지막 달 · minAvailableMonth: 고를 수 있는 첫 달 · availableYears: 최근 연도 먼저 (올해는 늘 포함)
 */
export function useAvailableMonths(baseData: Pick<DashboardData, 'spend' | 'quotes'>) {
  const allMonths = useMemo(() => {
    return [
      ...new Set([
        ...(baseData.spend || []).map((r) => r.month),
        ...(baseData.quotes || []).map((r) => r.month),
      ]),
    ]
      .filter(Boolean)
      .sort();
  }, [baseData.spend, baseData.quotes]);

  const maxAvailableMonth = useMemo(() => {
    return (
      allMonths.filter((m) => m <= THIS_M).pop() ||
      allMonths[allMonths.length - 1] ||
      THIS_M
    );
  }, [allMonths]);

  // 기준월 선택에서 데이터가 없는 이른 달(예: 2021년 1~11월)은 고를 수 없게 한다
  const minAvailableMonth = useMemo(
    () => allMonths.find((m) => /^\d{4}-\d{2}$/.test(m)) || maxAvailableMonth,
    [allMonths, maxAvailableMonth]
  );

  const availableYears = useMemo(() => {
    const yrs = [...new Set(allMonths.map((m) => m.slice(0, 4)))].sort((a, b) =>
      b.localeCompare(a)
    );
    if (!yrs.includes(String(THIS_Y))) {
      yrs.unshift(String(THIS_Y));
    }
    return yrs.length > 0 ? yrs : [String(THIS_Y)];
  }, [allMonths]);

  return { allMonths, maxAvailableMonth, minAvailableMonth, availableYears };
}
