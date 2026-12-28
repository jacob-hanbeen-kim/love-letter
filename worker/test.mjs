import assert from 'node:assert/strict';
import {start, fresh, report, action, board, upgrade, TOK, CORNER_MS, keySections} from './src/state.js';

let S = fresh();
assert.deepEqual(report(S, {tok: 'nope'}, 1), {error: 'tok'});
assert.deepEqual(report(S, null, 1), {error: 'tok'});
assert.deepEqual(report(S, {tok: TOK[0], taps: 100, fails: 1}, 1), {unlockSeq: 0, skipSeq: 0, hint: null, hintSeq: 0, resetSeq: 0, epoch: 0, summon: null, now: 1});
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
assert.deepEqual(report(S, {tok: TOK[2]}, 10), {unlockSeq: 1, skipSeq: 0, hint: null, hintSeq: 0, resetSeq: 0, epoch: 0, summon: null, now: 10});

S = fresh(); // remote skip + reveal answer to one department
assert.deepEqual(action(S, {type: 'skip', d: 4}, 1), {ok: true});
assert.equal(report(S, {tok: TOK[4]}, 2).skipSeq, 1);
assert.ok(action(S, {type: 'skip', d: 11}, 1).error);
const ANS = Array.from({length: 10}, (_, i) => 'answer-' + i); // placeholders: real answers live only in the ANSWERS secret
assert.ok(action(S, {type: 'reveal', d: 0}, 3).error, 'no answers configured');
assert.deepEqual(action(S, {type: 'reveal', d: 0}, 3, {answers: ANS}), {ok: true});
assert.equal(report(S, {tok: TOK[0]}, 4).hint, 'answer-0');
assert.equal(report(S, {tok: TOK[0]}, 4).hintSeq, 1);
action(S, {type: 'reveal', d: 0}, 5, {answers: ANS});
assert.equal(report(S, {tok: TOK[0]}, 6).hintSeq, 2, 'resend bumps hintSeq so the phone pops it again');
assert.equal(report(S, {tok: TOK[1]}, 4).hint, null, 'other departments get nothing');
assert.equal(board(S).deps, undefined); assert.ok(!JSON.stringify(board(S)).includes('answer-'), 'never on the board');
const old2 = {deps: fresh().deps.map(({skipSeq, hint, hintSeq, ...d}) => d), notes: [], nid: 0, shown: [], fin: false};
upgrade(old2); assert.equal(old2.deps[3].hintSeq, 0); assert.equal(old2.deps[3].skipSeq, 0); assert.equal(old2.deps[3].hint, null);

S = fresh(); // reset one department: server and (via resetSeq) its phone
report(S, {tok: TOK[2], taps: 2500, tele: true, fails: 2, delivered: true}, 1);
action(S, {type: 'skip', d: 2}, 1); action(S, {type: 'reveal', d: 2}, 1, {answers: ANS});
report(S, {tok: TOK[5], taps: 40}, 1);
assert.deepEqual(action(S, {type: 'resetdep', d: 2}, 2), {ok: true});
let D2 = S.deps[2];
assert.deepEqual([D2.taps, D2.tele, D2.fails, D2.delivered, D2.hint, D2.stage, D2.resetSeq, D2.skipWait], [0, false, 0, false, null, 1, 1, false]);
assert.equal(S.deps[5].taps, 40, 'other departments untouched');
let rr = report(S, {tok: TOK[2], taps: 2500, delivered: true, rs: 0}, 3);
assert.equal(rr.resetSeq, 1); assert.equal(S.deps[2].taps, 0, 'stale phone (old rs) cannot undo the reset');
assert.equal(S.deps[2].lastSeen, 3);
report(S, {tok: TOK[2], taps: 7, rs: 1}, 4); assert.equal(S.deps[2].taps, 7, 'phone that applied the reset reports again');
S.deps[3].stage = 3; action(S, {type: 'resetdep', d: 3}, 5); assert.equal(S.deps[3].stage, 3, 'staff stage 3 kept');
assert.ok(action(S, {type: 'resetdep', d: 10}, 5).error);
action(S, {type: 'skip', d: 4}, 6); assert.equal(S.deps[4].skipWait, true);
report(S, {tok: TOK[4], taps: 2500, rs: 0}, 7); assert.equal(S.deps[4].skipWait, false, 'skip arrived');

