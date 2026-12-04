# 공용 컴포넌트 활용 전수조사 (2026-12-04)

CLAUDE.md "UI 컴포넌트 재사용 규칙" 기준으로 `src/` 전체(.tsx 144개, SCSS)를 조사했다. 코드는 고치지 않았다.

## 한눈에 보기

| 영역 | 상태 | 주요 문제 |
|---|---|---|
| 일반 화면·컴포넌트 (`views/`, `components/*`) | 대체로 잘 씀 | 정렬 직접 구현 9곳, 표 위 필터·펼침 줄·계정 칸 복사, `AdminView` 만 `View` 미사용 |
| 유입 · 전환 (`src/analytics/`) | 가장 많이 어긋남 | 직접 쓴 `<th>` 약 40개, 자체 Card 제목·TableWrap·EmptyState·Tag·Button·SegmentedControl 래퍼, `target="_blank"` |
| 공용 라이브러리 (`common/`, `charts/`, hooks, utils) | 구조 문제 일부 | `InsightPanel` 이 서버 요청·3분 재확인을 직접 함, 쓰이지 않는 코드, CLAUDE.md 표 누락(`MultiChart`) |
| SCSS | 미디어 쿼리·옛 클래스는 깨끗 | `.qr-table .col-date` 7rem·`.col-source` 10rem 이 토큰(6.5·14rem)과 다름, `--h-*` 높이 토큰이 analytics 범위에만 있음 |

지켜지고 있는 것: 숫자 미디어 쿼리 0건, 옛 클래스 `.card`·`.btn`·`.kpi` 0건, `window.confirm` 0건, `<td className="n">`·`<div className="empty">` 0건, `ChevronRight` 직접 사용 0건, `quoteStatsOf` 복사 0건, analytics 부품을 다른 화면에서 가져다 쓴 곳 0건, 화면 배치 순서(머리말 → KPI → AI 요약) 위반 0건.

## 1. 높음 — 규칙 위반이 분명한 것

### 일반 화면
| 파일:줄 | 내용 | 바꿀 것 |
|---|---|---|
| `views/AdminView.tsx:204` | 화면 바깥 틀을 `<div className="admin-view">` 로 직접 만듦 (화면 중 유일) | `View` |
| `components/Layout/HeaderProfileMenu.tsx:73-93` | `<button className="its-btn …">` 직접 | `Button` |
| `components/Layout/LoginForm.tsx:454-465` | `<button className="its-btn btn-dev-login">` + 아이콘 직접 | `Button icon` |
| `components/admin/QuotesRawAdminTable.tsx:454-466` | 빈 표 줄 직접 | `EmptyRow` |
| `keywords/AdCreativesList.tsx:280,294`, `admin/QuotesRawAdminTable.tsx:530` | `its-skeleton` 클래스 복사 | `SkelBar` |
| `keywords/AdCreativesList.tsx:373` | `its-badge-sm` 뱃지 직접 | `StatusBadge size="sm"` |
| `admin/QuotesRawAdminTable.tsx:285` | `its-muted` 직접 | `Muted` |
| `quotes/QuoteListTable.tsx:122-128`, `keywords/KeywordAccordionTable.tsx:138-152` | Set 토글 직접 | `toggledSet` |
| `quotes/MonthlyQuotesTable.tsx:140,145` | `month.startsWith` 필터 | `rowsByPeriod` |
| `GwMembers:76`, `CatEfficiencyTable:95`, `QuotesRawAdminTable:248`, `QuoteListTable:152`, `PurchasedGoodsTable:135`, `MediaStatsTable:394`, `SpendDetailTable:63`, `AdCreativesList:481`, `SearchKeywordTable:46`, `KeywordAccordionTable:176,370` | 정렬을 손으로 구현 (`sortRows` 는 2곳만 사용) | `sortRows` + `sortThProps` |

