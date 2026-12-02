import type { ReactNode } from 'react';
import { StatusBadge } from '@its-mkt/its-ui';

interface TagProps {
  tone?: 'default' | 'warn' | 'ok';
  children: ReactNode;
}

/** 상태 표시용 작은 뱃지 — its-ui StatusBadge (default 는 중립 회색) */
export function Tag({ tone = 'default', children }: TagProps) {
  return (
    <StatusBadge level={tone === 'default' ? 'neutral' : tone} size="sm">
      {children}
    </StatusBadge>
  );
}
