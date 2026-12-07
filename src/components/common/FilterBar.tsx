import React from 'react';
import { TextInput } from './TextInput';
import { Dropdown } from './Dropdown';
import { FilterReset } from './FilterReset';
import { RoleName } from './RoleName';

export interface FilterBarProps {
  /** 검색칸(TextInput, className="filter-bar-search")·드롭다운·FilterReset 을 차례로 넣는다 */
  children: React.ReactNode;
  /** 이 화면에만 필요한 덮어쓰기 클래스 */
  className?: string;
  /** 줄 오른쪽 끝에 붙일 도구 (페이지당 개수 등) — 좁아서 줄이 바뀌면 다음 줄 오른쪽 */
  end?: React.ReactNode;
}

/** 표 위 필터 한 줄 — 검색칸 + 드롭다운 필터 + 초기화 버튼 (좁으면 다음 줄로). 계정 관리 직원 표·이용 현황 계정별 표·견적 데이터 관리 */
export const FilterBar: React.FC<FilterBarProps> = ({ children, className, end }) => (
  <div className={className ? `filter-bar ${className}` : 'filter-bar'}>
    {children}
    {end != null && <div className="filter-bar-end">{end}</div>}
  </div>
);

/** OrgFilterBar 가 그리는 필터 값과 바꾸는 함수 ('' = 전체) — useOrgFilter() 의 반환값을 그대로 넘기면 된다 */
export interface OrgFilterValue<R extends string> {
  query: string;
  setQuery: (v: string) => void;
  company: string;
  setCompany: (v: string) => void;
  division: string;
  setDivision: (v: string) => void;
  team: string;
  setTeam: (v: string) => void;
  role: R | '';
  setRole: (v: R | '') => void;
}

export interface OrgFilterBarProps<R extends string> {
  /** 검색어·회사·부서·등급 값 (useOrgFilter) */
  filter: OrgFilterValue<R>;
  /** 회사 선택지 (orgFilterOf 의 companies) */
  companies: string[];
  /** 소속 본부 선택지 — 고른 회사 안의 본부 (orgFilterOf 의 divisions). 비어 있으면 본부 드롭다운을 그리지 않는다 */
  divisions?: string[];
  /** 소속 부서 선택지 — 고른 회사·본부 안의 부서 (orgFilterOf 의 teams) */
  teams: string[];
  /** 등급 선택지 순서 */
  roles: readonly R[];
  /** 등급 값 → 화면 이름 (RoleName 에 넘김) */
  roleLabel: (role: R) => string;
  /** 검색칸 aria-label */
  searchLabel: string;
  /** 초기화 버튼을 보일지 */
  showReset: boolean;
  /** 초기화 버튼을 눌렀을 때 (화면마다 검색어까지 풀지 정한다) */
  onReset: () => void;
}

/** 사람 표 위 필터 한 줄 — 검색칸 + 회사·소속 본부·소속 부서·등급 드롭다운 + 초기화. 계정 관리 직원 표·이용 현황 계정별·부서별 표 */
export function OrgFilterBar<R extends string>({ filter, companies, divisions = [], teams, roles, roleLabel, searchLabel, showReset, onReset }: OrgFilterBarProps<R>) {
  return (
    <FilterBar>
      <TextInput className="filter-bar-search" value={filter.query} onChange={(e) => filter.setQuery(e.target.value)} placeholder="이름·아이디·소속 검색" aria-label={searchLabel} />
      <Dropdown<string>
        fixedMenu
        aria-label="회사 필터"
        value={filter.company}
        options={[{ value: '', label: '회사 전체' }, ...companies.map((c) => ({ value: c, label: c }))]}
        onChange={filter.setCompany}
      />
      {divisions.length > 0 && (
        <Dropdown<string>
          fixedMenu
          aria-label="소속 본부 필터"
          value={filter.division}
          options={[{ value: '', label: '소속 본부 전체' }, ...divisions.map((d) => ({ value: d, label: d }))]}
          onChange={filter.setDivision}
        />
      )}
      <Dropdown<string>
        fixedMenu
        aria-label="소속 부서 필터"
        value={filter.team}
        options={[{ value: '', label: '소속 부서 전체' }, ...teams.map((t) => ({ value: t, label: t }))]}
        onChange={filter.setTeam}
      />
      <Dropdown<R | ''>
        fixedMenu
        aria-label="등급 필터"
        value={filter.role}
        options={[{ value: '', label: '등급 전체' }, ...roles.map((r) => ({ value: r, label: <RoleName label={roleLabel(r)} /> }))]}
        onChange={filter.setRole}
      />
      {showReset && <FilterReset onClick={onReset} />}
    </FilterBar>
  );
}
