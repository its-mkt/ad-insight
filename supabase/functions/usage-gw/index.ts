// 그룹웨어 이용 기록 — cafe24 화면(그룹웨어 로그인)이 보낸 열람 토큰을 cafe24 gw-auth.php?verify= 로 확인한 뒤
// 그 그룹웨어 아이디로 계정별 이용(usage_gw_daily)을 쌓는다. 화면이 보낸 아이디는 믿지 않고 확인된 아이디만 쓴다.
// 배포: supabase functions deploy usage-gw --no-verify-jwt   (표·함수: supabase/usage.sql 의 usage_gw_daily·track_usage_gw)
// 창을 닫을 때도 보내도록 화면은 keepalive + text/plain 본문(사전 요청 없음)으로 부른다.
import { createClient } from 'npm:@supabase/supabase-js@2';

/** 토큰 확인 주소 — 바꾸려면 GW_VERIFY_URL 비밀값 */
const GW_VERIFY_URL = Deno.env.get('GW_VERIFY_URL') || 'https://itketweb.cafe24.com/its/ad-insight/gw-auth.php';

/** 계정 관리의 '마지막 접속' 을 물을 수 있는 등급을 판정하는 수집기 웹앱 (화면의 기본값과 같음) */
const WHOAMI_URL =
  Deno.env.get('WHOAMI_URL') ||
  'https://script.google.com/macros/s/AKfycbzQS9yMlp9L_eRaH77QWLsY6GOY7L5hyRk1fkuaAHg8GvJmHHwhPRgr2zWldgbX5-cNcg/exec';

/** 호출을 허용할 화면 주소 */
const ALLOWED_ORIGINS = ['https://itketweb.cafe24.com'];

// 등급별 권한 — 화면 src/lib/permissions.ts · 웹앱 ROLE_PERMS_ 와 함께 고친다 (2026-12-02: 일반·전체·관리·소유)
/** 이용 현황(계정별 포함)을 받는 등급 — 소유·관리·전체 */
const USAGE_ROLES = new Set(['admin', 'manager', 'full']);
/** 계정 관리(마지막 접속)를 받는 등급 — 소유·관리·전체 (화면·웹앱의 'members' 권한과 같게, 2026-12-03 전체 추가) */
const MEMBERS_ROLES = new Set(['admin', 'manager', 'full']);

const TOKEN_RE = /^gw\.([a-z0-9_]{2,30})\.(\d{9,11})\.([0-9a-f]{64})$/;

/** 확인한 토큰 (서명 → 아이디·만료) — 같은 서버 인스턴스 안에서만 기억한다 */
const verified = new Map<string, { id: string; exp: number }>();

const cors = (origin: string | null): Record<string, string> => ({
  'Access-Control-Allow-Origin': origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
  'Access-Control-Allow-Headers': 'content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  Vary: 'Origin',
});

const reply = (status: number, origin: string | null, body: string | null = null) => new Response(status === 204 ? null : body, { status, headers: cors(origin) });

/** 웹앱 whoami 가 판정한 등급 (admin·manager·full·member·guest·invalid …), 확인 실패면 null */
async function whoamiRole(token: string): Promise<string | null> {
  try {
    const res = await fetch(`${WHOAMI_URL}?whoami=1&access_token=${encodeURIComponent(token)}`);
    return String(((await res.json()) as { role?: string }).role || '');
  } catch {
    return null;
  }
}

