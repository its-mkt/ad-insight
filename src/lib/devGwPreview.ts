import type { AccessRole } from './access';
import { GW_AUTH } from './gwAuth';

/**
 * 로컬 개발 서버 전용 '그룹웨어 계정으로 보기' (2026-12-04 사용자 요청).
 * 로컬에는 gw-auth.php·그룹웨어 쿠키가 없어 서명된 열람 토큰을 받을 수 없으므로, 관리자 로그인은 그대로 두고
 * 화면에 보이는 계정·등급만 아래 직원으로 바꾼다 — 데이터는 관리자 토큰으로 받고, 이용 기록은 그룹웨어 계정으로 쌓지 않는다.
 * 운영(cafe24) 빌드에서는 import.meta.env.DEV 가 false 라 꺼진다
 */
export const DEV_GW_PREVIEW: boolean = GW_AUTH && import.meta.env.DEV;

/** 전환하면 보일 그룹웨어 직원 (계정 관리 그룹웨어 직원 표의 실제 값) */
export const DEV_GW_PROFILE = {
  id: 'swkwon',
  name: '권순우',
  /** 화면에서만 쓰는 등급 — 매니저(full). 서버 권한 확인은 관리자 토큰으로 한다 */
  role: 'full' as AccessRole,
};

/** 새로 고침해도 전환 상태를 유지하는 키 (탭을 닫으면 관리자로 돌아온다) */
export const DEV_GW_PREVIEW_KEY = 'adi:dev-gw-preview';
