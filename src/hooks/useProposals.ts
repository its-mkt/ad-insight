import { useEffect, useSyncExternalStore } from 'react';
import type { SiteId } from '../types/dashboard';
import { isOpenProposal, proposalKey, requestProposals, type Proposal, type ProposalMemoRow, type ProposalRequest, type ProposalResponse, type ProposalTarget } from '../lib/proposals';
import { readJSON, writeJSON } from '../utils/storage';

interface ProposalsState {
  /** 받아 둔 목록의 사이트·계정 ('itket|계정') */
  key: string;
  /** 아직 받지 않았으면 null */
  rows: Proposal[] | null;
  /** 대상(proposalKey) → 내 메모. 받지 못했으면 null — 화면이 메모 칸을 숨긴다 */
  memos: Map<string, ProposalMemoRow> | null;
  error: string;
  /** 제안 번호 → 마지막으로 읽은 글 번호, 열어 봤지만 답글이 없었으면 0 (이 브라우저에만 저장) */
  seen: Record<number, number>;
}

const seenKey = (key: string) => `adi:proposals-seen:${key}`;
/** 남이 쓴 글(상태 변경 포함) 중 마지막 번호 */
const lastOther = (p: Proposal): number => p.replies.reduce((n, r) => (r.mine ? n : Math.max(n, r.id)), 0);
/** 내가 쓴 답글(상태 변경 포함) 중 마지막 번호 */
const lastMine = (p: Proposal): number => p.replies.reduce((n, r) => (r.mine ? Math.max(n, r.id) : n), 0);
/** 내가 쓰거나 답한 제안에, 내 마지막 글과 마지막으로 읽은 글보다 뒤에 남이 남긴 글이 있는지 */
const hasNew = (p: Proposal, seen: Record<number, number>): boolean => {
  const myLast = lastMine(p);
  return (p.mine || myLast > 0) && lastOther(p) > Math.max(myLast, seen[p.id] || 0);
};
/** 광고 표의 점 — 남이 남긴 제안을 아직 열지 않았거나, 읽은 뒤 남이 남긴 글이 있는지 (내가 참여하지 않은 제안도 포함) */
const isUnread = (p: Proposal, seen: Record<number, number>): boolean => {
  const myLast = lastMine(p);
  return lastOther(p) > Math.max(myLast, seen[p.id] || 0) || (!p.mine && !myLast && seen[p.id] === undefined);
};

/**
 * 개선 제안 목록 — 검색 결과의 제안 버튼·개선 제안 화면·사이드바 미처리 건수가 같은 목록을 쓴다.
 * 한 곳에서 남기면 다른 곳도 바로 바뀌도록 화면 밖(모듈)에 한 벌만 둔다 (useMembers 와 같은 방식)
 */
let state: ProposalsState = { key: '', rows: null, memos: null, error: '', seen: {} };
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
    // 메모만 읽지 못했으면 받아 둔 메모를 그대로 둔다 (쓰는 중인 칸이 사라지지 않게)
    setState({ rows: res.rows, error: '', memos: res.memos ? new Map(res.memos.map((m) => [proposalKey(m), m])) : state.memos });
  } else if (req.action === 'list') setState({ error: res.error || '' });
  return res;
}

/** 대화를 열어 본 제안 — 새 글 표시를 끈다 */
export function markProposalSeen(p: Proposal): void {
  const last = lastOther(p);
  if (!state.key || last <= (state.seen[p.id] ?? -1)) return;
  const seen = { ...state.seen, [p.id]: last };
  writeJSON(seenKey(state.key), seen);
  setState({ seen });
}

/** 목록을 다시 받는다 */
export const reloadProposals = (site: SiteId): Promise<ProposalResponse> => sendProposal(site, { action: 'list' });

/** 이 대상에 내가 쓴 메모 — 없으면 '', 메모를 쓸 수 없으면 undefined */
export function useMemoOf(target: ProposalTarget): string | undefined {
  const { memos } = useSyncExternalStore(subscribe, getSnapshot);
  return memos ? memos.get(proposalKey(target))?.body || '' : undefined;
}

/** 개선 제안 목록. userId 가 비어 있으면(볼 수 없는 계정) 받지 않는다 */
export function useProposals(site: SiteId, userId: string): ProposalsState & { open: number; fresh: Set<number>; unread: Set<number> } {
  const snap = useSyncExternalStore(subscribe, getSnapshot);
  const key = userId ? `${site}|${userId}` : '';
  useEffect(() => {
    if (state.key === key) return;
    setState({ key, rows: null, memos: null, error: '', seen: key ? readJSON(seenKey(key), {}) : {} });
    if (key) void reloadProposals(site);
  }, [key, site]);
  // 사이트·계정이 바뀐 직후 한 번은 이전 목록이 남아 있으므로 비운 값으로 보인다
  const now = snap.key === key ? snap : { key, rows: null, memos: null, error: '', seen: {} };
  // 새 글(답글·상태 변경)이 있는 제안 번호
  const fresh = new Set(now.rows?.filter((p) => hasNew(p, now.seen)).map((p) => p.id));
  const unread = new Set(now.rows?.filter((p) => isUnread(p, now.seen)).map((p) => p.id));
  return { ...now, fresh, unread, open: now.rows?.filter(isOpenProposal).length || 0 };
}
