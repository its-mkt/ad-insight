import type { ReactNode } from 'react';
import { NumTd, TotalRow } from '@its-mkt/its-ui';
import { Muted } from '../../components/common/Muted';
import { Th } from '../../components/common/Th';
import { fmt } from '../utils/format';
import { EmptyState } from './EmptyState';
import { TableFoot } from './TableFoot';
import { TableWrap } from './TableWrap';

const WD = ['일', '월', '화', '수', '목', '금', '토'];

export interface DailyTableColumn {
  /** 열 키 (React key) */
  key: string;
  /** 머리글 */
  label: string;
  /** 날짜 순서대로의 값 — dates 와 길이가 같다 */
  vals: number[];
  /** 값 뒤 단위 (건 등, 없으면 숫자만) */
  unit?: string;
}

interface DailyTableProps {
  /** 날짜(YYYY-MM-DD) 목록 — 표의 줄 */
  dates: string[];
  /** 숫자 열 — 일별 추이 그래프와 같은 값 */
  columns: DailyTableColumn[];
  /** 표 아래 설명 (없으면 각주 줄을 두지 않는다) */
  foot?: ReactNode;
  /** 각주 오른쪽 단위 표기 */
  footUnit?: ReactNode;
}

/** 일별 추이 그래프의 표 보기 — 날짜별 값 + 합계 줄. 오늘은 '집계 중' 으로 표시 */
export function DailyTable({ dates, columns, foot, footUnit }: DailyTableProps) {
  if (!dates.length) return <EmptyState />;

  const todayKST = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });

  return (
    <>
      <TableWrap className="daily-table">
        <table className="sticky-col">
          <thead>
            <tr>
              <Th className="th-date">날짜</Th>
              {columns.map((c) => (
                <Th key={c.key} className="num th-stat">
                  {c.label}
                </Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {dates.map((d, i) => {
              const w = new Date(`${d}T00:00:00`).getDay();
              const we = w === 0 || w === 6;
              return (
                <tr key={d}>
                  <td className={we ? 'td-date weekend' : 'td-date'}>
                    {+d.slice(5, 7)}/{+d.slice(8)} ({WD[w]})
                    {d === todayKST && <Muted small> 집계 중</Muted>}
                  </td>
                  {columns.map((c) => (
                    <NumTd key={c.key} className="td-stat" value={c.vals[i] ?? 0} unit={c.unit} />
                  ))}
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <TotalRow>
              {columns.map((c) => (
                <NumTd key={c.key} className="td-stat" bold>
                  {fmt(c.vals.reduce((a, b) => a + b, 0))}
                  {c.unit}
                </NumTd>
              ))}
            </TotalRow>
          </tfoot>
        </table>
      </TableWrap>
      {foot != null && <TableFoot unit={footUnit}>{foot}</TableFoot>}
    </>
  );
}
