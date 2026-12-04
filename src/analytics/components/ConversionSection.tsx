import { useEffect, useMemo, useState } from 'react';
import { LIST_LIMIT, ShowMoreButton } from '../../components/common/MoreButton';
import { goodsNoOf, pageLabelOf, SHOP_PATH, siteHref } from '../utils/pageNames';
import { SiteLinkTd, SiteLinkTh } from './SiteLink';
import { WEEKDAY_LABELS as WD } from '../../utils/dayRange';
import { ga4ChannelLabel, ga4SourceLabel } from '../../utils/ga4Source';
import type {
  ConvByKey,
  ConversionDef,
  MonthData,
  NamesMap,
} from '../types/analytics';
import { fmt, pct } from '../utils/format';
import { CONV_BY } from '../utils/metrics';
import { CardHeader } from './CardHeader';
import { Card } from './Card';
import { ProgressBar } from './ProgressBar';
import { SegmentedControl } from './SegmentedControl';
import { TableFootnote } from '../../components/common/TableFootnote';
import { TableWrap } from './TableWrap';
import { NumTd } from '../../components/common/TableRows';
import { Muted } from '../../components/common/Muted';
import { Th } from '../../components/common/Th';

interface ConversionSectionProps {
  monthData: MonthData;
  names: NamesMap;
  /** 견적이 여러 사이트·전화문의를 합치는 사이트(아이티켓)면 true — 표가 itket.com GA4 만이라는 각주를 붙인다 */
  multiSiteNote?: boolean;
  convBy: ConvByKey;
  onChangeConvBy: (by: ConvByKey) => void;
  onOpenPage: (query: string) => void;
  /** 쇼핑몰 주소 (예: https://itket.com) — 줄마다 '새 탭에서 페이지 열기' 아이콘 */
  siteUrl?: string;
}

interface IntegratedRow {
  k: string;
  n: number;
  u?: number;
  convs: Record<string, number>;
  totalConv: number;
}

/** 표에 담는 최대 줄 — 처음엔 LIST_LIMIT(10)줄, '더보기'로 여기까지 (2026-12-03) */
const ROW_CAP = 50;

function getDefShortName(d: ConversionDef): string {
  if (d.id === 'estimate') return '견적 요청';
  if (d.id === 'signup') return '회원가입';
  if (d.id === 'order') return '주문';
  return d.name.replace(/\s*완료\s*$/, '') || d.name;
}

function buildConversionRows(
  monthData: MonthData,
  convBy: ConvByKey,
  defs: ConversionDef[],
): IntegratedRow[] {
  const c = monthData.conv;
  if (!c) return [];

  // 1. 유입 매체
  if (convBy === 'byMedium') {
    const maps: Record<string, Map<string, number>> = {};
    for (const d of defs) {
      maps[d.id] = new Map((c.byMedium?.[d.id] || []).map((r) => [r.k, r.s]));
    }
    return (monthData.sources || []).slice(0, ROW_CAP).map((x) => {
      const convs: Record<string, number> = {};
      let totalConv = 0;
      for (const d of defs) {
        const s = maps[d.id]?.get(x.sessionSourceMedium) || 0;
        convs[d.id] = s;
        totalConv += s;
      }
      return {
        k: x.sessionSourceMedium,
        n: x.sessions,
        u: x.activeUsers,
        convs,
        totalConv,
      };
    });
  }

  // 2. 채널
  if (convBy === 'byChannel') {
    const maps: Record<string, Map<string, number>> = {};
    for (const d of defs) {
      maps[d.id] = new Map((c.byChannel?.[d.id] || []).map((r) => [r.k, r.s]));
    }
    return (monthData.channels || []).slice(0, ROW_CAP).map((x) => {
      const convs: Record<string, number> = {};
      let totalConv = 0;
      for (const d of defs) {
        const s = maps[d.id]?.get(x.sessionDefaultChannelGroup) || 0;
        convs[d.id] = s;
        totalConv += s;
      }
      return {
        k: x.sessionDefaultChannelGroup,
        n: x.sessions,
        u: x.activeUsers,
        convs,
        totalConv,
      };
    });
  }

  // 3. 날짜 — 예전 GA4 요약 탭의 일별 추이를 합침 (2026-12-03). 세션·방문자는 GA4 일별 값, 전환은 전환 항목별 일별 세션(conv.daily). 날짜 순서 그대로 전부
  if (convBy === 'byDate') {
    const maps: Record<string, Map<string, number>> = {};
    for (const d of defs) {
      maps[d.id] = new Map((c.daily?.[d.id] || []).map((r) => [r.date, r.count]));
    }
    return monthData.daily.map((x) => {
      const convs: Record<string, number> = {};
      let totalConv = 0;
      for (const d of defs) {
        const s = maps[d.id]?.get(x.date) || 0;
        convs[d.id] = s;
        totalConv += s;
      }
      return { k: x.date, n: x.sessions, u: x.activeUsers, convs, totalConv };
    });
  }

  // 4. 이벤트 기반 집계 (랜딩, 상품, 캠페인)
  const map = new Map<string, { k: string; n: number; convs: Record<string, number> }>();
  for (const d of defs) {
    const rows = c[convBy as 'byCampaign' | 'byLanding' | 'byGoods']?.[d.id] || [];
    for (const r of rows) {
      if (!map.has(r.k)) {
        map.set(r.k, { k: r.k, n: r.n, convs: {} });
      }
      const item = map.get(r.k)!;
      item.convs[d.id] = r.s;
      if (r.n > item.n) item.n = r.n;
    }
  }

  const merged = Array.from(map.values()).map((r) => {
    let totalConv = 0;
    for (const d of defs) {
      totalConv += r.convs[d.id] || 0;
    }
    return {
      k: r.k,
      n: r.n,
      convs: r.convs,
      totalConv,
    };
  });

  merged.sort((a, b) => b.totalConv - a.totalConv || b.n - a.n);
  return merged.slice(0, ROW_CAP);
}

