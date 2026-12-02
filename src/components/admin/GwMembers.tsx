import React, { useMemo, useState } from 'react';
import { ArrowRight, RefreshCw } from 'lucide-react';
import { Card } from '../common/Card';
import { Th } from '../common/Th';
import { Button } from '../common/Button';
import { EmptyState } from '../common/EmptyState';
import { SkelRows } from '../common/SkeletonView';
import { Notice } from '../common/Notice';
import { Avatar } from '../common/Avatar';
import { IconLabel } from '../common/IconLabel';
import { TextInput } from '../common/TextInput';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { Dropdown, type DropdownOption } from '../common/Dropdown';
import { useAuth } from '../../context/AuthContext';
import { lastAtText } from '../../utils/usageFormat';
import { loadGwMembers, setGwRole, useGwMembers, type GwMemberRow, type GwRole } from '../../hooks/useGwMembers';
import { GW_ROLE_ACCESS, GW_ROLE_ORDER, ROLE_DESC, ROLE_TIP, gwRoleLabel, gwRoleTargets } from '../../lib/permissions';

// 등급 이름·설명·고를 수 있는 순서는 lib/permissions 한곳에서 정한다
const roleDesc = (role: GwRole) => ROLE_DESC[GW_ROLE_ACCESS[role]] || '';
const ALL_OPTIONS: DropdownOption<GwRole>[] = GW_ROLE_ORDER.map((r) => ({ value: r, label: gwRoleLabel(r), title: roleDesc(r) }));
// 등급별 정렬 — 관리, 전체, 차단, 일반 순 (그 안에서는 그룹웨어 순서)
const ROLE_SORT: Record<GwRole, number> = { manager: 0, full: 1, blocked: 2, member: 3 };
/** '관리자 로그인 계정' 칸에 모으는 등급 — 원문을 보는 등급(관리·전체) */
const ELEVATED: readonly GwRole[] = ['manager', 'full'];

interface RoleChange {
  row: GwMemberRow;
  to: GwRole;
}

/**
 * 그룹웨어 직원 — 계정 관리 화면 맨 위 (cafe24 빌드 전용, 2026-12-02 사용자 결정).
 * 명단은 그룹웨어 DB 의 재직 직원이고, 등급(일반·전체·관리·차단)을 고르면 확인 창에서 한 번 더 확인한 뒤 웹앱이 바꾼다.
 * 바꿀 수 있는 등급은 gwRoleTargets (소유 모두 · 관리는 관리 아닌 직원을 일반·전체·차단 사이로 · 전체는 일반→전체·차단, 차단→일반).
 * 웹앱도 같은 규칙으로 막는다. 내 줄은 바꾸지 못한다
 */
interface GwMembersProps {
  /** managers: 관리·전체 등급 직원만 보여 주는 '관리자 로그인 계정' 칸 (검색·새로고침 없음, 등급은 위 그룹웨어 직원 표에서 바꾼다) */
  variant?: 'all' | 'managers';
}

export const GwMembers: React.FC<GwMembersProps> = ({ variant = 'all' }) => {
  const managersOnly = variant === 'managers';
  const { rows, error, busy, refreshing, checkedAt } = useGwMembers();
  const { role: myRole, user } = useAuth();
  // 그룹웨어로 들어온 직원은 'gw:아이디' — 내 줄은 바꾸지 못한다
  const myGwId = user?.id.startsWith('gw:') ? user.id.slice(3) : '';
  const [query, setQuery] = useState('');
  const [change, setChange] = useState<RoleChange | null>(null);

  const list = useMemo(() => {
    if (!rows) return null;
    const q = query.trim().toLowerCase();
    return rows
      .map((r, i) => ({ r, i }))
      .filter(({ r }) => !managersOnly || ELEVATED.includes(r.role))
      .filter(({ r }) => !q || [r.name, r.id, r.team, r.position].some((v) => v.toLowerCase().includes(q)))
      .sort((a, b) => ROLE_SORT[a.r.role] - ROLE_SORT[b.r.role] || a.i - b.i)
      .map(({ r }) => r);
  }, [rows, query, managersOnly]);
  const count = (role: GwRole) => rows?.filter((r) => r.role === role).length ?? 0;

  return (
    <Card
      name={managersOnly ? 'gw-managers' : 'gw-members'}
      title={managersOnly ? '관리자 로그인 계정' : '그룹웨어 직원'}
      subtitle={managersOnly ? (rows ? `그룹웨어 직원 중 관리 ${count('manager')} · 전체 ${count('full')} · 등급은 위 표에서 바꿉니다` : undefined) : rows ? `재직 ${rows.length}명 · 관리 ${count('manager')} · 전체 ${count('full')} · 차단 ${count('blocked')}${checkedAt ? ` · ${checkedAt} 기준` : ''}` : undefined}
      tools={
        managersOnly ? undefined : <Button size="sm" icon={RefreshCw} className={refreshing ? 'is-spinning' : undefined} disabled={refreshing} aria-busy={refreshing} data-btn="gw-members-refresh" onClick={() => void loadGwMembers()}>
          새로고침
        </Button>
      }
      tableWrap
    >
      {error && !managersOnly && <Notice tone="warn">{error}</Notice>}
      {!managersOnly && (
      <div className="gw-members-filter">
        <TextInput value={query} onChange={(e) => setQuery(e.target.value)} placeholder="이름·아이디·부서 검색" aria-label="그룹웨어 직원 검색" />
      </div>
      )}
      <table className="its-table-hover member-table gw-member-table">
        <thead>
          <tr>
            <Th className="col-gw-name">담당자</Th>
            <Th className="col-gw-id">아이디</Th>
            <Th className="col-gw-company">회사</Th>
            <Th className="col-gw-team">부서</Th>
            <Th className="col-gw-last" tip="마지막 접속|광고 인사이트를 마지막으로 연 시각 (한국 시간, 그룹웨어 로그인 기록은 12.02부터)">마지막 접속</Th>
            <Th className="col-gw-role" tip={`등급|${ROLE_TIP}`}>등급</Th>
          </tr>
        </thead>
        <tbody>
          {!list ? (
            <SkelRows rows={managersOnly ? 2 : 5} widths={['5rem', '4rem', '6rem', '5rem', '6rem', '4rem']} />
          ) : (
            list.map((r) => {
              const mine = r.id === myGwId;
              // 내 등급으로 바꿀 수 있는 등급만 고르게 한다 (지금 등급은 맨 위에 그대로 둔다)
              const targets = gwRoleTargets(myRole, r.role);
              const canEdit = !managersOnly && !mine && targets.length > 0;
              const options = ALL_OPTIONS.filter((o) => o.value === r.role || targets.includes(o.value));
              return (
                <tr key={r.id} className={r.role === 'blocked' ? 'is-blocked' : undefined}>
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
                      gwRoleLabel(r.role)
                    )}
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
      {list && list.length === 0 && !error && <EmptyState message={managersOnly ? '관리·전체 등급인 그룹웨어 직원이 없습니다. 위 그룹웨어 직원 표에서 등급을 운영자로 바꾸면 여기에 나옵니다.' : query ? '찾는 직원이 없습니다.' : '그룹웨어 직원 명단이 비어 있습니다.'} />}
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
                <span className="role-change-from">{gwRoleLabel(change.row.role)}</span>
                <ArrowRight size="1rem" aria-hidden="true" />
                <span className="role-change-to">{gwRoleLabel(change.to)}</span>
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
