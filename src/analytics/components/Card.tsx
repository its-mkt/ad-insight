import type { ReactNode } from 'react';
import { Card as BaseCard } from '../../components/common/Card';

interface CardProps {
  id?: string;
  /** its-card 뒤에 붙일 클래스 (예: 'card-shop spaced') */
  className?: string;
  /** 카드 제목(h2)의 id — 화면 읽기 프로그램이 카드 이름으로 읽는다. 보통 CardHeader 의 id 와 같다 */
  labelledBy?: string;
  children: ReactNode;
}

/**
 * 화면별 통계 카드 — 공용 Card(its-ui)를 구역(section)으로 그린다. 제목 줄은 CardHeader (화면 제목 h1 다음 단계라 h2).
 * 렌더 결과는 예전과 같다: <section class="its-card …" aria-labelledby>
 */
export function Card({ id, className, labelledBy, children }: CardProps) {
  return (
    <BaseCard as="section" id={id} className={className} aria-labelledby={labelledBy}>
      {children}
    </BaseCard>
  );
}