/** 열람 토큰이 유효하면 그룹웨어 아이디, 아니면 null */
async function gwIdOf(token: string): Promise<string | null> {
  const m = TOKEN_RE.exec(token);
  if (!m) return null;
  const now = Math.floor(Date.now() / 1000);
  const exp = Number(m[2]);
  if (exp <= now) return null;
  const hit = verified.get(m[3]);
  if (hit && hit.exp > now) return hit.id === m[1] ? hit.id : null;
  try {
    const res = await fetch(`${GW_VERIFY_URL}?verify=${encodeURIComponent(token)}`);
    const j = (await res.json()) as { ok?: boolean; id?: string };
    if (j.ok !== true || j.id !== m[1]) return null;
  } catch {
    return null;
  }
  if (verified.size > 500) verified.clear();
  verified.set(m[3], { id: m[1], exp });
  return m[1];
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get('Origin');
  if (req.method === 'OPTIONS') return reply(200, origin, 'ok');
  if (req.method !== 'POST') return reply(405, origin);
  const raw = await req.text();
  if (raw.length > 2000) return reply(413, origin);
  let body: {
    action?: unknown;
    token?: unknown;
    from?: unknown;
    to?: unknown;
    name?: unknown;
    company?: unknown;
    team?: unknown;
    position?: unknown;
    view?: unknown;
    pageview?: unknown;
    seconds?: unknown;
  };
  try {
    body = JSON.parse(raw);
  } catch {
    return reply(400, origin);
  }
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  // 이용 현황 — cafe24 의 그룹웨어 직원은 Supabase 로그인이 없어 여기서 받는다 (계정별 포함). 소유·관리·전체(웹앱 whoami)만
  if (body.action === 'stats') {
    const role = await whoamiRole(String(body.token || ''));
    if (role === null) return reply(502, origin);
    if (!USAGE_ROLES.has(role)) return reply(403, origin);
    const day = /^\d{4}-\d{2}-\d{2}$/;
    const from = String(body.from || ''), to = String(body.to || '');
    if (!day.test(from) || !day.test(to)) return reply(400, origin);
    const { data, error } = await db.rpc('usage_stats_core', { p_from: from, p_to: to, p_exclude_logged_in: false, p_accounts: true });
    if (error) return reply(500, origin);
    return new Response(JSON.stringify(data ?? {}), { status: 200, headers: { ...cors(origin), 'Content-Type': 'application/json' } });
  }
  // 이용 현황 '지금 보는 중' — 최근 3분 안에 기록이 온 직원 (usage_gw_online_core). 이용 현황과 같은 등급만
  if (body.action === 'online') {
    const role = await whoamiRole(String(body.token || ''));
    if (role === null) return reply(502, origin);
    if (!USAGE_ROLES.has(role)) return reply(403, origin);
    const { data, error } = await db.rpc('usage_gw_online_core', { p_minutes: 3 });
    if (error) return reply(500, origin);
    return new Response(JSON.stringify({ online: data || [] }), { status: 200, headers: { ...cors(origin), 'Content-Type': 'application/json' } });
  }
  // 계정 관리 화면 — 그룹웨어 아이디별 마지막 접속. 소유·관리·전체(웹앱 whoami)만 받는다
  if (body.action === 'last') {
    const role = await whoamiRole(String(body.token || ''));
    if (role === null) return reply(502, origin);
    if (!MEMBERS_ROLES.has(role)) return reply(403, origin);
    const { data, error } = await db.rpc('usage_gw_last');
    if (error) return reply(500, origin);
    const last: Record<string, string> = {};
    for (const r of (data || []) as { gw_id: string; last_at: string }[]) last[r.gw_id] = r.last_at;
    return new Response(JSON.stringify({ last }), { status: 200, headers: { ...cors(origin), 'Content-Type': 'application/json' } });
  }
  const id = await gwIdOf(String(body.token || ''));
  if (!id) return reply(403, origin);
  const { error } = await db.rpc('track_usage_gw', {
    p_gw_id: id,
    p_name: String(body.name || '').slice(0, 30),
    p_view: String(body.view || ''),
    p_pageview: body.pageview === true,
    p_seconds: Math.round(Number(body.seconds) || 0),
    p_company: String(body.company || '').slice(0, 40),
    p_team: String(body.team || '').slice(0, 40),
    p_position: String(body.position || '').slice(0, 20),
  });
  return reply(error ? 500 : 204, origin);
});
