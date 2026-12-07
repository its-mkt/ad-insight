import React, { useState } from 'react';
import { toggledSet } from '../../utils/toggleSet';
import {
  GODOMALL_ORDER_CUSTOMERS,
  GODOMALL_ORDER_LINES,
  goodsInMonth,
  lineInCutoff,
  orderStatusLabel,
  settleLabel,
  type GodoGoodsRow,
  type GodoOrderLine,
} from '../../data/godomallOrders';
import { useSort } from '../../hooks/useSort';
import { sumBy } from '../../utils/format';
import { Card } from '../common/Card';
import { EmptyState } from '../common/EmptyState';
import { Muted } from '../common/Muted';
import { StatusBadge } from '../common/StatusBadge';
import { LIST_LIMIT, ShowMoreButton } from '../common/MoreButton';
import { SortableTh } from '../common/SortableTh';
import { TableFootnote } from '../common/TableFootnote';
import { NumShareTd, NumTd, TotalRow } from '../common/TableRows';
import { GroupAccordionRow, GroupChildRow } from '../common/GroupAccordionRow';
import { Th } from '../common/Th';
import { koText, sortRows, sortThProps } from '../../utils/sortRows';

type SortKey = 'latest' | 'orders' | 'qty' | 'amount' | 'member';

/** 제품명을 함께 담은 주문 줄 (검색 결과의 일치한 판매 줄) */
type NamedOrderLine = GodoOrderLine & { goodsName?: string };

interface PurchasedGoodsTableProps {
  /** 합칠 달 ('YYYY-MM') — 주문일에 연도를 붙일지도 이것으로 정한다 */
  months: string[];
  /** 제목 옆에 보여 줄 기간 */
  periodLabel: string;
  /** 이 주문 줄만으로 제품을 묶는다 (검색 결과 '판매' 탭). 없으면 기간 전체 판매 제품 */
  lines?: NamedOrderLine[];
  /** 카드 없이 그린다 (검색 결과 일치 항목 카드 안) */
  embedded?: boolean;
}

/** 여러 달을 제품별로 합친다. 제품명이 바뀐 제품은 가장 최근 달의 이름을 쓴다 */
function goodsOf(months: string[]): GodoGoodsRow[] {
  const merged = new Map<string, GodoGoodsRow>();
  [...months].sort().forEach((month) => {
    (goodsInMonth(month) ?? []).forEach((row) => {
      const cur = merged.get(row.no);
      merged.set(row.no, cur ? { ...row, orders: cur.orders + row.orders, qty: cur.qty + row.qty, amount: cur.amount + row.amount } : row);
    });
  });
  return [...merged.values()];
}

/** 주문 완료 화면이 주문번호와 함께 실제로 남긴 유입 기록이 있는 주문의 경로만 — 날짜로 맞춘 추정 경로는 쓰지 않는다 */
const recordedSource = (line: GodoOrderLine): string => (line.basis === '기록' && line.source !== '미수집' ? line.source : '');

/** 주문 줄을 제품별로 합친다 — 판매 건수는 제품마다 주문 수 */
function goodsOfLines(lines: NamedOrderLine[]): GodoGoodsRow[] {
  const merged = new Map<string, GodoGoodsRow & { keys: Set<string> }>();
  lines.forEach((l) => {
    const cur = merged.get(l.goodsNo) ?? { no: l.goodsNo, name: l.goodsName || l.goodsNo, orders: 0, qty: 0, amount: 0, keys: new Set<string>() };
    cur.keys.add(l.key);
    cur.qty += l.qty;
    cur.amount += l.amount;
    merged.set(l.goodsNo, cur);
  });
  return [...merged.values()].map(({ keys, ...row }) => ({ ...row, orders: keys.size }));
}

/** 기간 안의 주문 줄 (판매 자료 마감 시각까지) */
function linesInMonths(months: string[]): GodoOrderLine[] {
  const inScope = new Set(months);
  return GODOMALL_ORDER_LINES.filter((line) => inScope.has(line.month) && lineInCutoff(line));
}

