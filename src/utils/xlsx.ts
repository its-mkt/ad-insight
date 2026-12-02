/** 엑셀 시트 한 장 — 첫 줄이 머리글. 숫자는 숫자 그대로 넣어 엑셀에서 더하고 정렬할 수 있게 한다 */
export interface XlsxSheet {
  name: string;
  rows: (string | number | null)[][];
  /** 열 너비 (글자 수). 없으면 머리글·값 길이로 정한다 */
  widths?: number[];
}

/** 시트 이름 — 엑셀 규칙(31자, : \ / ? * [ ] 금지)에 맞춘다 */
const sheetName = (s: string) => s.replace(/[:\\/?*[\]]/g, ' ').slice(0, 31);

/** 글자 폭 — 한글은 두 칸으로 센다 */
const textWidth = (v: unknown) => [...String(v ?? '')].reduce((n, ch) => n + (ch.charCodeAt(0) > 0x2e7f ? 2 : 1), 0);

/**
 * 시트 묶음을 .xlsx 로 내려받는다. 엑셀 라이브러리는 누를 때만 받는다 (첫 화면 용량에 넣지 않는다).
 * 머리글 줄은 고정하고, 열 너비는 값 길이에 맞춘다.
 */
export async function downloadXlsx(filename: string, sheets: XlsxSheet[]): Promise<void> {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  sheets.forEach((s) => {
    const ws = XLSX.utils.aoa_to_sheet(s.rows);
    const cols = Math.max(0, ...s.rows.map((r) => r.length));
    ws['!cols'] = Array.from({ length: cols }, (_, i) => ({
      wch: s.widths?.[i] ?? Math.min(48, Math.max(6, ...s.rows.slice(0, 500).map((r) => textWidth(r[i]) + 2))),
    }));
    XLSX.utils.book_append_sheet(wb, ws, sheetName(s.name));
  });
  XLSX.writeFile(wb, filename);
}
