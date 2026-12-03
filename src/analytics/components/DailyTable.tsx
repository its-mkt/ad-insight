import { Muted } from '../../components/common/Muted';
import { TableFootnote } from '../../components/common/TableFootnote';
import { NumTd, TotalRow } from '../../components/common/TableRows';
import { Th } from '../../components/common/Th';
import { WEEKDAY_LABELS as WD } from '../../utils/dayRange';
import { fmt } from '../utils/format';
import { EmptyState } from './EmptyState';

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
  /** 표 아래 각주의 단위 (예: '명·회·건') — unit·basis 둘 다 없으면 각주를 두지 않는다 */
  footUnit?: string;
  /** 표 아래 각주의 산출 근거 */
  footBasis?: string;
}

/**
 * 일별 추이 그래프의 표 보기 — 날짜별 값 + 합계 줄. 오늘은 '집계 중' 으로 표시.
 * 마크업은 다른 메뉴 표(TrendTable 등)와 같은 its-ui 표(.its-table-wrap · table.its-table-hover · 합계 tr.its-total-row) + TableFootnote
 */
export function DailyTable({ dates, columns, footUnit, footBasis }: DailyTableProps) {
  if (!dates.length) return <EmptyState />;

  const todayKST = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });

  return (
    <>
      <div className="its-table-wrap daily-table">
        <table className="its-table-hover">
          <thead>
            <tr>
              <Th>날짜</Th>
              {columns.map((c) => (
                <Th key={c.key} className="its-num">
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
                    <NumTd key={c.key} value={c.vals[i] ?? 0} unit={c.unit} />
                  ))}
                </tr>
              );
            })}
            <TotalRow>
              {columns.map((c) => (
                <NumTd key={c.key}>
                  {fmt(c.vals.reduce((a, b) => a + b, 0))}
                  {c.unit}
                </NumTd>
              ))}
            </TotalRow>
          </tbody>
        </table>
      </div>
      {(footUnit || footBasis) && <TableFootnote unit={footUnit} basis={footBasis} />}
    </>
  );
}
