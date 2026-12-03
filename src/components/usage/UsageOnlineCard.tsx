import { useEffect, useState } from 'react';
import { Card } from '../common/Card';
import { SkelTable } from '../common/SkeletonView';
import { AccordionChevron } from '../common/AccordionChevron';
import { EmptyRow, NumTd } from '../common/TableRows';
import { Th } from '../common/Th';
import { loadUsageOnline, USAGE_ONLINE_MINUTES, type UsageByAccount, type UsageOnline } from '../../lib/usage';
import { agoText, clockText, durationText } from '../../utils/usageFormat';

/** 목록을 다시 받는 간격 — 화면은 보는 동안 1분마다 기록을 보낸다 */
const REFRESH_MS = 60 * 1000;

interface UsageOnlineCardProps {
  /** 계정별 표와 같은 계정 정보 채우기 — 기록에 없는 회사·부서·직급을 지금 직원 명단으로 채운다 */
  accountInfo: (a: UsageByAccount) => { name: string; company: string; team: string; position: string; role: string };
}

/**
 * 이용 현황 '지금 보는 중' — 최근 3분 안에 화면을 보며 기록을 보낸 그룹웨어 직원과 오늘 이용 시간 (2026-12-03 사용자 요청, 보고 있는 화면은 금방 바뀌어 뺌).
 * 기간 선택과 무관하게 지금 기준이며, 1분마다(창이 보일 때만) 다시 받는다. 받지 못하면(권한·함수 없음) 카드를 숨긴다
 */
export function UsageOnlineCard({ accountInfo }: UsageOnlineCardProps) {
  // undefined: 받는 중 · null: 받지 못함
  const [rows, setRows] = useState<UsageOnline[] | null | undefined>(undefined);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let alive = true;
    const load = () =>
      loadUsageOnline().then((r) => {
        if (!alive) return;
        setRows(r);
        setNow(Date.now());
      });
    load();
    const timer = window.setInterval(() => {
      if (!document.hidden) load();
    }, REFRESH_MS);
    const onVisible = () => {
      if (!document.hidden) load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  if (rows === null) return null;

  return (
    <Card
      name="usage-online"
      tableWrap
      title={rows ? `지금 보는 중 ${rows.length}명` : '지금 보는 중'}
      subtitle={`(최근 ${USAGE_ONLINE_MINUTES}분 안에 활동 · 1분마다 갱신 · 그룹웨어 로그인 직원)`}
    >
      {rows === undefined ? (
        <SkelTable rows={2} />
      ) : (
        // 칸·너비는 아래 계정별 표(.usage-accounts)와 똑같이 — 9칸 모두 같은 너비라 위아래 표의 칸 경계가 한 줄로 맞는다 (부서는 남는 폭)
        <table className="its-table-hover usage-table usage-accounts usage-online">
          <colgroup>
            <col className="col-us-name" />
            <col className="col-us-id" />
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
              <Th>부서</Th>
              <Th>등급</Th>
              <Th className="its-num" tip="첫 접속|오늘(한국 시간) 처음 화면을 연 시각">첫 접속</Th>
              <Th className="its-num" tip="페이지뷰|오늘 화면을 연 횟수">페이지뷰</Th>
              <Th className="its-num" tip="오늘 이용 시간|오늘(한국 시간) 화면을 본 시간의 합 — 5분 동안 조작이 없던 시간은 뺀다">오늘 이용 시간</Th>
              <Th className="its-num" tip="마지막 활동|마지막으로 기록이 온 시각 — 보는 동안 1분마다 오고, 5분 동안 조작이 없으면 멈춘다">
                마지막 활동
              </Th>
            </tr>
          </thead>
          <tbody>
            {rows.length ? (
              rows.map((r) => {
                const info = accountInfo({
                  userId: `gw:${r.id}`,
                  email: '',
                  name: r.name,
                  company: r.company,
                  team: r.team,
                  position: r.position,
                  days: 0,
                  pageviews: 0,
                  seconds: 0,
                  lastAt: r.lastAt,
                  views: [],
                });
                return (
                  <tr key={r.id}>
                    {/* 아래 계정별 표(TreeParentRow)와 같은 모양 — 펼칠 내용이 없어 화살표는 자리만 두고 숨겨, 이름 글자 시작을 맞춘다 */}
                    <td title={info.position ? `${info.name} ${info.position}` : info.name}>
                      <AccordionChevron variant="tree" open={false} placeholder />
                      <b>{info.name}</b>
                      {info.position && <small className="tree-row-sub">{info.position}</small>}
                    </td>
                    <td title={`그룹웨어 아이디 ${r.id}`}>{r.id}</td>
                    <td title={info.company || undefined}>{info.company || '–'}</td>
                    <td title={info.team || undefined}>{info.team || '–'}</td>
                    <td>{info.role || '–'}</td>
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
