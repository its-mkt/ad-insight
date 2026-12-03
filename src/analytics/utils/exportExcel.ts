import type { DashboardPayload, GodomallQuotes } from '../types/analytics';
import type { XlsxSheet } from '../../utils/xlsx';
import { ymLabel as mo } from '../../utils/allPeriod';
import { metricOf, okM } from './metrics';

export interface GaSheetOptions {
  /** 내보낼 달 ('YYYY-MM', 오래된 순) */
  months: string[];
  sheets: string[];
  /** 견적 실접수 — 달별·날짜별 건수 (아이티켓은 광고 인사이트와 같은 합산값). 없으면 수집기 웹앱의 견적문의 값 */
  quotes?: Pick<GodomallQuotes, 'monthly' | 'daily'> | null;
  /** 진행 중인 달을 어디까지 셌는지 (뷰어는 어제) — 그 뒤 날짜는 빼고, 달 합계로만 받는 값(유입·페이지·상품)은 그 달을 뺀다 */
  cutoffDay?: string;
}

const avgSec = (dur: number, users: number) => (users ? Math.round(dur / users) : 0);

/**
 * 화면별 통계(GA4·고도몰) 시트 — 달마다 수집기 웹앱이 준 값 그대로 (추정으로 채우지 않는다).
 * 여러 달이면 한 시트에 '월' 열을 붙여 달마다 이어 쓴다 (TOP 50 은 달마다의 순위).
 */
