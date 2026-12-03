import React, { useEffect, useMemo, useState } from 'react';
import { KpiCard, KpiDetailItems, KpiSection } from '../components/charts/KpiCard';
import { Card } from '../components/common/Card';
import { EmptyState } from '../components/common/EmptyState';
import { ViewNote } from '../components/common/Note';
import { Notice } from '../components/common/Notice';
import { SkelKpi, SkelTable } from '../components/common/SkeletonView';
import { Muted } from '../components/common/Muted';
import { parseScope, SCOPE_SEP } from '../utils/search';
import { NumTd, TreeChildRow, TreeParentRow, childLabelOf, EmptyRow } from '../components/common/TableRows';
import { TabBar, TabButton } from '../components/common/TabButton';
import { FilterBar } from '../components/common/FilterBar';
import { FilterReset } from '../components/common/FilterReset';
import { TextInput } from '../components/common/TextInput';
import { Dropdown } from '../components/common/Dropdown';
import { RoleName } from '../components/common/RoleName';
import { Th } from '../components/common/Th';
import { View } from '../components/common/View';
import { ViewHeader } from '../components/common/ViewHeader';
import { loadUsageStats, USAGE_TRACKING_ON, type UsageByAccount, type UsageBySearch, type UsageDay, type UsageStats } from '../lib/usage';
import { UsageOnlineCard } from '../components/usage/UsageOnlineCard';
import { useGwMembers } from '../hooks/useGwMembers';
import { ROLE_LABEL, ROLE_TIP, gwRoleLabel, roleLabelRank } from '../lib/permissions';
import { useSort } from '../hooks/useSort';
import { SortableTh } from '../components/common/SortableTh';
import { sortLabelOf, sortRows, sortThProps } from '../utils/sortRows';
import { useMembers } from '../hooks/useMembers';
import { GW_LIVE } from '../lib/gwAuth';
import { daysBetween, toDayKey, type DayRange } from '../utils/dayRange';
import { fmt, sumBy } from '../utils/format';
import { toggledSet } from '../utils/toggleSet';
import { dayWithWeekday, durationText, lastAtText, monthText, viewTitle } from '../utils/usageFormat';
import { usagePeriodOf } from '../utils/usagePeriod';

const TITLE = '이용 현황';


/** 계정별 표 한 줄에 보여 줄 계정 정보 — 이용 기록에 없거나 옛 기록이면 지금 명단(그룹웨어 직원·가입 계정)으로 채운다 */
interface AccountInfo {
  name: string;
  /** 그룹웨어 아이디 또는 관리자 로그인 이메일 */
  id: string;
  idTitle: string;
  company: string;
  team: string;
  position: string;
  role: string;
}

/** 이 일수를 넘는 기간은 그래프·표를 월 단위로 묶는다 */
const DAILY_MAX_DAYS = 62;

/** 상세 이용 표 탭 — 계정별 · 부서별 · 화면별 · 캠페인별 · 카테고리별 · 일별(월별) */
type UsageTab = 'views' | 'accounts' | 'teams' | 'campaigns' | 'categories' | 'daily';

/** 캠페인별 표 한 줄 — 그 캠페인을 확인한 검색들을 묶은 값 */
interface CampaignUsage {
  campaign: string;
  /** 확인 횟수 (묶인 검색 횟수의 합) */
  checks: number;
  /** 확인한 기기 — 검색어마다 따로 세므로 묶인 검색어 중 가장 큰 값 (적어도 이만큼) */
  devices: number;
  lastAt: string;
  /** 묶인 검색어 (펼친 줄) */
  terms: UsageBySearch[];
}

const normName = (v: string) => v.toLowerCase().replace(/\s+/g, '');

/**
 * 캠페인별 — 검색 기록에서 캠페인을 확인한 검색만 묶는다 (2026-12-03 사용자 요청, '검색어별' 탭 대신).
 * 캠페인·광고그룹 이름을 눌러 연 검색('캠페인 › 광고그룹 › 키워드')은 맨 앞 캠페인으로, 직접 입력한 검색어는 캠페인 이름과 같을 때만(공백·대소문자 무시) 센다.
 * 카테고리·유입 매체·일반 검색어는 세지 않는다 (카테고리는 카테고리별 탭)
 */
function campaignUsageOf(searches: UsageBySearch[], campaigns: string[]): CampaignUsage[] {
  const byName = new Map(campaigns.map((c) => [normName(c), c]));
  const groups = new Map<string, CampaignUsage>();
  for (const s of searches) {
    const scope = parseScope(s.term);
    const name = scope ? scope.campaign : byName.get(normName(s.term));
    if (!name) continue;
    const key = normName(name);
    const g = groups.get(key) ?? { campaign: byName.get(key) ?? name, checks: 0, devices: 0, lastAt: '', terms: [] };
    g.checks += s.searches;
    g.devices = Math.max(g.devices, s.devices);
    if (s.lastAt > g.lastAt) g.lastAt = s.lastAt;
    g.terms.push(s);
    groups.set(key, g);
  }
  return [...groups.values()];
}

/** 펼친 줄 이름 — 캠페인 뒤의 '광고그룹 › 키워드', 캠페인 이름만 찾은 검색이면 '캠페인 이름 검색' */
const campaignTermLabel = (term: string): string => {
  const scope = parseScope(term);
  return scope ? [scope.adgroup, scope.keyword].filter(Boolean).join(` ${SCOPE_SEP} `) || '캠페인 전체' : '캠페인 이름 검색';
};

type Loaded = { cur: UsageStats; prev: UsageStats | null } | { error: string; setupNeeded: boolean } | null;

interface UsageViewProps {
  /** 기간 선택의 기준월 (연도 합계면 그해 마지막 달) */
  selectedMonth: string;
  /** 기간 선택 '전체' */
  allPeriod?: boolean;
  /** 월 선택 '전체' — 선택 연도 합계 */
  yearTotal?: boolean;
  /** 일·기간 선택 (켜져 있으면 월 선택보다 우선) */
  dayRange?: DayRange | null;
  /** 지금 사이트 광고 데이터의 캠페인 이름 — 캠페인별 탭에서 직접 입력한 검색어가 캠페인인지 가린다 */
  campaigns?: string[];
}

