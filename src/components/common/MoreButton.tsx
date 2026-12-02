import { ShowMoreButton as ItsShowMoreButton, type ShowMoreButtonProps } from '@its-mkt/its-ui';

export { MoreButton, LIST_LIMIT, type MoreButtonProps, type ShowMoreButtonProps } from '@its-mkt/its-ui';

/** 목록 아래 '○○ 더보기 (+N개 · 전체 M개)' — its-ui ShowMoreButton, 낱말 기본값만 '카테고리' */
export function ShowMoreButton({ noun = '카테고리', ...rest }: ShowMoreButtonProps) {
  return <ItsShowMoreButton noun={noun} {...rest} />;
}
