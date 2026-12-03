import type { ViewId } from '../types/dashboard';
import { VIEW_TITLES } from './constants';
import { fromDayKey, WEEKDAY_LABELS } from './dayRange';

/** 이용 현황 화면의 표기 도우미 */

/** 초 → "1시간 5분" · "12분 30초" · "40초" */
export const durationText = (sec: number) => {
  const s = Math.round(sec);
  if (s <= 0) return '–';
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h) return m ? `${h}시간 ${m}분` : `${h}시간`;
  if (m) return s % 60 && m < 10 ? `${m}분 ${s % 60}초` : `${m}분`;
  return `${s}초`;
};

/** '2026-11-05' → '26.11.05 (목)' */
export const dayWithWeekday = (key: string) => `${key.slice(2).replace(/-/g, '.')} (${WEEKDAY_LABELS[fromDayKey(key).getDay()]})`;

/** '2026-11' · '2026-11-05' → '2026.11' */
export const monthText = (key: string) => key.slice(0, 7).replace('-', '.');

const pad2 = (n: number) => String(n).padStart(2, '0');
/** 한국 시간 날짜 "2026-12-03" */
const kstYmd = (ms: number) => new Date(ms + 9 * 3600 * 1000).toISOString().slice(0, 10);
/** ISO 시각 → 한국 시간 날짜("2026-12-03")·월일("12.03")·시각("11:01"), 잘못된 값이면 null */
const kstParts = (iso: string) => {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return null;
  const k = new Date(d.getTime() + 9 * 3600 * 1000);
  return {
    ymd: kstYmd(d.getTime()),
    day: `${pad2(k.getUTCMonth() + 1)}.${pad2(k.getUTCDate())}`,
    clock: `${pad2(k.getUTCHours())}:${pad2(k.getUTCMinutes())}`,
  };
};

/** ISO 시각 → "오늘 14:32" · "어제 14:32", 그 이전은 "11.19 14:32" (한국 시간 날짜 기준, 2026-12-03 사용자 요청) */
export const lastAtText = (iso: string, now: number = Date.now()) => {
  const t = kstParts(iso);
  if (!t) return '–';
  const label = t.ymd === kstYmd(now) ? '오늘' : t.ymd === kstYmd(now - 24 * 3600 * 1000) ? '어제' : t.day;
  return `${label} ${t.clock}`;
};

/** ISO 시각 → "09:12" (한국 시간, 오늘 시각처럼 날짜가 뻔할 때) */
export const clockText = (iso: string) => kstParts(iso)?.clock ?? '–';

/** ISO 시각 → "방금" · "2분 전" (now 기준) */
export const agoText = (iso: string, now: number) => {
  const sec = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (!iso || Number.isNaN(sec)) return '–';
  return sec < 60 ? '방금' : `${Math.floor(sec / 60)}분 전`;
};

/** 화면 id → 메뉴 이름 (모르는 id 는 그대로) */
export const viewTitle = (id: string) => VIEW_TITLES[id as ViewId] ?? id;
