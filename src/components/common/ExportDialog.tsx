import React, { useEffect, useState } from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { Checkbox, RadioGroup } from '@its-mkt/its-ui';
import { Button } from './Button';
import { Dropdown } from './Dropdown';
import { Modal } from './Modal';
import { Th } from './Th';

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
  /** 나뉘는 단위 (예: '합계', '키워드', '일별') — 표의 나눔 열. 공통 앞부분('월 × ')이 있으면 합친 줄에서 한 번만 보인다 */
  unit?: string;
  /** 묶음 — 묶음이 바뀌는 줄 위에 구분선을 긋는다 (목록 순서대로) */
  group?: string;
  /** 합칠 줄 이름 — 같은 row 의 시트(목록에서 이웃)는 한 줄로 보이고, 단위 칸의 단추로 하나씩 고른다. 담는 값은 첫 시트의 desc */
  row?: string;
}

/** 표 한 줄 — 시트 하나, 또는 같은 row 로 합친 시트들 */
interface SheetRow {
  key: string;
  name: string;
  desc: string;
  group?: string;
  items: ExportSheetItem[];
}

/** 같은 row 의 이웃 시트를 한 줄로 묶는다 */
const rowsOf = (sheets: ExportSheetItem[]): SheetRow[] =>
  sheets.reduce<SheetRow[]>((rows, s) => {
    const last = rows[rows.length - 1];
    if (s.row && last?.name === s.row && last.items[0].row === s.row) last.items.push(s);
    else rows.push({ key: s.key, name: s.row || s.name, desc: s.desc, group: s.group, items: [s] });
    return rows;
  }, []);

/** 단추 단위의 공통 앞부분 — '월 × 매체'·'월 × 키워드' → ['월 ×', ['매체', '키워드']] */
const splitUnits = (units: string[]): [string, string[]] => {
  const head = units.map((u) => u.split(' × ')[0]);
  const same = units.every((u) => u.includes(' × ')) && head.every((h) => h === head[0]);
  return same ? [`${head[0]} ×`, units.map((u) => u.slice(head[0].length + 3))] : ['', units];
};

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
  /** PDF 요약 보고서 내려받기 — 주면 바닥 줄에 'PDF 보고서' 버튼이 생긴다 (고른 기간·시트를 같은 방식으로 받는다) */
  onExportPdf?: (period: string, sheets: string[]) => Promise<void>;
  /** 창 아래 설명 (기본: 원하는 기간과 데이터 항목을 …) */
  description?: string;
  /** 바탕에 붙일 클래스 (화면별 통계는 analytics-layer) */
  backdropClassName?: string;
}

/**
 * 엑셀 내보내기 창 — 기간 방식 고르기 + 시트 체크 + 내려받기. 시트를 만드는 일은 onExport 가 한다 (공용은 표현만).
 * 광고 인사이트 헤더 내보내기(Layout/AdExportDialog)가 쓴다 — 화면별 통계 시트도 이 창에서 함께 받는다.
 */