/** 주문 줄의 제품별 유입 경로 건수 (많은 순). 실제 기록이 있는 주문만 센다 */
function inflowOf(lines: GodoOrderLine[]): Map<string, [string, number][]> {
  const counts = new Map<string, Map<string, number>>();
  const counted = new Set<string>();
  lines.forEach((line) => {
    const source = recordedSource(line);
    const key = `${line.goodsNo}|${line.key}`;
    if (!source || counted.has(key)) return;
    counted.add(key);
    const bySource = counts.get(line.goodsNo) ?? new Map<string, number>();
    bySource.set(source, (bySource.get(source) ?? 0) + 1);
    counts.set(line.goodsNo, bySource);
  });
  return new Map([...counts].map(([goodsNo, bySource]) => [goodsNo, [...bySource].sort((a, b) => b[1] - a[1])]));
}

/** 경로 이름만 많은 순으로 잇는다 ("네이버(검색) · 직접"). 경로를 아는 주문이 판매 건수보다 적으면 끝에 "외 미수집"을 붙인다 */
function inflowText(sources: [string, number][] | undefined, orders: number): string {
  if (!sources?.length) return '';
  const names = sources.map(([source]) => source).join(' · ');
  return sources.reduce((sum, [, n]) => sum + n, 0) < orders ? `${names} 외 미수집` : names;
}

/** 주문의 회원 구분 — 관리자에게는 회원 등급(일반회원 등), 그 밖에는 회원·비회원 */
const memberOf = (line: GodoOrderLine): string => GODOMALL_ORDER_CUSTOMERS.get(line.key)?.memberGroup || line.member;

/**
 * 제품의 회원 구분 — 주문이 모두 같으면 그 값, 섞이면 많은 순으로 '/' 로 잇고 마지막 값만 '회원'을 남긴다 ('일반/비회원', 2026-12-07 사용자 결정).
 * 건수는 펼친 주문 줄에서 보인다. '회원'으로 끝나지 않는 이름(VIP 등)이나 '회원' 자체는 줄이지 않는다
 */
function memberText(lines: GodoOrderLine[]): string {
  const counts = new Map<string, number>();
  lines.forEach((l) => {
    const m = memberOf(l);
    if (m) counts.set(m, (counts.get(m) ?? 0) + 1);
  });
  const list = [...counts].sort((a, b) => b[1] - a[1]);
  const names = list.map(([m]) => m);
  return names
    .map((m, i) => (i < names.length - 1 && m.length > 2 && m.endsWith('회원') ? m.slice(0, -2) : m))
    .join('/');
}

/** 제품별 주문 줄 (최근 주문부터) */
function orderLinesOf(lines: GodoOrderLine[]): Map<string, GodoOrderLine[]> {
  const byGoods = new Map<string, GodoOrderLine[]>();
  lines.forEach((line) => {
    const list = byGoods.get(line.goodsNo) ?? [];
    list.push(line);
    byGoods.set(line.goodsNo, list);
  });
  byGoods.forEach((list) => list.sort((a, b) => b.placed.localeCompare(a.placed)));
  return byGoods;
}

/** 'YYYY-MM-DD HH:mm' → 'MM.DD', withYear 면 'YY.MM.DD' */
const shortDate = (at: string, withYear: boolean) => (withYear ? at.slice(2, 10).replace(/-/g, '.') : at.slice(5, 10).replace('-', '.'));

/**
 * 뱃지로 알릴 주문 상태 — 취소·환불·반품·교환·결제 실패만. 판매 건수·금액에는 들어 있지만 실제로는 빠지거나 바뀐 주문이다.
 * 입금 대기~구매 확정 같은 정상 흐름은 판매 판단에 쓰이지 않고, 고도몰에서 갱신되지 않은 옛 주문도 많아 보여 주지 않는다
 */
const isExceptionStatus = (code: string): boolean => /^[crbef]/.test(code);

/**
 * 펼친 주문 한 줄의 첫 칸(주문 1건이면 제품 이름 뒤) — (취소·환불 등일 때만) 상태 뱃지 · 결제 수단(결제일이 다르면 함께). 주문일은 날짜 칸, 회원 구분은 회원 칸에 둔다.
 */
const OrderSummary: React.FC<{ line: GodoOrderLine; withYear: boolean }> = ({ line, withYear }) => {
  const paidOther = line.paid.slice(0, 10) !== line.placed.slice(0, 10);
  const paidAt = shortDate(line.paid, withYear);
  return (
    <span className="pg-order">
      {isExceptionStatus(line.status) && (
        <StatusBadge level="warn" size="sm">
          {orderStatusLabel(line.status)}
        </StatusBadge>
      )}
      <Muted>
        {settleLabel(line.settle)}
        {paidOther && ` (${paidAt} 결제)`}
      </Muted>
    </span>
  );
};

