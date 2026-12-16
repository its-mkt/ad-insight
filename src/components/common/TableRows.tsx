import React, { createContext, useContext } from 'react';
import type { EmptyStateProps } from '@its-mkt/its-ui';
import { EmptyState } from './EmptyState';
import { AccordionChevron } from './AccordionChevron';
import { fmt, pctLabel } from '../../utils/format';
import { NumTd } from '@its-mkt/its-ui';

// 숫자 칸·합계 줄은 its-ui 것을 그대로 쓴다 (클래스 .its-num · tr.its-total-row)
export { NumTd, TotalRow, type NumTdProps, type TotalRowProps } from '@its-mkt/its-ui';

/** 비중 글자 — 0.1% 미만은 '<0.1%', 값이 0 이면 ''(자리만 비움), 분모가 없으면 null */
export const shareText = (value: number | null | undefined, total: number): string | null => {
  if (value == null || !(total > 0)) return null;
  const pct = (value / total) * 100;
  if (pct === 0) return '';
  if (pct > 0 && pct < 0.1) return '<0.1%';
  return pctLabel(Math.round(pct * 10) / 10);
};

export interface NumShareTdProps {
  /** 숫자 — 천 단위 쉼표. null·undefined 면 '–' 만 */
  value?: number | null;
  /** 숫자 뒤 단위 (원·건 …) */
  unit?: string;
  /** 비중의 분모 (표 합계 또는 펼친 상위 줄 값) — 0 이하면 비중을 붙이지 않는다 */
  total: number;
  /** 굵게 */
  bold?: boolean;
  /** 비중 글자에 마우스를 올리면 보일 설명 (예: '전체 광고비 중 비중') */
  shareTitle?: string;
  /** 비중 글자 없이 자리만 비운다 — 출처가 달라 비중을 붙이지 않는 하위 줄도 숫자 끝을 위 줄과 맞춘다 (2026-12-07) */
  blankShare?: boolean;
}

/** 숫자 앞에 붙이는 흐린 비중(%) 글자만 — NumTd 를 쓰지 않는 칸(MonthRow 합계 칸 등)에 직접 넣는다. 분모가 없으면 그리지 않는다 */
export const NumShare: React.FC<{
  /** 비중을 낼 값 */
  value?: number | null;
  /** 분모 */
  total: number;
  /** 마우스를 올리면 보일 설명 */
  title?: string;
}> = ({ value, total, title }) => {
  const share = shareText(value, total);
  if (share == null) return null;
  // 0 은 '0%' 대신 빈 자리 — 폭은 남겨 위아래 숫자 끝을 맞춘다
  return (
    <small className="its-num-share" title={share ? title : undefined} aria-hidden={share ? undefined : true}>
      {share}
    </small>
  );
};

/** 흐린 비중(%) + 천 단위 숫자 + 단위 — 칸 없이 내용만 (NumShareTd 안·MonthRow 합계 칸 `total`) */
export const NumWithShare: React.FC<{
  /** 숫자 — 천 단위 쉼표 */
  value: number;
  /** 숫자 뒤 단위 (원·건 …) */
  unit?: string;
  /** 비중의 분모 */
  total: number;
  /** 비중 글자에 마우스를 올리면 보일 설명 */
  title?: string;
}> = ({ value, unit = '', total, title }) => (
  <>
    <NumShare value={value} total={total} title={title} />
    {fmt(value)}
    {unit}
  </>
);

/** 표 숫자 칸 + 앞쪽 흐린 비중(%) — 전체를 나눠 갖는 금액·건수 칸 (카테고리 효율·키워드·판매 제품 표, 2026-12-04) */
export const NumShareTd: React.FC<NumShareTdProps> = ({ value, unit = '', total, bold, shareTitle, blankShare }) => {
  if (value == null) return <NumTd value={null} bold={bold} />;
  if (blankShare) {
    return (
      <NumTd bold={bold}>
        <small className="its-num-share" aria-hidden />
        {fmt(value)}
        {unit}
      </NumTd>
    );
  }
  return (
    <NumTd bold={bold}>
      <NumWithShare value={value} unit={unit} total={total} title={shareTitle} />
    </NumTd>
  );
};

