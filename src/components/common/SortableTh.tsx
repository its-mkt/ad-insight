import React from 'react';
import { SortableTh as ItsSortableTh, type SortableThProps } from '@its-mkt/its-ui';
import { resolveThTip } from './Th';

/** 눌러서 정렬하는 표 머리칸 (its-ui SortableTh) — tip 이 없으면 머리글 글자로 columnTips 설명을 찾아 붙인다 */
export function SortableTh<K extends string>({ tip, children, ...rest }: SortableThProps<K>): React.ReactElement {
  return (
    <ItsSortableTh<K> {...rest} tip={resolveThTip(children, tip)}>
      {children}
    </ItsSortableTh>
  );
}
