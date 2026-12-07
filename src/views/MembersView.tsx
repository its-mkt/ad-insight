import React from 'react';
import { View } from '../components/common/View';
import { ViewHeader } from '../components/common/ViewHeader';
import { ViewNote } from '../components/common/Note';
import { MemberApprovals } from '../components/admin/MemberApprovals';
import { OwnerCard } from '../components/admin/OwnerCard';
import { GwMembers } from '../components/admin/GwMembers';
import { ROLE_TIP } from '../lib/permissions';
import { GW_AUTH } from '../lib/gwAuth';

const TITLE = '계정 관리';

/**
 * 계정 관리 — 계정 관리 권한(소유·관리·전체, lib/permissions)이 있을 때만 그려진다 (App 에서 막는다).
 * cafe24(그룹웨어 로그인) 화면은 그룹웨어 직원 명단·등급이 메인이다 (관리·전체 직원은 등급 필터로 본다 — 2026-12-02 따로 두던 칸을 없앰).
 * 이메일(가입) 계정은 더 받지 않아 cafe24 화면에는 두지 않는다 (2026-12-02 사용자 결정 — its.itket.com 화면에는 그대로)
 */
export const MembersView: React.FC = () =>
  GW_AUTH ? (
    <View name="members" title={TITLE} className="members-view">
      <ViewHeader title={TITLE} description="그룹웨어 직원의 광고 인사이트 등급(뷰어·매니저·에디터·차단)을 관리합니다. 회사·소속 부서·등급 필터로 골라 볼 수 있습니다." status="live" />
      <ViewNote className="role-note">※ 등급 안내{'\n'}{ROLE_TIP}</ViewNote>
      <OwnerCard />
      <GwMembers />
    </View>
  ) : (
    <View name="members" title={TITLE} className="members-view">
      <ViewHeader title={TITLE} description="광고 인사이트 가입 요청을 승인·거절하고, 승인된 계정의 등급(뷰어·에디터)과 열람 권한을 관리합니다." status="live" />
      <ViewNote className="role-note">※ 등급 안내{'\n'}{ROLE_TIP}</ViewNote>
      <OwnerCard />
      <MemberApprovals />
    </View>
  );
