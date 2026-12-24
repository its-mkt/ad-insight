import React from 'react';
import { Lock, MoreHorizontal } from 'lucide-react';
import { ActionMenu } from '../common/ActionMenu';
import { Button } from '../common/Button';
import { Muted } from '../common/Muted';
import { ProposalTextarea } from './ProposalParts';

interface ProposalMemoProps {
  /** 저장된 내 메모 (없으면 '') */
  memo: string;
  /** 쓰는 중인 글 — 쓰고 있지 않으면 null */
  draft: string | null;
  onDraft: (draft: string | null) => void;
  /** 저장 — 빈 글이면 지운다 */
  onSave: (body: string) => void;
  busy: boolean;
  /** 메모를 저장하는 중 */
  saving: boolean;
}

/** 메모가 없을 때 대상 이름 오른쪽에 두는 버튼 */
export const ProposalMemoAdd: React.FC<{ onClick: () => void }> = ({ onClick }) => (
  <Button type="button" size="sm" icon={Lock} data-btn="proposal-memo-add" aria-label="내 메모 추가 (나만 보임)" onClick={onClick}>
    내 메모 추가
  </Button>
);

/** 제안 대화 창의 '내 메모' — 쓴 사람에게만 보이는 한 칸, 대상 이름 바로 아래 (2026-12-24 사용자 요청). 답글과 헷갈리지 않게 바탕을 깔고 '나만 보임' 을 늘 적는다 */
export const ProposalMemo: React.FC<ProposalMemoProps> = ({ memo, draft, onDraft, onSave, busy, saving }) => {
  if (draft === null && !memo) return null;
  return (
    <section className="proposal-memo" aria-label="내 메모">
      <header>
        <Lock size="0.875rem" aria-hidden="true" />
        <b>내 메모</b>
        <Muted small>나만 보임</Muted>
        {draft === null && (
          <span className="proposal-memo-menu">
            <ActionMenu
              icon={MoreHorizontal}
              aria-label="내 메모 관리"
              items={[
                { key: 'edit', label: '고치기', onSelect: () => onDraft(memo) },
                { key: 'delete', label: '지우기', danger: true, confirmLabel: '한 번 더 누르면 지웁니다', onSelect: () => onSave('') },
              ]}
            />
          </span>
        )}
      </header>
      {draft === null ? (
        <p>{memo}</p>
      ) : (
        <>
          <ProposalTextarea focusOnMount label="내 메모 (나만 보임)" rows={3} value={draft} onChange={onDraft} placeholder="확인할 것, 판단 근거 등" />
          <div className="proposal-actions">
            <Button type="button" size="sm" disabled={busy} onClick={() => onDraft(null)}>
              취소
            </Button>
            <Button type="button" size="sm" variant="primary" data-btn="proposal-memo-save" disabled={busy || !draft.trim() || draft.trim() === memo} onClick={() => onSave(draft.trim())}>
              {saving ? '저장 중...' : '메모 저장'}
            </Button>
          </div>
        </>
      )}
    </section>
  );
};