S = fresh(); // full reset bumps epoch so the board can clear its own timer
assert.equal(board(S).epoch, 0);
action(S, {type: 'reset'}, 1); action(S, {type: 'reset'}, 2);
assert.equal(board(S).epoch, 2);
const old3 = fresh(); delete old3.epoch; upgrade(old3); assert.equal(old3.epoch, 0);

S = fresh(); // game clock: set once when the board's intro ends; only a full reset clears it
assert.equal(board(S).startAt, null);
assert.deepEqual(start(S, {t: 1000}, 5000), {startAt: 1000}, 'board may send the moment it was pressed');
assert.deepEqual(start(S, {t: 4000}, 6000), {startAt: 1000}, 'public start cannot move a running timer');
assert.equal(board(S).startAt, 1000);
let S2 = fresh(); assert.equal(start(S2, {t: 9e15}, 5000).startAt, 5000, 'future time -> now');
S2 = fresh(); assert.equal(start(S2, {t: 1e7 - 16 * 60e3}, 1e7).startAt, 1e7, 'more than 15 min old -> now');
S2 = fresh(); assert.equal(start(S2, {t: 1e7 - 10 * 60e3}, 1e7).startAt, 1e7 - 10 * 60e3, '10 min offline is kept');
S2 = fresh(); assert.equal(start(S2, null, 5000).startAt, 5000);
assert.deepEqual(action(S, {type: 'timer'}, 7000), {error: 'type'}); assert.equal(S.startAt, 1000, 'no restart action: only a full reset touches the clock');
action(S, {type: 'video', cmd: 'intro'}, 7500); assert.equal(S.startAt, 1000, 'replaying the intro keeps the clock');
action(S, {type: 'reset'}, 8000); assert.equal(S.startAt, null, 'full reset clears it');
const old4 = fresh(); delete old4.startAt; upgrade(old4); assert.equal(old4.startAt, null);

S = fresh(); // full reset wipes phones: report tells them the epoch; a phone still on an older epoch is ignored
assert.equal(report(S, {tok: TOK[0], taps: 5}, 1).epoch, 0, 'phone learns the epoch');
action(S, {type: 'reset'}, 2);
assert.deepEqual(report(S, {tok: TOK[0], taps: 900, ep: 0}, 3), {epoch: 1}, 'old-epoch phone gets only the new epoch');
assert.equal(S.deps[0].taps, 0, 'and its old taps are ignored');
report(S, {tok: TOK[0], taps: 7, ep: 1}, 4); assert.equal(S.deps[0].taps, 7, 'current-epoch phone reports normally');

S = fresh(); // admin plays the board's videos remotely
assert.deepEqual(board(S).vc, {seq: 0, cmd: ''});
for (const cmd of ['intro', 'outro', 'pause', 'play', 'again', 'stop']) assert.deepEqual(action(S, {type: 'video', cmd}, 1), {ok: true});
assert.deepEqual(board(S).vc, {seq: 6, cmd: 'stop'});
assert.ok(action(S, {type: 'video', cmd: 'rm -rf'}, 1).error, 'unknown command rejected');
const old5 = fresh(); delete old5.vc; upgrade(old5); assert.deepEqual(old5.vc, {seq: 0, cmd: ''});

S = fresh(); // notices: history with ids, auto rules fire once, manual + delete
action(S, {type: 'stage', d: 0, v: 1}, 1); action(S, {type: 'stage', d: 1, v: 1}, 1);
assert.deepEqual(S.notes, []);
action(S, {type: 'stage', d: 2, v: 1}, 5);
assert.equal(S.notes.length, 1); assert.match(S.notes[0].msg, /결재/); assert.equal(S.notes[0].t, 5);
assert.deepEqual(action(S, {type: 'notice', msg: '  수동  '}, 6), {ok: true});
assert.ok(action(S, {type: 'notice', msg: '   '}, 6).error, 'empty notice rejected');
action(S, {type: 'stage', d: 3, v: 1}, 7);
assert.deepEqual(S.notes.map(n => n.msg).slice(1), ['수동'], 'fired rule does not refire');
assert.deepEqual(S.notes.map(n => n.id), [1, 2]);
assert.deepEqual(action(S, {type: 'delnote', id: 1}, 8), {ok: true});
assert.deepEqual(S.notes.map(n => n.id), [2]);
action(S, {type: 'notice', msg: '다음'}, 9);
assert.equal(S.notes.at(-1).id, 3, 'ids never reused');
assert.ok(action(S, {type: 'delnote', id: 'x'}, 9).error);
assert.deepEqual(board(S).notes, S.notes);
const old = {deps: fresh().deps, msg: '옛 공지', shown: [], fin: false}; // state saved before notes existed
upgrade(old); assert.deepEqual(old.notes, []); assert.equal(old.nid, 0); assert.equal('msg' in old, false);

