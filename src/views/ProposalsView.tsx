import React, { useEffect, useState } from 'react';
import type { SiteId, SyncStatus } from '../types/dashboard';
import { useAuth } from '../context/AuthContext';
import { reloadProposals, useProposals } from '../hooks/useProposals';
import { usePagedRows } from '../hooks/usePagedRows';
import { PROPOSALS_LOCAL, PROPOSAL_STATUSES, kindLabel, statusOf, type ProposalStatus } from '../lib/proposals';
import { fmt } from '../utils/format';
import { KpiCard, KpiSection } from '../components/charts/KpiCard';
import { Button } from '../components/common/Button';
import { Card } from '../components/common/Card';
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
import { ProposalStatusBadge, proposalTime } from '../components/proposals/ProposalParts';
import { ProposalThreadModal } from '../components/proposals/ProposalThreadModal';

const TITLE = '개선 제안';
const PAGE_SIZE = 20;

interface ProposalsViewProps {
  site: SiteId;
  status: SyncStatus;
}

/** 개선 제안 — 키워드에 남긴 제안을 처리 상태별로 모아 본다 */
export const ProposalsView: React.FC<ProposalsViewProps> = ({ site, status }) => {
  const { user, canView } = useAuth();
  const { rows, error } = useProposals(site, canView && user ? user.id : '');
  const [tab, setTab] = useState<ProposalStatus | 'all'>('all');
  const [openId, setOpenId] = useState(0);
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
      <ViewHeader title={TITLE} description="키워드에 남긴 제안과 처리 상태를 한곳에서 봅니다" status={status} />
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
                  <col className="col-pp-status" />
                  <col className="col-pp-keyword" />
                  <col className="col-pp-kind" />
                  <col />
                  <col className="col-pp-author" />
                  <col className="col-pp-count" />
                  <col className="col-pp-time" />
                </colgroup>
                <thead>
                  <tr>
                    <Th className="its-center">상태</Th>
                    <Th>키워드</Th>
                    <Th>제안</Th>
                    <Th>의견</Th>
                    <Th>작성자</Th>
                    <Th className="its-num">답글</Th>
                    <Th className="its-num">작성일</Th>
                  </tr>
                </thead>
                <tbody>
                  {!list.length && (
                    <EmptyRow
                      colSpan={7}
                      message={rows.length ? `${tabLabel} 상태인 제안이 없습니다.` : '아직 남긴 제안이 없습니다.'}
                      description={rows.length ? undefined : '키워드를 검색한 뒤 일치 항목의 키워드 탭에서 제안하기를 눌러 보세요.'}
                    />
                  )}
                  {paged.pageRows.map((p) => (
                    <tr key={p.id} className="proposal-row" onClick={() => setOpenId(p.id)}>
                      <td className="its-center">
                        <ProposalStatusBadge status={p.status} />
                      </td>
                      <td>
                        <MediaPill media={p.media} iconOnly size="0.875rem" />{' '}
                        <button type="button" className="proposal-open" data-btn="proposal-open">
                          {p.keyword}
                        </button>
                      </td>
                      <td>{kindLabel(p.kind)}</td>
                      <TextTd value={p.body} />
                      <td>
                        {p.author_name} <Muted small>{p.author_team}</Muted>
                      </td>
                      <NumTd value={p.replies.filter((r) => r.body).length || null} />
                      <NumTd>{proposalTime(p.created_at)}</NumTd>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {paged.totalPages > 1 && <Pagination page={paged.page} totalPages={paged.totalPages} onChange={paged.setPage} />}
          </Card>
        </>
      )}
      {opened && <ProposalThreadModal key={opened.id} site={site} proposal={opened} onClose={() => setOpenId(0)} />}
    </View>
  );
};
