import type { KeywordRow, SiteId } from '../types/dashboard';
import type { StatusLevel } from '../components/common/StatusBadge';
import { currentAccessToken } from './access';
import { GW_AUTH, gwSession } from './gwAuth';
import { supabase, SUPABASE_URL } from './supabase';
import { readJSON, writeJSON } from '../utils/storage';

/**
 * 개선 제안 (화면 이름은 '의견', 2026-12-24 사용자 결정 — 코드·주소·표 이름은 proposals 그대로) — 키워드·광고그룹·캠페인·소재·카테고리에 남기는 제안·답글·처리 상태 (서버 함수 supabase/functions/proposals, 표 supabase/proposals.sql).
 * 요청마다 바뀐 목록 전체를 돌려받는다. 권한은 서버가 확인한다 (상태 변경은 에디터·마스터, 고치기·지우기는 본인 글)
 */
export type ProposalKind = 'stop' | 'bid' | 'budget' | 'edit' | 'keep' | 'etc';
export type ProposalStatus = 'open' | 'review' | 'done' | 'hold';

export const PROPOSAL_KINDS: { value: ProposalKind; label: string }[] = [
  { value: 'stop', label: '중지' },
  { value: 'bid', label: '입찰가 조정' },
  { value: 'budget', label: '예산 조정' },
  { value: 'edit', label: '문구 · 이미지 교체' },
  { value: 'keep', label: '유지 · 확대' },
  { value: 'etc', label: '기타' },
];
export const PROPOSAL_STATUSES: { value: ProposalStatus; label: string; level: StatusLevel; desc: string }[] = [
  { value: 'open', label: '대기', level: 'warn', desc: '아직 확인 전' },
  { value: 'review', label: '검토 중', level: 'neutral', desc: '마케팅팀 확인 중' },
  { value: 'done', label: '반영', level: 'ok', desc: '광고에 반영함' },
  { value: 'hold', label: '보류', level: 'neutral', desc: '지금은 반영하지 않음' },
];
/** 제안이 붙는 대상 */
export type ProposalTargetType = 'keyword' | 'adgroup' | 'campaign' | 'creative' | 'category';
/** 대상 이름과, 그 대상에 고를 수 있는 제안 종류 */
export const PROPOSAL_TARGETS: Record<ProposalTargetType, { label: string; kinds: ProposalKind[] }> = {
  keyword: { label: '키워드', kinds: ['stop', 'bid', 'keep', 'etc'] },
  adgroup: { label: '광고그룹', kinds: ['stop', 'bid', 'keep', 'etc'] },
  campaign: { label: '캠페인', kinds: ['stop', 'budget', 'keep', 'etc'] },
  creative: { label: '소재', kinds: ['stop', 'edit', 'keep', 'etc'] },
  category: { label: '카테고리', kinds: ['stop', 'budget', 'keep', 'etc'] },
};
export const kindLabel = (k: ProposalKind): string => PROPOSAL_KINDS.find((x) => x.value === k)?.label || k;
export const statusOf = (s: ProposalStatus) => PROPOSAL_STATUSES.find((x) => x.value === s) || PROPOSAL_STATUSES[0];
/** 아직 처리하지 않은 제안인지 (대기·검토 중) */
export const isOpenProposal = (p: { status: ProposalStatus }): boolean => p.status === 'open' || p.status === 'review';

/** 상태를 바꾼 사유 최대 글자 수 (서버와 같은 값) */
export const PROPOSAL_MAX_REASON = 200;
/** 본문 최대 글자 수 (서버·표와 같은 값) */
export const PROPOSAL_MAX_TEXT = 500;

