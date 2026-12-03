import React from 'react';
import { Ban, Briefcase, Crown, Eye, PenLine, type LucideIcon } from 'lucide-react';
import { ROLE_LABEL } from '../../lib/permissions';
import type { AccessRole } from '../../lib/access';

/** 등급별 아이콘 (2026-12-03 사용자 요청 — 마스터 왕관 · 에디터 펜 · 매니저 서류가방 · 뷰어 눈 · 차단) */
const ROLE_ICON: Partial<Record<AccessRole, LucideIcon>> = { admin: Crown, manager: PenLine, full: Briefcase, member: Eye, revoked: Ban };

/** 화면 등급 이름 → 아이콘 (승인 전·해제·퇴사 같은 상태 글자는 없음) */
const iconOfLabel = (label: string): LucideIcon | undefined => {
  const role = (Object.keys(ROLE_LABEL) as AccessRole[]).find((r) => ROLE_LABEL[r] === label);
  return role ? ROLE_ICON[role] : undefined;
};

export interface RoleNameProps {
  /** 화면 등급 이름 (ROLE_LABEL 값, 예: '마스터') — 등급이 아닌 글자는 아이콘 없이 그대로 */
  label: string;
  /** 이름 뒤에 붙는 흐린 보조 값 (예: 필터의 인원 수) */
  count?: React.ReactNode;
}

/** 등급 이름 앞에 아이콘 — 표의 등급 칸·등급 드롭다운·뱃지가 같은 모양을 쓴다 */
export const RoleName: React.FC<RoleNameProps> = ({ label, count }) => {
  const Icon = iconOfLabel(label);
  return (
    <span className="role-name">
      {Icon && <Icon size="0.875em" aria-hidden="true" className="role-name-ic" />}
      {label}
      {count != null && <span className="role-name-count">{count}</span>}
    </span>
  );
};
