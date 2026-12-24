import React, { Fragment, useEffect, useRef, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';
import type { SiteId } from '../../types/dashboard';
import { useAuth } from '../../context/AuthContext';
import { markProposalSeen, sendProposal } from '../../hooks/useProposals';
import { useSubmit } from '../../hooks/useSubmit';
import {
  PROPOSAL_MAX_REASON,
  PROPOSAL_STATUSES,
  isOpenProposal,
  kindLabel,
  statusOf,
  targetOf,
  type Proposal,
  type ProposalReply,
  type ProposalRequest,
  type ProposalResponse,
  type ProposalStatus,
} from '../../lib/proposals';
import { ActionMenu } from '../common/ActionMenu';
import { Avatar } from '../common/Avatar';
import { Button } from '../common/Button';
import { MoreButton } from '../common/MoreButton';
import { Modal } from '../common/Modal';
import { Muted } from '../common/Muted';
import { Notice } from '../common/Notice';
import { SegmentedControl } from '../common/SegmentedControl';
import { showToast } from '../common/Toast';
import { TextInput } from '../common/TextInput';
import { ProposalMemo, ProposalMemoAdd } from './ProposalMemo';
import { ProposalKeyword, ProposalSnapshotBox, ProposalStatusBadge, ProposalTextarea, proposalTime } from './ProposalParts';
import { useDiscardGuard } from './useDiscardGuard';

interface ProposalThreadModalProps {
  site: SiteId;
  proposal: Proposal;
  onClose: () => void;
  /** 처리가 끝난(반영·보류) 대상에 새 제안을 쓸 때 — 없으면 버튼을 두지 않는다 */
  onWriteNew?: () => void;
}

/** 답글이 이보다 많으면 최근 것만 보이고 나머지는 '이전 대화 보기'로 접는다 */
const RECENT_REPLIES = 3;

/** 대화 한 줄 — 답글, 또는 상태를 바꾼 기록(path: 거쳐 온 상태) */
interface ThreadEntry {
  reply: ProposalReply;
  path?: ProposalStatus[];
  /** 이 답글에 달린 답글 */
  children: ProposalReply[];
}

/** 같은 사람이 연달아 바꾼 상태는 한 줄로 합친다 — 앞 기록에 사유가 있으면 따로 둔다 ('검토 중 → 반영 → 검토 중', 시각은 마지막). 제안은 늘 대기로 시작한다 */
const threadEntries = (replies: ProposalReply[]): ThreadEntry[] => {
  const entries: ThreadEntry[] = [];
  const tops = new Map<number, ThreadEntry>();
  let status: ProposalStatus = 'open';
  for (const reply of replies) {
    // 위 답글이 지워졌으면 제안에 바로 단 답글처럼 보인다
    const parent = reply.parent_id ? tops.get(reply.parent_id) : undefined;
    if (parent) {
      parent.children.push(reply);
      continue;
    }
    const last = entries[entries.length - 1];
    if (!reply.status) {
      const entry = { reply, children: [] };
      entries.push(entry);
      tops.set(reply.id, entry);
    } else if (last?.path && !last.reply.body && last.reply.author_name === reply.author_name && last.reply.author_team === reply.author_team)
      entries[entries.length - 1] = { reply, path: [...last.path, reply.status], children: [] };
    else entries.push({ reply, path: [status, reply.status], children: [] });
    status = reply.status || status;
  }
  return entries;
};

/** 안쪽 답글에 답할 때 앞에 붙이는 '@이름 ' — 들여쓰기는 한 단계뿐이라 누구에게 쓴 답인지 이름으로 보인다. 맨 위 답글은 연결선으로 보이므로 붙이지 않는다 */
const mentionOf = (r: ProposalReply): string => (r.parent_id && r.author_name ? `@${r.author_name} ` : '');

/** 제안 하나의 대화 창 — 제안 당시 수치 · 처리 상태 · 의견과 답글 (유튜브 댓글 모양, 2026-12-16 사용자 요청) */
export const ProposalThreadModal: React.FC<ProposalThreadModalProps> = ({ site, proposal: p, onClose, onWriteNew }) => {
  const { user, can } = useAuth();
  const canStatus = can('proposalStatus');
  /** 고르기만 하고 아직 저장하지 않은 처리 상태 — 저장 버튼을 눌러야 기록된다 */
  const [picked, setPicked] = useState<ProposalStatus | null>(null);
  const status = picked ?? p.status;
  /** 상태를 바꾸는 사유 (선택) */
  const [reason, setReason] = useState('');
  // 열어 두는 동안 들어온 글도 읽은 것으로 본다
  useEffect(() => markProposalSeen(p), [p]);
  const [reply, setReply] = useState('');
  const [showAll, setShowAll] = useState(false);
  const entries = threadEntries(p.replies);
  /** 접을 수 있는 이전 대화 줄 수 */
  const olderEntries = entries.length <= RECENT_REPLIES + 1 ? 0 : entries.length - RECENT_REPLIES;
  const hiddenEntries = showAll ? 0 : olderEntries;
  const hidden = entries.slice(0, hiddenEntries).reduce((n, e) => n + 1 + e.children.length, 0);
  /** 고치는 중인 글 — 제안은 0, 답글은 답글 번호 */
  const [editing, setEditing] = useState<{ id: number; text: string } | null>(null);
  /** 답글에 답하는 중인 글 — id 는 답할 답글, topId 는 그 묶음의 맨 위 답글 번호 */
  const [answering, setAnswering] = useState<{ id: number; topId: number; text: string; mention: string } | null>(null);
  const answerBody = answering && answering.text.trim() !== answering.mention.trim() ? answering.text.trim() : '';
  /** 쓰는 중인 내 메모 — 쓰고 있지 않으면 null */
  const [memoDraft, setMemoDraft] = useState<string | null>(null);
  const { busy, error, run } = useSubmit<ProposalResponse>();
  /** 지금 보내는 일 — 누른 버튼에만 '처리 중' 을 보인다 */
  const [acting, setActing] = useState<ProposalRequest['action'] | null>(null);
  const send = async (req: ProposalRequest): Promise<boolean> => {
    setActing(req.action);
    const ok = !(await run(() => sendProposal(site, req))).error;
    setActing(null);
    return ok;
  };

  // 저장하지 않은 글·상태가 있으면 닫기 전에 묻는다
  const original = editing && (editing.id ? p.replies.find((r) => r.id === editing.id)?.body : p.body);
  const { guard, dialog } = useDiscardGuard(!!reply.trim() || !!answerBody || status !== p.status || (!!editing && editing.text !== original) || (memoDraft !== null && memoDraft.trim() !== (p.memo || '')));

  // 누른 버튼이 사라질 때 키보드 위치를 잃지 않게 옮겨 둘 곳
  const threadRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  /** 쓰던 답글을 비우고 포커스는 입력칸에 둔다 */
  const closeReply = () => {
    setReply('');
    formRef.current?.querySelector('textarea')?.focus();
  };
  /** 대화가 길어 스크롤될 때 방금 남긴 맨 끝 글이 보이게 */
  const showLatest = () => setTimeout(() => threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight }), 0);
  const closeEdit = () => {
    setEditing(null);
    threadRef.current?.focus();
  };
  const openAnswer = (r: ProposalReply, topId: number) => {
    const open = () => setAnswering({ id: r.id, topId, text: mentionOf(r), mention: mentionOf(r) });
    if (answerBody && answering?.id !== r.id) guard(open);
    else if (answering?.id !== r.id) open();
    else if (!answerBody) closeAnswer(); // 빈 칸이면 한 번 더 눌러 닫는다
  };
  const closeAnswer = () => {
    setAnswering(null);
    threadRef.current?.focus({ preventScroll: true });
  };
  const saveAnswer = async () => {
    if (!answering || !answerBody || busy || !(await send({ action: 'reply', id: p.id, body: answerBody, parent_id: answering.topId }))) return;
    const { topId } = answering;
    closeAnswer();
    // 새 답글은 그 묶음의 끝에 붙는다 — 화면 밖이면 보이게
    setTimeout(() => threadRef.current?.querySelector(`[data-branch="${topId}"]`)?.lastElementChild?.scrollIntoView({ block: 'nearest' }), 0);
  };
  /** '@이름' 으로 시작하면 이름만 강조 (이 대화에 있는 사람일 때만) */
  const bodyOf = (body: string): React.ReactNode => {
    const mention = [p, ...p.replies].map((r) => r.author_name && `@${r.author_name}`).find((m) => m && body.startsWith(`${m} `));
    if (!mention) return body;
    return (
      <>
        <span className="proposal-mention">{mention}</span>
        {body.slice(mention.length)}
      </>
    );
  };
  // 답글 밑에 연 칸은 비어 있으면 취소 버튼이 없으므로 다른 곳으로 가면 닫는다 ('답글' 버튼은 openAnswer 가 맡는다)
  const idleAnswer = answering && !answerBody ? answering.id : 0;
  useEffect(() => {
    if (!idleAnswer) return;
    const onLeave = (e: Event) => {
      if (!(e.target as Element).closest?.('.proposal-reply.is-reply, .proposal-answer')) setAnswering((a) => (a?.id === idleAnswer ? null : a));
    };
    document.addEventListener('click', onLeave);
    document.addEventListener('keyup', onLeave);
    return () => {
      document.removeEventListener('click', onLeave);
      document.removeEventListener('keyup', onLeave);
    };
  }, [idleAnswer]);

  const saveEdit = async () => {
    const body = editing?.text.trim();
    if (editing && body && !busy && (await send({ action: 'edit', id: p.id, reply_id: editing.id || undefined, body }))) closeEdit();
  };
  const saveStatus = async () => {
    if (busy || !(await send({ action: 'status', id: p.id, status, body: reason.trim() || undefined }))) return;
    setPicked(null);
    setReason('');
    showLatest();
    showToast(`처리 상태를 저장했습니다. (${statusOf(status).label})`);
  };
  const saveMemo = async (body: string) => {
    if (busy || !(await send({ action: 'memo', id: p.id, body }))) return;
    setMemoDraft(null);
    threadRef.current?.focus({ preventScroll: true });
    showToast(body ? '메모를 저장했습니다. (나만 보임)' : '메모를 지웠습니다.');
  };
  const remove = async (replyId: number) => {
    if (!(await send({ action: 'delete', id: p.id, reply_id: replyId || undefined }))) return;
    showToast(replyId ? '답글을 지웠습니다.' : '제안을 지웠습니다.');
    if (!replyId) onClose();
  };

  /** 글 하나 — topId 는 답글 묶음의 맨 위 답글 번호 (제안은 0), 안쪽 답글이면 들여 쓴다 */
  const post = (x: Proposal | ProposalReply, replyId: number, topId = 0) => {
    const menu = x.mine && !!x.body && editing?.id !== replyId;
    return (
      <article key={replyId} className={`proposal-post${replyId !== topId ? ' is-reply' : ''}${menu ? ' is-mine' : ''}`}>
        <Avatar name={x.author_name} size="sm" />
        <div className="proposal-post-main">
          <header>
            <b>{x.author_name || '이름 없음'}</b>
            <Muted small>{[x.author_team, proposalTime(x.created_at), x.edited_at && '수정됨'].filter(Boolean).join(' · ')}</Muted>
            {menu && (
              <span className="proposal-menu">
                <ActionMenu
                  icon={MoreHorizontal}
                  aria-label={replyId ? '내 답글 관리' : '내 제안 관리'}
                  items={[
                    { key: 'edit', label: '고치기', onSelect: () => setEditing({ id: replyId, text: x.body }) },
                    { key: 'delete', label: '지우기', danger: true, confirmLabel: '한 번 더 누르면 지웁니다', onSelect: () => void remove(replyId) },
                  ]}
                />
              </span>
            )}
          </header>
          {!replyId && <p className="proposal-kind">{kindLabel(p.kind)} 제안</p>}
          {editing?.id === replyId ? (
            <div className="proposal-edit">
              <ProposalTextarea focusOnMount label="내용 고치기" rows={3} value={editing.text} onChange={(text) => setEditing({ id: replyId, text })} onEnter={replyId ? () => void saveEdit() : undefined} />
              <div className="proposal-actions">
                <Button size="sm" onClick={closeEdit} disabled={busy}>
                  취소
                </Button>
                <Button size="sm" variant="primary" onClick={() => void saveEdit()} disabled={busy || !editing.text.trim()}>
                  {acting === 'edit' ? '저장 중...' : '저장'}
                </Button>
              </div>
            </div>
          ) : (
            x.body && <p>{bodyOf(x.body)}</p>
          )}
          {replyId > 0 && editing?.id !== replyId && (
            <button type="button" className="proposal-answer" data-btn="proposal-answer" aria-label={`${x.author_name || '이름 없음'}에게 답글`} disabled={busy} onClick={() => openAnswer(x as ProposalReply, topId)}>
              답글
            </button>
          )}
        </div>
      </article>
    );
  };

  /** 답글 바로 밑에 열리는 답글 칸 */
  const answerForm = answering && (
    <form
      className="proposal-reply is-reply"
      onSubmit={(e) => {
        e.preventDefault();
        void saveAnswer();
      }}
    >
      <Avatar name={user?.name || user?.email} size="sm" />
      <div className="proposal-comment-box">
        <ProposalTextarea compact focusOnMount label="답글" rows={1} value={answering.text} onChange={(text) => setAnswering({ ...answering, text })} placeholder="답글 추가..." />
        {answerBody && (
          <div className="proposal-actions">
            <Button type="button" size="sm" className="proposal-comment-cancel" disabled={busy} onClick={closeAnswer}>
              취소
            </Button>
            <Button type="submit" size="sm" variant="primary" disabled={busy} data-btn="proposal-answer-save">
              {acting === 'reply' ? '등록 중...' : '등록'}
            </Button>
          </div>
        )}
      </div>
    </form>
  );

  return (
    <Modal open onClose={() => guard(onClose)} title="개선 제안" size="lg" className="proposal-modal">
      <div className="proposal-body">
        <ProposalKeyword target={p}>
          {/* 상태를 바꿀 수 있으면 아래 단추가 지금 상태를 보여 준다 */}
          <div className="proposal-keyword-end">
            {!canStatus && <ProposalStatusBadge status={p.status} />}
            {p.memo === '' && memoDraft === null && <ProposalMemoAdd onClick={() => setMemoDraft('')} />}
          </div>
        </ProposalKeyword>
        {p.memo !== undefined && <ProposalMemo memo={p.memo} draft={memoDraft} onDraft={setMemoDraft} onSave={(body) => void saveMemo(body)} busy={busy} saving={acting === 'memo'} />}
        <ProposalSnapshotBox label="제안 당시 수치" snapshot={p.snapshot} />
        {canStatus && (
          <div className="proposal-status">
            <div className="proposal-status-head">
              <b>처리 상태</b>
              <span role="status">
                {status === p.status ? <Muted small>기록용 · 실제 광고는 바뀌지 않음</Muted> : <span className="proposal-unsaved">저장 전 · 아래에서 저장하세요</span>}
              </span>
            </div>
            <SegmentedControl<ProposalStatus>
              size="sm"
              aria-label="처리 상태"
              options={PROPOSAL_STATUSES.map(({ value, label }) => ({ value, label, disabled: busy }))}
              value={status}
              onChange={setPicked}
            />
            {status !== p.status && (
              <form
                className="proposal-reason"
                onSubmit={(e) => {
                  e.preventDefault();
                  void saveStatus();
                }}
              >
                <TextInput
                  aria-label="상태를 바꾸는 사유 (선택)"
                  placeholder={`${statusOf(status).label} 사유 (선택)`}
                  maxLength={PROPOSAL_MAX_REASON}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </form>
            )}
          </div>
        )}
        <div className="proposal-thread" ref={threadRef} tabIndex={-1}>
          {post(p, 0)}
          {olderEntries > 0 && (
            <div className="proposal-more">
              <MoreButton
                label={showAll ? '이전 대화 접기' : `이전 대화 ${hidden}개 보기`}
                open={showAll}
                dataBtn="proposal-replies-more"
                onClick={() => setShowAll((v) => !v)}
              />
            </div>
          )}
          {entries.slice(hiddenEntries).map(({ reply: r, path, children }) =>
            path ? (
              // 상태를 바꾼 기록은 댓글이 아니라 한 줄로
              <p key={r.id} className="proposal-log">
                {r.author_name || '이름 없음'} · {path.slice(0, -1).map((s) => `${statusOf(s).label} → `)}
                <b>{statusOf(path[path.length - 1]).label}</b> · {proposalTime(r.created_at)}
                {r.body && <span className="proposal-log-reason">{r.body}</span>}
              </p>
            ) : (
              // 답글 + 그 답글에 달린 답글 — 바깥 대화와 같은 모양(연결선)을 한 단계 안에서 되풀이한다
              <div key={r.id} className="proposal-thread is-reply" data-branch={r.id}>
                {[r, ...children].map((x) => (
                  <Fragment key={x.id}>
                    {post(x, x.id, r.id)}
                    {answering?.id === x.id && answerForm}
                  </Fragment>
                ))}
              </div>
            ),
          )}
        </div>
        {error && <Notice tone="error">{error}</Notice>}
        <form
          ref={formRef}
          className="proposal-reply"
          onSubmit={async (e) => {
            e.preventDefault();
            if (reply.trim() && !busy && (await send({ action: 'reply', id: p.id, body: reply.trim() }))) {
              closeReply();
              showLatest();
            }
          }}
        >
          {/* 위 댓글들과 같은 모양(이름 첫 글자) — 사진은 이 크기에서 흐려 보여 쓰지 않는다 */}
          <Avatar name={user?.name || user?.email} size="sm" />
          <div className="proposal-comment-box">
            <ProposalTextarea compact label="답글" rows={1} value={reply} onChange={setReply} placeholder="답글 추가..." />
            {/* 글을 쓰기 시작해야 버튼이 나온다 */}
            {reply.trim() && (
              <div className="proposal-actions">
                <Button type="button" size="sm" className="proposal-comment-cancel" disabled={busy} onClick={closeReply}>
                  취소
                </Button>
                <Button type="submit" size="sm" variant="primary" disabled={busy} data-btn="proposal-reply">
                  {acting === 'reply' ? '등록 중...' : '등록'}
                </Button>
              </div>
            )}
          </div>
        </form>
        {(canStatus || (onWriteNew && !isOpenProposal(p))) && (
          <div className="proposal-actions proposal-foot">
            {onWriteNew && !isOpenProposal(p) && (
              <Button type="button" onClick={() => guard(onWriteNew)} disabled={busy}>
                이 {targetOf(p).label}에 새 제안
              </Button>
            )}
            {canStatus && (
              // 답글 '등록'과 헷갈리지 않게 무엇을 저장하는지 적는다
              <Button type="button" variant="primary" data-btn="proposal-status-save" disabled={busy || status === p.status} onClick={() => void saveStatus()}>
                {acting === 'status' ? '저장 중...' : '상태 저장'}
              </Button>
            )}
          </div>
        )}
      </div>
      {dialog}
    </Modal>
  );
};
