import type { ReactNode } from 'react';

interface CardHeaderProps {
  /** 제목 id (카드 section의 aria-labelledby 대상) */
  id?: string;
  title: ReactNode;
  sub?: ReactNode;
  /** 오른쪽 영역 (세그먼트 컨트롤 등) */
  actions?: ReactNode;
}

/**
 * 표 카드 상단 제목 바 — its-ui Card 제목과 같은 구성(흐린 보조 글자 · 오른쪽 끝 도구 .its-card-tools). 화면 제목(h1) 다음 단계라 h2 로 둔다.
 * 표가 카드 가장자리까지 닿는 카드라 제목 줄만 여백·아래 선을 둔다(.card-head-bar)
 */
export function CardHeader({ id, title, sub, actions }: CardHeaderProps) {
  return (
    <div className="card-head-bar">
      <h2 id={id}>
        {title}
        {sub != null && <span className="its-muted">{sub}</span>}
        {actions != null && <div className="its-card-tools">{actions}</div>}
      </h2>
    </div>
  );
}
