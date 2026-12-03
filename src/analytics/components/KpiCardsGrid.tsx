import React from 'react';
import { KpiCard, KpiSection, KpiDetailItems } from '../../components/charts/KpiCard';
import { SkelKpi } from '../../components/common/SkeletonView';
import { fmt } from '../utils/format';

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
  /** 두 번째 보조 줄 (예: 사이트별 itket | zbyhp | cadkorea) — 같은 모양으로 detail 아래에 */
  detail2?: Array<[string, string | number]>;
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

const valueText = (item: KpiItem) => `${typeof item.value === 'number' ? fmt(item.value) : item.value}${item.unit ?? ''}`;

/** 화면별 통계 KPI 묶음 — 공용 KpiSection 안에 KpiCard 를 놓는다. 구역 이름(aria-label)은 바깥 section 에 */
export function KpiCardsGrid({ items, id, className, ariaLabel = '주요 지표' }: KpiCardsGridProps) {
  return (
    <section aria-label={ariaLabel}>
      <KpiSection id={id} className={className || undefined}>
        {items.map((item, idx) => {
          const key = item.label || idx;
          if (item.loading) return <SkelKpi key={key} />;
          const lines = [item.detail, item.detail2].filter((d): d is Array<[string, string | number]> => !!d?.length);
          // 두 줄이면 사이에 꽉 찬 폭의 빈 칸을 넣어 다음 줄로 내린다 (보조 줄 상자는 줄바꿈 flex)
          const detail = lines.length ? (
            <>
              {lines.map((d, i) => (
                <React.Fragment key={i}>
                  {i > 0 && <span className="kpi-detail-break" aria-hidden="true" />}
                  <KpiDetailItems items={d} />
                </React.Fragment>
              ))}
            </>
          ) : undefined;
          const common = {
            value: valueText(item),
            cur: item.cur,
            prev: item.prev,
            cmpLabel: item.cmpLabel,
            detail,
          };
          if (!item.link) {
            // 링크가 아닌 카드는 설명을 이름에 붙인다 (마우스를 올리면 보인다)
            return <KpiCard key={key} {...common} label={item.title ? <span title={item.title}>{item.label}</span> : item.label} />;
          }
          const { href, title, onOpen } = item.link;
          const onClick: React.MouseEventHandler<HTMLAnchorElement> = (e) => {
            // 새 탭·창으로 여는 경우는 브라우저에 맡기고, 그냥 누르면 새로고침 없이 이동한다
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
            e.preventDefault();
            onOpen();
          };
          return <KpiCard key={key} {...common} label={item.label} href={href} onClick={onClick} tip={`${title}|${item.title ?? ''}`} />;
        })}
      </KpiSection>
    </section>
  );
}
