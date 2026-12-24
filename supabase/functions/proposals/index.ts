// 개선 제안 — 키워드·광고그룹·캠페인·소재·카테고리에 남기는 제안·답글·처리 상태 (표: supabase/proposals.sql)
// 작성·답글·열람은 대시보드를 보는 모든 등급, 상태 변경은 에디터·마스터. 고치기·지우기는 본인 글만.
// 내 메모는 쓴 사람에게만 보낸다 — 다른 계정의 메모는 있는지도 알리지 않는다.
// 등급은 수집기 웹앱 whoami 가 판정하고(ai-insight 와 같음), 작성자 아이디는 확인된 토큰에서만 얻는다. 이름·부서는 화면이 보낸 표시용 값이다.
// 배포: supabase functions deploy proposals --no-verify-jwt   (그룹웨어 토큰은 Supabase JWT 가 아니라서)
import { createClient } from 'npm:@supabase/supabase-js@2';

const WHOAMI_URL =
  Deno.env.get('WHOAMI_URL') ||
  'https://script.google.com/macros/s/AKfycbzQS9yMlp9L_eRaH77QWLsY6GOY7L5hyRk1fkuaAHg8GvJmHHwhPRgr2zWldgbX5-cNcg/exec';
const ALLOWED_ORIGINS = ['https://itketweb.cafe24.com', 'http://localhost:2000', 'http://127.0.0.1:2000'];

// 등급별 권한 — 화면 src/lib/permissions.ts 와 함께 고친다
const VIEW_ROLES = new Set(['admin', 'manager', 'full', 'member']);
const STATUS_ROLES = new Set(['admin', 'manager']);

const SITES = new Set(['itket', 'oncore']);
const KINDS = new Set(['stop', 'bid', 'budget', 'edit', 'keep', 'etc']);
/** 대상 종류 → 꼭 있어야 하는 이름 칸 */
const TARGET_NAME: Record<string, string> = { keyword: 'keyword', adgroup: 'adgroup', campaign: 'campaign', creative: 'keyword', category: 'keyword' };
const STATUSES = new Set(['open', 'review', 'done', 'hold']);
const MAX_TEXT = 500;
const MAX_REASON = 200;
const LIST_LIMIT = 500;

const cors = (origin: string | null): Record<string, string> => ({
  'Access-Control-Allow-Origin': origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
  'Access-Control-Allow-Headers': 'content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  Vary: 'Origin',
});
const json = (body: unknown, status: number, origin: string | null) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(origin), 'Content-Type': 'application/json' } });

type Db = ReturnType<typeof createClient>;
interface Actor {
  id: string;
  role: string;
}

/** 확인한 계정을 같은 서버 인스턴스 안에서 잠깐 기억한다 — 등급이 바뀌면 늦어도 1분 뒤 반영 */
const ACTOR_TTL = 60_000;
const actors = new Map<string, { actor: Actor; at: number }>();

/** 토큰 → 확인된 계정과 등급. 볼 수 없는 계정이면 null, 확인 자체가 실패하면 throw */
async function actorOf(token: string, db: Db): Promise<Actor | null> {
  if (!token) return null;
  const hit = actors.get(token);
  if (hit && Date.now() - hit.at < ACTOR_TTL) return hit.actor;
  let id = '';
  if (token.startsWith('gw.')) id = `gw:${token.split('.')[1]}`; // 서명은 아래 whoami 가 확인한다
  else {
    const { data, error } = await db.auth.getUser(token);
    if (error || !data.user) return null;
    id = data.user.id;
  }
  const res = await fetch(`${WHOAMI_URL}?whoami=1&access_token=${encodeURIComponent(token)}`);
  const role = String(((await res.json()) as { role?: string }).role || '');
  if (!VIEW_ROLES.has(role)) return null;
  const actor = { id, role };
  if (actors.size > 500) actors.clear();
  actors.set(token, { actor, at: Date.now() });
  return actor;
}

const str = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);
const num = (v: unknown) => Math.max(0, Number(v) || 0);
/** 본문 — 비었거나 너무 길면 null */
const textOf = (v: unknown): string | null => {
  const s = String(v ?? '').trim();
  return s && s.length <= MAX_TEXT ? s : null;
};

