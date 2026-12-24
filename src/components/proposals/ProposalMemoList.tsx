import React, { useState } from 'react';
import type { SiteId } from '../../types/dashboard';
import { usePagedRows } from '../../hooks/usePagedRows';
import { proposalKey, targetName, targetOf, type ProposalMemoRow } from '../../lib/proposals';
import { fmt } from '../../utils/format';
import { sortRows } from '../../utils/sortRows';
import { Card } from '../common/Card';
import { IconLabel } from '../common/IconLabel';
import { MediaPill } from '../common/MediaPill';
import { Modal } from '../common/Modal';
import { Muted } from '../common/Muted';
import { Pagination } from '../common/Pagination';
import { EmptyRow, NumTd, TextTd } from '../common/TableRows';
import { Th } from '../common/Th';
import { useProposalMemo } from './ProposalMemo';
import { ProposalKeyword, proposalTime } from './ProposalParts';
import { useDiscardGuard } from './useDiscardGuard';

interface ProposalMemoListProps {
  site: SiteId;
  memos: ProposalMemoRow[];
  /** 한 쪽에 보일 줄 수 */
  pageSize: number;
  /** 이 대상에 의견이 있으면 그 대화 창을 열고 true — 없으면 메모만 있는 창을 연다 */
  onOpenProposal: (m: ProposalMemoRow) => boolean;
}

/** 의견이 없는 대상의 메모 창 — 내 메모만 보고 고친다 */
const ProposalMemoModal: React.FC<{ site: SiteId; target: ProposalMemoRow; onClose: () => void }> = ({ site, target, onClose }) => {
  const memo = useProposalMemo(site, target);
  const { guard, dialog } = useDiscardGuard(memo.dirty);
  return (
    <Modal open onClose={() => guard(onClose)} title="내 메모" size="lg" className="proposal-modal">
      <div className="proposal-body">
        <ProposalKeyword target={target}>{memo.add}</ProposalKeyword>
        {memo.box}
        <Muted as="p" small>
          아직 의견이 없는 {targetOf(target).label}입니다. 의견은 광고 표의 &apos;의견&apos; 버튼으로 남길 수 있습니다.
        </Muted>
      </div>
      {dialog}
    </Modal>
  );
};

/** 의견 · 메모 화면의 '내 메모' 탭 — 내가 쓴 메모만 최근 수정순으로 모아 본다 (2026-12-24 사용자 요청) */
export const ProposalMemoList: React.FC<ProposalMemoListProps> = ({ site, memos, pageSize, onOpenProposal }) => {
  const [opened, setOpened] = useState<ProposalMemoRow | null>(null);
  const list = sortRows(memos, (m) => m.updated_at || null, 'desc');
  const paged = usePagedRows(list, site, pageSize);
  return (
    <>
      <Card name="proposal-memos" title="내 메모" subtitle={`(나만 보임 · ${fmt(list.length)}건 · 최근 수정순)`}>
        <div className="its-table-wrap">
          <table className="its-table-hover" id="tbProposalMemos">
            <colgroup>
              <col className="col-pp-keyword" />
              <col />
              <col className="col-pp-time" />
            </colgroup>
            <thead>
              <tr>
                <Th>대상</Th>
                <Th>메모</Th>
                <Th className="its-num">수정일</Th>
              </tr>
            </thead>
            <tbody>
              {!list.length && <EmptyRow colSpan={3} message="아직 쓴 메모가 없습니다." description="광고 표의 '의견' 버튼을 누르면 '내 메모 추가'가 있습니다." />}
              {paged.pageRows.map((m) => (
                <tr key={proposalKey(m)} className="proposal-row" onClick={() => !onOpenProposal(m) && setOpened(m)}>
                  <td>
                    <button type="button" className="proposal-open" data-btn="proposal-memo-open" title={targetName(m)}>
                      <IconLabel icon={m.media && <MediaPill media={m.media} iconOnly size="0.875rem" />} title={<b>{targetName(m)}</b>} sub={`(${targetOf(m).label})`} />
                    </button>
                  </td>
                  <TextTd value={m.body} />
                  <NumTd>{m.updated_at ? proposalTime(m.updated_at) : '–'}</NumTd>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {paged.totalPages > 1 && <Pagination page={paged.page} totalPages={paged.totalPages} onChange={paged.setPage} />}
      </Card>
      {opened && <ProposalMemoModal key={proposalKey(opened)} site={site} target={opened} onClose={() => setOpened(null)} />}
    </>
  );
};