/** 이름 칸 글자 + 옆 버튼 — 이름만 말줄임되고 버튼은 늘 보인다. 버튼을 눌러도 줄은 펼쳐지지 않는다 */
const withAction = (name: React.ReactNode, action: React.ReactNode, title?: string) =>
  action ? (
    <span className="cell-action">
      <span className="cell-action-name" title={title}>{name}</span>
      <span onClick={(e) => e.stopPropagation()}>{action}</span>
    </span>
  ) : (
    name
  );
const titleOf = (label: React.ReactNode) => (typeof label === 'string' ? label : undefined);

interface TreeParentRowProps {
  label: React.ReactNode;
  /** 이름 옆 버튼 (개선 제안 등) */
  action?: React.ReactNode;
  /** 하위 항목 수 — 0 이면 펼침 화살표 없이 일반 줄로 그린다 */
  childCount?: number;
  open?: boolean;
  onToggle?: () => void;
  /** 하위 항목 수 뒤에 붙일 단위 (기본 '개') */
  countUnit?: string;
  /** 이름 옆에 하위 항목 수를 보일지 (기본 true) — 같은 수가 다른 칸에 이미 있으면 끈다 */
  showCount?: boolean;
  /** 이름·하위 항목 수 뒤에 구분선과 함께 붙는 흐린 보조 글자 (예: 기록된 화면 이름) */
  sub?: React.ReactNode;
  /** 줄에 덧붙일 클래스 (내 계정 줄 is-mine 등) */
  className?: string;
  /** 나머지 칸 */
  children: React.ReactNode;
}

/** 1차 항목 줄 — 하위 항목이 있으면 눌러서 펼친다 */
export const TreeParentRow: React.FC<TreeParentRowProps> = ({ label, action, childCount = 0, open = false, onToggle, countUnit = '개', showCount = true, sub, className, children }) => {
  const expandable = childCount > 0;
  return (
    <tr
      className={[expandable && `kw-cat-parent${open ? ' open' : ''}`, className].filter(Boolean).join(' ') || undefined}
      onClick={expandable ? onToggle : undefined}
      style={expandable ? { cursor: 'pointer' } : undefined}
    >
      <td>
        {withAction(
          <>
            {expandable && <AccordionChevron variant="tree" open={open} />}
            <b>{label}</b>
            {expandable && showCount && <span className="kw-cat-child-count">{childCount}{countUnit}</span>}
            {sub != null && <small className="tree-row-sub">{sub}</small>}
          </>,
          action,
          titleOf(label)
        )}
      </td>
      {children}
    </tr>
  );
};

/** 펼쳐진 하위 항목 줄 */
export const TreeChildRow: React.FC<{
  label: React.ReactNode;
  /** 이름 옆 버튼 (개선 제안 등) */
  action?: React.ReactNode;
  /** 이름 칸이 차지할 칸 수 — 부모 줄에 글자 칸이 여럿이면(담당자·회사·팀·이메일) 그만큼 합쳐 쓴다 */
  labelColSpan?: number;
  children: React.ReactNode;
}> = ({ label, action, labelColSpan, children }) => (
  <tr className="kw-cat-child">
    <td className="kw-cat-child-label" colSpan={labelColSpan}>{withAction(label, action, titleOf(label))}</td>
    {children}
  </tr>
);

/** "1차 > 2차" 키에서 2차 이름만 — 2차 없이 1차로만 분류된 항목은 '공통' */
export const childLabelOf = (key: string, parentKey: string): string => key.slice(parentKey.length + 3) || '공통';

