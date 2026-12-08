/**
 * 스티비 "전체 통계" 내려받기(zip 또는 압축 푼 폴더의 CSV) → 발송 성과 숫자.
 * CSV 는 구독자 한 명당 한 줄(이메일·이름 포함)이라 브라우저 안에서 줄 수만 세고, 내용은 어디에도 보내거나 남기지 않는다 (2026-12-08).
 * 개인정보가 없는 '링크별 클릭' 표와 발송 실패 이유별 건수만 그대로 옮긴다 (2026-12-08 사용자 결정).
 */

import type { StibeeLinkClick } from '../types/dashboard';
export type { StibeeLinkClick };

/** 링크 정렬 — 클릭한 구독자 많은 순, 같으면 클릭 수 많은 순 */
export const byClicks = (a: StibeeLinkClick, b: StibeeLinkClick): number => b[1] - a[1] || b[2] - a[2];

/** 이유 → 건수를 많은 순 [이유, 건수] 목록으로 */
export const sortedCounts = (o: Record<string, number>): [string, number][] => Object.entries(o).sort((a, b) => b[1] - a[1]);

/** 파일에서 센 발송 성과 */
export interface StibeeReportCounts {
  requested: number;
  delivered: number;
  opens: number;
  clicks: number;
  unsubscribed: number;
  /** 가장 이른 발송완료일 (YYYY-MM-DD HH:mm) — 없으면 '' */
  sent: string;
  /** 링크별 클릭 (클릭한 구독자 많은 순) — 예전 파일에 '링크별 클릭' 이 없으면 빈 목록 */
  links: StibeeLinkClick[];
  /** 발송 실패 이유 → 건수 (소프트바운스·하드바운스(휴면 회원) 등 스티비 글자 그대로) */
  failReasons: Record<string, number>;
}

/** 꼭 있어야 하는 파일 (스티비가 붙이는 이름 그대로) */
const NEED = { delivered: '발송 성공', failed: '발송 실패', opens: '오픈', clicks: '클릭', unsubscribed: '수신거부' } as const;
/** 있으면 읽는 파일 — 개인정보 없음 */
const LINKS = '링크별 클릭';

/** CSV 를 따옴표 규칙대로 읽어 줄 배열로 — 이름 칸 안의 쉼표·줄바꿈도 한 칸으로 */
const parseCsv = (text: string): string[][] => {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
};

/** 경로·확장자를 뗀 파일 이름 (맥에서 만든 폴더의 풀어 쓴 한글도 맞춘다) */
const baseName = (path: string): string => (path.split(/[\\/]/).pop() ?? '').replace(/\.csv$/i, '').normalize('NFC').trim();

/** 서버(Code.gs stibeeLinksJson_ · stibeeFailJson_)가 받는 한도 — 넘으면 그 메일 저장이 통째로 거부되므로 보내기 전에 이 안으로 줄인다 (2026-12-08) */
const LINK_MAX = 100;
const LINK_URL_MAX = 1000;
const FAIL_KEY_MAX = 30;
const FAIL_KEY_LEN = 50;
const JSON_MAX = 45000;

/** 링크별 클릭을 서버 한도 안으로 — 너무 긴 주소는 빼고, 클릭 많은 순 100개까지, JSON 이 길면 아래부터 덜어 낸다 */
const fitLinks = (links: StibeeLinkClick[]): StibeeLinkClick[] => {
  const out = links.filter(([url]) => url.length <= LINK_URL_MAX).slice(0, LINK_MAX);
  while (out.length && JSON.stringify(out).length > JSON_MAX) out.pop();
  return out;
};

/** 실패 이유를 서버 한도 안으로 — 이름은 50자, 많은 순 29개 + 나머지는 '기타'로 합친다 (합은 그대로 발송 실패 수) */
const fitFailReasons = (reasons: Record<string, number>): Record<string, number> => {
  const merged = new Map<string, number>();
  Object.entries(reasons).forEach(([k, c]) => {
    const key = k.trim().slice(0, FAIL_KEY_LEN) || '(이유 없음)';
    merged.set(key, (merged.get(key) ?? 0) + c);
  });
  const sorted = [...merged].sort((a, b) => b[1] - a[1]);
  if (sorted.length <= FAIL_KEY_MAX) return Object.fromEntries(sorted);
  const out = Object.fromEntries(sorted.slice(0, FAIL_KEY_MAX - 1));
  out['기타'] = (out['기타'] ?? 0) + sorted.slice(FAIL_KEY_MAX - 1).reduce((n, [, c]) => n + c, 0);
  return out;
};

