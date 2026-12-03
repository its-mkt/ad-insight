import { useMemo, useState, type ReactNode } from 'react';
import { LIST_LIMIT, ShowMoreButton } from '../../components/common/MoreButton';
import { AlertTriangle } from 'lucide-react';
import type { NamesMap, PageRow } from '../types/analytics';
import { dur, fmt } from '../utils/format';
import { CardHeader } from './CardHeader';
import { Card } from './Card';
import { ProgressBar } from './ProgressBar';
import { SuspiciousPageNote } from './SuspiciousPageNote';
import { TableFootnote } from '../../components/common/TableFootnote';
import { TableWrap } from './TableWrap';
import { NumTd } from '../../components/common/TableRows';
import { Muted } from '../../components/common/Muted';
import { DeltaSpan } from '../../components/charts/KpiCard';
import { pctLabel } from '../../utils/format';

interface SuspResult {
  list: PageRow[];
  excess: number;
}

interface PopularPagesCardProps {
  pages: PageRow[];
  totalViews: number;
  susp: SuspResult;
  names?: NamesMap;
  onOpenPage: (query: string) => void;
  /** 머리줄 오른쪽 표 고르기 (인기 페이지·상품·카테고리·게시판) */
  actions?: ReactNode;
  /** 전월 인기 페이지 — 있으면 '전월 대비' 칸을 보인다. 페이지별 값은 달 합계라 자를 수 없어 마감된 달만 넘긴다 */
  prevPages?: PageRow[];
}

function formatPageLabel(path: string, names?: NamesMap) {
  const goodsMatch = path.match(/[?&]goodsNo=(\d+)/);
  if (goodsMatch && names?.goods?.[goodsMatch[1]]) {
    return {
      title: names.goods[goodsMatch[1]],
      sub: path,
      isGoods: true,
    };
  }
  if (path === '/' || path === '/main/index.php') {
    return { title: '홈 / 메인', sub: path, isGoods: false };
  }
  return { title: path, sub: null, isGoods: false };
}

export function PopularPagesCard({
  pages,
  totalViews,
  susp,
  names,
  onOpenPage,
  actions,
  prevPages,
}: PopularPagesCardProps) {
  // 처음엔 10개 — '더보기'로 수집본 전체(달마다 상위 50개)까지. 달을 바꾸면 MonthView 가 key 로 새로 그려 다시 접힌다
  const [expanded, setExpanded] = useState(false);
  const prevViews = useMemo(
    () => (prevPages ? new Map(prevPages.map((p) => [p.pagePath, p.screenPageViews])) : null),
    [prevPages],
  );
  const pmax = useMemo(
    () => Math.max(1, ...pages.map((p) => p.screenPageViews)),
    [pages],
  );

  return (
    <Card
      className="card-popular-pages"
      id="sectionPopularPages"
      labelledBy="headingPopularPages"
    >
      <CardHeader id="headingPopularPages" title="인기 페이지" actions={actions} />
      <TableWrap isEmpty={pages.length === 0}>
        <table>
          <thead>
            <tr>
              <th className="th-page">페이지</th>
              <th className="num th-stat">조회수</th>
              <th className="num th-stat">비중</th>
              {prevViews && <th className="num th-stat">전월 대비</th>}
              <th className="num th-stat">방문자</th>
              <th className="num hide-mobile th-stat">체류</th>
            </tr>
          </thead>
          <tbody>
            {pages.slice(0, expanded ? undefined : LIST_LIMIT).map((p) => {
              const isSusp = susp.list.includes(p);
              const info = formatPageLabel(p.pagePath, names);
              return (
                <tr
                  key={p.pagePath}
                  className="link"
                  title="누르면 이 페이지의 상세 통계"
                  onClick={() => onOpenPage(p.pagePath)}
                >
                  <td className="td-page">
                    <span className="cell-text" title={p.pagePath}>
                      {isSusp && (
                        <span
                          className="flag flag-warning"
                          title="방문자 대비 조회수 과다 (새로고침 추정)"
                        >
                          <AlertTriangle size={12} aria-hidden="true" />
                        </span>
                      )}
                      {info.isGoods ? (
                        <span className="goods-tag">상품</span>
                      ) : null}
                      <b className="page-title">{info.title}</b>
                      {info.sub && (
                        <Muted className="page-sub"> {info.sub}</Muted>
                      )}
                    </span>
                    <ProgressBar value={p.screenPageViews} max={pmax} />
                  </td>
                  <NumTd className="num td-stat">{fmt(p.screenPageViews)}</NumTd>
                  <NumTd className="num td-stat">{totalViews ? pctLabel(Math.round((p.screenPageViews / totalViews) * 1000) / 10) : '–'}</NumTd>
                  {prevViews && (
                    <NumTd className="num td-stat">
                      <DeltaSpan a={p.screenPageViews} b={prevViews.get(p.pagePath)} />
                    </NumTd>
                  )}
                  <NumTd className="num td-stat">{fmt(p.activeUsers)}</NumTd>
                  <NumTd className="num hide-mobile td-stat">
                    {dur(
                      p.activeUsers
                        ? p.userEngagementDuration / p.activeUsers
                        : 0,
                    )}
                  </NumTd>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableWrap>
      <ShowMoreButton noun="페이지" total={pages.length} expanded={expanded} onToggle={() => setExpanded((v) => !v)} dataBtn="analytics-pages-more" />
      <TableFootnote unit="회·명">
        <span>
          <b>조회수·방문자</b> GA4 경로 기준 · <b>비중</b> 그 달 전체 조회수 중 몫 ·{' '}
          {prevViews ? <><b>전월 대비</b> 지난달 조회수와 비교(지난달 상위 50위 밖은 –) · </> : <><b>전월 대비</b> 페이지별 값은 달 합계라 마감된 달에만 · </>}
          <b>체류시간</b> 평균 참여 시간 · 행 클릭 시 상세 분석 서랍
        </span>
      </TableFootnote>
      <SuspiciousPageNote
        count={susp.list.length}
        excess={susp.excess}
        totalViews={totalViews}
      />
    </Card>
  );
}
