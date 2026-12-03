import React from 'react';
import { ArrowRight } from 'lucide-react';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { RoleName } from '../common/RoleName';
import { setMemberRole, type MemberRole } from '../../hooks/useMembers';

/** 등급 이름 — 계정 관리 표와 같은 이름 */
export const ROLE_LABEL: Record<MemberRole, string> = { member: '뷰어', manager: '에디터' };

/** 바꾼 뒤 달라지는 것 — 창에서 한 줄로 알려 준다 */
const ROLE_EFFECT: Record<MemberRole, string> = {
  manager: '대시보드에 더해 원문 데이터·계정 관리(일반 계정 승인·거절·해제)·이용 현황·데이터 연결을 볼 수 있게 됩니다.',
  member: '대시보드만 볼 수 있게 되고, 원문 데이터·계정 관리·이용 현황·데이터 연결은 닫힙니다.',
};

export interface RoleChange {
  email: string;
  name: string;
  from: MemberRole;
  to: MemberRole;
}

interface RoleChangeModalProps {
  /** 바꾸려는 등급 — null 이면 창을 닫는다 */
  change: RoleChange | null;
  /** 닫기 (취소·완료 모두) */
  onClose: () => void;
}

/**
 * 등급 변경 확인 창 (its-ui ConfirmDialog) — 등급 선택칸에서 고르면 바로 바꾸지 않고 이 창에서 한 번 더 확인한다.
 * 결과는 setMemberRole 이 토스트로 알린다. 바꾸는 동안은 실행 버튼에 돌아가는 고리가 돌고 창이 닫히지 않는다
 */
export const RoleChangeModal: React.FC<RoleChangeModalProps> = ({ change, onClose }) => {
  if (!change) return null;
  const who = change.name ? `${change.name} 님(${change.email})` : change.email;

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="등급 바꾸기"
      description={
        <>
          {who}의 등급을 바꿉니다.
          <span className="role-change-flow" aria-label={`${ROLE_LABEL[change.from]}에서 ${ROLE_LABEL[change.to]}로`}>
            <span className="role-change-from"><RoleName label={ROLE_LABEL[change.from]} /></span>
            <ArrowRight size="1rem" aria-hidden="true" />
            <span className="role-change-to"><RoleName label={ROLE_LABEL[change.to]} /></span>
          </span>
          <span className="role-change-effect">{ROLE_EFFECT[change.to]}</span>
        </>
      }
      confirmLabel={`${ROLE_LABEL[change.to]}로 바꾸기`}
      onConfirm={() => setMemberRole(change.email, change.to)}
    />
  );
};
