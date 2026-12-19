'use strict';
/**
 * renderer/drag.js — 계정 칸을 끌어서 자리 바꾸기.
 *   · 칸 머리(.col-head — 단추·이름 입력칸·요금제 꼬리표 제외)를 잡고 5px 넘게 움직이면 시작
 *   · 끄는 칸은 살짝 들리고(.col.lifting: 1.02배·--shadow-lift), 원래 자리엔 자리 표시(.slot)
 *   · 포인터가 다른 칸 위로 가면(왼쪽 절반 = 앞, 오른쪽 절반 = 뒤, 다른 줄이면 그 줄) 자리 표시가 옮겨 가고
 *     나머지 칸들은 FLIP으로 미끄러진다. 판 위·아래 끝에 가면 자동 스크롤.
 *   · 놓으면 끄는 칸이 자리로 날아가 살짝 반동하며 들어감 → api.setOrder(ids)
 *   · Esc = 취소(제자리로). 끄는 동안 새 상태가 와도 다시 그리기를 미룬다(app.js render).
 *   · 붙박이 칸(Higgsfield — data-pin)은 계정 차례와 따로 놓임: 끌면 놓일 줄 · 칸을 고르고(placeSlot · pinRowAt), 놓으면 그 자리를 설정에 기억
 *     (acctOpts[id].pinRow · pinCol). 다른 계정 칸을 끌 때 붙박이 칸의 자리는 바뀌지 않음. 자리 규칙은 layout.js boardPlace.
 *
 * 실리는 곳: index.html <script> 24개 가운데 10째(앞 layout.js · 뒤 panes.js)
 * 전역으로 내놓는 이름(함수): initDrag · onDragDown · startDrag · queueFrame · dragFrame · placeSlot · pinRowAt · nextCol · autoScrollLoop · finishDrag
 * 전역으로 내놓는 이름(값): drag · DRAG_START_PX · LIFT_SCALE · frameQueued
 * 조심할 것: 끄는 동안(drag.active · settling) 들어온 상태는 판 다시 그리기를 미뤄 둔다(app.js render) — 끝낼 때 flushPending으로 몰아 그림.
 */

const drag = { active: false, col: null, slot: null, base: null, offX: 0, offY: 0, px: 0, py: 0, startIds: null, raf: 0, settling: false };
const DRAG_START_PX = 5;
const LIFT_SCALE = 1.02;

/** 판에 끌기 시작 감지를 단다 (한 번만) */
function initDrag() {
  $('#board').addEventListener('pointerdown', onDragDown);
}

/** 칸 머리를 눌렀을 때(pointerdown) — 왼쪽 단추 · 머리 안(단추 · 입력 · 요금제 꼬리표 · 링크 제외) · 이름 고치는 중이 아닐 때만 시작. 포인터가 DRAG_START_PX 넘게 움직이면 startDrag(그 전은 그냥 누르기) */
function onDragDown(e) {
  if (e.button !== 0 || drag.active || drag.settling || editingId) return;
  const head = e.target.closest('.col-head');
  if (!head || e.target.closest('button, input, select, .plan, a')) return;
  const col = head.closest('.col');
  if (!col) return;
  const sx = e.clientX, sy = e.clientY, pid = e.pointerId;
  const move = (ev) => {
    if (ev.pointerId !== pid) return;
    if (!drag.active) {
      if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < DRAG_START_PX) return;
      startDrag(col, head, pid, sx, sy);
    }
    drag.px = ev.clientX; drag.py = ev.clientY;
    queueFrame();
  };
  const end = (ev, cancel) => {
    if (ev && ev.pointerId !== undefined && ev.pointerId !== pid) return;
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', cancelUp);
    if (drag.active) finishDrag(!!cancel);
  };
  const up = (ev) => end(ev, false);
  const cancelUp = (ev) => end(ev, true);
  drag.endNow = (cancel) => end(null, cancel);
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', cancelUp);
}

