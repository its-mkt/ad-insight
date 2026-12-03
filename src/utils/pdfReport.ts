import type { XlsxSheet } from './xlsx';

/**
 * 요약 보고서 PDF — 표지(제목·기간·기준) → 핵심 지표 → 자동 요약 문장 → 고른 항목의 주요 표.
 * PDF 라이브러리(jsPDF)와 한글 글꼴(Pretendard)은 누를 때만 받는다 (첫 화면 용량에 넣지 않는다, 글꼴은 브라우저가 캐시).
 * 숫자는 엑셀 시트와 같은 값을 받아 그리기만 한다 (계산은 부르는 쪽).
 */

/** 핵심 지표 한 칸 */
export interface PdfKpi {
  label: string;
  /** 큰 글자 값 (단위 포함) */
  value: string;
  /** 증감 (예: '+5.0%') — 비교하지 않으면 없음 */
  delta?: string;
  /** 증감 방향 — 오르면 붉은색·내리면 푸른색 (비용 지표도 반전하지 않음, 화면과 같음) */
  dir?: 'up' | 'down' | 'flat';
  /** 아래 작은 글자 (비교 기준·보조 값) */
  sub?: string;
}

/** 보고서 한 단락의 표 */
export interface PdfSection {
  title: string;
  sheet: XlsxSheet;
  /** 줄이 많을 때 남길 줄 수 (기본 30) */
  limit?: number;
  /** 시간 순서 표(월별·일별) — 줄이 많으면 큰 값 순이 아니라 최근 줄을 남긴다 */
  timeSeries?: boolean;
}

export interface PdfReport {
  /** 파일 이름 (.pdf) */
  filename: string;
  /** 제목 (예: '아이티켓 광고 인사이트 보고서') */
  title: string;
  /** 제목 아래 줄 (기간·만든 시각 등) */
  meta: string[];
  kpis: PdfKpi[];
  /** 요약 문장 — head 는 굵은 머리말 */
  insights: { head: string; text: string }[];
  sections: PdfSection[];
  /** 맨 끝 기준·주의 문구 */
  notes: string[];
}

const FONT_BASE = 'https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/public/static/alternative';
const FONT = 'Pretendard';

/** 색 — 화면 토큰과 같은 값 (PDF 는 CSS 변수를 못 쓴다) */
const C = {
  ink: [27, 34, 48] as const,
  ink2: [57, 66, 85] as const,
  sub: [88, 97, 116] as const,
  line: [228, 232, 238] as const,
  bg: [244, 246, 249] as const,
  acc: [36, 73, 168] as const,
  accbg: [230, 237, 251] as const,
  up: [198, 42, 55] as const,
  down: [29, 104, 205] as const,
};

