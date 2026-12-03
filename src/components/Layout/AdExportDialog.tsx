import React, { useMemo } from 'react';
import type { CategoryMap, DashboardData, SiteId, ViewId } from '../../types/dashboard';
import { ExportDialog, type ExportPeriodMode } from '../common/ExportDialog';
import { AD_EXPORT_SHEETS, adExportMonths, adPeriodLabel, exportAdExcel, exportAdPdf } from '../../utils/adExport';
import { yearsOf, ymLabel } from '../../utils/allPeriod';
import { showToast } from '../common/Toast';

/** 화면마다 처음 체크해 둘 시트 — 그 밖의 화면은 모두 */
const SHEETS_OF_VIEW: Partial<Record<ViewId, string[]>> = {
  overview: ['kpi'],
  ads: ['spend', 'adgroups'],
  'cat-efficiency': ['catEff'],
  keywords: ['keywords'],
  quotes: ['quotes', 'quoteCats'],
  purchases: ['kpi', 'goods'],
  devices: ['devicesAd', 'gaDevices'],
  analytics: ['gaKpi', 'gaDaily', 'gaConv', 'gaPages', 'gaGoods'],
  search: ['keywords', 'quotes'],
};

interface AdExportDialogProps {
  open: boolean;
  onClose: () => void;
  /** 화면이 받은 데이터 (뷰어는 어제까지로 자른 값) */
  data: DashboardData;
  site: SiteId;
  /** 광고 → 카테고리 배분표 (카테고리 효율 시트) */
  categoryMap?: CategoryMap;
  /** 지금 화면 — 처음 체크할 시트를 정한다 */
  currentView: ViewId;
  /** 지금 보는 기간 키 ('YYYY-MM' · 'YYYY' · 'all') */
  currentPeriod: string;
  /** 진행 중인 달을 어디까지 셌는지 (뷰어는 어제 날짜) */
  cutoffDay?: string;
}

/** 광고 인사이트 엑셀 내보내기 창 (헤더 버튼) — 기간: 지금 보는 기간 · 특정 월 · 연간 · 전체 기간 */
export const AdExportDialog: React.FC<AdExportDialogProps> = ({ open, onClose, data, site, categoryMap, currentView, currentPeriod, cutoffDay }) => {
  const months = useMemo(() => (open ? adExportMonths(data) : []), [open, data]);
  const periodModes = useMemo<ExportPeriodMode[]>(() => {
    const desc = months.slice().reverse();
    return [
      { value: 'current', label: '지금 보는 기간', key: currentPeriod },
      { value: 'month', label: '특정 월', options: desc.map((m) => ({ value: m, label: ymLabel(m) })), ariaLabel: '내보낼 월' },
      { value: 'year', label: '연간', options: yearsOf(months).reverse().map((y) => ({ value: y, label: `${y}년 전체` })), ariaLabel: '내보낼 연도' },
      { value: 'all', label: '전체 기간', key: 'all' },
    ];
  }, [months, currentPeriod]);

  return (
    <ExportDialog
      open={open}
      onClose={onClose}
      description="화면과 같은 기준의 월별 광고비·견적·방문 숫자를 엑셀(.xlsx) 원자료나 PDF 요약 보고서로 받습니다 (고객 정보는 넣지 않습니다)"
      periodModes={periodModes}
      sheets={[...AD_EXPORT_SHEETS]}
      defaultSheets={SHEETS_OF_VIEW[currentView]}
      periodLabelOf={adPeriodLabel}
      onExport={async (period, sheets) => {
        try {
          await exportAdExcel(data, { site, period, sheets, cutoffDay, categoryMap });
        } catch (err) {
          console.error('엑셀 내보내기 실패', err);
          showToast('엑셀 파일을 만들지 못했습니다. 다시 시도해 주세요.', 'error');
        }
      }}
      onExportPdf={async (period, sheets) => {
        try {
          await exportAdPdf(data, { site, period, sheets, cutoffDay, categoryMap });
        } catch (err) {
          console.error('PDF 보고서 만들기 실패', err);
          showToast('PDF 보고서를 만들지 못했습니다. 다시 시도해 주세요.', 'error');
        }
      }}
    />
  );
};
