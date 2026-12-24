import React, { useMemo, useRef, useState } from 'react';
import { MessageSquarePlus, MessageSquareText } from 'lucide-react';
import type { SiteId } from '../../types/dashboard';
import { useAuth } from '../../context/AuthContext';
import { useProposals } from '../../hooks/useProposals';
import { isOpenProposal, proposalKey, statusOf, targetName, type Proposal, type ProposalSubject, type ProposalTarget } from '../../lib/proposals';
import { Button, type ButtonProps } from '../common/Button';
import { Tip } from '../common/Tooltip';
import { ProposalThreadModal } from './ProposalThreadModal';
import { ProposalWriteModal } from './ProposalWriteModal';

/**
 * 처리 상태·내 메모 툴팁이 붙은 의견 버튼 (알릴 것이 없으면 툴팁도 없다). 누르면 툴팁을 닫고, 대화 창을 닫을 때 버튼으로 돌아오는 포커스로는 다시 띄우지 않는다
 * (마우스를 다시 올리거나, 다른 곳으로 옮겼다가 키보드로 돌아오면 다시 뜬다)
 */
const ProposalTipButton: React.FC<ButtonProps & { tip: string }> = ({ tip, onClick, ...rest }) => {
  const [open, setOpen] = useState(false);
  const clicked = useRef(false);
  // 빈 content 면 Tip 이 감싸지 않아 메모·제안이 생길 때 버튼이 새로 만들어진다 (창을 닫고 돌아올 포커스를 잃음) — 늘 감싸고 열지만 않는다
  return (
    <Tip content={tip || ' '} open={open && !!tip} onOpenChange={(next) => setOpen(next && !clicked.current)}>
      <Button
        {...rest}
        onClick={(e) => {
          clicked.current = true;
          setOpen(false);
          onClick?.(e);
        }}
        onPointerEnter={() => {
          clicked.current = false;
        }}
        onBlur={(e) => {
          // 대화 창으로 옮겨 간 포커스는 곧 돌아오므로 그대로 막아 둔다
          if (!e.relatedTarget?.closest('[role="dialog"]')) clicked.current = false;
        }}
      />
    </Tip>
  );
};

/**
 * 광고 표에 붙이는 개선 제안 (키워드·광고그룹·캠페인·소재·카테고리) — 줄마다 놓을 버튼(cell)과 창(modals), 키워드를 골라 바로 여는 start, 그 대상의 제안을 찾는 find 를 돌려준다.
 * 볼 수 없는 계정(로그인 전 미리보기)이거나 목록을 받지 못했으면 cell 이 없어 표에 칸을 두지 않는다
 */
export function useKeywordProposals(site: SiteId, periodLabel: string): { cell?: (k: ProposalSubject) => React.ReactNode; find: (k: ProposalTarget) => Proposal | undefined; start: (k: ProposalSubject) => void; modals: React.ReactNode } {
  const { user, canView } = useAuth();
  const { rows, memos, unread } = useProposals(site, canView && user ? user.id : '');
  const [writing, setWriting] = useState<ProposalSubject | null>(null);
  /** 열어 둔 제안과 그 키워드 줄 */
  const [opened, setOpened] = useState<{ id: number; row: ProposalSubject } | null>(null);
  // 키워드마다 보여 줄 제안 하나 — 처리 전 제안이 먼저, 없으면 가장 최근 것 (목록은 최근 순)
  const byKey = useMemo(() => {
    const map = new Map<string, Proposal>();
    (rows || []).forEach((p) => {
      const key = proposalKey(p);
      const prev = map.get(key);
      if (!prev || (!isOpenProposal(prev) && isOpenProposal(p))) map.set(key, p);
    });
    return map;
  }, [rows]);
  const proposal = opened && rows?.find((p) => p.id === opened.id);

  const cell = (k: ProposalSubject) => {
    const p = byKey.get(proposalKey(k));
    const status = p && statusOf(p.status);
    const memoTip = memos?.has(proposalKey(k)) ? '내 메모 있음' : '';
    const isNew = !!p && unread.has(p.id);
    // 강조는 처리 전이거나 안 읽은 글이 있을 때만 — 반영·보류로 끝난 제안은 읽고 나면 제안 전과 같은 모양 (누르면 지난 대화가 열린다)
    const active = !!p && (isOpenProposal(p) || isNew);
    return p && status ? (
      <ProposalTipButton tip={[status.label, status.desc, memoTip].filter(Boolean).join(' · ')} size="sm" icon={active ? MessageSquareText : MessageSquarePlus} className={`proposal-btn${active ? ' has-proposal' : ''}${isNew ? ' is-unread' : ''}`} data-btn="proposal-open" aria-label={`${targetName(k)} 의견 보기 (${status.label}${isNew ? ', 새 글 있음' : ''}${memoTip && `, ${memoTip}`})`} onClick={() => setOpened({ id: p.id, row: k })}>
        의견
      </ProposalTipButton>
    ) : (
      <ProposalTipButton tip={memoTip} size="sm" icon={MessageSquarePlus} className="proposal-btn" data-btn="proposal-write" aria-label={`${targetName(k)} 의견 남기기${memoTip && ` (${memoTip})`}`} onClick={() => setWriting(k)}>
        의견
      </ProposalTipButton>
    );
  };

  /** 이미 제안이 있는 키워드면 그 대화를, 없으면 제안 쓰기를 연다 */
  const start = (k: ProposalSubject) => {
    const p = byKey.get(proposalKey(k));
    if (p) setOpened({ id: p.id, row: k });
    else setWriting(k);
  };

  return {
    start,
    find: (k) => byKey.get(proposalKey(k)),
    cell: rows ? cell : undefined,
    modals: (
      <>
        {writing && (
          <ProposalWriteModal
            site={site}
            target={writing}
            snapshot={{ period: periodLabel, cost: Math.round(writing.cost), imp: writing.imp, clk: writing.clk, conv: writing.conv, bid: writing.bid || 0, quotes: writing.quotes }}
            onClose={() => setWriting(null)}
            onCreated={(id) => {
              setOpened({ id, row: writing });
              setWriting(null);
            }}
          />
        )}
        {opened && proposal && (
          <ProposalThreadModal
            key={proposal.id}
            site={site}
            proposal={proposal}
            onClose={() => setOpened(null)}
            onWriteNew={() => {
              setWriting(opened.row);
              setOpened(null);
            }}
          />
        )}
      </>
    ),
  };
}
