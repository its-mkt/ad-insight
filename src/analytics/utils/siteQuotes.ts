import type { QuoteRawRow, QuoteRow } from '../../types/dashboard';
import { originGroupOf } from '../../utils/quoteOrigin';
import type { GodomallQuotes } from '../types/analytics';
import { godoCount } from './metrics';

/** 합산 견적의 출처 문구 — siteQuotesOf 가 채운 값인지 가리는 기준이기도 하다 */
export const SITE_QUOTES_SOURCE = '아이티켓·zbyhp·cadkorea·전화문의 합산';

/** 견적 칸 툴팁·각주의 출처 문구 — 합산값을 못 받아 수집기 견적문의 시트(아이티켓 단독)로 대신했으면 그렇게 적는다 */
export const quoteSourceText = (q?: GodomallQuotes | null): string =>
  q?.source === SITE_QUOTES_SOURCE ? SITE_QUOTES_SOURCE : '아이티켓 견적문의 시트 (아이티켓 단독)';

/**
 * 화면별 통계의 견적 건수 — 종합 요약·견적 현황와 같은 값(아이티켓 + zbyhp·cadkorea + 전화문의 합산, 2026-12-02 사용자 요청).
 * 월 합계는 견적 통계(quotes), 일별·접수처별은 견적 원본(quotesRaw)에서 센다. asOf 는 자료가 있는 마지막 날 (진행 중인 달의 전월 동기간 비교 기준)
 */
export function siteQuotesOf(quotes: QuoteRow[], quotesRaw: QuoteRawRow[], asOf: string): GodomallQuotes {
  const monthly: Record<string, number> = {};
  const daily: Record<string, number> = {};
  const bySite: Record<string, Record<string, number>> = {};
  quotes.forEach((r) => (monthly[r.month] = (monthly[r.month] || 0) + r.count));
  quotesRaw.forEach((r) => {
    const day = (r.date || '').slice(0, 10);
    if (!day) return;
    daily[day] = (daily[day] || 0) + 1;
    const m = (bySite[day.slice(0, 7)] ||= {});
    const g = originGroupOf(r);
    m[g] = (m[g] || 0) + 1;
  });
  return { asOf, source: SITE_QUOTES_SOURCE, monthly, daily, bySite };
}

/**
 * 견적 증감의 비교 값 — 진행 중인 달(자료 마지막 날이 그 달)은 전월 1일~같은 날짜, 마감된 달은 전월 전체 (2026-11-19 사용자 결정, 종합 요약과 같음).
 * 일별 값이 없으면 전월 전체
 */
export function quotePrevOf(src: GodomallQuotes | null | undefined, month: string, prevMonth: string | undefined): { prev: number | null; cmpLabel: string } {
  const day = src?.asOf?.startsWith(month) && src.daily ? +src.asOf.slice(8, 10) : 0;
  if (day) return { prev: godoCount(src, prevMonth, day), cmpLabel: '전월 동기간' };
  return { prev: godoCount(src, prevMonth, null), cmpLabel: '전월' };
}