/** 직원 이용 현황 — 방문(기기당 하루 1회)·페이지뷰·이용시간. 로그인한 관리자만 보고, 기간은 상단 기간 선택을 따른다 */
// 상세 이용 표마다 머리글을 눌러 정렬한다 (2026-12-03 사용자 요청). 처음 정렬은 탭마다 예전 순서 그대로, 계정별만 등급 순
// 정렬 설명 — [내림차순, 오름차순]. 카드 제목 '(기간 · 정렬)' 에 보인다
const PV = ['페이지뷰 많은 순', '페이지뷰 적은 순'] as const;
const SEC = ['이용시간 긴 순', '이용시간 짧은 순'] as const;
const LAST = ['최근 접속 순', '오래된 접속 순'] as const;
const VISITS = ['방문 많은 순', '방문 적은 순'] as const;
const ACCOUNT_SORT = { role: ['등급 높은 순', '등급 낮은 순'], pageviews: PV, seconds: SEC, avg: ['평균 이용시간 긴 순', '평균 이용시간 짧은 순'], lastAt: LAST } as const;
const TEAM_SORT = { users: ['이용자 많은 순', '이용자 적은 순'], pageviews: PV, seconds: SEC, perUser: ['1인 평균 이용 긴 순', '1인 평균 이용 짧은 순'], lastAt: LAST } as const;
const VIEW_SORT = { visits: VISITS, pageviews: PV, seconds: SEC, avg: ['평균 이용시간 긴 순', '평균 이용시간 짧은 순'] } as const;
const CAMPAIGN_SORT = { checks: ['많이 확인한 순', '적게 확인한 순'], devices: ['기기 많은 순', '기기 적은 순'], lastAt: ['최근 확인 순', '오래된 확인 순'] } as const;
const CATEGORY_SORT = { visits: VISITS, picks: ['많이 고른 순', '적게 고른 순'], seconds: ['필터 이용시간 긴 순', '필터 이용시간 짧은 순'], perPick: ['선택당 이용 긴 순', '선택당 이용 짧은 순'] } as const;
const DAILY_SORT = { date: ['최근부터', '오래된 것부터'], visits: VISITS, pageviews: PV, seconds: SEC, perVisit: ['방문당 이용 긴 순', '방문당 이용 짧은 순'] } as const;
/** 같은 값이면 페이지뷰 많은 순, 그다음 이용시간 긴 순 */
const byUsage = (x: { pageviews: number; seconds: number }, y: { pageviews: number; seconds: number }) => y.pageviews - x.pageviews || y.seconds - x.seconds;

