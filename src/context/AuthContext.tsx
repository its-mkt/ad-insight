import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { ACCESS_CHANGED_EVENT, type AccessRole, canViewRole, postAuthedAction, postMemberAction } from '../lib/access';
import { can, type Permission } from '../lib/permissions';
import {
  DEV_ACCOUNT_ERROR,
  RATE_LIMITED_TEXT,
  SAME_PASSWORD_TEXT,
  affiliationText,
  codeErrorText,
  isRateLimited,
  missingProfileText,
  otpDigits,
  otpLengthError,
  passwordErrorText,
  passwordLengthError,
} from '../lib/authErrors';
import { DEV_ADMIN_KEY, readDevSession } from '../lib/roleCache';
import { useAccessRole } from '../hooks/useAccessRole';
import { clearCachedPayloads } from '../utils/payloadCache';
import { squareJpeg } from '../utils/image';
import { readString, removeKey, writeJSON, writeString } from '../utils/storage';
import { GW_AUTH, GW_LIVE, GW_LOGOUT_URL, goGroupwareLogin, gwSession } from '../lib/gwAuth';
import { DEV_GW_PREVIEW, DEV_GW_PROFILE, DEV_GW_PREVIEW_KEY } from '../lib/devGwPreview';
import { resetMembers } from '../hooks/useMembers';
import { resetGwMembers } from '../hooks/useGwMembers';

export interface AuthUser {
  id: string;
  email: string;
  name?: string;
  /** 회사 (가입 요청·내 계정 설정에서 정한다 — 옛 가입자는 비어 있을 수 있다) */
  company?: string;
  /** 가입 요청 때 적은 팀 (옛 가입자는 '회사·팀'을 한 칸에 적었다) */
  team?: string;
  /** 프로필 사진 주소 (Supabase Storage avatars) */
  avatarUrl?: string;
  isDevAdmin?: boolean;
}

/** 회원가입 2단계(정보 입력)에서 받는 값 — 이메일 인증을 마친 뒤 계정에 정한다 */
export interface SignUpInfo {
  name: string;
  company: string;
  team: string;
  /** 로그인에 쓸 비밀번호 */
  password: string;
}

/** 내 계정 설정에서 고치는 기본 정보 */
export interface ProfileInfo {
  name: string;
  company: string;
  team: string;
}

/** 계정 변경 결과 — error: 저장 실패 · warning: 계정에는 저장됐지만 덧붙은 작업(명단 반영 등)이 실패 */
export interface AccountResult {
  error?: string;
  warning?: string;
}

