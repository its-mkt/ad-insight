import { useState } from 'react';

/** 걸러 볼 사람 한 명의 소속 정보 */
export interface OrgFields {
  name: string;
  id: string;
  company: string;
  team: string;
  /** 소속 본부 (없으면 본부 필터·검색에서 빈 값) */
  division?: string;
  position: string;
  /** 등급 (화면마다 코드 값이거나 화면 이름) */
  role: string;
}

/**
 * 표 위 사람 필터 상태 — 검색어 + 회사 → 소속 본부 → 소속 부서 연동 + 등급 ('' 는 전체). 거르기는 orgFilterOf.
 * 계정 관리 직원 표·이용 현황 계정별·부서별 표 (FilterBar)
 */
export function useOrgFilter<Role extends string = string>() {
  const [query, setQuery] = useState('');
  const [company, setCompany] = useState('');
  const [division, setDivision] = useState('');
  const [team, setTeam] = useState('');
  const [role, setRole] = useState<Role | ''>('');
  const filtered = !!(company || division || team || role);
  return {
    query,
    setQuery,
    company,
    /** 회사를 고르면 본부·부서는 다시 전체로 (목록이 회사마다 달라서) */
    setCompany: (v: string) => {
      setCompany(v);
      setDivision('');
      setTeam('');
    },
    division,
    /** 본부를 고르면 부서는 다시 전체로 (부서 목록이 본부마다 달라서) */
    setDivision: (v: string) => {
      setDivision(v);
      setTeam('');
    },
    team,
    setTeam,
    role,
    setRole,
    /** 드롭다운 필터를 하나라도 골랐는지 (검색어 제외) */
    filtered,
    /** 검색어까지 포함해 무언가 걸러 보는 중인지 */
    active: filtered || !!query.trim(),
    /** 드롭다운 필터만 풀기 */
    resetFilters: () => {
      setCompany('');
      setDivision('');
      setTeam('');
      setRole('');
    },
    /** 검색어까지 모두 풀기 */
    resetAll: () => {
      setQuery('');
      setCompany('');
      setDivision('');
      setTeam('');
      setRole('');
    },
  };
}

const uniqKo = (xs: string[]) => [...new Set(xs.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko'));

/**
 * useOrgFilter 상태로 줄을 거르고, 드롭다운에 보일 회사·본부·부서 선택지를 만든다 (선택지는 거르기 전 전체 줄에서, 본부는 고른 회사 안, 부서는 고른 회사·본부 안).
 * 검색어는 이름·아이디·소속 본부·소속 부서·직급에서 찾는다
 */
export function orgFilterOf<T>(
  rows: readonly T[],
  info: (r: T) => OrgFields,
  f: { query: string; company: string; division?: string; team: string; role: string }
): { rows: T[]; companies: string[]; divisions: string[]; teams: string[] } {
  const q = f.query.trim().toLowerCase();
  const inCompany = rows.map(info).filter((i) => !f.company || i.company === f.company);
  return {
    companies: uniqKo(rows.map((r) => info(r).company)),
    divisions: uniqKo(inCompany.map((i) => i.division ?? '')),
    teams: uniqKo(inCompany.filter((i) => !f.division || i.division === f.division).map((i) => i.team)),
    rows: rows.filter((r) => {
      const i = info(r);
      return (
        (!f.company || i.company === f.company) &&
        (!f.division || i.division === f.division) &&
        (!f.team || i.team === f.team) &&
        (!f.role || i.role === f.role) &&
        (!q || [i.name, i.id, i.division ?? '', i.team, i.position].some((v) => v.toLowerCase().includes(q)))
      );
    }),
  };
}