### 유입 · 전환 (`src/analytics/components/`)
| 파일:줄 | 내용 | 바꿀 것 |
|---|---|---|
| `SourceNotice.tsx:13-33` | `target="_blank"` 직접, `SecSrc` 를 다시 만듦 | `SecSrc` |
| `ConversionSection:286-299`, `PageAnalysisDetails` 24곳, `PopularPagesCard:70`, `ShopCard:91`, `YearSummaryTable:76`, `WhyCard:24`, `SiteLink:30` | 직접 쓴 `<th>` | `Th` (설명은 `tip`) |
| `CardHeader.tsx` (사용 6곳), `PageAnalysisDetails:32`, `YearView:158`, `PageSearchCard:33` | Card 제목 줄 직접 | `Card title·subtitle·tools` |

### 공용 라이브러리·SCSS
| 파일:줄 | 내용 | 바꿀 것 |
|---|---|---|
| `components/common/InsightPanel.tsx:67-104` | 공용 카드가 `requestAiInsight` 요청·3분 `setInterval` 재확인을 직접 함 ("공용은 표현만" 위반) | 요청은 `hooks/useAiInsight` 로 분리 |
| `styles/_components.scss:292,320` | `.qr-table .col-date` 7rem, `.col-source` 10rem — 토큰 이름과 같은데 값이 다름 | `var(--col-date)`·`var(--col-source)` (화면 폭 바뀜 주의) |

## 2. 중간 — 중복이라 공용으로 빼면 좋은 것

- **표 위 필터 줄 복사**: `quotes/QuoteListTable.tsx:196-231` ↔ `admin/QuotesRawAdminTable.tsx:354-428` → `FilterBar` + `CategoryFilter`
- **펼침 줄 복사 (3곳)**: `QuoteListTable:273`, `search/SearchQuoteTable:109`, `AdCreativesList:378` (같은 `tr.cr-row can-open` + 키보드 버튼 + `AccordionChevron`) → 공용 펼침 줄. `common/TableRows` 의 `TreeParentRow`·`MonthRow` 도 같은 마크업을 따로 씀
- **계정 칸 묶음 복사 (3곳)**: `usage/UsageOnlineCard:124`, `views/UsageView:555`, `admin/GwMembers:151`
- **합계 줄 건수 표기 복사 (3곳)**: `MediaStatsTable:476`, `AdCreativesList:549`, `KeywordAccordionTable:463` (`합계<small className="grp-total-cnt">`) → `TotalRow` 에 건수 prop
- **매체 아이콘 + 이름**: `DevicesView:484`, `SearchKeywordTable:51`, `UsageOnlineCard:120` → `IconLabel`
- **% 직접 계산**: `MediaStatsTable:108,188`, `CatEfficiencyView:271`, `DevicesView:64`, `AdsView:197,203`, analytics `ShopCard:122`·`SuspiciousPageNote:18` → `pctLabel`·`ctrText` (정수일 때 표기가 달라짐)
- **창·메뉴 직접 구현**: `AccessGate:80-87` (모달 클래스 복사), `AdCreativesList:63-118` (이미지 확대 portal + Esc), `KeywordAccordionTable:254-298` (+N개 더보기 메뉴) → `Modal`·`Dropdown`
- **순위 막대 직접**: `cat-efficiency/CpaRankList.tsx:20-37` → `CategoryBarChart`/`RankBars`
- **Card 제목 직접**: `QuotesRawAdminTable:280-328` → `Card title·tools`
- **KPI 보조 줄 직접**: `AdsView:197,348` → `KpiDetailItems`
- **analytics 래퍼 중복**: `Tag`→`StatusBadge`, `EmptyState`→common `EmptyState`, `TableWrap`(7곳)→`Card tableWrap`, `SegmentedControl`·`Button`→common, `PageDrawer` 제목·뱃지→`Modal title`, `LivePanel` `DeltaChip`→`DeltaSpan`, `WhyCard`·`PageAnalysisResult:42` 직접 `its-card`→`Card`, `conv-total-pill`·`rate-badge`·`code-pill`·`goods-tag`→`NumTd bold`/`StatusBadge`/its-ui `Code`
- **analytics 서랍 배치**: `PageAnalysisResult.tsx:79-95` 알림 4종이 KPI 보다 위
- **공용 안의 화면 로직**: `CategoryFilter` (상태·이용 기록·계산 함수), `PeriodNav` (전역 저장소·portal, App 만 사용 → `Layout/` 로)
- **its-ui 와 겹침**: `common/TableRows` `EmptyRow` ↔ its-ui `EmptyRow`, `DeltaSpan`(옛 `.d` 클래스) ↔ its-ui `Delta`
- **CSS 중복**: `.ql-col-*` (`_views.scss:2058-2099`) 가 `.qr-table .col-*` 와 값까지 같음
- **높이 토큰 범위**: `--h-12`~`--h-64` 가 `analytics/styles/_variables.scss` 의 `.view-analytics` 안에만 있어 다른 화면은 규칙을 지킬 수 없음 → `:root` 로 이동. 직접 높이 19건·패딩으로 높이 9건
- **열 너비 rem 직접 약 24곳 (`--col-*` 미사용)**: `_views.scss` `.col-mo-*`·`.col-sq-date`·`.ql-col-*`, analytics `_components.scss` `.td-*`, `CategoryBarChart:61`·`SourceBarChart:60`
- **CLAUDE.md 표 누락·낡음**: `charts/MultiChart`(9곳 사용) 누락, `PeriodNavSlot` 누락, `TabBar` 설명의 `.kw-tabs` 는 지금 `.its-tabs`, 반응형 예시의 `.kpi .v`·`.btn` 은 옛 이름
- **JSDoc 없는 공용 props**: `ViewHeader`·`SecSrc`, `PeriodNav`, `MediaPill`, `CategoryBarChart`, `SourceBarChart`, `DeltaSpan`
- **옛 클래스 이름 잔존**: `gate-*`·`btn-login`(→ its-ui 로그인), `qr-savebar*`(→ its-ui `SaveBar`)

