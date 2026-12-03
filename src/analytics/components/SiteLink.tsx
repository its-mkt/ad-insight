import { ExternalLink } from 'lucide-react';
import { ExtLink } from '../../components/common/ExtLink';

interface SiteLinkProps {
  /** 열 주소 (사이트 주소 + 경로). 없으면 그리지 않는다 */
  href: string | null;
}

/**
 * 표 줄의 이름 옆 '새 탭에서 페이지 열기' 작은 아이콘 (2026-12-03).
 * 줄을 누르면 URL 분석 서랍이 열리므로, 이 아이콘을 누를 때는 줄 클릭으로 번지지 않게 막는다
 */
export function SiteLink({ href }: SiteLinkProps) {
  if (!href) return null;
  return (
    <ExtLink
      href={href}
      className="site-link"
      title="새 탭에서 페이지 열기"
      aria-label="새 탭에서 페이지 열기"
      onClick={(e) => e.stopPropagation()}
    >
      <ExternalLink size={12} aria-hidden="true" />
    </ExtLink>
  );
}