S = fresh(); // ending: auto on transition to all-done, can be closed
for (let d = 0; d < 10; d++) action(S, {type: 'stage', d, v: 3}, 1);
assert.equal(S.fin, true);
action(S, {type: 'fin', on: false}, 2); action(S, {type: 'stage', d: 0, v: 3}, 3);
assert.equal(S.fin, false);
assert.deepEqual(Object.keys(board(S)).sort(), ['corner', 'epoch', 'fin', 'notes', 'stageTimes', 'stages', 'startAt', 'summon', 'vc']);
action(S, {type: 'reset'}, 4); assert.deepEqual(S, {...fresh(), epoch: 1}, 'reset = fresh state, epoch bumped');

S = fresh(); // 우편 투입 코너: once per 10 min per department, server clock
const M = CORNER_MS;
assert.deepEqual(action(S, {type: 'corner_try', d: 2, success: true}, 1000), {ok: true, stamp: 1});
assert.deepEqual(action(S, {type: 'corner_try', d: 2, success: false}, 1000 + M - 5000), {error: 'wait', left: 5000}, 'too soon: time left');
assert.deepEqual(action(S, {type: 'corner_try', d: 3, success: false}, 2000), {ok: true, stamp: 0}, 'other departments are separate');
assert.deepEqual(action(S, {type: 'corner_try', d: 2, success: false}, 1000 + M), {ok: true, stamp: 0}, 'after 10 min: allowed');
assert.deepEqual(board(S).corner.last.slice(0, 4), [null, null, 1000 + M, 2000]);
assert.deepEqual(action(S, {type: 'corner_undo', d: 2}, 1), {ok: true, stamp: 0});
assert.deepEqual(action(S, {type: 'corner_undo', d: 2}, 1), {ok: true, stamp: -1}, 'undoing a success takes the stamp back');
assert.deepEqual(action(S, {type: 'corner_undo', d: 2}, 1), {error: 'none'});
assert.deepEqual(action(S, {type: 'corner_try', d: 2, success: true}, 5000), {ok: true, stamp: 1}, 'after undo: may try again at once');
action(S, {type: 'corner_open', on: false}, 1);
assert.deepEqual(action(S, {type: 'corner_try', d: 9, success: true}, 9e9), {error: 'closed'});
assert.equal(board(fresh()).corner.show, true, 'board shows each department\'s corner timer unless HQ turns it off');
action(S, {type: 'corner_open', on: true}, 1); action(S, {type: 'corner_show', on: true}, 1);
assert.deepEqual([board(S).corner.open, board(S).corner.show], [true, true]);
assert.deepEqual(action(S, {type: 'corner_try', d: 0, success: true}, 100, {cornerMs: 10e3}), {ok: true, stamp: 1});
assert.equal(action(S, {type: 'corner_try', d: 0, success: true}, 100 + 10e3, {cornerMs: 10e3}).ok, true, 'dev flag: shorter wait');
assert.ok(action(S, {type: 'corner_try', d: 10}, 1).error && action(S, {type: 'corner_undo', d: -1}, 1).error);

S = fresh(); // 전체 소집
assert.ok(action(S, {type: 'summon', msg: '  '}, 1).error, 'empty summon rejected');
action(S, {type: 'summon', msg: '체크포인트 1'}, 50);
assert.deepEqual(board(S).summon, {id: 1, msg: '체크포인트 1', at: 50});
assert.deepEqual(report(S, {tok: TOK[1]}, 60).summon, {id: 1, msg: '체크포인트 1', at: 50}, 'phones see it too');
action(S, {type: 'summon_end'}, 70); assert.equal(board(S).summon, null);
action(S, {type: 'summon', msg: 'x'.repeat(500)}, 80); assert.equal(S.summon.id, 2); assert.equal(S.summon.msg.length, 120);
action(S, {type: 'reset'}, 90); assert.equal(S.summon, null); assert.equal(S.sid, 2, 'ids keep growing after a reset');
const old6 = fresh(); delete old6.corner; delete old6.summon; delete old6.sid; upgrade(old6);
assert.ok(old6.corner.open && old6.corner.deps.length === 10 && old6.summon === null && old6.sid === 0);

