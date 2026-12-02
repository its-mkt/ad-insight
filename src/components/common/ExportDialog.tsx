import React, { useEffect, useState } from 'react';
import { CheckSquare, Download, FileSpreadsheet, Square } from 'lucide-react';
import { Checkbox, RadioGroup } from '@its-mkt/its-ui';
import { Button } from './Button';
import { Dropdown } from './Dropdown';
import { Modal } from './Modal';

/** 기간 고르는 방식 한 가지 — options 가 있으면 드롭다운으로 고르고, 없으면 key 하나로 정해진다 */
export interface ExportPeriodMode {
  /** 방식 이름 (라디오 값) */
  value: string;
  /** 라디오 글자 */
  label: string;
  /** 고를 수 있는 기간 (예: 월·연도 목록, 최신이 앞) — 없으면 key 로 정해진다 */
  options?: { value: string; label: string }[];
  /** options 가 없을 때 내보낼 기간 키 (예: 지금 보는 기간) */
  key?: string;
  /** 드롭다운 접근성 이름 (options 가 있을 때) */
  ariaLabel?: string;
}

/** 내보낼 시트 한 가지 */
export interface ExportSheetItem {
  key: string;
  name: string;
  desc: string;
  /** 묶음 제목 — 있으면 같은 묶음끼리 제목 아래 모아 보여 준다 (목록 순서대로) */
  group?: string;
}

interface ExportDialogProps {
  /** 창 열림 */
  open: boolean;
  /** 닫기 (취소·바탕·Esc, 내려받은 뒤) */
  onClose: () => void;
  /** 기간 고르는 방식들 — 첫 번째가 처음 고른 값 */
  periodModes: ExportPeriodMode[];
  /** 시트 목록 */
  sheets: ExportSheetItem[];
  /** 처음 체크해 둘 시트 키 (없으면 모두) */
  defaultSheets?: string[];
  /** 기간 키 → 바닥 줄에 보일 글자 (예: '2026년 11월') */
  periodLabelOf: (key: string) => string;
  /** 내려받기 — 고른 기간 키와 시트 키. 끝날 때까지 버튼을 '생성 중'으로 둔다 */
  onExport: (period: string, sheets: string[]) => Promise<void>;
  /** 창 아래 설명 (기본: 원하는 기간과 데이터 항목을 …) */
  description?: string;
  /** 바탕에 붙일 클래스 (화면별 통계는 analytics-layer) */
  backdropClassName?: string;
}

/**
 * 엑셀 내보내기 창 — 기간 방식 고르기 + 시트 체크 + 내려받기. 시트를 만드는 일은 onExport 가 한다 (공용은 표현만).
 * 광고 인사이트 헤더 내보내기(Layout/AdExportDialog)가 쓴다 — 화면별 통계 시트도 이 창에서 함께 받는다.
 */
export function ExportDialog({ open, onClose, periodModes, sheets, defaultSheets, periodLabelOf, onExport, description, backdropClassName }: ExportDialogProps) {
  const initialChecked = () => Object.fromEntries(sheets.map((s) => [s.key, !defaultSheets || defaultSheets.includes(s.key)]));
  const [mode, setMode] = useState(periodModes[0]?.value || '');
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState<Record<string, boolean>>(initialChecked);
  const [exporting, setExporting] = useState(false);

  // 열 때마다 처음 상태로 (지금 보는 기간·지금 화면의 시트)
  useEffect(() => {
    if (!open) return;
    setMode(periodModes[0]?.value || '');
    setPicked({});
    setChecked(initialChecked());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const cur = periodModes.find((m) => m.value === mode) || periodModes[0];
  const periodKey = cur?.options ? picked[cur.value] || cur.options[0]?.value || '' : cur?.key || '';
  const selected = sheets.filter((s) => checked[s.key]).map((s) => s.key);
  const allSelected = selected.length === sheets.length;
  const toggleAll = () => setChecked(Object.fromEntries(sheets.map((s) => [s.key, !allSelected])));

  const download = async () => {
    try {
      setExporting(true);
      await onExport(periodKey, selected);
    } finally {
      setExporting(false);
      onClose();
    }
  };

  return (
    // its-ui Modal — 바탕·Esc·닫기 버튼으로 닫고, 열려 있는 동안 포커스를 창 안에 가둔다
    <Modal open={open} onClose={onClose} labelledBy="exportModalTitle" className="export-modal" backdropClassName={backdropClassName}>
      <div className="modal-header">
        <div className="modal-title-wrap">
          <div className="modal-icon">
            <FileSpreadsheet size={20} />
          </div>
          <div>
            <h2 id="exportModalTitle">데이터 엑셀 내보내기</h2>
            <p className="modal-sub">{description || '원하는 기간과 데이터 항목을 선택하여 맞춤 엑셀(.xlsx)을 다운로드합니다'}</p>
          </div>
        </div>
      </div>

      <div className="modal-body">
        {/* 1. 기간 선택 */}
        <div className="modal-section">
          <label className="modal-section-label">1. 기간 선택</label>
          <RadioGroup<string>
            className="period-options"
            inline
            name="periodMode"
            aria-label="기간 선택"
            value={cur?.value || ''}
            onChange={setMode}
            options={periodModes.map((m) => ({ value: m.value, label: m.label }))}
          />
          <div className="period-control">
            {cur?.options ? (
              <Dropdown
                className="period-control-box"
                aria-label={cur.ariaLabel || '내보낼 기간'}
                value={periodKey}
                options={cur.options}
                onChange={(v: string) => setPicked((p) => ({ ...p, [cur.value]: v }))}
              />
            ) : (
              <span className="period-badge-box">{periodLabelOf(periodKey)}</span>
            )}
          </div>
        </div>

        {/* 2. 데이터 시트 선택 */}
        <div className="modal-section">
          <div className="section-head-row">
            <label className="modal-section-label">2. 포함할 데이터 항목</label>
            <Button variant="link" size="xs" className="btn-text-toggle" icon={allSelected ? Square : CheckSquare} onClick={toggleAll}>
              {allSelected ? '전체 해제' : '전체 선택'}
            </Button>
          </div>

          <div className="sheet-checklist">
            {sheets.map(({ key, name, desc, group }, i) => (
              <React.Fragment key={key}>
                {group && group !== sheets[i - 1]?.group && <div className="sheet-group-label">{group}</div>}
                <Checkbox
                  className="sheet-item"
                  checked={!!checked[key]}
                  onCheckedChange={(v) => setChecked((c) => ({ ...c, [key]: v === true }))}
                  label={name}
                  description={desc}
                />
              </React.Fragment>
            ))}
          </div>
        </div>
      </div>

      <div className="modal-footer">
        <div className="footer-summary">
          선택된 기간: <b>{periodLabelOf(periodKey)}</b> ({selected.length}개 시트)
        </div>
        <div className="footer-acts">
          <Button className="btn-modal-cancel" onClick={onClose}>
            취소
          </Button>
          <Button variant="primary" className="btn-modal-download" disabled={selected.length === 0 || exporting} onClick={download} icon={Download}>
            {exporting ? '다운로드 생성 중...' : '엑셀 다운로드 (.xlsx)'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
