import React from 'react';
import { EmptyState as ItsEmptyState, type EmptyStateProps } from '@its-mkt/its-ui';

export type { EmptyStateProps };

/** its-ui EmptyState — 기본 문구만 이 서비스 문구("취합된 데이터가 없습니다.")로 둔다 */
export const EmptyState: React.FC<EmptyStateProps> = ({ message = '취합된 데이터가 없습니다.', ...rest }) => (
  <ItsEmptyState message={message} {...rest} />
);
