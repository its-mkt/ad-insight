import { GA4_SOURCE_LABELS } from '../data/ga4OrderSources';
import { AI_ANSWER_SOURCE } from './quoteOrigin';

/**
 * GA4 유입 이름을 화면 이름으로 (2026-12-03) — 판매 현황·유입 · 전환(전환 분석·URL 분석 서랍)이 같은 이름을 쓴다.
 * 표는 원래 값 단위로 두고 이름만 바꾼다 (같은 이름이 돼도 줄을 합치지 않는다). 원래 값은 화면에서 흐리게 함께 보여 준다.
 */

/** 출처(호스트) → 서비스 이름. 앞에서부터 맞는 것 하나 */
const BRANDS: Array<[RegExp, string]> = [
  [/chatgpt|openai/, 'ChatGPT'],
  [/perplexity/, 'Perplexity'],
  [/gemini/, 'Gemini'],
  [/blog.naver/, '네이버 블로그'],
  [/cafe.naver/, '네이버 카페'],
  [/naver/, '네이버'],
  [/google/, '구글'],
  [/daum|kakao/, '다음'],
  [/bing/, '빙'],
  [/youtube/, '유튜브'],
  [/instagram/, '인스타그램'],
  [/facebook|fb\./, '페이스북'],
];

const brandOf = (source: string): string | undefined => BRANDS.find(([re]) => re.test(source))?.[1];

/** 매체(medium) → 괄호 안 구분 */
const kindOf = (medium: string, source: string): string | undefined => {
  // 배너(디스플레이) 광고는 검색 광고와 나눠 부른다
  if (/^(display|banner|cpm)/.test(medium)) return '배너 광고';
  if (/^(cpc|ppc|cpv|paid)/.test(medium) || medium.includes('paid')) return '광고';
  if (medium === 'organic') return '검색';
  if (medium === 'referral') return /search/.test(source) ? '검색' : '링크';
  if (medium === 'social') return 'SNS';
  if (medium === 'email') return '메일';
  if (medium === 'ai-assistant') return 'AI';
  return undefined;
};

/** 'google / cpc' → '구글(광고)'. 모르는 값은 원래 값 그대로 */
export function ga4SourceLabel(raw: string): string {
  const fixed = GA4_SOURCE_LABELS[raw];
  if (fixed) return fixed;
  if (raw === '(not set)') return '알 수 없음';
  // GA4 가 그 줄의 유입 매체 값을 주지 않은 것 — 수집 실패로 읽히지 않게 'GA4 미제공' (2026-12-04)
  if (raw === '(data not available)') return 'GA4 미제공';
  const [source = '', medium = ''] = raw.split(' / ').map((s) => s.trim().toLowerCase());
  if (source === '(direct)') return '직접';
  const kind = kindOf(medium, source);
  if (!kind) return raw;
  const brand = brandOf(source);
  // AI 서비스 답변 속 링크는 견적·주문 유입과 같은 'AI 답변' (어느 서비스인지는 흐린 원래 값으로, 2026-12-09)
  if (kind === 'AI') return AI_ANSWER_SOURCE;
  if (brand) return `${brand}(${kind})`;
  // 모르는 사이트에서 링크로 온 방문은 사이트 주소를 이름으로
  return kind === '링크' ? `${source.replace(/^(www|m)\./, '')}(링크)` : raw;
}

/**
 * 화면 이름(구글(광고) 등)에 해당하는 GA4 방문자 수 — 유입 · 전환 표의 그 줄과 같은 값.
 * 같은 이름이 여러 줄로 나뉘면 방문자가 겹쳐 더할 수 없으므로, 한 줄이 대부분(90% 이상)일 때만 그 줄 값을 주고 아니면 null
 */
export function ga4VisitorsOf(sources: { sessionSourceMedium: string; activeUsers: number }[] | undefined, label: string): number | null {
  const users = (sources ?? []).filter((r) => ga4SourceLabel(r.sessionSourceMedium) === label).map((r) => r.activeUsers);
  const top = Math.max(0, ...users);
  return top > 0 && top >= users.reduce((a, b) => a + b, 0) * 0.9 ? top : null;
}

/** GA4 기본 채널 그룹 → 화면 이름 */
const CHANNEL_LABELS: Record<string, string> = {
  Direct: '직접',
  'Organic Search': '자연 검색',
  'Paid Search': '유료 검색',
  Referral: '링크 유입',
  'Organic Social': 'SNS',
  'Paid Social': '유료 SNS',
  Email: '메일',
  Display: '디스플레이 광고',
  'Cross-network': '교차 네트워크 광고',
  'Organic Video': '동영상',
  'Paid Video': '유료 동영상',
  'Organic Shopping': '쇼핑',
  'Paid Shopping': '유료 쇼핑',
  'Paid Other': '기타 광고',
  Affiliates: '제휴',
  SMS: '문자',
  Audio: '오디오',
  'Mobile Push Notifications': '앱 알림',
  'AI Assistant': 'AI',
  Unassigned: '미분류',
};

/** 'Paid Search' → '유료 검색'. 모르는 값은 원래 값 그대로 */
export const ga4ChannelLabel = (raw: string): string => CHANNEL_LABELS[raw] ?? raw;