## 3. 낮음 — 정리하면 좋은 것

- **안 쓰는 코드**: `common/SortIcon.tsx`, `hooks/useElementWidth.ts`, `ThLabel`·`dismissToast`·`DEFAULT_DATE_PRESETS`·`LegendItem` 재내보내기, `utils/dayRange` `orderedRange`, analytics `Dropdown.tsx`·`format.ts` `axisC`·`fmtC`·`periodLabel`, 쓰이지 않는 props(`Skeleton` `barCount`·`title`, `DashboardSkeleton` `hasEstimate`)
- **파일 안에서만 쓰는데 export**: `utils/format` `QUOTE_OTHER`·`standardCategoryOf`·`AD_TO_QUOTE_CAT` 등 약 17개
- **훅이 아닌 API 함수가 hooks/ 에**: `useMembers`·`useGwMembers` → `lib/`
- **analytics 빈 값 기호**: `analytics/utils/format.ts` 는 `―`(U+2015), 규칙은 `–`
- **기타**: `AdReport.tsx:249,252` 툴바 버튼 → `Button`, `UsageView:246` → `SkelTableCard`, `SearchView:708` → `Muted as="p"`, `App.tsx:464` 즐겨찾기 버튼, `SearchQuoteTable:103` `reverse()` 정렬 가정

## 정당한 예외로 본 것

- `report/AdReport.tsx` 의 문서 틀·표 (인쇄용 A4 전용 스타일)
- `DevicesView`·`PurchasesView` 의 `PENDING = '수집 전'` (로딩이 아니라 미수집 상태)
- `SurveyView`·`MonthlyQuotesTable:154~184` 의 날짜 필터 (`month` 필드 없음)
- 펼침 줄의 키보드용 버튼 (접근성)
- `grp-naver`·`grp-google` (매체 색, 주석으로 의도 명시)


## 진행 기록