/** 기간 안에 판매된 제품별 건수·수량·금액. 주문 기록이 있는 제품은 눌러서 주문별로 펼친다 */
export const PurchasedGoodsTable: React.FC<PurchasedGoodsTableProps> = ({ months, periodLabel, lines, embedded = false }) => {
  const sort = useSort<SortKey>('amount');
  const { sortKey, sortOrder } = sort;
  const [showAll, setShowAll] = useState(false);
  const [openRows, setOpenRows] = useState<Set<string>>(() => new Set());
  const scopeLines = lines ?? linesInMonths(months);
  const inflow = inflowOf(scopeLines);
  const ordersByGoods = orderLinesOf(scopeLines);
  // 제품의 가장 최근 주문 시각 (주문 줄은 최근 순으로 정렬돼 있다). 주문 기록이 없으면 ''
  const latestOf = (row: GodoGoodsRow) => ordersByGoods.get(row.no)?.[0]?.placed ?? '';
  const memberOfRow = (row: GodoGoodsRow) => memberText(ordersByGoods.get(row.no) ?? []);
  const metric = (row: GodoGoodsRow): number | string => (sortKey === 'latest' ? latestOf(row) : sortKey === 'member' ? memberOfRow(row) : row[sortKey]);
  // 주문 기록이 없는 제품(최근 주문 '')은 방향과 관계없이 맨 뒤, 같은 값은 금액 큰 순
  const rows = sortRows(lines ? goodsOfLines(lines) : goodsOf(months), metric, sortOrder, (a, b) => b.amount - a.amount, koText);
  // 금액 비중의 분모 — 기간 전체 판매 금액 (2026-12-04)
  const totalAmount = sumBy(rows, (r) => r.amount);
  const visible = showAll ? rows : rows.slice(0, LIST_LIMIT);
  // 여러 해에 걸친 기간(연도 합계·전체 기간)이면 주문일에 연도를 붙인다 — 모든 줄을 같은 자릿수로 맞춘다
  const withYear = new Set(months.map((m) => m.slice(0, 4))).size > 1 || months.some((m) => m.slice(0, 4) !== String(new Date().getFullYear()));
  const toggle = (no: string) =>
    setOpenRows((prev) => toggledSet(prev, no));
  const header = (key: SortKey, label: string, align = 'its-num') => (
    <SortableTh sortKey={key} {...sortThProps(sort)} className={align}>
      {label}
    </SortableTh>
  );

  const content = rows.length ? (
        <>
          <table className="its-table-hover purchased-goods-table" id={lines ? 'tbSearchSales' : 'tbPurchasesGoods'}>
            <colgroup>
              <col />
              <col className="col-pg-date" />
              <col className="col-pg-num" />
              <col className="col-pg-num" />
              <col className="col-pg-amount" />
              <col className="col-pg-member" />
              <col className="col-pg-inflow" />
            </colgroup>
            <thead>
              <tr>
                <Th>제품명</Th>
                {header('latest', '최근 주문일', 'its-center')}
                {header('orders', '판매 건수')}
                {header('qty', '수량')}
                {header('amount', '금액')}
                {header('member', '회원', 'its-center')}
                <Th>유입경로</Th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => {
                const orderLines = ordersByGoods.get(row.no) ?? [];
                const open = openRows.has(row.no);
                // 주문이 1건이면 펼친 줄이 제품 줄과 같은 값이라 펼치지 않고, 결제 정보를 이름 뒤 흐린 글자로 붙인다 (2026-12-07 사용자 결정)
                const single = orderLines.length === 1 ? orderLines[0] : null;
                return (
                  <React.Fragment key={row.no}>
                    <GroupAccordionRow
                      title={row.name}
                      count={single ? <OrderSummary line={single} withYear={withYear} /> : undefined}
                      open={open && !single}
                      canOpen={orderLines.length > 1}
                      onToggle={() => toggle(row.no)}
                      toggleLabel="주문 목록"
                      plain
                    >
                      <td className="its-center pg-date">{latestOf(row) ? shortDate(latestOf(row), withYear) : <Muted>–</Muted>}</td>
                      <NumTd value={row.orders} unit="건" />
                      <NumTd value={row.qty} unit="개" />
                      <NumShareTd value={row.amount} unit="원" total={totalAmount} bold shareTitle="전체 판매 금액 중 비중" />
                      <td className="its-center">{memberOfRow(row) || <Muted>–</Muted>}</td>
                      <td className="pg-inflow">
                        {inflowText(inflow.get(row.no), row.orders) || <Muted>미수집</Muted>}
                        {/* 1건이면 펼친 줄에만 있던 유입 상세(상품 번호 등)를 여기에 */}
                        {single && recordedSource(single) && single.detail && <Muted small> {single.detail}</Muted>}
                      </td>
                    </GroupAccordionRow>
                    {open && !single &&
                      orderLines.map((line, i) => (
                        <GroupChildRow key={`${line.key}-${i}`} label={<OrderSummary line={line} withYear={withYear} />}>
                          <td className="its-center pg-date">{shortDate(line.placed, withYear)}</td>
                          {/* 판매 건수 칸 — 주문 한 줄은 1건이라 비워 둔다 (상태는 첫 칸 뱃지) */}
                          <td />
                          <NumTd value={line.qty} unit="개" />
                          {/* 주문 줄 비중은 대부분 1÷판매 건수라 뺀다 — 자리만 비워 숫자 끝을 제품 줄과 맞춤 (2026-12-07 사용자 결정) */}
                          <NumShareTd value={line.amount} unit="원" total={0} blankShare />
                          <td className="its-center">{memberOf(line) || <Muted>–</Muted>}</td>
                          <td className="pg-inflow">
                            {recordedSource(line) || <Muted>미수집</Muted>}
                            {recordedSource(line) && line.detail && <Muted small> {line.detail}</Muted>}
                          </td>
                        </GroupChildRow>
                      ))}
                  </React.Fragment>
                );
              })}
              <TotalRow>
                <td />
                <NumTd value={sumBy(rows, (r) => r.orders)} unit="건" />
                <NumTd value={sumBy(rows, (r) => r.qty)} unit="개" />
                <NumShareTd value={totalAmount} unit="원" total={totalAmount} />
                <td />
                <td />
              </TotalRow>
            </tbody>
          </table>
          <ShowMoreButton noun="제품" total={rows.length} expanded={showAll} onToggle={() => setShowAll((v) => !v)} dataBtn={lines ? 'search-sales-more' : 'purchases-goods-more'} />
          {lines ? (
            <TableFootnote
              unit="건·개·원"
              basis={`산출 근거: ${periodLabel} 결제 주문 중 제품명·제품 카테고리·유입 상세가 검색어와 일치한 주문 (견적과 같은 규칙) · 이후 취소·환불된 주문도 포함 · 금액은 할인 반영, 배송비 제외 · 판매 건수는 제품마다 센 주문 수라 합계가 KPI 판매 건수보다 클 수 있습니다 · 주문의 유입 경로는 2026.11.09부터 기록돼, 캠페인·키워드 이름으로 찾으면 제품명·카테고리에 그 이름이 있을 때만 걸립니다 · 제품을 누르면 주문별로 펼쳐집니다`}
            />
          ) : (
          <TableFootnote basis="결제완료일 기준이며 판매 건수와 마찬가지로 이후 취소·환불된 주문도 포함합니다 · 금액은 할인 반영, 배송비 제외 · 한 주문에 제품이 여러 개면 제품마다 1건으로 세므로 건수 합계는 실제 판매 건수보다 클 수 있습니다 · 개별 결제 상품은 고객별 결제 건을 묶은 값입니다 · 유입 경로는 주문 완료 화면이 주문번호와 함께 남긴 실제 기록만 표시하며, 기록을 시작한 2026.11.09 이전 주문과 기록이 남지 않은 주문은 미수집입니다 · 제품을 누르면 주문별로 펼쳐지며, 회원 등급은 관리자 로그인 때만 보입니다" />
          )}
        </>
      ) : (
        <EmptyState message={lines ? '일치하는 판매가 없습니다.' : '이 기간의 판매 제품 데이터가 없습니다.'} />
      );

  return embedded ? (
    <div className="pg-embedded">{content}</div>
  ) : (
    <Card name="purchases-goods" id="purchases-goods" tableWrap title="판매 제품" subtitle={`(${periodLabel})`}>
      {content}
    </Card>
  );
};
