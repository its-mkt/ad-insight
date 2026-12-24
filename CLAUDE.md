# ad-insight 프로젝트 규칙

## UI 컴포넌트 재사용 규칙

화면·표·차트를 만들거나 고칠 때는 **`src/components/common/` 의 공용 컴포넌트를 먼저 쓴다.**
같은 모양의 마크업(`<div className="…">` 직접 작성)을 새로 복사해 넣지 않는다.

### its-ui 기반 (2026-12-02)
- 공용 컴포넌트의 원본은 사내 라이브러리 **its-ui** (`@its-mkt/its-ui`, 문서 https://its.itket.com/its-ui/) 다. `common/*.tsx`·`charts/*.tsx` 는 대부분 its-ui 를 다시 내보내는 얇은 파일이고, 화면은 계속 `common/` 에서 가져온다
- 클래스는 its-ui 이름(`.its-card` · `.its-btn` · `.its-kpi-card` 등)을 쓴다. 옛 이름(`.card` · `.btn` · `.kpi`)과의 대응은 its-ui 저장소의 `docs/classMap.ts` (`C:\0.Project\its-ui\docs\classMap.ts`)
- 색·크기 토큰의 원본은 `--its-*` 이고 `_variables.scss` 의 `--acc` 등은 별칭이다. 기본 모양은 its-ui 스타일에 두고, 프로젝트 SCSS 에는 이 서비스에만 필요한 덮어쓰기만 둔다
- 여러 서비스가 함께 쓸 만한 범용 컴포넌트·수정은 이 프로젝트에 만들지 말고 its-ui 에 넣고 버전을 올린다

### 작업 순서
1. 만들기 전에 아래 표와 `src/components/common/`, `src/components/charts/` 를 먼저 확인한다
2. 맞는 컴포넌트가 있으면 그대로 쓰고, 모자라면 **props 를 추가해 확장**한다 (기존 사용처의 DOM·클래스는 바꾸지 않는다)
3. 없으면 새로 만들되, **같은 마크업이 2곳 이상**에 쓰일 것 같으면 처음부터 `common/` 에 공용으로 만든다
4. 같은 패턴이 2곳 이상 복사돼 있는 걸 발견하면, 하던 작업 범위 안에서 공용 컴포넌트로 치환한다
5. 새 공용 컴포넌트는 props 마다 한 줄 JSDoc(한국어)을 달고, 아래 표에도 추가한다

### 쓸 컴포넌트 (요소 → 컴포넌트)

| 만들려는 것 | 쓸 것 |
|---|---|
| 앱 전체 틀 (헤더·사이드바·휴대폰 서랍) | its-ui `AppShell` + `Layout/Header`(`AppHeader`)·`Layout/Sidebar`(`AppSidebar`·`NavSection`·`NavItem`) — 서랍 열기·닫기·스크롤 잠금은 `AppShell` 이 맡는다 |
| 화면 바깥 틀 (`view on`) | `View` (`name`, `title`) |
| 화면 제목·설명 | `ViewHeader` (its-ui `Heading accent` 변환기), 출처 줄 `SecSrc` |
| "지금 진행 중" 상태 줄 (동기화 중·승인 자동 확인 중) | its-ui `LiveStatus` (가운데 홀로 놓이면 `pill`) |
| 화면 위 "※ 기준·집계 방식" 안내 | `ViewNote` |
| 고객 설문의 주간 보고용 한 줄 (KPI 바로 아래, AI 요약 위 — 사용자 지정 예외) | `surveyReportOf` (`utils/surveyStats`) — 고른 연도의 응답 전체(달을 바꿔도 같고, 전체 기간 보기만 모든 응답), %는 별점 평균의 5점 만점 환산(소수점 버림), 문항 이름은 보고 문구 그대로. 마케팅 동의가 응답자 정보에만 있어 원문 권한(`raw`)이 있을 때만 보인다. KPI 카드에는 %를 넣지 않는다 (2026-12-24 사용자 요청) |
| 박스 + 제목(+보조 제목) | `Card` (`name`, `title`, `subtitle`, `tableWrap`, 제목 줄 오른쪽 끝 도구 `tools`) — 부제는 괄호 안에 `(2026년 12월 · 13건)` 처럼 기간 먼저, 항목은 ` · ` 로 잇는다 (2026-12-03 전 화면 통일) |
| KPI 카드 / 묶음 / 데이터 없음 | `KpiCard`, `KpiSection`, `KpiPlaceholder` (`charts/KpiCard`) — 휴대폰 배치에서는 `KpiSection` 이 모든 화면을 목록형으로 바꾼다(2026-12-22). 카드들이 함께 쓰는 비교 기준은 `cmpLabel`, 진행 중인 기간은 `pending`, 이름이 긴 연간·기간 보기는 `longLabel` 로 넘긴다 (목록 아래에 한 번만 적힘, 기준이 다른 카드는 자동으로 그 줄에 남음) |
| 증감(▲▼) 표시 | `DeltaSpan` (비중처럼 %p 차이는 `points`), 카드는 `KpiCard` |
| 순위형 가로 막대 목록 (유입 경로·카테고리 소진) | `SourceBarChart`·`CategoryBarChart` (`charts/`, its-ui `RankBars` 변환기 — 증감 칸·막대·이름 버튼은 RankBars 가 그림) |
| 견적 접수처 판별·KPI 접수처 건수 / CTR 표기 | `originOf`·`originGroupCounts` (`utils/quoteOrigin`), `ctrText` (`utils/format`) |
| GA4 유입 매체(`google / cpc`)·채널(`Paid Search`) 화면 이름 | `ga4SourceLabel`·`ga4ChannelLabel` (`utils/ga4Source`) — 화면 이름 + 흐린 원래 값, 같은 이름이 돼도 줄은 합치지 않는다 |
| 광고 유입 견적 판별 (유입 경로 네이버(광고)·구글(광고)) / 기록 시작 달 | `isAdQuoteSource`·`adQuoteFirstMonth` (`utils/quoteOrigin`) — 견적당 광고비는 기록 시작 달 전의 광고비도 뺀다 |
| 견적·주문 유입경로 'AI 답변'(ChatGPT·Gemini 등, 색 `--c-ai`) / 'AI 답변'·'기타' 옆 흐린 출처 이름 | 수집기 `quoteSource_` 가 시트에 'AI 답변'을 바로 쓰고(`AI_ANSWER_SOURCE_`), 출처 이름은 수집기 `quoteReferrerName_` 이 견적 원본 `source_via` 열로 쓴다 — AI 서비스·출처 이름 목록은 수집기 `REFERRER_NAMES_` 한 곳, 화면은 `AI_ANSWER_SOURCE`·행의 `sourceVia` 를 읽기만 (`utils/quoteOrigin`, 2026-12-09) |
| KPI 큰 값 + 작고 흐린 보조 값 / 견적·판매 함께 | `KpiSubValue`, `QuoteSalesValue` (`charts/KpiCard`, 판매 건수는 `salesInMonths`·`salesInRange`) |
| KPI 보조 줄 "이름 값 \| 이름 값" / CPA 의 "광고비 \| 견적" | `KpiDetailItems`, `KpiSpendQuoteDetail` (`charts/KpiCard`) |
| 견적 통계(다른 사이트·전화 합산) | `useQuoteStats(data)` (`hooks/useQuoteStats`, 계산은 `utils/quoteStats`) — 화면마다 `useMemo(() => quoteStatsOf(…))` 를 복사하지 않는다 |
| 달(YYYY-MM)·연도(YYYY)별 행 찾기 | `rowsByPeriod(rows)(key)` (`utils/format`) — 키마다 `rows.filter(r => r.month.startsWith(key))` 를 반복하지 않는다 |
| 버튼 / 링크 모양 버튼 | `Button`, `ButtonLink` |
| 새 탭 외부 링크 | `ExtLink` (직접 `target="_blank"` 쓰지 않는다) |
| 광고 API 출처 각주 | `AdApiSource` + `TableFootnote` |
| 탭 / 구간 선택 | 고르는 기준은 아래 '탭 · 구간 선택 기준'. 탭은 `TabButton` + 밑줄 탭 바 틀(`.its-tabs`) `TabBar` (`common/TabButton`, `className`·`id`·`ref`), 주소·필터에 묶이지 않은 패널 전환(모달 안 등)은 `Tabs` (`common/TabButton`, 탭과 패널을 aria 로 이음). 구간 선택은 `SegmentedControl` (`.its-segmented`) |
| 추이 카드 위 그래프/표 전환 바 | `ChartTableToggle` (`common/SegmentedControl`) — 보기 상태는 `useChartTableMode()` (`hooks/useChartTableMode`, 처음 보기 PC 그래프·휴대폰 배치 표. 데이터에 맞춰 정한다 — 흐름·비중을 한눈에 보는 추이는 그래프, 원 단위 상세 내역처럼 숫자를 정확히 읽어야 하는 표는 `useChartTableMode('table')` (2026-12-04: 매체 광고비 집행 상세(사용자 결정)·기기별 현황 추이(사용자 결정)·기기별 카드 안 비교 표·화면별 통계·종합 요약·검색 결과(2026-12-09 사용자 결정)는 표, 매체별 SA 비교는 지표마다 단위가 달라 표만(전환 없음), 견적 현황 추이 · 비중·구매·고객 설문은 그래프 — 표가 늘 기본은 아니고 그래프가 더 읽기 쉬운 곳은 그래프)) |
| 카드 제목 줄의 그래프/표 탭 (표만 있던 카드에 그래프 보기 더하기) | `CardChartTableTabs` (`common/SegmentedControl`, Card 의 `tools`) |
| 추이 차트 (꺾은선·그룹형 막대·원형 전환 카드) | `MultiChart` (`charts/MultiChart`, its-ui `MultiChart` 그대로 — 기간 칸 툴팁은 App 의 TipHost) |
| 단일 계열 막대 (순서가 정해진 칸 — 시간대·요일, 최고값 강조·주말·합계 줄) | `BarSeriesChart` (`charts/BarSeriesChart`, its-ui 그대로 — 견적 현황 접수 시간대 탭 `quotes/QuoteHourPanel`, 계산은 `quoteHourCounts`·`quoteWeekdayCounts` (`utils/quoteHours`, 시간대는 시각 있는 건만·요일은 모든 건)) |
| 줄마다 계열 비교 막대 — 비중(100% 누적)·지표 비교(나란히) | `RowBarsChart` (`charts/RowBarsChart`, `mode` share·compare, 미리보기 실제 비중은 `valuesHidden`) |
| 입력칸 / 필터 초기화 버튼 | `TextInput`, `FilterReset` |
| 이름표 + 입력칸 한 줄 (내 계정 설정·계정 정보 수정·마스터 이전 창) | `Field` (`common/Field`, `label`·`help`) |
| 표 위 필터 한 줄 (검색칸 + 회사·부서·등급 드롭다운 + 초기화) | 사람 표는 `OrgFilterBar` (`common/FilterBar`, `filter`·`companies`·`teams`·`roles`·`roleLabel`·`searchLabel`·`showReset`·`onReset`), 그 밖의 필터 줄은 `FilterBar` (검색칸은 `TextInput className="filter-bar-search"`, 오른쪽 끝 도구(페이지당 개수 등)는 `end`, 견적 데이터 관리) — 계정 관리 직원 표·이용 현황 계정별 — 검색어·회사→부서 연동·등급 상태는 `useOrgFilter()`, 거르기·선택지는 `orgFilterOf(rows, info, filter)` (`hooks/useOrgFilter`, '' = 전체) |
| 1차·2차 카테고리 필터 | `CategoryFilter` + `useCategoryFilterState`·`buildCategoryFilter`·`matchesCategory` — 자체 드롭다운을 쓰는 견적 표(견적 목록·견적 데이터 관리)의 선택지는 `categoryFilterOptions` (`utils/categoryHierarchy`) — 자체 필터를 쓰는 표도 이용 현황 기록은 `useTrackCategoryFilter(cat1, cat2)` |
| 마우스를 올리면 뜨는 설명 (요소 감싸기) | `Tooltip` (`common/Tooltip`, 잘린 글자 전체 보기) · 버튼·아이콘 설명은 `Tip` (`common/Tooltip`, 화면 가장자리를 피함) · 표 머리글은 `Th` 의 `tip` |
| 더보기·접기 | `MoreButton`, `ShowMoreButton` — 펼침 상태·기간이 바뀌면 다시 접기는 `useShowMore()` (`hooks/useShowMore`, `shown(list)`·`buttonProps(total)`·렌더 중 `resetOn(key)`) · 10개씩 늘려 보는 목록(키워드 그룹·소재 광고그룹)은 `useStepMore(step)` (`count`·`shown`·`more(total)`·`reset`·`resetOn`) |
| 요약 카드에서 원래 화면으로 가는 "자세히" 링크 | `ViewLink` (`common/ViewLink`, `to`, 카드·추이 표·차트의 `tools` 에) — 링크 모양이 다르면 `viewLinkProps(to)` (`KpiCard` 의 `to` 도 이걸 씀) |
| 화면 탭을 주소 `?tab=` 에 남기기 (뒤로 가기·새로고침에도 유지) | `useUrlTab(ids)` (`hooks/useUrlTab`, 첫 탭이 기본) — 쓰는 화면은 `utils/route` 의 `TAB_VIEWS` 에도 넣는다 (종합 요약·고객 설문) |
| 종합 요약 탭(광고·견적 · 설문·판매 · 방문)의 요약 카드 | `components/overview/` — 탭마다 카드 3개까지, 목록은 `SUMMARY_LIMIT`(5)줄까지, 필터·정렬·페이지 없이 "자세히" 만 둔다. 숫자는 원래 화면과 같은 계산 (2026-12-16 사용자 결정) |
| 몇 분마다 다시 받기 (숨긴 탭은 쉬고 돌아오면 바로) | `useVisiblePolling(fn, ms, { enabled, immediate, skipHidden, onVisible, restartKey })` (사이트·계정이 바뀌면 `restartKey` 로 다시 걸기) (`hooks/useVisiblePolling`) — `setInterval`·`visibilitychange` 를 직접 쓰지 않는다 |
| 값 받아 오기 (받는 동안 undefined, 조건이 바뀌면 다시, 늦게 온 옛 답은 버림) | `useAsyncData(load, deps, keep?)` (`hooks/useAsyncData`) — `let alive` + `useEffect` 를 화면마다 복사하지 않는다 |
| 표 페이지 나누기 (필터·정렬이 바뀌면 첫 페이지) | `usePagedRows(rows, resetKey, pageSize)` (`hooks/usePagedRows`) + `Pagination` — `setPage(1)` 을 손으로 부르지 않는다 |
| 저장·요청 버튼의 누르는 중·오류 (로그인·가입·계정 설정·등급 이전 등) | `useSubmit<R>()` (`hooks/useSubmit`, `busy`·`result`·`error`·`run(fn)`·보내기 전 확인 실패 `fail(msg)`·`reset()`) |
| 펼침 줄 Set 상태 토글 / 비중 % 표기 | `setX((prev) => toggledSet(prev, key))` (`utils/toggleSet`), `pctLabel` (`utils/format`) |
| 메뉴·목록을 바깥 클릭·Esc 로 닫기 | `useDismiss(ref, open, close)` (`hooks/useDismiss`) |
| 뱃지 | `StatusBadge`, `MediaPill` |
| 매핑 흐름도 이름표 | `Chip` |
| 흐린 보조 글자 / "(진행 중)" | `Muted` (`small`, 문단은 `as="p"`), `PendingTag` |
| 차트 범례 / 기준·비교 범례 | `Legend`+`LegendItem`, `CompareLegend` |
| 표 머리글 (정렬 없음/있음) | `Th`, `SortableTh` — 정렬 상태는 `useSort`, 머리글 props 는 `sortThProps(sort)`, 줄 정렬은 `sortRows(rows, 값, 방향, 같을 때)`(값 없는 줄은 맨 뒤), 카드 제목 정렬 설명은 `sortLabelOf` (`utils/sortRows`) |
| 표 숫자 칸 (오른쪽 정렬, 단위, 굵게, 빈 값 `–`) | `NumTd` |
| 표 숫자 칸 + 흐린 비중(%) (전체를 나눠 갖는 금액·건수 칸) | `NumShareTd` (`common/TableRows`, `value`·`unit`·`total`(분모: 표 합계, 펼친 하위 줄은 상위 줄 값)·`bold`·`shareTitle`, 출처가 달라 비중을 붙이지 않는 하위 줄은 자리만 비우는 `blankShare`(판매 제품 주문 줄), 글자만은 `shareText`, NumTd 가 아닌 칸(MonthRow 합계 칸 `total`)은 숫자까지 `NumWithShare`, 비중 글자만은 `NumShare`) — 열 너비는 `--col-amount-share`·`--col-count-share`. 카테고리 효율 상세 표(광고비·총 접수 견적)·키워드 표(광고비)·판매 제품 표(금액)·월별 집행 상세(합계)·견적 현황 추이 표(합계, `TrendTable totalShare`)·기기 × 유입 채널(방문), 2026-12-04. 값 0 은 빈 자리, 분모는 그 표의 합계 줄과 같은 값으로(출처가 다른 줄엔 붙이지 않음) |
| 표 글자 칸 (빈 값 `–`, 잘려도 마우스를 올리면 전체 — 회사·부서 등) | `TextTd` (`value`, `common/TableRows`) |
| 표 합계 줄 | `TotalRow` (`label`, 추가 클래스 `className`) — 이름 칸 "합계(N개 캠페인)" 은 `TotalCountLabel` (`count`, `unit`) |
| 줄 전체를 눌러 아래 상세 줄을 펼치는 표 줄 (견적 목록·검색 견적·소재 목록) | `ExpandableRow` (`canOpen`, `open`, `onToggle`, `rowClass`) + 첫 칸 키보드용 버튼 `ExpandToggle` (`open`, `controls`, `chevron`) (`common/TableRows`) |
| 1차 > 2차 펼침 줄 | `TreeParentRow` (이름 뒤 흐린 보조 글자는 `sub`), `TreeChildRow`, `childLabelOf` |
| 강조색 그룹 펼침 줄 (키워드 표 광고그룹·판매 제품) | `GroupAccordionRow` (`title`, `icon`, `count`, `open`, `canOpen`, `tone`, `plain`), 하위 줄 `GroupChildRow` |
| 아이콘 + 굵은 이름 + 흐린 보조 글자 한 줄 (매체 이름 칸 등) | `IconLabel` (`icon`, `title`, `sub`, `lead`) — 펼침 줄이면 `GroupAccordionRow` |
| 표 펼침 줄 앞 화살표(›) | `AccordionChevron` (`open`, `variant`, `placeholder`) — `ChevronRight` 를 직접 쓰지 않는다 |
| 월별 표 한 줄 / 월 머리글 | `MonthRow`, `MonthHeadCells` — 기간 바로 고른 달의 열은 표를 `ActiveMonthsContext.Provider` 로 감싸 옅은 바탕(`.month-active`, 값은 `activeMonthsOf` (`utils/dayRange`), `TrendTable` 은 `activeColumns`·`SpendDetailTable` 은 `activeMonths`). 진행 중인 달(오늘이 속한 달) 열을 흐리게 하려면 `PendingMonthsContext.Provider` (`.month-pending`, 합계 칸 제외 — 매체 광고비 연간 추이) |
| 빈 상태 | `EmptyState` (`message`, `description`) — 표 안 한 줄이면 `EmptyRow` (`colSpan`, `common/TableRows`) |
| 로딩 자리표시 | `SkelBar`, `SkelRows`, `SkelTable`, `SkeletonView` — 화면 안에서 값을 받는 동안은 KPI 칸 `SkelKpi` · 차트 카드 `SkelChartCard` · 막대 목록 `SkelList` · 표 카드 `SkelTableCard` (`rows`, `title`) (글자 "…"·"불러오는 중"·"수집 전"으로 대신하지 않는다) |
| 표 줄 끝 설정(톱니) 버튼 + 할 일 메뉴 (승인·해제·삭제 등, 위험 항목은 두 번 눌러 실행) | `ActionMenu` (`items`, `ariaLabel`, `icon`, `align`, 항목 `danger`·`confirmLabel`) — 줄마다 버튼을 늘어놓지 않는다 |
| 알림 박스 | `Notice` |
| 화면 하나가 그리다 오류 나도 앱 전체가 흰 화면이 되지 않게 | `ErrorBoundary` (`common/ErrorBoundary`, `resetKey` 가 바뀌면 다시 그림, App 이 화면 영역을 이미 감싸 둠) |
| KPI 아래 자동 인사이트(요약·확대·축소 추천) | `InsightPanel` (`name`, `items`, `basis`, `foot`, Claude 분석은 `aiPage`, 함께 보낼 화면 수치는 `aiData`, 끝난 기간은 `aiClosed`(`isClosedAiPeriod`), 요청·대기 줄 재확인은 `useAiInsight` (`hooks/useAiInsight`, 카드는 그리기만)(`utils/aiFacts`, 고객 정보·담당자 이름 금지) — 서버 함수 `supabase/functions/ai-insight`. 2026-12-03 부터 API 크레딧 대신 대기 줄 방식(비밀값 `AI_MODE` 기본 queue, 표 `ai_insight_queue`): 사무실 PC 예약 작업 `scripts/ai-insight-worker.mjs`(Claude Code 구독, 등록 `scripts/setup-ai-worker.ps1`)가 30분마다, PC 가 꺼져 있을 때는 Claude Code 클라우드 예약 작업(trig_01EYnVdVZoLVzdJH6N3HLzFC, 07~21시 매시, Supabase 연결로 DB 함수 `ai_queue_take`·`ai_queue_save`·`ai_queue_fail`)이 채우고, 현황은 데이터 연결의 `AiInsightStatusCard`) — 문장은 `utils/insights` (`summaryInsight`·`categoryInsights`·`keywordInsights`·`mediaInsights`·`quoteInsights`·유입 · 전환 화면 GA4 `gaInsights`), 화면에서 문장을 직접 만들지 않는다 |
| 저장·승인 등 결과 알림 (헤더 아래 가운데, 성공은 3초 뒤 자동 닫힘) | `showToast(message, tone)` (`common/Toast`, 자리는 App 의 `ToastHost`) — 계속 보여야 하는 경고는 `Notice` |
| 화면 위에 띄우는 창 (흐린 바탕·닫기·Esc) | `Modal` (`open`, `onClose`, `labelledBy`, `className`) — 로그인 창·내 계정 설정 |
| 실행 전에 한 번 더 묻는 창 (되돌리기·등급 바꾸기 등) | `ConfirmDialog` (`common/ConfirmDialog`, `title`·`description`·`confirmLabel`·`danger`, `onConfirm` 이 Promise 면 끝날 때까지 기다림) — 브라우저 `confirm()` 을 쓰지 않는다 |
| 헤더 검색창 | `Layout/SearchDialog` (its-ui `SearchDialog`·`SearchGroup`·`SearchItem`·`SearchItemAction`·`SearchMore`), 단축키는 `useSearchHotkey` |
| 등급 이름 (뷰어·매니저·에디터·마스터·차단) 표 칸·드롭다운·뱃지 | `RoleName` (`common/RoleName`, `label` 은 `ROLE_LABEL` 값) — 앞 아이콘(눈·서류가방·펜·왕관·금지)을 함께 그림, 이름·설명 원본은 `lib/permissions` |
| 프로필 사진 동그라미 (사진 없으면 이니셜) | `Avatar` (`src`, `name`, `size` sm·lg·xl, `as`) — 원 모양 스타일은 `mixins.avatar-circle` |
| 광고(키워드·광고그룹·캠페인·소재·카테고리)에 남기는 개선 제안(의견·답글·처리 상태) | `components/proposals/` — 광고 표에는 `useKeywordProposals(site, periodLabel)` 의 `cell`(키워드가 아니면 `target` 을 함께 넘김)을 표 맨 끝 '의견' 칸 `ProposalTd` (`col.col-proposal`, 너비 `--col-proposal`)에 — 테두리 없는 아이콘 + 글자, 이름 옆에 두지 않는다 (2026-12-16 사용자 요청). 글자는 늘 '의견'이고, 처리 전(대기·검토 중)이거나 안 읽은 글이 있을 때만 글줄 말풍선 + 진한 글자(반영·보류로 끝난 제안은 읽고 나면 제안 전 모양으로 돌아가고, 누르면 지난 대화가 열림), 아이콘 오른쪽 위 파란 점은 안 읽은 글(`useProposals` 의 `unread`, 열면 사라짐), 처리 상태 이름은 툴팁 — 상태 글자 뱃지는 의견 · 메모 화면에만 (2026-12-24 사용자 결정)·`modals`(창)·`start`(키워드를 골라 바로 열기), 화면 이름은 '제안' 대신 '의견'(메뉴 '의견 · 메모', 2026-12-24 사용자 결정, 코드 이름은 proposals 그대로), 모아 보기와 의견 시작은 `views/ProposalsView`(내 메모 탭은 `ProposalMemoList`, '전체' 탭에는 내 메모도 옅은 파란 줄로 함께, 키워드 고르기 창 `ProposalPickModal`), 목록·미처리 건수는 `useProposals` (`hooks/useProposals`, 한 벌 공용), 요청·종류·상태 이름은 `lib/proposals`. 저장은 서버 함수 `supabase/functions/proposals` + 표 `supabase/proposals.sql`, 작성·답글·열람은 모든 등급·상태 변경은 에디터 이상(`can('proposalStatus')`), 고치기·지우기는 본인 글만. 쓰기 창·대화 창의 '내 메모'(`useProposalMemo`, 대상 이름 오른쪽 버튼 → 이름 바로 아래 칸)는 제안이 아니라 대상에 붙어 제안 없이도 쓰고(메모가 있으면 '의견' 버튼 툴팁에 '내 메모 있음'), 사람마다 한 칸이고 서버가 본인 것만 보낸다(표 `keyword_proposal_memos`, 새 글 점과 무관, 2026-12-24). 로컬 개발 서버는 이 브라우저에만 저장(서버까지 보려면 `.env.local` 에 `VITE_PROPOSALS_SERVER=1`) (2026-12-16) |
| 표 하단 출처·단위 | `TableFootnote` |
| 이름 · 값 두 칸 안내 표 (연결 정보·갱신 주기) | `KeyValueTable` (`items` [이름, 값][], `table.kv`) — 짧은 코드·주소는 its-ui `Code`, 복사는 `CopyButton` |
| 엑셀 내보내기 창 (기간 방식 + 시트 체크 + 내려받기) | `ExportDialog` (`common/ExportDialog`, `periodModes`·`sheets`·`defaultSheets`·`onExport`) — 광고 인사이트 전체(유입 · 전환 GA4 시트 포함)는 헤더 버튼 하나 → `Layout/AdExportDialog` (시트는 `utils/adExport`, GA4 시트는 `analytics/utils/exportExcel` 의 `buildGaSheets`, 화면과 같은 계산·고객 정보 없음, 시트 묶음 구분선은 `group`, 같은 값을 단위만 달리 나눈 시트는 `row` 로 한 줄에 합쳐 단위 단추로 고름) — 화면마다 내보내기 버튼을 따로 두지 않는다. xlsx 파일 쓰기는 `downloadXlsx` (`utils/xlsx`, 라이브러리는 누를 때만 받음). PDF 보고서는 같은 창의 `onExportPdf` → `buildAdReport` (`utils/adReport`, 결론 → 근거 → 제안 순서로 숫자를 골라 둠, 문장은 `utils/insights` + Claude `ai-insight`) → 문서 화면 `report/AdReport` (인쇄용 A4, `styles/_report.scss`, 'PDF로 저장' 은 브라우저 인쇄) — 엑셀 시트를 표로 옮겨 붙이지 않는다 |
| 파일 끌어다 놓기·고르기 칸 | `FileDrop` (`common/FileDrop`, its-ui 그대로 — 폴더째 놓기는 받지 않아 쓰는 쪽이 `onDropCapture` 로 가로챔, 폴더 읽기는 `folderDropOf`, 눌러서 고르기는 파일만). 스티비 "전체 통계" zip·폴더 올리기 칸은 `newsletter/StibeeReportDrop` (빈 달·표 아래 모두 같은 칸·같은 문구, 2026-12-08 통일 — zip 여러 개·폴더 여러 개를 한 번에 놓거나 고르면 `groupStibeeReportFiles`·`folderDropOf` 로 메일마다 나눠 세고 확인 창 하나에서 차례로 저장), 숫자는 `readStibeeReportFiles`·`countStibeeReport`, 주소록 추천 `suggestStibeeList` (`utils/stibeeReport`, 구독자 명단이라 브라우저에서 줄 수만 세고 보내지 않음, 2026-12-08) |
| 드롭다운·월 선택·페이지 | `Dropdown`, `MonthPicker`, `PeriodNav`, `Pagination` |
| 일 선택·기간 선택 달력 | `DatePicker` (`PeriodNav` 의 `onSelectDayRange` 로 연결) |
| 화면별 조회 조건(카테고리 필터 등)을 기준월 바 안에 그리기 | `PeriodNavSlot` (`common/PeriodNav`, 선택 상태는 화면이 들고 그리는 자리만 옮김) |
| 유입 · 전환 화면(GA4 방문·전환·페이지) 화면 | `views/AnalyticsView` + `src/analytics/` (예전 analytics 대시보드, 2026-12-02 합침 — 스타일은 `.view-analytics` 안에만, 탭 주소 `?tab=`는 `analytics/utils/route`·`analyticsHref`). 수집기는 `collectors/analytics/`. 탭은 전환 분석(첫 탭, 일별 추이는 보기 단추 '날짜')·페이지 · 상품·실시간 접속 — GA4 요약 탭은 2026-12-03 없앰. 실시간 접속은 `#analyticsTabs` 의 '실시간 접속 · nn' 탭(`?tab=live`) — 값 받기는 `LiveProvider`, 탭 버튼 `LiveTabButton`, 본문 `LivePanel` (`analytics/components/LivePanel`). 일별·월별 막대 차트는 its-ui `BarSeriesChart` (`analytics/components/BarChart` 변환기). `src/analytics/components` 의 부품은 다른 화면에 끌어 쓰지 말고, 고칠 때 `common/` 것으로 바꿔 간다 |

### 탭 · 구간 선택 기준 (2026-12-04, 이 서비스 기준)
바꾸면 **보는 대상**이 바뀌면 탭(`.its-tabs`), 같은 데이터의 **보는 방식·거르는 값**만 바뀌면 구간 선택(`.its-segmented`).

| | 탭 (`TabBar`·`TabButton`, `Tabs`) | 구간 선택 (`SegmentedControl`) |
|---|---|---|
| 바뀌는 것 | 다른 표·다른 묶음·다른 패널 | 그래프/표, SA/DA, 매체, 기간 범위, 단위, 묶는 방식 |
| 개수 | 제한 없음, 데이터에서 만들어져 늘고 줄 수 있음 | 고정 2~4개, 짧은 이름 |
| 건수 | 붙일 수 있음 (`count`) | 붙이지 않음 — 필요하면 카드 부제에 |
| 자리 | 내용 바로 위 가로줄 | 카드 제목 줄 오른쪽(`Card` 의 `tools`)·툴바 안 |
| 지금 쓰는 곳 | 종합 요약(광고·견적 · 설문·판매 · 방문), 유입 · 전환 화면 탭, 견적 현황(추이 · 비중·접수 목록·접수 시간대), 매체 광고비(집행 · 매체 비교·캠페인 성과), 키워드 · 소재(키워드·소재, DA 는 소재만이라 숨김), 키워드 캠페인 탭, 검색 카테고리·일치 항목, 견적 데이터 관리 문의 종류(견적문의·전화문의), 기기별 현황(방문 · 전환·광고 · 판매), 데이터 연결(수집 · 검증·연결 · 정책), 구매(판매 추이·판매 제품, 한 달 보기는 숨김), 카테고리 효율(요약·상세 표), 매체별 성과(검색광고·쇼핑검색, 매체), 이용 현황 상세, 내 계정 설정(기본 정보·비밀번호) | 그래프/표 전환, SA/DA, 매체(전체·Google·Naver), 매체별/합계·비교, 견적 그래프 누적 범위, 기기별 추이 방문·견적 완료(카드 제목 줄), 견적 접수 시간대 요일·날짜(카드 제목 줄, 연도·전체 기간은 숨김), 전환 분석 기준, 연간 지표, 검색창 찾는 방식, 사이트 전환, 테마 |

- 탭은 꼭 필요한 만큼만 둔다 — 한 탭에 함께 봐도 되는 카드(같은 출처·같은 주제)는 합쳐서 화면당 2~3개로 (2026-12-04 사용자 지시)
- 탭 안에서 또 나눌 때는 구간 선택을 쓴다 — 탭 줄을 두 겹으로 두지 않는다 (예: 유입 · 전환 '페이지 · 상품' 탭 안의 볼 표 고르기)
- 고를 것이 하나뿐인 때(전체 기간 보기 등)는 구간 선택을 숨긴다 — 버튼 하나짜리 묶음을 두지 않는다
- 값을 저장하는 입력(가입 승인 상태 등)은 화면 전환이 아니므로 이 기준과 별개로 `SegmentedControl` 을 그대로 쓴다

### 화면 배치 순서 (2026-12-03 사용자 지시, 예외 없음)
- KPI 묶음(`KpiSection`)은 **반드시 화면 머리말(`ViewHeader`, `.its-heading-text`) 바로 아래**에 둔다. 기준 안내(`ViewNote`)·탭·필터·실시간 접속 등은 모두 KPI 아래
- AI 요약(`InsightPanel`)이 있는 화면은 **반드시 KPI 바로 아래**에 둔다 (2026-12-03, 예외 없음) — 순서는 머리말 → KPI → AI 요약 → 나머지
- 유입 · 전환 화면처럼 KPI 가 탭 본문 안에서 그려지는 화면은 머리말 아래 자리(`analytics/components/KpiSlot`)로 옮겨 그린다 (KPI 와 AI 요약은 한 `InKpiSlot` 으로 함께 감싼다)

### 표 열 너비
- 숫자·날짜·유입 경로 칸은 `src/styles/_variables.scss` 의 공통 너비를 쓴다: `--col-date`(날짜) · `--col-count`(건수·수량·노출·클릭·전환) · `--col-count-compact`(머리글이 짧고 값이 몇 자리인 건수 칸 — 판매 제품 표) · `--col-rate`(비율) · `--col-unit-price`(CPC·CPA 단가) · `--col-amount`(금액) · `--col-member`(회원 구분, 가운데 정렬) · `--col-source`(유입 경로, 열 많은 견적 표는 `--col-source-compact`) · `--col-duration`(체류시간) · `--col-trend-name`(추이 표 `TrendTable` 이름 칸 — 매체·카테고리, 이름이 짧은 기기 표는 `--col-name-short`)
- 이름 칸은 너비를 주지 않아 남는 폭을 쓰게 하고, 표 `min-width` 는 숫자 칸 합 + 이름 칸 최소 폭으로 잡는다
- 표 글자 칸은 줄을 바꾸지 않고 칸을 넘으면 말줄임(…)이 기본이다 (2026-12-04, `_components.scss` 의 `:where(td…)` 규칙 · 줄어드는 최소 폭 `--col-text-max`). 잘린 칸은 마우스를 올리면 전체 글자가 뜬다(`useCellOverflowTitle`, App 에서 한 번) — 표마다 `white-space: nowrap`·`text-overflow` 를 다시 적지 않는다. 숫자·가운데 칸·`colSpan` 상세 줄·드롭다운이 든 칸·PDF 보고서는 제외, 일부러 줄을 바꿔야 하는 칸만 그 표에서 `white-space: normal`
- 몇 가지 값만 나오는 짧은 칸(상태 뱃지·동의/미동의·별점 등)은 머리글·값 모두 가운데(`its-center`)로 두고, 이런 칸이 나란히 있으면 같은 너비(가장 긴 머리글 + 정렬 아이콘이 들어가는 만큼)로 맞춘다 (2026-12-04, 고객 설문 응답자 표·데이터 연결 상태 칸). 아이콘과 길이가 다른 이름이 함께 나오는 칸(등급 `RoleName`·매체 이름)과 줄마다 바꾸는 입력(드롭다운·승인 토글)은 왼쪽 그대로
- 새 종류가 필요하면 표마다 rem 을 적지 말고 토큰을 추가한다
- 버튼·뱃지·태그 높이는 `:root` 의 `--h-12`~`--h-64` 여덟 단계만 쓴다 (`_variables.scss`, 유입 · 전환 화면과 공용)

### 반응형 기준 폭
- 기준 폭은 `sm 480 · md 768 · lg 1024 · xl 1280 · xxl 1440` (px) 다섯 개만 쓴다 — `src/styles/_mixins.scss` 의 `$breakpoints`, TS 는 `BREAKPOINTS` (`utils/constants`)
- 미디어 쿼리에 숫자를 직접 쓰지 않는다: `@include mixins.down(md) { … }` (이하) · `mixins.up(md)` (초과) · `mixins.between(lg, xl)` (사이)
- 휴대폰 배치(서랍 메뉴·목록형 KPI 등)는 `@include mixins.mobile { … }` — md 이하 + 휴대폰 가로(lg 이하·높이 500px 이하). TS 는 `MOBILE_LAYOUT_QUERY`
- 모바일 규칙은 되도록 원래 규칙 안에 함께 둔다 (`.its-kpi-card-value { font-size: 1.5rem; @include mixins.mobile { … } }`). `_views.scss` 의 큰 모바일 묶음은 해당 요소를 고칠 때 옮긴다
- 손가락으로 누르는 버튼은 보이는 크기를 키우지 말고 블록 맨 끝에 `@include mixins.touch-target;` (누르는 영역만 44px, 옆 버튼과 붙은 줄은 `$axis: y`) — `.its-btn`·탭·드롭다운·기간 조작·페이지·더보기 버튼은 적용돼 있다
- 모바일이라고 글자 기준(`html` font-size)을 줄이지 않는다 — 좁아서 꼭 줄여야 하는 요소만 따로 줄인다

### 금지
- 위 표에 있는 요소를 `className` 만 복사해 인라인으로 다시 만들기
  (예: `<td className="n">…</td>` 대신 `NumTd`, `<div className="empty">` 대신 `EmptyState`)
- 공용 컴포넌트를 고치면서 기존 화면의 렌더 결과(DOM 구조·클래스·문구)를 바꾸기
- 한 화면에서만 쓰는 상태·로직을 `common/` 에 넣기 (공용은 표현만 담당)

### 확인
- 변경 후 `npx tsc -p tsconfig.json --noEmit --noUnusedLocals` 와 `npx vite build` 통과
- `apps-script/`·`collectors/analytics/apps-script/` 를 고쳤으면 `npm run check:gas` 통과 (편집기에 붙여 넣기 전에 따옴표 중첩·문자열 안 줄바꿈 같은 저장 불가 오류를 잡는다, `build` 도 먼저 돌린다)
- 줄바꿈이 CRLF 인 파일이 있으므로 여러 줄 문자열 치환 스크립트는 `\r\n` 을 먼저 정리한다