type Target = Record<'target' | 'media' | 'campaign' | 'adgroup' | 'keyword' | 'match', string>;
/** 화면이 보낸 대상 — 종류가 틀렸거나 꼭 있어야 하는 이름·매체가 없으면 null */
const targetFrom = (v: unknown): Target | null => {
  const k = (v || {}) as Record<string, unknown>;
  const target = String(k.target || 'keyword');
  const nameCol = Object.hasOwn(TARGET_NAME, target) ? TARGET_NAME[target] : '';
  if (!nameCol || !str(k[nameCol], 200) || (target !== 'category' && !str(k.media, 20))) return null;
  return { target, media: str(k.media, 20), campaign: str(k.campaign, 200), adgroup: str(k.adgroup, 200), keyword: str(k.keyword, 200), match: str(k.match, 40) };
};
/** 같은 대상이면 같은 값 — 화면 src/lib/proposals.ts 의 proposalKey 와 같은 규칙 */
const memoKey = (t: Target): string =>
  (t.target === 'creative' && t.match ? ['creative', t.media, t.match] : [t.target, t.media, t.campaign, t.adgroup, t.keyword, t.match]).join('\u0001');

const P_COLS = 'id, target, media, campaign, adgroup, keyword, match, kind, status, body, snapshot, author_id, author_name, author_team, created_at, edited_at';
const R_COLS = 'id, proposal_id, parent_id, body, status, author_id, author_name, author_team, created_at, edited_at';

/** 사이트의 제안 목록 (최근 순, 답글은 오래된 순) — 작성자 아이디 대신 내 글인지(mine)만 보낸다 */
async function listOf(db: Db, site: string, me: Actor) {
  const { data: rows, error } = await db.from('keyword_proposals').select(P_COLS).eq('site', site).is('deleted_at', null).order('created_at', { ascending: false }).limit(LIST_LIMIT);
  if (error) throw error;
  const ids = (rows || []).map((r) => r.id);
  const { data: replies, error: rError } = ids.length
    ? await db.from('keyword_proposal_replies').select(R_COLS).in('proposal_id', ids).is('deleted_at', null).order('id', { ascending: false }).limit(1000)
    : { data: [], error: null };
  if (rError) throw rError;
  const mineOf = ({ author_id, ...r }: Record<string, unknown>) => ({ ...r, mine: author_id === me.id });
  const by = new Map<unknown, unknown[]>();
  for (const r of [...(replies || [])].reverse()) by.set(r.proposal_id, [...(by.get(r.proposal_id) || []), mineOf(r)]);
  return (rows || []).map((r) => ({ ...mineOf(r), replies: by.get(r.id) || [] }));
}

