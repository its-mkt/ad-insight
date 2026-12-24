import React, { useEffect, useMemo, useState } from 'react';
import { MessageSquarePlus } from 'lucide-react';
import type { KeywordRow, SiteId, SyncStatus } from '../types/dashboard';
import { useAuth } from '../context/AuthContext';
import { reloadProposals, useProposals } from '../hooks/useProposals';
import { usePagedRows } from '../hooks/usePagedRows';
import { useSort } from '../hooks/useSort';
import { PROPOSALS_LOCAL, PROPOSAL_KINDS, PROPOSAL_STATUSES, kindLabel, proposalKey, statusOf, targetName, targetOf, type Proposal, type ProposalMemoRow, type ProposalStatus } from '../lib/proposals';
import { ymLabel } from '../utils/allPeriod';
import { fmt } from '../utils/format';
import { koText, sortLabelOf, sortRows, sortThProps, type SortValue } from '../utils/sortRows';
import { KpiCard, KpiSection } from '../components/charts/KpiCard';
import { Button } from '../components/common/Button';
import { Card } from '../components/common/Card';
import { IconLabel } from '../components/common/IconLabel';
import { MediaPill } from '../components/common/MediaPill';
import { Muted } from '../components/common/Muted';
import { Notice } from '../components/common/Notice';
import { Pagination } from '../components/common/Pagination';
import { SkelKpi, SkelTableCard } from '../components/common/SkeletonView';
import { SortableTh } from '../components/common/SortableTh';
import { TabBar, TabButton } from '../components/common/TabButton';
import { EmptyRow, NumTd, TextTd } from '../components/common/TableRows';
import { Th } from '../components/common/Th';
import { View } from '../components/common/View';
import { ViewHeader } from '../components/common/ViewHeader';
import { useKeywordProposals } from '../components/proposals/KeywordProposals';
import { ProposalMemoList, ProposalMemoModal } from '../components/proposals/ProposalMemoList';
import { ProposalPickModal } from '../components/proposals/ProposalPickModal';
import { ProposalNewDot, ProposalStatusBadge, proposalTime } from '../components/proposals/ProposalParts';
import { ProposalThreadModal } from '../components/proposals/ProposalThreadModal';

const TITLE = '의견 · 메모';
const PAGE_SIZE = 20;

/** 정렬 설명 — [내림차순, 오름차순] */
const SORT_LABELS = {
  target: ['대상 역순', '대상 가나다순'],
  kind: ['의견 종류 역순', '의견 종류순'],
  replies: ['답글 많은 순', '답글 적은 순'],
  author: ['작성자 역순', '작성자 가나다순'],
  created: ['최근 작성순', '오래된 작성순'],
  status: ['처리 전 상태부터', '처리한 상태부터'],
} as const;
type SortKey = keyof typeof SORT_LABELS;

/** 목록 한 줄 — '전체' 탭에는 내 메모도 함께 나온다 (2026-12-24 사용자 요청) */
type ListRow = Proposal | ProposalMemoRow;
const isMemo = (r: ListRow): r is ProposalMemoRow => !('status' in r);
/** 의견에만 있는 값 — 메모 줄은 비워 맨 뒤로 간다 */
const ofProposal =
  (value: (p: Proposal) => SortValue) =>
  (r: ListRow): SortValue =>
    isMemo(r) ? null : value(r);

/** 답글 수 — 상태를 바꾼 기록은 빼고 센다 */
const replyCount = (p: Proposal): number => p.replies.filter((r) => !r.status).length;
const SORT_VALUES: Record<SortKey, (r: ListRow) => SortValue> = {
  target: targetName,
  kind: ofProposal((p) => PROPOSAL_KINDS.findIndex((k) => k.value === p.kind)),
  replies: ofProposal(replyCount),
  author: ofProposal((p) => p.author_name),
  created: (r) => (isMemo(r) ? r.updated_at || null : r.created_at),
  // 처음 누르면(내림차순) 대기 → 검토 중 → 반영 → 보류
  status: ofProposal((p) => -PROPOSAL_STATUSES.findIndex((s) => s.value === p.status)),
};

interface ProposalsViewProps {
  site: SiteId;
  status: SyncStatus;
  /** 키워드 실적 — 제안할 키워드를 고를 때 실적이 있는 마지막 달을 쓴다 */
  keywords: KeywordRow[];
}

