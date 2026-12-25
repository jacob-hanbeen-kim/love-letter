export const TOK = ['485z7', 'dcvnd', '65h4j', 'qj7dy', 'hx7kp', 'hwup5', '3djyg', 'qm3rr', 'fcstd', 's5nta'];
export const NOTICES = [ // [stage, departments at or past it, message]
  [1, 3, '결재를 받은 부서는 국장이 준 쪽지를 버리지 마세요. 대장에 쓸 곳이 있습니다.'],
  [1, 6, '분류대의 우표 중 좌우가 뒤집힌 것은 가짜입니다.'],
  [2, 2, '엽서는 번지 다음에 소인 날짜 순서입니다. 윗부분 띠만 보이게 겹쳐 보세요.'],
  [2, 5, '"이사 감" 도장이 찍힌 편지는 적힌 새 주소로 다시 보내야 합니다.'],
  [3, 3, '사서함 안의 마지막 기록은 대장의 날짜와 칸을 따라가면 읽힙니다.'],
  [3, 8, '아직 배달 중인 부서가 있습니다. 끝난 부서는 주변을 도와주세요.']];

export const fresh = () => ({
  deps: TOK.map(() => ({taps: 0, tele: false, fails: 0, delivered: false, stage: 0,
    stageTime: [null, null, null, null], unlockSeq: 0, skipSeq: 0, hint: null, hintSeq: 0, resetSeq: 0, skipWait: false, lastSeen: null})),
  notes: [], nid: 0, shown: [], fin: false, epoch: 0, startAt: null, vc: {seq: 0, cmd: ''},
  corner: freshCorner(), summon: null, sid: 0});

// 우편 투입 코너: each department may try once per CORNER_MS (server clock); tries are kept so the last one can be undone
export const CORNER_MS = 10 * 60e3;
const freshCorner = () => ({open: true, show: false, deps: TOK.map(() => ({tries: []}))});
const lastTry = S => S.corner.deps.map(c => c.tries.length ? c.tries[c.tries.length - 1].t : null);

// notices are kept as a history ({id, t, msg}, oldest first); state saved before that only had `msg`
export function upgrade(S) {
  if (!Array.isArray(S.notes)) S.notes = [];
  if (!Number.isInteger(S.nid)) S.nid = 0;
  delete S.msg;
  if (!Number.isInteger(S.epoch)) S.epoch = 0;
  if (S.startAt === undefined) S.startAt = null;
  if (!S.vc) S.vc = {seq: 0, cmd: ''};
  if (!S.corner) S.corner = freshCorner();
  if (S.summon === undefined) S.summon = null;
  if (!Number.isInteger(S.sid)) S.sid = 0;
  for (const d of S.deps) { if (!Number.isInteger(d.skipSeq)) d.skipSeq = 0; if (d.hint === undefined) d.hint = null; if (!Number.isInteger(d.hintSeq)) d.hintSeq = 0; if (!Number.isInteger(d.resetSeq)) d.resetSeq = 0; }
  return S;
}

const addNote = (S, msg, now) => S.notes.push({id: ++S.nid, t: now, msg});

const allDone = S => S.deps.every(d => d.stage >= 3);

function setStage(S, d, v, now) {
  const was = allDone(S), D = S.deps[d];
  D.stage = Math.max(0, Math.min(3, v));
  if (D.stage > 0 && !D.stageTime[D.stage]) D.stageTime[D.stage] = now;
  NOTICES.forEach(([s, c, m], k) => {
    if (!S.shown.includes(k) && S.deps.filter(x => x.stage >= s).length >= c) { S.shown.push(k); addNote(S, m, now); }
  });
  if (!was && allDone(S)) S.fin = true; // only on the transition, so staff can close the ending
}

export function report(S, b, now) {
  const d = TOK.indexOf(b && b.tok);
  if (d < 0) return {error: 'tok'};
  const D = S.deps[d];
  D.lastSeen = now;
  if (b.ep != null && b.ep !== S.epoch) return {epoch: S.epoch}; // phone predates a full reset: it wipes itself, its data is dropped
  // a phone that hasn't applied the latest department reset still holds old progress: ignore it until it does
  if ((Number(b.rs) || 0) >= D.resetSeq) {
    D.taps = Math.max(D.taps, Math.min(Number(b.taps) || 0, 1e6));
    D.tele = D.tele || !!b.tele;
    D.fails = Math.max(0, Math.min(Number(b.fails) || 0, 99));
    if (D.taps >= 2500) D.skipWait = false;
    if (b.delivered && !D.delivered) { D.delivered = true; if (D.stage < 2) setStage(S, d, 2, now); }
  }
  return {unlockSeq: D.unlockSeq, skipSeq: D.skipSeq, hint: D.hint, hintSeq: D.hintSeq, resetSeq: D.resetSeq, epoch: S.epoch, summon: S.summon, now};
}