const FALLBACK_DEFS: ConversionDef[] = [
  { id: 'estimate', name: '견적 요청', path: '/dbk/dbk_estimate_complete.php' },
  { id: 'signup', name: '회원가입 완료', path: '/member/join_ok.php' },
  { id: 'order', name: '주문 완료', path: '/order/order_end.php' },
];

export function ConversionSection({
  monthData,
  names,
  multiSiteNote = false,
  convBy,
  onChangeConvBy,
  onOpenPage,
  siteUrl = '',
}: ConversionSectionProps) {
  const c = monthData.conv;
  const defs = c?.defs || FALLBACK_DEFS;
  // 세션 기준 줄(방문자 칸·막대는 세션) — 유입 매체·채널·날짜
  const isSourceBased = convBy === 'byMedium' || convBy === 'byChannel' || convBy === 'byDate';
  const rows = useMemo(
    () => (c ? buildConversionRows(monthData, convBy, defs) : []),
    [monthData, convBy, defs, c],
  );

  // 처음엔 10줄만 — 기준(유입 매체·채널…)이나 달을 바꾸면 다시 접는다. 날짜는 시간 순서라 접지 않는다
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [monthData.month, convBy]);
  const foldable = convBy !== 'byDate';
  const expanded = !foldable || open;
  const shownRows = expanded ? rows : rows.slice(0, LIST_LIMIT);

  const mx = useMemo(
    () => Math.max(1, ...rows.map((r) => (isSourceBased ? r.n : r.totalConv))),
    [rows, isSourceBased],
  );
  const clickable = convBy === 'byLanding' || convBy === 'byGoods';
  const colHeader = CONV_BY.find((x) => x[0] === convBy)?.[1] || '';

  const renderRowName = (r: IntegratedRow) => {
    // 유입 매체·채널은 화면 이름 + 흐린 원래 값 (구매 상세와 같은 이름, 2026-12-03)
    if (convBy === 'byMedium' || convBy === 'byChannel') {
      const label = convBy === 'byMedium' ? ga4SourceLabel(r.k) : ga4ChannelLabel(r.k);
      return label === r.k ? r.k : (
        <>
          {label} <Muted>· {r.k}</Muted>
        </>
      );
    }
    if (convBy === 'byCampaign') {
      const [camp, md] = r.k.split(' | ');
      return (
        <>
          {camp} <Muted>· {md || ''}</Muted>
        </>
      );
    }
    if (convBy === 'byDate') {
      const w = new Date(`${r.k}T00:00:00`).getDay();
      const label = `${+r.k.slice(5, 7)}/${+r.k.slice(8)} (${WD[w]})`;
      // 주말은 흐리게 — 예전 일별 표와 같은 읽기 (평일·주말 차이가 크다)
      return w === 0 || w === 6 ? <Muted>{label}</Muted> : label;
    }
    // 랜딩 페이지는 페이지 이름 + 흐린 경로 (인기 페이지 표와 같은 이름, utils/pageNames)
    if (convBy === 'byLanding') {
      const l = pageLabelOf(r.k, names);
      return l.sub ? (
        <>
          {l.title} <Muted>· {l.sub}</Muted>
        </>
      ) : l.title;
    }
    if (convBy === 'byGoods') {
      const gName =
        (names && names.goods && names.goods[r.k]) || `상품 #${r.k}`;
      return (
        <>
          {gName} <Muted>#{r.k}</Muted>
        </>
      );
    }
    return r.k;
  };

  // 실제 쇼핑몰 페이지가 있는 기준(랜딩 페이지·상품)만 맨 끝 '바로가기' 칸을 둔다
  const hasPage = convBy === 'byLanding' || convBy === 'byGoods';
  const pageHref = (r: IntegratedRow) =>
    siteHref(siteUrl, convBy === 'byGoods' ? SHOP_PATH.goods(r.k) : r.k);

  const getRowQuery = (r: IntegratedRow) =>
    convBy === 'byGoods'
      ? `goodsNo=${r.k}`
      : convBy === 'byLanding'
        ? goodsNoOf(r.k) && r.k.startsWith('goods:') ? `goodsNo=${goodsNoOf(r.k)}` : r.k  // 상품 상세 랜딩 키 'goods:123' 은 상품번호로 조회
        : '';

  return (
    <>
      <Card
        className="card-conversion"
        id="sectionConversion"
        labelledBy="headingConversion"
      >
        <CardHeader
          id="headingConversion"
          title="전환 분석"
          sub="(유입 경로별 추적은 GA4 웹 세션 기준)"
          actions={
            <SegmentedControl
              items={CONV_BY}
              value={convBy}
              onChange={onChangeConvBy}
            />
          }
        />

        <TableWrap
          isEmpty={rows.length === 0}
          empty={
            !c
              ? '이 달은 GA4 유입 경로별 세션 전환 수집(2026년 8월 도입) 이전 기간입니다.'
              : '이 기준으로 집계된 전환이 없습니다.'
          }
          emptyStyle={{ padding: '2.5rem 1rem', textAlign: 'center' }}
        >
          <table>
            <thead>
              <tr>
                <Th className="th-entity" tip="">{colHeader}</Th>
                <Th className="num th-stat th-traffic">세션</Th>
                {isSourceBased && <Th className="num hide-mobile th-stat th-traffic">방문자</Th>}
                {defs.map((d) => (
                  <Th
                    key={d.id}
                    tip=""
                    className="num th-stat th-conv"
                    title={`${d.name} (${d.path})`}
                  >
                    {getDefShortName(d)}
                  </Th>
                ))}
                <Th className="num th-stat th-conv-total">전체 전환</Th>
                <Th className="num th-stat th-rate">전환율</Th>
                {hasPage && <SiteLinkTh />}
              </tr>
            </thead>
            <tbody>
              {shownRows.map((r) => {
                const q = getRowQuery(r);
                const barVal = isSourceBased ? r.n : r.totalConv;
                return (
                  <tr
                    key={r.k}
                    className={clickable ? 'link' : ''}
                    onClick={clickable && q ? () => onOpenPage(q) : undefined}
                  >
                    <td className="td-entity">
                      <span className="cell-text" title={r.k}>
                        {renderRowName(r)}
                      </span>
                      <ProgressBar value={barVal} max={mx} />
                    </td>
                    <NumTd className="num td-stat th-traffic">{fmt(r.n)}</NumTd>
                    {isSourceBased && (
                      <NumTd className="num hide-mobile td-stat th-traffic">
                        {r.u != null ? fmt(r.u) : '-'}
                      </NumTd>
                    )}
                    {defs.map((d) => {
                      const val = r.convs[d.id] || 0;
                      return (
                        <NumTd key={d.id} className="num td-stat th-conv">
                          {val > 0 ? (
                            <span className="conv-num active">{fmt(val)}</span>
                          ) : (
                            <span className="conv-num zero">0</span>
                          )}
                        </NumTd>
                      );
                    })}
                    <NumTd className="num td-stat th-conv-total">
                      {r.totalConv > 0 ? (
                        <span className="conv-total-pill">{fmt(r.totalConv)}</span>
                      ) : (
                        <span className="conv-num zero">0</span>
                      )}
                    </NumTd>
                    <NumTd className="num td-stat th-rate rate">
                      {r.totalConv > 0 ? (
                        <span className="rate-badge">{pct(r.totalConv, r.n)}</span>
                      ) : (
                        <span className="rate-zero">0.0%</span>
                      )}
                    </NumTd>
                    {hasPage && <SiteLinkTd href={pageHref(r)} />}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableWrap>
        {foldable && (
          <ShowMoreButton
            noun={colHeader}
            total={rows.length}
            expanded={expanded}
            onToggle={() => setOpen((v) => !v)}
            dataBtn="analytics-conversion-more"
          />
        )}

        <TableFootnote unit="세션·%">
          <span>
            <b>전환</b> 목표 화면 도달 세션(견적·가입·주문) ·{' '}
            <b>전환율</b> 전환 세션 ÷ 전체 세션 · <b>랜딩·상품</b> 첫 진입 기준
            {multiSiteNote ? ' · GA4 를 수집하는 itket.com 만 (zbyhp·cadkorea·전화문의 제외)' : ''}
            {convBy === 'byDate' ? ' · 날짜별은 그날 GA4 일별 값 (오늘은 집계 중)' : ''}
            {clickable ? ' · 행 클릭 시 상세 분석 이동' : ''}
          </span>
        </TableFootnote>
      </Card>
    </>
  );
}
