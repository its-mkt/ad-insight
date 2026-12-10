import type { NamesMap, PageAnalysisResult } from '../types/analytics';
import type { KpiItem } from '../components/KpiCardsGrid';
import { dur, fmt, pct } from './format';
import { prevKey } from './metrics';
import { compareLabelOf, daysBetween } from '../../utils/dayRange';
import { pageLabelOf } from './pageNames';

/** 결과의 기간 이름 — 일·기간 조회면 '12.1' · '11.10~11.16', 아니면 '12월' (KPI 이름 앞에 붙인다) */
export function pagePeriodName(result: PageAnalysisResult): string {
  const { from, to, month } = result;
  if (from && to) {
    const d = (k: string) => `${+k.slice(5, 7)}.${+k.slice(8, 10)}`;
    return from === to ? d(from) : `${d(from)}~${d(to)}`;
  }
  return month ? `${+month.slice(5)}월` : '';
}

/**
 * 쿼리(URL, 상품번호 등)로부터 화면 표시용 제목과 부제목을 도출합니다.
 */
export function resolvePageTitle(
  query: string,
  names?: NamesMap,
): { title: string; sub: string } {
  let title = query;
  let sub = '';

  const goodsMatch =
    query.match(/[?&]goodsNo=(\d+)/) || query.match(/^goodsNo=(\d+)/);

  if (goodsMatch && names?.goods?.[goodsMatch[1]]) {
    title = names.goods[goodsMatch[1]];
    sub = `상품번호 #${goodsMatch[1]} · ${query}`;
  } else {
    // 경로 이름표 (홈·상품 목록·카테고리 목록·소개 페이지 등, utils/pageNames)
    const l = pageLabelOf(query, names);
    if (l.sub) {
      title = l.title;
      sub = query;
    }
  }

  return { title, sub };
}

/**
 * 페이지 분석 결과로부터 일별 날짜 목록과 조회수 배열을 생성합니다.
 */
export function buildPageDailySeries(
  result: PageAnalysisResult,
  targetMonth: string,
): { dates: string[]; views: number[] } {
  const dmapOf = () => Object.fromEntries((result.daily || []).map((x) => [x.date, x.screenPageViews]));
  // 일·기간 조회는 고른 날짜만
  if (result.from && result.to) {
    const dm = dmapOf();
    const dates = daysBetween(result.from, result.to);
    return { dates, views: dates.map((d) => dm[d] || 0) };
  }
  const days = result.partial
    ? +new Date()
        .toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' })
        .slice(8)
    : new Date(+targetMonth.slice(0, 4), +targetMonth.slice(5), 0).getDate();

  const dmap: Record<string, { date: string; screenPageViews: number }> = {};
  (result.daily || []).forEach((x) => {
    dmap[x.date] = x;
  });

  const dates = Array.from(
    { length: days },
    (_, i) => `${targetMonth}-${String(i + 1).padStart(2, '0')}`,
  );
  const views = dates.map((d) => (dmap[d] ? dmap[d].screenPageViews : 0));

  return { dates, views };
}

/**
 * 페이지 분석 상단 5대 핵심 KPI 아이템 배열을 생성합니다.
 */
/**
 * 페이지 분석 KPI 4장 — 월 화면과 같은 규칙(ad-insight KpiCard): 이름에 기간, 단위, 비교 하나(전월), 아래 줄.
 * 마감된 달의 조회수·방문자는 페이지 월별 값(monthly)과, 처음 들어온 방문·방문자당 체류는 전월 조회(result.prevSame)와 비교한다 (진행 중인 달은 두 지표를 비교하지 않음).
 * 진행 중인 달은 전월 동기간(전월 1일~같은 날짜, result.prevSame) 비교 — 방문자 증감은 양쪽 모두 일별 방문자 합으로 잰다 (2026-12-02)
 * 일·기간 조회(result.from·to)는 전월 같은 날짜 구간(31일 넘으면 직전 기간, result.prevSame)과 비교 — 방문자는 양쪽 모두 그 구간의 방문자 수
 */
export function buildPageKpis(result: PageAnalysisResult): KpiItem[] {
  const t = result.total || {};
  const views = t.screenPageViews || 0;
  const users = t.activeUsers || 0;
  const sessions = t.sessions || 0;
  const month = result.month || '';
  const period = pagePeriodName(result);
  const name = (label: string) => (period ? `${period} ` : '') + label + (result.partial ? ' (진행 중)' : '');
  const prevRow = month ? (result.monthly || []).find((r) => r.month === prevKey(month)) : undefined;
  const range = !!(result.from && result.to);
  const mtd = !!result.partial && !range;
  const cmpLabel = range ? compareLabelOf({ from: result.from!, to: result.to! }) : mtd ? '전월 동기간' : '전월';
  const ps = result.prevSame;
  const dayUsers = (result.daily || []).every((r) => typeof r.activeUsers === 'number')
    ? (result.daily || []).reduce((a, r) => a + (r.activeUsers || 0), 0)
    : null;
  const entry = result.entry || { sessions: 0, conv: {} as Record<string, number> };
  const entryConv = Object.values(entry.conv || {}).reduce((a, n) => a + n, 0);

  return [
    {
      label: name('조회수'),
      value: views,
      unit: '회',
      cur: views,
      prev: range || mtd ? ps?.screenPageViews ?? null : prevRow ? prevRow.screenPageViews : null,
      cmpLabel,
      detail: [['방문자당', users ? `${(views / users).toFixed(1)}회` : '―']],
    },
    {
      label: name('방문자'),
      value: users,
      unit: '명',
      cur: mtd ? dayUsers : users,
      prev: range ? ps?.activeUsers ?? null : mtd ? (dayUsers != null ? ps?.activeUsers ?? null : null) : prevRow ? prevRow.activeUsers : null,
      cmpLabel,
      detail: [['세션', `${fmt(sessions)}회`]],
      title: range ? '전월 같은 날짜 구간의 방문자와 비교' : mtd ? '증감은 일별 방문자 합 기준 (전월 1일~같은 날짜와 비교)' : undefined,
    },
    {
      label: name('처음 들어온 방문'),
      value: entry.sessions,
      unit: '회',
      // 일·기간·마감된 달은 비교 조회 값과 비교, 진행 중인 달은 같은 날짜까지 자를 수 없어 비교하지 않는다 (기기별 현황와 같은 규칙)
      cur: entry.sessions,
      prev: mtd ? null : ps?.entrySessions ?? null,
      cmpLabel: mtd ? undefined : cmpLabel,
      detail: [
        ['전환', `${fmt(entryConv)}건`],
        ['전환율', pct(entryConv, entry.sessions)],
      ],
      title: '이 페이지로 처음 들어온(랜딩) 세션과 그중 전환 완료 화면까지 간 세션',
    },
    {
      label: name('방문자당 체류'),
      value: dur(users ? (t.userEngagementDuration || 0) / users : 0),
      cur: users ? (t.userEngagementDuration || 0) / users : null,
      prev: mtd ? null : ps?.engagePerUser ?? null,
      cmpLabel: mtd ? undefined : cmpLabel,
      detail: [['세션당', dur(sessions ? (t.userEngagementDuration || 0) / sessions : 0)]],
    },
  ];
}
