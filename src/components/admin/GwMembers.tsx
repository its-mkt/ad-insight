import React, { useMemo, useState } from 'react';
import { ArrowRight, RefreshCw } from 'lucide-react';
import { Card } from '../common/Card';
import { SortableTh } from '../common/SortableTh';
import { useSort } from '../../hooks/useSort';
import { Button } from '../common/Button';
import { EmptyState } from '../common/EmptyState';
import { SkelRows } from '../common/SkeletonView';
import { Notice } from '../common/Notice';
import { Avatar } from '../common/Avatar';
import { IconLabel } from '../common/IconLabel';
import { TextInput } from '../common/TextInput';
import { FilterReset } from '../common/FilterReset';
import { FilterBar } from '../common/FilterBar';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { Dropdown, type DropdownOption } from '../common/Dropdown';
import { RoleName } from '../common/RoleName';
import { useAuth } from '../../context/AuthContext';
import { lastAtText } from '../../utils/usageFormat';
import { loadGwMembers, setGwRole, useGwMembers, type GwMemberRow, type GwRole } from '../../hooks/useGwMembers';
import { GW_ROLE_ACCESS, GW_ROLE_ORDER, ROLE_DESC, ROLE_TIP, gwRoleLabel, gwRoleTargets } from '../../lib/permissions';

// 등급 이름·설명·고를 수 있는 순서는 lib/permissions 한곳에서 정한다
const roleDesc = (role: GwRole) => ROLE_DESC[GW_ROLE_ACCESS[role]] || '';
const ALL_OPTIONS: DropdownOption<GwRole>[] = GW_ROLE_ORDER.map((r) => ({ value: r, label: <RoleName label={gwRoleLabel(r)} />, title: roleDesc(r) }));
// 등급별 정렬 — 관리, 전체, 차단, 일반 순 (그 안에서는 그룹웨어 순서)
const ROLE_SORT: Record<GwRole, number> = { manager: 0, full: 1, blocked: 2, member: 3 };
/** 정렬할 수 있는 칸 */
type SortKey = 'name' | 'id' | 'company' | 'team' | 'lastAt' | 'role';
/** 글자 칸 비교 — 빈 값은 방향과 상관없이 맨 뒤 */
const textOf = (r: GwMemberRow, k: SortKey): string => (k === 'role' ? '' : String(r[k] || ''));

/** 필터의 '모두' 값 */
const ALL = 'ALL';

interface RoleChange {
  row: GwMemberRow;
  to: GwRole;
}

/**
 * 그룹웨어 직원 — 계정 관리 화면 맨 위 (cafe24 빌드 전용, 2026-12-02 사용자 결정).
 * 명단은 그룹웨어 DB 의 재직 직원이고, 등급(일반·전체·관리·차단)을 고르면 확인 창에서 한 번 더 확인한 뒤 웹앱이 바꾼다.
 * 바꿀 수 있는 등급은 gwRoleTargets (소유 모두 · 관리는 관리 아닌 직원을 일반·전체·차단 사이로 · 전체는 일반→전체·차단, 차단→일반).
 * 웹앱도 같은 규칙으로 막는다. 내 줄은 바꾸지 못하고, 강조색 바탕으로 구분한다 (2026-12-03)
 */