/** 끌기 시작: 칸을 판 흐름에서 띄우고 그 자리에 자리 표시를 둔다 */
function startDrag(col, head, pid, sx, sy) {
  closeMenu();
  const board = $('#board');
  const r = col.getBoundingClientRect();
  const slot = el('div', { class: 'slot', 'aria-hidden': 'true' });
  slot.style.minHeight = `${r.height}px`;
  if (col.dataset.span) slot.dataset.span = col.dataset.span;
  if (col.dataset.rows) slot.dataset.rows = col.dataset.rows;   // 여러 줄을 차지하는 칸이면 자리 표시도
  // 붙박이 칸(Higgsfield): 계정 차례는 그대로 두고 놓일 줄 · 칸만 옮김(placeSlot) — 자리 표시가 끄는 칸의 자리 값을 물려받음
  if (col.dataset.pin) { slot.dataset.pin = col.dataset.pin; slot.dataset.pinc = col.dataset.pinc || ''; slot.dataset.pinr = col.dataset.pinr || ''; }
  board.insertBefore(slot, col);
  Object.assign(col.style, {
    position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, margin: '0',
  });
  col.classList.add('lifting');
  document.body.classList.add('dragging');
  try { head.setPointerCapture(pid); } catch {}
  Object.assign(drag, {
    active: true, col, slot, base: { left: r.left, top: r.top }, offX: sx - r.left, offY: sy - r.top,
    px: sx, py: sy, startIds: $$('#board > .col').map(n => n.dataset.id), pinWant: null,
  });
  // 살짝 들기(크기·그림자) — translate는 포인터를 바로 따라가야 해서 scale만 부드럽게
  col.animate([{ scale: '1' }, { scale: String(LIFT_SCALE) }], { duration: 160, easing: EASE_OUT, fill: 'forwards' }).id = 'lift';
  updateGrid(false);
  autoScrollLoop();
}

let frameQueued = false;
/** 끄는 동안 포인터가 움직일 때마다 그리지 않고, 한 프레임(rAF)에 한 번만 dragFrame을 부르게 예약 */
function queueFrame() {
  if (frameQueued) return;
  frameQueued = true;
  requestAnimationFrame(() => { frameQueued = false; if (drag.active) dragFrame(); });
}

/** 한 프레임: 끄는 칸을 포인터에 붙이고, 들어갈 자리를 다시 고른다 */
function dragFrame() {
  const { col, base } = drag;
  col.style.translate = `${drag.px - drag.offX - base.left}px ${drag.py - drag.offY - base.top}px`;
  placeSlot();
}

/**
 * 포인터 아래 들어갈 자리 고르기.
 *   칸 위치는 offsetLeft/Top(움직이는 중인 FLIP 변형을 뺀 진짜 자리)으로 견준다 → 떨림 없음.
 *   줄: 포인터 높이에 있는 줄(위·아래 밖이면 첫·끝 줄). 그 줄에서 가운데가 포인터보다 오른쪽인 첫 칸 앞.
 */
