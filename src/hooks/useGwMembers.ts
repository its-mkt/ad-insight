import { useEffect, useSyncExternalStore } from 'react';
import { currentAccessToken, postAuthedAction } from '../lib/access';
import { SUPABASE_URL } from '../lib/supabase';
import { showToast } from '../components/common/Toast';
import { GW_AUTH, GW_LIVE } from '../lib/gwAuth';
import { loadUsageStats } from '../lib/usage';

/**
 * 그룹웨어 직원 명단과 등급 (계정 관리, cafe24 빌드 전용 — 2026-12-02 사용자 결정).
 * 명단(이름·부서·직급)은 같은 서버의 gw-auth.php?members 가 그룹웨어 DB 에서 읽어 주고(웹앱이 관리자로 확인한 요청만),
 * 등급(일반·전체·관리·차단)은 수집기 웹앱의 gw_roles 탭, 마지막 접속은 이용 기록(서버 함수 usage-gw)에서 받는다
 */

import { gwRoleLabel, type GwRole } from '../lib/permissions';
export type { GwRole };

export interface GwMemberRow {
  /** 그룹웨어 아이디 (소문자) */
  id: string;
  name: string;
  company: string;
  team: string;
  /** 소속 본부 — 그룹웨어 부서 순서에서 이 부서 앞의 가장 가까운 '…본부' (대표이사·부사장처럼 본부 앞 부서는 '') */
  division: string;
  position: string;
  role: GwRole;
  /** 광고 인사이트 마지막 접속 (ISO, 기록이 없으면 '') */
  lastAt: string;
}

interface GwMembersState {
  rows: GwMemberRow[] | null;
  error: string;
  /** 등급을 바꾸는 중인 아이디 */
  busy: string;
  refreshing: boolean;
  checkedAt: string;
}

let state: GwMembersState = { rows: null, error: '', busy: '', refreshing: false, checkedAt: '' };
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();
const setState = (next: Partial<GwMembersState>) => {
  state = { ...state, ...next };
  listeners.forEach((fn) => fn());
};
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

const nowHm = () => new Date().toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false });

/**
 * 소속 본부를 붙인다 — gw-auth.php?members 는 그룹웨어 부서 순서(DeptPos)로 오고, 본부 다음에 그 본부의 팀이 이어진다
 * (예: 영업본부 → 영업기획/기술영업·마케팅팀·…, 기술지원본부 → 기술지원팀). 그룹웨어 직원 표에 본부 칸이 없어 순서로 정한다 (2026-12-04)
 */
export function withDivisions<T extends { team: string }>(staff: T[]): (T & { division: string })[] {
  let division = '';
  return staff.map((m) => {
    if (/본부$/.test(m.team)) division = m.team;
    return { ...m, division };
  });
}

/** 부서 이름 → 소속 본부 (직원 명단에서) — 이용 기록처럼 부서만 남은 줄에 본부를 붙일 때 */
export const divisionByTeam = (rows: readonly Pick<GwMemberRow, 'team' | 'division'>[]): Map<string, string> =>
  new Map(rows.filter((r) => r.team && r.division).map((r) => [r.team, r.division]));

/** 그룹웨어 직원 명단 (gw-auth.php?members) — 토큰은 본문으로 보낸다 (서버에 따라 Authorization 머리글이 빠질 수 있어) */
async function fetchStaff(token: string): Promise<Omit<GwMemberRow, 'role' | 'lastAt' | 'division'>[] | null> {
  const res = await fetch(`${import.meta.env.BASE_URL}gw-auth.php?members=1`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ token }).toString(),
    cache: 'no-store',
  });
  if (!res.ok) return null;
  const j = (await res.json()) as { members?: Omit<GwMemberRow, 'role' | 'lastAt' | 'division'>[] };
  return Array.isArray(j.members) ? j.members : null;
}

/** 로컬 개발 서버용 직원 목록 — 이용 현황(관리자 로그인)의 그룹웨어 계정에서 이름·회사·부서·직급·마지막 접속을 가져온다 */
async function devStaff(): Promise<(Omit<GwMemberRow, 'role' | 'lastAt' | 'division'> & { lastAt?: string })[]> {
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
  const res = await loadUsageStats('2026-12-01', today).catch(() => null);
  const accounts = res && res.ok && Array.isArray(res.stats.accounts) ? res.stats.accounts : [];
  return accounts
    .filter((a) => a.userId.startsWith('gw:'))
    .map((a) => ({ id: a.userId.slice(3), name: a.name, company: a.company, team: a.team, position: a.position, lastAt: a.lastAt }));
}

