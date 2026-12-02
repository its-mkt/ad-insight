import type { ReactNode } from 'react';
import { Notice } from '@its-mkt/its-ui';

interface NoteProps {
  /** @deprecated its-ui Notice 는 경고 아이콘을 늘 그린다 (호환용으로 남김) */
  warning?: boolean;
  className?: string;
  children: ReactNode;
}

/** 노란 안내 상자 — its-ui Notice(tone="warn") */
export function Note({ className, children }: NoteProps) {
  return (
    <Notice tone="warn" className={className}>
      {children}
    </Notice>
  );
}
