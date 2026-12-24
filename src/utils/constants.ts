import type { ViewId } from '../types/dashboard';

export interface CatHierarchyNode {
  cat1: string;
  cat2: string[];
}

export const CATEGORY_HIERARCHY: CatHierarchyNode[] = [
  { cat1: '3Dconnexion', cat2: [] },
  { cat1: 'Dell 서버', cat2: [] },
  { cat1: 'HPE 서버', cat2: [] },
  { cat1: 'Lenovo 서버', cat2: [] },
  { cat1: '서버공통(주변장비)', cat2: [] },
  { cat1: 'GPU/AI 서버', cat2: [] },
  { cat1: 'LG전자', cat2: ['사이니지', '전자칠판'] },
  { cat1: '노트북', cat2: ['HP 노트북', 'Lenovo 노트북'] },
  { cat1: 'MS서피스', cat2: [] },
  { cat1: '데스크탑', cat2: [] },
  { cat1: '모니터', cat2: [] },
  { cat1: '데스크탑 워크스테이션', cat2: [] },
  { cat1: 'AI Station', cat2: [] },
  { cat1: '모바일 워크스테이션', cat2: [] },
  { cat1: 'UPS', cat2: [] },
  { cat1: 'SAN 스토리지', cat2: ['화웨이', 'NetAPP', 'MSA'] },
  { cat1: 'NAS 스토리지', cat2: ['시놀로지'] },
  { cat1: '네트워크/방화벽', cat2: ['화웨이', 'FortiGate', 'PaloAlto'] },
  { cat1: '이중화 솔루션', cat2: [] },
  { cat1: '백업 솔루션', cat2: [] },
  { cat1: '가상화 솔루션', cat2: [] },
  { cat1: '화상회의솔루션', cat2: ['Poly'] },
  { cat1: '소프트웨어', cat2: ['보안 소프트웨어', '기타 소프트웨어'] },
  { cat1: 'GstarCAD', cat2: [] },
  { cat1: '유지보수/기술문의', cat2: [] },
  { cat1: '리스/렌탈/데모', cat2: [] },
  { cat1: '기타', cat2: [] },
];

/**
 * 온코어 표준 카테고리 분류표 — 온코어 쇼핑몰 메뉴(서버·워크스테이션·데스크탑·노트북·스토리지) 순서로, 이름은 아이티켓 분류표와 같게 쓴다.
 * 2026-11-24 쇼핑몰 카테고리 확인: 서버(Lenovo ThinkSystem·ASUS AI GPU 서버), 워크스테이션(Lenovo ThinkStation P2~P5),
 * 데스크탑(Lenovo ThinkCentre·ASUS ExpertCenter), 노트북(Lenovo ThinkPad·ASUS ExpertBook), 스토리지(HCF All-Flash SAN·NAS)
 * (광고그룹 매핑·견적에 이미 쓰인 이름과 맞추기 위함). 분류를 더하거나 빼려면 여기를 고친다 (utils/categoryHierarchy)
 */
export const ONCORE_CATEGORY_HIERARCHY: CatHierarchyNode[] = [
  { cat1: 'Lenovo 서버', cat2: [] },
  { cat1: 'GPU/AI 서버', cat2: [] },
  { cat1: '서버공통(주변장비)', cat2: [] },
  { cat1: '데스크탑 워크스테이션', cat2: [] },
  { cat1: '데스크탑', cat2: [] },
  { cat1: '노트북', cat2: ['Lenovo 노트북', 'ASUS 노트북'] },
  { cat1: 'SAN 스토리지', cat2: [] },
  { cat1: 'NAS 스토리지', cat2: [] },
  { cat1: '기타', cat2: [] },
];

// 반응형 기준 폭(sm 480 · md 768 · lg 1024 · xl 1280 · xxl 1440)·휴대폰 가로 높이 상한·휴대폰 배치 조건은 its-ui 가 원본이다
// (스타일의 $breakpoints · mixins.mobile 과 같은 값)
export { BREAKPOINTS, PHONE_LANDSCAPE_HEIGHT, MOBILE_LAYOUT_QUERY } from '@its-mkt/its-ui';

export const VALID_VIEWS: ViewId[] = [
  'overview',
  'ads',
  'quotes',
  'survey',
  'newsletter',
  'purchases',
  'devices',
  'analytics',
  'cat-efficiency',
  'keywords',
  'proposals',
  'search',
  'data',
  'admin',
  'members',
  'usage',
];

