import React from 'react';
import { View } from '../components/common/View';
import { ViewHeader } from '../components/common/ViewHeader';
import { ViewNote } from '../components/common/Note';
import { MemberApprovals } from '../components/admin/MemberApprovals';
import { OwnerCard } from '../components/admin/OwnerCard';
import { GwMembers } from '../components/admin/GwMembers';
import { GW_AUTH } from '../lib/gwAuth';

const TITLE = '계정 관리';

/**
 * 계정 관리 — 최고 관리자·관리자에게만 그려진다 (App 에서 막는다).
 * cafe24(그룹웨어 로그인) 화면은 그룹웨어 직원 명단·등급이 메인이고, 아래 '관리자 로그인 계정' 은 그 중 운영자 등급 직원만 보여 준다.
 * 이메일(가입) 계정은 더 받지 않아 cafe24 화면에는 두지 않는다 (2026-12-02 사용자 결정 — its.itket.com 화면에는 그대로)
 */
export const MembersView: React.FC = () =>
  GW_AUTH ? (
    <View name="members" title={TITLE} className="members-view">
      <ViewHeader title={TITLE} description="그룹웨어 직원의 광고 인사이트 등급(뷰어·운영자·차단)을 관리합니다. 운영자로 지정한 직원은 아래 관리자 로그인 계정에 모아 보여 줍니다." status="live" />
      <ViewNote>
        ※ 뷰어: 그룹웨어 로그인으로 대시보드 · 운영자: 별도 로그인 없이 원문 데이터·계정 관리 · 차단: 열람 불가 · 소유자: 전체 권한
      </ViewNote>
      <OwnerCard />
      <GwMembers />
      <GwMembers variant="managers" />
    </View>
  ) : (
    <View name="members" title={TITLE} className="members-view">
      <ViewHeader title={TITLE} description="광고 인사이트 가입 요청을 승인·거절하고, 승인된 계정의 등급(뷰어·운영자)과 열람 권한을 관리합니다." status="live" />
      <ViewNote>
        ※ 뷰어: 대시보드 · 운영자: 대시보드 + 원문 데이터·계정 승인·이용 현황 · 소유자: 전체 권한
      </ViewNote>
      <OwnerCard />
      <MemberApprovals />
    </View>
  );
