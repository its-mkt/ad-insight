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

const ROLE_LABEL: Record<GwRole, string> = { member: '뷰어', manager: '운영자', blocked: '차단' };
const ROLE_EFFECT: Record<GwRole, string> = {
  member: '그룹웨어 로그인으로 대시보드를 봅니다 (고객 정보는 가림, 진행 중인 달은 어제까지).',
  manager: '별도 로그인 없이 원문 데이터(고객 정보 포함)·계정 관리·데이터 연결까지 씁니다.',
  blocked: '그룹웨어에 로그인해 있어도 광고 인사이트를 열 수 없습니다.',
};
const ALL_OPTIONS: DropdownOption<GwRole>[] = [
  { value: 'member', label: ROLE_LABEL.member, title: '대시보드만' },
  { value: 'manager', label: ROLE_LABEL.manager, title: '대시보드 + 원문 데이터·계정 관리·데이터 연결' },
  { value: 'blocked', label: ROLE_LABEL.blocked, title: '열람 불가' },
];
// 등급별 정렬 — 운영자, 차단, 뷰어 순 (그 안에서는 그룹웨어 순서)
const ROLE_ORDER: Record<GwRole, number> = { manager: 0, blocked: 1, member: 2 };

interface RoleChange {
  row: GwMemberRow;
  to: GwRole;
}

/**
 * 그룹웨어 직원 — 계정 관리 화면 맨 위 (cafe24 빌드 전용, 2026-12-02 사용자 결정).
 * 명단은 그룹웨어 DB 의 재직 직원이고, 등급(뷰어·운영자·차단)을 고르면 확인 창에서 한 번 더 확인한 뒤 웹앱이 바꾼다.
 * 운영자 지정·해제는 소유자만, 운영자는 뷰어의 차단·차단 풀기만 한다 (웹앱도 같은 규칙으로 막는다). 내 줄은 바꾸지 못한다
 */
interface GwMembersProps {
  /** managers: 운영자 등급 직원만 보여 주는 '관리자 로그인 계정' 칸 (검색·새로고침 없음, 등급은 위 그룹웨어 직원 표에서 바꾼다) */
  variant?: 'all' | 'managers';
}

export const GwMembers: React.FC<GwMembersProps> = ({ variant = 'all' }) => {
  const managersOnly = variant === 'managers';
  const { rows, error, busy, refreshing, checkedAt } = useGwMembers();
  const { isSuperAdmin, user } = useAuth();
  // 그룹웨어로 들어온 운영자는 'gw:아이디' — 내 줄은 바꾸지 못한다
  const myGwId = user?.id.startsWith('gw:') ? user.id.slice(3) : '';
  const [query, setQuery] = useState('');
  const [change, setChange] = useState<RoleChange | null>(null);

  const list = useMemo(() => {
    if (!rows) return null;
    const q = query.trim().toLowerCase();
    return rows
      .map((r, i) => ({ r, i }))
      .filter(({ r }) => !managersOnly || r.role === 'manager')
      .filter(({ r }) => !q || [r.name, r.id, r.team, r.position].some((v) => v.toLowerCase().includes(q)))
      .sort((a, b) => ROLE_ORDER[a.r.role] - ROLE_ORDER[b.r.role] || a.i - b.i)
      .map(({ r }) => r);
  }, [rows, query, managersOnly]);
  const count = (role: GwRole) => rows?.filter((r) => r.role === role).length ?? 0;

  return (
    <Card
      name={managersOnly ? 'gw-managers' : 'gw-members'}
      title={managersOnly ? '관리자 로그인 계정' : '그룹웨어 직원'}
      subtitle={managersOnly ? (rows ? `그룹웨어 직원 중 운영자 ${count('manager')}명 · 등급은 위 표에서 바꿉니다` : undefined) : rows ? `재직 ${rows.length}명 · 운영자 ${count('manager')} · 차단 ${count('blocked')}${checkedAt ? ` · ${checkedAt} 기준` : ''}` : undefined}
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
            <Th className="col-gw-role" tip="등급|뷰어: 대시보드만 · 운영자: 별도 로그인 없이 원문 데이터·계정 관리 · 차단: 열람 불가 (운영자 지정·해제는 소유자만)">등급</Th>
          </tr>
        </thead>
        <tbody>
          {!list ? (
            <SkelRows rows={managersOnly ? 2 : 5} widths={['5rem', '4rem', '6rem', '5rem', '6rem', '4rem']} />
          ) : (
            list.map((r) => {
              const mine = r.id === myGwId;
              // 운영자 지정·해제는 소유자만 — 운영자는 뷰어·차단 사이만 바꾼다
              const canEdit = !managersOnly && !mine && (isSuperAdmin || r.role !== 'manager');
              const options = isSuperAdmin ? ALL_OPTIONS : ALL_OPTIONS.filter((o) => o.value !== 'manager');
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
                      ROLE_LABEL[r.role]
                    )}
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
      {list && list.length === 0 && !error && <EmptyState message={managersOnly ? '운영자로 지정한 그룹웨어 직원이 없습니다. 위 그룹웨어 직원 표에서 등급을 운영자로 바꾸면 여기에 나옵니다.' : query ? '찾는 직원이 없습니다.' : '그룹웨어 직원 명단이 비어 있습니다.'} />}
      {change && (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setChange(null)}
          title="등급 바꾸기"
          danger={change.to === 'blocked'}
          description={
            <>
              {change.row.name || change.row.id} 님({change.row.id})의 등급을 바꿉니다.
              <span className="role-change-flow" aria-label={`${ROLE_LABEL[change.row.role]}에서 ${ROLE_LABEL[change.to]}로`}>
                <span className="role-change-from">{ROLE_LABEL[change.row.role]}</span>
                <ArrowRight size="1rem" aria-hidden="true" />
                <span className="role-change-to">{ROLE_LABEL[change.to]}</span>
              </span>
              <span className="role-change-effect">{ROLE_EFFECT[change.to]}</span>
            </>
          }
          confirmLabel={`${ROLE_LABEL[change.to]}로 바꾸기`}
          onConfirm={() => setGwRole(change.row, change.to)}
        />
      )}
    </Card>
  );
};