export function ExportDialog({ open, onClose, periodModes, sheets, defaultSheets, periodLabelOf, onExport, onExportPdf, description, backdropClassName }: ExportDialogProps) {
  const initialChecked = () => Object.fromEntries(sheets.map((s) => [s.key, !defaultSheets || defaultSheets.includes(s.key)]));
  const [mode, setMode] = useState(periodModes[0]?.value || '');
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState<Record<string, boolean>>(initialChecked);
  const [exporting, setExporting] = useState(false);
  const [pdfExporting, setPdfExporting] = useState(false);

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
  const toggle = (key: string) => setChecked((c) => ({ ...c, [key]: !c[key] }));
  /** 합친 줄 체크 — 모두 골랐으면 모두 풀고, 아니면 모두 고른다 */
  const toggleRow = (keys: string[]) => {
    const on = !keys.every((k) => checked[k]);
    setChecked((c) => ({ ...c, ...Object.fromEntries(keys.map((k) => [k, on])) }));
  };
  const rows = rowsOf(sheets);

  const download = async () => {
    try {
      setExporting(true);
      await onExport(periodKey, selected);
    } finally {
      setExporting(false);
      onClose();
    }
  };
  const downloadPdf = async () => {
    if (!onExportPdf) return;
    try {
      setPdfExporting(true);
      await onExportPdf(periodKey, selected);
    } finally {
      setPdfExporting(false);
      onClose();
    }
  };
  const busy = exporting || pdfExporting;

  return (
    // its-ui Modal — 바탕·Esc·닫기 버튼으로 닫고, 열려 있는 동안 포커스를 창 안에 가둔다
    <Modal open={open} onClose={onClose} labelledBy="exportModalTitle" className="export-modal" backdropClassName={backdropClassName}>
      <div className="modal-header">
        <div className="modal-title-wrap">
          <div className="modal-icon">
            <FileSpreadsheet size={20} />
          </div>
          <div>
            <h2 id="exportModalTitle">{onExportPdf ? '데이터 내보내기 (엑셀·PDF)' : '데이터 엑셀 내보내기'}</h2>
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
          <label className="modal-section-label">2. 포함할 데이터 항목</label>

          {/* 시트 표 — 줄 아무 데나 눌러도 체크된다 (키보드는 체크칸에서 Space). 같은 값을 단위만 달리 나눈 시트는 한 줄로 합치고 단위 단추로 고른다. 머리글 체크칸은 전체 선택·해제, 묶음이 바뀌는 줄 위에는 구분선 */}
          <div className="sheet-checklist">
            <table className="its-table-hover sheet-table">
              <thead>
                <tr>
                  <Th className="col-check" tip="">
                    <Checkbox
                      checked={allSelected ? true : selected.length ? 'indeterminate' : false}
                      onCheckedChange={toggleAll}
                      aria-label={allSelected ? '전체 해제' : '전체 선택'}
                    />
                  </Th>
                  <Th tip="">시트</Th>
                  <Th className="col-unit" tip="">나눔 (월별)</Th>
                  <Th className="col-desc" tip="">담는 값</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ key, name, desc, group, items }, i) => {
                  const keys = items.map((it) => it.key);
                  const on = keys.filter((k) => checked[k]).length;
                  const [prefix, labels] = splitUnits(items.map((it) => it.unit || ''));
                  return (
                    <tr
                      key={key}
                      className={'sheet-row' + (on ? ' is-checked' : '') + (i > 0 && group !== rows[i - 1].group ? ' is-group-start' : '')}
                      onClick={() => toggleRow(keys)}
                    >
                      <td className="col-check">
                        <Checkbox
                          checked={on === keys.length ? true : on ? 'indeterminate' : false}
                          onCheckedChange={() => toggleRow(keys)}
                          onClick={(e) => e.stopPropagation()}
                          aria-label={name}
                        />
                      </td>
                      <td className="col-name">
                        {name}
                        {/* 휴대폰은 담는 값 열을 숨기고 이름 아래 흐린 글자로 보인다 */}
                        <span className="sheet-desc-inline">{desc}</span>
                      </td>
                      <td className="col-unit">
                        {items.length === 1 ? (
                          items[0].unit || '–'
                        ) : (
                          <span className="unit-picks">
                            {prefix && <span className="unit-prefix">{prefix}</span>}
                            {items.map((it, j) => (
                              <Button
                                key={it.key}
                                size="xs"
                                variant={checked[it.key] ? 'primary' : 'default'}
                                className="unit-pick"
                                aria-pressed={!!checked[it.key]}
                                title={it.name}
                                onClick={(e: React.MouseEvent) => {
                                  e.stopPropagation();
                                  toggle(it.key);
                                }}
                              >
                                {labels[j]}
                              </Button>
                            ))}
                          </span>
                        )}
                      </td>
                      <td className="col-desc">{desc}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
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
          {onExportPdf && (
            <Button className="btn-modal-pdf" disabled={selected.length === 0 || busy} onClick={downloadPdf} icon={FileText}>
              {pdfExporting ? 'PDF 만드는 중...' : 'PDF 보고서 (.pdf)'}
            </Button>
          )}
          <Button variant="primary" className="btn-modal-download" disabled={selected.length === 0 || (onExportPdf ? busy : exporting)} onClick={download} icon={Download}>
            {exporting ? '다운로드 생성 중...' : '엑셀 다운로드 (.xlsx)'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
