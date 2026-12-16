import React from 'react';
import { RankBars, type RankBarsColumn, type RankBarsItem } from '@its-mkt/its-ui';
import type { SourceShareItem } from '../../types/dashboard';
import { pctLabel, sourceTone } from '../../utils/format';

interface SourceBarChartProps {
  id: string;
  items: SourceShareItem[];
  emptyMessage?: string;
  /** 비교 기간 이름(예: '전월'). 주면 항목의 prevV 와 비교한 점유율 증감(%p)을 보여 준다 */
  compareLabel?: string;
  /** 기준 기간 이름(예: '11월'). 막대 툴팁 제목에 붙는다 */
  curLabel?: string;
  /** 주면 매체 이름이 버튼이 되어, 누르면 그 매체 이름을 넘긴다 (검색 결과로 이동 등) */
  onSelect?: (source: string) => void;
  /** 이름 열의 머리글 */
  nameLabel?: string;
  /** 매체 이름으로 정한 색 대신 항목의 색(c)을 쓴다 — 유입 매체가 아닌 목록용 */
  itemColors?: boolean;
  /** 주면 이 순위까지만 색을 쓰고 나머지는 회색으로 둔다 */
  colorTop?: number;
  /** 건수 열의 머리글 */
  countLabel?: string;
  /** 건수 단위 (기본 건) — 방문처럼 회로 세는 값 */
  countUnit?: string;
}

/**
 * 유입 매체 비중 — 순위형 가로 막대 (its-ui RankBars, 매체가 많아 도넛·누적 막대보다 순위·값이 잘 읽힌다).
 * 막대 길이는 점유율, 비교 모드는 점유율 차이(%p)를 증감으로 보인다 (기간 길이와 무관해 진행 중인 달에도 공정하다)
 */
export const SourceBarChart: React.FC<SourceBarChartProps> = ({
  id,
  items,
  emptyMessage = '유입경로 수집 데이터가 없습니다.',
  compareLabel,
  curLabel,
  onSelect,
  nameLabel = '매체',
  itemColors = false,
  colorTop,
  countLabel = '건수',
  countUnit = '건',
}) => {
  const countText = (n: number) => `${n.toLocaleString('ko-KR')}${countUnit}`;
  const compare = !!compareLabel;
  const byKey = new Map(items.map((s) => [s.k, s]));
  // 0건 항목은 숨긴다 (건수가 있으면 건수로) — 비교 모드에서 비교 기간에만 값이 있는 항목은 줄어든 걸 보이도록 남긴다
  const shown = items.filter((s) => (s.count ?? s.v) > 0 || (compare && (s.prevCount ?? s.prevV ?? 0) > 0));
  const rows: RankBarsItem[] = shown.map((s) => ({
    key: s.k,
    value: s.v,
    prev: compare ? (s.prevV ?? 0) : undefined,
    color: itemColors ? `var(${s.c})` : sourceTone(s.k).bar,
    sub: s.count != null ? `(${countText(s.count)})` : undefined,
    // 비교 기간에 없던 매체(0건)는 점유율만 둔다
    prevSub: (s.prevCount ?? 0) > 0 ? `(${countText(s.prevCount ?? 0)})` : undefined,
  }));
  const columns: RankBarsColumn[] | undefined = compare
    ? undefined
    : [
        { label: countLabel, width: countUnit === '건' ? '2.25rem' : '4rem', render: (it) => (byKey.get(it.key)?.count != null ? countText(byKey.get(it.key)!.count!) : '') },
        { label: '점유율', render: (it) => pctLabel(it.value), strong: true },
      ];
  return (
    <RankBars
      id={id}
      items={rows}
      compare={compare}
      curLabel={curLabel}
      prevLabel={compareLabel}
      nameLabel={nameLabel}
      barLabel="점유율"
      format={pctLabel}
      max={100}
      delta={(it) => (byKey.get(it.key)?.prevV != null ? Math.round((it.value - (it.prev ?? 0)) * 10) / 10 : null)}
      deltaUnit="%p"
      columns={columns}
      dots
      colorTop={colorTop}
      onSelect={onSelect}
      selectTitle={(k) => `${k} 검색 결과 보기`}
      emptyMessage={emptyMessage}
    />
  );
};
