import { useEffect, useSyncExternalStore } from 'react';
import type { SiteId } from '../types/dashboard';
import { isOpenProposal, requestProposals, type Proposal, type ProposalRequest, type ProposalResponse } from '../lib/proposals';

interface ProposalsState {
  /** 받아 둔 목록의 사이트·계정 ('itket|계정') */
  key: string;
  /** 아직 받지 않았으면 null */
  rows: Proposal[] | null;
  error: string;
}

/**
 * 개선 제안 목록 — 검색 결과의 제안 버튼·개선 제안 화면·사이드바 미처리 건수가 같은 목록을 쓴다.
 * 한 곳에서 남기면 다른 곳도 바로 바뀌도록 화면 밖(모듈)에 한 벌만 둔다 (useMembers 와 같은 방식)
 */
let state: ProposalsState = { key: '', rows: null, error: '' };
/** 요청 순번과 마지막으로 반영한 순번 — 늦게 온 옛 답이 새 목록을 덮지 않게 */
let sent = 0;
let applied = 0;
const listeners = new Set<() => void>();
const setState = (next: Partial<ProposalsState>) => {
  state = { ...state, ...next };
  listeners.forEach((fn) => fn());
};
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
const getSnapshot = () => state;

/** 요청을 보내고 돌려받은 목록으로 바꾼다 */
export async function sendProposal(site: SiteId, req: ProposalRequest): Promise<ProposalResponse> {
  const order = ++sent;
  const key = state.key;
  const res = await requestProposals(site, req);
  // 그 사이 사이트·계정이 바뀌었거나 더 나중 요청의 답이 이미 왔으면 목록은 건드리지 않는다
  if (key !== state.key || order < applied) return res;
  if (res.rows) {
    applied = order;
    setState({ rows: res.rows, error: '' });
  } else if (req.action === 'list') setState({ error: res.error || '' });
  return res;
}

/** 목록을 다시 받는다 */
export const reloadProposals = (site: SiteId): Promise<ProposalResponse> => sendProposal(site, { action: 'list' });

/** 개선 제안 목록. userId 가 비어 있으면(볼 수 없는 계정) 받지 않는다 */
export function useProposals(site: SiteId, userId: string): ProposalsState & { open: number } {
  const snap = useSyncExternalStore(subscribe, getSnapshot);
  const key = userId ? `${site}|${userId}` : '';
  useEffect(() => {
    if (state.key === key) return;
    setState({ key, rows: null, error: '' });
    if (key) void reloadProposals(site);
  }, [key, site]);
  // 사이트·계정이 바뀐 직후 한 번은 이전 목록이 남아 있으므로 비운 값으로 보인다
  const now = snap.key === key ? snap : { key, rows: null, error: '' };
  return { ...now, open: now.rows?.filter(isOpenProposal).length || 0 };
}
