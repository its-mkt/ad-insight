import React from 'react';
import { KpiCard as ItsKpiCard, KpiSubValue, KpiDetailItems, type KpiCardProps as ItsKpiCardProps } from '@its-mkt/its-ui';
import type { ViewId } from '../../types/dashboard';
import { VIEW_TITLES } from '../../utils/constants';
import { navigateTo, parseRoute, routePath } from '../../utils/route';
import { fmt, fmtWon, pct } from '../../utils/format';

// 지표 카드 묶음·보조 값·보조 줄·빈 카드는 its-ui 것을 그대로 쓴다 (클래스 .its-kpi-section · .its-kpi-card)
export { KpiSubValue, KpiDetailItems, KpiPlaceholder, KpiSection } from '@its-mkt/its-ui';

interface KpiCardProps extends ItsKpiCardProps {
  /** 누르면 이동할 화면 — 카드 전체가 그 화면으로 가는 링크가 된다 (기간 선택은 화면 간에 공유된다). 주면 href·onClick·tip 은 이 값으로 정한다 */
  to?: ViewId;
}

/** 링크 카드에 마우스를 올리면 보여 줄 "이동할 화면에서 볼 수 있는 내용" — 공용 툴팁(TipHost) 설명 */
const VIEW_TIPS: Partial<Record<ViewId, string>> = {
  ads: '매체별, 광고 형태별 월 광고비 추이와 일평균 광고비, MDF 소진, 집행 상세 표를 볼 수 있습니다.',
  quotes: '월별 접수 견적을 카테고리, 담당자별로 나눠 보고 유입 매체와 접수처 비중을 볼 수 있습니다.',
  'cat-efficiency': '카테고리별 광고비, 클릭, 총 접수 견적, 견적전환율, CPA를 비교해 효율이 좋은 카테고리를 볼 수 있습니다.',
  keywords: '광고그룹별 키워드의 광고비, 클릭, 전환과 운영 중인 소재를 볼 수 있습니다.',
  analytics: '유입 매체별 방문과 전환(GA4 기준), 페이지별 성과, 실시간 접속을 볼 수 있습니다.',
  survey: '견적 신청서 설문의 만족도 별점, 응답률, 개선 의견을 볼 수 있습니다.',
  newsletter: '주소록별 구독자와 신규 구독, 발송한 뉴스레터의 오픈율과 클릭률을 볼 수 있습니다.',
};

/**
 * 지표 카드 (its-ui KpiCard) — to 를 주면 이 서비스의 화면 주소로 가는 링크 카드가 되고,
 * 그냥 누르면 새로고침 없이 이동한다 (새 탭·창으로 여는 경우는 브라우저에 맡긴다)
 */
export const KpiCard: React.FC<KpiCardProps> = ({ to, ...rest }) => {
  if (!to) return <ItsKpiCard {...rest} />;
  const href = routePath(parseRoute().site, to);
  return (
    <ItsKpiCard
      {...rest}
      href={href}
      tip={`${VIEW_TITLES[to]}에서 자세히 보기|${VIEW_TIPS[to] ?? '눌러서 관련 화면으로 이동합니다.'}`}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
        e.preventDefault();
        navigateTo(href);
        // 화면이 바뀐 뒤 새 화면의 맨 위부터 보이게 한다
        window.scrollTo({ top: 0 });
      }}
    />
  );
};

/** 견적 카드 값 — "견적 48건/판매 3건" 꼴로, 판매 건수는 흐리게. 판매 값이 없으면 '–' */
export const QuoteSalesValue: React.FC<{
  /** 견적 건수 */
  quotes: number;
  /** 같은 기간 고도몰 판매 건수 (수집 범위 밖이면 null) */
  sales: number | null;
}> = ({ quotes, sales }) => <KpiSubValue main={`${fmt(quotes)}건`} sub={`/${sales === null ? '–' : `${fmt(sales)}건`}`} />;

/** CPA 카드 보조 줄 — "광고비 N원 | 견적 N건" */
export const KpiSpendQuoteDetail: React.FC<{
  /** 광고비(원) */
  spend: number;
  /** 견적 건수 */
  quotes: number;
}> = ({ spend, quotes }) => <KpiDetailItems items={[['광고비', fmtWon(spend)], ['견적', `${fmt(quotes)}건`]]} />;

/** 표·목록의 증감 글자 (▲▼) — 비율(%)이면 points 로 차이를 %p 로 보인다 */
export const DeltaSpan: React.FC<{
  a?: number | null;
  b?: number | null;
  /** a·b 가 비율(%)일 때 증감률 대신 차이를 %p 로 보인다 (비중 등) */
  points?: boolean;
}> = ({ a, b, points }) => {
  if (points) {
    if (a == null || b == null) return <>–</>;
    const d = Math.round((a - b) * 10) / 10;
    if (!d) return <>–</>;
    return <span className={`d ${d > 0 ? 'up' : 'down'}`}>{d > 0 ? '▲' : '▼'} {Math.abs(d)}%p</span>;
  }
  const p = pct(a, b);
  if (!p) return <>–</>;
  return <span className={`d ${p.cls}`}>{p.txt}</span>;
};
