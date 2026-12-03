import React, { useMemo, useState } from 'react';
import { toggledSet } from '../../utils/toggleSet';
import { trackCategoryOpen } from '../../lib/usage';
import type { CatEfficiencyItem } from './types';
import { ctrText, fmt, sumBy } from '../../utils/format';
import { TableFootnote } from '../common/TableFootnote';
import { useSort } from '../../hooks/useSort';
import { SortableTh } from '../common/SortableTh';
import { Card } from '../common/Card';
import { AdApiSource } from '../common/ExtLink';
import { NumTd, TotalRow, TreeChildRow, TreeParentRow, childLabelOf } from '../common/TableRows';
import { LIST_LIMIT, ShowMoreButton } from '../common/MoreButton';

interface CatEfficiencyTableProps {
  catData: CatEfficiencyItem[];
  /** 기준 기간 표시 (예: 10월, 2026년 1~11월) */
  periodLabel: string;
  totSpend: number;
  totClk: number;
  totConv: number;
  totQuotes: number;
  avgCpa: number;
  /** 합계 줄 광고 유입 견적 — 없으면(유입 경로 기록 전 기간) 광고 유입 칸을 그리지 않는다 */
  totAdQuotes?: number;
  /** 합계 줄 광고 유입 CPA 의 분자 — 유입 경로를 기록한 달의 광고비 */
  totAdCost?: number;
  /** 광고 유입 경로를 처음 기록한 달 (YYYY-MM) — 각주에 밝힌다 */
  adFrom?: string;
}

type SortKey = 'k' | 'cost' | 'clk' | 'conv' | 'quotes' | 'convRate' | 'cpa' | 'adQuotes' | 'adCpa';

interface ParentGroup {
  parentKey: string;
  items: CatEfficiencyItem[];
  cost: number;
  clk: number;
  conv: number;
  quotes: number;
  cpa: number | null;
  adQuotes: number;
  adCpa: number | null;
}

