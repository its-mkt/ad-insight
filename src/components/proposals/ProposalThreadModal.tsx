import React, { useState } from 'react';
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
import { Modal } from '../common/Modal';
import { Muted } from '../common/Muted';
import { Notice } from '../common/Notice';
import { SegmentedControl } from '../common/SegmentedControl';
import { showToast } from '../common/Toast';
import { ProposalKeyword, ProposalSnapshotBox, ProposalStatusBadge, ProposalTextarea, proposalTime } from './ProposalParts';

interface ProposalThreadModalProps {
  site: SiteId;
  proposal: Proposal;
  onClose: () => void;
  /** 처리가 끝난(반영·보류) 대상에 새 제안을 쓸 때 — 없으면 버튼을 두지 않는다 */
  onWriteNew?: () => void;
}

/** 제안 하나의 대화 창 — 제안 당시 수치 · 의견 · 답글 · 처리 상태 */
export const ProposalThreadModal: React.FC<ProposalThreadModalProps> = ({ site, proposal: p, onClose, onWriteNew }) => {
  const canStatus = useAuth().can('proposalStatus');
  const [reply, setReply] = useState('');
  /** 고치는 중인 글 — 제안은 0, 답글은 답글 번호 */
  const [editing, setEditing] = useState<{ id: number; text: string } | null>(null);
  const { busy, error, run } = useSubmit<ProposalResponse>();
  const send = async (req: ProposalRequest): Promise<boolean> => !(await run(() => sendProposal(site, req))).error;

  const saveEdit = async () => {
    const body = editing?.text.trim();
    if (editing && body && (await send({ action: 'edit', id: p.id, reply_id: editing.id || undefined, body }))) setEditing(null);
  };
  const remove = async (replyId: number) => {
    if (!(await send({ action: 'delete', id: p.id, reply_id: replyId || undefined }))) return;
    showToast(replyId ? '답글을 지웠습니다.' : '제안을 지웠습니다.');
    if (!replyId) onClose();
  };

  const post = (x: Proposal | ProposalReply, replyId: number) => {
    const menu = x.mine && !!x.body && editing?.id !== replyId;
    const changed = replyId ? (x as ProposalReply).status : null;
    return (
      <article key={replyId} className={`proposal-post${replyId ? ' is-reply' : ''}${menu ? ' is-mine' : ''}`}>
        <header>
          <Avatar name={x.author_name} size="sm" />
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
            <ProposalTextarea label="내용 고치기" rows={3} value={editing.text} onChange={(text) => setEditing({ id: replyId, text })} />
            <div className="proposal-actions">
              <Button size="sm" onClick={() => setEditing(null)} disabled={busy}>
                취소
              </Button>
              <Button size="sm" variant="primary" onClick={() => void saveEdit()} disabled={busy || !editing.text.trim()}>
                저장
              </Button>
            </div>
          </div>
        ) : (
          x.body && <p>{x.body}</p>
        )}
        {changed && (
          <Muted as="p" small>
            처리 상태 변경: {statusOf(changed).label}
          </Muted>
        )}
      </article>
    );
  };

  return (
    <Modal open onClose={onClose} title="개선 제안" size="lg" className="proposal-modal">
      <div className="proposal-body">
        <ProposalKeyword target={p}>
          <ProposalStatusBadge status={p.status} />
        </ProposalKeyword>
        <ProposalSnapshotBox label="제안 당시 수치" snapshot={p.snapshot} />
        {post(p, 0)}
        {p.replies.map((r) => post(r, r.id))}
        {canStatus && (
          <div className="proposal-status">
            <p className="proposal-label">처리 상태</p>
            <SegmentedControl<ProposalStatus>
              aria-label="처리 상태"
              options={PROPOSAL_STATUSES.map(({ value, label }) => ({ value, label, disabled: busy }))}
              value={p.status}
              onChange={(status) => status !== p.status && void send({ action: 'status', id: p.id, status })}
            />
            <Muted as="p" small>
              기록만 바뀝니다. 실제 광고는 네이버 · 구글 광고 관리자에서 조정하세요.
            </Muted>
          </div>
        )}
        {error && <Notice tone="error">{error}</Notice>}
        <form
          className="proposal-reply"
          onSubmit={async (e) => {
            e.preventDefault();
            if (reply.trim() && !busy && (await send({ action: 'reply', id: p.id, body: reply.trim() }))) setReply('');
          }}
        >
          <ProposalTextarea label="답글" value={reply} onChange={setReply} placeholder="의견을 남겨 주세요" help="전 직원이 볼 수 있습니다. 고객사 이름과 연락처는 적지 마세요." />
          <div className="proposal-actions">
            {onWriteNew && !isOpenProposal(p) && (
              <Button type="button" onClick={onWriteNew} disabled={busy}>
                이 {targetOf(p).label}에 새 제안
              </Button>
            )}
            <Button type="submit" variant="primary" disabled={!reply.trim() || busy} data-btn="proposal-reply">
              {busy ? '처리 중...' : '답글 등록'}
            </Button>
          </div>
        </form>
      </div>
    </Modal>
  );
};