export const GwMembers: React.FC = () => {
  const { rows, error, busy, refreshing, checkedAt } = useGwMembers();
  const { role: myRole, user } = useAuth();
  // 그룹웨어로 들어온 직원은 'gw:아이디' — 내 줄은 바꾸지 못한다
  const myGwId = user?.id.startsWith('gw:') ? user.id.slice(3) : '';
  const [query, setQuery] = useState('');
  // 머리글을 눌러 정렬 — 처음은 등급순(관리·전체·차단·일반, 같은 등급은 그룹웨어 순서)
  const { sortKey, sortOrder, toggleSort } = useSort<SortKey>('role', 'asc');
  // 회사·부서·등급 필터 (2026-12-02 사용자 요청 — 따로 두던 '관리자 로그인 계정' 칸 대신 등급 필터로 본다)
  const [company, setCompany] = useState(ALL);
  const [team, setTeam] = useState(ALL);
  const [roleFilter, setRoleFilter] = useState<GwRole | typeof ALL>(ALL);
  const filtered = company !== ALL || team !== ALL || roleFilter !== ALL;
  const resetFilters = () => { setCompany(ALL); setTeam(ALL); setRoleFilter(ALL); };
  // 고를 수 있는 회사·부서 — 명단에 있는 값만 (부서는 고른 회사 안에서)
  const companies = useMemo(() => [...new Set((rows || []).map((r) => r.company).filter(Boolean))].sort(), [rows]);
  const teams = useMemo(
    () => [...new Set((rows || []).filter((r) => company === ALL || r.company === company).map((r) => r.team).filter(Boolean))].sort(),
    [rows, company],
  );
  const [change, setChange] = useState<RoleChange | null>(null);

  const list = useMemo(() => {
    if (!rows) return null;
    const q = query.trim().toLowerCase();
    return rows
      .map((r, i) => ({ r, i }))
      .filter(({ r }) => (company === ALL || r.company === company) && (team === ALL || r.team === team) && (roleFilter === ALL || r.role === roleFilter))
      .filter(({ r }) => !q || [r.name, r.id, r.team, r.position].some((v) => v.toLowerCase().includes(q)))
      .sort((a, b) => {
        const dir = sortOrder === 'asc' ? 1 : -1;
        if (sortKey === 'role') return dir * (ROLE_SORT[a.r.role] - ROLE_SORT[b.r.role]) || a.i - b.i;
        const x = textOf(a.r, sortKey), y = textOf(b.r, sortKey);
        if (!x !== !y) return x ? -1 : 1;
        return dir * x.localeCompare(y, 'ko') || a.i - b.i;
      })
      .map(({ r }) => r);
  }, [rows, query, company, team, roleFilter, sortKey, sortOrder]);
  const count = (role: GwRole) => rows?.filter((r) => r.role === role).length ?? 0;

  return (
    <Card
      name="gw-members"
      title="그룹웨어 직원"
      subtitle={rows ? `(재직 ${rows.length}명 · ${gwRoleLabel('manager')} ${count('manager')} · ${gwRoleLabel('full')} ${count('full')} · ${gwRoleLabel('blocked')} ${count('blocked')}${checkedAt ? ` · ${checkedAt} 기준` : ''})` : undefined}
      tools={
        <Button size="sm" icon={RefreshCw} className={refreshing ? 'is-spinning' : undefined} disabled={refreshing} aria-busy={refreshing} data-btn="gw-members-refresh" onClick={() => void loadGwMembers()}>
          새로고침
        </Button>
      }
      tableWrap
    >
      {error && <Notice tone="warn">{error}</Notice>}
      <FilterBar>
        <TextInput className="filter-bar-search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="이름·아이디·부서 검색" aria-label="그룹웨어 직원 검색" />
        <Dropdown<string>
          fixedMenu
          aria-label="회사 필터"
          value={company}
          options={[{ value: ALL, label: '회사 전체' }, ...companies.map((c) => ({ value: c, label: c }))]}
          onChange={(v) => { setCompany(v); setTeam(ALL); }}
        />
        <Dropdown<string>
          fixedMenu
          aria-label="부서 필터"
          value={team}
          options={[{ value: ALL, label: '부서 전체' }, ...teams.map((t) => ({ value: t, label: t }))]}
          onChange={setTeam}
        />
        <Dropdown<GwRole | typeof ALL>
          fixedMenu
          aria-label="등급 필터"
          value={roleFilter}
          options={[{ value: ALL, label: '등급 전체' }, ...GW_ROLE_ORDER.map((r) => ({ value: r, label: <RoleName label={gwRoleLabel(r)} /> }))]}
          onChange={setRoleFilter}
        />
        {filtered && <FilterReset onClick={resetFilters} />}
      </FilterBar>
      <table className="its-table-hover member-table gw-member-table">
        <thead>
          <tr>
            <SortableTh<SortKey> sortKey="name" activeKey={sortKey} order={sortOrder} onSort={toggleSort} className="col-gw-name">담당자</SortableTh>
            <SortableTh<SortKey> sortKey="id" activeKey={sortKey} order={sortOrder} onSort={toggleSort} className="col-gw-id">아이디</SortableTh>
            <SortableTh<SortKey> sortKey="company" activeKey={sortKey} order={sortOrder} onSort={toggleSort} className="col-gw-company">회사</SortableTh>
            <SortableTh<SortKey> sortKey="team" activeKey={sortKey} order={sortOrder} onSort={toggleSort} className="col-gw-team">부서</SortableTh>
            <SortableTh<SortKey> sortKey="lastAt" activeKey={sortKey} order={sortOrder} onSort={toggleSort} className="col-gw-last" tip="마지막 접속|광고 인사이트를 마지막으로 연 시각 (한국 시간, 그룹웨어 로그인 기록은 12.02부터)">마지막 접속</SortableTh>
            <SortableTh<SortKey> sortKey="role" activeKey={sortKey} order={sortOrder} onSort={toggleSort} className="col-gw-role" tip={`등급|${ROLE_TIP}`}>등급</SortableTh>
          </tr>
        </thead>
        <tbody>
          {!list ? (
            <SkelRows rows={5} widths={['5rem', '4rem', '6rem', '5rem', '6rem', '4rem']} />
          ) : (
            list.map((r) => {
              const mine = r.id === myGwId;
              // 내 등급으로 바꿀 수 있는 등급만 고르게 한다 (지금 등급은 맨 위에 그대로 둔다)
              const targets = gwRoleTargets(myRole, r.role);
              const canEdit = !mine && targets.length > 0;
              const options = ALL_OPTIONS.filter((o) => o.value === r.role || targets.includes(o.value));
              return (
                <tr key={r.id} className={[r.role === 'blocked' && 'is-blocked', mine && 'is-mine'].filter(Boolean).join(' ') || undefined}>
                  <td title={[r.name, r.position].filter(Boolean).join(' ') || undefined}>
                    <IconLabel icon={<Avatar name={r.name || r.id} />} title={r.name || r.id} sub={r.position || undefined} />
                  </td>
                  <td title={r.id}>{r.id}</td>
                  <td title={r.company || undefined}>{r.company || '–'}</td>
                  <td title={r.team || undefined}>{r.team || '–'}</td>
                  <td className="member-at">{r.lastAt ? lastAtText(r.lastAt) : '–'}</td>
                  <td>
                    {canEdit ? (
                      <Dropdown<GwRole>
                        options={options}
                        value={r.role}
                        onChange={(to) => to !== r.role && setChange({ row: r, to })}
                        aria-label={`${r.name || r.id} 등급`}
                        disabled={busy === r.id}
                        fixedMenu
                      />
                    ) : (
                      <RoleName label={gwRoleLabel(r.role)} />
                    )}
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
      {list && list.length === 0 && !error && <EmptyState message={query || filtered ? '조건에 맞는 직원이 없습니다.' : '그룹웨어 직원 명단이 비어 있습니다.'} />}
      {change && (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setChange(null)}
          title="등급 바꾸기"
          danger={change.to === 'blocked'}
          description={
            <>
              {change.row.name || change.row.id} 님({change.row.id})의 등급을 바꿉니다.
              <span className="role-change-flow" aria-label={`${gwRoleLabel(change.row.role)}에서 ${gwRoleLabel(change.to)}(으)로`}>
                <span className="role-change-from"><RoleName label={gwRoleLabel(change.row.role)} /></span>
                <ArrowRight size="1rem" aria-hidden="true" />
                <span className="role-change-to"><RoleName label={gwRoleLabel(change.to)} /></span>
              </span>
              <span className="role-change-effect">{roleDesc(change.to)}</span>
            </>
          }
          confirmLabel={`${gwRoleLabel(change.to)} 등급으로 바꾸기`}
          onConfirm={() => setGwRole(change.row, change.to)}
        />
      )}
    </Card>
  );
};
