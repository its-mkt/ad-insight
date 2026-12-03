export interface CatEfficiencyItem {
  k: string;
  cost: number;
  prevCost: number;
  quotes: number;
  clk: number;
  conv: number;
  cpa: number | null;
  /** 광고 유입 견적 (유입 경로가 네이버(광고)·구글(광고)) — 유입 경로를 기록하기 시작한 달부터 */
  adQuotes: number;
  /** 광고 유입 견적당 광고비 — 유입 경로를 기록한 달의 광고비 ÷ 광고 유입 견적. 견적이 없으면 null */
  adCpa: number | null;
  /** adCpa 의 분자 — 유입 경로를 기록한 달의 광고비 (1차 합산용) */
  adCost: number;
  share: number;
}
