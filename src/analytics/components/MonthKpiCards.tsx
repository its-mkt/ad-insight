import type { GodomallSignups, MonthData, SiteId, SiteVisitors, SiteVisitorsMonth, ViewTab } from '../types/analytics';
import { dur, fmt, pct } from '../utils/format';
import { godoCount, metricOf } from '../utils/metrics';
import { analyticsHref } from '../../utils/route';
import { VIEW_TITLES } from '../utils/views';
import { KpiCardsGrid, type KpiItem } from './KpiCardsGrid';

interface MonthKpiCardsProps {
  site: SiteId;
  monthData: MonthData;
  /** 비교할 전월 (수집 공백·중간 시작 달이면 null — 그때는 '전월 값 없음') */
  prevMonthData?: MonthData | null;
  /** 카드를 누르면 열 화면 */
  onOpenTab: (tab: ViewTab) => void;
  /** 비교 문구 — 진행 중인 달은 '전월 동기간'(prevMonthData 도 전월 같은 날짜까지), 아니면 '전월' */
  cmpLabel?: string;
  /** 다른 쇼핑몰(zbyhp·cadkorea) 방문자 — 그 달 값이 있으면 방문자·재방문자 카드에 사이트별 줄을 붙인다 (아이티켓 화면만) */
  siteVisitors?: SiteVisitors | null;
  /** 고도몰 회원 DB 가입 수 (아이티켓) — 있으면 회원가입 카드가 이 값을 쓰고, 없으면(온코어·연동 실패) GA4 가입 완료 화면 기준 */
  godoSignups?: GodomallSignups | null;
  /** 비교할 전월 키 (YYYY-MM) — 회원 DB 가입 수의 전월 값을 찾는다 */
  prevKey?: string;
  /** 진행 중인 달의 비교 마지막 날(일) — 회원 DB 가입 수도 전월 같은 날짜까지 센다. 마감된 달은 null */
  cmpDay?: number | null;
}

/** GA4 를 받는 사이트 주소 — 카드 설명에 기준을 적는다 */
const GA4_HOST: Record<SiteId, string> = { itket: 'itket.com', oncore: 'on-core.co.kr' };
/** 사이트별 줄에 붙는 다른 쇼핑몰 — GA4 는 2026-12-02 부터 측정 (그 전 달은 줄을 두지 않는다) */
const EXTRA_SITES = ['zbyhp', 'cadkorea'] as const;

/** 재방문자 — 일별 방문자 합에서 신규 방문자를 뺀 값 (방문자 카드와 같은 일별 합 기준) */
const revisitOf = (m: MonthData): number => Math.max(0, metricOf(m, 'activeUsers') - metricOf(m, 'newUsers'));
/** 다른 쇼핑몰도 같은 기준 — 일별 방문자 합 · 일별 합 − 신규 */
const extraVisitorsOf = (v: SiteVisitorsMonth) => v.daily.reduce((a, r) => a + (r.activeUsers || 0), 0);
const extraRevisitOf = (v: SiteVisitorsMonth) => Math.max(0, extraVisitorsOf(v) - v.daily.reduce((a, r) => a + (r.newUsers || 0), 0));

/**
 * 월 화면 KPI 4장 — 방문자 · 재방문자 · 세션 · 회원가입 (2026-12-02 사용자 요청: 견적 요청 KPI 는 종합 요약과 겹쳐 빼고 방문자를 신규·재방문으로 나눔.
 *   2026-12-03: 페이지뷰는 사이트 구조에 따라 커져 의미가 약해 회원가입으로 바꿈 — 값은 전환 분석 탭의 회원가입 카드와 같은 기준).
 *   견적·가입·주문 건수는 전환 분석 탭에서 본다. 증감은 하나만 — 마감된 달은 전월 전체, 진행 중인 달은 전월 동기간(MonthView 가 전월을 같은 날짜까지 잘라 넘긴다).
 *   방문자·재방문자 카드의 아래 줄은 사이트별(itket | zbyhp | cadkorea) 값 — 그 달 값이 없으면(온코어·11월 이전) 신규·순 방문자 / 재방문 비율 (2026-12-03 사용자 요청: 두 줄은 과함).
 *   큰 값·증감은 itket 그대로 (zbyhp·cadkorea 는 12-02 부터라 전월과 비교할 수 없다).
 */
