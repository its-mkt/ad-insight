import type { CSSProperties, ReactNode } from 'react';
import { EmptyState as ItsEmptyState } from '@its-mkt/its-ui';

interface EmptyStateProps {
  children?: ReactNode;
  style?: CSSProperties;
}

/** 데이터가 없을 때의 안내 문구 (its-ui EmptyState) */
export function EmptyState({ children = '데이터 없음', style }: EmptyStateProps) {
  return <ItsEmptyState message={children} style={style} />;
}
