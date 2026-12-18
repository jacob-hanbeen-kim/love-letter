import assert from 'node:assert/strict';
import {fresh, report, action, board, TOK} from './src/state.js';

let S = fresh();
assert.deepEqual(report(S, {tok: 'nope'}, 1), {error: 'tok'});
assert.deepEqual(report(S, null, 1), {error: 'tok'});
assert.deepEqual(report(S, {tok: TOK[0], taps: 100, fails: 1}, 1), {unlockSeq: 0});
report(S, {tok: TOK[0], taps: 50, fails: 2}, 2);
assert.equal(S.deps[0].taps, 100, 'taps keep max');
assert.equal(S.deps[0].fails, 2, 'fails = reported');
assert.equal(S.deps[0].lastSeen, 2);
report(S, {tok: TOK[0], tele: true}, 3); report(S, {tok: TOK[0], tele: false}, 4);
assert.equal(S.deps[0].tele, true, 'tele sticky');
report(S, {tok: TOK[0], delivered: true}, 5);
assert.equal(S.deps[0].stage, 2); assert.equal(S.deps[0].stageTime[2], 5);
action(S, {type: 'stage', d: 0, v: 1}, 6);
report(S, {tok: TOK[0], delivered: true}, 7);
assert.equal(S.deps[0].stage, 1, 'staff override sticks');
action(S, {type: 'stage', d: 1, v: 9}, 8);
assert.equal(S.deps[1].stage, 3, 'clamped');
assert.ok(action(S, {type: 'stage', d: 10, v: 1}, 8).error);
assert.ok(action(S, {type: 'stage', d: 1}, 8).error);
assert.ok(action(S, {type: 'zzz'}, 8).error);
S.deps[2].fails = 3;
assert.deepEqual(action(S, {type: 'unlock', d: 2}, 9), {ok: true});
assert.equal(S.deps[2].unlockSeq, 1); assert.equal(S.deps[2].fails, 0);
assert.deepEqual(report(S, {tok: TOK[2]}, 10), {unlockSeq: 1});

S = fresh(); // notices fire once
action(S, {type: 'stage', d: 0, v: 1}, 1); action(S, {type: 'stage', d: 1, v: 1}, 1);
assert.equal(S.msg, null);
action(S, {type: 'stage', d: 2, v: 1}, 1);
assert.match(S.msg, /결재/);
action(S, {type: 'notice', msg: '수동'}, 2);
action(S, {type: 'stage', d: 3, v: 1}, 2);
assert.equal(S.msg, '수동'); assert.deepEqual(S.shown, [0]);

S = fresh(); // ending: auto on transition to all-done, can be closed
for (let d = 0; d < 10; d++) action(S, {type: 'stage', d, v: 3}, 1);
assert.equal(S.fin, true);
action(S, {type: 'fin', on: false}, 2); action(S, {type: 'stage', d: 0, v: 3}, 3);
assert.equal(S.fin, false);
assert.deepEqual(Object.keys(board(S)).sort(), ['fin', 'msg', 'stageTimes', 'stages']);
action(S, {type: 'reset'}, 4); assert.deepEqual(S, fresh());
console.log('unit ok');

const B = process.env.BASE;
if (B) {
  const O = 'http://localhost:8000', A = {Authorization: 'Bearer testpass'};
  const f = (p, o = {}) => fetch(B + p, {...o, headers: {Origin: O, ...o.headers}});
  let r = await f('/admin/action', {method: 'POST', headers: A, body: JSON.stringify({type: 'reset'})});
  assert.equal(r.status, 200);
  assert.equal((await f('/admin/state', {headers: {Authorization: 'Bearer wrong'}})).status, 401);
  assert.equal((await f('/admin/state')).status, 401);
  r = await f('/report', {method: 'POST', headers: {'Content-Type': 'text/plain'}, body: JSON.stringify({tok: TOK[4], taps: 7, delivered: true})});
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('access-control-allow-origin'), O);
  assert.deepEqual(await r.json(), {unlockSeq: 0});
  assert.equal((await f('/report', {method: 'POST', body: '{"tok":"bad"}'})).status, 400);
  assert.equal((await f('/report', {method: 'POST', body: 'not json'})).status, 400);
  const b = await (await f('/board')).json();
  assert.equal(b.stages[4], 2); assert.equal(b.deps, undefined);
  const s = await (await f('/admin/state', {headers: A})).json();
  assert.equal(s.deps[4].taps, 7); assert.ok(s.now);
  r = await f('/admin/action', {method: 'OPTIONS', headers: {'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,content-type'}});
  assert.equal(r.status, 204); assert.match(r.headers.get('access-control-allow-headers'), /Authorization/);
  assert.equal((await f('/nope')).status, 404);
  await f('/admin/action', {method: 'POST', headers: A, body: JSON.stringify({type: 'reset'})});
  console.log('http ok');
}
