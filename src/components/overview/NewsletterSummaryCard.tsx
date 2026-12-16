import React from 'react';
import type { StibeeData } from '../../types/dashboard';
import { ymLabel } from '../../utils/allPeriod';
import { fmt, sumBy } from '../../utils/format';
import { snapshotOf, sumOf } from '../../utils/stibeeStats';
import { Card } from '../common/Card';
import { EmptyState } from '../common/EmptyState';
import { SkelTable } from '../common/SkeletonView';
import { EmptyRow } from '../common/TableRows';
import { Th } from '../common/Th';
import { ViewLink } from '../common/ViewLink';
import { SUMMARY_LIMIT } from './limits';

interface NewsletterSummaryCardProps {
  stibee: StibeeData;
  /** 이 달까지의 최근 달을 보인다 */
  month: string;
  /** 실데이터를 아직 받는 중 (캐시엔 스티비 값이 없을 수 있음) */
  loading?: boolean;
}

/** 뉴스레터 구독자 추이 — 최근 다섯 달의 신규 구독과 월말 구독자 (뉴스레터 화면과 같은 값, 월말 값은 수집한 달만) */
export const NewsletterSummaryCard: React.FC<NewsletterSummaryCardProps> = ({ stibee, month, loading = false }) => {
  const { daily, monthly } = stibee;
  const hasData = daily.length > 0 || monthly.length > 0;
  const months = [...new Set([...monthly.map((r) => r.month), ...daily.map((r) => r.date.slice(0, 7))])]
    .filter((m) => m <= month)
    .sort()
    .slice(-SUMMARY_LIMIT)
    .reverse();
  return (
    <Card name="overview-newsletter" id="overview-newsletter" title="뉴스레터 구독자" subtitle={months.length ? `(최근 ${months.length}개월)` : undefined} tools={<ViewLink to="newsletter" />}>
      {!hasData ? (
        loading ? <SkelTable rows={SUMMARY_LIMIT} /> : <EmptyState message="뉴스레터 구독자 데이터가 없습니다." />
      ) : (
        <div className="its-table-wrap">
          <table className="its-table-hover overview-tbl">
            <thead>
              <tr>
                <Th>월</Th>
                <Th className="its-num ov-amount">신규 구독</Th>
                <Th className="its-num ov-amount">월말 구독자</Th>
              </tr>
            </thead>
            <tbody>
              {months.map((m) => {
                const snap = snapshotOf(daily, m);
                return (
                  <tr key={m}>
                    <td>{ymLabel(m)}</td>
                    <td className="its-num">{fmt(sumBy(monthly.filter((r) => r.month === m), (r) => r.added))}명</td>
                    <td className="its-num">{snap.size ? `${fmt(sumOf(snap, 'subscribed'))}명` : '–'}</td>
                  </tr>
                );
              })}
              {!months.length && <EmptyRow colSpan={3} message="이 기간의 구독자 데이터가 없습니다." />}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
};