export const VIEW_TITLES: Record<ViewId, string> = {
  overview: '종합 요약',
  ads: '매체 광고비',
  quotes: '견적 현황',
  survey: '고객 설문',
  newsletter: '뉴스레터',
  purchases: '판매 현황',
  devices: '기기별 현황',
  analytics: '유입 · 전환',
  'cat-efficiency': '카테고리 효율',
  keywords: '키워드 · 소재',
  proposals: '의견 · 메모',
  search: '검색 결과',
  data: '데이터 연결',
  admin: '견적 데이터 관리',
  members: '계정 관리',
  usage: '이용 현황',
};

/** 어드민 견적 리스트의 사이트 탭. 아이티켓 외 사이트는 수집 스크립트 CFG.QUOTE_SITES 와 id 를 맞춘다 */
export const QUOTE_SITES = [
  { id: 'itket', label: '아이티켓', sheetId: '18tMYBQLuIhkmX_x_c8MK-aNXlGvOgz1TWauvqo8Dmjg' },
  { id: 'zbyhp', label: 'zbyhp', sheetId: '1vWHN_dT6biPcSM1mGETt6aieSTiUe3o2-ysPSRRpov8' },
  { id: 'cadkorea', label: 'cadkorea', sheetId: '1mmA4mAb3hRKLlMrAoU18ZyVbEgB2kgGZ3Xz0SJln-pg' },
] as const;

/** 사이트 전체에 쓰는 기본 표준 카테고리 — 제목과 상관없이 적용하되 어드민 수동 지정이 우선한다. 수집 스크립트 CFG.QUOTE_SITES 의 category 와 맞춘다 */
export const SITE_DEFAULT_CATEGORY: Record<string, string> = { zbyhp: 'HPE 서버', cadkorea: 'GstarCAD' };

/** 아이티켓 견적요청 DB 의 전화문의 탭 (수집 스크립트 collectQuotePhone 이 읽는 탭) */
export const QUOTE_PHONE_SHEET = { sheetId: '18tMYBQLuIhkmX_x_c8MK-aNXlGvOgz1TWauvqo8Dmjg', gid: 1011193634 } as const;

export const EXTERNAL_LINKS = {
  googleAds: 'https://ads.google.com',
  naverSearchAd: 'https://searchad.naver.com',
  naverSmartStore: 'https://sell.smartstore.naver.com',
  metaAds: 'https://adsmanager.facebook.com',
  itketEstimateList: 'https://itket.com/d/dbk_estimate_list.php',
  masterSheet:
    'https://docs.google.com/spreadsheets/d/1mxrTeh7bo50RTz_2_UNyQxtQrljoEK4-xgPy9fr8nIg/edit',
  /** 아이티켓 고객 설문 시트 — 견적 신청서 설문 창 응답이 '시트1' 에 쌓인다 (탭 이름은 설문 웹앱도 찾으므로 바꾸지 않는다) */
  surveySheet: 'https://docs.google.com/spreadsheets/d/1nkxyx1zl2fy6tnCsg4fHIjYFWQk4p4y9ddmTGy9mnPs/edit?gid=0#gid=0',
  /** 스티비 이메일 목록 — 메일마다 대시보드의 '상세 통계 한 번에 내보내기' 로 발송 성과 zip 을 받는다 */
  stibeeEmails: 'https://stibee.com/emails',
  quotesRawSheet:
    'https://docs.google.com/spreadsheets/d/18tMYBQLuIhkmX_x_c8MK-aNXlGvOgz1TWauvqo8Dmjg/edit?gid=0#gid=0',
} as const;

/** 화면 출처 줄(SecSrc)에 여러 화면이 함께 쓰는 항목 */
export const SOURCE_LINKS = {
  googleAds: { label: 'Google Ads API', href: EXTERNAL_LINKS.googleAds },
  naverSearchAd: { label: '네이버 검색광고 API', href: EXTERNAL_LINKS.naverSearchAd },
  masterSheet: { label: '취합 스프레드시트', href: EXTERNAL_LINKS.masterSheet },
} as const;

/** 매체 영문 이름 → 한글 표기 (검색·표·안내 문구 공용) */
export const MEDIA_KO: Record<string, string> = { Google: '구글', Naver: '네이버', Meta: '메타' };

/** 매체 한글 표기 — 목록에 없는 매체는 받은 이름 그대로 */
export const mediaKo = (media: string): string => MEDIA_KO[media] ?? media;
