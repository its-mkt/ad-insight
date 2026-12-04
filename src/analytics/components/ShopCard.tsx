import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { LIST_LIMIT, ShowMoreButton } from '../../components/common/MoreButton';
import type { MonthData, NamesMap, ShopTabKey } from '../types/analytics';
import { fmt } from '../utils/format';
import { shopItemName } from '../utils/metrics';
import { CardHeader } from './CardHeader';
import { Card } from './Card';
import { EmptyState } from './EmptyState';
import { ProgressBar } from './ProgressBar';
import { TableFootnote } from '../../components/common/TableFootnote';
import { TableWrap } from './TableWrap';
import { NumTd } from '../../components/common/TableRows';
import { DeltaSpan } from '../../components/charts/KpiCard';
import { SHOP_PATH, siteHref } from '../utils/pageNames';
import { SiteLinkTd, SiteLinkTh } from './SiteLink';
import { Th } from '../../components/common/Th';

const SHOP_NOUNS: Record<ShopTabKey, string> = { goods: '상품', categories: '카테고리', boards: '게시판' };

const SHOP_LABELS: Record<ShopTabKey, string> = {
  goods: '상품번호',
  categories: '카테고리 코드',
  boards: '게시판 ID',
};

interface ShopCardProps {
  monthData: MonthData;
  names: NamesMap;
  shopTab: ShopTabKey;
  /** 머리줄 오른쪽 표 고르기 (인기 페이지·상품·카테고리·게시판) */
  actions?: ReactNode;
  /** 전월 수집본 — 있으면 '전월 대비' 칸을 보인다. 항목별 값은 달 합계라 자를 수 없어 마감된 달만 넘긴다 */
  prevMonth?: MonthData;
  onOpenPage: (query: string) => void;
  /** 쇼핑몰 주소 (예: https://itket.com) — 줄마다 '새 탭에서 페이지 열기' 아이콘 */
  siteUrl?: string;
}

export function ShopCard({
  monthData,
  names,
  shopTab,
  actions,
  prevMonth,
  onOpenPage,
  siteUrl = '',
}: ShopCardProps) {
  const list = monthData[shopTab];
  const { tot, mx } = useMemo(() => {
    if (!list) return { tot: 1, mx: 1 };
    const t = list.reduce((a, r) => a + r.views, 0) || 1;
    const m = Math.max(1, ...list.map((r) => r.views));
    return { tot: t, mx: m };
  }, [list]);
  const label = SHOP_LABELS[shopTab];
  // 처음엔 10개 — '더보기'로 수집본 전체까지. 탭(상품·카테고리·게시판)이나 달을 바꾸면 다시 접는다
  const [expanded, setExpanded] = useState(false);
  useEffect(() => setExpanded(false), [monthData.month, shopTab]);
  const prevViews = useMemo(
    () => (prevMonth ? new Map((prevMonth[shopTab] || []).map((r) => [r.id, r.views])) : null),
    [prevMonth, shopTab],
  );

  if (!list) {
    return (
      <Card className="card-shop-empty spaced" id="sectionShopEmpty" labelledBy="headingShopEmpty">
        <CardHeader id="headingShopEmpty" title="고도몰 인기 항목" actions={actions} />
        <EmptyState>
          이 달은 아직 집계 전입니다. 수집기가 과거 월을 순서대로 채우는 중이면 잠시 후 나타납니다.
        </EmptyState>
      </Card>
    );
  }

  return (
    <Card
      className="card-shop"
      id="sectionShop"
      labelledBy="headingShop"
    >
      <CardHeader
        id="headingShop"
        title="고도몰 인기 항목"
        sub="쇼핑몰 URL 기준 조회수"
        actions={actions}
      />

      <TableWrap isEmpty={list.length === 0}>
        <table>
          <thead>
            <tr>
              <Th className="th-name">이름(페이지 제목)</Th>
              <Th className="hide-mobile th-code" tip="">{label}</Th>
              <Th className="num th-stat th-views">조회수</Th>
              <Th className="num th-stat th-rate">비율</Th>
              {prevViews && <Th className="num th-stat">전월 대비</Th>}
              <SiteLinkTh />
            </tr>
          </thead>
          <tbody>
            {list.slice(0, expanded ? undefined : LIST_LIMIT).map((r) => {
              const displayName = shopItemName(names, shopTab, r);
              const isGoods = shopTab === 'goods';
              return (
                <tr
                  key={r.id}
                  className={isGoods ? 'link' : ''}
                  onClick={
                    isGoods ? () => onOpenPage(`goodsNo=${r.id}`) : undefined
                  }
                >
                  <td className="td-name">
                    <span className="cell-text" title={displayName}>
                      {displayName}
                    </span>
                    <ProgressBar value={r.views} max={mx} />
                  </td>
                  <td className="hide-mobile td-code">
                    <code className="code-pill">{r.id}</code>
                  </td>
                  <NumTd className="num td-stat th-views">{fmt(r.views)}</NumTd>
                  <NumTd className="num td-stat th-rate rate">
                    {((r.views / tot) * 100).toFixed(1)}%
                  </NumTd>
                  {prevViews && (
                    <NumTd className="num td-stat">
                      <DeltaSpan a={r.views} b={prevViews.get(r.id)} />
                    </NumTd>
                  )}
                  <SiteLinkTd href={siteHref(siteUrl, SHOP_PATH[shopTab](r.id))} />
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableWrap>
      <ShowMoreButton noun={SHOP_NOUNS[shopTab]} total={list.length} expanded={expanded} onToggle={() => setExpanded((v) => !v)} dataBtn="analytics-shop-more" />
      <TableFootnote unit="회·%">
        <span>
          <b>조회수</b> GA4 기준 · <b>명칭</b> 고도몰 매핑 · <b>전월 대비</b> {prevViews ? '지난달 조회수와 비교(지난달 순위 밖은 –)' : '항목별 값은 달 합계라 마감된 달에만'}{shopTab === 'goods' ? ' · 행 클릭 시 상품 분석 서랍' : ''}
        </span>
      </TableFootnote>
    </Card>
  );
}