function placeSlot() {
  const board = $('#board');
  const br = board.getBoundingClientRect();
  const bx = drag.px - br.left, by = drag.py - br.top;
  const items = $$('#board > .col').filter(n => n !== drag.col);
  // 붙박이 칸(Higgsfield)을 끄는 중: 계정 차례는 그대로 두고, 놓일 줄 · 칸만 고름(12-16 05:30 — 아무 줄에나. 전에는 맨 윗줄에서 가로로만).
  //   칸: 끄는 칸의 왼쪽 끝이 가장 가까운 칸 금으로. 오른쪽 끝에 닿으면 '오른쪽 끝'(빈 값 — 한 줄 칸 수가 바뀌어도 끝에 붙음)
  //   줄: 끄는 칸의 위 끝이 가장 가까운 줄 금으로(pinRowAt). 맨 윗줄이면 빈 값(기본 자리)
  //   자리 표시가 그 자리로 옮겨 가 놓일 곳을 미리 보여 줌. 바란 줄에 놓을 수 없으면(빈 줄이 생김) boardPlace가 위로 당겨 보여 줌
  if (drag.col.dataset.pin === '1') {
    const n = Math.max(1, gridN), s = Math.min(spanOf(drag.slot), n);
    const pitch = (board.clientWidth + GRID.GAP) / n;
    const c = Math.max(0, Math.min(n - s, Math.round((drag.px - drag.offX - br.left) / pitch)));
    const vc = c >= n - s ? '' : String(c);
    const r = pinRowAt(drag.py - drag.offY - br.top);
    const vr = r > 0 ? String(r) : '';
    const key = `${vr}|${vc}`;
    if (drag.pinWant === key) return;   // 바라는 자리가 그대로면 다시 놓지 않음(실제 자리는 당겨졌을 수 있어 자리 표시의 값과 견주지 않음)
    drag.pinWant = key;
    const snap = flipCapture([...items, drag.slot]);
    drag.slot.dataset.pinc = vc; drag.slot.dataset.pinr = vr;
    applyBoardPlace();
    flipPlay(snap, 280);
    return;
  }
  if (!items.length) return;
  // 줄 묶기 (자리 표시도 줄 높이 계산에 넣는다)
  const all = [...items, drag.slot];
  const rows = new Map();
  for (const n of all) {
    const t = n.offsetTop;
    const row = rows.get(t) || { top: t, bottom: t, items: [] };
    row.bottom = Math.max(row.bottom, t + n.offsetHeight);
    if (n !== drag.slot && n.dataset.pin !== '1') row.items.push(n);   // 붙박이 칸(오른쪽 끝)은 들어갈 자리를 고르는 데서 뺌 — 나머지끼리만 차례가 바뀜
    rows.set(t, row);
  }
  const list = [...rows.values()].sort((a, b) => a.top - b.top);
  let row = list.find(r => by >= r.top && by < r.bottom + GRID.GAP);
  if (!row) row = by < list[0].top ? list[0] : list[list.length - 1];
  let before = null;
  if (row.items.length) {
    before = row.items.find(n => n.offsetLeft + n.offsetWidth / 2 > bx) || null;
    if (!before) {   // 줄 끝 → 그 줄 마지막 칸 다음(= 다음 칸 앞)
      const last = row.items[row.items.length - 1];
      const idx = items.indexOf(last);
      before = items[idx + 1] || null;
    }
  } else {
    // 자리 표시만 있는 줄(끝 줄에 혼자) → 그대로
    return;
  }
  // 이미 그 자리면 그대로
  const next = nextCol(drag.slot);
  if (next === before) return;
  const snap = flipCapture([...items, drag.slot]);
  if (before) board.insertBefore(drag.slot, before);
  else board.append(drag.slot);
  applyBoardPlace();   // 차례가 바뀌었으니 자리를 다시 줌(자리는 칸마다 직접 정함 — layout.js boardPlace)
  flipPlay(snap, 280);
}

/**
 * 붙박이 칸을 끄는 중: 판 위에서의 높이 y(끄는 칸의 위 끝)가 가장 가까운 줄(0부터).
 *   줄 금은 '다른 칸들'의 높이로 셈 — 자리 표시는 끄는 칸만큼 커서(보통 두 줄 높이) 그것이 놓인 줄이 길어지는데, 그것까지 넣어 세면
 *   한 줄 내릴 때마다 아래 줄 금이 따라 내려가 자리가 한 번에 여러 줄씩 튐. 다른 칸이 시작하지 않는 줄(긴 칸의 둘째 줄뿐인 줄)은 높이 0으로 침.
 *   고를 수 있는 줄은 다른 칸이 있는 마지막 줄의 바로 아래(맨 아래에 따로 놓기)까지.
 */
