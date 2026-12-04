import { ExternalLink } from 'lucide-react';
import { ExtLink } from '../../components/common/ExtLink';
import { Th } from '../../components/common/Th';

interface SiteLinkProps {
  /** 열 주소 (사이트 주소 + 경로). 없으면 그리지 않는다 */
  href: string | null;
}

/**
 * '새 탭에서 페이지 열기' 작은 아이콘 버튼 (2026-12-03).
 * 줄을 누르면 URL 분석 서랍이 열리므로, 이 버튼을 누를 때는 줄 클릭으로 번지지 않게 막는다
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
      <ExternalLink size={14} aria-hidden="true" />
    </ExtLink>
  );
}

/** 표 맨 끝 '바로가기' 머리글 칸 — 줄마다 SiteLinkTd 와 짝 */
export function SiteLinkTh() {
  return <Th className="th-site-link">바로가기</Th>;
}

/** 표 맨 끝 '바로가기' 칸 — 이름 칸과 떨어진 따로 칸에 열기 버튼 (주소가 없으면 빈 칸) */
export function SiteLinkTd({ href }: SiteLinkProps) {
  return (
    <td className="td-site-link">
      <SiteLink href={href} />
    </td>
  );
}
