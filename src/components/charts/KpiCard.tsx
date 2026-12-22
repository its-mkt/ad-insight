import React, { createContext, useContext } from 'react';
import { KpiCard as ItsKpiCard, KpiSection as ItsKpiSection, KpiSubValue, KpiDetailItems, type KpiCardProps as ItsKpiCardProps } from '@its-mkt/its-ui';
import type { ViewId } from '../../types/dashboard';
import { VIEW_TITLES } from '../../utils/constants';
import { Muted } from '../common/Muted';
import { viewLinkProps } from '../common/ViewLink';
import { fmt, fmtWon, pct } from '../../utils/format';
import { PHONE_ORIGIN_GROUP } from '../../utils/quoteOrigin';

// 지표 카드 보조 값·보조 줄·빈 카드는 its-ui 것을 그대로 쓴다 (클래스 .its-kpi-section · .its-kpi-card)
export { KpiSubValue, KpiDetailItems, KpiPlaceholder } from '@its-mkt/its-ui';

/** 묶음이 목록 아래에 한 번만 적는 비교 기준 — 카드의 cmpLabel 이 이와 다르면 휴대폰에서도 그 카드에 기준을 남긴다 */
const KpiCmpContext = createContext<string | undefined>(undefined);

/**
 * 지표 카드 묶음 (its-ui KpiSection) — PC 는 카드 여러 열, 휴대폰 배치는 한 상자 안의 목록(.kpi-list, 2026-12-22 사용자 결정, 모든 화면 공통).
 * 휴대폰에서는 줄마다 반복되는 비교 기준·"(진행 중)" 을 목록 아래 한 줄로 모아 적는다
 */
export const KpiSection: React.FC<{
  id?: string;
  className?: string;
  /** 카드들이 함께 쓰는 비교 기준 ("전월 동기간") — 휴대폰 목록 아래에 "증감은 ○○ 대비" 로 한 번만 보인다 */
  cmpLabel?: string;
  /** 진행 중인 기간 — 휴대폰에서 이름 뒤 "(진행 중)" 을 빼고 목록 아래에 적는다 */
  pending?: boolean;
  /** 이름이 긴 보기(연간·일·기간) — 휴대폰에서 이름을 조금 작게 보인다 */
  longLabel?: boolean;
  /** 휴대폰 목록 아래 오른쪽에 둘 것 (더보기 버튼) */
  more?: React.ReactNode;
  children: React.ReactNode;
}> = ({ id, className, cmpLabel, pending = false, longLabel = false, more, children }) => {
  const note = [pending && '진행 중', cmpLabel && `증감은 ${cmpLabel.replace(/ 대비$/, '')} 대비`].filter(Boolean).join(' · ');
  return (
    <KpiCmpContext.Provider value={cmpLabel}>
      <ItsKpiSection id={id} className={['kpi-list', pending && 'kpi-pending', longLabel && 'kpi-long-label', className].filter(Boolean).join(' ')}>
        {children}
      </ItsKpiSection>
      {(note || more) && (
        <div className="kpi-more">
          {note && <Muted small>{note}</Muted>}
          {more}
        </div>
      )}
    </KpiCmpContext.Provider>
  );
};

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
export const KpiCard: React.FC<KpiCardProps> = ({ to, className, ...props }) => {
  const baseCmp = useContext(KpiCmpContext);
  // 비교 값이 없는 카드는 "– 전년 동기 값 없음" 을 그대로 남긴다 ('–' 만 남으면 큰 값 앞에서 음수처럼 읽힌다)
  const ownCmp = !!props.cmpLabel && (props.cmpLabel !== baseCmp || props.cur == null || !props.prev);
  const rest = { ...props, className: [ownCmp && 'kpi-cmp-own', className].filter(Boolean).join(' ') || undefined };
  if (!to) return <ItsKpiCard {...rest} />;
  return (
    <ItsKpiCard
      {...rest}
      {...viewLinkProps(to)}
      tip={`${VIEW_TITLES[to]}에서 자세히 보기|${VIEW_TIPS[to] ?? '눌러서 관련 화면으로 이동합니다.'}`}
    />
  );
};

/** CPA 카드 이름 "견적당 광고비 (CPA)" — 휴대폰 목록에서는 이름이 꺾이지 않게 뜻이 같은 "(CPA)" 를 뺀다 (앞에 기간을 붙여 쓴다) */
export const CpaLabel: React.FC = () => <>견적당 광고비<span className="kpi-label-extra"> (CPA)</span></>;

/** 견적 카드 값 — "견적 48건/판매 3건" 꼴로, 판매 건수는 흐리게. 판매 값이 없으면 '–' */
export const QuoteSalesValue: React.FC<{
  /** 견적 건수 */
  quotes: number;
  /** 같은 기간 고도몰 판매 건수 (수집 범위 밖이면 null) */
  sales: number | null;
}> = ({ quotes, sales }) => <KpiSubValue main={`${fmt(quotes)}건`} sub={`/${sales === null ? '–' : `${fmt(sales)}건`}`} />;

/** 견적 카드 보조 줄 — 접수처별 건수 (originGroupCounts). KpiDetailItems 와 같은 모양이고, 휴대폰 목록에서는 한 줄에 들어가게 '전화/톡플러스' 를 '전화/톡' 으로 줄인다 */
export const OriginCountsDetail: React.FC<{
  /** [접수처, 건수] 목록 */
  items: [string, number][];
}> = ({ items }) => (
  <>
    {items.map(([name, count], i) => (
      <React.Fragment key={name}>
        {i > 0 && <i>|</i>}
        <p>
          {name === PHONE_ORIGIN_GROUP ? <>전화/톡<span className="kpi-label-extra">플러스</span></> : name} <b>{fmt(count)}</b>
        </p>
      </React.Fragment>
    ))}
  </>
);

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
