import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useStepMore } from '../../hooks/useShowMore';
import { useDismiss } from '../../hooks/useDismiss';
import { toggledSet } from '../../utils/toggleSet';
import type { CampaignKeywordBucket, KeywordGroup, KeywordRow } from '../../types/dashboard';
import { ctrText as ctr, fmt, sumBy, THIS_M } from '../../utils/format';
import { mediaKo } from '../../utils/constants';
import { ymLabel } from '../../utils/allPeriod';
import { MediaPill } from '../common/MediaPill';
import { TableFootnote } from '../common/TableFootnote';
import { MoreButton } from '../common/MoreButton';
import { ChevronDown } from 'lucide-react';
import { useSort } from '../../hooks/useSort';
import { SortableTh } from '../common/SortableTh';
import { Th } from '../common/Th';
import { TabBar, TabButton } from '../common/TabButton';
import { Card } from '../common/Card';
import { AdApiSource } from '../common/ExtLink';
import { NumShareTd, NumTd, TotalCountLabel, TotalRow, EmptyRow } from '../common/TableRows';
import { Muted } from '../common/Muted';
import { ProposalTd } from '../proposals/ProposalParts';
import type { ProposalSubject } from '../../lib/proposals';
import { GroupAccordionRow, GroupChildRow } from '../common/GroupAccordionRow';
import { koText, sortRows, sortThProps } from '../../utils/sortRows';

interface KeywordAccordionTableProps {
  topGroups: KeywordGroup[];
  campaigns: CampaignKeywordBucket[];
  month?: string;
  /** 키워드 실적이 있는 가장 이른 달 (YYYY-MM) — 이보다 앞선 달이면 빈 표에 이유를 적는다 */
  firstMonth?: string;
  /** 기준 기간 표시 (없으면 '2026년 10월' 처럼 month 로 만든다) */
  periodLabel?: string;
  media: 'all' | 'Google' | 'Naver';
  type: 'SA' | 'DA';
  kwTabIdx: number;
  onChangeTab: (idx: number) => void;
  /** 표 제목 (기본: 키워드) */
  title?: string;
  /** 매체 로고와 키워드의 입찰가·품질지수까지 보여 준다 (검색 결과) */
  detailed?: boolean;
  /** 광고그룹·키워드 줄 끝 '제안' 칸 (개선 제안 버튼) — 없으면 칸을 두지 않는다 */
  proposalCell?: (k: ProposalSubject) => React.ReactNode;
}

// 평균 CPC = 광고비 ÷ 클릭 (클릭 0 이면 – , 정렬에서는 맨 뒤로 가도록 -1)
const cpc = (cost: number, clk: number) => (clk ? cost / clk : undefined);
const cpcSort = (cost: number, clk: number) => (clk ? cost / clk : -1);

type SortKey = 'name' | 'imp' | 'clk' | 'ctr' | 'conv' | 'cpc' | 'cost';

const NUMERIC_COLS: { key: Exclude<SortKey, 'name'>; label: string }[] = [
  { key: 'imp', label: '노출' },
  { key: 'clk', label: '클릭' },
  { key: 'ctr', label: 'CTR' },
  { key: 'conv', label: '광고전환' },
  { key: 'cpc', label: '평균 CPC' },
  { key: 'cost', label: '광고비' },
];

/**
 * 광고그룹 실적 중 키워드별로 잡히지 않은 몫 — 그룹 합계를 따로 받은 경우(검색 결과·키워드 화면)만 생긴다.
 * 네이버는 광고그룹 실적에 키워드 확장으로 노출된 검색어, 삭제된 키워드, 쇼핑검색(상품 단위 입찰) 실적까지 들어 있지만 키워드 실적은 등록된 키워드만 모은다.
 * 차이가 없으면(구글처럼 키워드 합과 같으면) null
 */
