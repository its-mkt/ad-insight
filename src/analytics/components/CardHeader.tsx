import type { ReactNode } from 'react';
import { Muted } from '../../components/common/Muted';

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
 * 표 카드 제목 줄(.card-head-bar) — 다른 메뉴 표 카드와 같이 카드 안쪽 여백 안에 제목 → 표
 */
export function CardHeader({ id, title, sub, actions }: CardHeaderProps) {
  return (
    <div className="card-head-bar">
      <h2 id={id}>
        {title}
        {sub != null && <Muted>{sub}</Muted>}
        {actions != null && <div className="its-card-tools">{actions}</div>}
      </h2>
    </div>
  );
}
