/** 엑셀 시트 한 장 — 첫 줄이 머리글. 숫자는 숫자 그대로 넣어 엑셀에서 더하고 정렬할 수 있게 한다 */
export interface XlsxSheet {
  name: string;
  rows: (string | number | null)[][];
  /** 열 너비 (글자 수). 없으면 머리글·값 길이로 정한다 */
  widths?: number[];
}

export interface XlsxOptions {
  /** 시트 제목 아래 한 줄 (사이트·기간·내려받은 시각) */
  meta?: string;
}

/** 시트 이름 — 엑셀 규칙(31자, : \ / ? * [ ] 금지)에 맞춘다 */
const sheetName = (s: string) => s.replace(/[:\\/?*[\]]/g, ' ').slice(0, 31);

/** 글자 폭 — 한글은 두 칸으로 센다 */
const textWidth = (v: unknown) => [...String(v ?? '')].reduce((n, ch) => n + (ch.charCodeAt(0) > 0x2e7f ? 2 : 1), 0);

// 색 — PDF 보고서(styles/_report.scss)와 같은 먹색·남색 (ARGB)
const INK = 'FF1B2433';
const GRAPHITE = 'FF5E6878';
const RULE = 'FFD8DDE4';
const NAVY = 'FF27466F';
const TOTAL_BG = 'FFEEF2F7';
const NOTE_BG = 'FFF4F6F9';
const GA_TAB = 'FF2F7D7A';
const FONT = '맑은 고딕';

/** 표가 시작하는 줄 — 1 제목, 2 기준 줄, 3 빈 줄, 4 머리글 */
const HEAD_ROW = 4;

/** 비율 열 — 값이 이미 % 숫자(2.34)라 소수 둘째 자리까지만 보인다 */
const RATE_HEAD = /\(%\)|CTR|율/;
/** 합계 줄 — 첫 칸이 '합계' 로 시작 */
const isTotal = (r: (string | number | null)[]) => typeof r[0] === 'string' && r[0].startsWith('합계');

/**
 * 시트 묶음을 .xlsx 로 내려받는다 (2026-12-03 사용자 요청: 데이터만 나열하지 말고 보기 좋게).
 * 시트마다 제목·기준 줄 → 남색 머리글(고정·필터) → 얇은 가로줄 표 → 굵은 합계 줄. 숫자는 천 단위 쉼표, 비율은 소수 둘째 자리.
 * '안내' 시트는 항목·내용 두 칸 표로. 엑셀 라이브러리(ExcelJS)는 누를 때만 받는다 (첫 화면 용량에 넣지 않는다).
 */
export async function downloadXlsx(filename: string, sheets: XlsxSheet[], { meta }: XlsxOptions = {}): Promise<void> {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  wb.creator = '아이티스 광고 인사이트';
  wb.created = new Date();

  sheets.forEach((s) => {
    const guide = s.name === '안내';
    const ws = wb.addWorksheet(sheetName(s.name), {
      properties: { tabColor: { argb: guide ? GRAPHITE : s.name.startsWith('GA4') ? GA_TAB : NAVY } },
      views: [{ state: 'frozen', ySplit: HEAD_ROW, showGridLines: false }],
      pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 },
    });
    const [head = [], ...body] = s.rows;
    const cols = Math.max(1, ...s.rows.map((r) => r.length));

    // 제목 · 기준 줄
    ws.getCell(1, 1).value = s.name;
    ws.getCell(1, 1).font = { name: FONT, size: 14, bold: true, color: { argb: INK } };
    ws.getRow(1).height = 24;
    if (meta) {
      ws.getCell(2, 1).value = meta;
      ws.getCell(2, 1).font = { name: FONT, size: 9, color: { argb: GRAPHITE } };
    }

    // 열마다 숫자 모양 — 비율 열, 소수가 있는 열, 정수 열
    const numFmt = Array.from({ length: cols }, (_, i) => {
      if (RATE_HEAD.test(String(head[i] ?? ''))) return '0.00';
      return body.some((r) => typeof r[i] === 'number' && !Number.isInteger(r[i])) ? '#,##0.00' : '#,##0';
    });

    // 숫자 열 — 머리글도 오른쪽으로 맞춘다
    const numCol = Array.from({ length: cols }, (_, i) => body.some((r) => typeof r[i] === 'number'));

    // 머리글
    const hr = ws.getRow(HEAD_ROW);
    hr.height = 22;
    for (let i = 0; i < cols; i++) {
      const c = hr.getCell(i + 1);
      c.value = head[i] ?? '';
      c.font = { name: FONT, size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
      c.alignment = { vertical: 'middle', horizontal: numCol[i] && !guide ? 'right' : 'left', wrapText: true, indent: 1 };
    }

    // 본문
    body.forEach((r, j) => {
      const row = ws.getRow(HEAD_ROW + 1 + j);
      const total = !guide && isTotal(r);
      for (let i = 0; i < cols; i++) {
        const v = r[i];
        const c = row.getCell(i + 1);
        c.value = v === '' || v == null ? null : v;
        const num = typeof v === 'number';
        c.font = {
          name: FONT,
          size: 10,
          bold: total || (guide && i === 0),
          color: { argb: v === '미수집' ? GRAPHITE : INK },
          italic: v === '미수집',
        };
        if (num) c.numFmt = numFmt[i];
        c.alignment = { vertical: guide ? 'top' : 'middle', horizontal: num ? 'right' : 'left', wrapText: guide && i > 0, indent: 1 };
        c.border = total
          ? { top: { style: 'thin', color: { argb: NAVY } }, bottom: { style: 'thin', color: { argb: NAVY } } }
          : { bottom: { style: 'thin', color: { argb: RULE } } };
        if (total) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TOTAL_BG } };
        else if (guide && i === 0) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NOTE_BG } };
      }
      if (!guide) row.height = 18;
    });

    // 열 너비 — 지정 값이 없으면 머리글·값 길이 (숫자 열은 쉼표 자리까지, 머리글은 굵은 글자·필터 단추 자리까지)
    ws.columns.forEach((col, i) => {
      const cellW = body.slice(0, 500).map((r) => textWidth(typeof r[i] === 'number' ? (r[i] as number).toLocaleString('ko-KR') : r[i]) + 3);
      col.width = s.widths?.[i] ?? Math.min(48, Math.max(8, Math.ceil(textWidth(head[i]) * 1.15) + 6, ...cellW));
    });

    // 필터 — 머리글 줄 (안내 시트는 뺀다)
    if (!guide && body.length) ws.autoFilter = { from: { row: HEAD_ROW, column: 1 }, to: { row: HEAD_ROW + body.length, column: cols } };
  });

  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