const restOf = (g: KeywordGroup) => {
  if (!g.totals) return null;
  const sum = (f: (k: KeywordRow) => number) => g.list.reduce((a, k) => a + f(k), 0);
  const rest = {
    imp: Math.round(g.totals.imp - sum((k) => k.imp)),
    clk: Math.round(g.totals.clk - sum((k) => k.clk)),
    conv: Math.round(g.totals.conv - sum((k) => k.conv)),
    cost: Math.round(g.cost - sum((k) => k.cost)),
  };
  // 반올림 차이(1원·1회 미만)는 없는 것으로 본다
  return rest.imp > 0 || rest.clk > 0 || rest.conv > 0 || rest.cost > 0 ? rest : null;
};
const REST_TITLE =
  '광고그룹 실적에서 키워드 실적 합을 뺀 값입니다. 키워드 확장으로 노출된 검색어, 삭제되거나 수집 전에 중지된 키워드, 쇼핑검색(상품 단위 입찰)처럼 키워드가 없는 광고의 실적은 광고그룹에만 집계됩니다.';

/** 그룹 합계 — 따로 받은 실적이 있으면 그 값, 없으면 키워드 합. 정렬 비교마다 다시 더하지 않게 그룹별로 기억해 둔다 */
const groupTotalsCache = new WeakMap<KeywordGroup, { imp: number; clk: number; conv: number }>();
const groupTotals = (g: KeywordGroup) => {
  if (g.totals) return g.totals;
  let t = groupTotalsCache.get(g);
  if (!t) {
    t = {
      imp: sumBy(g.list, (k) => k.imp),
      clk: sumBy(g.list, (k) => k.clk),
      conv: sumBy(g.list, (k) => k.conv),
    };
    groupTotalsCache.set(g, t);
  }
  return t;
};

const getGroupMetric = (g: KeywordGroup, key: SortKey) => {
  if (key === 'cost') return g.cost;
  const { imp, clk, conv } = groupTotals(g);
  if (key === 'imp') return imp;
  if (key === 'clk') return clk;
  if (key === 'ctr') return imp > 0 ? clk / imp : 0;
  if (key === 'conv') return conv;
  if (key === 'cpc') return cpcSort(g.cost, clk);
  return 0;
};

const getKwMetric = (k: KeywordRow, key: SortKey) => {
  if (key === 'cost') return k.cost;
  if (key === 'imp') return k.imp;
  if (key === 'clk') return k.clk;
  if (key === 'conv') return k.conv;
  if (key === 'ctr') return k.imp > 0 ? k.clk / k.imp : 0;
  if (key === 'cpc') return cpcSort(k.cost, k.clk);
  return 0;
};
/** 탭으로 보일 수 있는 최대 캠페인 수. 탭 줄 폭을 넘는 탭과 나머지는 '더보기' 목록에서 고른다 */
const VISIBLE_TABS = 10;
/** 더보기 단추를 아직 재지 못했을 때 잡아 두는 폭 (px) */
const MORE_BTN_FALLBACK = 120;
/** 요소의 바깥 폭 (margin 포함) */
const outerWidth = (el: HTMLElement) => {
  const cs = getComputedStyle(el);
  return el.offsetWidth + (parseFloat(cs.marginLeft) || 0) + (parseFloat(cs.marginRight) || 0);
};

