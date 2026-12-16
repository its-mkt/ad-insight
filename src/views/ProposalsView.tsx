import React, { useEffect, useMemo, useState } from 'react';
import { MessageSquarePlus } from 'lucide-react';
import type { KeywordRow, SiteId, SyncStatus } from '../types/dashboard';
import { useAuth } from '../context/AuthContext';
import { reloadProposals, useProposals } from '../hooks/useProposals';
import { usePagedRows } from '../hooks/usePagedRows';
import { PROPOSALS_LOCAL, PROPOSAL_STATUSES, kindLabel, statusOf, targetName, targetOf, type ProposalStatus } from '../lib/proposals';
import { ymLabel } from '../utils/allPeriod';
import { fmt } from '../utils/format';
import { KpiCard, KpiSection } from '../components/charts/KpiCard';
import { Button } from '../components/common/Button';
import { Card } from '../components/common/Card';
import { IconLabel } from '../components/common/IconLabel';
import { MediaPill } from '../components/common/MediaPill';
import { Muted } from '../components/common/Muted';
import { Notice } from '../components/common/Notice';
import { Pagination } from '../components/common/Pagination';
import { SkelKpi, SkelTableCard } from '../components/common/SkeletonView';
import { TabBar, TabButton } from '../components/common/TabButton';
import { EmptyRow, NumTd, TextTd } from '../components/common/TableRows';
import { Th } from '../components/common/Th';
import { View } from '../components/common/View';
import { ViewHeader } from '../components/common/ViewHeader';
import { useKeywordProposals } from '../components/proposals/KeywordProposals';
import { ProposalPickModal } from '../components/proposals/ProposalPickModal';
import { ProposalNewDot, ProposalStatusBadge, proposalTime } from '../components/proposals/ProposalParts';
import { ProposalThreadModal } from '../components/proposals/ProposalThreadModal';

const TITLE = '개선 제안';
const PAGE_SIZE = 20;

interface ProposalsViewProps {
  site: SiteId;
  status: SyncStatus;
  /** 키워드 실적 — 제안할 키워드를 고를 때 실적이 있는 마지막 달을 쓴다 */
  keywords: KeywordRow[];
}

/** 개선 제안 — 키워드·광고그룹·캠페인·소재·카테고리에 남긴 제안을 처리 상태별로 모아 본다 */
export const ProposalsView: React.FC<ProposalsViewProps> = ({ site, status, keywords }) => {
  const { user, canView } = useAuth();
  const { rows, error, fresh } = useProposals(site, canView && user ? user.id : '');
  const [tab, setTab] = useState<ProposalStatus | 'all'>('all');
  const [openId, setOpenId] = useState(0);
  const [picking, setPicking] = useState(false);
  const month = useMemo(() => keywords.reduce((m, k) => (k.month > m ? k.month : m), ''), [keywords]);
  const monthKeywords = useMemo(() => keywords.filter((k) => k.month === month), [keywords, month]);
  const write = useKeywordProposals(site, month ? ymLabel(month) : '');
  // 화면을 열 때마다 다른 직원이 남긴 글까지 다시 받는다 (받는 동안은 있던 목록을 그대로 보인다)
  useEffect(() => {
    if (canView) void reloadProposals(site);
  }, [site, canView]);

  const list = (rows || []).filter((p) => tab === 'all' || p.status === tab);
  const paged = usePagedRows(list, `${site}|${tab}`, PAGE_SIZE);
  const opened = rows?.find((p) => p.id === openId);
  const countOf = (s: ProposalStatus) => (rows || []).filter((p) => p.status === s).length;
  const tabLabel = tab === 'all' ? '전체' : statusOf(tab).label;

  return (
    <View name="proposals" title={TITLE}>
      <ViewHeader title={TITLE} description="광고에 남긴 제안과 처리 상태를 한곳에서 봅니다" status={status} />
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
          {PROPOSALS_LOCAL && <Notice tone="info">로컬 개발 서버라 제안이 이 브라우저에만 저장됩니다.</Notice>}
          <div className="proposal-start">
            <p>효율이 아쉬운 키워드가 있으면 의견을 남겨 주세요. 캠페인 · 소재 · 카테고리는 각 화면의 표에서 제안할 수 있습니다.</p>
            <Button variant="primary" icon={MessageSquarePlus} data-btn="proposal-start" disabled={!monthKeywords.length} onClick={() => setPicking(true)}>
              제안하기
            </Button>
          </div>
          <TabBar id="proposalTabs" role="group" aria-label="처리 상태별로 보기">
            <TabButton active={tab === 'all'} label="전체" count={rows.length} onClick={() => setTab('all')} />
            {PROPOSAL_STATUSES.map((s) => (
              <TabButton key={s.value} active={tab === s.value} label={s.label} count={countOf(s.value)} onClick={() => setTab(s.value)} />
            ))}
          </TabBar>
          <Card name="proposals" title="제안 목록" subtitle={`(${tabLabel} · ${fmt(list.length)}건)`}>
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
                    <Th>대상</Th>
                    <Th>제안</Th>
                    <Th>의견</Th>
                    <Th className="its-center">답글</Th>
                    <Th>작성자</Th>
                    <Th className="its-num">작성일</Th>
                    <Th className="its-center">상태</Th>
                  </tr>
                </thead>
                <tbody>
                  {!list.length && (
                    <EmptyRow
                      colSpan={7}
                      message={rows.length ? `${tabLabel} 상태인 제안이 없습니다.` : '아직 남긴 제안이 없습니다.'}
                      description={rows.length ? undefined : '위의 제안하기 버튼을 눌러 첫 제안을 남겨 보세요.'}
                    />
                  )}
                  {paged.pageRows.map((p) => (
                    <tr key={p.id} className="proposal-row" onClick={() => setOpenId(p.id)}>
                      <td>
                        <button type="button" className="proposal-open" data-btn="proposal-open" title={targetName(p)}>
                          <IconLabel icon={p.media && <MediaPill media={p.media} iconOnly size="0.875rem" />} title={<b>{targetName(p)}</b>} sub={`(${targetOf(p).label})`} />
                        </button>
                      </td>
                      <td>{kindLabel(p.kind)}</td>
                      <TextTd value={p.body} />
                      <td className="its-center">
                        {p.replies.filter((r) => !r.status).length || '–'}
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
                  ))}
                </tbody>
              </table>
            </div>
            {paged.totalPages > 1 && <Pagination page={paged.page} totalPages={paged.totalPages} onChange={paged.setPage} />}
          </Card>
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
      {opened && <ProposalThreadModal key={opened.id} site={site} proposal={opened} onClose={() => setOpenId(0)} />}
    </View>
  );
};