/**
 * 월별 표에서 상단 기간 바로 고른 달의 열 키 — 표를 이것으로 감싸면 MonthHeadCells·MonthRow 가 그 열 칸에 month-active 를 붙여 옅은 바탕을 칠한다.
 * 연도 합계·전체 기간처럼 모든 열이 기간 안이면 넘기지 않는다 (2026-12-04 사용자 제안)
 */
export const ActiveMonthsContext = createContext<readonly string[]>([]);
const activeClass = (active: readonly string[], key: string) => (active.includes(key) ? ' month-active' : '');
/**
 * 월별 표에서 아직 진행 중인 달의 열 키 — 표를 이것으로 감싸면 그 열의 머리글·값 칸에 month-pending 을 붙여 흐리게 한다 (합계 칸은 그대로).
 * 기준은 고른 달이 아니라 오늘이 속한 달 (2026-12-07 사용자 결정, 매체 광고비 연간 추이)
 */
export const PendingMonthsContext = createContext<readonly string[]>([]);
const pendingClass = (pending: readonly string[], key: string) => (pending.includes(key) ? ' month-pending' : '');

/** 월(또는 연도) 열 머리글 한 줄 — 아직 오지 않은 기간은 future 로 흐리게 */
export const MonthHeadCells: React.FC<{
  columns: string[];
  label: (key: string) => React.ReactNode;
  isFuture?: (key: string) => boolean;
}> = ({ columns, label, isFuture }) => {
  const active = useContext(ActiveMonthsContext);
  const pending = useContext(PendingMonthsContext);
  return (
    <>
      {columns.map((mo) => (
        <th key={mo} className={`its-num${isFuture?.(mo) ? ' its-future' : ''}${activeClass(active, mo)}${pendingClass(pending, mo)}`} title={pending.includes(mo) ? '진행 중 — 수집 시점까지의 값' : undefined}>
          {label(mo)}
        </th>
      ))}
    </>
  );
};

type CellValue = number | React.ReactNode;

interface MonthRowProps {
  /** 첫 칸 글자 */
  label: React.ReactNode;
  /** 열 키(월 또는 연도) */
  columns: string[];
  /** 열마다 값 — 숫자면 천 단위 쉼표로 표시 */
  value: (key: string) => CellValue;
  /** 마지막 합계 칸 — 숫자면 쉼표로, 생략하면 합계 칸을 그리지 않는다 */
  total?: CellValue;
  /** 합계 칸을 굵게 */
  totalBold?: boolean;
  isFuture?: (key: string) => boolean;
  /** 보조 줄(전년 동월·전년비 등) — 흐린 글자 */
  sub?: boolean;
  /** 합계 줄(tr.grp) */
  grp?: boolean;
  /** 있으면 줄을 눌러 하위 줄을 펼친다 */
  onToggle?: () => void;
  /** onToggle 줄이 펼쳐진 상태 */
  open?: boolean;
  /** 펼쳐진 하위 줄 — 첫 칸을 들여 쓴다 */
  child?: boolean;
}

const cellOf = (v: CellValue) => (typeof v === 'number' ? fmt(v) : v);

/** 월별 표의 한 줄 — 라벨 + 월별 숫자 칸 + 합계 칸 */
export const MonthRow: React.FC<MonthRowProps> = ({ label, columns, value, total, totalBold, isFuture, sub, grp, onToggle, open = false, child }) => {
  const active = useContext(ActiveMonthsContext);
  const pending = useContext(PendingMonthsContext);
  return (
  <tr
    className={grp ? 'its-total-row' : onToggle ? `kw-cat-parent${open ? ' open' : ''}` : child ? 'kw-cat-child' : undefined}
    onClick={onToggle}
    style={onToggle ? { cursor: 'pointer' } : undefined}
  >
    <td className={child ? 'its-sub kw-cat-child-label' : sub ? 'its-sub' : undefined}>
      {onToggle && <AccordionChevron variant="tree" open={open} />}
      {label}
    </td>
    {columns.map((mo) => (
      <td key={mo} className={`its-num${sub ? ' its-sub' : ''}${isFuture?.(mo) ? ' its-future' : ''}${activeClass(active, mo)}${pendingClass(pending, mo)}`}>
        {cellOf(value(mo))}
      </td>
    ))}
    {total !== undefined && (
      <td className={`its-num${sub ? ' its-sub' : ''}`}>{totalBold ? <b>{cellOf(total)}</b> : cellOf(total)}</td>
    )}
  </tr>
  );
};