interface AuthContextType {
  user: AuthUser | null;
  /** 저장된 로그인과 열람 권한을 확인하는 중 */
  loading: boolean;
  /** 원문 데이터를 보는 등급인지 (소유·관리·전체) — 고객 정보·오늘 값 (예전부터 쓰던 이름이라 그대로 둔다) */
  isLoggedIn: boolean;
  /** 지금 등급이 이 권한을 갖는지 — 등급별 권한 표는 lib/permissions */
  can: (perm: Permission) => boolean;
  /** 최고 관리자인지 — 견적 데이터 관리 화면·계정 등급 변경·계정 삭제 */
  isSuperAdmin: boolean;
  /** 로그인했는지 (권한과 상관없이) */
  isSignedIn: boolean;
  /** 열람 권한 — 확인 전이거나 확인에 실패하면 null */
  role: AccessRole | null;
  /** 로컬 개발 서버에서 관리자 로그인을 둔 채 그룹웨어 직원으로 보는 중인지 (lib/devGwPreview) */
  devGwPreview: boolean;
  /** 로컬 미리보기를 끝내고 관리자로 돌아온다 */
  exitDevGwPreview: () => void;
  /** 데이터를 볼 수 있는지 (관리자·승인된 계정) */
  canView: boolean;
  /** 이메일로 6자리 인증번호를 보낸다 — signup 이면 처음 쓰는 이메일도 계정을 만든다(회원가입 1단계), 아니면 가입된 이메일만(비밀번호 찾기) */
  sendEmailCode: (email: string, signup?: boolean) => Promise<{ error?: string; /** 회원가입인데 이미 가입된 이메일이라 보내지 않았다 */ registered?: boolean }>;
  /** 이메일(gmail 은 아이디만)·비밀번호로 로그인한다 */
  loginWithPassword: (loginId: string, password: string) => Promise<{ error?: string }>;
  /** 회원가입 1단계 — 인증번호를 확인한다. 확인되면 로그인된 채로 2단계(정보 입력)로 넘어간다 (signupInProgress) */
  verifyEmailCode: (email: string, code: string) => Promise<{ error?: string }>;
  /** 회원가입 2단계 — 이름·소속·비밀번호를 정하고 관리자에게 열람 승인을 요청한다 */
  completeSignup: (info: SignUpInfo) => Promise<{ error?: string }>;
  /** 회원가입 도중(인증은 됐고 정보 입력 전) — 접속 화면이 승인 요청 화면으로 넘어가지 않고 가입 폼을 유지한다 */
  signupInProgress: boolean;
  /** 회원가입을 그만둔다 (인증으로 로그인된 상태도 정리) */
  cancelSignup: () => Promise<void>;
  /** 비밀번호 찾기 — 메일 인증번호를 확인한 뒤 새 비밀번호로 바꾸고 로그인한다 */
  resetPasswordWithCode: (email: string, code: string, newPassword: string) => Promise<{ error?: string }>;
  /** 로그인한 계정으로 승인을 (다시) 요청한다 — 요청 기록이 없거나 거절·해제된 경우 */
  requestAccess: (name: string, company: string, team: string) => Promise<{ error?: string }>;
  /** 내 계정 설정 — 이름·회사·팀을 바꾸고 관리자 명단(members 탭)에도 반영한다 */
  updateProfile: (info: ProfileInfo) => Promise<AccountResult>;
  /** 내 계정 설정 — 현재 비밀번호를 확인한 뒤 새 비밀번호로 바꾼다 */
  changePassword: (current: string, next: string) => Promise<AccountResult>;
  /** 내 계정 설정 — 프로필 사진을 올린다 (null 이면 지운다) */
  updateAvatar: (file: Blob | null) => Promise<AccountResult>;
  /** 열람 권한을 다시 확인한다 (승인됐는지 볼 때) */
  refreshRole: () => void;
  loginAsDevAdmin: () => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

/** 회원가입 2단계 진행 중 표시 (sessionStorage) */
const SIGNUP_STEP_KEY = 'adi_signup_step';

// 아이디만 입력하면 이 도메인을 붙여 Supabase Auth 이메일로 사용 (예전 관리자 계정 호환)
const LOGIN_EMAIL_DOMAIN = 'gmail.com';

const toLoginEmail = (loginId: string) => {
  const id = loginId.trim().toLowerCase();
  return id.includes('@') ? id : `${id}@${LOGIN_EMAIL_DOMAIN}`;
};

const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);

const toAuthUser = (sessionUser: Session['user']): AuthUser => ({
  id: sessionUser.id,
  email: sessionUser.email || '',
  name: sessionUser.user_metadata?.name || sessionUser.email?.split('@')[0],
  company: sessionUser.user_metadata?.company,
  team: sessionUser.user_metadata?.team,
  avatarUrl: sessionUser.user_metadata?.avatar_url || undefined,
});