// public, from the board's start button: sets the game timer once, never moves a running one
export function start(S, b, now) {
  if (S.startAt) return {startAt: S.startAt};
  const t = Number(b && b.t); // when it was pressed (board briefly offline); unauthenticated, so at most 15 min back
  S.startAt = t > 0 && t <= now && t >= now - 15 * 60e3 ? t : now;
  return {startAt: S.startAt};
}

const VCMD = ['intro', 'outro', 'pause', 'play', 'again', 'stop'];
const okDep = d => Number.isInteger(d) && d >= 0 && d < TOK.length;

// opts.answers: the 10 answer strings from the ANSWERS Worker secret (never in the repo or pages)
export function action(S, b, now, opts = {}) {
  switch (b && b.type) {
    case 'stage':
      if (!okDep(b.d) || !Number.isInteger(b.v)) return {error: 'bad'};
      setStage(S, b.d, b.v, now); break;
    case 'unlock':
      if (!okDep(b.d)) return {error: 'bad'};
      S.deps[b.d].unlockSeq++; S.deps[b.d].fails = 0; break;
    case 'skip':
      if (!okDep(b.d)) return {error: 'bad'};
      S.deps[b.d].skipSeq++; S.deps[b.d].skipWait = true; break;
    case 'reveal': {
      if (!okDep(b.d)) return {error: 'bad'};
      const a = Array.isArray(opts.answers) ? opts.answers[b.d] : null;
      if (typeof a !== 'string' || !a) return {error: 'noanswers'};
      S.deps[b.d].hint = a; S.deps[b.d].hintSeq++; break;
    }
    case 'notice': {
      const m = String(b.msg || '').trim().slice(0, 200);
      if (!m) return {error: 'empty'};
      addNote(S, m, now); break;
    }
    case 'delnote':
      if (!Number.isInteger(b.id)) return {error: 'bad'};
      S.notes = S.notes.filter(n => n.id !== b.id); break;
    case 'fin': S.fin = !!b.on; break;
    case 'resetdep': { // phone progress only; staff stages 1 and 3 stay (stage 2 came from the phone)
      if (!okDep(b.d)) return {error: 'bad'};
      const D = S.deps[b.d];
      Object.assign(D, {taps: 0, tele: false, fails: 0, delivered: false, hint: null, skipWait: false, resetSeq: D.resetSeq + 1});
      if (D.stage === 2) { D.stage = 1; D.stageTime[2] = null; }
      break;
    }
    case 'video': if (!VCMD.includes(b.cmd)) return {error: 'cmd'}; S.vc = {seq: S.vc.seq + 1, cmd: b.cmd}; break; // board runs it on its next poll
    case 'corner_try': { // returns stamp: +1 so the desk's 우표 장부 records the stamp handed over
      if (!okDep(b.d)) return {error: 'bad'};
      if (!S.corner.open) return {error: 'closed'};
      const T = S.corner.deps[b.d].tries, last = lastTry(S)[b.d], ms = opts.cornerMs || CORNER_MS;
      if (last && now - last < ms) return {error: 'wait', left: last + ms - now};
      T.push({t: now, ok: !!b.success}); if (T.length > 50) T.shift();
      return {ok: true, stamp: b.success ? 1 : 0};
    }
    case 'corner_undo': { // a mistaken tap: the department may try again right away (unless an earlier try is still recent)
      if (!okDep(b.d)) return {error: 'bad'};
      const x = S.corner.deps[b.d].tries.pop();
      if (!x) return {error: 'none'};
      return {ok: true, stamp: x.ok ? -1 : 0};
    }
    case 'corner_open': S.corner.open = !!b.on; break;
    case 'corner_show': S.corner.show = !!b.on; break; // the board's small corner table
    case 'summon': {
      const m = String(b.msg || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 120);
      if (!m) return {error: 'empty'};
      S.summon = {id: ++S.sid, msg: m, at: now}; break;
    }
    case 'summon_end': S.summon = null; break;
    case 'timer': S.startAt = now; break; // HQ: 진행 시간 restarts from 00:00
    case 'reset': { const epoch = (S.epoch || 0) + 1, sid = S.sid; Object.assign(S, fresh(), {epoch, sid}); break; } // epoch tells the board to clear its timer
    default: return {error: 'type'};
  }
  return {ok: true};
}

export const board = S => ({stages: S.deps.map(d => d.stage), stageTimes: S.deps.map(d => d.stageTime), notes: S.notes, fin: S.fin, epoch: S.epoch, startAt: S.startAt, vc: S.vc,
  corner: {open: S.corner.open, show: S.corner.show, last: lastTry(S)}, summon: S.summon});

// answer key: KEY_1, KEY_2, ... each one JSON section {t, h, r}; consecutive parts with the same title are one section split for size
export const keySections = env => Object.keys(env).filter(k => /^KEY_\d+$/.test(k)).sort((a, b) => a.slice(4) - b.slice(4))
  .flatMap(k => { try { return [JSON.parse(env[k])]; } catch { return []; } })
  .reduce((out, s) => { const p = out[out.length - 1];
    if (p && s && p.t === s.t && Array.isArray(p.r) && Array.isArray(s.r)) p.r = p.r.concat(s.r); else out.push(s); return out; }, []);
