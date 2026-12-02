import { useEffect, useState } from 'react';
import { CheckSquare, Download, FileSpreadsheet, Square } from 'lucide-react';
import type { DashboardPayload } from '../types/analytics';
import { exportFilteredExcel, type ExportFilterOptions } from '../utils/exportExcel';
import { monthLabel, periodLabel } from '../utils/format';
import { Button as ItsButton, Checkbox, Modal, RadioGroup } from '@its-mkt/its-ui';
import { Button } from './Button';
import { Dropdown } from './Dropdown';

type PeriodMode = 'current' | 'month' | 'year';
type SheetKey = keyof ExportFilterOptions['sheets'];

const SHEET_ITEMS: Array<{ key: SheetKey; name: string; desc: string }> = [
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

export function ExportModal({
  isOpen,
  onClose,
  data,
  currentSel,
  keys,
  years,
}: ExportModalProps) {
  const latestMonth = keys[keys.length - 1] || '2026-10';
  const initialMonth = /^\d{4}-\d{2}$/.test(currentSel) ? currentSel : latestMonth;
  const initialYear = currentSel.slice(0, 4) || years[years.length - 1] || '2026';

  const [periodMode, setPeriodMode] = useState<PeriodMode>('current');
  const [selectedMonth, setSelectedMonth] = useState(initialMonth);
  const [selectedYear, setSelectedYear] = useState(initialYear);
  const [isExporting, setIsExporting] = useState(false);

  const [sheets, setSheets] = useState({
    kpi: true,
    daily: true,
    conv: true,
    pages: true,
    goods: true,
  });

  useEffect(() => {
    if (isOpen) {
      if (/^\d{4}$/.test(currentSel)) {
        setPeriodMode('year');
        setSelectedYear(currentSel);
      } else {
        setPeriodMode('current');
        setSelectedMonth(currentSel);
      }
    }
  }, [isOpen, currentSel]);

  if (!isOpen) return null;

  const allSelected = Object.values(sheets).every(Boolean);
  const toggleAll = () => {
    setSheets({
      kpi: !allSelected,
      daily: !allSelected,
      conv: !allSelected,
      pages: !allSelected,
      goods: !allSelected,
    });
  };

  const selectedCount = Object.values(sheets).filter(Boolean).length;

  const handleDownload = async () => {
    let targetPeriod = '';
    if (periodMode === 'current') {
      targetPeriod = currentSel;
    } else if (periodMode === 'month') {
      targetPeriod = selectedMonth;
    } else {
      targetPeriod = selectedYear;
    }

    const options: ExportFilterOptions = {
      period: targetPeriod,
      sheets,
    };

    try {
      setIsExporting(true);
      await exportFilteredExcel(data, options);
    } finally {
      setIsExporting(false);
      onClose();
    }
  };

  const getPeriodLabel = () => {
    const k =
      periodMode === 'current'
        ? currentSel
        : periodMode === 'month'
          ? selectedMonth
          : selectedYear;
    return /^\d{4}$/.test(k) ? `${k}년 연간 누적` : monthLabel(k);
  };

  return (
    // its-ui Modal — 바탕·Esc·닫기 버튼으로 닫고, 열려 있는 동안 포커스를 창 안에 가둔다
    <Modal open={isOpen} onClose={onClose} labelledBy="exportModalTitle" className="export-modal" backdropClassName="analytics-layer">
        <div className="modal-header">
          <div className="modal-title-wrap">
            <div className="modal-icon">
              <FileSpreadsheet size={20} />
            </div>
            <div>
              <h2 id="exportModalTitle">데이터 엑셀 내보내기</h2>
              <p className="modal-sub">
                원하는 기간과 데이터 항목을 선택하여 맞춤 엑셀(.xlsx)을 다운로드합니다
              </p>
            </div>
          </div>
        </div>

        <div className="modal-body">
          {/* 1. 기간 선택 */}
          <div className="modal-section">
            <label className="modal-section-label">1. 기간 선택</label>
            <RadioGroup<PeriodMode>
              className="period-options"
              inline
              name="periodMode"
              aria-label="기간 선택"
              value={periodMode}
              onChange={setPeriodMode}
              options={[
                { value: 'current', label: '현재 보고 있는 화면' },
                { value: 'month', label: '특정 월 선택' },
                { value: 'year', label: '연간 전체 요약' },
              ]}
            />
            <div className="period-control">
              {periodMode === 'current' ? (
                <span className="period-badge-box">{periodLabel(currentSel)}</span>
              ) : periodMode === 'month' ? (
                <Dropdown
                  className="period-control-box"
                  ariaLabel="내보낼 월"
                  value={selectedMonth}
                  options={keys
                    .slice()
                    .reverse()
                    .map((k) => ({ value: k, label: monthLabel(k) }))}
                  onChange={setSelectedMonth}
                />
              ) : (
                <Dropdown
                  className="period-control-box"
                  ariaLabel="내보낼 연도"
                  value={selectedYear}
                  options={years
                    .slice()
                    .reverse()
                    .map((y) => ({ value: y, label: `${y}년 전체` }))}
                  onChange={setSelectedYear}
                />
              )}
            </div>
          </div>

          {/* 2. 데이터 시트 선택 */}
          <div className="modal-section">
            <div className="section-head-row">
              <label className="modal-section-label">2. 포함할 데이터 항목</label>
              <ItsButton variant="link" size="xs" className="btn-text-toggle" icon={allSelected ? Square : CheckSquare} onClick={toggleAll}>
                {allSelected ? '전체 해제' : '전체 선택'}
              </ItsButton>
            </div>

            <div className="sheet-checklist">
              {SHEET_ITEMS.map(({ key, name, desc }) => (
                <Checkbox
                  key={key}
                  className="sheet-item"
                  checked={sheets[key]}
                  onCheckedChange={(v) => setSheets({ ...sheets, [key]: v === true })}
                  label={name}
                  description={desc}
                />
              ))}
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <div className="footer-summary">
            선택된 기간: <b>{getPeriodLabel()}</b> ({selectedCount}개 시트)
          </div>
          <div className="footer-acts">
            <Button className="btn-modal-cancel" onClick={onClose}>
              취소
            </Button>
            <Button
              variant="primary"
              className="btn-modal-download"
              disabled={selectedCount === 0 || isExporting}
              onClick={handleDownload}
              icon={<Download size={14} />}
            >
              {isExporting ? '다운로드 생성 중...' : '엑셀 다운로드 (.xlsx)'}
            </Button>
          </div>
        </div>
    </Modal>
  );
}