/** 프로필 사진 저장소 (Supabase Storage, 공개 읽기 · 본인 폴더만 쓰기 — supabase/avatars.sql) */
const AVATAR_BUCKET = 'avatars';
const avatarPath = (uid: string) => `${uid}/avatar.jpg`;

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  // 로컬 개발 서버의 '그룹웨어 계정으로 전환' — 관리자 로그인은 두고 보이는 계정·등급만 바꾼다 (lib/devGwPreview)
  const [devGw, setDevGw] = useState<boolean>(() => DEV_GW_PREVIEW && readString(DEV_GW_PREVIEW_KEY, 'session') === '1');
  const setDevGwOn = (on: boolean) => {
    setDevGw(on);
    if (on) writeString(DEV_GW_PREVIEW_KEY, '1', 'session');
    else removeKey(DEV_GW_PREVIEW_KEY, 'session');
  };
  const [sessionLoading, setSessionLoading] = useState<boolean>(true);
  const [roleTick, setRoleTick] = useState(0);
  // 회원가입 도중 표시 — 2단계(정보 입력)에서 새로 고침해도 이어서 하도록 이 탭(sessionStorage)에 남긴다
  const [signupInProgress, setSignupInProgressState] = useState<boolean>(() => readString(SIGNUP_STEP_KEY, 'session') === '1');
  const setSignupInProgress = useCallback((on: boolean) => {
    setSignupInProgressState(on);
    // 저장하지 못하면 새로 고침 때 승인 요청 화면으로 간다
    if (on) writeString(SIGNUP_STEP_KEY, '1', 'session');
    else removeKey(SIGNUP_STEP_KEY, 'session');
  }, []);
  const refreshRole = useCallback(() => setRoleTick((n) => n + 1), []);

  useEffect(() => {
    // 예전 방식(코드 내장 비밀번호)으로 운영에 남은 로컬 세션 제거
    if (!import.meta.env.DEV) removeKey(DEV_ADMIN_KEY);

    // cafe24 빌드 — 앱 로그인 없이 그룹웨어 로그인으로 연다. 그룹웨어에 로그인하지 않았으면 그룹웨어 로그인 화면으로 보낸다
    // 관리자는 화면 안의 관리자 로그인(기존 계정)으로 들어오면 그 계정 등급으로 본다
    if (GW_AUTH) {
      // redirect: 처음 열 때만 그룹웨어 로그인으로 보낸다. 관리자에서 그룹웨어 계정으로 전환할 때는 이 화면에 머문다 (2026-12-03 사용자 결정)
      const applyGroupware = (redirect = true) =>
        gwSession()
          .then((s) => {
            // 로컬 개발 서버는 그룹웨어가 없으니 그룹웨어 로그인으로 보내지 않고 관리자 로그인 화면에 둔다
            if (!s) return GW_LIVE && redirect ? goGroupwareLogin() : setSessionLoading(false);
            setUser({ id: `gw:${s.id}`, email: s.id, name: s.name });
            setSessionLoading(false);
          })
          // 확인 자체가 실패하면(서버 오류) 비로그인으로 두어 오류 안내가 보이게 한다
          .catch(() => setSessionLoading(false));
      supabase.auth
        .getSession()
        .then(({ data: { session } }) => {
          if (!session?.user) return applyGroupware();
          setUser(toAuthUser(session.user));
          setSessionLoading(false);
        })
        .catch(() => applyGroupware());
      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((event, session) => {
        if (session?.user) setUser(toAuthUser(session.user));
        else if (event === 'SIGNED_OUT') void applyGroupware(false);
      });
      window.addEventListener(ACCESS_CHANGED_EVENT, refreshRole);
      return () => {
        subscription.unsubscribe();
        window.removeEventListener(ACCESS_CHANGED_EVENT, refreshRole);
      };
    }

    // 1. Supabase Auth 세션 확인
    supabase.auth
      .getSession()
      .then(({ data: { session } }) => {
        setUser(session?.user ? toAuthUser(session.user) : readDevSession<AuthUser>());
      })
      // 세션 확인이 실패해도 로딩에 멈춰 있지 않게 비로그인으로 넘긴다
      .catch(() => setUser(readDevSession<AuthUser>()))
      .finally(() => setSessionLoading(false));

    // 2. Supabase Auth 상태 변화 리스너
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      // 로그아웃·세션 만료면 남은 가입 도중 표시를 지운다 (비로그인에게 2단계 폼이 보이지 않게)
      if (event === 'SIGNED_OUT') setSignupInProgress(false);
      setUser(session?.user ? toAuthUser(session.user) : readDevSession<AuthUser>());
      setSessionLoading(false);
    });

    // 데이터를 받다가 권한이 없다는 답을 받으면 다시 확인한다
    window.addEventListener(ACCESS_CHANGED_EVENT, refreshRole);
    return () => {
      subscription.unsubscribe();
      window.removeEventListener(ACCESS_CHANGED_EVENT, refreshRole);
    };
  }, [refreshRole, setSignupInProgress]);

  // 3. 계정이 바뀌거나 다시 확인을 요청하면 열람 권한을 웹앱에 묻는다 (기억한 권한이 있으면 바로 열고 뒤에서 다시 확인 — useAccessRole)
  const userKey = user ? `${user.id}|${user.isDevAdmin ? 'dev' : ''}` : '';
  const { role, roleLoading } = useAccessRole(sessionLoading, userKey, roleTick);
  // 계정이 바뀌면(로그아웃·다른 계정 로그인·그룹웨어 계정 전환) 모듈에 받아 둔 명단을 버린다 — 처음 정해질 때는 그대로
  const namedUserKey = useRef<string | null>(null);
  useEffect(() => {
    if (sessionLoading) return;
    if (namedUserKey.current !== null && namedUserKey.current !== userKey) {
      resetMembers();
      resetGwMembers();
    }
    namedUserKey.current = userKey;
  }, [sessionLoading, userKey]);

  // 로그인한 계정이 볼 권한이 없다고 확인되면(승인 대기·거절·해제 등) 이 브라우저에 남은 지난 응답도 지운다.
  // 로그아웃(guest)은 지우지 않는다 — 같은 계정이 다시 로그인하면 그 응답으로 바로 그린다 (계정별 저장, utils/payloadCache)
  const canView = canViewRole(role);
  useEffect(() => {
    if (!roleLoading && role && role !== 'guest' && !canView) void clearCachedPayloads();
  }, [roleLoading, role, canView]);

  const sendEmailCode = async (email: string, signup = false): Promise<{ error?: string; registered?: boolean }> => {
    const mail = toLoginEmail(email);
    if (!isEmail(mail)) return { error: '이메일 주소를 확인해 주세요.' };
    // 회원가입이면 인증번호를 보내기 전에 이미 가입된 이메일인지 본다 — 확인이 안 되면(함수 없음·네트워크) 막지 않고 보낸다
    if (signup) {
      const reg = await supabase.rpc('email_registered', { p_email: mail });
      if (reg.error) console.error('Check registered error:', reg.error.message);
      else if (reg.data === true) {
        // 로그인 계정이 남아 있어도 관리자가 명단에서 삭제한 이메일이면 다시 가입할 수 있다 (웹앱이 명단을 확인).
        // 웹앱 확인이 안 되면(옛 버전·네트워크) 지금처럼 가입된 이메일로 안내한다
        const st = await postMemberAction<{ listed?: boolean }>({ action: 'signupStatus', email: mail }).catch(() => null);
        if (!st || st.error || st.listed !== false) return { error: '이미 가입된 이메일입니다. 로그인하거나 비밀번호를 찾아 주세요.', registered: true };
      }
    }
    const { error } = await supabase.auth.signInWithOtp({
      email: mail,
      options: { shouldCreateUser: signup, emailRedirectTo: window.location.origin + import.meta.env.BASE_URL },
    });
    if (error) {
      console.error('Send code error:', error.message);
      return { error: codeErrorText(error.message) };
    }
    return {};
  };

  const loginWithPassword = async (loginId: string, password: string): Promise<{ error?: string }> => {
    if (!loginId.trim() || !password) return { error: '이메일과 비밀번호를 입력해 주세요.' };
    const { error } = await supabase.auth.signInWithPassword({ email: toLoginEmail(loginId), password });
    if (error) {
      console.error('Login error:', error.message);
      if (isRateLimited(error.message)) return { error: RATE_LIMITED_TEXT };
      return { error: '이메일 또는 비밀번호가 맞지 않습니다. 잊으셨으면 "비밀번호를 잊으셨나요?"에서 새로 정해 주세요.' };
    }
    return {};
  };

  const verifyEmailCode = async (email: string, code: string): Promise<{ error?: string }> => {
    const token = otpDigits(code);
    const short = otpLengthError(token);
    if (short) return { error: short };
    // 인증되면 곧바로 로그인 상태가 되므로, 그 전에 '가입 도중'으로 표시해 접속 화면이 가입 폼을 그대로 두게 한다
    setSignupInProgress(true);
    const { data, error } = await supabase.auth.verifyOtp({ email: toLoginEmail(email), token, type: 'email' });
    if (error || !data.session) {
      setSignupInProgress(false);
      console.error('Verify code error:', error?.message);
      return { error: codeErrorText(error?.message || 'invalid') };
    }
    return {};
  };

  const completeSignup = async ({ name, company, team, password }: SignUpInfo): Promise<{ error?: string }> => {
    const missing = missingProfileText(name, company, team, '담당자');
    if (missing) return { error: missing };
    if (!password) return { error: '비밀번호를 입력해 주세요.' };
    const shortPw = passwordLengthError(password);
    if (shortPw) return { error: shortPw };
    // 인증으로 로그인된 세션에 비밀번호·이름·소속을 정한다 — 다음부터 비밀번호로 로그인한다
    const pw = await supabase.auth.updateUser({ password, data: { name: name.trim(), company: company.trim(), team: team.trim() } });
    if (pw.error) {
      console.error('Set password error:', pw.error.message);
      return { error: passwordErrorText(pw.error.message) };
    }
    // 인증된 로그인 토큰으로 열람 승인을 요청한다 — 웹앱이 토큰의 이메일로 명단에 올린다
    const req = await postAuthedAction('requestAccess', { email: pw.data.user?.email, name: name.trim(), team: affiliationText(company, team) });
    if (req.error) return { error: req.error === 'too_many' ? '요청이 많아 잠시 막혔습니다. 한 시간 뒤 다시 시도해 주세요.' : '열람 요청을 보내지 못했습니다. 잠시 뒤 다시 시도해 주세요.' };
    setSignupInProgress(false);
    refreshRole();
    return {};
  };

  const cancelSignup = async () => {
    setSignupInProgress(false);
    await supabase.auth.signOut();
  };

  const resetPasswordWithCode = async (email: string, code: string, newPassword: string): Promise<{ error?: string }> => {
    const token = otpDigits(code);
    const invalid = otpLengthError(token) || passwordLengthError(newPassword, true);
    if (invalid) return { error: invalid };
    const { data, error } = await supabase.auth.verifyOtp({ email: toLoginEmail(email), token, type: 'email' });
    if (error || !data.session) {
      console.error('Verify code error:', error?.message);
      return { error: codeErrorText(error?.message || 'invalid') };
    }
    const pw = await supabase.auth.updateUser({ password: newPassword });
    if (pw.error) {
      console.error('Reset password error:', pw.error.message);
      return { error: passwordErrorText(pw.error.message) + ' (로그인은 됐습니다)' };
    }
    return {};
  };

  const requestAccess = async (name: string, company: string, team: string): Promise<{ error?: string }> => {
    const missing = missingProfileText(name, company, team, '담당자');
    if (!user?.email || missing) return { error: missing || '로그인 정보를 확인하지 못했습니다. 다시 로그인해 주세요.' };
    const req = await postAuthedAction('requestAccess', { email: user.email, name: name.trim(), team: affiliationText(company, team) });
    if (req.error) return { error: '승인 요청을 보내지 못했습니다. 잠시 뒤 다시 시도해 주세요.' };
    refreshRole();
    return {};
  };

  const updateProfile = async ({ name, company, team }: ProfileInfo): Promise<AccountResult> => {
    if (!user) return { error: '로그인이 필요합니다.' };
    if (user.isDevAdmin) return { error: DEV_ACCOUNT_ERROR };
    const next = { name: name.trim().slice(0, 40), company: company.trim().slice(0, 40), team: team.trim().slice(0, 40) };
    const missing = missingProfileText(next.name, next.company, next.team, '담당자');
    if (missing) return { error: missing };
    const res = await supabase.auth.updateUser({ data: next });
    if (res.error) {
      console.error('Update profile error:', res.error.message);
      return { error: '저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요.' };
    }
    // 관리자가 보는 명단에도 같은 이름·소속을 적는다 — 실패해도 계정에는 저장돼 있다
    const sync = await postAuthedAction('updateProfile', { name: next.name, team: affiliationText(next.company, next.team) });
    if (sync.error) {
      console.warn('Profile sync error:', sync.error);
      return { warning: '계정에는 저장됐지만 관리자 명단에는 아직 반영되지 않았습니다. 잠시 뒤 한 번 더 저장해 주세요.' };
    }
    return {};
  };

  const changePassword = async (current: string, next: string): Promise<AccountResult> => {
    if (!user?.email) return { error: '로그인이 필요합니다.' };
    if (user.isDevAdmin) return { error: DEV_ACCOUNT_ERROR };
    if (!current) return { error: '현재 비밀번호를 입력해 주세요.' };
    const shortPw = passwordLengthError(next, true);
    if (shortPw) return { error: shortPw };
    if (current === next) return { error: SAME_PASSWORD_TEXT };
    // 자리를 비운 사이 남이 바꾸지 못하게 현재 비밀번호를 먼저 확인한다 (같은 계정으로 다시 로그인)
    const check = await supabase.auth.signInWithPassword({ email: user.email, password: current });
    if (check.error) {
      console.error('Check password error:', check.error.message);
      if (isRateLimited(check.error.message)) return { error: RATE_LIMITED_TEXT };
      return { error: '현재 비밀번호가 맞지 않습니다. 잊으셨으면 로그아웃한 뒤 "비밀번호를 잊으셨나요?"에서 새로 정해 주세요.' };
    }
    const pw = await supabase.auth.updateUser({ password: next });
    if (pw.error) {
      console.error('Change password error:', pw.error.message);
      return { error: passwordErrorText(pw.error.message) };
    }
    return {};
  };

  const updateAvatar = async (file: Blob | null): Promise<AccountResult> => {
    if (!user) return { error: '로그인이 필요합니다.' };
    if (user.isDevAdmin) return { error: DEV_ACCOUNT_ERROR };
    const bucket = supabase.storage.from(AVATAR_BUCKET);
    const path = avatarPath(user.id);
    if (!file) {
      const rm = await bucket.remove([path]);
      if (rm.error) console.warn('Remove avatar error:', rm.error.message); // 파일이 이미 없어도 계정에서는 지운다
      const res = await supabase.auth.updateUser({ data: { avatar_url: null } });
      return res.error ? { error: '사진을 지우지 못했습니다. 잠시 뒤 다시 시도해 주세요.' } : {};
    }
    let blob: Blob;
    try {
      blob = await squareJpeg(file);
    } catch {
      return { error: '사진을 읽지 못했습니다. JPG·PNG 같은 사진 파일을 골라 주세요.' };
    }
    const up = await bucket.upload(path, blob, { upsert: true, contentType: 'image/jpeg', cacheControl: '3600' });
    if (up.error) {
      console.error('Upload avatar error:', up.error.message);
      if (/bucket not found/i.test(up.error.message)) return { error: '프로필 사진 저장소가 아직 준비되지 않았습니다. 관리자에게 문의해 주세요.' };
      return { error: '사진을 올리지 못했습니다. 잠시 뒤 다시 시도해 주세요.' };
    }
    // 같은 주소에 덮어쓰므로 바뀐 사진이 바로 보이게 버전을 붙인다
    const url = `${bucket.getPublicUrl(path).data.publicUrl}?v=${Date.now()}`;
    const res = await supabase.auth.updateUser({ data: { avatar_url: url } });
    return res.error ? { error: '사진을 저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요.' } : {};
  };

  const loginAsDevAdmin = () => {
    const devUser: AuthUser = {
      id: 'dev_admin_local',
      email: 'admin@itket.com',
      name: '관리자 (Admin)',
      isDevAdmin: true,
    };
    writeJSON(DEV_ADMIN_KEY, devUser);
    setUser(devUser);
  };

  const logout = async () => {
    // 로컬 미리보기 — 관리자의 '그룹웨어 계정으로 전환'은 로그아웃 대신 직원으로 바꿔 보기. 미리보기 중의 '로그아웃'은 미리보기를 끝내고 실제로 로그아웃
    if (DEV_GW_PREVIEW && user && !user.id.startsWith('gw:')) {
      if (!devGw) {
        setDevGwOn(true);
        return;
      }
      setDevGwOn(false);
    }
    // cafe24 빌드 — 그룹웨어 열람이면 그룹웨어에서 로그아웃, 관리자 로그인이면 관리자만 로그아웃하고 그룹웨어 열람으로 돌아간다
    if (GW_AUTH && user?.id.startsWith('gw:')) {
      window.location.href = GW_LOGOUT_URL;
      return;
    }
    setSignupInProgress(false);
    removeKey(DEV_ADMIN_KEY);
    // cafe24 빌드의 '그룹웨어 계정으로 전환' — 관리자만 로그아웃하고 이 화면에서 그룹웨어 계정(직원 등급)으로 바로 이어 본다.
    // 그룹웨어 세션을 먼저 받아 두어 비로그인 화면을 거치지 않는다. 세션이 없으면(로컬 개발 서버 등) 이 화면의 로그인 안내에 머문다
    if (GW_AUTH) {
      const gw = await gwSession().catch(() => null);
      await supabase.auth.signOut();
      setUser(gw ? { id: `gw:${gw.id}`, email: gw.id, name: gw.name } : null);
      return;
    }
    // 기억한 권한(12시간)과 저장한 응답은 남긴다 — 같은 계정이 다시 로그인하면 권한 확인·데이터를 기다리지 않고 바로 연다 (2026-11-19 사용자 결정: 공용 PC 없음).
    // 둘 다 계정별이라 다른 계정이 로그인하면 쓰지 않고, 웹앱이 뒤에서 다시 확인해 권한이 없으면 잠그고 지운다
    await supabase.auth.signOut();
    setUser(null);
  };

  // 로컬 미리보기 중에는 보이는 계정·등급만 그룹웨어 직원으로 (관리자 로그인이 있을 때만)
  const previewing = DEV_GW_PREVIEW && devGw && !!user && !user.id.startsWith('gw:');
  const shownUser: AuthUser | null = previewing ? { id: `gw:${DEV_GW_PROFILE.id}`, email: DEV_GW_PROFILE.id, name: DEV_GW_PROFILE.name } : user;
  const shownRole: AccessRole | null = previewing && role && canView ? DEV_GW_PROFILE.role : role;

  return (
    <AuthContext.Provider
      value={{
        user: shownUser,
        loading: sessionLoading || roleLoading,
        isLoggedIn: can(shownRole, 'raw'),
        can: (perm: Permission) => can(shownRole, perm),
        isSuperAdmin: shownRole === 'admin',
        isSignedIn: !!shownUser,
        role: shownRole,
        devGwPreview: previewing,
        exitDevGwPreview: () => setDevGwOn(false),
        canView,
        sendEmailCode,
        loginWithPassword,
        verifyEmailCode,
        completeSignup,
        signupInProgress: signupInProgress && !!user,
        cancelSignup,
        resetPasswordWithCode,
        requestAccess,
        updateProfile,
        changePassword,
        updateAvatar,
        refreshRole,
        loginAsDevAdmin,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextType {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