- 1단계 기계적 치환 — fd8cde5
- 2단계 정렬 통일 — 2ec9490 (빈 칸은 오름차순에서도 맨 뒤)
- 3단계 공용 구조 — 837cf5d (`useAiInsight`, `--h-*` :root, `--col-source-compact`)
- 4단계 중복 추출 — a597284: `ExpandableRow`·`ExpandToggle`·`TotalCountLabel`·`TextTd`, 견적 목록 필터 → `FilterBar`, analytics `CardHeader` 삭제(제목 h2 → h3, 위치·크기 측정값 같음)
  - 남긴 것: analytics `TableWrap` (공용 `Card tableWrap` 은 카드 전체가 가로 스크롤돼 모양이 달라짐), 견적 원본 `.qr-filter` (테두리·바탕이 있는 다른 모양), `.ql-col-*` ↔ `.qr-table .col-*` 값 중복

- 훅 1·2순위 — 4442546: `useVisiblePolling` 7곳(AI 분석 현황 카드 숨긴 탭 호출 고침), `useShowMore` 4곳. 남은 것: 키워드 표(10개씩 늘림)·`showAll` 만 쓰는 약 12곳은 그대로
- 훅 3·5순위 — `useAsyncData` 4곳(유입 · 전환·기기별·구매 상세·이용 현황), `usePagedRows` 2곳(견적 목록·견적 원본, 손으로 부르던 setPage(1) 11번 삭제). 제외: 보고서 글꼴 기다리기·App 일별 기록 누적(동작이 다름)
- 훅 4순위 — `useSubmit` 5개 파일 11곳(승인 다시 요청·계정 설정 3·계정 정보 수정·마스터 이전·로그인 폼 5). `useProfileForm`(이름·회사·팀 입력)은 아직. 화면 확인(12-04): 로그인 폼(빈 칸·서버 오류·누르는 중), 비밀번호 재설정 1·2단계(확인 불일치 fail·서버 오류·이메일 바꾸기 reset) 정상 — 서버 응답은 브라우저 안에서 가짜 오류로 바꿔 값이 밖으로 나가지 않게 함. 가입·승인 다시 요청·계정 정보 수정은 cafe24 빌드(그룹웨어 로그인)에서 그려지지 않아 미확인
- 훅 7순위 — `useOrgFilter`+`orgFilterOf` 2곳(계정 관리 직원 표·이용 현황 계정별·부서별). 직원 표 회사·부서 선택지는 가나다순(ko)으로 맞춤
- 기존 훅 미사용 정리 — `useChartTableMode('table')` 4칸(매체 광고비 1·기기별 3)
- 남은 것 (다음 후보): `App.tsx` 쪼개기(6순위, 큼), 견적 표 2곳 → `useCategoryFilterState`(두 표의 '전체' 값이 `ALL` 이라 선택지 계산까지 바꿔야 해 보류), 소재 이미지 확대 → `Modal`(스크롤 잠금·포커스 가두기, 모양 확인 필요), `useProfileForm`(이름·회사·팀 입력 3곳)
- 훅 6순위 1단계 — `App.tsx` 713→623줄: 달 목록 `useAvailableMonths`, 일·기간 자료·일별 과거분 받기·전월/전년 동기간 `useDayPeriodData`. 2단계 — 이용 현황 기록 `useViewUsage`(로컬은 기록을 보내지 않아 요청은 미확인). 남은 것: 기간 상태·주소 동기화(뒤로 가기·권한 넘김과 얽혀 있어 보류)
- 하지 않기로 함 — 소재 이미지 확대 → `Modal`: Modal 은 카드·닫기 버튼이 있는 창이라 이미지만 띄우는 지금 모양과 달라짐. `useProfileForm`: 가입·승인 다시 요청은 이미 `ProfileFields` 를 함께 쓰고, 계정 설정·계정 정보 수정은 이름표 달린 칸(`Field`)이라 모양이 달라 상태 3개만 같음 — 훅으로 얻는 것이 적음
- 버그 고침 `6eac8c0` — 주소에 m 없이 from·to 만 있으면 KPI 가 이번 달 값을 보이던 문제 (App 분리 확인 중 발견)
- 오늘 훅 커밋 재검토(별도 에이전트) 후 고침 — 사이트를 바꿔도 실시간 접속을 다음 15초까지 안 받고 이전 사이트 값과 비교하던 것, 대시보드 15분 타이머가 사이트·계정을 바꿔도 이어지던 것(`restartKey`), 원본 관리 필터 초기화가 첫 페이지로 안 가던 경우
- `OrgFilterBar` (common/FilterBar) — 직원 표·이용 현황의 같은 필터 줄 2곳을 묶음 (DOM·문구·초기화 동작 그대로). 전수조사 후보는 이것으로 모두 끝
- 정밀 점검 후 버그 고침 — b52a4c5 (같은 메뉴 다시 누르기·검색 다시 하기에 기간이 주소에서 빠지던 것, 권한 넘김은 기록 안 남김, 견적 원본 관리 사이트 바꿈, 뷰어 검색창 요약, 뒤로 가기 묶음 탭, 내보내기 창 저절로 다시 뜸, 늦은 일별 실패, 계정 바뀜 등급·명단, CSV 임시 주소), 009a464 (검색 일·기간 키워드만 일치 광고비가 달 전체로 더해지던 것), d74ee94 (PDF 보고서 "네이버·구글 합계" → 실제 매체), 292ce75 (온코어 유입 · 전환 5분 갱신이 수집 시작 전·빈 달을 거르지 않던 것)
- 정리 — 07afa88 (`periodMonthsOf`, 기기별 `compareMonthsOf`, 원본 `inDayRange`, analytics Tag·Button 삭제, .btn-excel·.btn-ghost 삭제), c949780 (`Field` → common, `systemPrefersDark`, 높이 2rem → `--h-32` 5곳), 374d3bb (`useStepMore` 2곳), 0909a92 (이용 현황 `SkelTableCard`, 헤더 프로필 `Button`)
- 남긴 것 — `_views.scss` 높이 토큰 4곳(다른 세션 미커밋 변경과 같은 파일)
- 남긴 것 처리 (12-04 AFK) — 5b13086 견적 표 2곳 카테고리 선택지 `categoryFilterOptions`, 6a406f9 "웹앱이 어제까지만 보낸다" 주석(실제로는 화면 `clipForGuest` 가 자름), dccb294·ed01aa7 온코어 견적 원본 카테고리 저장을 보기만으로(저장이 아이티켓 웹앱으로 가 `oncore:번호` 로만 쌓이고 온코어 통계에 반영 안 됨) → d3b82c7 에서 온코어 웹앱으로 번호만 보내게 고치고 막은 것은 되돌림. 남은 확인: 실제 저장 한 번(운영 시트 쓰기), 아이티켓 시트의 `oncore:12·13·16` 3줄 정리
- 사용자 결정 반영 (12-04) — e89eb20 연도 합계의 진행 중인 달을 작년 같은 날짜까지 못 자르면 전년 비교 숨김(`noYearCompare`), 86e3647 일·기간 31일까지(`MAX_RANGE_DAYS`, its-ui DatePicker 에 최대 일수 옵션이 생기면 고를 수 없게 옮길 것), 59f5e76 월말 예상·MDF 일할 비교 삭제