/** 의견 · 메모 — 키워드·광고그룹·캠페인·소재·카테고리에 남긴 의견을 처리 상태별로, 내 메모는 따로 모아 본다 */
export const ProposalsView: React.FC<ProposalsViewProps> = ({ site, status, keywords }) => {
  const { user, canView } = useAuth();
  const { rows, memos, error, fresh } = useProposals(site, canView && user ? user.id : '');
  const [tab, setTab] = useState<ProposalStatus | 'all' | 'memo'>('all');
  const [openId, setOpenId] = useState(0);
  /** 메모만 있는 창으로 연 메모 */
  const [openMemo, setOpenMemo] = useState<{ memo: ProposalMemoRow; editing: boolean } | null>(null);
  const [picking, setPicking] = useState(false);
  const month = useMemo(() => keywords.reduce((m, k) => (k.month > m ? k.month : m), ''), [keywords]);
  const monthKeywords = useMemo(() => keywords.filter((k) => k.month === month), [keywords, month]);
  const write = useKeywordProposals(site, month ? ymLabel(month) : '');
  // 화면을 열 때마다 다른 직원이 남긴 글까지 다시 받는다 (받는 동안은 있던 목록을 그대로 보인다)
  useEffect(() => {
    if (canView) void reloadProposals(site);
  }, [site, canView]);

  const sort = useSort<SortKey>('created');
  // 값이 같으면 받은 순서(최근 작성순) 그대로
  const isAll = tab === 'all' || tab === 'memo';
  const memoRows = [...(memos?.values() || [])];
  const list = sortRows<ListRow>(
    isAll ? [...(rows || []), ...memoRows] : (rows || []).filter((p) => p.status === tab),
    SORT_VALUES[sort.sortKey],
    sort.sortOrder,
    undefined,
    sort.sortKey === 'created' ? undefined : koText,
  );
  const paged = usePagedRows(list, `${site}|${tab}|${sort.sortKey}|${sort.sortOrder}`, PAGE_SIZE);
  const opened = rows?.find((p) => p.id === openId);
  const countOf = (s: ProposalStatus) => (rows || []).filter((p) => p.status === s).length;
  // 메모를 받지 못하는 동안(옛 서버 등)은 탭을 두지 않고 의견 목록을 보인다
  const memoTab = tab === 'memo' && !!memos;
  const tabLabel = isAll ? '전체' : statusOf(tab).label;
  /** 메모를 눌렀을 때 — 그 대상에 의견이 있으면 대화 창을, 없으면 메모만 있는 창을 연다 */
  const openMemoRow = (m: ProposalMemoRow) => {
    const p = write.find(m);
    if (p) setOpenId(p.id);
    else setOpenMemo({ memo: m, editing: false });
  };

  return (
    <View name="proposals" title={TITLE}>
      <ViewHeader title={TITLE} description="광고에 남긴 의견과 처리 상태, 내 메모를 한곳에서 봅니다" status={status} />
      {!rows && error && (
        <Notice tone="error">
          {error}{' '}
          <Button variant="link" onClick={() => void reloadProposals(site)}>
            다시 받기
          </Button>
        </Notice>
      )}
      {!rows && !error && (
        <>
          <KpiSection>
            {PROPOSAL_STATUSES.map((s) => (
              <SkelKpi key={s.value} />
            ))}
          </KpiSection>
          <SkelTableCard rows={5} />
        </>
      )}
      {rows && (
        <>
          <KpiSection id="kpiProposals">
            {PROPOSAL_STATUSES.map((s) => (
              <KpiCard key={s.value} label={s.label} value={`${fmt(countOf(s.value))}건`} sub={s.desc} />
            ))}
          </KpiSection>
          {PROPOSALS_LOCAL && <Notice tone="info">로컬 개발 서버라 의견과 메모가 이 브라우저에만 저장됩니다.</Notice>}
          <div className="proposal-start">
            <p>효율이 아쉬운 키워드가 있으면 의견을 남겨 주세요. 캠페인 · 소재 · 카테고리는 각 화면의 표에서 남길 수 있습니다.</p>
            <Button variant="primary" icon={MessageSquarePlus} data-btn="proposal-start" disabled={!monthKeywords.length} onClick={() => setPicking(true)}>
              의견 남기기
            </Button>
          </div>
          <TabBar id="proposalTabs" role="group" aria-label="처리 상태별로 보기">
            <TabButton active={tab === 'all' || (tab === 'memo' && !memos)} label="전체" count={rows.length + memoRows.length} onClick={() => setTab('all')} />
            {PROPOSAL_STATUSES.map((s) => (
              <TabButton key={s.value} active={tab === s.value} label={s.label} count={countOf(s.value)} onClick={() => setTab(s.value)} />
            ))}
            {memos && <TabButton active={memoTab} label="내 메모" count={memos.size} onClick={() => setTab('memo')} />}
          </TabBar>
          {memoTab && (
            <ProposalMemoList
              site={site}
              memos={memoRows}
              pageSize={PAGE_SIZE}
              onOpen={openMemoRow}
              onEdit={(m) => setOpenMemo({ memo: m, editing: true })}
            />
          )}
          {!memoTab && (
            <Card name="proposals" title={isAll && memoRows.length ? '의견 · 메모 목록' : '의견 목록'} subtitle={`(${tabLabel} · ${isAll && memoRows.length ? `의견 ${fmt(rows.length)}건 · 내 메모 ${fmt(memoRows.length)}건` : `${fmt(list.length)}건`} · ${sortLabelOf(SORT_LABELS, sort)})`}>
              <div className="its-table-wrap">
                <table className="its-table-hover" id="tbProposals">
                  <colgroup>
                    <col className="col-pp-keyword" />
                    <col className="col-pp-kind" />
                    <col />
                    <col className="col-pp-count" />
                    <col className="col-pp-author" />
                    <col className="col-pp-time" />
                    <col className="col-pp-status" />
                  </colgroup>
                  <thead>
                    <tr>
                      <SortableTh<SortKey> sortKey="target" {...sortThProps(sort)}>대상</SortableTh>
                      <SortableTh<SortKey> sortKey="kind" {...sortThProps(sort)}>종류</SortableTh>
                      <Th>의견</Th>
                      <SortableTh<SortKey> sortKey="replies" {...sortThProps(sort)} className="its-center">답글</SortableTh>
                      <SortableTh<SortKey> sortKey="author" {...sortThProps(sort)}>작성자</SortableTh>
                      <SortableTh<SortKey> sortKey="created" {...sortThProps(sort)} className="its-num">작성일</SortableTh>
                      <SortableTh<SortKey> sortKey="status" {...sortThProps(sort)} className="its-center">상태</SortableTh>
                    </tr>
                  </thead>
                  <tbody>
                    {!list.length && (
                      <EmptyRow
                        colSpan={7}
                        message={rows.length ? `${tabLabel} 상태인 의견이 없습니다.` : '아직 남긴 의견이 없습니다.'}
                        description={rows.length ? undefined : "위의 '의견 남기기' 버튼을 눌러 첫 의견을 남겨 보세요."}
                      />
                    )}
                    {paged.pageRows.map((p) =>
                      isMemo(p) ? (
                        <tr key={`memo-${proposalKey(p)}`} className="proposal-row is-memo" onClick={() => openMemoRow(p)}>
                          <td>
                            <button type="button" className="proposal-open" data-btn="proposal-memo-open" title={targetName(p)}>
                              <IconLabel icon={p.media && <MediaPill media={p.media} iconOnly size="0.875rem" />} title={<b>{targetName(p)}</b>} sub={`(${targetOf(p).label})`} />
                            </button>
                          </td>
                          <td className="proposal-memo-kind">내 메모</td>
                          <TextTd value={p.body} />
                          <td className="its-center">–</td>
                          <td>나</td>
                          <NumTd>
                            {p.updated_at ? (
                              <>
                                <Muted small>수정</Muted> {proposalTime(p.updated_at)}
                              </>
                            ) : (
                              '–'
                            )}
                          </NumTd>
                          <td className="its-center">
                            <Muted small>나만 보임</Muted>
                          </td>
                        </tr>
                      ) : (
                      <tr key={p.id} className="proposal-row" onClick={() => setOpenId(p.id)}>
                        <td>
                          <button type="button" className="proposal-open" data-btn="proposal-open" title={targetName(p)}>
                            <IconLabel icon={p.media && <MediaPill media={p.media} iconOnly size="0.875rem" />} title={<b>{targetName(p)}</b>} sub={`(${targetOf(p).label})`} />
                          </button>
                        </td>
                        <td>{kindLabel(p.kind)}</td>
                        <TextTd value={p.body} />
                        <td className="its-center">
                          {replyCount(p) || '–'}
                          {fresh.has(p.id) && <ProposalNewDot />}
                        </td>
                        <td>
                          {p.author_name} <Muted small>{p.author_team}</Muted>
                        </td>
                        <NumTd>{proposalTime(p.created_at)}</NumTd>
                        <td className="its-center">
                          <ProposalStatusBadge status={p.status} />
                        </td>
                      </tr>
                      ),
                    )}
                  </tbody>
                </table>
              </div>
              {paged.totalPages > 1 && <Pagination page={paged.page} totalPages={paged.totalPages} onChange={paged.setPage} />}
            </Card>
          )}
        </>
      )}
      {picking && (
        <ProposalPickModal
          keywords={monthKeywords}
          periodLabel={ymLabel(month)}
          onClose={() => setPicking(false)}
          onPick={(k) => {
            setPicking(false);
            write.start(k);
          }}
        />
      )}
      {write.modals}
      {openMemo && <ProposalMemoModal key={proposalKey(openMemo.memo)} site={site} target={openMemo.memo} editing={openMemo.editing} hasProposal={!!write.find(openMemo.memo)} onClose={() => setOpenMemo(null)} />}
      {opened && <ProposalThreadModal key={opened.id} site={site} proposal={opened} onClose={() => setOpenId(0)} />}
    </View>
  );
};
