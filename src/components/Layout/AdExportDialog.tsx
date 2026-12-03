import React, { useCallback, useMemo, useRef, useState } from 'react';
import type { CategoryMap, DashboardData, SiteId, ViewId } from '../../types/dashboard';
import { ExportDialog, type ExportPeriodMode } from '../common/ExportDialog';
import { AD_EXPORT_SHEETS, adExportMonths, adPeriodLabel, exportAdExcel } from '../../utils/adExport';
import { buildAdReport, type AdReportModel } from '../../utils/adReport';
import { AdReport } from '../report/AdReport';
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
  // PDF 보고서 — 만든 내용을 문서 화면으로 띄운다. 보고서가 열린 동안은 내보내기 창만 숨긴다 (App 이 창을 지우면 보고서도 사라진다)
  const [report, setReport] = useState<{ model: AdReportModel; filename: string } | null>(null);
  // 창은 PDF 를 만든 뒤 스스로 닫히는데(onClose), 보고서를 띄웠으면 그 닫기는 건너뛰고 보고서를 닫을 때 함께 닫는다
  const reportOpen = useRef(false);
  const closeDialog = useCallback(() => {
    if (!reportOpen.current) onClose();
  }, [onClose]);
  const closeReport = useCallback(() => {
    reportOpen.current = false;
    setReport(null);
    onClose();
  }, [onClose]);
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
    <>
      {report && <AdReport model={report.model} filename={report.filename} onClose={closeReport} />}
      <ExportDialog
        open={open && !report}
        onClose={closeDialog}
        description="엑셀(.xlsx)은 고른 항목의 원자료를, PDF 보고서는 고른 기간의 성과를 정리한 문서를 만듭니다 (고객 정보는 넣지 않습니다)"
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
        onExportPdf={async (period) => {
          try {
            const model = await buildAdReport(data, { site, period, cutoffDay, categoryMap });
            reportOpen.current = true;
            setReport({ model, filename: `광고인사이트_${model.siteName}_${period === 'all' ? '전체기간' : period}_보고서` });
          } catch (err) {
            console.error('PDF 보고서 만들기 실패', err);
            showToast('PDF 보고서를 만들지 못했습니다. 다시 시도해 주세요.', 'error');
          }
        }}
      />
    </>
  );
};