export const KeywordAccordionTable: React.FC<KeywordAccordionTableProps> = ({
  topGroups,
  campaigns,
  month = THIS_M,
  firstMonth,
  periodLabel: periodLabelProp,
  media,
  type,
  kwTabIdx,
  onChangeTab,
  title = '키워드',
  detailed = false,
  proposalCell,
}) => {
  const [openGroups, setOpenGroups] = useState<Set<string>>(new Set());
  const [expandedKwGroups, setExpandedKwGroups] = useState<Set<string>>(new Set());
  const groupMore = useStepMore(10);
  const visibleCount = groupMore.count;
  const [moreOpen, setMoreOpen] = useState(false);
  const tabBarRef = useRef<HTMLDivElement>(null);
  const sort = useSort<SortKey>('cost');
  const { sortKey, sortOrder } = sort;

  // 더보기 목록: 바깥 클릭·Esc 로 닫는다
  useDismiss(tabBarRef, moreOpen, () => setMoreOpen(false));

  const toggleGroup = (groupKey: string) => {
    // 그룹을 닫을 때는 그 그룹의 키워드 더보기 펼침도 함께 지운다
    if (openGroups.has(groupKey)) setExpandedKwGroups((prev) => (prev.has(groupKey) ? toggledSet(prev, groupKey) : prev));
    setOpenGroups((prev) => toggledSet(prev, groupKey));
  };

  const toggleExpandKwGroup = (groupKey: string) => {
    setExpandedKwGroups((prev) => toggledSet(prev, groupKey));
  };

  // 같은 캠페인 이름이 Google·Naver 양쪽에 있으면 한 탭으로 합치고, 탭 오른쪽에 매체 아이콘을 모두 붙인다
  const campLabel = (c: CampaignKeywordBucket) => c.campaign.trim();

  const safeKwIdx = kwTabIdx >= 0 && kwTabIdx <= campaigns.length ? kwTabIdx : 0;
  const selectedCamp = safeKwIdx > 0 ? campaigns[safeKwIdx - 1] : null;

  // 탭 또는 월 변경 시 더보기 리셋
  groupMore.resetOn(`${month}-${safeKwIdx}`);

  // '전체' 탭은 모든 광고그룹을 먼저 정렬한 뒤 더보기 개수만큼 자른다 — 먼저 자르면 광고비 상위 10개 안에서만 순서가 바뀐다
  const sortedGroups = useMemo(() => {
    const groupName = (g: KeywordGroup) => (selectedCamp ? g.adgroup : `${g.campaign} › ${g.adgroup}`);
    // 이름순은 이름만, 지표순은 같으면 광고비 큰 순
    return sortRows(
      selectedCamp ? selectedCamp.groups : topGroups,
      (g) => (sortKey === 'name' ? groupName(g) : getGroupMetric(g, sortKey)),
      sortOrder,
      sortKey === 'name' ? undefined : (a, b) => b.cost - a.cost,
      koText
    );
  }, [selectedCamp, topGroups, sortKey, sortOrder]);
  const sortedDisplayGroups = useMemo(
    () => (selectedCamp ? sortedGroups : sortedGroups.slice(0, visibleCount)),
    [selectedCamp, sortedGroups, visibleCount]
  );
  // 합계: 화면에 펼쳐 둔 그룹만이 아니라 이 탭의 모든 광고그룹 (그룹 더보기로 보게 될 것까지 포함)
  const totalGroups = selectedCamp ? selectedCamp.groups : topGroups;
  const kwTotal = totalGroups.reduce(
    (t, g) => {
      const { imp, clk, conv } = groupTotals(g);
      return { imp: t.imp + imp, clk: t.clk + clk, conv: t.conv + conv, cost: t.cost + g.cost };
    },
    { imp: 0, clk: 0, conv: 0, cost: 0 }
  );
  // 탭이 두 줄이 되지 않게 — 탭 줄 폭에 들어가는 만큼만 탭으로 두고, 넘치는 캠페인은 뒤에서부터 더보기 목록으로 옮긴다 (2026-12-04 사용자 요청, 휴대폰에서는 몇 개만 보인다)
  // 캠페인 목록이 바뀌면 일단 최대 개수로 그려 각 탭 폭을 잰 뒤(그리기 전이라 깜빡이지 않음), 줄 폭이 바뀔 때마다 재 둔 폭으로 다시 센다
  const [shownTabs, setShownTabs] = useState(VISIBLE_TABS);
  const tabWidths = useRef<number[]>([]);
  const moreWidth = useRef(0);
  const tabsKey = campaigns.slice(0, VISIBLE_TABS).map(campLabel).join('');
  useLayoutEffect(() => {
    tabWidths.current = [];
    setShownTabs(VISIBLE_TABS);
  }, [tabsKey]);
  useLayoutEffect(() => {
    const bar = tabBarRef.current;
    if (!bar) return;
    const measure = () => {
      bar.querySelectorAll<HTMLElement>('.kw-tab-btn').forEach((el, i) => {
        tabWidths.current[i] = outerWidth(el);
      });
      const moreEl = bar.querySelector<HTMLElement>('.kw-more');
      if (moreEl) moreWidth.current = outerWidth(moreEl);
      const cs = getComputedStyle(bar);
      const gap = parseFloat(cs.columnGap) || 0;
      const avail = bar.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
      const max = Math.min(VISIBLE_TABS, campaigns.length);
      let next = 0;
      for (let k = max; k >= 0; k--) {
        const widths = tabWidths.current.slice(0, k + 1);
        if (widths.length < k + 1 || widths.some((w) => w == null)) continue; // 아직 재지 못한 탭이 있으면 그 개수는 건너뛴다
        const more = k < campaigns.length ? gap + (moreWidth.current || MORE_BTN_FALLBACK) : 0;
        if (widths.reduce((t, w) => t + w, 0) + gap * k + more <= avail) {
          next = k;
          break;
        }
      }
      setShownTabs(next);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(bar);
    return () => ro.disconnect();
  }, [tabsKey, campaigns.length, safeKwIdx]); // eslint-disable-line react-hooks/exhaustive-deps
  const hiddenCamps = campaigns.slice(shownTabs);
  const hiddenSelected = safeKwIdx > shownTabs;
  const selectTab = (idx: number) => {
    setMoreOpen(false);
    onChangeTab(idx);
  };
  const campTitle = (c: CampaignKeywordBucket) =>
    `${c.medias.map(mediaKo).join('·')} · ${c.campaign} (${c.groups.length}개 그룹)`;
  const campIcons = (c: CampaignKeywordBucket) =>
    c.medias.map((m) => <MediaPill key={m} media={m} iconOnly size="0.625rem" />);
  const periodLabel = periodLabelProp || ymLabel(month);

  return (
    <Card
      name="kw-list"
      id="kw-list"
      titleId="ttKw"
      title={title}
      subtitle={
        type === 'DA' ? undefined : !campaigns.length ? (
          <>({periodLabel} · 광고비 상위 캠페인)</>
        ) : safeKwIdx === 0 ? (
          <>
            ({periodLabel} · 광고비 상위{' '}
            {visibleCount < topGroups.length
              ? `${visibleCount} / ${topGroups.length}`
              : topGroups.length}개 그룹, 그룹당 상위 10개)
          </>
        ) : (
          <>
            ({periodLabel} · {selectedCamp?.campaign} · {selectedCamp?.groups.length}개 광고그룹)
          </>
        )
      }
    >

      {type === 'SA' && campaigns.length > 0 && (
        <TabBar id="kwTabBar" ref={tabBarRef}>
          {['전체', ...campaigns.slice(0, shownTabs).map(campLabel)].map((lbl, i) => (
            <TabButton
              key={i}
              className="kw-tab-btn btn-camp-tab"
              data-btn="camp-tab"
              active={safeKwIdx === i}
              label={lbl}
              title={i === 0 ? '전체 (상위 10개 광고그룹)' : campTitle(campaigns[i - 1])}
              onClick={() => selectTab(i)}
            >
              {i > 0 && campIcons(campaigns[i - 1])}
            </TabButton>
          ))}

          {hiddenCamps.length > 0 && (
            <button
              type="button"
              className={`kw-more btn-kw-more${hiddenSelected ? ' on' : ''}`}
              id="btn-kw-more"
              data-btn="kw-more"
              aria-haspopup="listbox"
              aria-expanded={moreOpen}
              title={hiddenSelected && selectedCamp ? campTitle(selectedCamp) : `광고비 ${shownTabs + 1}위 이하 캠페인`}
              onClick={() => setMoreOpen((v) => !v)}
            >
              {hiddenSelected && selectedCamp ? (
                <>
                  <span>{campLabel(selectedCamp)}</span>
                  {campIcons(selectedCamp)}
                </>
              ) : (
                <span>+{hiddenCamps.length}개 더보기</span>
              )}
              <ChevronDown className={`kw-more-chev${moreOpen ? ' open' : ''}`} strokeWidth={2.25} aria-hidden="true" />
            </button>
          )}

          {moreOpen && (
            <div className="kw-more-menu" role="listbox" aria-label={`광고비 ${shownTabs + 1}위 이하 캠페인`}>
              {hiddenCamps.map((c, j) => {
                const idx = shownTabs + j + 1;
                return (
                  <button
                    key={c.campaign}
                    type="button"
                    role="option"
                    aria-selected={safeKwIdx === idx}
                    className={`kw-more-item btn-kw-more-item${safeKwIdx === idx ? ' on' : ''}`}
                    data-btn="kw-more-item"
                    title={campTitle(c)}
                    onClick={() => selectTab(idx)}
                  >
                    <span className="kw-more-rank">{idx}</span>
                    <span className="kw-more-name">{campLabel(c)}</span>
                    {campIcons(c)}
                    <span className="kw-more-cost">{fmt(c.cost)}원</span>
                  </button>
                );
              })}
            </div>
          )}
        </TabBar>
      )}

      <div className="its-table-wrap">
        <table className="its-table-hover" id="tbKw">
          <colgroup>
            <col className="col-kw-name" />
            <col className="col-kw-imp" />
            <col className="col-kw-clk" />
            <col className="col-kw-ctr" />
            <col className="col-kw-conv" />
            <col className="col-kw-cpc" />
            <col className="col-kw-cost" />
            {proposalCell && <col className="col-proposal" />}
          </colgroup>
          {type === 'DA' ? (
            <tbody>
              <EmptyRow
                colSpan={proposalCell ? 8 : 7}
                message="디스플레이 광고(DA)는 키워드 입찰을 진행하지 않습니다."
                description="타겟팅 배너로 운영되어 키워드 목록이 없습니다."
              />
            </tbody>
          ) : !topGroups.length ? (
            <>
              <thead>
                <tr>
                  <Th>캠페인 › 광고그룹 › 키워드</Th>
                  <Th className="its-num">노출</Th>
                  <Th className="its-num">클릭</Th>
                  <Th className="its-num">CTR</Th>
                  <Th className="its-num">광고전환</Th>
                  <Th className="its-num">평균 CPC</Th>
                  <Th className="its-num">광고비</Th>
                  {proposalCell && <Th className="its-center">의견</Th>}
                </tr>
              </thead>
              <tbody>
                <EmptyRow
                  colSpan={proposalCell ? 8 : 7}
                  message={
                    media === 'Google'
                      ? '수집된 Google 검색광고 키워드가 없습니다.'
                      : firstMonth && month < firstMonth
                        ? '키워드 재구성 이전 기간이라 키워드별 실적이 없습니다.'
                        : '조회 조건에 해당하는 키워드가 없습니다.'
                  }
                  description={media === 'Google' ? 'Google Ads 스크립트 실행 후 자동 수집됩니다.' : undefined}
                />
              </tbody>
            </>
          ) : (
            <>
              <thead>
                <tr>
                  <SortableTh sortKey="name" {...sortThProps(sort)}>
                    {selectedCamp ? '광고그룹 › 키워드' : '캠페인 › 광고그룹 › 키워드'}
                  </SortableTh>
                  {NUMERIC_COLS.map(({ key, label }) => (
                    <SortableTh key={key} sortKey={key} {...sortThProps(sort)} className="its-num">
                      {label}
                    </SortableTh>
                  ))}
                  {proposalCell && <Th className="its-center">의견</Th>}
                </tr>
              </thead>
              <tbody>
                {sortedDisplayGroups.map((g) => {
                  const groupKey = `${g.media}-${g.campaign}-${g.adgroup}`;
                  const isOpen = openGroups.has(groupKey);
                  const isKwExpanded = expandedKwGroups.has(groupKey);
                  // 닫힌 그룹은 키워드 목록을 그리지 않으므로 정렬하지 않는다
                  const allSortedKws = !isOpen
                    ? g.list
                    : sortRows(
                        g.list,
                        (k) => (sortKey === 'name' ? k.keyword : getKwMetric(k, sortKey)),
                        sortOrder,
                        sortKey === 'name' ? undefined : (a, b) => b.cost - a.cost || b.clk - a.clk,
                        koText
                      );
                  const sortedKws = isKwExpanded ? allSortedKws : allSortedKws.slice(0, 10);
                  const remainCount = allSortedKws.length - 10;
                  const { imp: grpImp, clk: grpClk, conv: grpConv } = groupTotals(g);
                  const rest = restOf(g);
                  const canOpen = g.list.length > 0 || !!rest;

                  return (
                    <React.Fragment key={groupKey}>
                      <GroupAccordionRow
                        title={selectedCamp ? g.adgroup : `${g.campaign} › ${g.adgroup}`}
                        icon={detailed && <MediaPill media={g.media} iconOnly size="0.875rem" />}
                        count={<>({g.list.length}개 키워드 · {mediaKo(g.media)})</>}
                        open={isOpen}
                        canOpen={canOpen}
                        onToggle={() => toggleGroup(groupKey)}
                        toggleLabel="키워드 목록"
                        className={`grp-${g.media.toLowerCase()}`}
                      >
                        <NumTd value={grpImp} />
                        <NumTd value={grpClk} />
                        <NumTd>{ctr(grpClk, grpImp)}</NumTd>
                        <NumTd value={grpConv} />
                        <NumTd value={cpc(g.cost, grpClk)} unit="원" />
                        <NumShareTd value={g.cost} unit="원" total={kwTotal.cost} bold shareTitle="표 전체 광고비 중 비중" />
                        {proposalCell && (
                          <ProposalTd>
                            {proposalCell({ target: 'adgroup', media: g.media, campaign: g.campaign, adgroup: g.adgroup, keyword: '', cost: g.cost, imp: grpImp, clk: grpClk, conv: grpConv })}
                          </ProposalTd>
                        )}
                      </GroupAccordionRow>

                      {isOpen &&
                        sortedKws.map((k, ki) => (
                          <GroupChildRow
                            key={`${k.keyword}-${ki}`}
                            label={
                              <>
                                {k.keyword}
                                {detailed && (k.bid > 0 || k.quality > 0) && (
                                  <Muted small className="kw-detail">
                                    {[k.bid > 0 && `입찰가 ${fmt(k.bid)}원`, k.quality > 0 && `품질지수 ${k.quality}`].filter(Boolean).join(' · ')}
                                  </Muted>
                                )}
                              </>
                            }
                          >
                            <NumTd value={k.imp} />
                            <NumTd value={k.clk} />
                            <NumTd>{ctr(k.clk, k.imp)}</NumTd>
                            <NumTd value={k.conv} />
                            <NumTd value={cpc(k.cost, k.clk)} unit="원" />
                            <NumShareTd value={k.cost} unit="원" total={g.cost} shareTitle="광고그룹 광고비 중 비중" />
                            {proposalCell && <ProposalTd>{proposalCell(k)}</ProposalTd>}
                          </GroupChildRow>
                        ))}

                      {isOpen && rest && (
                        <GroupChildRow
                          label={
                            <Muted title={REST_TITLE}>
                              그 밖의 실적 <small>(키워드별로 집계되지 않음)</small>
                            </Muted>
                          }
                        >
                          <NumTd value={rest.imp} />
                          <NumTd value={rest.clk} />
                          <NumTd>{ctr(rest.clk, rest.imp)}</NumTd>
                          <NumTd value={rest.conv} />
                          <NumTd value={rest.clk > 0 ? rest.cost / rest.clk : undefined} unit="원" />
                          <NumShareTd value={rest.cost} unit="원" total={g.cost} shareTitle="광고그룹 광고비 중 비중" />
                          {proposalCell && <ProposalTd />}
                        </GroupChildRow>
                      )}

                      {isOpen && remainCount > 0 && (
                        <tr className="kw-more-row">
                          <td colSpan={proposalCell ? 8 : 7}>
                            <MoreButton
                              label={isKwExpanded ? '상위 10개만 보기' : `키워드 더보기 (+${remainCount}개)`}
                              open={isKwExpanded}
                              dataBtn="expand"
                              onClick={() => toggleExpandKwGroup(groupKey)}
                            />
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
                <TotalRow className="kw-total" label={<TotalCountLabel count={totalGroups.length} unit="개 그룹" />}>
                  <NumTd value={kwTotal.imp} />
                  <NumTd value={kwTotal.clk} />
                  <NumTd>{ctr(kwTotal.clk, kwTotal.imp)}</NumTd>
                  <NumTd value={kwTotal.conv} />
                  <NumTd value={cpc(kwTotal.cost, kwTotal.clk)} unit="원" />
                  <NumShareTd value={kwTotal.cost} unit="원" total={kwTotal.cost} bold />
                  {proposalCell && <ProposalTd />}
                </TotalRow>
              </tbody>
            </>
          )}
        </table>

        {safeKwIdx === 0 && visibleCount < topGroups.length && (
          <div className="its-more-wrap">
            <MoreButton
              label={`그룹 더보기 (+${Math.min(topGroups.length - visibleCount, 10)}개 · 전체 ${topGroups.length}개)`}
              onClick={() => groupMore.more(topGroups.length)}
            />
          </div>
        )}

        <TableFootnote
          unit="원·회"
          basis={`산출 근거: ${periodLabel} 실적(당월은 수집 시점까지) · 광고비 상위 캠페인/그룹 · CTR = 클릭 ÷ 노출 · 평균 CPC = 광고비 ÷ 클릭`}
          sources={[
            <AdApiSource key="src" prefix="출처:" suffix="API" />,
          ]}
        />
      </div>
    </Card>
  );
};
