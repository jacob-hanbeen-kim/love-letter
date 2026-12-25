// 우편 투입 코너 + 📣 전체 소집: the same controls on admin (게임 진행) and desk (본부 데스크).
// The page passes its own fetch helper; state comes from the server (admin /admin/state or /desk/state) through update().
// Times use the server clock (now), so every window shows the same countdown.
window.HQ = function ({call, bar, names, say, after}) {
  const PRE = ['체크포인트 1 · 모든 부서는 체크포인트 구역으로 모여 주세요', '체크포인트 2 · 모든 부서는 체크포인트 구역으로 모여 주세요',
    '엔딩 · 모든 부서는 자리에 앉아 화면을 봐 주세요'];
  const CHECKPOINT = [0, 1]; // these presets offer to close the corner
  let st = null, skew = 0, armed = '', armT = 0, choice = -1;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const now = () => Date.now() + skew;
  const mmss = ms => { const s = Math.ceil(ms / 1000); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
  const tries = d => st.corner.deps[d].tries;
  const left = d => { const T = tries(d); return T.length ? Math.max(0, T[T.length - 1].t + st.cornerMs - now()) : 0; };
  const arm = k => { if (armed === k) { armed = ''; clearTimeout(armT); return true; }
    armed = k; clearTimeout(armT); armT = setTimeout(() => { armed = ''; draw(); if (!dlg.hidden) dialog(); }, 4000); draw(); return false; };

  async function act(body) {
    try {
      const r = await call('/admin/action', body), j = await r.json().catch(() => ({}));
      if (r.status === 401) return say('암호가 다릅니다');
      if (j.error === 'wait') say(names[body.d] + ' · 다음 시도까지 ' + mmss(j.left) + ' 남았습니다');
      else if (j.error === 'closed') say('투입 코너가 닫혀 있습니다');
      else if (j.error === 'none') say('취소할 시도가 없습니다');
      else if (!r.ok) throw 0;
      after(); return r.ok;
    } catch (e) { say('실패했습니다. 연결을 확인하고 다시 눌러 주세요'); }
  }

  // ---- top bar: summon, corner open/closed, board table on/off ----
  const css = document.createElement('style');
  css.textContent = `.hq-bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:0 0 10px}
.hq-bar button{min-height:44px}.hq-sum{background:#c0392b!important;color:#fff!important;border-color:#c0392b!important;font-size:17px;padding:0 18px}
.hq-on{background:#2e7d32!important;color:#fff!important;border-color:#2e7d32!important}.hq-off{background:#6d5a48!important;color:#fff!important}
.hq-live{flex-basis:100%;background:#c0392b;color:#fff;border-radius:10px;padding:8px 12px;font-weight:800;display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.hq-live span{flex:1}.hq-live button{background:#fff!important;color:#c0392b!important}
.hq-row{border-top:1px dashed #c9b48f;margin-top:6px;padding-top:6px;font-size:13px}
.hq-row .hq-h{display:flex;justify-content:space-between;gap:6px;align-items:center;flex-wrap:wrap}
.hq-ok{background:#2e7d32;color:#fff;border-radius:99px;padding:1px 8px;font-weight:800}.hq-wait{font:700 13px monospace}
.hq-btns{display:flex;gap:6px;margin-top:4px}.hq-btns button{flex:1;min-height:38px;font-size:13px;padding:0 6px}
.hq-btns button[disabled]{opacity:.4;cursor:not-allowed}.hq-btns .hq-undo{flex:0 0 auto}.hq-btns .armed{background:#c0392b!important;color:#fff!important}
#hq-dlg{position:fixed;inset:0;z-index:50;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:12px}
#hq-dlg>div{background:#f6ecd8;color:#2b1d14;border-radius:14px;padding:16px;max-width:520px;width:100%;display:flex;flex-direction:column;gap:8px}
#hq-dlg h3{margin:0;color:#c0392b}#hq-dlg .pre{text-align:left;padding:10px;min-height:48px;line-height:1.3;border:2px solid #c9b48f;background:#fff;color:#2b1d14}
#hq-dlg .pre.on{border-color:#c0392b;background:#fde4e1}#hq-dlg input{width:100%;min-height:44px;border:2px solid #c9b48f;border-radius:10px;padding:0 10px;background:#fff;color:#2b1d14}
#hq-dlg .go{background:#c0392b;color:#fff}#hq-dlg .go.armed{background:#7a1f15}#hq-dlg .row2{display:flex;gap:8px}#hq-dlg .row2 button{flex:1}`;
  document.head.append(css);
  const dlg = document.createElement('div'); dlg.id = 'hq-dlg'; dlg.hidden = true; document.body.append(dlg);

  function draw() {
    if (!st) return;
    const C = st.corner, s = st.summon;
    bar.innerHTML = '<button class="hq-sum" data-hq="open-dlg">📣 전체 소집</button>'
      + '<button data-hq="corner" class="' + (C.open ? 'hq-on' : 'hq-off') + '" aria-pressed="' + C.open + '">투입 코너 ' + (C.open ? '열림 · 누르면 닫기' : '닫힘 · 누르면 열기') + '</button>'
      + '<button data-hq="show" aria-pressed="' + C.show + '">조회판에 투입 코너 표시: ' + (C.show ? '켬' : '끔') + '</button>'
      + (s ? '<div class="hq-live">📣 소집 중 · <span>' + esc(s.msg) + ' <small data-hq-age></small></span><button data-hq="end">소집 끝내기</button></div>' : '');
    document.querySelectorAll('[data-hq-row]').forEach(el => { el.outerHTML = row(+el.dataset.hqRow, el.dataset.label); });
    tick();
  }
  const cd = d => { const l = left(d); return !st.corner.open ? '<span class="hq-wait">닫힘</span>' : l ? '<span class="hq-wait">다음 시도 ' + mmss(l) + '</span>' : '<span class="hq-ok">가능</span>'; };
  const off = d => !st.corner.open || left(d) > 0;
  // one department's corner line (put it inside a card); label overrides the department name
  function row(d, label) {
    const T = tries(d), ok = T.filter(x => x.ok).length, u = 'undo' + d;
    return '<div class="hq-row" data-hq-row="' + d + '"' + (label ? ' data-label="' + esc(label) + '"' : '') + '><div class="hq-h"><b>' + (label ? esc(label) + ' · ' : '') + '투입 코너</b><span>시도 ' + T.length + ' · 성공 ' + ok + '</span>'
      + '<span data-hq-cd="' + d + '">' + cd(d) + '</span></div><div class="hq-btns"><button data-hq="try" data-ok="1" data-d="' + d + '"' + (off(d) ? ' disabled' : '') + '>시도: 성공 +1</button><button data-hq="try" data-ok="0" data-d="' + d + '"' + (off(d) ? ' disabled' : '') + '>시도: 실패</button>'
      + '<button class="hq-undo' + (armed === u ? ' armed' : '') + '" data-hq="undo" data-d="' + d + '" title="마지막 시도 취소"' + (T.length ? '' : ' disabled') + '>' + (armed === u ? '한 번 더: 취소' : '↶') + '</button></div></div>';
  }
  // every second: countdowns, and buttons come back on when the 10 minutes are up
  function tick() {
    if (!st) return;
    document.querySelectorAll('[data-hq-cd]').forEach(el => { const d = +el.dataset.hqCd;
      el.innerHTML = cd(d); el.closest('.hq-row').querySelectorAll('[data-hq="try"]').forEach(b => { b.disabled = off(d); }); });
    const a = document.querySelector('[data-hq-age]');
    if (a && st.summon) a.textContent = '(' + mmss(Math.max(0, now() - st.summon.at)) + ' 전)';
  }
  setInterval(tick, 1000);

  function dialog() {
    const custom = choice === PRE.length;
    const typed = dlg.querySelector('input') ? dlg.querySelector('input').value : '';
    dlg.innerHTML = '<div role="dialog" aria-label="전체 소집"><h3>📣 전체 소집 · 문구 고르기</h3>'
      + PRE.map((p, i) => '<button class="pre' + (choice === i ? ' on' : '') + '" data-hq="pick" data-i="' + i + '">' + esc(p) + '</button>').join('')
      + '<button class="pre' + (custom ? ' on' : '') + '" data-hq="pick" data-i="' + PRE.length + '">직접 입력</button>'
      + (custom ? '<input maxlength="120" placeholder="소집 문구" value="' + esc(typed) + '">' : '')
      + '<div class="row2"><button data-hq="close">취소</button><button class="go' + (armed === 'summon' ? ' armed' : '') + '" data-hq="send"' + (choice < 0 ? ' disabled' : '') + '>'
      + (armed === 'summon' ? '한 번 더 누르면 소집' : '소집 보내기') + '</button></div></div>';
    if (custom) dlg.querySelector('input').focus();
  }

  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-hq]'); if (!b || b.disabled || !st) return;
    const k = b.dataset.hq, d = +b.dataset.d;
    if (k === 'open-dlg') { choice = -1; armed = ''; dlg.hidden = false; dialog(); }
    else if (k === 'close') { dlg.hidden = true; armed = ''; }
    else if (k === 'pick') { choice = +b.dataset.i; armed = ''; dialog(); }
    else if (k === 'send') {
      const msg = choice === PRE.length ? dlg.querySelector('input').value.trim() : PRE[choice];
      if (!msg) return say('소집 문구를 적어 주세요');
      if (!arm('summon')) return dialog(); // first tap arms, the second sends
      const closeToo = CHECKPOINT.includes(choice) && st.corner.open && confirm('체크포인트입니다. 투입 코너도 닫을까요?\n(다시 열기는 직접 눌러야 합니다)');
      dlg.hidden = true;
      if (await act({type: 'summon', msg}) && closeToo) act({type: 'corner_open', on: false});
    }
    else if (k === 'end') act({type: 'summon_end'});
    else if (k === 'corner') act({type: 'corner_open', on: !st.corner.open});
    else if (k === 'show') act({type: 'corner_show', on: !st.corner.show});
    else if (k === 'try') { b.disabled = true; act({type: 'corner_try', d, success: b.dataset.ok === '1'}); }
    else if (k === 'undo') { if (arm('undo' + d)) act({type: 'corner_undo', d}); }
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !dlg.hidden) { dlg.hidden = true; armed = ''; } });

  return {
    update(s) { if (!s || !s.corner) return; st = {corner: s.corner, cornerMs: s.cornerMs || 600e3, summon: s.summon || null}; if (s.now) skew = s.now - Date.now(); draw(); },
    row, // html for one department; draw() refreshes every [data-hq-row] already in the page
  };
};
