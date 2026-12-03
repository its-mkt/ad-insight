import React, { useContext, useEffect, useMemo, useState } from 'react';
import type { QuoteRawRow } from '../../types/dashboard';
import { fmt, parseCatParts, sourceColorVar } from '../../utils/format';
import { originOf, sourceLabel } from '../../utils/quoteOrigin';
import { QUOTE_SITES } from '../../utils/constants';
import { CategoryHierarchyContext } from '../../utils/categoryHierarchy';
import { useAuth } from '../../context/AuthContext';
import { useSort, type SortOrder } from '../../hooks/useSort';
import { AccordionChevron } from '../common/AccordionChevron';
import { Card } from '../common/Card';
import { useTrackCategoryFilter } from '../common/CategoryFilter';
import { Dropdown } from '../common/Dropdown';
import { FilterReset } from '../common/FilterReset';
import { EmptyState } from '../common/EmptyState';
import { Muted } from '../common/Muted';
import { Pagination } from '../common/Pagination';
import { SortableTh } from '../common/SortableTh';
import { TableFootnote } from '../common/TableFootnote';
import { SkelBar } from '../common/SkeletonView';

interface QuoteListTableProps {
  /** 선택한 기간의 접수 건 (실제 접수 날짜 그대로) */
  rows: QuoteRawRow[];
  /** 카드 제목 옆에 붙는 기간 글자 */
  periodLabel: string;
  /** 기간이 바뀌면 달라지는 값 — 바뀌면 첫 페이지로 돌아간다 */
  resetKey: string;
  /** 관리자 원본을 받는 중 — 비어 있는 상세 칸(SNO·제목·회사·작성자·연락처)을 '–' 대신 로딩으로 보여 준다 */
  detailsPending?: boolean;
  /** 다른 카드 안에 넣을 때 — 카드·제목 없이 필터·표·페이지만 그린다 (건수는 필터 줄 끝에) */
  embedded?: boolean;
  /** 표 id (기본 tbQuoteList) */
  tableId?: string;
  /** 접수일 정렬 시작 방향 (기본 asc — 어드민 원본 리스트와 같음) */
  initialOrder?: SortOrder;
  /** 있으면 줄을 눌러 상세를 펼친다 — 펼친 줄 아래에 놓을 <tr> 를 돌려준다 (colSpan 은 표 열 수) */
  renderDetail?: (row: QuoteRawRow, rowKey: string, colSpan: number) => React.ReactNode;
}

type SortKey = 'date' | 'origin' | 'sno' | 'subject' | 'company' | 'name' | 'email' | 'category' | 'source' | 'rep';

/** 한 페이지에 보여 줄 줄 수 — 고를 수 있는 값과 처음 값 */
const PAGE_SIZES = [10, 20, 50, 100, 200, 500];
const DEFAULT_PAGE_SIZE = 100;
const COL_COUNT = 10;
const ALL = '__all__';
const NO_REP = '미지정';
const NO_CAT2 = '2차 없음';
const ORIGINS = ['itket', 'zbyhp', 'cadkorea', '전화', '톡플러스', '메일'];
const catsOf = (r: QuoteRawRow) => parseCatParts(r.category || '기타');
const repOf = (r: QuoteRawRow): string => r.salesRep || NO_REP;
const sourceOf = (r: QuoteRawRow): string => sourceLabel(r.source);
/** 사이트 칸 — 어드민 원본 리스트와 같은 이름 (아이티켓·zbyhp·cadkorea), 전화문의 시트 건은 경로 */
const siteLabelOf = (r: QuoteRawRow): string => {
  const origin = originOf(r);
  return QUOTE_SITES.find((s) => s.id === origin)?.label ?? origin;
};
/** 이메일 칸 — 전화문의 시트 건은 이메일이 없어 전화번호를 보여 준다 */
const contactOf = (r: QuoteRawRow): string => r.email || r.phone || '';

const SORT_VALUE: Record<SortKey, (r: QuoteRawRow) => string> = {
  date: (r) => r.date,
  origin: siteLabelOf,
  sno: (r) => String(r.sno ?? ''),
  subject: (r) => r.subject || '',
  company: (r) => r.company || '',
  name: (r) => r.name || '',
  email: contactOf,
  category: (r) => r.category || '기타',
  source: sourceOf,
  rep: repOf,
};

