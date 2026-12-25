import assert from 'node:assert/strict';
import {deskFresh, applyOp, parseGroups, OWNER_ACTIONS} from './src/desk.js';

let D = deskFresh();
const op = (o, now = 1000, ref = null) => applyOp(D, {by: '본부 1', ...o}, now, ref);

// set: rule button = several items in one op, one log line; idempotent by op id and by value
let r = op({id: 'a1', kind: 'set', g: 3, items: ['p1_mis', 'p1_reply'], v: true, label: '오배송 → 회신'});
assert.equal(r.res, 'ok'); assert.deepEqual(D.c['3:p1_mis'], {by: '본부 1', t: 1000}); assert.ok(D.c['3:p1_reply']);
assert.equal(r.entry.id, 1); assert.deepEqual(r.entry.items, ['p1_mis', 'p1_reply']);
assert.equal(op({id: 'a1', kind: 'set', g: 3, items: ['p1_mis'], v: false}).res, 'dup', 'resent op is ignored');
assert.ok(D.c['3:p1_mis']);
assert.equal(op({id: 'a2', kind: 'set', g: 3, items: ['p1_mis', 'p1_reply'], v: true}).res, 'same', 'second person pressing the same rule changes nothing');
assert.equal(D.lid, 1, 'and adds no log line');
r = op({id: 'a3', kind: 'set', g: 3, items: ['p1_reply'], v: false}, 2000); assert.equal(D.c['3:p1_reply'], undefined); assert.ok(D.c['3:p1_mis']);

// add: two people +1 at once both count
op({id: 'b1', kind: 'add', g: 1, item: 'stamp', d: 1}); op({id: 'b2', kind: 'add', g: 1, item: 'stamp', d: 1}, 1001); op({id: 'b3', kind: 'add', g: 1, item: 'stamp', d: -1}, 1002);
assert.equal(D.n['1:stamp'], 1);
assert.equal(op({id: 'b4', kind: 'add', g: 1, item: 'stamp', d: 5}).res, 'bad', 'only ±1');

// memo
r = op({id: 'm1', kind: 'memo', g: 2, text: '  부서장 이름 민지 '}); assert.equal(D.memo[2].text, '부서장 이름 민지');
const memoEntry = r.entry;
op({id: 'm2', kind: 'memo', g: 2, text: '봉투 하나 찢어짐'}); assert.equal(D.memo[2].text, '봉투 하나 찢어짐');

// undo restores the previous value and is itself logged; can't undo twice
const setEntry = {id: 1, kind: 'set', g: 3, items: ['p1_mis', 'p1_reply'], v: true, prev: [null, null], by: '본부 1', t: 1000};
r = op({id: 'u1', kind: 'undo', ref: 1}, 3000, setEntry);
assert.equal(r.res, 'ok'); assert.equal(D.c['3:p1_mis'], undefined); assert.equal(r.ref.undone, '본부 1');
assert.equal(r.entry.kind, 'undo'); assert.equal(r.entry.ref, 1);
assert.equal(op({id: 'u2', kind: 'undo', ref: 1}, 3001, r.ref).res, 'bad', 'already undone');
op({id: 'u3', kind: 'undo', ref: 9}, 3002, {id: 9, kind: 'add', g: 1, item: 'stamp', d: 1});
assert.equal(D.n['1:stamp'], 0, 'undo +1 = -1');
op({id: 'u4', kind: 'undo', ref: memoEntry.id}, 3003, memoEntry); assert.equal(D.memo[2], undefined, 'undo first memo = empty');

// validation at the boundary
for (const bad of [{kind: 'set', g: 0, items: ['x'], v: true}, {kind: 'set', g: 11, items: ['x'], v: true}, {kind: 'set', g: 1, items: ['<b>'], v: true},
  {kind: 'set', g: 1, items: [], v: true}, {kind: 'nope', g: 1}, {kind: 'add', g: 1, item: 'stamp', d: 1, by: ''}])
  assert.equal(applyOp(D, {id: 'v' + Math.random(), by: '본부 1', ...bad}, 1).res, 'bad', JSON.stringify(bad));
assert.equal(applyOp(D, {id: 'x', by: 'x'.repeat(30), kind: 'add', g: 1, item: 'stamp', d: 1}, 1).res, 'bad', 'long name');
for (const by of ['=HYPERLINK("x")', '+1', '-1', '@a', ' 본부'])
  assert.equal(applyOp(D, {id: 'f' + by, by, kind: 'add', g: 1, item: 'stamp', d: 1}, 1).res, 'bad', 'formula-like name ' + by);
assert.ok(D.ids.length <= 500);

// GROUPS secret: 10 letters, group n -> department letter (made-up order here; the real one is only in the secret)
assert.deepEqual(parseGroups('JIHGFEDCBA').slice(0, 3), [9, 8, 7]); assert.deepEqual(parseGroups(' abcdefghij ')[0], 0);
assert.deepEqual(parseGroups(undefined), Array(10).fill(null)); assert.deepEqual(parseGroups('XYZ'), Array(10).fill(null));
assert.ok(OWNER_ACTIONS.includes('reset') && !OWNER_ACTIONS.includes('stage') && !OWNER_ACTIONS.includes('unlock'));
console.log('desk ok');