/** 표가 비었을 때 한 줄 — <tr><td colSpan><EmptyState/></td></tr> */
export const EmptyRow: React.FC<EmptyStateProps & {
  /** 가로로 합칠 칸 수 (표의 열 수) */
  colSpan: number;
}> = ({ colSpan, ...empty }) => (
  <tr>
    <td colSpan={colSpan}>
      <EmptyState {...empty} />
    </td>
  </tr>
);

interface ExpandableRowProps extends Omit<React.HTMLAttributes<HTMLTableRowElement>, 'onClick' | 'title'> {
  /** 펼칠 상세가 있는지 — false 면 누를 수 없는 일반 줄 */
  canOpen?: boolean;
  /** 펼쳐져 있는지 */
  open: boolean;
  /** 줄을 눌렀을 때 (canOpen 일 때만 붙는다) */
  onToggle: () => void;
  /** 줄 기본 클래스 (기본 'cr-row') — 클래스를 아예 빼려면 '' */
  rowClass?: string;
}

/**
 * 줄 전체를 눌러 아래 상세 줄을 펼치는 표 줄 (견적 목록·검색 견적·소재 목록).
 * 키보드로는 첫 칸의 `ExpandToggle` 버튼을 쓴다 — 버튼 눌림은 줄로 올라가 한 번만 처리된다
 */
export const ExpandableRow: React.FC<ExpandableRowProps> = ({ canOpen = true, open, onToggle, rowClass = 'cr-row', className, children, ...rest }) => (
  <tr
    {...rest}
    className={[rowClass, canOpen && 'can-open', open && 'open', className].filter(Boolean).join(' ') || undefined}
    title={canOpen ? (open ? '클릭하여 상세 접기' : '클릭하여 상세 펼치기') : undefined}
    onClick={canOpen ? onToggle : undefined}
  >
    {children}
  </tr>
);

interface ExpandToggleProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'type'> {
  /** 펼쳐져 있는지 (aria-expanded) */
  open: boolean;
  /** 펼쳐지는 상세 줄의 id (aria-controls) */
  controls: string;
  /** 앞에 펼침 화살표(›)를 그릴지 (기본 true) */
  chevron?: boolean;
}

/** `ExpandableRow` 첫 칸의 키보드용 펼침 버튼 — 누르면 줄의 onClick 이 처리한다 */
export const ExpandToggle: React.FC<ExpandToggleProps> = ({ open, controls, chevron = true, children, ...rest }) => (
  <button type="button" {...rest} aria-expanded={open} aria-controls={controls}>
    {chevron && <AccordionChevron open={open} />}
    {children}
  </button>
);

/** 합계 줄 이름 칸 — "합계(12개 캠페인)" (`TotalRow` 의 label 로 넘긴다) */
export const TotalCountLabel: React.FC<{
  /** 합친 항목 수 */
  count: number;
  /** 항목 이름 (예: '개 캠페인', '개 그룹') */
  unit: string;
}> = ({ count, unit }) => (
  <>
    합계<small className="grp-total-cnt">({fmt(count)}{unit})</small>
  </>
);

/** 글자 칸 — 값이 없으면 '–', 잘려도 마우스를 올리면 전체 글자가 보이게 title 을 붙인다 (회사·부서 칸 등) */
export const TextTd: React.FC<{
  /** 칸에 보일 글자 */
  value?: string | null;
  /** 칸 클래스 (폭·말줄임 등) */
  className?: string;
}> = ({ value, className }) => <td className={className} title={value || undefined}>{value || '–'}</td>;