## 훅으로 뺄 만한 것 (2026-12-04 추가 분석)

효과 큰 순. 위치는 직접 열어 확인했다.

| 순위 | 훅 (제안) | 같은 코드가 있는 곳 | 효과 |
|---|---|---|---|
| 1 | `useVisiblePolling(fn, ms, { skipHidden, onVisible })` — setInterval + 탭 숨김/복귀(visibilitychange) + 정리 | `Layout/AccessGate:139-155`, `usage/UsageOnlineCard:41-62`, `data/AiInsightStatusCard:31-42`(숨긴 탭에서도 계속 부름), `hooks/useDashboardData:172-184`, `analytics/hooks/useDashboardData:164-178`, `analytics/hooks/useLivePolling:82-123`, `hooks/useAiInsight` 대기 줄 재확인 | 높음 — 숨긴 탭 호출 버그도 같이 고침 |
| 2 | `useShowMore(list, limit, resetKey)` → `{ shown, expanded, toggle }` | 렌더 중 ref 로 접기: `OverviewView:92`, `CatEfficiencyView:111,284`, `KeywordAccordionTable:156` / useEffect 로 접기: analytics `ShopCard:57`, `ConversionSection:185` / `showAll` 만: 약 12곳 | 높음 — 같은 일을 세 방식으로 함 |
| 3 | `useAsyncData(loader, deps)` → `{ data, loading, error }` (`let alive` 패턴) | `AnalyticsView:61`, `DevicesView:107`, `PurchasesView:74`, `UsageView:186`, `report/AdReport:39,63`, `App:219` | 중~높음 |
| 4 | `useSubmit()` → `{ busy, error, run }` (+ 이름·회사·팀 입력 `useProfileForm`) | `AccessGate:97`, `AccountSettings:49,92,140`, `MemberEditModal:49`, `OwnerTransferModal:46`, `LoginForm:163,302,386` | 중 |
| 5 | `usePagedRows(rows, { pageSize, resetKey })` | `QuoteListTable:116-184`, `QuotesRawAdminTable` (`setPage(1)` 손으로 11번) | 중 — 첫 페이지로 돌리기 누락 방지 |
| 6 | `App.tsx` 쪼개기: `usePeriodRoute`·`useDailyHistory`·`usePageTracking` | `App:94-96,181-233,358-421` | 중 — 한 곳이지만 덩어리가 큼 |
| 7 | `useOrgFilter(rows, getInfo)` — 검색어·회사→부서 연동·등급 필터 | `UsageView:146,290,427`, `admin/GwMembers:53-82` | 중하 — '전체' 값만 `''`/`ALL` 로 다름 |

