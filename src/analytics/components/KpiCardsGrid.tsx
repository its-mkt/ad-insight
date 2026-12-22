import type React from 'react';
import { KpiCard, KpiSection, KpiDetailItems } from '../../components/charts/KpiCard';
import { SkelKpi } from '../../components/common/SkeletonView';
import { fmt } from '../utils/format';
import { InKpiSlot } from './KpiSlot';

/**
 * KPI 카드 한 장 — 다른 메뉴와 같은 공용 KpiCard(its-ui)로 그린다 (2026-12-03):
 *   이름(기간 포함) → 큰 값(단위) → 증감 한 줄(비교 하나) → 아래 줄 "이름 값 | 이름 값" → 누르면 관련 화면.
 *   카드 바탕은 증감 방향만 따라 옅게 물든다 (올라감 빨강 · 내려감 파랑 · 변화 없음·비교 값 없음 회색 — 지표의 좋고 나쁨과 무관).
 */
export interface KpiItem {
  /** 카드 이름 — 기간을 넣는다 (예: '11월 방문자 (진행 중)') */
  label: string;
  value: string | number;
  /** 큰 값 뒤에 붙는 단위 (명·회·건) */
  unit?: string;
  /** 값을 받는 중 — 카드 자리에 SkelKpi 자리표시 */
  loading?: boolean;
  /** 증감 — 이번 값·비교 값·비교 이름. cmpLabel 이 있으면 비교 값이 없어도 '– 전월 값 없음' 을 보여 준다 */
  cur?: number | null;
  prev?: number | null;
  cmpLabel?: string;
  /** 아래 보조 줄 — [이름, 값] 목록 */
  detail?: Array<[string, string | number]>;
  /** 카드에 마우스를 올리면 보이는 설명 */
  title?: string;
  /** 누르면 이동 — 카드 전체가 링크가 되고 오른쪽 위에 ↗ */
  link?: { href: string; title: string; onOpen: () => void };
}

export interface KpiCardsGridProps {
  items: KpiItem[];
  id?: string;
  className?: string;
  ariaLabel?: string;
}

const PENDING_WORD = ' (진행 중)';
/** 이름 끝의 "(진행 중)" — 휴대폰에서는 KpiSection 이 목록 아래에 모아 적으므로 숨길 수 있게 따로 감싼다 */
const labelNode = (label: string) =>
  label.endsWith(PENDING_WORD) ? <>{label.slice(0, -PENDING_WORD.length)}<span className="kpi-pending-word">{PENDING_WORD}</span></> : label;

/** 카드들이 가장 많이 쓰는 비교 기준 — 휴대폰 목록 아래에 한 번만 적는다 */
const commonCmpOf = (items: KpiItem[]) => {
  const labels = items.map((i) => i.cmpLabel).filter((l): l is string => !!l);
  return labels.sort((a, b) => labels.filter((l) => l === b).length - labels.filter((l) => l === a).length)[0];
};

const valueText = (item: KpiItem) => `${typeof item.value === 'number' ? fmt(item.value) : item.value}${item.unit ?? ''}`;

/** 화면별 통계 KPI 묶음 — 공용 KpiSection 안에 KpiCard 를 놓는다. 구역 이름(aria-label)은 바깥 section 에 */
export function KpiCardsGrid({ items, id, className, ariaLabel = '주요 지표' }: KpiCardsGridProps) {
  // 화면 머리말 바로 아래 KPI 자리로 옮겨 그린다 (KpiSlot)
  return (
    <InKpiSlot>
      <section aria-label={ariaLabel}>
      <KpiSection id={id} className={className || undefined} cmpLabel={commonCmpOf(items)} pending={items.some((i) => i.label.endsWith(PENDING_WORD))}>
        {items.map((item, idx) => {
          const key = item.label || idx;
          if (item.loading) return <SkelKpi key={key} />;
          const detail = item.detail?.length ? <KpiDetailItems items={item.detail} /> : undefined;
          const common = {
            value: valueText(item),
            cur: item.cur,
            prev: item.prev,
            cmpLabel: item.cmpLabel,
            detail,
          };
          if (!item.link) {
            // 링크가 아닌 카드는 설명을 이름에 붙인다 (마우스를 올리면 보인다)
            return <KpiCard key={key} {...common} label={item.title ? <span title={item.title}>{labelNode(item.label)}</span> : labelNode(item.label)} />;
          }
          const { href, title, onOpen } = item.link;
          const onClick: React.MouseEventHandler<HTMLAnchorElement> = (e) => {
            // 새 탭·창으로 여는 경우는 브라우저에 맡기고, 그냥 누르면 새로고침 없이 이동한다
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
            e.preventDefault();
            onOpen();
          };
          return <KpiCard key={key} {...common} label={labelNode(item.label)} href={href} onClick={onClick} tip={`${title}|${item.title ?? ''}`} />;
        })}
      </KpiSection>
    </section>
    </InKpiSlot>
  );
}
