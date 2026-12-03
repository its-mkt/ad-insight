import { useCallback, useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import { useGwMembers } from './useGwMembers';
import { useMembers } from './useMembers';

/**
 * 저장 기록에 남은 사람(그룹웨어 아이디·로그인 이메일·이름)을 직원 이름으로 바꾸는 함수.
 * 명단은 계정 관리와 같은 그룹웨어 직원 명단 + 가입 계정 명단 + 지금 로그인한 사람을 쓴다 (명단은 볼 수 있는 등급만 받는다).
 * 명단에서 못 찾으면 이메일은 @ 앞부분, 그 밖의 값(예전부터 이름으로 저장된 값 등)은 그대로 둔다.
 */
export function useStaffName(): (by: string | undefined) => string {
  const { can, user } = useAuth();
  const enabled = can('members');
  const gw = useGwMembers(enabled);
  const members = useMembers(enabled);
  const names = useMemo(() => {
    const m = new Map<string, string>();
    (members.rows || []).forEach((r) => r.name && m.set(r.email.toLowerCase(), r.name));
    (gw.rows || []).forEach((r) => r.name && m.set(r.id.toLowerCase(), r.name));
    // 소유자 계정은 명단에 이름이 없다 — 지금 로그인한 사람은 자기 이름으로 찾는다
    if (user?.email && user.name && !m.has(user.email.toLowerCase())) m.set(user.email.toLowerCase(), user.name);
    return m;
  }, [gw.rows, members.rows, user?.email, user?.name]);
  return useCallback(
    (by) => {
      const v = (by || '').trim();
      if (!v) return '';
      const key = v.toLowerCase();
      return names.get(key) || names.get(key.split('@')[0]) || (v.includes('@') ? v.split('@')[0] : v);
    },
    [names],
  );
}