function pinRowAt(y) {
  const heights = [];
  for (const x of boardPlace().cells) if (x.it !== drag.slot) heights[x.r] = Math.max(heights[x.r] || 0, x.it.offsetHeight);
  let top = 0, best = 0, bestD = Infinity;
  for (let r = 0; r <= heights.length; r++) {
    const d = Math.abs(y - top);
    if (d < bestD) { bestD = d; best = r; }
    top += heights[r] ? heights[r] + GRID.GAP : 0;
  }
  return best;
}

/** 자리 표시 다음에 오는 (끄는 칸이 아닌) 계정 칸 */
function nextCol(n) {
  let x = n.nextElementSibling;
  while (x && (x === drag.col || !x.classList.contains('col'))) x = x.nextElementSibling;
  return x;
}

/** 판 위·아래 끝 가까이 있으면 자동 스크롤 (가까울수록 빠르게) */
function autoScrollLoop() {
  cancelAnimationFrame(drag.raf);
  const step = () => {
    if (!drag.active) return;
    const sc = $('#hub-scroll');
    const r = sc.getBoundingClientRect();
    const EDGE = 48;
    let v = 0;
    if (drag.py < r.top + EDGE) v = -Math.ceil((r.top + EDGE - drag.py) * 0.3);
    else if (drag.py > r.bottom - EDGE) v = Math.ceil((drag.py - (r.bottom - EDGE)) * 0.3);
    if (v) {
      const before = sc.scrollTop;
      sc.scrollTop = before + Math.max(-24, Math.min(24, v));
      if (sc.scrollTop !== before) placeSlot();
    }
    drag.raf = requestAnimationFrame(step);
  };
  drag.raf = requestAnimationFrame(step);
}

/**
 * 끝내기: cancel이면 처음 자리로 자리 표시를 돌려 놓고, 끄는 칸을 자리 표시로 날려 보낸다.
 *   반동은 '살짝' — 날아가는 거리의 4%, 많아야 6px만 넘쳤다가 돌아온다.
 */
