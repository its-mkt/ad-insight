import type { DashboardPayload } from '../types/analytics';
import { exportFilteredExcel, type ExportFilterOptions } from '../utils/exportExcel';
import { monthLabel, periodLabel } from '../utils/format';
import { ExportDialog, type ExportSheetItem } from '../../components/common/ExportDialog';

type SheetKey = keyof ExportFilterOptions['sheets'];

const SHEET_ITEMS: Array<ExportSheetItem & { key: SheetKey }> = [
  { key: 'kpi', name: '핵심 지표 요약', desc: '방문자, 신규 방문자, 세션, PV, 가입, 체류시간 요약' },
  { key: 'daily', name: '일별 상세 추이', desc: '날짜별 6대 지표 1일 단위 전수 데이터' },
  { key: 'conv', name: '유입 매체 및 전환 분석', desc: '소스별 방문수 및 견적·가입·주문 전환수/전환율' },
  { key: 'pages', name: '인기 페이지 TOP 50', desc: '경로별 조회수, 방문자, 체류시간 및 상품명' },
  { key: 'goods', name: '고도몰 인기 상품 TOP 50', desc: '쇼핑몰 URL 기준 상품별 조회수 및 순위' },
];

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  data: DashboardPayload;
  currentSel: string;
  keys: string[];
  years: string[];
}

/** 화면별 통계(GA4) 엑셀 내보내기 — 공용 내보내기 창(common/ExportDialog)에 GA4 시트를 넘긴다 */
export function ExportModal({ isOpen, onClose, data, currentSel, keys, years }: ExportModalProps) {
  const isYear = /^\d{4}$/.test(currentSel);
  const months = keys.slice().reverse().map((k) => ({ value: k, label: monthLabel(k) }));
  const yearOpts = years.slice().reverse().map((y) => ({ value: y, label: `${y}년 전체` }));
  // 고른 기간이 연도면 '연간'을 먼저 고른 채로 연다 (예전 창과 같게)
  const current = { value: 'current', label: '현재 보고 있는 화면', key: currentSel };
  const month = { value: 'month', label: '특정 월 선택', options: months, ariaLabel: '내보낼 월' };
  const year = { value: 'year', label: '연간 전체 요약', options: isYear ? [{ value: currentSel, label: `${currentSel}년 전체` }, ...yearOpts.filter((o) => o.value !== currentSel)] : yearOpts, ariaLabel: '내보낼 연도' };
  return (
    <ExportDialog
      open={isOpen}
      onClose={onClose}
      backdropClassName="analytics-layer"
      periodModes={isYear ? [year, current, month] : [current, month, year]}
      sheets={SHEET_ITEMS}
      periodLabelOf={(k) => (k === currentSel ? periodLabel(k) : /^\d{4}$/.test(k) ? `${k}년 연간 누적` : monthLabel(k))}
      onExport={(period, sheets) =>
        exportFilteredExcel(data, {
          period,
          sheets: Object.fromEntries(SHEET_ITEMS.map((s) => [s.key, sheets.includes(s.key)])) as ExportFilterOptions['sheets'],
        })
      }
    />
  );
}
