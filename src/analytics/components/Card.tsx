import type { ReactNode } from 'react';

interface CardProps {
  id?: string;
  /** its-card 뒤에 붙일 클래스 (예: 'card-shop spaced') */
  className?: string;
  /** 카드 제목(h2)의 id — 화면 읽기 프로그램이 카드 이름으로 읽는다. 보통 CardHeader 의 id 와 같다 */
  labelledBy?: string;
  children: ReactNode;
}

/**
 * its-ui 카드 모양(.its-card)의 section — 화면의 카드 묶음은 모두 이 부품으로 감싼다. 제목 줄은 CardHeader.
 * 배포된 its-ui 1.1.0 Card 는 div 로만 그려서(as prop 은 다음 버전), 구역(section) 의미를 지키려고 클래스만 빌려 쓴다
 */
export function Card({ id, className, labelledBy, children }: CardProps) {
  return (
    <section className={className ? `its-card ${className}` : 'its-card'} id={id} aria-labelledby={labelledBy}>
      {children}
    </section>
  );
}