/** 그룹웨어 아이디별 마지막 접속 (usage-gw last) — 실패하면 빈 값 (명단은 그대로 보여 준다) */
async function fetchLast(token: string): Promise<Record<string, string>> {
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/usage-gw`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ action: 'last', token }),
    });
    if (!res.ok) return {};
    return ((await res.json()) as { last?: Record<string, string> }).last || {};
  } catch {
    return {};
  }
}

/** 명단·등급·마지막 접속을 다시 받는다 */
export function loadGwMembers(): Promise<void> {
  if (loading) return loading;
  loading = (async () => {
    setState({ error: '', refreshing: true });
    const token = await currentAccessToken();
    // 직원 명단(gw-auth.php)은 cafe24 에만 있다 — 로컬 개발 서버는 vite 프록시로 cafe24 명단을 받고(관리자 로그인),
    // 그것도 안 되면 이용 기록에 남은 직원(회사·부서·직급) + 등급을 정한 직원으로 대신 채운다
    let live = GW_LIVE;
    const [staff, roles, last] = await Promise.all([
      GW_LIVE
        ? fetchStaff(token).catch(() => null)
        : (GW_AUTH ? fetchStaff(token).catch(() => null) : Promise.resolve(null)).then((s) => {
            if (s && s.length) {
              live = true;
              return s;
            }
            return devStaff();
          }),
      postAuthedAction<{ roles?: { gw_id: string; role: GwRole; name?: string }[] }>('listGwRoles'),
      fetchLast(token),
    ]);
    if (!staff) {
      setState({ error: '그룹웨어 직원 명단을 불러오지 못했습니다.', rows: state.rows ?? [] });
      return;
    }
    if (roles.error) setState({ error: '직원 등급을 불러오지 못했습니다. 모두 일반으로 보입니다.' });
    const roleOf = new Map((roles.roles || []).map((r) => [r.gw_id, r.role]));
    if (!live) {
      // 이용 기록에서 채운 명단은 부서 순서가 아니라 본부를 정할 수 없다 — 비워 둔다
      const seen = new Map<string, Omit<GwMemberRow, 'role'>>(staff.map((m) => [m.id, { lastAt: '', division: '', ...m }]));
      for (const r of roles.roles || []) if (!seen.has(r.gw_id)) seen.set(r.gw_id, { id: r.gw_id, name: r.name || '', company: '', team: '', division: '', position: '', lastAt: '' });
      setState({
        rows: [...seen.values()].map((m) => ({ ...m, role: roleOf.get(m.id) || 'member', lastAt: last[m.id] || m.lastAt })),
        checkedAt: nowHm(),
      });
      return;
    }
    // 로컬 개발 서버는 usage-gw(last)가 cafe24 주소만 받아 비므로, 마지막 접속은 이용 기록(관리자 로그인)에서 채운다
    const devLast: Record<string, string> = {};
    if (!GW_LIVE && !Object.keys(last).length) for (const m of await devStaff()) if (m.lastAt) devLast[m.id] = m.lastAt;
    setState({
      rows: withDivisions(staff).map((m) => ({ ...m, role: roleOf.get(m.id) || 'member', lastAt: last[m.id] || devLast[m.id] || '' })),
      checkedAt: nowHm(),
    });
  })().finally(() => {
    loading = null;
    setState({ refreshing: false });
  });
  return loading;
}


/** 등급 바꾸기 — 바꿀 수 있는 범위는 lib/permissions 의 gwRoleTargets (웹앱도 같은 규칙으로 막는다) */
export async function setGwRole(row: Pick<GwMemberRow, 'id' | 'name'>, role: GwRole): Promise<void> {
  setState({ busy: row.id });
  const res = await postAuthedAction('setGwRole', { gw_id: row.id, role, name: row.name });
  setState({ busy: '' });
  if (res.error) {
    showToast(
      res.error === 'forbidden' ? '이 직원의 등급을 바꿀 권한이 없습니다. (매니저: 뷰어→매니저 승급과 뷰어 차단·해제만 · 에디터: 에디터 지정·해제는 마스터만)' : res.error === 'self' ? '내 등급은 바꿀 수 없습니다.' : '바꾸지 못했습니다. 잠시 뒤 다시 시도해 주세요.',
      'error'
    );
    return;
  }
  showToast(`${row.name || row.id} 님을 ${gwRoleLabel(role)} 등급으로 바꿨습니다.`);
  setState({ rows: state.rows?.map((r) => (r.id === row.id ? { ...r, role } : r)) ?? null });
}

/** 계정이 바뀌면 받아 둔 직원 명단을 버린다 (AuthContext) — 이전 계정 권한으로 받은 명단을 다음 계정이 쓰지 않게 */
export function resetGwMembers(): void {
  loading = null;
  setState({ rows: null, error: '', busy: '', refreshing: false, checkedAt: '' });
}

/** 그룹웨어 직원 명단 상태 — 처음 쓸 때 한 번 받는다 (enabled 가 false 면 받지 않는다). cafe24 밖에서는 등급을 정한 직원만 (회사·부서·직급 없이) */
export function useGwMembers(enabled = true): GwMembersState {
  const snap = useSyncExternalStore(subscribe, () => state);
  useEffect(() => {
    if (enabled && !state.rows && !loading) void loadGwMembers();
  }, [enabled]);
  return snap;
}
