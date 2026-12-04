import { useState } from 'react';
import { Card } from '../common/Card';
import { SkelTable } from '../common/SkeletonView';
import { EmptyRow, NumTd, TextTd } from '../common/TableRows';
import { Th } from '../common/Th';
import { SortableTh } from '../common/SortableTh';
import { RoleName } from '../common/RoleName';
import { useSort } from '../../hooks/useSort';
import { roleLabelRank } from '../../lib/permissions';
import { sortLabelOf, sortRows, sortThProps } from '../../utils/sortRows';
import { loadUsageOnline, USAGE_ONLINE_MINUTES, type UsageByAccount, type UsageOnline } from '../../lib/usage';
import { agoText, clockText, durationText } from '../../utils/usageFormat';
import { useVisiblePolling } from '../../hooks/useVisiblePolling';
import { useAuth } from '../../context/AuthContext';

/** 목록을 다시 받는 간격 — 화면은 보는 동안 1분마다 기록을 보낸다 */
const REFRESH_MS = 60 * 1000;

/** 머리글로 고르는 정렬 — [내림차순, 오름차순] 설명. 처음은 아래 계정별 표와 같은 등급 순 */
const ONLINE_SORT = {
  role: ['등급 높은 순', '등급 낮은 순'],
  firstAt: ['늦게 들어온 순', '먼저 들어온 순'],
  pageviews: ['페이지뷰 많은 순', '페이지뷰 적은 순'],
  seconds: ['이용 시간 긴 순', '이용 시간 짧은 순'],
  lastAt: ['최근 활동 순', '오래된 활동 순'],
} as const;

interface UsageOnlineCardProps {
  /** 계정별 표와 같은 계정 정보 채우기 — 기록에 없는 회사·부서·직급을 지금 직원 명단으로 채운다 */
  accountInfo: (a: UsageByAccount) => { name: string; company: string; division: string; team: string; position: string; role: string };
}

/**
 * 이용 현황 '지금 보는 중' — 최근 3분 안에 화면을 보며 기록을 보낸 그룹웨어 직원과 오늘 이용 시간 (2026-12-03 사용자 요청, 보고 있는 화면은 금방 바뀌어 뺌).
 * 기간 선택과 무관하게 지금 기준이며, 1분마다(창이 보일 때만) 다시 받는다. 받지 못하면(권한·함수 없음) 카드를 숨긴다
 */