export function MonthKpiCards({
  site,
  monthData: m,
  prevMonthData: prev,
  onOpenTab,
  cmpLabel = '전월',
  siteVisitors,
  godoSignups,
  prevKey,
  cmpDay = null,
}: MonthKpiCardsProps) {
  const name = (label: string) => `${+m.month.slice(5)}월 ${label}${m.partial ? ' (진행 중)' : ''}`;
  const link = (tab: ViewTab) => ({
    href: analyticsHref(site, { tab, q: '' }),
    title: `${VIEW_TITLES[tab]}에서 자세히 보기`,
    onOpen: () => onOpenTab(tab),
  });
  // 그 달 값을 받은 다른 쇼핑몰 (아이티켓 화면만)
  const extras = site === 'itket' ? EXTRA_SITES.flatMap((s) => (siteVisitors?.[s]?.[m.month] ? [[s, siteVisitors[s][m.month]] as const] : [])) : [];
  const basis = `${GA4_HOST[site]} GA4 기준${extras.length ? ' · 사이트별 줄의 zbyhp·cadkorea 는 각 쇼핑몰 GA4 (2026-12-02 부터 측정)' : ''}`;
  /** 사이트별 줄 — itket 값과 다른 쇼핑몰 값 (받은 사이트가 없으면 undefined → 원래 보조 줄) */
  const siteLine = (itket: number, of: (v: SiteVisitorsMonth) => number): KpiItem['detail'] =>
    extras.length ? [['itket', `${fmt(itket)}명`], ...extras.map(([s, v]): [string, string] => [s, `${fmt(of(v))}명`])] : undefined;

  // 방문자당 체류시간 — 진행 중인 달은 일별 합산 기준 (전월 비교 없이 아래 줄 값으로만 쓴다)
  const daySum = (k: 'userEngagementDuration' | 'activeUsers') => m.daily.reduce((a, r) => a + (r[k] || 0), 0);
  const curDur = m.partial
    ? (daySum('activeUsers') ? daySum('userEngagementDuration') / daySum('activeUsers') : 0)
    : (m.total.activeUsers ? m.total.userEngagementDuration / m.total.activeUsers : 0);

  const visitors = metricOf(m, 'activeUsers');
  const newUsers = metricOf(m, 'newUsers');
  const revisit = revisitOf(m);
  const sessions = metricOf(m, 'sessions');
  // 회원가입 — 회원 DB(아이티켓) 값이 있으면 그것, 없으면 GA4 가입 완료 화면 (전환 분석 탭과 같은 기준)
  const godoSign = godoCount(godoSignups, m.month, null);
  const signups = godoSign ?? metricOf(m, 'signups');
  const prevSignups = !prev ? null : godoSign != null ? godoCount(godoSignups, prevKey ?? prev.month, cmpDay) : metricOf(prev, 'signups');

  const items: KpiItem[] = [];

  // 1. 방문자 — 아래 줄: 사이트별 값 (없으면 신규 · 순 방문자)
  items.push({
    label: name('방문자'),
    value: visitors,
    unit: '명',
    cur: visitors,
    prev: prev ? metricOf(prev, 'activeUsers') : null,
    cmpLabel,
    detail: siteLine(visitors, extraVisitorsOf) ?? [
      ['신규', `${fmt(newUsers)}명`],
      ['순 방문자', `${fmt(m.total.activeUsers)}명`],
    ],
    title: `일별 방문자 합산 (고도몰 통계와 같은 방식) · 순 방문자는 그 달 같은 사람을 한 번만 센 값 · ${basis}`,
    link: link('conversion'),
  });

  // 2. 재방문자 — 아래 줄: 사이트별 값 (없으면 재방문 비율)
  items.push({
    label: name('재방문자'),
    value: revisit,
    unit: '명',
    cur: revisit,
    prev: prev ? revisitOf(prev) : null,
    cmpLabel,
    detail: siteLine(revisit, extraRevisitOf) ?? [['재방문 비율', pct(revisit, visitors)]],
    title: `일별 방문자 합 − 신규 방문자 · ${basis}`,
    link: link('conversion'),
  });

  // 3. 세션 — 아래 줄: 참여율 · 방문자당 체류시간
  items.push({
    label: name('세션'),
    value: sessions,
    unit: '회',
    cur: sessions,
    prev: prev ? metricOf(prev, 'sessions') : null,
    cmpLabel,
    detail: [
      ['참여율', pct(m.total.engagedSessions || 0, m.total.sessions)],
      ['방문자당 체류', dur(curDur)],
    ],
    link: link('conversion'),
  });

  // 4. 회원가입 — 아래 줄: 신규 방문자 대비 가입 비율
  items.push({
    label: name('회원가입'),
    value: signups,
    unit: '건',
    cur: signups,
    prev: prevSignups,
    cmpLabel,
    detail: [['신규 방문자 대비', pct(signups, newUsers)]],
    title: `${godoSign != null ? '고도몰 회원 DB 가입일 기준' : 'GA4 가입 완료 화면(/member/join_ok.php)을 본 사용자 기준'} · 신규 방문자 대비는 가입 ÷ 신규 방문자 (${GA4_HOST[site]})`,
    link: link('conversion'),
  });

  return <KpiCardsGrid items={items} id="kpisMonth" ariaLabel="월간 핵심 성과 지표" />;
}