// answer key: sections split over KEY_n for size are joined back by title; order by number; bad JSON skipped
const sec = (t, r) => JSON.stringify({t, h: ['a'], r});
assert.deepEqual(keySections({KEY_10: sec('C', [[5]]), KEY_2: sec('B', [[2]]), KEY_3: sec('B', [[3]]), KEY_1: sec('A', [[1]]), KEY_4: '{bad', ADMIN_PASS: 'x'}),
  [{t: 'A', h: ['a'], r: [[1]]}, {t: 'B', h: ['a'], r: [[2], [3]]}, {t: 'C', h: ['a'], r: [[5]]}]);
console.log('unit ok');

const B = process.env.BASE;
if (B) {
  const O = 'http://localhost:8000', A = {Authorization: 'Bearer testpass'};
  const f = (p, o = {}) => fetch(B + p, {...o, headers: {Origin: O, ...o.headers}});
  let r = await f('/admin/action', {method: 'POST', headers: A, body: JSON.stringify({type: 'reset'})});
  assert.equal(r.status, 200);
  assert.equal((await f('/admin/state', {headers: {Authorization: 'Bearer wrong'}})).status, 401);
  assert.equal((await f('/admin/state')).status, 401);
  assert.equal((await f('/admin/key')).status, 401, 'answer key needs the admin pass');
  r = await f('/admin/key', {headers: A}); assert.equal(r.status, 200);
  const key = await r.json(); assert.ok(Array.isArray(key) && key.length >= 1 && key[0].t, 'KEY_1 from .dev.vars');
  r = await f('/report', {method: 'POST', headers: {'Content-Type': 'text/plain'}, body: JSON.stringify({tok: TOK[4], taps: 7, delivered: true})});
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('access-control-allow-origin'), O);
  const rj = await r.json(); assert.equal(typeof rj.epoch, "number"); assert.ok(rj.now); delete rj.epoch; delete rj.now;
  assert.deepEqual(rj, {unlockSeq: 0, skipSeq: 0, hint: null, hintSeq: 0, resetSeq: 0, summon: null});
  assert.equal((await f('/report', {method: 'POST', body: '{"tok":"bad"}'})).status, 400);
  assert.equal((await f('/report', {method: 'POST', body: 'not json'})).status, 400);
  const b = await (await f('/board')).json();
  assert.equal(b.stages[4], 2); assert.equal(b.deps, undefined);
  r = await f('/admin/action', {method: 'POST', headers: A, body: JSON.stringify({type: 'notice', msg: '힌트'})});
  assert.equal(r.status, 200);
  assert.equal((await (await f('/board')).json()).notes.at(-1).msg, '힌트');
  const s = await (await f('/admin/state', {headers: A})).json();
  assert.equal(s.deps[4].taps, 7); assert.ok(s.now);
  r = await f('/admin/action', {method: 'OPTIONS', headers: {'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,content-type'}});
  assert.equal(r.status, 204); assert.match(r.headers.get('access-control-allow-headers'), /Authorization/);
  r = await f('/admin/action', {method: 'POST', headers: A, body: JSON.stringify({type: 'reveal', d: 3})});
  assert.equal(r.status, 200, 'reveal uses ANSWERS secret');
  r = await f('/report', {method: 'POST', body: JSON.stringify({tok: TOK[3]})});
  assert.equal(typeof (await r.json()).hint, 'string');
  assert.equal((await f('/nope')).status, 404);
  // both passwords (ADMIN_PASS, STAFF_PASS) get exactly the same access (local .dev.vars has STAFF_PASS=staffpass)
  const ST = {Authorization: 'Bearer staffpass'}, post = (p, h, b) => f(p, {method: 'POST', headers: h, body: JSON.stringify(b)});
  r = await f('/admin/state', {headers: ST}); assert.equal(r.status, 200); assert.equal((await r.json()).role, 'hq');
  assert.equal((await (await f('/admin/state', {headers: A})).json()).role, 'hq', 'same role for both passwords');
  assert.equal((await post('/admin/action', ST, {type: 'stage', d: 1, v: 1})).status, 200, 'staff: stage');
  assert.equal((await post('/admin/action', ST, {type: 'unlock', d: 1})).status, 200, 'staff: unlock');
  for (const type of ['resetdep', 'delnote']) assert.equal((await post('/admin/action', ST, {type, d: 1, id: 1})).status, 200, 'staff password: ' + type);
  assert.equal((await f('/admin/key', {headers: ST})).status, 200, 'staff can read the answer key');
  assert.equal((await f('/desk/state')).status, 401, 'desk needs login');
  r = await f('/desk/state', {headers: ST}); assert.equal(r.status, 200); const ds = await r.json();
  assert.ok(ds.groups.length === 10 && ds.groups.every(Number.isInteger), 'GROUPS only after login (from .dev.vars)');
  r = await post('/desk/op', ST, {ops: [{id: 'h' + Date.now(), by: '본부 1', kind: 'add', g: 4, item: 'stamp', d: 1}]}); const d2 = await r.json();
  assert.deepEqual(d2.res, ['ok']); assert.equal(d2.n['4:stamp'], (ds.n['4:stamp'] || 0) + 1); assert.equal(d2.log[0].by, '본부 1');
  assert.equal((await post('/desk/reset', ST, {pass: 'wrong'})).status, 403, 'the password must be typed again');
  assert.equal((await post('/desk/reset', ST, {pass: 'staffpass'})).status, 200, 'staff password may reset the desk');
  assert.equal((await post('/desk/reset', A, {pass: 'testpass'})).status, 200);
  assert.deepEqual((await (await f('/desk/state', {headers: ST})).json()).log, [], 'desk reset clears the log');
  // corner + summon: staff may run them; the wait is 409 with time left; a success adds +1 to that group's desk stamp ledger
  r = await post('/admin/action', ST, {type: 'corner_try', d: 5, success: true}); assert.equal(r.status, 200); const ct = await r.json(); assert.ok(ct.now); assert.equal(ct.serverNow, ct.now);
  r = await post('/admin/action', ST, {type: 'corner_try', d: 5, success: true}); assert.equal(r.status, 409);
  const w = await r.json(); assert.equal(w.error, 'wait'); assert.ok(w.serverNow); assert.ok(w.left > 0 && w.left <= 10e3, 'CORNER_SEC=10 in .dev.vars');
  let dsk = await (await f('/desk/state', {headers: ST})).json(); const g5 = dsk.groups.indexOf(5) + 1;
  assert.equal(dsk.n[g5 + ':stamp'], 1, 'stamp recorded for the group of department 5'); assert.equal(dsk.log[0].by, '투입 코너');
  assert.equal(dsk.corner.deps[5].tries.length, 1); assert.equal(dsk.cornerMs, 10e3);
  assert.equal((await post('/admin/action', ST, {type: 'corner_undo', d: 5})).status, 200);
  dsk = await (await f('/desk/state', {headers: ST})).json(); assert.equal(dsk.n[g5 + ':stamp'], 0, 'undo takes the stamp back');
  assert.equal((await post('/admin/action', ST, {type: 'corner_open', on: false})).status, 200);
  assert.equal((await post('/admin/action', ST, {type: 'corner_try', d: 1, success: false})).status, 409, 'closed');
  assert.equal((await post('/admin/action', ST, {type: 'summon', msg: '체크포인트 1'})).status, 200, 'staff: summon');
  const bb = await (await f('/board')).json();
  assert.equal(bb.summon.msg, '체크포인트 1'); assert.equal(bb.corner.open, false); assert.equal(bb.cornerMs, 10e3); assert.ok(bb.now);
  assert.equal((await post('/admin/action', ST, {type: 'summon_end'})).status, 200);
  assert.equal((await (await f('/board')).json()).summon, null);
  await post('/desk/reset', A, {pass: 'testpass'});
  await f('/admin/action', {method: 'POST', headers: A, body: JSON.stringify({type: 'reset'})});
  console.log('http ok');
}