/** 글꼴 파일 → base64 (jsPDF 가상 파일로 넣는다) */
async function fontBase64(file: string): Promise<string> {
  const res = await fetch(`${FONT_BASE}/${file}`);
  if (!res.ok) throw new Error(`글꼴을 받지 못했습니다 (${res.status})`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** 보통·굵게 글꼴 — 한 번 받은 값을 이 창이 살아 있는 동안 다시 쓴다 (실패하면 다음에 다시 받는다) */
let fontsP: Promise<[string, string]> | null = null;
const loadFonts = (): Promise<[string, string]> =>
  (fontsP ??= Promise.all([fontBase64('Pretendard-Regular.ttf'), fontBase64('Pretendard-Bold.ttf')]).catch((e) => {
    fontsP = null;
    throw e;
  }));

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const cellText = (v: unknown): string => (v == null ? '' : isNum(v) ? (Number.isInteger(v) ? v : Math.round(v * 100) / 100).toLocaleString('ko-KR') : String(v));

/** 큰 값 순으로 자를 때 기준 열 — 금액·건수·조회수 같은 주 지표, 없으면 첫 숫자 열 */
const MAIN_COL = /광고비|금액|견적 합계|^건수$|조회수|^세션$|^주문$/;

/**
 * 표 줄 고르기 — 합계 줄은 맨 아래에 남기고, 줄이 많으면 시간 순 표는 최근 줄, 그 밖은 주 지표 큰 순으로 limit 줄만.
 * 몇 줄을 뺐는지는 note 로 돌려준다 (전체는 엑셀로 받게 안내).
 */
export function compactRows(section: PdfSection): { head: string[]; body: XlsxSheet['rows']; total: XlsxSheet['rows']; note?: string } {
  const [headRow = [], ...rest] = section.sheet.rows;
  let head = headRow.map((h) => String(h ?? ''));
  let total = rest.filter((r) => r[0] === '합계');
  let body = rest.filter((r) => r[0] !== '합계');
  // 한 달만 담긴 표는 모든 줄이 같은 '월' 칸을 뺀다 (기간은 제목 아래에 있음) — 다음 칸이 이름(글자) 칸일 때만, 합계 글자는 그 칸으로 옮긴다
  const sameMonth = head[0] === '월' && body.length > 0 && body.every((r) => r[0] === body[0][0]);
  if (sameMonth && body.some((r) => typeof r[1] === 'string' && r[1] !== '')) {
    head = head.slice(1);
    body = body.map((r) => r.slice(1));
    total = total.map((r) => ['합계', ...r.slice(2)]);
  }
  const limit = section.limit ?? 30;
  let note: string | undefined;
  if (body.length > limit) {
    const n = body.length;
    if (section.timeSeries) {
      body = body.slice(-limit);
      note = `최근 ${limit}줄만 실음 (전체 ${n.toLocaleString('ko-KR')}줄은 엑셀로 받을 수 있음)`;
    } else {
      let col = head.findIndex((h) => MAIN_COL.test(h));
      if (col < 0) col = head.findIndex((_, i) => body.some((r) => isNum(r[i])));
      const valOf = (r: XlsxSheet['rows'][number]): number => {
        const v = r[col];
        return isNum(v) ? v : -Infinity;
      };
      if (col >= 0) body = body.slice().sort((a, b) => valOf(b) - valOf(a));
      body = body.slice(0, limit);
      note = `${col >= 0 ? `${head[col]} 큰 순 ` : ''}상위 ${limit}줄만 실음 (전체 ${n.toLocaleString('ko-KR')}줄은 엑셀로 받을 수 있음)`;
    }
  }
  return { head, body, total, note };
}

/** 보고서를 PDF 로 만들어 내려받는다 — A4 가로 */
export async function downloadPdfReport(report: PdfReport): Promise<void> {
  const [{ jsPDF }, { autoTable }, [regular, bold]] = await Promise.all([import('jspdf'), import('jspdf-autotable'), loadFonts()]);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  doc.addFileToVFS('Pretendard-Regular.ttf', regular);
  doc.addFont('Pretendard-Regular.ttf', FONT, 'normal');
  doc.addFileToVFS('Pretendard-Bold.ttf', bold);
  doc.addFont('Pretendard-Bold.ttf', FONT, 'bold');
  doc.setFont(FONT, 'normal');

  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 14;
  const maxY = H - 14;
  let y = M;
  const ensure = (need: number) => {
    if (y + need > maxY) {
      doc.addPage();
      y = M;
    }
  };
  const text = (s: string, x: number, size: number, opt: { bold?: boolean; color?: readonly [number, number, number]; maxWidth?: number } = {}) => {
    doc.setFont(FONT, opt.bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    doc.setTextColor(...(opt.color || C.ink));
    const lines = opt.maxWidth ? (doc.splitTextToSize(s, opt.maxWidth) as string[]) : [s];
    doc.text(lines, x, y, { baseline: 'top' });
    return lines.length * size * 0.3528 * 1.35;
  };
  const heading = (s: string) => {
    ensure(14);
    doc.setFillColor(...C.acc);
    doc.rect(M, y + 0.6, 1, 4.4, 'F');
    text(s, M + 3, 11.5, { bold: true });
    y += 8;
  };

  // 1. 제목·기준
  text(report.title, M, 18, { bold: true });
  y += 9;
  report.meta.forEach((line) => {
    y += text(line, M, 9, { color: C.sub, maxWidth: W - M * 2 });
  });
  y += 4;

  // 2. 핵심 지표 — 한 줄에 4칸
  if (report.kpis.length) {
    heading('핵심 지표');
    const per = Math.min(4, report.kpis.length);
    const gap = 4;
    const bw = (W - M * 2 - gap * (per - 1)) / per;
    const bh = 24;
    report.kpis.forEach((k, i) => {
      if (i % per === 0) {
        if (i) y += bh + gap;
        ensure(bh);
      }
      const x = M + (i % per) * (bw + gap);
      doc.setFillColor(...C.bg);
      doc.rect(x, y, bw, bh, 'F');
      const y0 = y;
      y = y0 + 3.5;
      text(k.label, x + 4, 8.5, { color: C.ink2 });
      y = y0 + 8.5;
      text(k.value, x + 4, 15, { bold: true });
      y = y0 + 17;
      const deltaColor = k.dir === 'up' ? C.up : k.dir === 'down' ? C.down : C.sub;
      let dx = x + 4;
      if (k.delta) {
        text(k.delta, dx, 8.5, { bold: true, color: deltaColor });
        dx += doc.getTextWidth(k.delta) + 1.5;
      }
      if (k.sub) text(k.sub, dx, 8, { color: C.sub, maxWidth: x + bw - 4 - dx });
      y = y0;
    });
    y += bh + 8;
  }

  // 3. 자동 요약
  if (report.insights.length) {
    heading('요약');
    // 머리말 칸 폭은 가장 긴 머리말에 맞춰 본문 시작 위치를 줄마다 같게
    doc.setFont(FONT, 'bold');
    doc.setFontSize(9.5);
    const headW = Math.max(...report.insights.map((it) => doc.getTextWidth(it.head))) + 4;
    report.insights.forEach((it) => {
      ensure(8);
      text(it.head, M + 2, 9.5, { bold: true, color: C.acc });
      y += text(it.text, M + 2 + headW, 9.5, { maxWidth: W - M * 2 - headW - 2 }) + 1.6;
    });
    y += 5;
  }

  // 4. 고른 항목의 주요 표
  report.sections.forEach((sec) => {
    const { head, body, total, note } = compactRows(sec);
    if (!body.length && !total.length) return;
    heading(sec.title);
    const numCols = new Set(head.map((_, i) => i).filter((i) => [...body, ...total].some((r) => isNum(r[i]))));
    autoTable(doc, {
      startY: y,
      margin: { left: M, right: M, bottom: 14 },
      head: [head],
      body: [...body, ...total].map((r) => head.map((_, i) => cellText(r[i]))),
      theme: 'plain',
      styles: { font: FONT, fontSize: head.length > 10 ? 7 : 8, cellPadding: 1.6, textColor: [...C.ink], lineColor: [...C.line], lineWidth: { bottom: 0.2 }, overflow: 'linebreak', valign: 'middle' },
      headStyles: { font: FONT, fontStyle: 'bold', fillColor: [...C.bg], textColor: [...C.ink2] },
      columnStyles: Object.fromEntries([...numCols].map((i) => [i, { halign: 'right' as const }])),
      didParseCell: (cell) => {
        if (cell.section === 'head' && numCols.has(cell.column.index)) cell.cell.styles.halign = 'right';
        if (cell.section === 'body' && cell.row.index >= body.length) {
          cell.cell.styles.fillColor = [...C.accbg];
          cell.cell.styles.textColor = [...C.acc];
          cell.cell.styles.fontStyle = 'bold';
        }
      },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 2;
    if (note) {
      ensure(5);
      y += text(note, M, 7.5, { color: C.sub });
    }
    y += 6;
  });

  // 5. 기준·주의
  if (report.notes.length) {
    heading('기준');
    report.notes.forEach((n) => {
      ensure(5);
      y += text(`· ${n}`, M + 1, 8, { color: C.sub, maxWidth: W - M * 2 - 1 }) + 0.8;
    });
  }

  // 쪽 번호
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p += 1) {
    doc.setPage(p);
    doc.setFont(FONT, 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...C.sub);
    doc.text(`${report.title} · ${p} / ${pages}`, W - M, H - 7, { align: 'right' });
  }
  doc.save(report.filename);
}
