import React from 'react';
import type { ViewId } from '../../types/dashboard';
import { VIEW_TITLES } from '../../utils/constants';
import { navigateTo, parseRoute, routePath } from '../../utils/route';
import { ButtonLink } from './Button';

/** 다른 화면으로 가는 링크의 href·onClick — 그냥 누르면 새로고침 없이 이동하고, 새 탭·창으로 여는 경우는 브라우저에 맡긴다 */
export const viewLinkProps = (to: ViewId) => {
  const href = routePath(parseRoute().site, to);
  return {
    href,
    onClick: (e: React.MouseEvent) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
      e.preventDefault();
      navigateTo(href);
      // 화면이 바뀐 뒤 새 화면의 맨 위부터 보이게 한다
      window.scrollTo({ top: 0 });
    },
  };
};

/** 카드 제목 줄의 "자세히" 링크 — 요약 카드에서 원래 화면으로 간다 (Card·TrendTable·MultiChart 의 tools) */
export const ViewLink: React.FC<{
  /** 이동할 화면 */
  to: ViewId;
}> = ({ to }) => (
  <ButtonLink variant="link" className="view-link" data-btn={`more-${to}`} aria-label={`${VIEW_TITLES[to]}에서 자세히 보기`} title={`${VIEW_TITLES[to]}에서 자세히 보기`} {...viewLinkProps(to)}>
    자세히
  </ButtonLink>
);