/** 이름 → CSV 글자 묶음에서 숫자를 센다. 빠진 파일이 있으면 그 이름들을 담아 오류를 던진다 */
export const countStibeeReport = (csvByName: Map<string, string>): StibeeReportCounts => {
  const missing = Object.values(NEED).filter((n) => !csvByName.has(n));
  if (missing.length) throw new Error(`missing:${missing.join(', ')}`);
  const table = (n: string) => parseCsv(csvByName.get(n) ?? '');
  // 머리글을 뺀 줄 수
  const rowsOf = (t: string[][]) => Math.max(t.length - 1, 0);
  // 발송완료일 — 발송 성공 파일의 가장 이른 값 (분까지)
  const ok = table(NEED.delivered);
  const at = ok[0]?.findIndex((h) => h.trim() === '발송완료일') ?? -1;
  const sent = at < 0 ? '' : ok.slice(1).map((r) => (r[at] ?? '').trim().slice(0, 16)).filter((v) => /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(v)).sort()[0] ?? '';
  const delivered = rowsOf(ok);
  // 실패 이유별 건수 — 이메일 칸은 읽지 않는다
  const failed = table(NEED.failed);
  const why = failed[0]?.findIndex((h) => h.trim() === '발송 실패 이유') ?? -1;
  const failReasons: Record<string, number> = {};
  failed.slice(1).forEach((r) => {
    const k = (why < 0 ? '' : (r[why] ?? '').trim()) || '(이유 없음)';
    failReasons[k] = (failReasons[k] ?? 0) + 1;
  });
  // 링크별 클릭 — 머리글 '링크, 클릭, 클릭(중복포함)'
  const linkRows = csvByName.has(LINKS) ? table(LINKS) : [];
  const head = (linkRows[0] ?? []).map((h) => h.replace(/\s/g, ''));
  const [ui, ci, ti] = [head.indexOf('링크'), head.indexOf('클릭'), head.findIndex((h) => h.startsWith('클릭(중복'))];
  const links: StibeeLinkClick[] = ui < 0 || ci < 0 ? [] : linkRows.slice(1)
    .map((r): StibeeLinkClick => {
      const clickers = Number(r[ci]) || 0;
      return [(r[ui] ?? '').trim(), clickers, ti < 0 ? clickers : Number(r[ti]) || clickers];
    })
    .filter(([url]) => /^https?:\/\//i.test(url))
    .sort(byClicks);
  return {
    delivered,
    requested: delivered + rowsOf(failed),
    opens: rowsOf(table(NEED.opens)),
    clicks: rowsOf(table(NEED.clicks)),
    unsubscribed: rowsOf(table(NEED.unsubscribed)),
    sent,
    links: fitLinks(links),
    failReasons: fitFailReasons(failReasons),
  };
};

/** 고른 파일들(zip 하나 또는 CSV 여러 개, 섞여도 됨) → 이름별 CSV 글자. zip 라이브러리는 zip 이 있을 때만 받는다 */
export const readStibeeReportFiles = async (files: File[]): Promise<Map<string, string>> => {
  const out = new Map<string, string>();
  const utf8 = new TextDecoder('utf-8');
  // 같은 이름이 또 나오면 서로 다른 메일이 한 묶음에 섞인 것 — 뒤 파일로 덮어써 숫자가 섞이지 않게 막는다 (2026-12-08)
  const put = (name: string, text: string) => {
    if (out.has(name)) throw new Error(`dup:${name}`);
    out.set(name, text);
  };
  for (const f of files) {
    if (/\.zip$/i.test(f.name)) {
      const { unzipSync } = await import('fflate');
      const entries = unzipSync(new Uint8Array(await f.arrayBuffer()), { filter: (e) => /\.csv$/i.test(e.name) });
      Object.entries(entries).forEach(([name, data]) => put(baseName(name), utf8.decode(data)));
    } else if (/\.csv$/i.test(f.name)) {
      put(baseName(f.webkitRelativePath || f.name), await f.text());
    }
  }
  return out;
};

/** 폴더 안 파일 하나와 그 파일이 든 폴더 경로 (entry.fullPath 의 부모) */
interface DroppedFile {
  file: File;
  dir: string;
}

/** 끌어 놓은 폴더 안의 파일을 모두 꺼낸다 (readEntries 는 한 번에 일부만 줄 수 있어 빈 배열이 올 때까지 읽는다) */
const filesOfEntry = (entry: FileSystemEntry): Promise<DroppedFile[]> =>
  entry.isFile
    ? new Promise((ok) => (entry as FileSystemFileEntry).file((f) => ok([{ file: f, dir: entry.fullPath.replace(/\/[^/]*$/, '') }]), () => ok([])))
    : new Promise((ok) => {
        const reader = (entry as FileSystemDirectoryEntry).createReader();
        const all: FileSystemEntry[] = [];
        const next = () =>
          reader.readEntries(
            (batch) => {
              if (!batch.length) return void Promise.all(all.map(filesOfEntry)).then((l) => ok(l.flat()));
              all.push(...batch);
              next();
            },
            () => ok([]),
          );
        next();
      });

/** 메일 하나 몫의 파일 묶음 — 제목 짐작에 쓰는 이름(zip·폴더 이름, CSV 만 고르면 '')과 파일들 */
export interface StibeeReportGroup {
  name: string;
  files: File[];
}

/** 고른 파일들을 메일 하나씩으로 나눈다 — zip 은 하나가 한 통, 따로 고른 CSV 는 모두 합쳐 한 통 (2026-12-08 여러 zip 한 번에 올리기) */
export const groupStibeeReportFiles = (files: File[], csvName = ''): StibeeReportGroup[] => {
  const zips = files.filter((f) => /\.zip$/i.test(f.name)).map((f) => ({ name: f.name, files: [f] }));
  const csvs = files.filter((f) => /\.csv$/i.test(f.name));
  return csvs.length ? [...zips, { name: csvName, files: csvs }] : zips;
};

/** 끌어 놓은 폴더 하나 → 메일별 묶음. zip 은 하나가 한 통, CSV 는 든 하위 폴더마다 한 통 — 메일 폴더 여러 개를 모아 둔 상위 폴더도 섞이지 않는다 (2026-12-08).
 *  CSV 묶음 이름은 그 하위 폴더 이름 */
const groupsOfFolder = (files: DroppedFile[], folderName: string): StibeeReportGroup[] => {
  const zips = files.filter((x) => /\.zip$/i.test(x.file.name)).map((x) => ({ name: x.file.name, files: [x.file] }));
  const byDir = new Map<string, File[]>();
  files.filter((x) => /\.csv$/i.test(x.file.name)).forEach((x) => byDir.set(x.dir, [...(byDir.get(x.dir) ?? []), x.file]));
  return [...zips, ...[...byDir].map(([dir, list]) => ({ name: dir.split('/').pop() || folderName, files: list }))];
};

/**
 * 끌어 놓은 것 중 폴더가 있으면 메일별 묶음(폴더 안 CSV = 한 통, zip 하나 = 한 통 — zip 을 모아 둔 폴더도 됨, 낱개 CSV 는 합쳐 한 통), 없으면 null (그때는 FileDrop 이 그대로 받는다).
 * 폴더 여러 개를 함께 놓아도 같은 이름의 CSV 가 섞이지 않게 폴더마다 따로 센다
 */
export const folderDropOf = (dt: DataTransfer): Promise<StibeeReportGroup[]> | null => {
  const entries = [...dt.items].map((it) => it.webkitGetAsEntry?.()).filter((x): x is FileSystemEntry => !!x);
  if (!entries.some((x) => x.isDirectory)) return null;
  return Promise.all(entries.map(async (x) => ({ entry: x, files: await filesOfEntry(x) }))).then((list) => [
    ...list.filter((x) => x.entry.isDirectory).flatMap((x) => groupsOfFolder(x.files, x.entry.name)),
    ...groupStibeeReportFiles(list.filter((x) => !x.entry.isDirectory).flatMap((x) => x.files.map((d) => d.file))),
  ]);
};

/** 내려받은 zip·폴더 이름 → 제목 짐작 ("…뉴스레터 2026년_전체 통계_20261207180536" → "…뉴스레터 2026년"). 스티비가 이름을 줄여 끝이 잘릴 수 있다 */
export const stibeeReportTitleOf = (name: string): string =>
  name.replace(/\.zip$/i, '').replace(/_전체 통계_\d+$/, '').normalize('NFC').trim();

/**
 * 주소록 추천 — 발송 대상 수와 발송 날(없으면 가장 가까운 수집일)의 '구독 중' 수가 가장 가까운 주소록.
 * 구독자 수는 2026-12-07 부터 모으므로 그 전 발송은 차이가 클 수 있다 (기본값일 뿐, 고를 수 있다)
 */
export const suggestStibeeList = (daily: { date: string; listId: string; subscribed: number }[], sentDay: string, requested: number): string => {
  const at = Date.parse(sentDay);
  const near = new Map<string, { gap: number; subscribed: number }>();
  daily.forEach((r) => {
    const gap = Math.abs(Date.parse(r.date) - at);
    const had = near.get(r.listId);
    if (!had || gap < had.gap) near.set(r.listId, { gap, subscribed: r.subscribed });
  });
  let best = '';
  let bestDiff = Infinity;
  near.forEach((v, id) => {
    const diff = Math.abs(v.subscribed - requested);
    if (diff < bestDiff) { best = id; bestDiff = diff; }
  });
  return best;
};