기존 훅을 안 쓰고 다시 짠 곳
- `useCategoryFilterState`: `QuoteListTable:110-161`·`QuotesRawAdminTable:106-136` 이 1차 바꾸면 2차 풀기·선택지 목록을 다시 짬 → 훅에 `ALL` 값·선택지 계산 옵션 추가
- `useChartTableMode('table')`: `MediaStatsTable:180`, `DevicesView:267` 이 `useState<ChartTableMode>` 직접
- `Modal`: `AdCreativesList:60-118` 이미지 확대가 portal·Esc 를 직접 구현(스크롤 잠금·포커스 가두기 없음)

뺀 것: 펼침 Set(`toggledSet` 로 이미 한 줄), 모달 열 때 초기화(`key` 로 다시 그리는 게 맞음), localStorage(`utils/storage` 에 모여 있음), resize·IntersectionObserver·debounce(쓰는 곳 없음), 두 `useDashboardData`(하는 일이 다름 — 1번 훅을 쓰면 둘 다 짧아짐)

## 권장 진행 순서

1. **기계적 치환 (작음)**: analytics `<th>`→`Th`, `SourceNotice`→`SecSrc`, `toggledSet`·`rowsByPeriod`, `its-skeleton`·`its-badge-sm`·`its-muted` 복사, `AdminView`→`View`, 안 쓰는 코드 삭제, CLAUDE.md 표 갱신
2. **정렬 통일 (중간)**: 11개 표를 `useSort`·`sortRows`·`sortThProps` 로
3. **공용 구조 (중간)**: `InsightPanel` 요청 분리, `--h-*` 토큰 `:root` 이동, `.col-date`·`.col-source` 토큰화(폭 변화 확인)
4. **중복 추출 (중간~큼)**: 펼침 줄·표 위 필터·계정 칸·합계 건수, analytics `CardHeader`·`TableWrap` 를 `Card` 로 바꾸고 삭제
5. **its-ui 정리 (큼)**: `EmptyRow`·`DeltaSpan` 재내보내기, 범용 부품(`KeyValueTable`·`FilterBar`·`ExportDialog`·`SaveBar`·로그인) its-ui 로

교체할 때마다 기존 DOM·클래스·문구가 바뀌는지 확인한다 (CLAUDE.md 금지 2번). 특히 `SourceNotice`(`<footer>`→`<p>`), `CardHeader`(`.card-head-bar`), `.col-date` 값, `pctLabel` 정수 표기, `DeltaSpan` 클래스는 화면이 달라진다.