/** 제안할 때 화면에 보이던 값 */
export interface ProposalSnapshot {
  period: string;
  cost: number;
  imp: number;
  clk: number;
  conv: number;
  bid: number;
  /** 총 접수 견적 — 카테고리 제안만 */
  quotes?: number;
}
interface Post {
  id: number;
  body: string;
  author_name: string;
  author_team: string;
  created_at: string;
  edited_at: string | null;
  /** 내가 쓴 글인지 */
  mine: boolean;
}
export interface ProposalReply extends Post {
  /** 상태를 바꾼 기록이면 바꾼 상태 (이때 body 는 사유, 없으면 '') */
  status: ProposalStatus | null;
  /** 답글에 단 답글이면 맨 위 답글의 번호 (들여쓰기는 한 단계뿐) */
  parent_id?: number | null;
}
/**
 * 제안이 붙는 대상 — target 이 없으면 키워드 (키워드 표의 행을 그대로 넘긴다).
 * keyword 칸에는 소재면 대표 제목, 카테고리면 '1차 > 2차' 이름을, match 칸에는 소재 ID 를 둔다. 카테고리는 매체가 없다('')
 */
export type ProposalTarget = Pick<KeywordRow, 'media' | 'campaign' | 'adgroup' | 'keyword' | 'match'> & { target?: ProposalTargetType };
/** 제안할 대상 + 화면에 보이는 실적 */
export type ProposalSubject = ProposalTarget & Pick<KeywordRow, 'cost' | 'imp' | 'clk' | 'conv'> & { bid?: number; quotes?: number };
export interface Proposal extends Post, ProposalTarget {
  kind: ProposalKind;
  status: ProposalStatus;
  snapshot: ProposalSnapshot;
  replies: ProposalReply[];
}
/** 내 메모 — 제안이 아니라 대상(키워드·광고그룹 등)에 붙어, 제안이 없어도 쓰고 새 제안을 써도 이어진다. 나에게만 온다 */
export type ProposalMemoRow = ProposalTarget & { body: string; updated_at: string };

export const targetOf = (t: ProposalTarget) => PROPOSAL_TARGETS[t.target || 'keyword'];
/** 대상의 이름 */
export const targetName = (t: ProposalTarget): string => t.keyword || t.adgroup || t.campaign;
/** 표의 행 등에서 대상을 가리키는 칸만 — 서버로 보낼 때 */
export const targetFields = ({ target = 'keyword', media, campaign, adgroup, keyword, match }: ProposalTarget): ProposalTarget => ({ target, media, campaign, adgroup, keyword, match: match || '' });
/** 같은 대상이면 같은 키 — 소재는 문구가 바뀌어도 소재 ID 로 찾는다 (서버 함수 memoKey 와 같은 규칙) */
export const proposalKey = (k: ProposalTarget): string =>
  (k.target === 'creative' && k.match ? ['creative', k.media, k.match] : [k.target || 'keyword', k.media, k.campaign.trim(), k.adgroup.trim(), k.keyword, k.match || '']).join('\u0001');

export type ProposalRequest =
  | { action: 'list' }
  | { action: 'create'; kind: ProposalKind; body: string; keyword: ProposalTarget; snapshot: ProposalSnapshot }
  | { action: 'reply'; id: number; body: string; parent_id?: number }
  | { action: 'status'; id: number; status: ProposalStatus; body?: string }
  | { action: 'memo'; keyword: ProposalTarget; body: string }
  | { action: 'edit'; id: number; reply_id?: number; body: string }
  | { action: 'delete'; id: number; reply_id?: number };

export interface ProposalResponse {
  /** 새로 만들거나 바꾼 제안 번호 */
  id?: number;
  rows?: Proposal[];
  /** 내 메모 전부 — 서버가 메모를 지원하지 않거나 읽지 못했으면 없다 */
  memos?: ProposalMemoRow[];
  error?: string;
}

const ERROR_TEXT: Record<string, string> = {
  forbidden: '권한이 없습니다. 다시 로그인한 뒤 시도해 주세요.',
  not_found: '이미 지워진 의견입니다.',
  bad_request: '내용을 확인해 주세요.',
  network: '연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요.',
};
const errorText = (code: string): string => ERROR_TEXT[code] || '처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.';

