import React, { useState } from 'react';
import { CircleHelp, Trash2 } from 'lucide-react';
import type { DashboardData, StibeeDailyRow, StibeeEmailRow, StibeeLinkClick, SyncStatus } from '../types/dashboard';
import { fmt, isOpenPeriod, mLabel, prevM, sumBy, THIS_M } from '../utils/format';
import { monthsUpTo } from '../utils/allPeriod';
import { View } from '../components/common/View';
import { ViewHeader, SecSrc, type SourceLinkItem } from '../components/common/ViewHeader';
import { ViewNote } from '../components/common/Note';
import { KpiCard, KpiDetailItems, KpiSection } from '../components/charts/KpiCard';
import { Card } from '../components/common/Card';
import { EmptyState } from '../components/common/EmptyState';
import { SkelKpi, SkelTableCard } from '../components/common/SkeletonView';
import { ActiveMonthsContext, EmptyRow, MonthHeadCells, MonthRow, NumShareTd, NumTd, PendingMonthsContext, TextTd, TotalCountLabel, TotalRow } from '../components/common/TableRows';
import { ExtLink } from '../components/common/ExtLink';
import { TableFootnote } from '../components/common/TableFootnote';
import { Muted } from '../components/common/Muted';
import { Th } from '../components/common/Th';
import { Button } from '../components/common/Button';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { showToast } from '../components/common/Toast';
import { StibeeReportDrop, type StibeeReportRead } from '../components/newsletter/StibeeReportDrop';
import { StibeeUploadModal } from '../components/newsletter/StibeeUploadModal';
import { StibeeGuideModal } from '../components/newsletter/StibeeGuideModal';
import { byClicks, sortedCounts, suggestStibeeList } from '../utils/stibeeReport';
import { EXTERNAL_LINKS } from '../utils/constants';
import { useAuth } from '../context/AuthContext';
import { currentAccessToken, postMemberAction } from '../lib/access';
import { getCfg } from '../lib/webApp';

interface NewsletterViewProps {
  data: DashboardData;
  status: SyncStatus;
  /** 기준 달 (YYYY-MM) */
  selectedMonth: string;
  /** 발송 성과를 저장·삭제한 뒤 데이터를 다시 받는다 */
  onReload?: () => void;
  /** 최신 자료를 받는 중 (캐시엔 스티비 값이 없을 수 있음) — 값이 없으면 '연결 전' 대신 자리표시 */
  pending?: boolean;
}

const NEWSLETTER_SOURCES: SourceLinkItem[] = [
  { label: '스티비 주소록', href: 'https://stibee.com/lists' },
  { label: '스티비 이메일 리포트', href: EXTERNAL_LINKS.stibeeEmails },
  { label: '하루 1번 자동 수집' },
];

/** 달 끝(그 달의 마지막 수집일)까지의 주소록별 마지막 값 — 그 달에 수집한 날이 없으면 그 달은 비운다 */
const snapshotOf = (rows: StibeeDailyRow[], month: string): Map<string, StibeeDailyRow> => {
  const out = new Map<string, StibeeDailyRow>();
  rows.forEach((r) => {
    if (r.date.slice(0, 7) !== month) return;
    const had = out.get(r.listId);
    if (!had || r.date > had.date) out.set(r.listId, r);
  });
  return out;
};

const sumOf = (snap: Map<string, StibeeDailyRow>, k: 'subscribed' | 'unsubscribed' | 'ready' | 'archived'): number => sumBy([...snap.values()], (r) => r[k]);

/** 오픈율·클릭률 — 스티비 리포트와 같이 발송 성공 대비, 소수 한 자리 */
const rateText = (v: number, delivered: number): string => (delivered > 0 ? `${((v / delivered) * 100).toFixed(1)}%` : '–');
/** 비율 숫자 (%) — KPI 증감용 */
const ratePct = (v: number, delivered: number): number => (delivered > 0 ? (v / delivered) * 100 : 0);

type MailSum = Pick<StibeeEmailRow, 'requested' | 'delivered' | 'opens' | 'clicks' | 'unsubscribed'>;
const mailSumOf = (rows: StibeeEmailRow[]): MailSum =>
  rows.reduce<MailSum>((t, r) => ({ requested: t.requested + r.requested, delivered: t.delivered + r.delivered, opens: t.opens + r.opens, clicks: t.clicks + r.clicks, unsubscribed: t.unsubscribed + r.unsubscribed }), { requested: 0, delivered: 0, opens: 0, clicks: 0, unsubscribed: 0 });