/** 맨 앞에 '전체' 를 붙인 필터 목록 */
/** 기간을 바꿔 고른 값이 목록에서 빠져도 목록에 남긴다 — 빠지면 드롭다운 이름이 비어 무엇으로 걸렀는지 안 보인다 */
const keepSelected = (values: string[], selected: string): string[] =>
  selected === ALL || values.includes(selected) ? values : [...values, selected];

const optionsOf = (values: string[], allLabel: string, selected: string = ALL) => [
  { value: ALL, label: allLabel },
  ...[...new Set(keepSelected(values, selected))].map((v) => ({ value: v, label: v })),
];

/** 어드민 필터와 같은 순서 — 분류표 순서로, 분류표 밖 값은 뒤에 */
const inHierarchyOrder = (used: string[], known: string[]): string[] => [
  ...known.filter((c) => used.includes(c)),
  ...[...new Set(used)].filter((c) => !known.includes(c)),
];

/**
 * 견적 접수 목록 (읽기 전용) — 어드민 '견적 접수 원본 리스트'와 같은 열·순서·너비로 보여 준다.
 * 이 화면은 로그인 없이도 열리므로, 로그인하지 않으면 서버가 회사명·작성자·이메일·연락처를 일부 * 로 가려 내려 준다
 * (원문은 관리자에게만). 카테고리 지정은 어드민에서만 한다.
 */
