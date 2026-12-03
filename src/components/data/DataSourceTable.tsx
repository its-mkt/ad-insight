import React from 'react';
import { FileText, HandCoins, Megaphone } from 'lucide-react';
import { MediaPill } from '../common/MediaPill';
import { IconLabel } from '../common/IconLabel';
import { TableFootnote } from '../common/TableFootnote';
import { SkelBar } from '../common/SkeletonView';
import { StatusBadge, type StatusLevel } from '../common/StatusBadge';
import { Card } from '../common/Card';
import { Th } from '../common/Th';

export interface DataSourceRowItem {
  media: string;
  variant: 'g' | 'n' | 'it' | 'm' | 'etc';
  /** 소스 이름 (한국어 매체 이름 + 종류) */
  title: string;
  desc: string;
  method: string;
  liveSummary: string;
  statusLabel: string;
  statusCls: string;
}

interface DataSourceTableProps {
  sourceRows: DataSourceRowItem[];
  /** 첫 데이터를 받는 중 — 적재량·상태 칸은 자리표시 */
  loading?: boolean;
}

/** 이름 앞 아이콘 — 네이버·구글은 로고, 로고가 없는 소스는 사이드바와 같은 계열의 선 아이콘 */
const sourceIcon = (row: DataSourceRowItem) => {
  if (row.variant === 'n' || row.variant === 'g') return <MediaPill media={row.media} variant={row.variant} iconOnly size="0.875rem" />;
  const Icon = row.variant === 'it' ? FileText : row.variant === 'etc' ? HandCoins : Megaphone;
  return <Icon size="0.875rem" className="data-src-icon" aria-hidden="true" />;
};

export const DataSourceTable: React.FC<DataSourceTableProps> = ({ sourceRows, loading = false }) => {
  return (
    <Card name="sources" id="data-sources" title="데이터 소스별 수집 현황" subtitle={`(소스 ${sourceRows.length}개 · 자동 수집과 수동 입력)`}>
      <div className="its-table-wrap">
        <table className="its-table-hover data-tbl">
          <colgroup>
            <col className="col-d-name" />
            <col />
            <col className="col-d-status" />
          </colgroup>
          <thead>
            <tr>
              <Th>소스</Th>
              <Th>수집 방식 · 현재 적재량</Th>
              <Th className="its-center">상태</Th>
            </tr>
          </thead>
          <tbody>
            {sourceRows.map((row, idx) => (
              <tr key={idx}>
                <td>
                  <IconLabel icon={sourceIcon(row)} title={row.title} />
                  <div className="its-sub">{row.desc}</div>
                </td>
                <td>
                  <div>{row.method}</div>
                  <div className="its-sub">{loading ? <SkelBar width="14rem" height="0.75rem" /> : row.liveSummary}</div>
                </td>
                <td className="its-center">
                  {loading ? (
                    <SkelBar width="4.5rem" height="1.25rem" />
                  ) : (
                    <StatusBadge size="sm" level={row.statusCls as StatusLevel}>{row.statusLabel}</StatusBadge>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <TableFootnote
          basis="데이터 기준: Google·Naver·스토어는 API 실시간 수집, 그 외는 시트 배치 수집"
          sources={[
            '광고 구조: 매체 › 캠페인(≒ 카테고리) › 광고그룹 › 키워드(SA)·배너(DA)',
            '과거 수치는 월간보고서·키워드TFT 엑셀을 1회 이관해 전년·전분기 비교에 사용',
          ]}
        />
      </div>
    </Card>
  );
};