/** 링크 주소를 표에 보일 짧은 글자로 — 'https://www.' 를 뗀다 (전체 주소는 마우스를 올리면) */
const linkLabel = (url: string): string => url.replace(/^https?:\/\/(www\.)?/i, '');

/** 이 달 메일들의 링크별 클릭 합 (같은 링크는 주소록이 달라도 한 줄) — 클릭한 구독자 많은 순 */
const linkSumOf = (rows: StibeeEmailRow[]): StibeeLinkClick[] => {
  const m = new Map<string, [number, number]>();
  rows.forEach((r) => r.links?.forEach(([url, a, b]) => { const had = m.get(url) ?? [0, 0]; m.set(url, [had[0] + a, had[1] + b]); }));
  return [...m].map(([url, [a, b]]): StibeeLinkClick => [url, a, b]).sort(byClicks);
};

/** 이 달 메일들의 발송 실패 이유별 합 — 많은 순 */
const failSumOf = (rows: StibeeEmailRow[]): [string, number][] => {
  const m: Record<string, number> = {};
  rows.forEach((r) => Object.entries(r.failReasons ?? {}).forEach(([k, c]) => { m[k] = (m[k] ?? 0) + c; }));
  return sortedCounts(m);
};

/** 뉴스레터 — 스티비 주소록별 구독자 수·신규 구독 (스탠다드 요금제 API 로 받을 수 있는 값) */
export const NewsletterView: React.FC<NewsletterViewProps> = ({ data, status, selectedMonth, onReload, pending = false }) => {
  const { daily, monthly, emails, updated } = data.stibee;
  const curM = selectedMonth;
  const pm = prevM(curM);
  const open = isOpenPeriod(curM);

  // 주소록 목록 — 수집한 순서(주소록 ID)대로, 이름은 마지막 수집 값
  const listNames = new Map<string, string>();
  [...daily, ...monthly].forEach((r) => listNames.set(r.listId, r.listName));
  const listIds = [...listNames.keys()].sort((a, b) => Number(b) - Number(a));

  // 이 달 발송 성과 — 발송 시각 → 주소록 순
  const mails = emails.filter((r) => r.month === curM).sort((a, b) => a.sent.localeCompare(b.sent) || Number(b.listId) - Number(a.listId));
  const mailSubjects = [...new Set(mails.map((r) => r.subject))];
  const mailTotal = mailSumOf(mails);
  const mailRecorded = mails.reduce((m, r) => (r.recorded > m ? r.recorded : m), '');
  // 줄마다 올린 날 — "2026.12.08" (2026-12-08 사용자 결정: 올린 사람은 빼고 연도까지)
  const recordedText = (r: StibeeEmailRow) =>
    r.recorded.replace(/-/g, '.');
  // 링크별 클릭·실패 이유 — 2026-12-08 부터 올린 줄에만 있다 (그 전 줄은 다시 올리면 채워짐)
  const detailMails = mails.filter((r) => r.links || r.failReasons);
  const linkSum = linkSumOf(detailMails);
  const failSum = failSumOf(detailMails);
  const { delivered: detailDelivered, requested: detailRequested } = mailSumOf(detailMails);
  const detailFailed = detailRequested - detailDelivered;
  const detailMissing = mails.length - detailMails.length;
  // 부제 끝 — 저장 전에 올린 기록이 있으면 다시 올리라는 말 (아무것도 없으면 숫자 대신 그 말만)
  const detailNote = detailMissing ? ` · ${fmt(detailMissing)}건은 파일을 다시 올리면 표시` : '';
  const curSnap = snapshotOf(daily, curM);
  const prevSnap = snapshotOf(daily, pm);
  const snapDay = [...curSnap.values()].reduce((m, r) => (r.date > m ? r.date : m), '');
  const firstDay = daily.reduce((m, r) => (!m || r.date < m ? r.date : m), '');
  const addedAt = (month: string, listId?: string) =>
    sumBy(monthly.filter((r) => r.month === month && (!listId || r.listId === listId)), (r) => r.added);

  // 월말 값 — 그 달에 수집한 날이 없으면 '–'
  const snapValue = (month: string, k: 'subscribed' | 'unsubscribed'): string => {
    const snap = snapshotOf(daily, month);
    return snap.size ? `${fmt(sumOf(snap, k))}명` : '–';
  };
  // 광고 수신 동의 — 수집 전 날(값 없음)만 있으면 표시하지 않는다 (KPI 보조 줄·주소록 표 합계·월별 표 함께)
  const agreedOf = (snap: Map<string, StibeeDailyRow>): number | undefined =>
    [...snap.values()].some((r) => r.adAgreed != null) ? sumBy([...snap.values()], (r) => r.adAgreed ?? 0) : undefined;
  const curSubs = sumOf(curSnap, 'subscribed');
  const curAgreed = agreedOf(curSnap);
  const prevSubs = prevSnap.size ? sumOf(prevSnap, 'subscribed') : undefined;
  const curUnsub = sumOf(curSnap, 'unsubscribed');
  const prevUnsub = prevSnap.size ? sumOf(prevSnap, 'unsubscribed') : undefined;
  const curAdded = addedAt(curM);
  // 신규 구독은 달 단위로만 있어 진행 중인 달은 전월 같은 날짜까지로 자를 수 없다 — 마감된 달만 전월 전체와 비교한다
  const prevAdded = open ? undefined : addedAt(pm);
  const hasData = daily.length > 0 || monthly.length > 0;
  // 받는 중인데 아직 값이 없으면 '스티비 연결 전'이 아니라 자리표시 (2026-12-09 사용자 요청)
  const loading = pending && !hasData;
  // 오픈율 · 클릭률 비교 — 오픈은 파일을 내려받은 날 기준이라 진행 중인 달은 비교하지 않고, 마감된 달이면서 두 달 모두 발송 기록이 있을 때만 전월 전체와 (%p)
  const prevMailTotal = mailSumOf(emails.filter((r) => r.month === pm));
  const prevRate = !open && mailTotal.delivered > 0 && prevMailTotal.delivered > 0;

  // 발송 성과 올리기·삭제(삭제는 표 줄 끝 휴지통, 2026-12-08) — 에디터 이상 (2026-12-08 사용자 결정), 스티비 주소록이 있는 사이트만.
  // 스티비 "전체 통계" 파일만 받는다 (손으로 적는 칸 없음) — 파일에 없는 주소록·제목만 확인 창에서 고른다
  const { user, can } = useAuth();
  const canEdit = can('newsletter') && listIds.length > 0;
  // 올린 파일에서 읽은 메일들 — zip 여러 개를 한 번에 올리면 여러 줄 (2026-12-08)
  const [uploaded, setUploaded] = useState<StibeeReportRead[]>([]);
  const site = data.site ?? 'itket';
  type EmailPost = Pick<StibeeEmailRow, 'sent' | 'listId' | 'listName' | 'subject' | 'requested' | 'delivered' | 'opens' | 'clicks' | 'unsubscribed' | 'links' | 'failReasons'>;
  // 저장은 여러 줄을 차례로 보내 알림·다시 받기를 끝에 한 번만(savedEmails), 삭제는 바로 알리고 다시 받는다
  const postEmail = async (row: EmailPost, remove = false): Promise<{ error?: string }> => {
    const { key } = getCfg(site);
    // 로그인 토큰 받기도 실패할 수 있다 — 던지지 않고 network 오류로 돌려줘, 앞서 저장한 통의 알림·다시 받기가 빠지지 않게 (2026-12-08)
    const accessToken = await currentAccessToken().catch(() => null);
    if (accessToken == null) return { error: 'network' };
    const res = await postMemberAction<{ success?: boolean }>({
      key,
      access_token: accessToken,
      action: 'saveStibeeEmail',
      remove,
      row: { sent: row.sent, subject: row.subject, list_id: row.listId, requested: row.requested, delivered: row.delivered, opens: row.opens, clicks: row.clicks, unsubscribed: row.unsubscribed, links: row.links, fail_reasons: row.failReasons },
      by: user?.name || user?.email || '',
    }, site).catch(() => ({ error: 'network' }) as { success?: boolean; error?: string });
    if (!res.success) return { error: res.error || 'network' };
    if (!remove) return {};
    showToast(`${mLabel(row.sent.slice(0, 7))} ${row.listName} 발송 성과를 지웠습니다.`);
    onReload?.();
    return {};
  };
  // 줄 끝 휴지통 → 확인 창 → 삭제 (2026-12-08 사용자 결정: 톱니 메뉴 대신 휴지통 버튼). 실패하면 throw 해 창을 열어 둔다
  const [removing, setRemoving] = useState<StibeeEmailRow | null>(null);
  // 발송 성과 카드 제목 줄 '이용 방법' → 안내 창 (누구나 볼 수 있음, 2026-12-08)
  const [guideOpen, setGuideOpen] = useState(false);
  const removeEmail = async (row: StibeeEmailRow) => {
    const res = await postEmail(row, true);
    if (!res.error) return;
    showToast(res.error === 'forbidden' ? '에디터 이상만 지울 수 있습니다.' : res.error === 'not_found' ? '지울 기록이 없습니다. 이미 지워졌을 수 있습니다.' : '지우지 못했습니다. 잠시 뒤 다시 시도해 주세요.', 'error');
    throw new Error(res.error);
  };
  // 여러 줄 저장이 끝나면 알림 한 번 + 다시 받기 한 번
  const savedEmails = (rows: EmailPost[]) => {
    const one = rows.length === 1 ? rows[0] : null;
    showToast(one ? `${mLabel(one.sent.slice(0, 7))} ${one.listName} 발송 성과를 저장했습니다.` : `발송 성과 ${rows.length}통을 저장했습니다.`);
    onReload?.();
  };
  // 확인 창 기본값 (메일마다) — 주소록은 발송 대상 수와 구독 중 수가 가장 가까운 것, 제목은 같은 발송 시각에 적은 제목 → 파일 이름 → 그 달에 적은 제목 (여러 통이면 메일마다 제목이 달라 파일 이름을 앞에)
  const mailsOfMonth = (r: StibeeReportRead) => emails.filter((e) => e.month === r.sent.slice(0, 7));
  const drop = <StibeeReportDrop onRead={setUploaded} onError={(m) => showToast(m, 'error')} onGuide={() => setGuideOpen(true)} />;

  // 추이 — 기준 연도 1월 ~ 기준 달
  const trendKeys = monthsUpTo(curM);
  // 월별 표는 기준 달과 상관없이 그 해 1월 ~ 이번 달(지난 해면 12월)까지 — 11월을 골라도 12월이 보인다 (2026-12-07 사용자 결정)
  const tableYear = curM.slice(0, 4);
  const tableKeys = monthsUpTo(THIS_M.startsWith(tableYear) ? THIS_M : `${tableYear}-12`);
  // 신규 구독 줄을 누르면 주소록별로 펼친다 (2026-12-08 사용자 결정) — 어느 주소록이 늘고 있는지
  const [addedOpen, setAddedOpen] = useState(false);

  return (
    <View name="newsletter" title="뉴스레터">
      <ViewHeader title="뉴스레터 구독 현황" description="스티비 주소록별 구독자 · 신규 구독 · 발송 성과(오픈율 · 클릭률)" status={status} />

      {/* KPI — 앞 두 장은 주소록별 구독자, 뒤 두 장은 뉴스레터 발송 성과 (2026-12-08). 구독 대기 · 자동 삭제는 주소록 표에 */}
      <KpiSection id="kpiNewsletter">
        {loading ? (
          Array.from({ length: 4 }, (_, i) => <SkelKpi key={i} />)
        ) : (
        <>
        <KpiCard
          label={`${mLabel(curM)} 구독 중`}
          value={curSnap.size ? `${fmt(curSubs)}명` : '–'}
          cur={curSnap.size && prevSubs != null ? curSubs : undefined}
          prev={curSnap.size ? prevSubs : undefined}
          cmpLabel="전월 말"
          detail={<KpiDetailItems items={[['광고 수신 동의', curAgreed != null ? `${fmt(curAgreed)}명` : '–'], ['수신거부 누적', curSnap.size ? `${fmt(curUnsub)}명` : '–'], ['기준일', snapDay ? snapDay.slice(5).replace('-', '.') : '–']]} />}
        />
        <KpiCard
          label={`${mLabel(curM)} 신규 구독`}
          value={`${fmt(curAdded)}명`}
          cur={prevAdded != null ? curAdded : undefined}
          prev={prevAdded}
          cmpLabel="전월"
          detail={<KpiDetailItems items={[[`${curM.slice(0, 4)}년`, `${fmt(trendKeys.reduce((s, k) => s + addedAt(k), 0))}명`], ['수신거부 늘어난 수', curSnap.size && prevUnsub != null ? `${fmt(curUnsub - prevUnsub)}명` : '–']]} />}
        />
        <KpiCard
          label={`${mLabel(curM)} 오픈율`}
          value={rateText(mailTotal.opens, mailTotal.delivered)}
          cur={prevRate ? ratePct(mailTotal.opens, mailTotal.delivered) : undefined}
          prev={prevRate ? ratePct(prevMailTotal.opens, prevMailTotal.delivered) : undefined}
          cmpLabel="전월"
          deltaUnit="pp"
          detail={<KpiDetailItems items={[['오픈', mails.length ? `${fmt(mailTotal.opens)}명` : '–'], ['발송 성공', mails.length ? `${fmt(mailTotal.delivered)}건` : '–'], ['발송', `${fmt(mails.length)}건`]]} />}
        />
        <KpiCard
          label={`${mLabel(curM)} 클릭률`}
          value={rateText(mailTotal.clicks, mailTotal.delivered)}
          cur={prevRate ? ratePct(mailTotal.clicks, mailTotal.delivered) : undefined}
          prev={prevRate ? ratePct(prevMailTotal.clicks, prevMailTotal.delivered) : undefined}
          cmpLabel="전월"
          deltaUnit="pp"
          detail={<KpiDetailItems items={[['클릭', mails.length ? `${fmt(mailTotal.clicks)}명` : '–'], ['발송 후 수신거부', mails.length ? `${fmt(mailTotal.unsubscribed)}명` : '–']]} />}
        />
        </>
        )}
      </KpiSection>

      <ViewNote>
        ※ 구독자: 월말 수집값{firstDay ? ` (${firstDay.replace(/-/g, '.')}~)` : ''} · 신규: 추가된 달(수신거부 포함) · 발송 성과: 스티비 리포트 · 광고 동의: 동의 기록 기준 · 내부발송전용 주소록 제외
      </ViewNote>

      {loading ? (
        <SkelTableCard rows={6} />
      ) : !hasData ? (
        <Card name="newsletter-empty" title="스티비 연결 전">
          <EmptyState
            message="아직 수집된 스티비 데이터가 없습니다."
            description={updated ? `마지막 수집 ${updated}` : '수집기에 스티비 API 키(STIBEE_API_KEY)를 넣으면 다음 정시 수집부터 채워집니다.'}
          />
        </Card>
      ) : (
        <>
          <Card name="newsletter-lists" id="newsletter-lists" title="주소록별 구독자" subtitle={`(${mLabel(curM)}${snapDay ? ` · ${snapDay.replace(/-/g, '.')} 기준` : firstDay && curM < firstDay.slice(0, 7) ? ` · 구독자 수는 ${firstDay.replace(/-/g, '.')}부터 수집` : ''} · ${fmt(listIds.length)}개)`} tableWrap>
            <table className="its-table-hover" id="tbNewsletterLists">
              <thead>
                <tr>
                  <Th>주소록</Th>
                  <Th className="its-num">구독 중</Th>
                  <Th className="its-num" tip="구독 중이면서 광고성 정보 수신 동의 기록이 있는 구독자. 동의 항목 없이 모은 주소록은 0명">광고 수신 동의</Th>
                  <Th className="its-num" tip="이 달에 주소록에 추가된 구독자 (지금 상태와 상관없이)">신규 구독</Th>
                  <Th className="its-num">수신거부</Th>
                  <Th className="its-num" tip="구독 확인 메일을 받고 아직 확인하지 않은 구독자">구독 대기</Th>
                  <Th className="its-num" tip="반송 등으로 스티비가 자동으로 보관 처리한 구독자">자동 삭제</Th>
                </tr>
              </thead>
              <tbody>
                {listIds.map((id) => {
                  const r = curSnap.get(id);
                  return (
                    <tr key={id}>
                      <TextTd value={listNames.get(id)} />
                      <NumTd value={r?.subscribed} unit="명" />
                      <NumTd value={r?.adAgreed} unit="명" />
                      <NumTd value={addedAt(curM, id)} unit="명" />
                      <NumTd value={r?.unsubscribed} unit="명" />
                      <NumTd value={r?.ready} unit="명" />
                      <NumTd value={r?.archived} unit="명" />
                    </tr>
                  );
                })}
                <TotalRow label={<TotalCountLabel count={listIds.length} unit="개 주소록" />}>
                  <NumTd value={curSnap.size ? curSubs : undefined} unit="명" bold />
                  <NumTd value={curAgreed} unit="명" bold />
                  <NumTd value={curAdded} unit="명" bold />
                  <NumTd value={curSnap.size ? curUnsub : undefined} unit="명" bold />
                  <NumTd value={curSnap.size ? sumOf(curSnap, 'ready') : undefined} unit="명" bold />
                  <NumTd value={curSnap.size ? sumOf(curSnap, 'archived') : undefined} unit="명" bold />
                </TotalRow>
              </tbody>
            </table>
          </Card>

          <Card
            name="newsletter-mails"
            id="newsletter-mails"
            title="뉴스레터 발송 성과"
            // 에디터 이상은 올리기 칸 아래 버튼 묶음에 있으니, 올리기 칸이 없는 이용자(뷰어 등)에게만 제목 줄에 둔다
            tools={
              !canEdit && (
                <Button size="sm" icon={CircleHelp} data-btn="newsletter-guide" onClick={() => setGuideOpen(true)}>
                  이용 방법
                </Button>
              )
            }
            subtitle={`(${mLabel(curM)}${mailSubjects.length === 1 ? ` · ${mailSubjects[0]}` : ''} · ${fmt(mails.length)}건${mailRecorded ? ` · ${mailRecorded.replace(/-/g, '.')} 기록` : ''})`}
            tableWrap
          >
            {/* 기록 없는 달은 빈 자리에 올리기 칸(에디터 이상), 기록이 있으면 표 아래 한 줄 칸 */}
            {canEdit && !mails.length ? drop : (
            <table className="its-table-hover" id="tbNewsletterMails">
              <thead>
                <tr>
                  <Th>주소록</Th>
                  <Th className="its-num" tip="발송 성공 + 발송 실패">발송 대상</Th>
                  <Th className="its-num">발송 성공</Th>
                  <Th className="its-num" tip="메일을 연 구독자 (통계 파일을 내려받은 날 기준, 그 뒤에도 늘 수 있음 — 다시 올리면 새 값으로 바뀜)">오픈</Th>
                  <Th className="its-num">클릭</Th>
                  <Th className="its-num">수신거부</Th>
                  <Th className="its-num col-rate" tip="오픈 ÷ 발송 성공 (스티비 리포트와 같은 기준)">오픈율</Th>
                  <Th className="its-num col-rate" tip="클릭 ÷ 발송 성공">클릭률</Th>
                  <Th className="its-num col-mail-recorded" tip="통계 파일을 올린 날 (오픈 · 클릭은 그 무렵 내려받은 파일 기준)">기록</Th>
                  {canEdit && <Th className="col-mail-remove"><span className="its-sr-only">삭제</span></Th>}
                </tr>
              </thead>
              <tbody>
                {mails.length ? (
                  <>
                    {mails.map((r) => (
                      <tr key={`${r.listId}|${r.sent}`}>
                        <td>
                          {r.listName}
                          {mailSubjects.length > 1 && <Muted small> · {r.subject}</Muted>}
                        </td>
                        <NumTd value={r.requested} unit="건" />
                        <NumTd value={r.delivered} unit="건" />
                        <NumTd value={r.opens} unit="명" />
                        <NumTd value={r.clicks} unit="명" />
                        <NumTd value={r.unsubscribed} unit="명" />
                        <NumTd>{rateText(r.opens, r.delivered)}</NumTd>
                        <NumTd>{rateText(r.clicks, r.delivered)}</NumTd>
                        <TextTd className="its-num col-mail-recorded" value={recordedText(r)} />
                        {canEdit && (
                          <td className="col-mail-remove">
                            <Button size="sm" icon={Trash2} iconOnly aria-label={`${r.listName} 발송 성과 삭제`} title="삭제" data-btn="newsletter-mail-remove" onClick={() => setRemoving(r)} />
                          </td>
                        )}
                      </tr>
                    ))}
                    <TotalRow label={<TotalCountLabel count={mails.length} unit="건" />}>
                      <NumTd value={mailTotal.requested} unit="건" bold />
                      <NumTd value={mailTotal.delivered} unit="건" bold />
                      <NumTd value={mailTotal.opens} unit="명" bold />
                      <NumTd value={mailTotal.clicks} unit="명" bold />
                      <NumTd value={mailTotal.unsubscribed} unit="명" bold />
                      <NumTd bold>{rateText(mailTotal.opens, mailTotal.delivered)}</NumTd>
                      <NumTd bold>{rateText(mailTotal.clicks, mailTotal.delivered)}</NumTd>
                      <td />
                      {canEdit && <td />}
                    </TotalRow>
                  </>
                ) : (
                  <EmptyRow
                    colSpan={9}
                    message="이 달 발송 기록이 없습니다."
                    description="에디터 이상이 스티비 메일 대시보드의 상세 통계 파일을 올리면 표시됩니다."
                  />
                )}
              </tbody>
            </table>
            )}
            {/* 스티비 대시보드와 값이 다른 이유 — 파일을 받은 날 값이라 그 뒤 오픈·클릭만큼 대시보드가 더 크다 (2026-12-08 사용자 결정) */}
            {mails.length > 0 && (
              <TableFootnote
                basis="기록일 기준 값 · 스티비 대시보드는 이후 오픈·클릭이 늘어 다를 수 있음 (파일을 다시 올리면 갱신)"
                sources={['출처: 스티비 상세 통계 파일']}
              />
            )}
            {canEdit && mails.length > 0 && drop}
          </Card>

          {/* 링크(섹션)별 클릭 — UTM 없이 어느 섹션을 눌렀는지 본다 (2026-12-08 사용자 결정). 발송 기록이 있는 달만 */}
          {mails.length > 0 && (
            <Card
              name="newsletter-links"
              id="newsletter-links"
              title="링크별 클릭"
              subtitle={`(${mLabel(curM)}${detailMails.length ? ` · ${fmt(linkSum.length)}개 링크` : ''}${detailNote})`}
              tableWrap
            >
              <table className="its-table-hover" id="tbNewsletterLinks">
                <thead>
                  <tr>
                    <Th>링크</Th>
                    <Th className="its-num" tip="이 링크를 한 번 이상 누른 구독자">클릭한 구독자</Th>
                    <Th className="its-num" tip="같은 구독자가 여러 번 누른 것까지 센 수">클릭 수</Th>
                    <Th className="its-num" tip="클릭한 구독자 ÷ 발송 성공">클릭률</Th>
                  </tr>
                </thead>
                <tbody>
                  {linkSum.length ? (
                    linkSum.map(([url, a, b]) => (
                      <tr key={url}>
                        <td title={url}>
                          <ExtLink href={url}>{linkLabel(url)}</ExtLink>
                        </td>
                        <NumTd value={a} unit="명" />
                        <NumTd value={b} unit="회" />
                        <NumTd>{rateText(a, detailDelivered)}</NumTd>
                      </tr>
                    ))
                  ) : (
                    <EmptyRow
                      colSpan={4}
                      message={detailMails.length ? '이 달 메일은 클릭된 링크가 없습니다.' : '링크별 클릭이 아직 없습니다.'}
                      description={detailMails.length ? undefined : '링크별 클릭은 2026.12.08부터 저장합니다. 이 달 통계 파일을 다시 올리면 채워집니다.'}
                    />
                  )}
                </tbody>
              </table>
              {linkSum.length > 0 && (
                <TableFootnote
                  basis="산출 근거: 스티비 통계 파일의 '링크별 클릭' · 회사 메일 보안 장비가 링크를 자동으로 열어 보면 발송 직후 모든 링크가 같은 수로 눌린 것처럼 잡힐 수 있습니다"
                  sources={['출처: 스티비 이메일 리포트 (통계 파일 올린 날 기준)']}
                />
              )}
            </Card>
          )}

          {/* 발송 실패 이유 — 주소록 정리가 필요한지 본다 (2026-12-08 사용자 결정) */}
          {mails.length > 0 && (
            <Card
              name="newsletter-fails"
              id="newsletter-fails"
              title="발송 실패 이유"
              subtitle={`(${mLabel(curM)}${detailRequested ? ` · ${fmt(detailFailed)}건 · 발송 대상의 ${rateText(detailFailed, detailRequested)}` : ''}${detailNote})`}
              tableWrap
            >
              <table className="its-table-hover" id="tbNewsletterFails">
                <thead>
                  <tr>
                    <Th tip="소프트바운스: 받는 쪽 서버 문제·메일함 가득 참 등 일시적인 실패 · 하드바운스: 없는 주소·휴면 회원처럼 다시 보내도 실패하는 주소">실패 이유</Th>
                    <Th className="its-num">건수</Th>
                  </tr>
                </thead>
                <tbody>
                  {failSum.length ? (
                    <>
                      {failSum.map(([k, c]) => (
                        <tr key={k}>
                          <TextTd value={k} />
                          <NumShareTd value={c} unit="건" total={detailFailed} />
                        </tr>
                      ))}
                      <TotalRow label={<TotalCountLabel count={failSum.length} unit="가지" />}>
                        <NumTd value={detailFailed} unit="건" bold />
                      </TotalRow>
                    </>
                  ) : (
                    <EmptyRow
                      colSpan={2}
                      message={detailMails.length ? '이 달 메일은 발송 실패가 없습니다.' : '발송 실패 이유가 아직 없습니다.'}
                      description={detailMails.length ? undefined : '발송 실패 이유는 2026.12.08부터 저장합니다. 이 달 통계 파일을 다시 올리면 채워집니다.'}
                    />
                  )}
                </tbody>
              </table>
            </Card>
          )}

          {/* 달마다 몇 명 단위라 표로만 본다 — 구독자 수는 수집을 시작한 달부터라 그래프로는 점 하나뿐이었다 (2026-12-07 사용자 결정) */}
          <Card name="newsletter-trend" id="newsletter-trend" title="월별 신규 구독 · 월말 구독 중" tableWrap>
            {/* 월은 머리글, 지표는 줄 (2026-12-07 사용자 결정) — 고른 달 열은 옅은 바탕, 진행 중인 달 열은 흐리게. 합계는 신규 구독만 — 월말 값은 그 달 마지막 수집일 기준이라 더하면 뜻이 없어 '–' */}
            <ActiveMonthsContext.Provider value={[curM]}>
            <PendingMonthsContext.Provider value={tableKeys.includes(THIS_M) ? [THIS_M] : []}>
              <table className="its-table-hover" id="tbNewsletterTrend">
                <colgroup>
                  <col className="col-mo-label" />
                  {tableKeys.map((k) => (
                    <col key={k} className="col-mo-val" />
                  ))}
                  <col className="col-mo-total" />
                </colgroup>
                <thead>
                  <tr>
                    <Th>구분</Th>
                    <MonthHeadCells columns={tableKeys} label={(k) => mLabel(k)} />
                    <Th className="its-num" tip="신규 구독은 표에 보이는 달의 합계, 월말 값은 달마다의 상태라 더하지 않습니다">합계</Th>
                  </tr>
                </thead>
                <tbody>
                  <MonthRow
                    label="신규 구독"
                    columns={tableKeys}
                    value={(k) => fmt(addedAt(k)) + '명'}
                    total={`${fmt(tableKeys.reduce((n, k) => n + addedAt(k), 0))}명`}
                    totalBold
                    onToggle={listIds.length > 1 ? () => setAddedOpen((v) => !v) : undefined}
                    open={addedOpen}
                  />
                  {addedOpen &&
                    listIds.map((id) => (
                      <MonthRow
                        key={id}
                        child
                        label={listNames.get(id) ?? id}
                        columns={tableKeys}
                        value={(k) => fmt(addedAt(k, id)) + '명'}
                        total={`${fmt(tableKeys.reduce((n, k) => n + addedAt(k, id), 0))}명`}
                      />
                    ))}
                  <MonthRow label="월말 구독 중" columns={tableKeys} value={(k) => snapValue(k, 'subscribed')} total="–" />
                  <MonthRow label="월말 수신거부" columns={tableKeys} value={(k) => snapValue(k, 'unsubscribed')} total="–" />
                  {/* 광고 메일을 보낼 수 있는 구독자 (2026-12-08 사용자 결정) — 동의 기록 수집(2026-12-07) 전 달은 '–' */}
                  <MonthRow
                    label="월말 광고 수신 동의"
                    columns={tableKeys}
                    value={(k) => {
                      const v = agreedOf(snapshotOf(daily, k));
                      return v != null ? `${fmt(v)}명` : '–';
                    }}
                    total="–"
                  />
                </tbody>
              </table>
            </PendingMonthsContext.Provider>
            </ActiveMonthsContext.Provider>
          </Card>
        </>
      )}
      <SecSrc sources={NEWSLETTER_SOURCES} />
      {canEdit && (
        <StibeeUploadModal
          reads={uploaded}
          lists={listIds.map((id) => [id, listNames.get(id) ?? id])}
          suggestListOf={(r) => suggestStibeeList(daily, r.sent.slice(0, 10), r.requested)}
          defaultSubjectOf={(r) => mailsOfMonth(r).find((e) => e.sent.slice(0, 16) === r.sent)?.subject || r.title || mailsOfMonth(r).at(-1)?.subject || ''}
          recordedListIdsOf={(r) => mailsOfMonth(r).filter((e) => e.sent.slice(0, 16) === r.sent).map((e) => e.listId)}
          onSave={(row) => postEmail(row)}
          onSaved={savedEmails}
          onClose={() => setUploaded([])}
        />
      )}
      <StibeeGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
      {removing && (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setRemoving(null)}
          title="발송 성과를 지울까요?"
          danger
          description={`${mLabel(removing.month)} ${removing.listName} 기록을 지웁니다. 되돌릴 수 없고, 통계 파일을 다시 올리면 다시 저장됩니다.`}
          confirmLabel="삭제"
          onConfirm={() => removeEmail(removing)}
        />
      )}
    </View>
  );
};
