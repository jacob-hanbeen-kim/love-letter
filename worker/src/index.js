import {DurableObject} from 'cloudflare:workers';
import {fresh, report, action, board, upgrade, start} from './state.js';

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
}

async function authOk(req, env) {
  const h = req.headers.get('Authorization') || '';
  let given = '';
  try { given = h.startsWith('Bearer ') ? decodeURIComponent(h.slice(7)) : ''; } catch { return false; }
  if (!env.ADMIN_PASS || !given) return false;
  const dig = s => crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  const [a, b] = await Promise.all([dig(given), dig(env.ADMIN_PASS)]);
  return crypto.subtle.timingSafeEqual(a, b);
}

export default {
  async fetch(req, env) {
    const cors = {'Access-Control-Allow-Origin': env.ALLOW_ORIGIN, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Max-Age': '86400', Vary: 'Origin'};
    const json = (o, status = 200) => new Response(JSON.stringify(o), {status, headers: {...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store'}});
    if (req.method === 'OPTIONS') return new Response(null, {status: 204, headers: cors});
    const path = new URL(req.url).pathname, now = Date.now();
    const store = env.STORE.get(env.STORE.idFromName('main'));
    try {
      if (path === '/report' && req.method === 'POST') { const r = await store.run('report', await req.json(), now); return json(r, r.error ? 400 : 200); }
      if (path === '/start' && req.method === 'POST') { let b = null; try { b = await req.json(); } catch {} return json(await store.run('start', b, now)); }
      if (path === '/board' && req.method === 'GET') return json(board(await store.read()));
      if (path.startsWith('/admin/')) {
        if (!(await authOk(req, env))) { await new Promise(r => setTimeout(r, 1000)); return json({error: 'auth'}, 401); }
        if (path === '/admin/state' && req.method === 'GET') return json({...(await store.read()), now});
        // answer key sections live in KEY_1, KEY_2, ... secrets (never in the repo); bad JSON is skipped
        if (path === '/admin/key' && req.method === 'GET') return json(Object.keys(env).filter(k => /^KEY_\d+$/.test(k)).sort((a, b) => a.slice(4) - b.slice(4)).flatMap(k => { try { return [JSON.parse(env[k])]; } catch { return []; } }));
        if (path === '/admin/action' && req.method === 'POST') { let answers = null; try { answers = JSON.parse(env.ANSWERS || 'null'); } catch {}
          const r = await store.run('action', await req.json(), now, {answers}); return json(r, r.error ? 400 : 200); }
      }
    } catch { return json({error: 'bad request'}, 400); }
    return json({error: 'not found'}, 404);
  }
};