/** 이 사이트의 내 메모 (내 것만) — 못 읽으면 undefined. 제안 목록은 그대로 보이고, 화면은 메모 칸을 숨긴다 (빈 칸으로 알고 덮어쓰지 않게) */
async function memosOf(db: Db, site: string, me: Actor) {
  const { data, error } = await db.from('keyword_proposal_memos').select('target, media, campaign, adgroup, keyword, match, body, updated_at').eq('site', site).eq('author_id', me.id).order('updated_at', { ascending: false }).limit(1000);
  if (error) console.error('proposals memo', String(error.message).slice(0, 300));
  return error ? undefined : data;
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get('Origin');
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(origin) });
  if (req.method !== 'POST') return json({ error: 'method' }, 405, origin);
  const raw = await req.text();
  if (raw.length > 10_000) return json({ error: 'too_large' }, 413, origin);
  let b: Record<string, unknown>;
  try {
    b = JSON.parse(raw);
  } catch {
    return json({ error: 'bad_json' }, 400, origin);
  }
  if (!b || typeof b !== 'object') return json({ error: 'bad_json' }, 400, origin);
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  let me: Actor | null;
  try {
    me = await actorOf(String(b.token || ''), db);
  } catch {
    return json({ error: 'auth_unavailable' }, 502, origin);
  }
  if (!me) return json({ error: 'forbidden' }, 403, origin);
  const site = String(b.site || '');
  if (!SITES.has(site)) return json({ error: 'bad_request' }, 400, origin);
  const bad = () => json({ error: 'bad_request' }, 400, origin);
  const author = { author_id: me.id, author_name: str(b.name, 30), author_team: str(b.team, 40) };

  try {
    let id = Number(b.id) || 0;
    if (b.action === 'create') {
      const body = textOf(b.body);
      const target = targetFrom(b.keyword);
      const s = (b.snapshot || {}) as Record<string, unknown>;
      if (!body || !KINDS.has(String(b.kind)) || !target) return bad();
      const { data, error } = await db
        .from('keyword_proposals')
        .insert({
          site,
          ...target,
          kind: b.kind,
          body,
          snapshot: { period: str(s.period, 60), cost: num(s.cost), imp: num(s.imp), clk: num(s.clk), conv: num(s.conv), bid: num(s.bid), ...(target.target === 'category' ? { quotes: num(s.quotes) } : {}) },
          ...author,
        })
        .select('id')
        .single();
      if (error) throw error;
      id = data.id;
    } else if (b.action === 'memo') {
      // 내 메모 저장 — 빈 글이면 지운다. 늘 확인된 내 계정의 칸만 다룬다
      const target = targetFrom(b.keyword);
      const body = String(b.body ?? '').trim();
      if (!target || body.length > MAX_TEXT) return bad();
      const mine = { site, author_id: me.id, target_key: memoKey(target) };
      const r = body
        ? await db.from('keyword_proposal_memos').upsert({ ...mine, ...target, body, updated_at: new Date().toISOString() }, { onConflict: 'author_id,site,target_key' })
        : await db.from('keyword_proposal_memos').delete().match(mine);
      if (r.error) throw r.error;
    } else if (b.action !== 'list') {
      // 아래 요청은 모두 이 사이트에 남아 있는 제안이어야 한다
      const { data: p, error } = await db.from('keyword_proposals').select('id, status, author_id').eq('id', id).eq('site', site).is('deleted_at', null).maybeSingle();
      if (error) throw error;
      if (!p) return json({ error: 'not_found' }, 404, origin);
      if (b.action === 'reply') {
        const body = textOf(b.body);
        if (!body) return bad();
        // 답글에 단 답글 — 같은 제안에 남아 있는 답글이어야 하고, 들여쓰기는 한 단계라 맨 위 답글에 붙인다
        let parentId: number | null = null;
        if (b.parent_id != null) {
          const { data: parent, error: e } = await db
            .from('keyword_proposal_replies')
            .select('id, parent_id')
            .eq('id', Number(b.parent_id) || 0)
            .eq('proposal_id', id)
            .is('status', null)
            .is('deleted_at', null)
            .maybeSingle();
          if (e) throw e;
          if (!parent) return bad();
          parentId = parent.parent_id ?? parent.id;
        }
        const r = await db.from('keyword_proposal_replies').insert({ proposal_id: id, parent_id: parentId, body, ...author });
        if (r.error) throw r.error;
      } else if (b.action === 'status') {
        if (!STATUS_ROLES.has(me.role)) return json({ error: 'forbidden' }, 403, origin);
        const status = String(b.status);
        const reason = String(b.body ?? '').trim(); // 바꾼 사유 (선택)
        if (!STATUSES.has(status) || reason.length > MAX_REASON) return bad();
        if (status !== p.status) {
          const u = await db.from('keyword_proposals').update({ status }).eq('id', id);
          if (u.error) throw u.error;
          const r = await db.from('keyword_proposal_replies').insert({ proposal_id: id, status, body: reason, ...author });
          if (r.error) throw r.error;
        }
      } else if (b.action === 'edit' || b.action === 'delete') {
        // reply_id 가 있으면 답글, 없으면 제안 — 본인 글만. 상태를 바꾼 기록은 고치거나 지우지 않는다
        const replyId = Number(b.reply_id) || 0;
        const now = new Date().toISOString();
        const body = textOf(b.body);
        if (b.action === 'edit' && !body) return bad();
        const patch = b.action === 'edit' ? { body, edited_at: now } : { deleted_at: now };
        const q = replyId
          ? db.from('keyword_proposal_replies').update(patch).eq('id', replyId).eq('proposal_id', id).is('status', null)
          : db.from('keyword_proposals').update(patch).eq('id', id);
        const { data: done, error: e } = await q.eq('author_id', me.id).is('deleted_at', null).select('id');
        if (e) throw e;
        if (!done?.length) return json({ error: 'forbidden' }, 403, origin);
      } else return bad();
    }
    const [rows, memos] = await Promise.all([listOf(db, site, me), memosOf(db, site, me)]);
    return json({ id, rows, memos }, 200, origin);
  } catch (e) {
    console.error('proposals error', String(b.action), String((e as { message?: string })?.message || e).slice(0, 300));
    return json({ error: 'server' }, 500, origin);
  }
});
