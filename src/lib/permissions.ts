import type { AccessRole } from './access';

/**
 * 등급별 권한 — 화면이 "무엇을 열어 줄지"는 모두 이 표를 본다 (2026-12-02 사용자 결정: 4단계 + 차단).
 * 화면 이름은 2026-12-03 사용자 결정으로 뷰어 · 매니저 · 에디터 · 마스터, 이름 앞 아이콘은 common/RoleName (내부 값 member · full · manager · admin 은 그대로 — 예전 이름 일반 · 전체 · 관리 · 소유).
 * 뷰어(member, 일반 직원): 대시보드와 개선 제안만(운영 · 관리의 나머지 메뉴 없음) · 매니저(full, 임원·직책자): 운영 · 관리를 보지만 표준 카테고리는 못 고치고, 직원 등급은 뷰어→매니저 승급과 뷰어 차단·해제만
 * · 에디터(manager, 마케팅팀): 마스터 넘기기·에디터 지정 외 모두 · 마스터(admin): 모두 (계정 하나)
 * 권한을 바꾸려면 이 표와 수집기 웹앱(apps-script/Code.gs 의 ROLE_PERMS_), 서버 함수(usage-gw·ai-insight)의 등급 목록을 함께 고친다.
 *
 * raw     원문 데이터 — 고객 정보, 진행 중인 달의 오늘 값, 고객사 이름 검색
 * usage   이용 현황 화면
 * members 계정 관리 화면 (직원 등급 지정·차단)
 * data    데이터 연결 화면
 * sources 견적 데이터 관리 화면
 * categories 견적 원본의 표준 카테고리 수정·저장
 * newsletter 뉴스레터 발송 성과 입력·수정·삭제 (2026-12-08 사용자 결정: 에디터 이상)
 * proposalStatus 개선 제안의 처리 상태 변경 (2026-12-16: 에디터 이상, 작성·답글은 모든 등급 — 서버 함수 proposals 의 STATUS_ROLES 와 함께 고친다)
 */
export type Permission = 'raw' | 'usage' | 'members' | 'data' | 'sources' | 'categories' | 'newsletter' | 'proposalStatus';

const ROLE_PERMISSIONS: Partial<Record<AccessRole, readonly Permission[]>> = {
  admin: ['raw', 'usage', 'members', 'data', 'sources', 'categories', 'newsletter', 'proposalStatus'],
  manager: ['raw', 'usage', 'members', 'data', 'sources', 'categories', 'newsletter', 'proposalStatus'],
  full: ['raw', 'usage', 'members', 'data', 'sources'],
  member: [],
};

/** 그 등급이 이 권한을 갖는지 */
export const can = (role: AccessRole | null, perm: Permission): boolean => !!role && !!ROLE_PERMISSIONS[role]?.includes(perm);

/** 화면에 보이는 등급 이름 */
export const ROLE_LABEL: Partial<Record<AccessRole, string>> = {
  admin: '마스터',
  manager: '에디터',
  full: '매니저',
  member: '뷰어',
  revoked: '차단',
};

/** 화면 등급 이름의 정렬 순위 — 높을수록 위. 마스터·에디터·매니저·뷰어, 그 밖(승인 전·해제·차단·퇴사·빈 값)은 0 */
export const roleLabelRank = (label: string): number => ({ [ROLE_LABEL.admin!]: 4, [ROLE_LABEL.manager!]: 3, [ROLE_LABEL.full!]: 2, [ROLE_LABEL.member!]: 1 } as Record<string, number>)[label] ?? 0;

/** 등급 한 줄 설명 (등급 옆 ⓘ) */
export const ROLE_DESC: Partial<Record<AccessRole, string>> = {
  member: '대시보드만 보기 (고객 정보 가림, 진행 중인 달은 어제까지)',
  full: '임원·직책자 — 운영 · 관리까지 보기 (표준 카테고리 수정 불가, 등급은 뷰어 승급·차단만)',
  manager: '마케팅팀 — 모든 기능 (에디터 지정과 마스터 넘기기는 불가)',
  admin: '계정 하나 — 모든 기능',
  revoked: '열람 불가',
};

/** ⓘ 설명 — 등급마다 한 줄 "뷰어: …" (2026-12-03 사용자 요청: 한 덩어리는 읽기 어려움). 말풍선 설명은 줄바꿈을 그대로 보인다 */
export const ROLE_TIP = (['member', 'full', 'manager', 'admin', 'revoked'] as const).map((r) => `${ROLE_LABEL[r]}: ${ROLE_DESC[r]}`).join('\n');

/** 설정·운영 화면 → 그 화면을 여는 권한 (사이드바 '운영 · 관리' 와 주소로 들어올 때 막기에 함께 쓴다) */
export const VIEW_PERMISSION = { data: 'data', admin: 'sources', members: 'members', usage: 'usage' } as const satisfies Record<string, Permission>;
export type PermissionViewId = keyof typeof VIEW_PERMISSION;
export const isPermissionView = (view: string): view is PermissionViewId => view in VIEW_PERMISSION;

/** 그룹웨어 직원 등급 (수집기 웹앱 gw_roles 탭의 값) — member 뷰어 · full 매니저 · manager 에디터 · blocked 차단 (화면 이름) */
export type GwRole = 'member' | 'full' | 'manager' | 'blocked';
/** 그룹웨어 등급 → 열람 권한 (웹앱 gwRoleAccess_ 와 같음) */
export const GW_ROLE_ACCESS: Record<GwRole, AccessRole> = { member: 'member', full: 'full', manager: 'manager', blocked: 'revoked' };
/** 그룹웨어 등급의 화면 이름 */
export const gwRoleLabel = (role: GwRole): string => ROLE_LABEL[GW_ROLE_ACCESS[role]] || role;
/** 계정 관리에서 고를 수 있는 순서 (등급이 낮은 것부터) */
export const GW_ROLE_ORDER: readonly GwRole[] = ['member', 'full', 'manager', 'blocked'];
/**
 * 내 등급(actor)이 직원의 등급을 from → 무엇으로 바꿀 수 있는지 (from 제외, 순서는 GW_ROLE_ORDER). 웹앱 gwRoleTargets_ 와 같은 규칙.
 * 소유: 모두 · 관리: 관리가 아닌 직원을 일반·전체·차단 사이로 · 전체: 일반→전체·차단, 차단→일반 (강등 불가) · 그 밖: 없음
 */
export function gwRoleTargets(actor: AccessRole | null, from: GwRole): GwRole[] {
  const to: readonly GwRole[] =
    actor === 'admin' ? GW_ROLE_ORDER
    : actor === 'manager' ? (from === 'manager' ? [] : ['member', 'full', 'blocked'])
    : actor === 'full' ? (from === 'member' ? ['full', 'blocked'] : from === 'blocked' ? ['member'] : [])
    : [];
  return to.filter((r) => r !== from);
}
