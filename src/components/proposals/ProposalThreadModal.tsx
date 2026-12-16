import React, { useEffect, useRef, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';
import type { SiteId } from '../../types/dashboard';
import { useAuth } from '../../context/AuthContext';
import { sendProposal } from '../../hooks/useProposals';
import { useSubmit } from '../../hooks/useSubmit';
import {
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

/** 제안 하나의 대화 창 — 제안 당시 수치 · 처리 상태 · 의견과 답글 (유튜브 댓글 모양, 2026-12-16 사용자 요청) */
export const ProposalThreadModal: React.FC<ProposalThreadModalProps> = ({ site, proposal: p, onClose, onWriteNew }) => {
  const { user, can } = useAuth();
  const canStatus = can('proposalStatus');
  /** 고르기만 하고 아직 저장하지 않은 처리 상태 — 저장 버튼을 눌러야 기록된다 */
  const [picked, setPicked] = useState<ProposalStatus | null>(null);
  const status = picked ?? p.status;
  const [reply, setReply] = useState('');
  /** 답글 칸을 눌러 펼친 상태 — 접혀 있으면 한 줄만 보인다 */
  const [writing, setWriting] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const hidden = showAll || p.replies.length <= RECENT_REPLIES + 1 ? 0 : p.replies.length - RECENT_REPLIES;
  /** 고치는 중인 글 — 제안은 0, 답글은 답글 번호 */
  const [editing, setEditing] = useState<{ id: number; text: string } | null>(null);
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
  const { guard, dialog } = useDiscardGuard(!!reply.trim() || status !== p.status || (!!editing && editing.text !== original));

  // 누른 버튼이 사라질 때 키보드 위치를 잃지 않게 옮겨 둘 곳
  const threadRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const quietFocus = useRef(false);
  /** 답글 칸을 접고 포커스만 입력칸에 둔다 (펼치지 않음) */
  const closeReply = () => {
    setReply('');
    setWriting(false);
    quietFocus.current = true;
    formRef.current?.querySelector('textarea')?.focus();
    quietFocus.current = false;
  };
  const closeEdit = () => {
    setEditing(null);
    threadRef.current?.focus();
  };
  // 비어 있는 답글 칸은 다른 곳으로 가면 접는다 — blur 때 접으면 누르던 버튼이 밀려 클릭이 빗나가므로 누르기가 끝난 뒤에
  const idle = writing && !reply.trim();
  useEffect(() => {
    if (!idle) return;
    const onLeave = (e: Event) => {
      if (!formRef.current?.contains(e.target as Node)) setWriting(false);
    };
    document.addEventListener('click', onLeave);
    document.addEventListener('keyup', onLeave);
    return () => {
      document.removeEventListener('click', onLeave);
      document.removeEventListener('keyup', onLeave);
    };
  }, [idle]);

  /** 상태 기록마다 바로 앞 상태 ('반영 → 검토 중' 표시용) — 제안은 늘 대기로 시작한다 */
  const before = new Map<number, ProposalStatus>();
  p.replies.reduce<ProposalStatus>((prev, r) => {
    before.set(r.id, prev);
    return r.status || prev;
  }, 'open');

  const saveEdit = async () => {
    const body = editing?.text.trim();
    if (editing && body && (await send({ action: 'edit', id: p.id, reply_id: editing.id || undefined, body }))) closeEdit();
  };
  const saveStatus = async () => {
    if (!(await send({ action: 'status', id: p.id, status }))) return;
    setPicked(null);
    showToast(`처리 상태를 저장했습니다. (${statusOf(status).label})`);
  };
  const remove = async (replyId: number) => {
    if (!(await send({ action: 'delete', id: p.id, reply_id: replyId || undefined }))) return;
    showToast(replyId ? '답글을 지웠습니다.' : '제안을 지웠습니다.');
    if (!replyId) onClose();
  };

  const post = (x: Proposal | ProposalReply, replyId: number) => {
    const menu = x.mine && !!x.body && editing?.id !== replyId;
    const changed = replyId ? (x as ProposalReply).status : null;
    // 상태를 바꾼 기록은 댓글이 아니라 한 줄로
    if (changed && !x.body)
      return (
        <p key={replyId} className="proposal-log">
          {x.author_name || '이름 없음'} · 상태 변경: {statusOf(before.get(replyId) ?? 'open').label} → <b>{statusOf(changed).label}</b> · {proposalTime(x.created_at)}
        </p>
      );
    return (
      <article key={replyId} className={`proposal-post${replyId ? ' is-reply' : ''}${menu ? ' is-mine' : ''}`}>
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
              <ProposalTextarea focusOnMount label="내용 고치기" rows={3} value={editing.text} onChange={(text) => setEditing({ id: replyId, text })} />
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
            x.body && <p>{x.body}</p>
          )}
        </div>
      </article>
    );
  };

  return (
    <Modal open onClose={() => guard(onClose)} title="개선 제안" size="lg" className="proposal-modal">
      <div className="proposal-body">
        <ProposalKeyword target={p}>
          {/* 상태를 바꿀 수 있으면 아래 단추가 지금 상태를 보여 준다 */}
          {!canStatus && <ProposalStatusBadge status={p.status} />}
        </ProposalKeyword>
        <ProposalSnapshotBox label="제안 당시 수치" snapshot={p.snapshot} />
        {canStatus && (
          <div className="proposal-status">
            <b>처리 상태</b>
            <SegmentedControl<ProposalStatus>
              size="sm"
              aria-label="처리 상태"
              options={PROPOSAL_STATUSES.map(({ value, label }) => ({ value, label, disabled: busy }))}
              value={status}
              onChange={setPicked}
            />
            <span role="status">
              {status === p.status ? <Muted small>기록용 · 실제 광고는 바뀌지 않음</Muted> : <span className="proposal-unsaved">저장 전 · 아래에서 저장하세요</span>}
            </span>
          </div>
        )}
        <div className="proposal-thread" ref={threadRef} tabIndex={-1}>
          {post(p, 0)}
          {hidden > 0 && (
            <div className="proposal-more">
              <MoreButton
                label={`이전 대화 ${hidden}개 보기`}
                dataBtn="proposal-replies-more"
                onClick={() => {
                  setShowAll(true);
                  threadRef.current?.focus();
                }}
              />
            </div>
          )}
          {p.replies.slice(hidden).map((r) => post(r, r.id))}
        </div>
        {error && <Notice tone="error">{error}</Notice>}
        <form
          ref={formRef}
          className="proposal-reply"
          onSubmit={async (e) => {
            e.preventDefault();
            if (reply.trim() && !busy && (await send({ action: 'reply', id: p.id, body: reply.trim() }))) {
              closeReply();
            }
          }}
        >
          <Avatar src={user?.avatarUrl} name={user?.name || user?.email} size="sm" />
          <div className="proposal-post-main" onFocus={() => !quietFocus.current && setWriting(true)} onClick={() => setWriting(true)} onInput={() => setWriting(true)}>
            <ProposalTextarea compact label="답글" rows={1} value={reply} onChange={setReply} placeholder="답글 추가" />
          </div>
          {writing && (
            <div className="proposal-actions">
              <Button
                type="button"
                size="sm"
                disabled={busy}
                onClick={closeReply}
              >
                취소
              </Button>
              <Button type="submit" size="sm" variant="primary" disabled={!reply.trim() || busy} data-btn="proposal-reply">
                {acting === 'reply' ? '등록 중...' : '등록'}
              </Button>
            </div>
          )}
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