export const CatEfficiencyTable: React.FC<CatEfficiencyTableProps> = ({
  catData,
  periodLabel,
  totSpend,
  totClk,
  totConv,
  totQuotes,
  avgCpa,
  totAdQuotes,
  totAdCost = 0,
  adFrom,
}) => {
  const showAd = totAdQuotes !== undefined;
  const { sortKey, sortOrder, toggleSort } = useSort<SortKey>('cost');
  const [showAll, setShowAll] = useState(false);
  const [openParents, setOpenParents] = useState<Set<string>>(new Set());


  const toggleParent = (key: string) => {
    if (!openParents.has(key)) trackCategoryOpen(key);
    setOpenParents((prev) => toggledSet(prev, key));
  };

  // 1차·2차 카테고리 그룹화
  const parentGroups = useMemo((): ParentGroup[] => {
    const map: Record<string, CatEfficiencyItem[]> = {};
    const order: string[] = [];

    catData.forEach((item) => {
      const sep = item.k.indexOf(' > ');
      const parentKey = sep >= 0 ? item.k.slice(0, sep) : item.k;
      if (!map[parentKey]) { map[parentKey] = []; order.push(parentKey); }
      map[parentKey].push(item);
    });

    return order.map((parentKey) => {
      const items = map[parentKey];
      const cost    = sumBy(items, (i) => i.cost);
      const clk     = sumBy(items, (i) => i.clk);
      const conv    = sumBy(items, (i) => i.conv);
      const quotes  = sumBy(items, (i) => i.quotes);
      const cpa     = cost > 0 && quotes > 0 ? cost / quotes : null; // 광고비가 없으면 '–'
      const adQuotes = sumBy(items, (i) => i.adQuotes);
      const adCost   = sumBy(items, (i) => i.adCost);
      const adCpa    = adCost > 0 && adQuotes > 0 ? adCost / adQuotes : null;
      return { parentKey, items, cost, clk, conv, quotes, cpa, adQuotes, adCpa };
    });
  }, [catData]);

  const sortedGroups = useMemo(() => {
    return [...parentGroups].sort((a, b) => {
      let diff = 0;
      if (sortKey === 'k') {
        diff = a.parentKey.localeCompare(b.parentKey);
      } else if (sortKey === 'convRate') {
        const ra = a.clk > 0 ? a.quotes / a.clk : 0;
        const rb = b.clk > 0 ? b.quotes / b.clk : 0;
        diff = ra - rb;
      } else if (sortKey === 'cpa' || sortKey === 'adCpa') {
        // CPA 가 없는 그룹(견적 0건)은 정렬 방향과 관계없이 맨 뒤로 보낸다
        const ca = a[sortKey];
        const cb = b[sortKey];
        if (ca == null || cb == null) return (ca == null ? 1 : 0) - (cb == null ? 1 : 0);
        diff = ca - cb;
      } else {
        diff = (a[sortKey as 'cost' | 'clk' | 'conv' | 'quotes' | 'adQuotes'] as number)
             - (b[sortKey as 'cost' | 'clk' | 'conv' | 'quotes' | 'adQuotes'] as number);
      }
      return sortOrder === 'desc' ? -diff : diff;
    });
  }, [parentGroups, sortKey, sortOrder]);

  const th = (label: string, key: SortKey, align = 'its-num') => (
    <SortableTh sortKey={key} activeKey={sortKey} order={sortOrder} onSort={toggleSort} className={align || undefined}>
      {label}
    </SortableTh>
  );

  // 견적 전환율 = 견적 / 클릭 — CTR 과 같은 식이라 ctrText 를 쓴다
  const convRateStr = (quotes: number, clk: number) => ctrText(quotes, clk);

  const cpaStr = (cpa: number | null) =>
    cpa != null ? `${fmt(cpa)}원` : '–';

  return (
    <Card
      name="cat-table"
      tableWrap
      id="cat-table"
      titleId="ttCatTable"
      title="카테고리별 집행 성과 및 전환 효율 상세"
      subtitle={`(${periodLabel} 기준)`}
    >
      <table className={`its-table-hover${showAd ? ' with-ad' : ''}`} id="tbCatEfficiency">
        <colgroup>
          <col className="col-eff-name" />
          <col className="col-eff-clk" />
          <col className="col-eff-conv" />
          <col className="col-eff-rate" />
          <col className="col-eff-quotes" />
          <col className="col-eff-cpa" />
          {showAd && <col className="col-eff-quotes" />}
          {showAd && <col className="col-eff-cpa" />}
          <col className="col-eff-cost" />
        </colgroup>
        <thead>
          <tr>
            {th('카테고리', 'k', '')}
            {th('클릭', 'clk')}
            {th('광고전환', 'conv')}
            {th('견적전환율', 'convRate')}
            {th('총 접수 견적', 'quotes')}
            {th('CPA', 'cpa')}
            {showAd && th('광고 유입 견적', 'adQuotes')}
            {showAd && th('광고 유입 CPA', 'adCpa')}
            {th('광고비', 'cost')}
          </tr>
        </thead>
        <tbody>
          {sortedGroups.slice(0, showAll ? undefined : LIST_LIMIT).map(({ parentKey, items, cost, clk, conv, quotes, cpa, adQuotes, adCpa }) => {
            const hasChildren = items.length > 1 || items[0].k !== parentKey;
            const isOpen = openParents.has(parentKey);

            return (
              <React.Fragment key={parentKey}>
                <TreeParentRow
                  label={parentKey}
                  childCount={hasChildren ? items.length : 0}
                  open={isOpen}
                  onToggle={() => toggleParent(parentKey)}
                >
                  <NumTd value={clk} />
                  <NumTd value={conv} />
                  <NumTd>{convRateStr(quotes, clk)}</NumTd>
                  <NumTd value={quotes || null} unit="건" bold />
                  <NumTd bold>{cpaStr(cpa)}</NumTd>
                  {showAd && <NumTd value={adQuotes || null} unit="건" />}
                  {showAd && <NumTd>{cpaStr(adCpa)}</NumTd>}
                  <NumTd value={cost} unit="원" />
                </TreeParentRow>

                {hasChildren && isOpen && items.map((item) => (
                  <TreeChildRow key={item.k} label={childLabelOf(item.k, parentKey)}>
                    <NumTd value={item.clk} />
                    <NumTd value={item.conv} />
                    <NumTd>{convRateStr(item.quotes, item.clk)}</NumTd>
                    <NumTd value={item.quotes || null} unit="건" />
                    <NumTd>{cpaStr(item.cpa)}</NumTd>
                    {showAd && <NumTd value={item.adQuotes || null} unit="건" />}
                    {showAd && <NumTd>{cpaStr(item.adCpa)}</NumTd>}
                    <NumTd value={item.cost} unit="원" />
                  </TreeChildRow>
                ))}
              </React.Fragment>
            );
          })}
          <TotalRow>
            <NumTd value={totClk} />
            <NumTd value={totConv} />
            <NumTd>{convRateStr(totQuotes, totClk)}</NumTd>
            <NumTd value={totQuotes} unit="건" bold />
            <NumTd bold>{cpaStr(avgCpa || null)}</NumTd>
            {showAd && <NumTd value={totAdQuotes} unit="건" />}
            {showAd && <NumTd>{cpaStr(totAdCost > 0 && totAdQuotes ? totAdCost / totAdQuotes : null)}</NumTd>}
            <NumTd value={totSpend} unit="원" />
          </TotalRow>
        </tbody>
      </table>
      <ShowMoreButton total={sortedGroups.length} expanded={showAll} onToggle={() => setShowAll((v) => !v)} />
      <TableFootnote
        id="srcCatEfficiency"
        unit="원·건"
        basis={`산출 근거: 견적전환율 = 견적 ÷ 클릭 × 100 · CPA = 광고비 ÷ 견적${showAd ? ` · 광고 유입 CPA = 광고비 ÷ 유입 경로가 네이버(광고)·구글(광고)인 견적 (${adFrom ? `${adFrom.replace('-', '.')}부터 기록, ` : ''}그 전 달은 광고비도 뺌)` : ''}`}
        sources={[
          <span key="ads">
            광고비·클릭·전환 — <AdApiSource separator="/" suffix="API" />
          </span>,
          '견적 — 아이티켓·zbyhp·cadkorea 견적 + 전화·톡플러스 문의',
        ]}
      />
    </Card>
  );
};