function finishDrag(cancel) {
  cancelAnimationFrame(drag.raf);
  const board = $('#board');
  const { col, slot, base } = drag;
  drag.active = false;
  drag.settling = true;
  if (cancel && col.dataset.pin === '1') {
    // 붙박이 칸: 취소하면 자리 표시를 끌기 전의 줄 · 칸으로 되돌림(전에는 Esc로 취소해도 옮긴 자리가 저장됐음)
    if ((slot.dataset.pinc || '') !== (col.dataset.pinc || '') || (slot.dataset.pinr || '') !== (col.dataset.pinr || '')) {
      const snap = flipCapture([...$$('#board > .col').filter(n => n !== col), slot]);
      slot.dataset.pinc = col.dataset.pinc || ''; slot.dataset.pinr = col.dataset.pinr || '';
      applyBoardPlace();
      flipPlay(snap, 280);
    }
  } else if (cancel) {
    const items = $$('#board > .col').filter(n => n !== col);
    const startIdx = drag.startIds.indexOf(col.dataset.id);
    const others = drag.startIds.filter(id => id !== col.dataset.id);
    const beforeId = others[startIdx];
    const before = beforeId ? items.find(n => n.dataset.id === beforeId) : null;
    if (nextCol(slot) !== before) {
      const snap = flipCapture([...items, slot]);
      if (before) board.insertBefore(slot, before); else board.append(slot);
      applyBoardPlace();
      flipPlay(snap, 280);
    }
  }
  const cur = col.getBoundingClientRect();     // 지금 보이는 자리(1.02배 포함)
  const sr = slot.getBoundingClientRect();
  const fromX = parseFloat((col.style.translate || '0px 0px').split(' ')[0]) || 0;
  const fromY = parseFloat((col.style.translate || '0px 0px').split(' ')[1]) || 0;
  const toX = sr.left - base.left, toY = sr.top - base.top;
  const dist = Math.hypot(toX - fromX, toY - fromY);
  const ov = Math.min(6, dist * 0.04);
  const ux = dist ? (toX - fromX) / dist : 0, uy = dist ? (toY - fromY) / dist : 0;
  for (const a of col.getAnimations()) if (a.id === 'lift') { a.commitStyles?.(); a.cancel(); }
  const fromH = parseFloat(col.style.height) || cur.height;
  const fromW = parseFloat(col.style.width) || cur.width / LIFT_SCALE;
  let finished = false;
  const done = () => {
    if (finished) return;
    finished = true;
    col.getAnimations().forEach(a => a.cancel());
    // 붙박이 칸: 놓은 자리를 칸에 옮겨 적고 저장(칸마다 — acctOpts[id].pinRow · pinCol. 맨 윗줄 · 오른쪽 끝이면 지움 = 기본 자리).
    //   줄은 실제로 놓인 줄을 적음 — 바란 줄이 위로 당겨졌으면(빈 줄이 생겨서) 당겨진 줄. 안 그러면 나중에 계정이 늘 때 보지 못한 자리로 내려감
    if (col.dataset.pin === '1') {
      const at = boardPlace().cells.find((x) => x.it === slot);
      const pr = at && at.r > 0 ? String(at.r) : '', pc = slot.dataset.pinc || '';
      if (pc !== (col.dataset.pinc || '') || pr !== (col.dataset.pinr || '')) {
        col.dataset.pinc = pc; col.dataset.pinr = pr;
        saveAcctOpt(col.dataset.id, { pinCol: pc === '' ? null : Number(pc), pinRow: pr === '' ? null : Number(pr) });
      }
    }
    slot.replaceWith(col);
    for (const k of ['position', 'left', 'top', 'width', 'height', 'margin', 'translate', 'scale']) col.style.removeProperty(k);
    col.classList.remove('lifting');
    document.body.classList.remove('dragging');
    drag.settling = false;
    drag.col = drag.slot = null;
    const ids = $$('#board > .col').map(n => n.dataset.id);
    const changed = ids.join('|') !== drag.startIds.join('|');
    updateGrid(false);
    if (changed) {
      // 화면 상태도 새 차례로 맞춰 둔다(곧 main이 같은 차례로 보내 줌)
      // 숨긴 칸은 제자리에 두고, 보이는 칸이 있던 자리들에 새 차례를 차례로 채운다
      let full = ids;
      if (state) {
        const q = ids.slice();
        full = state.accounts.map(a => (a.hidden ? a.id : (q.shift() ?? a.id)));
        state.accounts.sort((a, b) => full.indexOf(a.id) - full.indexOf(b.id));
      }
      api.setOrder(full);
    }
    flushPending();
  };
  if (reduceMotion.matches) { done(); return; }
  const anim = col.animate([
    { translate: `${fromX}px ${fromY}px`, scale: String(LIFT_SCALE), height: `${fromH}px`, width: `${fromW}px`, easing: 'cubic-bezier(.25,.75,.35,1)' },
    { translate: `${toX + ux * ov}px ${toY + uy * ov}px`, scale: '1', height: `${sr.height}px`, width: `${sr.width}px`, offset: 0.68, easing: 'cubic-bezier(.45,0,.4,1)' },
    { translate: `${toX}px ${toY}px`, scale: '1', height: `${sr.height}px`, width: `${sr.width}px` },
  ], { duration: 390, fill: 'forwards' });
  anim.onfinish = done;
  anim.oncancel = done;
}

// Esc = 끌기 취소 / 창 밖으로(방 화면 위로) 나가면 그 자리에 놓기
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && drag.active) { e.preventDefault(); drag.endNow?.(true); } }, true);
window.addEventListener('blur', () => { if (drag.active) drag.endNow?.(false); });
document.documentElement.addEventListener('mouseleave', () => { if (drag.active) drag.endNow?.(false); });