export const QuoteListTable: React.FC<QuoteListTableProps> = ({
  rows,
  periodLabel,
  resetKey,
  detailsPending = false,
  embedded = false,
  tableId = 'tbQuoteList',
  initialOrder = 'asc',
  renderDetail,
}) => {
  const { isLoggedIn } = useAuth();
  const detail = (v: React.ReactNode, w: string) => v || (detailsPending ? <SkelBar width={w} /> : '–');
  const [origin, setOrigin] = useState(ALL);
  const [cat1, setCat1] = useState(ALL);
  const [cat2, setCat2] = useState(ALL);
  // 견적 목록의 카테고리 필터도 이용 현황 '카테고리별 이용'에 남긴다
  useTrackCategoryFilter(cat1 === ALL ? '' : cat1, cat2 === ALL ? '' : cat2);
  const [source, setSource] = useState(ALL);
  const [rep, setRep] = useState(ALL);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  // 사이트 분류표 (아이티켓 분류표 · 온코어 데이터의 분류) — 필터 목록 순서에 쓴다
  const hierarchy = useContext(CategoryHierarchyContext);
  // 어드민 원본 리스트와 같이 접수날짜 오름차순으로 시작한다
  const { sortKey, sortOrder, toggleSort } = useSort<SortKey>('date', initialOrder);
  // 펼친 줄 (renderDetail 이 있을 때만 쓴다)
  const [openKeys, setOpenKeys] = useState<Set<string>>(new Set());
  const toggleOpen = (key: string) =>
    setOpenKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  useEffect(() => setPage(1), [resetKey, origin, cat1, cat2, source, rep, sortKey, sortOrder, pageSize]);
  useEffect(() => setOpenKeys(new Set()), [resetKey]);

  const resetFilters = () => {
    setOrigin(ALL);
    setCat1(ALL);
    setCat2(ALL);
    setSource(ALL);
    setRep(ALL);
  };

  const filtered = useMemo(() => {
    const value = SORT_VALUE[sortKey];
    return rows
      .filter(
        (r) =>
          (origin === ALL || originOf(r) === origin) &&
          (cat1 === ALL || catsOf(r).cat1 === cat1) &&
          (cat2 === ALL || (catsOf(r).cat2 || NO_CAT2) === cat2) &&
          (source === ALL || sourceOf(r) === source) &&
          (rep === ALL || repOf(r) === rep)
      )
      .sort((a, b) => {
        const diff = value(a).localeCompare(value(b), 'ko', { numeric: true }); // SNO 는 숫자 크기로 정렬
        return sortOrder === 'asc' ? diff : -diff;
      });
  }, [rows, origin, cat1, cat2, source, rep, sortKey, sortOrder]);

  // 어드민 필터와 같은 순서 — 카테고리는 사이트 분류표 순서, 담당자는 가나다순에 미지정을 맨 뒤로
  const cat1Values = inHierarchyOrder(rows.map((r) => catsOf(r).cat1), hierarchy.map((n) => n.cat1));
  const cat2Parts = cat1 === ALL ? [] : rows.filter((r) => catsOf(r).cat1 === cat1).map((r) => catsOf(r).cat2);
  const cat2Values = [
    ...inHierarchyOrder(cat2Parts.filter(Boolean), hierarchy.find((n) => n.cat1 === cat1)?.cat2 ?? []),
    ...(cat2Parts.some((c) => !c) && cat2Parts.some(Boolean) ? [NO_CAT2] : []),
  ];
  // 1차 목록 뒤에 붙는 2차 개수 — 이 기간에 실제로 고를 수 있는 2차만 센다 ('전체'·'2차 없음' 제외). 없으면 표시하지 않는다
  // 1차 옵션마다 행 전체를 다시 훑지 않게 1차별 2차 목록을 한 번에 모아 둔다
  const cat2ByCat1 = useMemo(() => {
    const out = new Map<string, Set<string>>();
    rows.forEach((r) => {
      const { cat1: c1, cat2: c2 } = catsOf(r);
      if (!c2) return;
      const set = out.get(c1);
      if (set) set.add(c2);
      else out.set(c1, new Set([c2]));
    });
    return out;
  }, [rows]);
  const cat2CountHint = (c1: string): string | undefined => {
    const count = cat2ByCat1.get(c1)?.size ?? 0;
    return count ? `· ${count}` : undefined;
  };
  const repNames = [...new Set(rows.map(repOf))].filter((v) => v !== NO_REP).sort((a, b) => a.localeCompare(b, 'ko'));
  const repValues = rows.some((r) => !r.salesRep) ? [...repNames, NO_REP] : repNames;

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, totalPages);
  const pageRows = filtered.slice((current - 1) * pageSize, current * pageSize);
  const th = (key: SortKey, label: string) => (
    <SortableTh sortKey={key} activeKey={sortKey} order={sortOrder} onSort={toggleSort}>
      {label}
    </SortableTh>
  );

  const content = (
    <>
      <div className="ql-filters">
        <Dropdown
          fixedMenu
          aria-label="사이트 필터"
          value={origin}
          options={[
            { value: ALL, label: '사이트 전체' },
            ...[...new Set([...(rows.some((r) => originOf(r) === 'oncore') ? [] : ORIGINS), ...keepSelected(rows.map(originOf), origin)])].map((v) => ({ value: v, label: QUOTE_SITES.find((s) => s.id === v)?.label ?? v })),
          ]}
          onChange={setOrigin}
        />
        <Dropdown fixedMenu aria-label="담당자 필터" value={rep} options={optionsOf(repValues, '담당자 전체', rep)} onChange={setRep} />
        <Dropdown
          fixedMenu
          aria-label="1차 카테고리 필터"
          value={cat1}
          options={optionsOf(cat1Values, '1차 카테고리 전체', cat1).map((o) => ({ ...o, hint: cat2CountHint(o.value) }))}
          onChange={(v) => {
            setCat1(v);
            setCat2(ALL);
          }}
        />
        <Dropdown fixedMenu aria-label="2차 카테고리 필터" value={cat2} disabled={cat2Values.length === 0} options={optionsOf(cat2Values, '2차 카테고리 전체', cat2)} onChange={setCat2} />
        <Dropdown fixedMenu aria-label="유입경로 필터" value={source} options={optionsOf(rows.map(sourceOf), '유입경로 전체', source)} onChange={setSource} />
        {[origin, rep, cat1, source].some((v) => v !== ALL) && <FilterReset onClick={resetFilters} />}
        {/* 필터 줄 오른쪽 끝: (카드 없이 넣었을 때) 건수 + 한 페이지 줄 수 */}
        <div className="ql-tail">
          {embedded && <Muted small className="ql-count">{fmt(filtered.length)}건</Muted>}
          <Dropdown
            fixedMenu
            className="ql-page-size"
            aria-label="한 페이지에 보여 줄 견적 수"
            value={pageSize}
            options={PAGE_SIZES.map((n) => ({ value: n, label: `${n}개씩 보기` }))}
            onChange={setPageSize}
          />
        </div>
      </div>
      {filtered.length === 0 ? (
        <EmptyState message="조건에 맞는 견적 접수 내역이 없습니다." />
      ) : (
        <>
          <div className="its-table-wrap">
            <table className={`its-table-hover with-subject ql-table${renderDetail ? ' ql-expandable' : ''}`} id={tableId}>
              {/* 열 폭을 고정한다 — 필터·페이지에 따라 칸 너비가 달라지지 않게 */}
              <colgroup>
                <col className="ql-col-origin" />
                <col className="ql-col-sno" />
                <col className="ql-col-date" />
                <col className="ql-col-subject" />
                <col className="ql-col-company" />
                <col className="ql-col-name" />
                <col className="ql-col-email" />
                <col className="ql-col-rep" />
                <col className="ql-col-cat" />
                <col className="ql-col-source" />
              </colgroup>
              <thead>
                <tr>
                  {th('origin', '사이트')}
                  {th('sno', 'SNO')}
                  {th('date', '접수일')}
                  {th('subject', '제목 (문의 내용)')}
                  {th('company', '회사명')}
                  {th('name', '작성자')}
                  {th('email', '이메일')}
                  {th('rep', '영업담당')}
                  {th('category', '표준 카테고리')}
                  {th('source', '유입경로')}
                </tr>
              </thead>
              <tbody>
                {pageRows.map((r, i) => {
                  // 펼침 상태는 줄 고유값으로 기억한다 (페이지·정렬을 바꿔도 같은 견적이 펼친 채로 남게)
                  const key = String(r.id ?? `${r.sno ?? ''}-${r.date}-${originOf(r)}`);
                  const isOpen = !!renderDetail && openKeys.has(key);
                  return (
                    <React.Fragment key={`${key}-${i}`}>
                    <tr
                      className={renderDetail ? `cr-row can-open${isOpen ? ' open' : ''}` : undefined}
                      title={renderDetail ? (isOpen ? '클릭하여 상세 접기' : '클릭하여 상세 펼치기') : undefined}
                      onClick={renderDetail ? () => toggleOpen(key) : undefined}
                    >
                      <td className="ql-nowrap">
                        {renderDetail ? (
                          // 행 전체를 눌러 펼치고, 화살표 버튼은 키보드 조작용
                          <button
                            type="button"
                            className="ql-toggle its-icon-label"
                            aria-expanded={isOpen}
                            aria-controls={`${tableId}-detail-${key}`}
                          >
                            <AccordionChevron open={isOpen} />
                            {siteLabelOf(r)}
                          </button>
                        ) : (
                          siteLabelOf(r)
                        )}
                      </td>
                      <td className="ql-nowrap">{detail(r.sno, '2.5rem')}</td>
                      <td className="ql-nowrap">{r.date.slice(0, 10)}</td>
                      <td className="ql-subject" title={r.subject}>
                        {detail(r.subject, '70%')}
                      </td>
                      <td className="ql-nowrap" title={r.company || undefined}>{detail(r.company, '4rem')}</td>
                      <td className="ql-nowrap" title={r.name || undefined}>{detail(r.name, '3rem')}</td>
                      <td className="ql-nowrap" title={contactOf(r) || undefined}>{detail(contactOf(r), '6rem')}</td>
                      <td className="ql-nowrap" title={repOf(r)}>{repOf(r)}</td>
                      <td className="ql-nowrap" title={r.category || '기타'}>{r.category || '기타'}</td>
                      <td className="ql-nowrap" title={r.sourceDetail ? `${sourceOf(r)} - ${r.sourceDetail}` : undefined}>
                        {/* 색은 유입경로마다 달라 인라인으로 둔다 */}
                        <span style={{ color: `var(${sourceColorVar(sourceOf(r))})` }}>{sourceOf(r)}</span>
                        {r.sourceDetail && <Muted small> {r.sourceDetail}</Muted>}
                      </td>
                    </tr>
                    {isOpen && renderDetail?.(r, `${tableId}-detail-${key}`, COL_COUNT)}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          {totalPages > 1 && <Pagination page={current} totalPages={totalPages} onChange={setPage} />}
        </>
      )}
      <TableFootnote
        basis={
          isLoggedIn
            ? '읽기 전용 · 견적 원본 관리의 견적 접수 원본 리스트와 같은 데이터이며, 카테고리 지정은 견적 원본 관리에서 합니다 · 전화문의 건은 이메일 칸에 전화번호를 보여 줍니다'
            : '읽기 전용 · 개인정보 보호를 위해 회사명·작성자·이메일·연락처는 일부를 *** 로 가려 보여 주며, 로그인하면 원문을 확인할 수 있습니다'
        }
      />
    </>
  );

  return embedded ? (
    <div className="ql-embedded">{content}</div>
  ) : (
    <Card name="quote-list" id="quote-list" title="견적 접수 목록" subtitle={`(${periodLabel} · ${fmt(filtered.length)}건)`}>
      {content}
    </Card>
  );
};
