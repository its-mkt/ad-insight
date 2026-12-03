import React from 'react';
import type { QuoteRow, SpendRow } from '../../types/dashboard';
import { sumBy } from '../../utils/format';
import { MEDIA_KO } from '../../utils/constants';
import { Card } from '../common/Card';
import { Th } from '../common/Th';
import { NumTd, TotalRow } from '../common/TableRows';
import { TableFootnote } from '../common/TableFootnote';
import { MediaPill } from '../common/MediaPill';
import { IconLabel } from '../common/IconLabel';
import { DeltaSpan } from '../charts/KpiCard';

/** 견적 유입 경로 중 그 매체의 광고 클릭으로 들어온 것 — '네이버(광고)', '네이버(광고) - 꼬리표' 처럼 앞부분으로 본다 */
const AD_SOURCE: Record<'Naver' | 'Google', string> = { Naver: '네이버(광고)', Google: '구글(광고)' };
const MEDIA = ['Naver', 'Google'] as const;

interface AdQuoteCpaTableProps {
  /** 기준 기간의 광고비 행 (매체 비교 표와 같은 기간) */
  spend: SpendRow[];
  /** 기준 기간의 견적 행 (다른 사이트·전화문의 합산, useQuoteStats) */
  quotes: QuoteRow[];
  /** 비교 기간 광고비 — 없으면 증감 칸을 그리지 않는다 */
  prevSpend?: SpendRow[] | null;
  /** 비교 기간 견적 */
  prevQuotes?: QuoteRow[] | null;
  /** 비교 기간 이름 (전월 · 전월 동기간 · 전년 동기 …) */
  cmpLabel?: string;
  /** 기준 기간 표시 ("2026년 11월" 등) */
  periodLabel: string;
  /** 광고 유입 경로가 처음 기록된 달 (YYYY-MM) — 그 전 달은 광고비·견적 모두 계산에서 빼고 각주에 밝힌다 */
  trackedFrom?: string;
}

interface Line {
  cost: number;
  quotes: number;
}

const lineOf = (spend: SpendRow[], quotes: QuoteRow[], media: 'Naver' | 'Google'): Line => ({
  cost: sumBy(spend.filter((r) => r.media === media), (r) => r.cost),
  quotes: sumBy(quotes.filter((r) => (r.source || '').startsWith(AD_SOURCE[media])), (r) => r.count),
});
const cpaOf = (l: Line | null): number | null => (l && l.cost > 0 && l.quotes > 0 ? l.cost / l.quotes : null);

/**
 * 매체별 광고 유입 견적 — 견적 유입 경로가 그 매체 광고인 견적 수와 견적당 광고비.
 * 위 매체 비교 표의 '광고전환'(광고 플랫폼이 센 전환)과 달리 실제 접수된 견적으로 센다
 */
export const AdQuoteCpaTable: React.FC<AdQuoteCpaTableProps> = ({ spend: allSpend, quotes: allQuotes, prevSpend: allPrevSpend, prevQuotes: allPrevQuotes, cmpLabel, periodLabel, trackedFrom }) => {
  // 유입 경로를 기록하기 전 달은 견적이 0 으로 보여 견적당 광고비가 부풀므로 뺀다
  const tracked = <T extends { month: string }>(rows: T[]) => (trackedFrom ? rows.filter((r) => r.month >= trackedFrom) : rows);
  const spend = tracked(allSpend);
  const quotes = tracked(allQuotes);
  const prevSpend = allPrevSpend && tracked(allPrevSpend);
  const prevQuotes = allPrevQuotes && tracked(allPrevQuotes);
  const hasPrev = !!(prevSpend && prevQuotes && cmpLabel && prevQuotes.length);
  const lines = MEDIA.map((m) => ({
    media: m,
    cur: lineOf(spend, quotes, m),
    prev: hasPrev ? lineOf(prevSpend!, prevQuotes!, m) : null,
  }));
  const total: Line = { cost: sumBy(lines, (l) => l.cur.cost), quotes: sumBy(lines, (l) => l.cur.quotes) };
  const prevTotal: Line | null = hasPrev ? { cost: sumBy(lines, (l) => l.prev!.cost), quotes: sumBy(lines, (l) => l.prev!.quotes) } : null;
  const cells = (cur: Line, prev: Line | null, bold?: boolean) => (
    <>
      <NumTd value={Math.round(cur.cost)} unit="원" />
      <NumTd value={cur.quotes} unit="건" bold={bold} />
      <NumTd value={cpaOf(cur) === null ? null : Math.round(cpaOf(cur)!)} unit="원" bold={bold} fallback="–" />
      {hasPrev && (
        <NumTd className="its-sub">
          <DeltaSpan a={cpaOf(cur)} b={cpaOf(prev)} />
        </NumTd>
      )}
    </>
  );
  return (
    <Card name="ad-quote-cpa" id="ad-quote-cpa" tableWrap title="매체별 광고 유입 견적" subtitle={<>{periodLabel} · 실제 접수된 견적 기준</>}>
      <table className="its-table-hover ad-quote-cpa-table">
        <colgroup>
          <col />
          <col className="col-aq-amount" />
          <col className="col-aq-count" />
          <col className="col-aq-unit" />
          {hasPrev && <col className="col-aq-rate" />}
        </colgroup>
        <thead>
          <tr>
            <Th>매체</Th>
            <Th className="its-num" tip="그 매체의 기간 광고비 전체 (검색·디스플레이·쇼핑검색 포함)">광고비</Th>
            <Th className="its-num" tip="견적 유입 경로가 그 매체 광고(네이버(광고)·구글(광고))인 견적 수 — 아이티켓·zbyhp·cadkorea 합산">광고 유입 견적</Th>
            <Th className="its-num" tip="광고비 ÷ 광고 유입 견적">견적당 광고비</Th>
            {hasPrev && <Th className="its-num">{cmpLabel} 대비</Th>}
          </tr>
        </thead>
        <tbody>
          {lines.map(({ media, cur, prev }) => (
            <tr key={media}>
              <td>
                <IconLabel icon={<MediaPill media={media} iconOnly size="0.875rem" />} title={MEDIA_KO[media]} />
              </td>
              {cells(cur, prev)}
            </tr>
          ))}
          <TotalRow label="합계">{cells(total, prevTotal, true)}</TotalRow>
        </tbody>
      </table>
      <TableFootnote
        basis={`광고 유입은 견적의 유입 경로 기록 기준${trackedFrom ? ` (${trackedFrom.replace('-', '.')}부터 기록 — 그 전 달은 광고비·견적 모두 계산에서 뺌)` : ''}. 유입 경로를 남기지 않은 견적(전화 등)은 들어가지 않아 실제보다 적게 잡힐 수 있습니다`}
      />
    </Card>
  );
};
