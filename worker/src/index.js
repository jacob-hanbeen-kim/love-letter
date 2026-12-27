import {DurableObject} from 'cloudflare:workers';
import {fresh, report, action, board, upgrade, start, CORNER_MS, keySections} from './state.js';
import {deskFresh, applyOp, parseGroups, OWNER_ACTIONS} from './desk.js';

const lkey = id => 'L' + String(id).padStart(9, '0'); // desk log entries, one storage key each (sorted by id)

// ponytail: one Durable Object holds all state as a single JSON doc; fine for 10 departments
export class Store extends DurableObject {
  async load() { return upgrade((await this.ctx.storage.get('S')) || fresh()); }
  async read() { return this.load(); }
  async run(kind, body, now, opts) {
    const S = await this.load();
    const out = kind === 'report' ? report(S, body, now) : kind === 'start' ? start(S, body, now) : action(S, body, now, opts);
    if (!out.error) await this.ctx.storage.put('S', S);
    return out;
  }
  // 본부 데스크 lives in the same object under its own keys ('D' + log 'L…'), so the game's 전체 초기화 doesn't touch it
  async deskCore() { return (await this.ctx.storage.get('D')) || deskFresh(); }
  async deskState(n = 150) {
    const [D, S] = await Promise.all([this.deskCore(), this.load()]);
    const log = [...(await this.ctx.storage.list({prefix: 'L', reverse: true, limit: n})).values()];
    return {v: D.v, c: D.c, n: D.n, memo: D.memo, log, stages: S.deps.map(d => d.stage), corner: S.corner, summon: S.summon};
  }
  async deskOps(ops, now) {
    const D = await this.deskCore(), res = [];
    for (const op of ops.slice(0, 100)) {
      const ref = op && op.kind === 'undo' && Number.isInteger(op.ref) ? await this.ctx.storage.get(lkey(op.ref)) : null;
      const r = applyOp(D, op, now, ref);
      if (r.entry) await this.ctx.storage.put(lkey(r.entry.id), r.entry);
      if (r.ref) await this.ctx.storage.put(lkey(r.ref.id), r.ref);
      res.push(r.res);
    }
    await this.ctx.storage.put('D', D);
    return res;
  }
  async deskExport() {
    const D = await this.deskCore(), log = [...(await this.ctx.storage.list({prefix: 'L'})).values()];
    return {c: D.c, n: D.n, memo: D.memo, log, stages: (await this.load()).deps.map(d => d.stage)};
  }
  async deskReset() {
    const keys = [...(await this.ctx.storage.list({prefix: 'L'})).keys()];
    for (let i = 0; i < keys.length; i += 128) await this.ctx.storage.delete(keys.slice(i, i + 128));
    await this.ctx.storage.delete('D');
  }
}

const dig = s => crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
const same = async (a, b) => !!a && !!b && crypto.subtle.timingSafeEqual(await dig(a), await dig(b));

// two roles: ADMIN_PASS = owner (everything), STAFF_PASS = staff (desk + game controls). Both are Worker secrets.
async function roleOf(req, env) {
  const h = req.headers.get('Authorization') || '';
  let given = '';
  try { given = h.startsWith('Bearer ') ? decodeURIComponent(h.slice(7)) : ''; } catch { return null; }
  if (await same(given, env.ADMIN_PASS)) return 'owner';
  if (await same(given, env.STAFF_PASS)) return 'staff';
  return null;
}

export default {
  async fetch(req, env) {
    const cors = {'Access-Control-Allow-Origin': env.ALLOW_ORIGIN, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Max-Age': '86400', Vary: 'Origin'};
    const json = (o, status = 200) => new Response(JSON.stringify(o), {status, headers: {...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store'}});
    if (req.method === 'OPTIONS') return new Response(null, {status: 204, headers: cors});
    const path = new URL(req.url).pathname, now = Date.now();
    const cornerMs = Number(env.CORNER_SEC) > 0 ? Number(env.CORNER_SEC) * 1000 : CORNER_MS; // CORNER_SEC only in .dev.vars, for testing (e.g. 10)
    const store = env.STORE.get(env.STORE.idFromName('main'));
    try {
      if (path === '/report' && req.method === 'POST') { const r = await store.run('report', await req.json(), now); return json(r, r.error ? 400 : 200); }
      if (path === '/start' && req.method === 'POST') { let b = null; try { b = await req.json(); } catch {} return json(await store.run('start', b, now)); }
      if (path === '/board' && req.method === 'GET') return json({...board(await store.read()), cornerMs, now});
      if (path.startsWith('/admin/') || path.startsWith('/desk/')) {
        const role = await roleOf(req, env);
        if (!role) { await new Promise(r => setTimeout(r, 1000)); return json({error: 'auth'}, 401); }
        const owner = role === 'owner', deny = () => json({error: 'owner only'}, 403);
        if (path === '/admin/state' && req.method === 'GET') return json({...(await store.read()), cornerMs, now, role});
        // answer key sections live in KEY_1, KEY_2, ... secrets (never in the repo); bad JSON is skipped
        if (path === '/admin/key' && req.method === 'GET') return json(keySections(env)); // staff and owner
        if (path === '/admin/action' && req.method === 'POST') { let answers = null; try { answers = JSON.parse(env.ANSWERS || 'null'); } catch {}
          const b = await req.json(); if (!owner && OWNER_ACTIONS.includes(b && b.type)) return deny();
          const r = await store.run('action', b, now, {answers, cornerMs});
          const g = r.stamp ? parseGroups(env.GROUPS).indexOf(b.d) + 1 : 0; // 투입 코너 success/undo -> desk 우표 장부 of that group
          if (g) await store.deskOps([{id: 'corner-' + now + '-' + b.d, kind: 'add', g, item: 'stamp', d: r.stamp, by: '투입 코너',
            label: r.stamp > 0 ? '투입 코너 성공 · 우표 줌' : '투입 코너 취소 · 우표 되돌림'}], now);
          return json({...r, now, serverNow: now}, r.error === 'wait' || r.error === 'closed' ? 409 : r.error ? 400 : 200); }
        // 본부 데스크. The group -> department table (GROUPS secret) is only sent here, after login.
        const groups = () => parseGroups(env.GROUPS);
        if (path === '/desk/state' && req.method === 'GET') return json({...(await store.deskState()), groups: groups(), cornerMs, role, now});
        if (path === '/desk/op' && req.method === 'POST') { const b = await req.json(); if (!Array.isArray(b && b.ops)) return json({error: 'bad'}, 400);
          const res = await store.deskOps(b.ops, now); return json({res, ...(await store.deskState()), groups: groups(), cornerMs, role, now}); }
        if (path === '/desk/export' && req.method === 'GET') return json({...(await store.deskExport()), groups: groups(), at: now});
        if (path === '/desk/reset' && req.method === 'POST') { // owner, and the owner password typed again
          if (!owner) return deny(); const b = await req.json().catch(() => ({}));
          if (!(await same(String(b.pass || ''), env.ADMIN_PASS))) { await new Promise(r => setTimeout(r, 1000)); return json({error: 'pass'}, 403); }
          await store.deskReset(); return json({ok: true}); }
      }
    } catch { return json({error: 'bad request'}, 400); }
    return json({error: 'not found'}, 404);
  }
};