export function UsageOnlineCard({ accountInfo }: UsageOnlineCardProps) {
  // undefined: 받는 중 · null: 받지 못함
  const [rows, setRows] = useState<UsageOnline[] | null | undefined>(undefined);
  // 내 줄 — 그룹웨어 아이디로 찾아 옅은 바탕 (is-mine, 계정 관리와 같은 표시)
  const { user } = useAuth();
  const myGwId = user?.id.startsWith('gw:') ? user.id.slice(3) : '';
  const [now, setNow] = useState(() => Date.now());
  const sort = useSort<keyof typeof ONLINE_SORT>('role');

  // 처음 한 번, 그 뒤 REFRESH_MS 마다(숨긴 탭은 건너뜀), 탭으로 돌아오면 바로 받는다
  useVisiblePolling(
    () =>
      loadUsageOnline().then((r) => {
        setRows(r);
        setNow(Date.now());
      }),
    REFRESH_MS,
    { immediate: true }
  );

  // 계정별 표와 같은 계정 정보 (회사·부서·직급·등급은 지금 직원 명단 값)
  const infoOf = (r: UsageOnline) =>
    accountInfo({ userId: `gw:${r.id}`, email: '', name: r.name, company: r.company, team: r.team, position: r.position, days: 0, pageviews: 0, seconds: 0, lastAt: r.lastAt, views: [] });

  if (rows === null) return null;

  return (
    <Card
      name="usage-online"
      tableWrap
      title={rows ? `지금 보는 중 ${rows.length}명` : '지금 보는 중'}
      subtitle={`(최근 ${USAGE_ONLINE_MINUTES}분 안에 활동 · 1분마다 갱신 · ${sortLabelOf(ONLINE_SORT, sort)})`}
    >
      {rows === undefined ? (
        <SkelTable rows={2} />
      ) : (
        // 칸·너비는 아래 계정별 표(.usage-accounts)와 똑같이 — 10칸 모두 같은 너비라 위아래 표의 칸 경계가 한 줄로 맞는다 (소속 부서는 남는 폭)
        <table className="its-table-hover usage-table usage-accounts usage-online">
          <colgroup>
            <col className="col-us-name" />
            <col className="col-us-id" />
            <col className="col-us-company" />
            <col className="col-us-company" />
            <col />
            <col className="col-us-role" />
            <col className="col-us-count" />
            <col className="col-us-count" />
            <col className="col-us-duration" />
            <col className="col-us-date" />
          </colgroup>
          <thead>
            <tr>
              <Th>담당자</Th>
              <Th tip="아이디|그룹웨어 아이디">아이디</Th>
              <Th>회사</Th>
              <Th tip="소속 본부|그룹웨어 부서 순서에서 그 부서가 속한 본부 (대표이사·부사장은 '–')">소속 본부</Th>
              <Th>소속 부서</Th>
              <SortableTh {...sortThProps(sort)} sortKey="role">등급</SortableTh>
              <SortableTh {...sortThProps(sort)} sortKey="firstAt" className="its-num" tip="첫 접속|오늘(한국 시간) 처음 화면을 연 시각">첫 접속</SortableTh>
              <SortableTh {...sortThProps(sort)} sortKey="pageviews" className="its-num" tip="페이지뷰|오늘 화면을 연 횟수">페이지뷰</SortableTh>
              <SortableTh {...sortThProps(sort)} sortKey="seconds" className="its-num" tip="오늘 이용 시간|오늘(한국 시간) 화면을 본 시간의 합 — 5분 동안 조작이 없던 시간은 뺀다">오늘 이용 시간</SortableTh>
              <SortableTh {...sortThProps(sort)} sortKey="lastAt" className="its-num" tip="마지막 활동|마지막으로 기록이 온 시각 — 보는 동안 1분마다 오고, 5분 동안 조작이 없으면 멈춘다">마지막 활동</SortableTh>
            </tr>
          </thead>
          <tbody>
            {rows.length ? (
              sortRows(
                rows.map((r) => ({ r, info: infoOf(r) })),
                ({ r, info }) => {
                  const k = sort.sortKey;
                  return k === 'role' ? roleLabelRank(info.role) : k === 'pageviews' ? r.todayPageviews : k === 'seconds' ? r.todaySeconds : r[k];
                },
                sort.sortOrder,
                (x, y) => y.r.todayPageviews - x.r.todayPageviews || y.r.todaySeconds - x.r.todaySeconds
              ).map(({ r, info }) => {
                return (
                  <tr key={r.id} className={myGwId && r.id === myGwId ? 'is-mine' : undefined}>
                    {/* 펼칠 내용이 없어 화살표 자리를 두지 않는다 — 빈 자리가 이름 앞 공백으로 보였다 (2026-12-03 사용자 요청) */}
                    <td title={info.position ? `${info.name} ${info.position}` : info.name}>
                      <b>{info.name}</b>
                      {info.position && <small className="tree-row-sub">{info.position}</small>}
                    </td>
                    <td title={`그룹웨어 아이디 ${r.id}`}>{r.id}</td>
                    <TextTd value={info.company} />
                    <TextTd value={info.division} />
                    <TextTd value={info.team} />
                    <td>{info.role ? <RoleName label={info.role} /> : '–'}</td>
                    <NumTd>{clockText(r.firstAt)}</NumTd>
                    <NumTd value={r.todayPageviews} unit="회" />
                    <NumTd>{durationText(r.todaySeconds)}</NumTd>
                    <NumTd>{agoText(r.lastAt, now)}</NumTd>
                  </tr>
                );
              })
            ) : (
              <EmptyRow colSpan={9} message="지금 보고 있는 직원이 없습니다." />
            )}
          </tbody>
        </table>
      )}
    </Card>
  );
}
