/**
 * 그룹웨어 로그인 (cafe24 빌드 전용, 2026-12-02 사용자 결정) — 앱 로그인(Supabase) 대신 cafe24 그룹웨어에 로그인한 사람만 연다.
 * 같은 서버의 gw-auth.php 가 그룹웨어 서버 세션을 확인하고 서명된 열람 토큰(gw.아이디.만료.서명)을 준다.
 * 데이터 웹앱(Apps Script)이 서명을 확인해 뷰어 권한으로 데이터를 내준다 — 원문(고객 정보)·관리 화면은 its.itket.com 로그인에서만.
 */

/** cafe24 빌드인지 (vite.config.ts GW_AUTH) */
export const GW_AUTH: boolean = __GW_AUTH__;
/**
 * 그룹웨어 세션·직원 명단(gw-auth.php)을 실제로 받을 수 있는지 — cafe24 에 올린 빌드만.
 * 로컬 개발 서버도 cafe24 화면(GW_AUTH)으로 뜨지만 PHP·그룹웨어 쿠키가 없어, 관리자 로그인으로 보고 명단은 이용 기록으로 대신 채운다
 */
export const GW_LIVE: boolean = GW_AUTH && !import.meta.env.DEV;

/** 그룹웨어 로그인 화면 */
export const GW_LOGIN_URL = '/its2/login.php';

/** 그룹웨어 로그아웃 (그룹웨어 쿠키를 지우고 그룹웨어 첫 화면으로 간다) */
export const GW_LOGOUT_URL = '/its/ITS_logout.php';

export interface GwSession {
  /** 그룹웨어 아이디 (소문자) */
  id: string;
  /** 그룹웨어 이름 */
  name: string;
  /** 회사·부서·직급 (그룹웨어 직원 표, 없으면 '') */
  company: string;
  team: string;
  position: string;
  /** 토큰 만료 (유닉스 초) */
  exp: number;
  /** 웹앱에 보내는 열람 토큰 */
  token: string;
}

/** 만료 10분 전부터는 새로 받는다 */
const RENEW_BEFORE_SEC = 10 * 60;

let cached: GwSession | null = null;
let pending: Promise<GwSession | null> | null = null;

/** 그룹웨어 세션을 묻는다 — 로그인하지 않았으면 null, 서버 오류는 throw */
async function requestSession(): Promise<GwSession | null> {
  const res = await fetch(`${import.meta.env.BASE_URL}gw-auth.php`, { credentials: 'same-origin', cache: 'no-store' });
  if (res.status === 401) return null;
  if (!res.ok) throw new Error(`gw-auth ${res.status}`);
  const j = (await res.json()) as Partial<GwSession>;
  if (!j.token || !j.id || !j.exp) throw new Error('gw-auth bad response');
  return { id: j.id, name: j.name || j.id, company: j.company || '', team: j.team || '', position: j.position || '', exp: j.exp, token: j.token };
}

/** 지금 그룹웨어 세션 (토큰이 만료에 가까우면 새로 받는다) */
export function gwSession(): Promise<GwSession | null> {
  if (cached && cached.exp - Date.now() / 1000 > RENEW_BEFORE_SEC) return Promise.resolve(cached);
  pending ??= requestSession()
    .then((s) => (cached = s))
    .finally(() => {
      pending = null;
    });
  return pending;
}

/** 그룹웨어 로그인 화면으로 보낸다 (로그인 뒤 그룹웨어 첫 화면으로 가므로 다시 들어와야 한다) */
export function goGroupwareLogin(): void {
  window.location.href = GW_LOGIN_URL;
}