export function buildGaSheets(data: DashboardPayload, { months, sheets, quotes, cutoffDay }: GaSheetOptions): XlsxSheet[] {
  const out: XlsxSheet[] = [];
  const cutM = cutoffDay?.slice(0, 7);
  // 합산 견적(quotes)이 있으면 그것만 쓴다 — 빈 날·달을 수집기 견적문의 시트(아이티켓 단독)로 채우면 한 열에 두 기준이 섞인다
  const quoteFrom = quotes ? Object.keys(quotes.monthly).sort()[0] ?? '' : '';
  const quoteMonth = (k: string) => (quotes ? quotes.monthly[k] ?? (quoteFrom && k >= quoteFrom ? 0 : '') : data.godoQuotes?.monthly?.[k]);
  const quoteDay = (d: string) => (quotes ? quotes.daily?.[d] ?? 0 : data.godoQuotes?.daily?.[d] ?? 0);
  const signMonth = (k: string) => data.godoSignups?.monthly?.[k];
  const got = months.filter((k) => okM(data.months, k));
  /** 달 합계로만 받는 값을 쓸 수 있는 달 — 뷰어는 진행 중인 달(오늘 값이 섞임)을 뺀다 */
  const closedOk = got.filter((k) => !(cutM && k >= cutM));

  if (sheets.includes('gaKpi')) {
    const rows: XlsxSheet['rows'] = [['월', '방문자 (일별 합산)', '순 방문자 (월 중복제거)', '신규 방문자', '세션', '페이지뷰', '회원가입 (실가입)', '견적요청 (실접수)', '평균 체류시간(초)']];
    months.forEach((k) => {
      const m = okM(data.months, k);
      if (!m) return void rows.push([mo(k), '미수집', '', '', '', '', signMonth(k) ?? '', quoteMonth(k) ?? '', '']);
      if (cutM && k === cutM) {
        // 뷰어 — 일별 값을 마지막 날까지만 더한다 (월 중복제거·체류시간은 달 합계뿐이라 빈칸)
        const days = (m.daily || []).filter((d) => d.date <= cutoffDay!);
        const sum = (f: 'activeUsers' | 'newUsers' | 'sessions' | 'screenPageViews') => days.reduce((a, d) => a + (d[f] || 0), 0);
        rows.push([mo(k), sum('activeUsers'), '', sum('newUsers'), sum('sessions'), sum('screenPageViews'), signMonth(k) ?? '', quoteMonth(k) ?? '', '']);
        return;
      }
      if (cutM && k > cutM) return;
      rows.push([
        mo(k),
        metricOf(m, 'activeUsers'),
        m.total.activeUsers,
        metricOf(m, 'newUsers'),
        metricOf(m, 'sessions'),
        metricOf(m, 'screenPageViews'),
        signMonth(k) ?? metricOf(m, 'signups'),
        quoteMonth(k) ?? m.conv?.total?.estimate?.sessions ?? '',
        avgSec(m.total.userEngagementDuration, m.total.activeUsers),
      ]);
    });
    out.push({ name: 'GA4 방문 요약', rows });
  }

  if (sheets.includes('gaDaily')) {
    const rows: XlsxSheet['rows'] = [['날짜', '방문자', '신규 방문자', '세션', '페이지뷰', '회원가입', '견적요청 (실접수)', '평균 체류시간(초)']];
    got.forEach((k) => {
      const m = data.months[k];
      (m.daily || [])
        .filter((d) => !cutoffDay || d.date <= cutoffDay)
        .forEach((d) => {
          rows.push([
            d.date,
            d.activeUsers || 0,
            d.newUsers || 0,
            d.sessions || 0,
            d.screenPageViews || 0,
            (m.signups || []).find((s) => s.date === d.date)?.count || 0,
            quoteDay(d.date),
            avgSec(d.userEngagementDuration, d.activeUsers),
          ]);
        });
    });
    out.push({ name: 'GA4 일별 추이', rows });
  }

  if (sheets.includes('gaConv')) {
    // 전환 이름은 달마다 같지 않을 수 있어 모든 달의 이름을 모아 열로 둔다
    const defs = [...new Map(closedOk.flatMap((k) => data.months[k].conv?.defs || []).map((d) => [d.id, d])).values()];
    const rows: XlsxSheet['rows'] = [['월', '유입 매체', '세션', '방문자', ...defs.map((d) => d.name), '전체 전환', '전환율(%)']];
    closedOk.forEach((k) => {
      const m = data.months[k];
      if (!m.conv || !m.sources) return;
      const maps = Object.fromEntries(defs.map((d) => [d.id, new Map((m.conv?.byMedium?.[d.id] || []).map((r) => [r.k, r.s]))]));
      m.sources.forEach((src) => {
        const vals = defs.map((d) => maps[d.id]?.get(src.sessionSourceMedium) || 0);
        const total = vals.reduce((a, n) => a + n, 0);
        rows.push([mo(k), src.sessionSourceMedium, src.sessions, src.activeUsers, ...vals, total, src.sessions ? +((total / src.sessions) * 100).toFixed(2) : 0]);
      });
    });
    out.push({ name: 'GA4 유입 매체·전환', rows });
  }

  if (sheets.includes('gaPages')) {
    const rows: XlsxSheet['rows'] = [['월', '순위', '페이지 경로', '상품명(매핑)', '조회수', '방문자', '평균 체류시간(초)']];
    closedOk.forEach((k) => {
      (data.months[k].pages || []).slice(0, 50).forEach((p, i) => {
        const no = p.pagePath.match(/[?&]goodsNo=(\d+)/)?.[1];
        rows.push([mo(k), i + 1, p.pagePath, (no && data.names?.goods?.[no]) || '', p.screenPageViews, p.activeUsers, avgSec(p.userEngagementDuration, p.activeUsers)]);
      });
    });
    out.push({ name: 'GA4 인기 페이지', rows });
  }

  if (sheets.includes('gaGoods')) {
    const rows: XlsxSheet['rows'] = [['월', '순위', '상품명', '상품번호', '조회수']];
    closedOk.forEach((k) => {
      (data.months[k].goods || []).slice(0, 50).forEach((g, i) => rows.push([mo(k), i + 1, data.names?.goods?.[g.id] || `상품 #${g.id}`, g.id, g.views]));
    });
    out.push({ name: 'GA4 조회 상품', rows });
  }

  return out;
}
