import { supabase } from './supabase';
import type { SiteId } from '../types/dashboard';
import { appendQuery, getCfg, webAppUrl } from './webApp';
import { parseRoute } from '../utils/route';
import { prefetchJson } from './prefetch';
import { GW_AUTH, gwSession } from './gwAuth';

/**
 * 열람 권한 — 수집기 웹앱(Apps Script)이 로그인 토큰과 데이터 시트의 admins·members 명단으로 판정한다.
 * admin(소유) · manager(관리) · full(전체 — 그룹웨어 직원만) · member(일반) · pending(승인 대기) · rejected(거절) · revoked(해제) · none(가입 요청 없음)
 * · invalid(토큰 만료·오류) · guest(로그인 안 함)
 */
export type AccessRole = 'admin' | 'manager' | 'full' | 'member' | 'pending' | 'rejected' | 'revoked' | 'none' | 'invalid' | 'guest';

/** 데이터를 받을 수 있는 권한인지 */
export const canViewRole = (role: AccessRole | null): boolean => role === 'admin' || role === 'manager' || role === 'full' || role === 'member';

// 등급별로 열리는 화면·원문 여부는 lib/permissions 의 표 (can)

/** 데이터를 받다가 권한이 없다고 답하면(승인 해제 등) 보내는 알림 — AuthContext 가 권한을 다시 확인한다 */
export const ACCESS_CHANGED_EVENT = 'adi:access-changed';

/** 지금 로그인 토큰 (없으면 '') */
export async function currentAccessToken(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  // cafe24 빌드는 관리자 로그인이 없으면 그룹웨어 세션으로 받은 열람 토큰을 쓴다 (lib/gwAuth)
  if (GW_AUTH && !data.session) return (await gwSession().catch(() => null))?.token || '';
  return data.session?.access_token || '';
}

/** 웹앱 주소 뒤에 로그인 토큰을 붙인다 — 토큰이 없으면 주소 그대로 */
export const withAccessToken = (url: string, token: string): string =>
  token ? appendQuery(url, `access_token=${encodeURIComponent(token)}`) : url;

/** 로그인 토큰의 권한만 묻는다 (데이터 없이 빠르게 답한다). 확인에 실패하면 null */
export async function fetchAccessRole(token: string): Promise<AccessRole | null> {
  if (!token) return 'guest';
  try {
    const { url } = getCfg('itket');
    const res = await fetch(withAccessToken(appendQuery(url, 'whoami=1'), token));
    const j = (await res.json()) as { role?: AccessRole };
    return j.role || null;
  } catch {
    return null;
  }
}

/** 웹앱에 회원 관련 요청을 보낸다 (가입 요청·명단·승인). site 는 그 사이트 웹앱에 보낼 때만 (카테고리 수동 지정 — 사이트마다 시트가 따로다) */
export async function postMemberAction<T = Record<string, unknown>>(body: Record<string, unknown>, site: SiteId = 'itket'): Promise<T & { error?: string }> {
  const { url } = getCfg(site);
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(body) });
  return (await res.json()) as T & { error?: string };
}

/** 지금 로그인 토큰을 붙여 웹앱에 요청을 보낸다 — 요청·응답 해석이 실패하면 { error: 'network' } 로 돌려준다 */
export async function postAuthedAction<T = Record<string, unknown>>(action: string, body: Record<string, unknown> = {}): Promise<T & { error?: string }> {
  return postMemberAction<T>({ action, access_token: await currentAccessToken(), ...body }).catch(() => ({ error: 'network' }) as T & { error?: string });
}

/** 처음 접속 — 권한 확인과 함께 지금 주소 사이트의 데이터 요청을 미리 출발시킨다 (useDashboardData 의 첫 요청이 이어받는다) */
export function prefetchDashboardData(token: string): void {
  const c = getCfg(parseRoute().site);
  if (token && c.url) prefetchJson(withAccessToken(webAppUrl(c), token));
}
