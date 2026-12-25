// 본부 데스크: one shared checklist for the HQ staff.
// Changes arrive as small ops so several people can tap at once without overwriting each other:
//   set  {g, items[], v}  on/off for one or more boxes (a "받으면 → 준다" rule is one op with two items)
//   add  {g, item, d:±1}  counters (stamps, hints, ...)
//   memo {g, text}        one line per group
//   undo {ref}            reverses a logged op; the undo is logged too
// Every op has a client id; a resent op (after a dropped connection) is applied once.
// Item ids come from desk/desk-config.js; the server only checks their shape.

export const deskFresh = () => ({c: {}, n: {}, memo: {}, lid: 0, ids: [], v: 0});

// admin actions only the owner (ADMIN_PASS) may run; staff (STAFF_PASS) get everything else
export const OWNER_ACTIONS = ['reset', 'resetdep', 'delnote', 'timer'];

// GROUPS secret: 10 letters, group 1..10 -> department letter A..J (A 분류과 = index 0). Missing/bad -> unknown.
export function parseGroups(s) {
  const t = String(s || '').trim().toUpperCase();
  return /^[A-J]{10}$/.test(t) ? [...t].map(ch => ch.charCodeAt(0) - 65) : Array(10).fill(null);
}

const ITEM = /^[a-z0-9_]{1,30}$/;
const okG = g => Number.isInteger(g) && g >= 1 && g <= 10;
const okBy = b => typeof b === 'string' && /^[\p{L}\p{N}][\p{L}\p{N} ]{0,19}$/u.test(b);
const clean = s => String(s == null ? '' : s).replace(/[\u0000-\u001f]/g, ' ').trim();

function setItems(D, g, items, vals) { items.forEach((k, i) => { if (vals[i]) D.c[g + ':' + k] = vals[i]; else delete D.c[g + ':' + k]; }); }

// returns {res: 'ok'|'dup'|'same'|'bad', entry?: new log entry, ref?: updated undone entry}
// ref = the logged entry an undo points at (the caller loads it from storage)
export function applyOp(D, op, now, ref = null) {
  if (!op || typeof op.id !== 'string' || !op.id || op.id.length > 40) return {res: 'bad'};
  if (D.ids.includes(op.id)) return {res: 'dup'};
  if (!okBy(op.by)) return {res: 'bad'};
  const by = op.by.trim();
  let entry;
  if (op.kind === 'set') {
    const items = Array.isArray(op.items) ? op.items : [];
    if (!okG(op.g) || !items.length || items.length > 6 || !items.every(k => typeof k === 'string' && ITEM.test(k))) return {res: 'bad'};
    const prev = items.map(k => D.c[op.g + ':' + k] || null), v = !!op.v;
    if (prev.every(p => !!p === v)) return remember(D, op, {res: 'same'});
    setItems(D, op.g, items, items.map(() => v ? {by, t: now} : null));
    entry = {kind: 'set', g: op.g, items, v, prev, label: clean(op.label).slice(0, 60) || null};
  } else if (op.kind === 'add') {
    if (!okG(op.g) || typeof op.item !== 'string' || !ITEM.test(op.item) || (op.d !== 1 && op.d !== -1)) return {res: 'bad'};
    const k = op.g + ':' + op.item;
    D.n[k] = (D.n[k] || 0) + op.d;
    entry = {kind: 'add', g: op.g, item: op.item, d: op.d, now: D.n[k], label: clean(op.label).slice(0, 60) || null};
  } else if (op.kind === 'memo') {
    if (!okG(op.g)) return {res: 'bad'};
    const text = clean(op.text).slice(0, 120), prev = D.memo[op.g] || null;
    if ((prev ? prev.text : '') === text) return remember(D, op, {res: 'same'});
    if (text) D.memo[op.g] = {text, by, t: now}; else delete D.memo[op.g];
    entry = {kind: 'memo', g: op.g, text, prev};
  } else if (op.kind === 'undo') {
    if (!ref || ref.id !== op.ref || ref.undone || ref.kind === 'undo') return {res: 'bad'};
    // ponytail: restores the value from before that op, even if someone changed it since; fine for a 4-person desk
    if (ref.kind === 'set') setItems(D, ref.g, ref.items, ref.prev);
    else if (ref.kind === 'add') { const k = ref.g + ':' + ref.item; D.n[k] = (D.n[k] || 0) - ref.d; }
    else if (ref.kind === 'memo') { if (ref.prev) D.memo[ref.g] = ref.prev; else delete D.memo[ref.g]; }
    else return {res: 'bad'};
    ref = {...ref, undone: by, undoneAt: now};
    entry = {kind: 'undo', g: ref.g, ref: ref.id, label: ref.label || null};
  } else return {res: 'bad'};
  entry = {id: ++D.lid, t: now, by, ...entry};
  D.v++;
  return remember(D, op, {res: 'ok', entry, ...(op.kind === 'undo' ? {ref} : {})});
}

function remember(D, op, out) { D.ids.push(op.id); if (D.ids.length > 500) D.ids.splice(0, D.ids.length - 500); return out; }
