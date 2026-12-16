import type { StibeeDailyRow } from '../types/dashboard';
import { sumBy } from './format';

/** 달 끝(그 달의 마지막 수집일)까지의 주소록별 마지막 값 — 그 달에 수집한 날이 없으면 그 달은 비운다 */
export const snapshotOf = (rows: StibeeDailyRow[], month: string): Map<string, StibeeDailyRow> => {
  const out = new Map<string, StibeeDailyRow>();
  rows.forEach((r) => {
    if (r.date.slice(0, 7) !== month) return;
    const had = out.get(r.listId);
    if (!had || r.date > had.date) out.set(r.listId, r);
  });
  return out;
};

/** 주소록을 모두 더한 값 */
export const sumOf = (snap: Map<string, StibeeDailyRow>, k: 'subscribed' | 'unsubscribed' | 'ready' | 'archived'): number => sumBy([...snap.values()], (r) => r[k]);
