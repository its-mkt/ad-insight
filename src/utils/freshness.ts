import type { DashboardData } from '../types/dashboard';

/** 매시간 도는 수집이 이 시간 넘게 멈추면 지연으로 본다 (한두 번 늦게 도는 것은 지연으로 보지 않는다) */
export const STALE_HOURS = 3;

/** 수집기별 이름 — 사이드바 수집 배지 툴팁과 같은 글자 */
const SOURCE_LABELS: Record<keyof DashboardData['sources'], string> = {
  google: 'Google 광고비·키워드',
  naver: '네이버 광고비·키워드',
  quote: '견적 접수',
  godo: '고도몰 주문',
};

export interface SourceDelay {
  key: keyof DashboardData['sources'];
  label: string;
  /** 마지막 수집 시각 (수집기가 남긴 글자 그대로, 예: '2026-12-03 09:10') */
  at: string;
  /** 지금까지 지난 시간 (시간, 내림) */
  hours: number;
}

/**
 * 수집기가 남기는 시각('yyyy-MM-dd HH:mm', 한국 시간) → ms. 시간대가 붙은 ISO 글자도 읽는다. 못 읽으면 null.
 * 시간대 없는 글자는 한국 시간(+09:00)으로 읽어 브라우저 시간대와 상관없이 같게 계산한다
 */
export function parseCollectedAt(s: string): number | null {
  const v = s.trim();
  const m = v.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(:\d{2})?$/);
  const t = m ? Date.parse(`${m[1]}T${m[2]}${m[3] || ':00'}+09:00`) : Date.parse(v);
  return Number.isFinite(t) ? t : null;
}

/** 마지막 수집 뒤 STALE_HOURS 시간 넘게 지난 수집기 — 시각을 남긴 적 없는 수집기(빈 값)는 판단하지 않는다 */
export function sourceDelays(sources: DashboardData['sources'] | undefined, now = Date.now()): SourceDelay[] {
  if (!sources) return [];
  return (Object.keys(SOURCE_LABELS) as (keyof DashboardData['sources'])[]).flatMap((key) => {
    const at = sources[key] || '';
    const t = at ? parseCollectedAt(at) : null;
    if (t === null) return [];
    const hours = Math.floor((now - t) / 3_600_000);
    return hours >= STALE_HOURS ? [{ key, label: SOURCE_LABELS[key], at, hours }] : [];
  });
}

/** '4시간 전' · '2일 전' */
export const agoText = (hours: number): string => (hours >= 48 ? `${Math.floor(hours / 24)}일 전` : `${hours}시간 전`);
