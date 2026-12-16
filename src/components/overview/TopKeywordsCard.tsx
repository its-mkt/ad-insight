import React from 'react';
import type { KeywordRow } from '../../types/dashboard';
import { mergeKeywordMonths } from '../../utils/allPeriod';
import { mediaKo } from '../../utils/constants';
import { Card } from '../common/Card';
import { EmptyRow, NumTd } from '../common/TableRows';
import { Th } from '../common/Th';
import { ViewLink } from '../common/ViewLink';
import { SUMMARY_LIMIT } from './limits';

interface TopKeywordsCardProps {
  /** 키워드 월별 실적 원본 */
  keywords: KeywordRow[];
  /** 이 달이 기간에 드는지 */
  inScope: (month: string) => boolean;
  /** 카드 부제의 기간 글자 (키워드는 달 단위로만 수집된다) */
  periodLabel: string;
}

/** 광고비가 큰 검색광고(SA) 키워드 상위 5개 — 키워드 · 소재 화면의 키워드 줄과 같은 값(광고그룹마다 한 줄) */
export const TopKeywordsCard: React.FC<TopKeywordsCardProps> = ({ keywords, inScope, periodLabel }) => {
  const rows = mergeKeywordMonths(keywords.filter((k) => k.type === 'SA' && inScope(k.month)))
    .filter((k) => k.cost > 0)
    .sort((a, b) => b.cost - a.cost)
    .slice(0, SUMMARY_LIMIT);
  return (
    <Card name="overview-keywords" id="overview-keywords" title="광고비 상위 키워드" subtitle={`(${periodLabel} · 검색광고)`} tools={<ViewLink to="keywords" />}>
      <div className="its-table-wrap">
        <table className="its-table-hover overview-tbl">
          <thead>
            <tr>
              <Th>키워드</Th>
              <Th className="its-num ov-amount">광고비</Th>
              <Th className="its-num ov-count">클릭</Th>
              <Th className="its-num ov-count">전환</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((k) => (
              <tr key={[k.media, k.campaign, k.adgroup, k.keyword, k.match].join('\u0001')}>
                <td title={`${k.keyword} (${mediaKo(k.media)} · ${k.campaign} · ${k.adgroup})`}>
                  {k.keyword} <small className="its-sub">{mediaKo(k.media)} · {k.adgroup}</small>
                </td>
                <NumTd value={k.cost} unit="원" />
                <NumTd value={k.clk} />
                <NumTd value={k.conv} />
              </tr>
            ))}
            {!rows.length && <EmptyRow colSpan={4} message="이 기간의 키워드 실적이 없습니다." />}
          </tbody>
        </table>
      </div>
    </Card>
  );
};
