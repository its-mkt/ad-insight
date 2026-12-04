import type { ReactNode } from 'react';
import { Card as BaseCard } from '../../components/common/Card';

interface CardProps {
  id?: string;
  /** its-card 뒤에 붙일 클래스 (예: 'card-shop spaced') */
  className?: string;
  /** 카드 제목의 id — 화면 읽기 프로그램이 카드 이름으로 읽는다 (제목이 있으면 제목 h3 의 id 로도 쓴다) */
  labelledBy?: string;
  /** 카드 제목 (공용 Card 제목 h3) */
  title?: ReactNode;
  /** 제목 옆 흐린 보조 글자 */
  sub?: ReactNode;
  /** 제목 줄 오른쪽 끝 도구 (세그먼트·그래프/표 전환 등) */
  tools?: ReactNode;
  children: ReactNode;
}

/**
 * 화면별 통계 카드 — 공용 Card(its-ui)를 구역(section)으로 그린다. 제목·보조 글자·도구는 공용 Card 제목 줄 그대로.
 * <section class="its-card …" aria-labelledby>
 */
export function Card({ id, className, labelledBy, title, sub, tools, children }: CardProps) {
  return (
    <BaseCard as="section" id={id} className={className} aria-labelledby={labelledBy} title={title} titleId={title != null ? labelledBy : undefined} subtitle={sub} tools={tools}>
      {children}
    </BaseCard>
  );
}
