import React from 'react';
import { Th as ItsTh, ThLabel, type ThProps } from '@its-mkt/its-ui';
import { colTip } from '../../utils/columnTips';

export { ThLabel };

/** 머리글 설명 — 직접 준 tip, 없으면 머리글 글자로 columnTips 에서 찾은 설명 */
export const resolveThTip = (children: React.ReactNode, tip?: string): string | undefined =>
  tip ?? (typeof children === 'string' ? colTip(children) : undefined);

/** 정렬 없는 표 머리칸 (its-ui Th) — tip 이 없으면 머리글 글자로 columnTips 설명을 찾아 붙인다 */
export const Th: React.FC<ThProps> = ({ tip, children, ...rest }) => (
  <ItsTh {...rest} tip={resolveThTip(children, tip)}>
    {children}
  </ItsTh>
);
