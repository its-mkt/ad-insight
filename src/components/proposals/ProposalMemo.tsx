import React, { useState } from 'react';
import { Lock, MoreHorizontal } from 'lucide-react';
import type { SiteId } from '../../types/dashboard';
import { sendProposal, useMemoOf } from '../../hooks/useProposals';
import { useSubmit } from '../../hooks/useSubmit';
import { targetFields, type ProposalResponse, type ProposalTarget } from '../../lib/proposals';
import { ActionMenu } from '../common/ActionMenu';
import { Button } from '../common/Button';
import { Muted } from '../common/Muted';
import { Notice } from '../common/Notice';
import { showToast } from '../common/Toast';
import { ProposalTextarea } from './ProposalParts';

interface ProposalMemo {
  /** 메모가 없을 때 대상 이름 오른쪽에 두는 버튼 */
  add: React.ReactNode;
  /** 대상 이름 바로 아래 메모 칸 */
  box: React.ReactNode;
  /** 저장하지 않은 메모가 있는지 — 창을 닫기 전에 묻는다 */
  dirty: boolean;
  /** 쓰던 메모가 있으면 저장한다 (창이 바뀌기 전에). 저장하지 못했으면 false */
  flush: () => Promise<boolean>;
}

/**
 * 제안 창(쓰기·대화)의 '내 메모' — 쓴 사람에게만 보이는 한 칸 (2026-12-24 사용자 요청). 제안이 아니라 대상에 붙어 제안을 올리지 않아도 쓸 수 있다.
 * 답글·의견과 헷갈리지 않게 바탕을 깔고 '나만 보임' 을 늘 적는다. onDone 은 저장·취소로 쓰기를 마친 뒤 할 일(키보드 위치 옮기기·창 닫기), editing 이면 바로 고치는 상태로 연다
 */
export function useProposalMemo(site: SiteId, target: ProposalTarget, { onDone, editing }: { onDone?: () => void; editing?: boolean } = {}): ProposalMemo {
  const memo = useMemoOf(target);
  /** 쓰는 중인 글 — 쓰고 있지 않으면 null */
  const [draft, setDraft] = useState<string | null>(editing ? memo || '' : null);
  const { busy, error, run, reset } = useSubmit<ProposalResponse>();
  if (memo === undefined) return { add: null, box: null, dirty: false, flush: async () => true };

  const text = draft?.trim() ?? memo;
  const dirty = text !== memo;
  const send = async (body: string): Promise<boolean> => {
    if (busy || (await run(() => sendProposal(site, { action: 'memo', keyword: targetFields(target), body }))).error) return false;
    setDraft(null);
    return true;
  };
  const save = async (body: string) => {
    if (!(await send(body))) return;
    onDone?.();
    showToast(body ? '메모를 저장했습니다. (나만 보임)' : '메모를 지웠습니다.');
  };

  return {
    dirty,
    flush: async () => !dirty || !text || send(text),
    add: !memo && draft === null && (
      <Button type="button" size="sm" icon={Lock} data-btn="proposal-memo-add" aria-label="내 메모 추가 (나만 보임)" onClick={() => setDraft('')}>
        내 메모 추가
      </Button>
    ),
    box: (memo || draft !== null) && (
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
                  { key: 'edit', label: '고치기', onSelect: () => setDraft(memo) },
                  { key: 'delete', label: '지우기', danger: true, confirmLabel: '한 번 더 누르면 지웁니다', onSelect: () => void save('') },
                ]}
              />
            </span>
          )}
        </header>
        {draft === null ? (
          <p>{memo}</p>
        ) : (
          <>
            <ProposalTextarea focusOnMount label="내 메모 (나만 보임)" rows={3} value={draft} onChange={setDraft} placeholder="확인할 것, 판단 근거 등" />
            <div className="proposal-actions">
              <Button
                type="button"
                size="sm"
                disabled={busy}
                onClick={() => {
                  setDraft(null);
                  reset();
                  onDone?.();
                }}
              >
                취소
              </Button>
              <Button type="button" size="sm" variant="primary" data-btn="proposal-memo-save" disabled={busy || !text || !dirty} onClick={() => void save(text)}>
                {busy ? '저장 중...' : '메모 저장'}
              </Button>
            </div>
          </>
        )}
        {error && <Notice tone="error">{error}</Notice>}
      </section>
    ),
  };
}
