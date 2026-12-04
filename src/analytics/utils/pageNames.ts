import type { NamesMap } from '../types/analytics';
import type { SourceLinkItem } from '../../components/common/ViewHeader';

/**
 * 쇼핑몰 경로 → 화면에 보일 이름 (2026-12-03).
 * 표(인기 페이지·전환 분석 랜딩 페이지)와 URL 분석 서랍이 경로 대신 이 이름을 굵게 보이고, 경로는 흐리게 함께 둔다.
 * - 고도몰 기본 경로는 두 사이트 공통 (상품 목록·견적요청·게시판·회원·주문)
 * - 아이티켓 소개 페이지는 각 페이지의 실제 제목(<title>)을 줄여 적었다. 새 소개 페이지가 생기면 여기에 더한다
 * 없는 경로는 경로 그대로 보인다.
 */
export const PAGE_NAMES: Record<string, string> = {
  '/': '홈 / 메인',
  '/main/index.php': '홈 / 메인',
  '/goods/goods_list.php': '상품 목록',
  '/goods/goods_view.php': '상품 상세',
  '/goods/goodsView.php': '상품 상세',
  '/goods/goods_search.php': '상품 검색',
  '/board/list.php': '게시판 목록',
  '/board/view.php': '게시판 글',
  '/dbk/dbk_estimate_list.php': '견적요청 목록',
  '/dbk/dbk_estimate_form.php': '견적요청 작성',
  '/dbk/dbk_estimate_check.php': '견적요청 확인',
  '/dbk/dbk_estimate_complete.php': '견적요청 완료',
  '/dbk/dbk_estimate_view.php': '견적요청 보기',
  '/member/login.php': '로그인',
  '/member/join_agreement.php': '회원가입 약관 동의',
  '/member/join.php': '회원가입',
  '/member/join_ok.php': '회원가입 완료',
  '/order/cart.php': '장바구니',
  '/order/order.php': '주문서',
  '/order/order_end.php': '주문 완료',
  '/mypage/index.php': '마이페이지',
  '/service/index.php': '고객센터',
  '/service/company.php': '회사소개',
  '/service/agreement.php': '이용약관',
  '/service/private.php': '개인정보처리방침',
  // 아이티켓 소개 페이지 (페이지 제목 기준)
  '/connexion/connexion_intro.php': '3Dconnexion 3D 마우스',
  '/gpu/gpu_main_intro.php': 'AI·GPU 서버',
  '/ws/ws_intro.php': 'HP Z 워크스테이션',
  '/ws/zbook_promotion.php': 'HP ZBook 프로모션',
  '/ws/ai_station.php': 'HP AI Station 전용관',
  '/rs/rs_intro.php': '서버 이중화(HA)',
  '/server/server_intro.php': '기업 서버 (HPE·Dell·Lenovo)',
  '/storage/storage_intro.php': '스토리지·NAS',
  '/backup/backup_intro.php': '백업·재해복구(DR)',
  '/maint/maint_intro.php': 'IT 인프라 유지보수(MA)',
  '/smb/smb_package.php': '중소기업 IT 패키지',
  '/smb/ransomeware_package.php': '랜섬웨어 대응 백업 패키지',
  '/huawei/huawei_intro.php': '화웨이 네트워크',
  '/lg/lg_intro.php': 'LG B2B 디스플레이',
  '/poly/poly_intro.php': 'HP Poly 화상회의',
  '/vc/vc_intro.php': '화상회의(VC) 시스템',
  '/hp/hp_intro.php': 'HP 기업용 PC·노트북',
  '/hp/hp_mini_intro.php': 'HP 미니PC',
  '/sol/sol_intro.php': '기업 IT 솔루션',
  '/sol/hp_wxp.php': 'HP WXP PC 통합 관리',
  '/super/supercomputer.php': 'AI 슈퍼컴퓨터',
  '/company/philosophy.php': '경영이념',
  '/company/ceo.php': 'CEO 인사말',
  '/company/history.php': '기업연혁',
  '/company/Company.php': '조직도·연락처',
};

/** 상품 페이지의 상품번호 — 주소의 goodsNo= 또는 전환 분석 랜딩 키 'goods:123' */
export const goodsNoOf = (path: string): string | null =>
  (path.match(/^goods:(\d+)$/) || path.match(/[?&]goodsNo=(\d+)/))?.[1] ?? null;

/**
 * 경로 → { 굵게 보일 이름, 흐리게 함께 둘 원래 값(없으면 null), 상품 페이지인지 }.
 * 상품은 상품 이름표, 그 밖은 PAGE_NAMES. 둘 다 없으면 경로 그대로 (sub 없음)
 */
export function pageLabelOf(
  path: string,
  names?: NamesMap,
): { title: string; sub: string | null; isGoods: boolean } {
  const goodsNo = goodsNoOf(path);
  const goodsName = goodsNo ? names?.goods?.[goodsNo] : undefined;
  if (goodsNo && goodsName) return { title: goodsName, sub: path.startsWith('goods:') ? `#${goodsNo}` : path, isGoods: true };
  const base = path.split('?')[0];
  // 카테고리 상품 목록 — 랜딩 키가 cateCd 를 남긴다 (2026-12-03, 수집기 landKey_). 이름은 카테고리 이름표
  const cate = base === '/goods/goods_list.php' ? path.match(/[?&]cateCd=([0-9A-Za-z]+)/)?.[1] : undefined;
  if (cate) return { title: `${PAGE_NAMES[base]} · ${names?.categories?.[cate] || `카테고리 ${cate}`}`, sub: path, isGoods: false };
  const name = PAGE_NAMES[base];
  if (name) return { title: name, sub: path, isGoods: false };
  return { title: path, sub: null, isGoods: false };
}

/** 고도몰 인기 항목(상품·카테고리·게시판) 번호 → 쇼핑몰 경로 (수집기 NAME_PATH_ 와 같은 규칙) */
export const SHOP_PATH = {
  goods: (id: string) => `/goods/goods_view.php?goodsNo=${id}`,
  categories: (id: string) => `/goods/goods_list.php?cateCd=${id}`,
  boards: (id: string) => `/board/list.php?bdId=${id}`,
} as const;

/** 쇼핑몰에서 열 주소 — 경로가 아닌 값('(not set)' 등)은 null. 랜딩 키 'goods:123' 은 상품 상세 */
export function siteHref(siteUrl: string, path: string): string | null {
  const goodsNo = path.startsWith('goods:') ? goodsNoOf(path) : null;
  const p = goodsNo ? SHOP_PATH.goods(goodsNo) : path;
  return siteUrl && p.startsWith('/') ? siteUrl.replace(/\/$/, '') + p : null;
}

/** 출처 줄(SecSrc)의 쇼핑몰 링크 — 보고 있는 사이트(설정의 siteUrl)를 따른다 */
export const storeSource = (siteUrl: string): SourceLinkItem => ({
  label: /on-core/.test(siteUrl) ? '온코어 공식 스토어' : '아이티켓 공식 스토어',
  href: siteUrl,
});