export const UsageView: React.FC<UsageViewProps> = ({ selectedMonth, allPeriod = false, yearTotal = false, dayRange = null, campaigns = [] }) => {
  const [loaded, setLoaded] = useState<Loaded>(null);
  const [openCats, setOpenCats] = useState<Set<string>>(new Set());
  const [openAccounts, setOpenAccounts] = useState<Set<string>>(new Set());
  const accountSort = useSort<keyof typeof ACCOUNT_SORT>('role');
  const teamSort = useSort<keyof typeof TEAM_SORT>('pageviews');
  const viewSort = useSort<keyof typeof VIEW_SORT>('pageviews');
  const campaignSort = useSort<keyof typeof CAMPAIGN_SORT>('checks');
  const categorySort = useSort<keyof typeof CATEGORY_SORT>('picks');
  const dailySort = useSort<keyof typeof DAILY_SORT>('date');
  const [openTeams, setOpenTeams] = useState<Set<string>>(new Set());
  const [openViews, setOpenViews] = useState<Set<string>>(new Set());
  const [openCampaigns, setOpenCampaigns] = useState<Set<string>>(new Set());
  // 처음에는 계정별 — 누가 쓰는지가 가장 먼저 궁금하다 (2026-11-19 사용자 결정). 계정별 기록이 없으면 첫 탭(화면별)
  const [tab, setTab] = useState<UsageTab>('accounts');
  // 계정별·부서별 표 필터 — 계정 관리 직원 표와 같은 검색·회사·부서·등급 (2026-12-03 사용자 요청). '' 는 전체
  const [accQuery, setAccQuery] = useState('');
  const [accCompany, setAccCompany] = useState('');
  const [accTeam, setAccTeam] = useState('');
  const [accRole, setAccRole] = useState('');
  const accFiltered = !!(accQuery.trim() || accCompany || accTeam || accRole);
  const resetAccFilters = () => { setAccQuery(''); setAccCompany(''); setAccTeam(''); setAccRole(''); };
  // 계정별 표의 회사·부서·직급·등급 — 그룹웨어 직원 명단(cafe24)과 가입 계정 명단에서 지금 값을 가져온다
  const gw = useGwMembers();
  const members = useMembers();
  const accountInfo = useMemo(() => {
    const gwById = new Map((gw.rows || []).map((r) => [r.id, r]));
    const memberByEmail = new Map((members.rows || []).map((r) => [r.email.toLowerCase(), r]));
    const owners = new Set(members.owners.map((e) => e.toLowerCase()));
    return (a: UsageByAccount): AccountInfo => {
      if (a.userId.startsWith('gw:')) {
        const id = a.userId.slice(3);
        const m = gwById.get(id);
        return {
          name: m?.name || a.name || id,
          id,
          idTitle: '그룹웨어 아이디',
          company: m?.company || a.company,
          team: m?.team || a.team,
          position: m?.position || a.position,
          // 로컬 개발 서버는 직원 명단 대신 등급·이용 기록으로 채우므로, 없으면 일반.
          // 명단을 받지 못했으면(빈 목록) 퇴사인지 알 수 없으니 비워 둔다 ('–')
          role: m ? gwRoleLabel(m.role) : !gw.rows?.length ? '' : GW_LIVE ? '퇴사·명단 없음' : gwRoleLabel('member'),
        };
      }
      const email = a.email.toLowerCase();
      const m = memberByEmail.get(email);
      const role = owners.has(email) ? ROLE_LABEL.admin! : !m ? '' : m.status === 'revoked' ? '해제' : m.status !== 'approved' ? '승인 전' : ROLE_LABEL[m.role === 'manager' ? 'manager' : 'member']!;
      return { name: a.name || email.split('@')[0] || '(알 수 없음)', id: a.email, idTitle: '관리자 로그인 이메일', company: a.company, team: a.team, position: a.position, role };
    };
  }, [gw.rows, members.rows, members.owners]);

  const today = toDayKey(new Date());
  const { cur: range, prev: prevRange, label, cmpLabel } = usagePeriodOf(selectedMonth, allPeriod, yearTotal, dayRange, today);
  const future = range.from > today;

  useEffect(() => {
    let alive = true;
    setLoaded(null);
    Promise.all([
      loadUsageStats(range.from, range.to),
      prevRange ? loadUsageStats(prevRange.from, prevRange.to) : Promise.resolve(null),
    ]).then(([cur, prev]) => {
      if (!alive) return;
      if (!cur.ok) setLoaded({ error: cur.message, setupNeeded: cur.setupNeeded });
      else if (prev && !prev.ok) setLoaded({ error: prev.message, setupNeeded: prev.setupNeeded });
      else setLoaded({ cur: cur.stats, prev: prev && prev.ok ? prev.stats : null });
    });
    return () => {
      alive = false;
    };
  }, [range.from, range.to, prevRange?.from, prevRange?.to]);

  // 수집 시작일부터 기간 끝까지, 기록이 없는 날도 0 으로 채운다. 긴 기간은 월 단위로 묶는다
  const { buckets, monthly, spanDays } = useMemo(() => {
    if (!loaded || !('cur' in loaded) || future) return { buckets: [] as UsageDay[], monthly: false, spanDays: 0 };
    const since = loaded.cur.since;
    const from = since && since > range.from ? since : range.from;
    const days = since && from <= range.to ? daysBetween(from, range.to) : [];
    const byDate = new Map(loaded.cur.daily.map((d) => [d.date, d]));
    const daily = days.map((date) => byDate.get(date) ?? { date, visits: 0, pageviews: 0, seconds: 0 });
    if (daily.length <= DAILY_MAX_DAYS) return { buckets: daily, monthly: false, spanDays: daily.length };
    const byMonth = new Map<string, UsageDay>();
    daily.forEach((d) => {
      const key = d.date.slice(0, 7);
      const m = byMonth.get(key) ?? { date: key, visits: 0, pageviews: 0, seconds: 0 };
      byMonth.set(key, { ...m, visits: m.visits + d.visits, pageviews: m.pageviews + d.pageviews, seconds: m.seconds + d.seconds });
    });
    return { buckets: [...byMonth.values()], monthly: true, spanDays: daily.length };
  }, [loaded, range.from, range.to, future]);

  // 지금 보는 중 — 기간 KPI 바로 아래 (KPI 가 화면 맨 위, 2026-12-03 사용자 요청). 기간과 무관한 지금 기준 카드
  const onlineCard = <UsageOnlineCard accountInfo={accountInfo} />;

  // 기준 안내 — KPI 바로 아래 (2026-12-03 사용자 요청, 최근 N일 단추는 위 기간 바와 겹쳐 뺌). KPI 가 없는 오류 화면은 맨 위
  const since = loaded && 'cur' in loaded ? loaded.cur.since : null;
  const tools = (
    <>
      <ViewNote>
        ※ 방문은 기기당 하루 1회 · 이용시간은 5분 무조작 제외{since && ` · ${since.replace(/-/g, '.')}부터 수집`}
        {!USAGE_TRACKING_ON && ' · 개발 환경은 기록 안 함'}
      </ViewNote>
    </>
  );

  let body: React.ReactNode;
  if (!loaded) {
    body = (
      <>
        <KpiSection>
          {['방문', '이용 기기', '페이지뷰', '평균 이용시간'].map((l) => (
            <SkelKpi key={l} />
          ))}
        </KpiSection>
        {tools}
        {onlineCard}
        <Card name="usage-loading">
          <SkelTable rows={6} />
        </Card>
      </>
    );
  } else if ('error' in loaded) {
    body = (
      <>
        {tools}
        {loaded.setupNeeded ? (
          <Notice tone="warn">
            이용 현황 테이블이 아직 없습니다. Supabase SQL Editor에서 <code>supabase/usage.sql</code>을 실행하면 그때부터 기록이 쌓입니다.
          </Notice>
        ) : (
          <Notice tone="warn">이용 현황을 불러오지 못했습니다 ({loaded.error})</Notice>
        )}
        {onlineCard}
      </>
    );
  } else {
    const { cur, prev } = loaded;
    const visits = sumBy(cur.daily, (d) => d.visits);
    const pageviews = sumBy(cur.daily, (d) => d.pageviews);
    const seconds = sumBy(cur.daily, (d) => d.seconds);
    const prevVisits = prev ? sumBy(prev.daily, (d) => d.visits) : 0;
    const prevPageviews = prev ? sumBy(prev.daily, (d) => d.pageviews) : 0;
    const prevSeconds = prev ? sumBy(prev.daily, (d) => d.seconds) : 0;
    // 비교 기간이 수집 시작 전이면 비교하지 않는다
    const hasPrev = !!prev && !!prevRange && !!cur.since && cur.since <= prevRange.to;
    const avgSec = visits ? seconds / visits : 0;
    const prevAvgSec = prevVisits ? prevSeconds / prevVisits : 0;
    const activeDays = cur.daily.filter((d) => d.visits > 0).length;
    // 이용 기기 보조 줄 — PC·태블릿·모바일은 늘 보이고, 기기 종류를 기록하기 전 기록은 '미수집' 으로 (있을 때만)
    const kinds = cur.deviceKinds;
    const kindItems: [string, string][] = kinds
      ? [
          ['PC', `${fmt(kinds.pc)}대`] as [string, string],
          ['태블릿', `${fmt(kinds.tablet)}대`] as [string, string],
          ['모바일', `${fmt(kinds.mobile)}대`] as [string, string],
        ].concat(kinds.unknown > 0 ? [['미수집', `${fmt(kinds.unknown)}대`]] : [])
      : [];

    // 계정별·부서별 표에 쓰는 계정 — 필터를 거친 것만. 필터 선택지는 이 기간 전체 계정에서
    const accountRows = (Array.isArray(cur.accounts) ? cur.accounts : []).map((acc) => ({ a: acc, info: accountInfo(acc) }));
    const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))].sort((x, y) => x.localeCompare(y, 'ko'));
    const companyOpts = uniq(accountRows.map((r) => r.info.company));
    const teamOpts = uniq(accountRows.filter((r) => !accCompany || r.info.company === accCompany).map((r) => r.info.team));
    const roleOpts = [...new Set(accountRows.map((r) => r.info.role).filter(Boolean))].sort((x, y) => roleLabelRank(y) - roleLabelRank(x));
    const accQ = accQuery.trim().toLowerCase();
    const shownAccounts = accountRows.filter(
      ({ info }) =>
        (!accCompany || info.company === accCompany) &&
        (!accTeam || info.team === accTeam) &&
        (!accRole || info.role === accRole) &&
        (!accQ || [info.name, info.id, info.team, info.position].some((v) => v.toLowerCase().includes(accQ)))
    );

    // 부서별 — 계정별 기록을 부서 이름으로 묶는다 (회사가 달라도 같은 부서 이름은 한 줄, 2026-12-03 사용자 요청 — 회사는 보조 글자로 모두). 부서·회사는 계정별 표와 같은 지금 값(accountInfo)
    const teams = Array.isArray(cur.accounts)
      ? [
          ...shownAccounts
            .reduce((map, { a, info }) => {
              const key = info.team;
              const g = map.get(key) ?? { key, team: info.team, companies: [] as string[], pageviews: 0, seconds: 0, lastAt: '', members: [] as { a: UsageByAccount; info: AccountInfo }[] };
              g.pageviews += a.pageviews;
              g.seconds += a.seconds;
              if (a.lastAt > g.lastAt) g.lastAt = a.lastAt;
              if (info.company && !g.companies.includes(info.company)) g.companies.push(info.company);
              g.members.push({ a, info });
              return map.set(key, g);
            }, new Map<string, { key: string; team: string; companies: string[]; pageviews: number; seconds: number; lastAt: string; members: { a: UsageByAccount; info: AccountInfo }[] }>())
            .values(),
        ]
      : [];

    // 화면별 표를 펼치면 그 화면을 쓴 계정 — 계정별 기록(accounts[].views)을 화면 기준으로 뒤집는다 (로그인한 이용만, 페이지뷰 많은 순)
    const viewUsers = new Map<string, { a: UsageByAccount; info: AccountInfo; pageviews: number; seconds: number }[]>();
    if (Array.isArray(cur.accounts))
      cur.accounts.forEach((a) => {
        const info = accountInfo(a);
        a.views.forEach((v) => {
          const list = viewUsers.get(v.view) ?? [];
          list.push({ a, info, pageviews: v.pageviews, seconds: v.seconds });
          viewUsers.set(v.view, list);
        });
      });
    viewUsers.forEach((list) => list.sort((x, y) => y.pageviews - x.pageviews || y.seconds - x.seconds));

    // 표마다 머리글로 고른 정렬 — 같은 값이면 페이지뷰 많은 순
    const sortedAccounts = sortRows(
      shownAccounts,
      ({ a, info }) => {
        const k = accountSort.sortKey;
        return k === 'role' ? roleLabelRank(info.role) : k === 'lastAt' ? a.lastAt : k === 'avg' ? (a.pageviews ? a.seconds / a.pageviews : null) : a[k];
      },
      accountSort.sortOrder,
      (x, y) => byUsage(x.a, y.a)
    );
    const sortedTeams = sortRows(
      teams,
      (g) => (teamSort.sortKey === 'users' ? g.members.length : teamSort.sortKey === 'perUser' ? (g.members.length ? g.seconds / g.members.length : null) : g[teamSort.sortKey]),
      teamSort.sortOrder,
      byUsage
    );
    const sortedViews = sortRows(cur.views, (v) => (viewSort.sortKey === 'avg' ? (v.pageviews ? v.seconds / v.pageviews : null) : v[viewSort.sortKey]), viewSort.sortOrder, byUsage);
    const campaignRows = cur.searches ? campaignUsageOf(cur.searches, campaigns) : [];
    const sortedCampaigns = sortRows(campaignRows, (x) => x[campaignSort.sortKey], campaignSort.sortOrder, (x, y) => y.checks - x.checks);
    const sortedCategories = sortRows(
      cur.categoryGroups,
      (g) => (categorySort.sortKey === 'perPick' ? (g.picks && g.seconds ? g.seconds / g.picks : null) : g[categorySort.sortKey]),
      categorySort.sortOrder,
      (x, y) => y.picks - x.picks
    );
    const sortedBuckets = sortRows(
      buckets,
      (d) => (dailySort.sortKey === 'perVisit' ? (d.visits ? d.seconds / d.visits : null) : d[dailySort.sortKey]),
      dailySort.sortOrder,
      (x, y) => y.date.localeCompare(x.date)
    );

    // 표는 탭으로 나눠 하나씩 보여 준다 — 계정별(맨 앞)·부서별은 기록 함수가 있을 때만
    const tabs: { id: UsageTab; label: string; count?: number; sort: string }[] = [
      ...(cur.accounts !== null
        ? [{ id: 'accounts' as const, label: '계정별', count: Array.isArray(cur.accounts) ? shownAccounts.length : undefined, sort: sortLabelOf(ACCOUNT_SORT, accountSort) }]
        : []),
      ...(Array.isArray(cur.accounts) ? [{ id: 'teams' as const, label: '부서별', count: teams.length, sort: sortLabelOf(TEAM_SORT, teamSort) }] : []),
      { id: 'views', label: '화면별', count: cur.views.length, sort: sortLabelOf(VIEW_SORT, viewSort) },
      ...(cur.searches ? [{ id: 'campaigns' as const, label: '캠페인별', count: campaignRows.length, sort: sortLabelOf(CAMPAIGN_SORT, campaignSort) }] : []),
      { id: 'categories', label: '카테고리별', count: cur.categoryGroups.length, sort: sortLabelOf(CATEGORY_SORT, categorySort) },
      { id: 'daily', label: monthly ? '월별' : '일별', sort: sortLabelOf(DAILY_SORT, dailySort) },
    ];
    const activeTab: UsageTab = tabs.some((t) => t.id === tab) ? tab : tabs[0].id;
    const tabInfo = tabs.find((t) => t.id === activeTab)!;

    body = (
      <>
        <KpiSection id="usage-kpis">
          <KpiCard
            label="방문"
            value={`${fmt(visits)}회`}
            cur={visits}
            prev={hasPrev ? prevVisits : null}
            cmpLabel={cmpLabel}
            detail={<KpiDetailItems items={[['하루 평균', spanDays ? `${(visits / spanDays).toFixed(1)}회` : '–'], ['이용한 날', `${activeDays}일`]]} />}
          />
          <KpiCard
            label="이용 기기"
            value={`${fmt(cur.devices)}대`}
            cur={cur.devices}
            prev={hasPrev && prev ? prev.devices : null}
            cmpLabel={cmpLabel}
            detail={kindItems.length > 0 && <KpiDetailItems items={kindItems} />}
          />
          <KpiCard
            label="페이지뷰"
            value={`${fmt(pageviews)}회`}
            cur={pageviews}
            prev={hasPrev ? prevPageviews : null}
            cmpLabel={cmpLabel}
            detail={<KpiDetailItems items={[['방문당', visits ? `${(pageviews / visits).toFixed(1)}회` : '–']]} />}
          />
          <KpiCard
            label="평균 이용시간"
            value={durationText(avgSec)}
            cur={avgSec || null}
            prev={hasPrev && prevAvgSec ? prevAvgSec : null}
            cmpLabel={cmpLabel}
            detail={<KpiDetailItems items={[['총 이용', durationText(seconds)]]} />}
          />
        </KpiSection>
        {tools}
        {onlineCard}

        <Card name="usage-detail" id="usage-detail" tableWrap title="상세 이용" subtitle={`(${label} · ${tabInfo.sort})`}>
          <TabBar>
            {tabs.map((t) => (
              <TabButton key={t.id} className="btn-usage-tab" data-btn={`usage-tab-${t.id}`} active={activeTab === t.id} label={t.label} count={t.count} onClick={() => setTab(t.id)} />
            ))}
          </TabBar>
          {(activeTab === 'accounts' || activeTab === 'teams') && accountRows.length > 0 && (
            <FilterBar>
              <TextInput className="filter-bar-search" value={accQuery} onChange={(e) => setAccQuery(e.target.value)} placeholder="이름·아이디·부서 검색" aria-label="계정 검색" />
              <Dropdown<string>
                fixedMenu
                aria-label="회사 필터"
                value={accCompany}
                options={[{ value: '', label: '회사 전체' }, ...companyOpts.map((c) => ({ value: c, label: c }))]}
                onChange={(v) => { setAccCompany(v); setAccTeam(''); }}
              />
              <Dropdown<string>
                fixedMenu
                aria-label="부서 필터"
                value={accTeam}
                options={[{ value: '', label: '부서 전체' }, ...teamOpts.map((t) => ({ value: t, label: t }))]}
                onChange={setAccTeam}
              />
              <Dropdown<string>
                fixedMenu
                aria-label="등급 필터"
                value={accRole}
                options={[{ value: '', label: '등급 전체' }, ...roleOpts.map((r) => ({ value: r, label: <RoleName label={r} /> }))]}
                onChange={setAccRole}
              />
              {accFiltered && <FilterReset onClick={resetAccFilters} />}
            </FilterBar>
          )}
          {activeTab === 'views' && (
            <>
              {cur.views.length ? (
                <table className="its-table-hover usage-table">
                  <colgroup>
                    <col />
                    <col className="col-us-count" />
                    <col className="col-us-count" />
                    <col className="col-us-duration" />
                    <col className="col-us-duration" />
                  </colgroup>
                  <thead>
                    <tr>
                      <Th>화면</Th>
                      <SortableTh {...sortThProps(viewSort)} sortKey="visits" className="its-num" tip="방문|그 화면을 연 기기 수를 날마다 더한 값 (같은 기기는 하루 1회)">방문</SortableTh>
                      <SortableTh {...sortThProps(viewSort)} sortKey="pageviews" className="its-num">페이지뷰</SortableTh>
                      <SortableTh {...sortThProps(viewSort)} sortKey="seconds" className="its-num">총 이용시간</SortableTh>
                      <SortableTh {...sortThProps(viewSort)} sortKey="avg" className="its-num" tip="평균 이용시간|총 이용시간 ÷ 페이지뷰 (화면을 한 번 열 때 평균)">평균 이용시간</SortableTh>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedViews.map((v) => {
                      const users = viewUsers.get(v.view) ?? [];
                      const isOpen = openViews.has(v.view);
                      return (
                        <React.Fragment key={v.view}>
                          <TreeParentRow
                            label={viewTitle(v.view)}
                            childCount={users.length}
                            countUnit="명"
                            open={isOpen}
                            onToggle={() => setOpenViews((prev) => toggledSet(prev, v.view))}
                          >
                            <NumTd value={v.visits} unit="회" />
                            <NumTd value={v.pageviews} unit="회" />
                            <NumTd>{durationText(v.seconds)}</NumTd>
                            <NumTd>{v.pageviews ? durationText(v.seconds / v.pageviews) : '–'}</NumTd>
                          </TreeParentRow>
                          {/* 펼친 줄은 그 계정의 이 화면 이용 — 방문은 기기 기준이라 계정 줄에는 없다 */}
                          {isOpen &&
                            users.map((u) => (
                              <TreeChildRow key={u.a.userId} label={u.info.position ? `${u.info.name} ${u.info.position}` : u.info.name}>
                                <NumTd value={null} />
                                <NumTd value={u.pageviews} unit="회" />
                                <NumTd>{durationText(u.seconds)}</NumTd>
                                <NumTd>{u.pageviews ? durationText(u.seconds / u.pageviews) : '–'}</NumTd>
                              </TreeChildRow>
                            ))}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              ) : (
                <EmptyState message="이 기간에 기록된 화면 이용이 없습니다." />
              )}
            </>
          )}
          {activeTab === 'accounts' && cur.accounts !== null && (
            <>
              {cur.accounts === 'setup' ? (
                <Notice tone="warn">
                  계정별 기록 함수가 아직 없습니다. Supabase SQL Editor에서 <code>supabase/usage.sql</code>을 다시 실행하면 그때부터 계정별 기록이 쌓입니다.
                </Notice>
              ) : shownAccounts.length ? (
                <table className="its-table-hover usage-table usage-accounts">
                  <colgroup>
                    <col className="col-us-name" />
                    <col className="col-us-id" />
                    <col className="col-us-company" />
                    <col />
                    <col className="col-us-role" />
                    <col className="col-us-count" />
                    <col className="col-us-duration" />
                    <col className="col-us-duration" />
                    <col className="col-us-date" />
                  </colgroup>
                  <thead>
                    <tr>
                      <Th>담당자</Th>
                      <Th tip="아이디|그룹웨어 로그인은 그룹웨어 아이디, 관리자 로그인은 이메일">아이디</Th>
                      <Th>회사</Th>
                      <Th>부서</Th>
                      <SortableTh {...sortThProps(accountSort)} sortKey="role" tip={`등급|계정 관리에 정해진 등급\n${ROLE_TIP}`}>등급</SortableTh>
                      <SortableTh {...sortThProps(accountSort)} sortKey="pageviews" className="its-num">페이지뷰</SortableTh>
                      <SortableTh {...sortThProps(accountSort)} sortKey="seconds" className="its-num">총 이용시간</SortableTh>
                      <SortableTh {...sortThProps(accountSort)} sortKey="avg" className="its-num" tip="평균 이용시간|총 이용시간 ÷ 페이지뷰 (화면을 한 번 열 때 평균)">평균 이용시간</SortableTh>
                      <SortableTh {...sortThProps(accountSort)} sortKey="lastAt" className="its-num" tip="마지막 접속|그 계정의 마지막 기록 시각 (한국 시간)">마지막 접속</SortableTh>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedAccounts.map(({ a, info }) => {
                      const isOpen = openAccounts.has(a.userId);
                      return (
                        <React.Fragment key={a.userId}>
                          <TreeParentRow
                            label={info.name}
                            sub={info.position || undefined}
                            childCount={a.views.length}
                            showCount={false}
                            open={isOpen}
                            onToggle={() => setOpenAccounts((prev) => toggledSet(prev, a.userId))}
                          >
                            <td title={info.id ? `${info.idTitle} ${info.id}` : undefined}>{info.id || '–'}</td>
                            <td title={info.company || undefined}>{info.company || '–'}</td>
                            <td title={info.team || undefined}>{info.team || '–'}</td>
                            <td>{info.role ? <RoleName label={info.role} /> : '–'}</td>
                            <NumTd value={a.pageviews} unit="회" bold />
                            <NumTd>{durationText(a.seconds)}</NumTd>
                            <NumTd>{a.pageviews ? durationText(a.seconds / a.pageviews) : '–'}</NumTd>
                            <NumTd>{lastAtText(a.lastAt)}</NumTd>
                          </TreeParentRow>
                          {isOpen &&
                            a.views.map((v) => (
                              <TreeChildRow key={v.view} label={viewTitle(v.view)} labelColSpan={5}>
                                <NumTd value={v.pageviews} unit="회" />
                                <NumTd>{durationText(v.seconds)}</NumTd>
                                <NumTd>{v.pageviews ? durationText(v.seconds / v.pageviews) : '–'}</NumTd>
                                <NumTd value={null} />
                              </TreeChildRow>
                            ))}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              ) : (
                <EmptyState
                  message={accFiltered ? '조건에 맞는 계정이 없습니다.' : '이 기간에 로그인해서 이용한 기록이 없습니다.'}
                  description={accFiltered ? undefined : cur.accountSince ? `계정별 기록은 ${cur.accountSince.replace(/-/g, '.')}부터 쌓였습니다.` : '계정별 기록은 배포 후부터 쌓입니다.'}
                />
              )}
            </>
          )}
          {activeTab === 'teams' && (
            <>
              {teams.length ? (
                <table className="its-table-hover usage-table">
                  <colgroup>
                    <col />
                    <col className="col-us-count" />
                    <col className="col-us-count" />
                    <col className="col-us-duration" />
                    <col className="col-us-duration" />
                    <col className="col-us-date" />
                  </colgroup>
                  <thead>
                    <tr>
                      <Th tip="부서|그룹웨어 직원 명단의 지금 부서 — 회사가 달라도 부서 이름이 같으면 한 줄로 묶는다 (흐린 글자는 회사)">부서</Th>
                      <SortableTh {...sortThProps(teamSort)} sortKey="users" className="its-num" tip="이용자|이 기간에 로그인해서 화면을 연 계정 수">이용자</SortableTh>
                      <SortableTh {...sortThProps(teamSort)} sortKey="pageviews" className="its-num">페이지뷰</SortableTh>
                      <SortableTh {...sortThProps(teamSort)} sortKey="seconds" className="its-num">총 이용시간</SortableTh>
                      <SortableTh {...sortThProps(teamSort)} sortKey="perUser" className="its-num" tip="1인 평균 이용|총 이용시간 ÷ 이용자 (펼친 줄은 그 사람의 총 이용시간)">1인 평균 이용</SortableTh>
                      <SortableTh {...sortThProps(teamSort)} sortKey="lastAt" className="its-num" tip="마지막 접속|부서 안에서 가장 최근 기록 시각 (한국 시간)">마지막 접속</SortableTh>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedTeams.map((g) => {
                      const isOpen = openTeams.has(g.key);
                      return (
                        <React.Fragment key={g.key}>
                          <TreeParentRow
                            label={g.team || '부서 없음'}
                            sub={g.companies.join(' · ') || undefined}
                            childCount={g.members.length}
                            showCount={false}
                            open={isOpen}
                            onToggle={() => setOpenTeams((prev) => toggledSet(prev, g.key))}
                          >
                            <NumTd value={g.members.length} unit="명" />
                            <NumTd value={g.pageviews} unit="회" bold />
                            <NumTd>{durationText(g.seconds)}</NumTd>
                            <NumTd>{g.members.length ? durationText(g.seconds / g.members.length) : '–'}</NumTd>
                            <NumTd>{lastAtText(g.lastAt)}</NumTd>
                          </TreeParentRow>
                          {isOpen &&
                            g.members.map(({ a, info }) => (
                              <TreeChildRow key={a.userId} label={[info.name, info.position, g.companies.length > 1 && info.company && `(${info.company})`].filter(Boolean).join(' ')}>
                                <NumTd value={null} />
                                <NumTd value={a.pageviews} unit="회" />
                                <NumTd>{durationText(a.seconds)}</NumTd>
                                <NumTd>{durationText(a.seconds)}</NumTd>
                                <NumTd>{lastAtText(a.lastAt)}</NumTd>
                              </TreeChildRow>
                            ))}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              ) : (
                <EmptyState message={accFiltered ? '조건에 맞는 부서가 없습니다.' : '이 기간에 로그인해서 이용한 기록이 없습니다.'} />
              )}
            </>
          )}
          {activeTab === 'campaigns' && cur.searches && (
            <>
              {campaignRows.length ? (
                <table className="its-table-hover usage-table">
                  <colgroup>
                    <col />
                    <col className="col-us-count" />
                    <col className="col-us-count" />
                    <col className="col-us-date" />
                  </colgroup>
                  <thead>
                    <tr>
                      <Th tip="캠페인|캠페인·광고그룹 이름을 눌러 연 검색 결과와, 캠페인 이름 그대로 찾은 검색 — 펼치면 광고그룹·키워드">캠페인</Th>
                      <SortableTh {...sortThProps(campaignSort)} sortKey="checks" className="its-num" tip="확인|그 캠페인으로 검색 결과를 연 횟수">확인</SortableTh>
                      <SortableTh {...sortThProps(campaignSort)} sortKey="devices" className="its-num" tip="확인한 기기|그 캠페인을 확인한 기기 수 (기간 안에서 같은 기기는 1대, 광고그룹·키워드마다 따로 세므로 그중 가장 큰 값)">확인한 기기</SortableTh>
                      <SortableTh {...sortThProps(campaignSort)} sortKey="lastAt" className="its-num" tip="마지막 확인|가장 최근에 그 캠페인을 확인한 시각 (한국 시간)">마지막 확인</SortableTh>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedCampaigns.map((c) => {
                      const isOpen = openCampaigns.has(c.campaign);
                      const canOpen = c.terms.length > 1 || !!parseScope(c.terms[0].term)?.adgroup;
                      return (
                        <React.Fragment key={c.campaign}>
                          <TreeParentRow
                            label={c.campaign}
                            childCount={canOpen ? c.terms.length : 0}
                            showCount={false}
                            open={isOpen}
                            onToggle={() => setOpenCampaigns((prev) => toggledSet(prev, c.campaign))}
                          >
                            <NumTd value={c.checks} unit="회" />
                            <NumTd value={c.devices} unit="대" />
                            <NumTd>{lastAtText(c.lastAt)}</NumTd>
                          </TreeParentRow>
                          {isOpen &&
                            canOpen &&
                            sortRows(c.terms, (t) => t.searches, 'desc').map((t) => (
                              <TreeChildRow key={t.term} label={campaignTermLabel(t.term)}>
                                <NumTd value={t.searches} unit="회" />
                                <NumTd value={t.devices} unit="대" />
                                <NumTd>{lastAtText(t.lastAt)}</NumTd>
                              </TreeChildRow>
                            ))}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              ) : (
                <EmptyState
                  message="이 기간에 캠페인을 확인한 기록이 없습니다."
                  description={`캠페인·광고그룹 이름을 눌러 검색 결과를 열면 기록됩니다.${cur.searchSince ? ` 검색 기록은 ${cur.searchSince.replace(/-/g, '.')}부터 쌓였습니다.` : ''}`}
                />
              )}
            </>
          )}
          {activeTab === 'categories' && (
            <>
              {cur.categories === null ? (
                <Notice tone="warn">
                  카테고리 기록 함수가 아직 없습니다. Supabase SQL Editor에서 <code>supabase/usage.sql</code>을 다시 실행하면 그때부터 기록이 쌓입니다.
                </Notice>
              ) : cur.categoryGroups.length ? (
                <table className="its-table-hover usage-table">
                  <colgroup>
                    <col />
                    <col className="col-us-count" />
                    <col className="col-us-count" />
                    <col className="col-us-duration" />
                    <col className="col-us-duration" />
                  </colgroup>
                  <thead>
                    <tr>
                      <Th>카테고리</Th>
                      <SortableTh {...sortThProps(categorySort)} sortKey="visits" className="its-num" tip="방문|그 카테고리를 고른 기기 수를 날마다 더한 값 (같은 기기는 하루 1회)">방문</SortableTh>
                      <SortableTh {...sortThProps(categorySort)} sortKey="picks" className="its-num" tip="선택|카테고리 필터(카테고리 효율·키워드·견적 목록)로 고르거나, 표에서 카테고리 줄을 펼치거나, 카테고리로 검색한 횟수">선택</SortableTh>
                      <SortableTh {...sortThProps(categorySort)} sortKey="seconds" className="its-num" tip="필터 이용시간|카테고리 필터를 그 카테고리로 둔 채 실제로 본 시간 (줄 펼침·카테고리 검색은 시간을 세지 않음)">필터 이용시간</SortableTh>
                      <SortableTh {...sortThProps(categorySort)} sortKey="perPick" className="its-num" tip="선택당 이용|필터 이용시간 ÷ 선택">선택당 이용</SortableTh>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedCategories.map((g) => {
                      const children = cur.categories!.filter((c) => c.category === g.category || c.category.startsWith(`${g.category} > `));
                      const hasSubCats = children.some((c) => c.category !== g.category);
                      // 펼치면 2차 카테고리 다음에 그 카테고리를 고른 부서 — 부서를 남기기 전 기록은 '부서 기록 전' 한 줄 (이름 있는 부서가 있을 때만)
                      const teamRows = (cur.categoryTeams || []).filter((t) => t.category === g.category).sort((x, y) => (x.team ? 0 : 1) - (y.team ? 0 : 1) || y.picks - x.picks);
                      const hasTeams = teamRows.some((t) => t.team);
                      const hasChildren = hasSubCats || hasTeams;
                      const isOpen = openCats.has(g.category);
                      return (
                        <React.Fragment key={g.category}>
                          <TreeParentRow
                            label={g.category}
                            sub={g.views.map(viewTitle).join(' · ')}
                            childCount={hasChildren ? (hasSubCats ? children.length : 0) + (hasTeams ? teamRows.length : 0) : 0}
                            open={isOpen}
                            onToggle={() => setOpenCats((prev) => toggledSet(prev, g.category))}
                          >
                            <NumTd value={g.visits} unit="회" />
                            <NumTd value={g.picks} unit="회" bold />
                            <NumTd>{durationText(g.seconds)}</NumTd>
                            <NumTd>{g.picks && g.seconds ? durationText(g.seconds / g.picks) : '–'}</NumTd>
                          </TreeParentRow>
                          {hasSubCats &&
                            isOpen &&
                            children.map((c) => (
                              <TreeChildRow key={c.category} label={c.category === g.category ? '1차 전체' : childLabelOf(c.category, g.category)}>
                                <NumTd value={c.visits} unit="회" />
                                <NumTd value={c.picks} unit="회" />
                                <NumTd>{durationText(c.seconds)}</NumTd>
                                <NumTd>{c.picks && c.seconds ? durationText(c.seconds / c.picks) : '–'}</NumTd>
                              </TreeChildRow>
                            ))}
                          {hasTeams &&
                            isOpen &&
                            teamRows.map((t) => (
                              <TreeChildRow
                                key={`team:${t.company}·${t.team}`}
                                label={
                                  t.team ? (
                                    <>
                                      <Muted small>부서</Muted> {t.team}
                                      {t.company && <Muted small> {t.company}</Muted>}
                                    </>
                                  ) : (
                                    <Muted>부서 기록 전</Muted>
                                  )
                                }
                              >
                                <NumTd value={t.visits} unit="회" />
                                <NumTd value={t.picks} unit="회" />
                                <NumTd>{durationText(t.seconds)}</NumTd>
                                <NumTd>{t.picks && t.seconds ? durationText(t.seconds / t.picks) : '–'}</NumTd>
                              </TreeChildRow>
                            ))}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              ) : (
                <EmptyState
                  message="이 기간에 카테고리를 고른 기록이 없습니다."
                  description={`카테고리 효율·키워드·견적 목록의 카테고리 필터, 카테고리 효율 표의 줄 펼침, 카테고리로 연 검색(검색창 카테고리 필터·종합 요약 카테고리 이름·카테고리 이름 입력)을 셉니다.${cur.categorySince ? '' : ' 카테고리 기록은 배포 후부터 쌓입니다.'}`}
                />
              )}
            </>
          )}
          {activeTab === 'daily' && (
            <>
              <table className="its-table-hover usage-table">
                <colgroup>
                  <col />
                  <col className="col-us-count" />
                  <col className="col-us-count" />
                  <col className="col-us-duration" />
                  <col className="col-us-duration" />
                </colgroup>
                <thead>
                  <tr>
                    <SortableTh {...sortThProps(dailySort)} sortKey="date">{monthly ? '월' : '날짜'}</SortableTh>
                    <SortableTh {...sortThProps(dailySort)} sortKey="visits" className="its-num" tip="방문|그날 접속한 기기 수 (같은 기기는 하루 1회, 월은 날마다 더한 값)">방문</SortableTh>
                    <SortableTh {...sortThProps(dailySort)} sortKey="pageviews" className="its-num">페이지뷰</SortableTh>
                    <SortableTh {...sortThProps(dailySort)} sortKey="seconds" className="its-num">이용시간</SortableTh>
                    <SortableTh {...sortThProps(dailySort)} sortKey="perVisit" className="its-num" tip="방문당 이용|이용시간 ÷ 방문">방문당 이용</SortableTh>
                  </tr>
                </thead>
                <tbody>
                  {buckets.length === 0 && (
                    <EmptyRow colSpan={5} message="이 기간에 기록된 방문이 없습니다." />
                  )}
                  {sortedBuckets.map((d) => (
                    <tr key={d.date}>
                      <td>{monthly ? monthText(d.date) : dayWithWeekday(d.date)}</td>
                      <NumTd value={d.visits || null} unit="회" />
                      <NumTd value={d.pageviews || null} unit="회" />
                      <NumTd>{durationText(d.seconds)}</NumTd>
                      <NumTd>{d.visits ? durationText(d.seconds / d.visits) : '–'}</NumTd>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </Card>
      </>
    );
  }


  return (
    <View name="usage" title={TITLE}>
      <ViewHeader title={TITLE} description="직원들이 광고 인사이트를 얼마나 자주, 얼마나 오래 보는지 보여 줍니다." status="live" />
      {body}
    </View>
  );
};
