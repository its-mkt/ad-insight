// 그룹웨어 이용 기록 — cafe24 화면(그룹웨어 로그인)이 보낸 열람 토큰을 cafe24 gw-auth.php?verify= 로 확인한 뒤
// 그 그룹웨어 아이디로 계정별 이용(usage_gw_daily)을 쌓는다. 화면이 보낸 아이디는 믿지 않고 확인된 아이디만 쓴다.
// 배포: supabase functions deploy usage-gw --no-verify-jwt   (표·함수: supabase/usage.sql 의 usage_gw_daily·track_usage_gw)
// 창을 닫을 때도 보내도록 화면은 keepalive + text/plain 본문(사전 요청 없음)으로 부른다.
import { createClient } from 'npm:@supabase/supabase-js@2';

/** 토큰 확인 주소 — 바꾸려면 GW_VERIFY_URL 비밀값 */
const GW_VERIFY_URL = Deno.env.get('GW_VERIFY_URL') || 'https://itketweb.cafe24.com/its/ad-insight/gw-auth.php';

/** 호출을 허용할 화면 주소 */
const ALLOWED_ORIGINS = ['https://itketweb.cafe24.com'];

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
  let body: { token?: unknown; name?: unknown; view?: unknown; pageview?: unknown; seconds?: unknown };
  try {
    body = JSON.parse(raw);
  } catch {
    return reply(400, origin);
  }
  const id = await gwIdOf(String(body.token || ''));
  if (!id) return reply(403, origin);
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { error } = await db.rpc('track_usage_gw', {
    p_gw_id: id,
    p_name: String(body.name || '').slice(0, 30),
    p_view: String(body.view || ''),
    p_pageview: body.pageview === true,
    p_seconds: Math.round(Number(body.seconds) || 0),
  });
  return reply(error ? 500 : 204, origin);
});
