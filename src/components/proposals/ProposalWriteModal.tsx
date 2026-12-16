import React, { useState } from 'react';
import type { SiteId } from '../../types/dashboard';
import { sendProposal } from '../../hooks/useProposals';
import { useSubmit } from '../../hooks/useSubmit';
import { PROPOSAL_KINDS, PROPOSAL_MAX_TEXT, targetOf, type ProposalKind, type ProposalResponse, type ProposalSnapshot, type ProposalTarget } from '../../lib/proposals';
import { Button } from '../common/Button';
import { Modal } from '../common/Modal';
import { Notice } from '../common/Notice';
import { SegmentedControl } from '../common/SegmentedControl';
import { showToast } from '../common/Toast';
import { ProposalKeyword, ProposalSnapshotBox, ProposalTextarea } from './ProposalParts';
import { useDiscardGuard } from './useDiscardGuard';

interface ProposalWriteModalProps {
  site: SiteId;
  /** 제안할 대상 */
  target: ProposalTarget;
  /** 지금 화면에 보이는 값 — 제안과 함께 저장한다 */
  snapshot: ProposalSnapshot;
  onClose: () => void;
  /** 등록하면 새 제안 번호로 부른다 */
  onCreated: (id: number) => void;
}

/** 개선 제안하기 창 — 표의 '제안하기' */
export const ProposalWriteModal: React.FC<ProposalWriteModalProps> = ({ site, target, snapshot, onClose, onCreated }) => {
  const [kind, setKind] = useState<ProposalKind>('stop');
  const [text, setText] = useState('');
  const { busy, error, run } = useSubmit<ProposalResponse>();
  const { guard, dialog } = useDiscardGuard(!!text.trim());
  const submit = async () => {
    const { target: type = 'keyword', media, campaign, adgroup, keyword, match } = target;
    const res = await run(() => sendProposal(site, { action: 'create', kind, body: text.trim(), keyword: { target: type, media, campaign, adgroup, keyword, match: match || '' }, snapshot }));
    if (res.error || !res.id) return;
    showToast('제안을 등록했습니다.');
    onCreated(res.id);
  };
  return (
    <Modal open onClose={() => guard(onClose)} title="개선 제안하기" size="lg" className="proposal-modal" dismissible={!busy}>
      <form
        className="proposal-body"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim() && !busy) void submit();
        }}
      >
        <ProposalKeyword target={target} />
        <ProposalSnapshotBox label="함께 저장되는 수치" snapshot={snapshot} />
        {snapshot.conv === 0 && snapshot.quotes == null && <p className="proposal-hint">광고전환 0건이어도 전화 문의나 나중에 접수된 견적으로 이어졌을 수 있습니다.</p>}
        <div>
          <p className="proposal-label">어떻게 하면 좋을까요?</p>
          <SegmentedControl<ProposalKind> aria-label="제안 종류" options={PROPOSAL_KINDS.filter((k) => targetOf(target).kinds.includes(k.value))} value={kind} onChange={setKind} />
        </div>
        <ProposalTextarea
          label="의견"
          rows={4}
          value={text}
          onChange={setText}
          placeholder="이렇게 생각한 이유를 적어 주세요"
          help={`전 직원이 볼 수 있습니다. 고객사 이름과 연락처는 적지 마세요. (최대 ${PROPOSAL_MAX_TEXT}자)`}
        />
        {error && <Notice tone="error">{error}</Notice>}
        <div className="proposal-actions">
          <Button type="button" onClick={() => guard(onClose)} disabled={busy}>
            취소
          </Button>
          <Button type="submit" variant="primary" disabled={!text.trim() || busy} data-btn="proposal-create">
            {busy ? '등록 중...' : '제안 등록'}
          </Button>
        </div>
      </form>
      {dialog}
    </Modal>
  );
};