/** 글에 표시할 내 이름·부서 */
async function authorOf(): Promise<{ name: string; team: string }> {
  const { data } = await supabase.auth.getSession();
  const m = data.session?.user.user_metadata;
  if (data.session) return { name: m?.name || data.session.user.email?.split('@')[0] || '', team: m?.team || '' };
  const gw = GW_AUTH ? await gwSession().catch(() => null) : null;
  return { name: gw?.name || '', team: gw?.team || '' };
}

export async function requestProposals(site: SiteId, req: ProposalRequest): Promise<ProposalResponse> {
  if (PROPOSALS_LOCAL) return localRequest(site, req);
  try {
    const [token, author] = await Promise.all([currentAccessToken(), authorOf()]);
    const res = await fetch(`${SUPABASE_URL}/functions/v1/proposals`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' }, // 사전 요청(preflight) 없이 보낸다 (usage-gw 와 같게)
      body: JSON.stringify({ ...req, site, token, ...author }),
    });
    const j = (await res.json()) as ProposalResponse;
    if (!res.ok || !j.rows) return { error: errorText(j.error || '') };
    return j;
  } catch {
    return { error: errorText('network') };
  }
}

// ── 로컬 개발 서버 ──
/**
 * 로컬 개발 서버는 운영 DB 에 시험 글이 쌓이지 않게 이 브라우저(localStorage)에만 저장한다.
 * 서버 함수까지 확인하려면 .env.local 에 VITE_PROPOSALS_SERVER=1. 운영 빌드에서는 꺼진다
 */
export const PROPOSALS_LOCAL: boolean = import.meta.env.DEV && import.meta.env.VITE_PROPOSALS_SERVER !== '1';

async function localRequest(site: SiteId, req: ProposalRequest): Promise<ProposalResponse> {
  const key = `adi:dev-proposals:${site}`;
  let rows = readJSON<Proposal[]>(key, []);
  const memoKey = `adi:dev-proposal-memos:${site}`;
  let memos = readJSON<ProposalMemoRow[]>(memoKey, []);
  const author = await authorOf();
  const post = (body: string) => ({ id: Date.now(), body, author_name: author.name || '로컬 사용자', author_team: author.team, created_at: new Date().toISOString(), edited_at: null, mine: true });
  let id = 'id' in req ? req.id : undefined;
  const patch = (fn: (p: Proposal) => Proposal) => (rows = rows.map((p) => (p.id === id ? fn(p) : p)));
  if (req.action === 'create') {
    const p: Proposal = { ...post(req.body), ...req.keyword, kind: req.kind, status: 'open', snapshot: req.snapshot, replies: [] };
    id = p.id;
    rows = [p, ...rows];
  } else if (req.action === 'reply') patch((p) => ({ ...p, replies: [...p.replies, { ...post(req.body), status: null, parent_id: req.parent_id ?? null }] }));
  else if (req.action === 'status') patch((p) => ({ ...p, status: req.status, replies: [...p.replies, { ...post(req.body || ''), status: req.status }] }));
  else if (req.action === 'memo') {
    memos = memos.filter((m) => proposalKey(m) !== proposalKey(req.keyword));
    if (req.body) memos.push({ ...req.keyword, body: req.body, updated_at: new Date().toISOString() });
    writeJSON(memoKey, memos);
  } else if (req.action === 'edit') {
    const edit = { body: req.body, edited_at: new Date().toISOString() };
    patch((p) => (req.reply_id ? { ...p, replies: p.replies.map((r) => (r.id === req.reply_id ? { ...r, ...edit } : r)) } : { ...p, ...edit }));
  } else if (req.action === 'delete') {
    if (req.reply_id) patch((p) => ({ ...p, replies: p.replies.filter((r) => r.id !== req.reply_id) }));
    else rows = rows.filter((p) => p.id !== id);
  }
  if (req.action !== 'list') writeJSON(key, rows);
  return { id, rows, memos };
}
