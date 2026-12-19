'use strict';
/**
 * renderer/widget-resize.js — 위젯 크기 손잡이들: 크기 · 투명도 막대(miniBar · sizeBars) · 가장자리 손잡이(가로·세로 따로 — resizeHandles ·
 *   rzMove · rzEnd) · 설정 열기 단추(settingsBtn) · 목록·하나의 면 아래 막대 자리와 넘기기 화살표(panelExtras · placeUnder).
 * 실리는 곳: widget.html <script> 14개 가운데 13째(앞 widget-live.js · 뒤 widget-input.js)
 * 전역으로 내놓는 이름(함수): showBar · applyBar · sbMove · sbEnd · miniBar · resizeHandles · placeCharHandles · boxWithout · rzMove · rzEnd · settingsBtn
 *   panelExtras · placeUnder
 * 전역으로 내놓는 이름(값): clampN · BARS · barNow · scaleNow · sbDrag · sizeBars · RZ_CURSOR · RZ_TIP · rzDrag · GEAR_ICON · UNDER_GAP · UNDER_H · hasUnder
 * 조심할 것: 끄는 중 상태(sbDrag · rzDrag)는 막대 요소가 아니라 문서(html)에 붙든다 — 끄는 동안 다시 그려져도 끌기가 끊기지 않게.
 *   실제 마우스로는 보지 못함(리눅스 시험은 포인터 사건을 만들어 넣어 봄).
 */

// ─────────────────────────────────────────────────────────────
// 크기 막대 — 위젯 밑에 '크기 [──●──] 100%' (12-12 19:08)
//   캐릭터: 메뉴 줄 두 번째 줄 · 목록·하나: 마우스를 올리면 면 아래쪽에 뜸
//   끄는 동안: 막대가 손가락 밑에 머물도록 main이 몸의 '아래 가운데'를 붙들고(widget:resize start) 크기만 바꿈 · 놓으면 저장
//   값은 막대 위 마우스의 '화면 좌표' 이동으로 셈(창이 커지며 막대가 움직여도 값이 튀지 않게)
//   (19:17 모서리 손잡이는 뺌 — 둘이면 헷갈림)
// ─────────────────────────────────────────────────────────────
// 막대 둘: 크기(캐릭터 40·그 밖 60 ~ 180%) · 투명도(0~70%) — 12-12 22:26
const clampN = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
const BARS = {
  // 하한: 캐릭터는 40%까지(12-12 23:25 — 화면 칸 글씨는 그대로, 덜 중요한 줄부터 뺌),
  //       목록·하나는 면 전체가 작아져 글씨도 같이 작아지므로 60% 그대로
  size: {
    label: T('크기'), key: 'widgetScale', get min() { return document.documentElement.classList.contains('is-char') ? 0.4 : 0.6; }, max: 1.8, step: 0.01, def: 1,
    aria: T('위젯 크기'), tip: T('끌어서 전체 크기 바꾸기 (두 번 누르면 화면에 맞춤). 가로·세로만 바꾸려면 가장자리를 끌어 조절하세요'),
  },
  op: { label: T('투명도'), key: 'widgetOpacity', min: 0, max: 0.7, step: 0.05, def: 0, aria: T('위젯 투명도'), tip: T('끌어서 투명도 바꾸기 (0%면 안 비침 · 두 번 누르면 0%)') },
};
const barNow = (kind) => clampN(wstate?.settings?.[BARS[kind].key], BARS[kind].min, BARS[kind].max, BARS[kind].def);
const scaleNow = () => barNow('size');
/** 보이는 막대 모두에 값 그리기(다시 그리면 막대가 새로 생기므로 문서에서 찾아 고침) */
function showBar(kind, v, bars = document.querySelectorAll(`.w-sizebar[data-kind="${kind}"]`)) {
  const B = BARS[kind], t = (v - B.min) / (B.max - B.min);
  for (const bar of bars) {
    bar.querySelector('.sb-fill')?.style.setProperty('width', `${t * 100}%`);
    bar.querySelector('.sb-knob')?.style.setProperty('left', `${t * 100}%`);
    const val = bar.querySelector('.sb-val'); if (val) val.textContent = `${Math.round(v * 100)}%`;
    bar.querySelector('.sb-track')?.setAttribute('aria-valuenow', String(Math.round(v * 100)));
  }
}
/** 값 넣기(화면에만) — 크기는 다시 그려 창 크기를 바꾸고, 투명도는 색만 바꿈 */
function applyBar(kind, v) {
  const B = BARS[kind];
  v = Math.round(clampN(v, B.min, B.max, B.def) / B.step) * B.step;
  v = Math.round(v * 100) / 100;
  if (wstate?.settings) wstate.settings[B.key] = v;
  if (lastSt) lastSt[B.key] = v;
  showBar(kind, v);
  if (kind === 'op') applyWidgetTheme(wstate?.settings || {});
  return v;
}
// 끄는 중 상태 — 막대 요소가 아니라 문서(html)에 붙듦: 끄는 동안 다시 그려져 막대가 바뀌어도 끌기가 끊기지 않게
let sbDrag = null;
/** 크기·투명도 막대 끌기 중(pointermove) — 움직인 만큼 값을 바꿔 막대에 바로 보임(applyBar). 크기 막대는 한 틀에 한 번만 다시 그림(rAF) · 값이 같으면 무시 */
function sbMove(e) {
  if (!sbDrag || e.pointerId !== sbDrag.id) return;
  const v = applyBar(sbDrag.kind, sbDrag.v0 + (e.screenX - sbDrag.x) * sbDrag.per);
  if (v === sbDrag.v) return;
  sbDrag.v = v;
  if (sbDrag.kind === 'size' && !sbDrag.raf) sbDrag.raf = requestAnimationFrame(() => { if (sbDrag) sbDrag.raf = 0; lastSize = ''; render(); showBar('size', scaleNow()); });
}
/** 막대 끌기 끝 — 이벤트 · 포인터 잡기를 풀고 값을 설정에 저장(api.setSettings). 크기를 손으로 정하면 widgetScaleAuto를 끄고 main에 크기 끝(widgetResize 'end')을 알림 */
function sbEnd(e) {
  if (!sbDrag || (e && e.pointerId !== undefined && e.pointerId !== sbDrag.id)) return;
  const root = document.documentElement, { v, id, kind } = sbDrag;
  sbDrag = null;
  root.removeEventListener('pointermove', sbMove);
  root.removeEventListener('pointerup', sbEnd);
  root.removeEventListener('pointercancel', sbEnd);
  root.removeEventListener('lostpointercapture', sbEnd);
  try { root.releasePointerCapture(id); } catch {}
  root.classList.remove('resizing', 'op-preview');
  // 크기를 손으로 정하면 '화면에 맞춰 자동'은 끔(설정 › 위젯 '위젯 자리·크기 처음으로'로 다시 자동)
  if (v != null) api.setSettings?.(kind === 'size' ? { [BARS[kind].key]: v, widgetScaleAuto: false } : { [BARS[kind].key]: v });
  if (kind === 'size') { api.widgetResize?.('end'); lastSize = ''; render(); }
}
/** 위젯 아래 막대 하나(kind = BARS의 한 종류 — 크기 · 투명도)를 지음 — 끌어서 값을 바꾸고 commit이 설정에 저장. 크기 막대는 저장하면서 '화면에 맞춰 자동'(widgetScaleAuto)을 끔 */
function miniBar(kind) {
  const B = BARS[kind];
  const track = el('span', {
    class: 'sb-track', role: 'slider', tabindex: '0', 'aria-label': B.aria, 'aria-valuemin': String(B.min * 100), 'aria-valuemax': String(B.max * 100),
  }, [el('i', { class: 'sb-fill' }), el('i', { class: 'sb-knob' })]);
  const bar = el('div', { class: 'w-sizebar', 'data-kind': kind, title: B.tip }, [el('span', { class: 'sb-k', text: B.label }), track, el('span', { class: 'sb-val' })]);
  const commit = (v) => {
    const nv = applyBar(kind, v);
    api.setSettings?.(kind === 'size' ? { [B.key]: nv, widgetScaleAuto: false } : { [B.key]: nv });
    if (kind === 'size') { lastSize = ''; render(); }
  };
  track.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || sbDrag) return;
    e.preventDefault(); e.stopPropagation();
    const root = document.documentElement;
    // 막대 폭 = 값 전체. 누른 자리로 뛰지 않고 지금 값에서 끈 만큼만
    sbDrag = { kind, id: e.pointerId, x: e.screenX, v0: barNow(kind), per: (B.max - B.min) / Math.max(60, track.getBoundingClientRect().width), v: null, raf: 0 };
    try { root.setPointerCapture(e.pointerId); } catch {}
    root.addEventListener('pointermove', sbMove);
    root.addEventListener('pointerup', sbEnd);
    root.addEventListener('pointercancel', sbEnd);
    root.addEventListener('lostpointercapture', sbEnd);
    if (kind === 'size') { root.classList.add('resizing'); api.widgetResize?.('start', 'bottom'); }   // main: 몸의 아래 가운데를 붙듦 → 막대가 손 밑에 머묾
    else root.classList.add('op-preview');   // 끄는 동안엔 '마우스를 올리면 진해짐'을 잠깐 꺼서 바뀌는 투명도가 그대로 보이게
  });
  track.addEventListener('keydown', (e) => {   // 키보드: ← → 5%씩
    const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 0.05 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -0.05 : 0;
    if (!d) return;
    e.preventDefault(); commit(barNow(kind) + d);
  });
  // 두 번 누르면 처음 값으로 — 크기는 '화면에 맞춰 자동'으로 돌아감(main이 맞춘 크기를 다시 보내 줌)
  //   (12-16: 가로·세로를 따로 정해 둔 것도 이 모양은 처음으로 — '화면에 맞춘 크기'가 원래 비율까지 뜻하게)
  bar.addEventListener('dblclick', (e) => { e.stopPropagation(); if (kind === 'size') api.setSettings?.({ widgetScaleAuto: true, widgetBox: boxWithout(currentStyle()) }); else commit(B.def); });
  bar.addEventListener('pointerdown', (e) => e.stopPropagation());   // 막대 둘레를 눌러도 창이 끌리지 않게
  showBar(kind, barNow(kind), [bar]);
  return bar;
}
/** 위젯 밑 막대 둘(크기·투명도) */
const sizeBars = () => [miniBar('size'), miniBar('op')];

// ─────────────────────────────────────────────────────────────
// 가장자리 손잡이 — 가로·세로 따로 (12-16 00:33 · 01:04)
//   왜 이 방식인가: 크기 막대는 이미 '전체를 같은 비율로'(글자 크기까지)를 맡고 있음. 가로·세로를 따로 바꾸는 것은
//   보통 창처럼 가장자리를 잡아 끄는 것이 가장 익숙함 → 변 = 그 축만, 모서리 = 둘 다(비율 매이지 않음).
//   손잡이는 보이지 않는 얇은 띠(변 6px · 모서리 14px) — 마우스를 올리면 커서가 바뀌고 모서리에 작은 표시.
//   면 모양(목록·띠·하나): 면 가장자리 · 캐릭터: 보이는 몸 가장자리(투명 여백 말고).
//   끄는 동안: main이 반대쪽 모서리를 붙들고(widget:resize start + 방향), 화면은 새 크기로 다시 그려 알림(reportSize).
//   끈 값은 화면 좌표(screenX·Y)로 셈 — 창이 커지며 손잡이가 움직여도 값이 튀지 않게(크기 막대와 같은 방법).
//   두 번 누르면 그 모양만 처음 크기로(widgetBox에서 뺌).
//   실제 마우스로는 보지 못함(리눅스 시험은 포인터 사건을 만들어 넣어 봄).
// ─────────────────────────────────────────────────────────────
const RZ_CURSOR = { n: 'ns', s: 'ns', e: 'ew', w: 'ew', ne: 'nesw', sw: 'nesw', nw: 'nwse', se: 'nwse' };
const RZ_TIP = T('끌어서 가로·세로 크기 바꾸기 (두 번 누르면 처음 크기로)');
/** 위젯 가장자리·모서리 크기 손잡이 묶음(.w-rz) — WidgetBox.DIRS 방향마다 하나(.rz-방향). 끌기는 rzMove · rzEnd가 받음 */
function resizeHandles() {
  return el('div', { class: 'w-rz', 'aria-hidden': 'true' }, WidgetBox.DIRS.map((d) => el('i', { class: `rz rz-${d}`, 'data-dir': d, title: RZ_TIP })));
}
/** 캐릭터: 손잡이 겹을 그림 상자 안 '보이는 몸' 자리에 — 누름 자리 겹(계정 불 등) 밑에 둠 */
function placeCharHandles() {
  const h = character.resizeHost?.();
  if (!h) return;
  let layer = h.host.querySelector(':scope > .w-rz');
  if (!layer) { layer = resizeHandles(); h.host.insertBefore(layer, h.before); }
  layer.style.left = `${h.ins.l}px`; layer.style.top = `${h.ins.t}px`;
  layer.style.right = `${h.ins.r}px`; layer.style.bottom = `${h.ins.b}px`;
}
/** widgetBox에서 한 모양을 뺀 것(두 번 누르기 · 크기 막대 두 번 누르기) */
function boxWithout(style) { const all = { ...boxRaw() }; delete all[style]; return all; }

let rzDrag = null;   // 끄는 중 { dir, style, id, x, y, start, val, raf }
document.addEventListener('pointerdown', (e) => {
  const h = e.target.closest?.('.rz');
  if (!h || e.button !== 0 || rzDrag || sbDrag) return;
  e.preventDefault(); e.stopPropagation();   // 면의 '끌어 옮기기'로 가지 않게
  const dir = h.dataset.dir, style = panel.dataset.style === 'character' ? 'character' : currentStyle();
  let start;
  if (style === 'character') {
    const bb = character.bodyBox(), k = character.stretch?.() || { x: 1, y: 1 };
    if (!bb) return;
    start = { x: k.x, y: k.y, bw: bb.r - bb.l, bh: bb.b - bb.t };
  } else start = { w: panel.offsetWidth, h: panel.offsetHeight };   // 줌 전 px(지금 보이는 상자 — 정한 적 없는 축도 지금 크기에서 시작)
  rzDrag = { dir, style, id: e.pointerId, x: e.screenX, y: e.screenY, start, val: null, raf: 0 };
  const root = document.documentElement;
  try { root.setPointerCapture(e.pointerId); } catch {}
  root.addEventListener('pointermove', rzMove);
  root.addEventListener('pointerup', rzEnd);
  root.addEventListener('pointercancel', rzEnd);
  root.addEventListener('lostpointercapture', rzEnd);
  root.classList.add('resizing', `rzc-${RZ_CURSOR[dir]}`);
  stageStop();
  api.widgetResize?.('start', dir);   // main: 반대쪽 모서리를 붙듦
}, true);
/** 손잡이 끌기 중 — 캐릭터는 늘리기 값(x · y), 그 밖은 끄는 축의 w · h를 WidgetBox로 구해 한계(panelBox) 안으로 당김. 화면에만 먼저 반영(rAF로 다시 그림)하고 저장은 rzEnd */
function rzMove(e) {
  if (!rzDrag || e.pointerId !== rzDrag.id) return;
  const { dir, style, start } = rzDrag, dx = e.screenX - rzDrag.x, dy = e.screenY - rzDrag.y;
  const { sx, sy } = WidgetBox.signs(dir);
  const prev = boxRaw()[style] || {};
  let val;
  if (style === 'character') val = { ...{ x: 1, y: 1 }, ...prev, ...WidgetBox.dragChar(dir, start, dx, dy) };
  else {
    const n = WidgetBox.dragPanel(dir, start, dx, dy, curZoom);
    val = { ...prev };
    if (sx) val.w = n.w;   // 끄는 축만 정함 — 다른 축은 정한 적 없으면 그대로 '내용에 맞춤'
    if (sy) val.h = n.h;
    const c = WidgetBox.panelBox({ [style]: val }, style, { zoom: curZoom, area: wArea });   // 한계 안으로(최소 크기에서 멈춤)
    if (val.w != null) val.w = c.w; if (val.h != null) val.h = c.h;
  }
  if (JSON.stringify(val) === JSON.stringify(rzDrag.val)) return;
  rzDrag.val = val;
  if (wstate?.settings) wstate.settings.widgetBox = { ...boxRaw(), [style]: val };   // 화면에만(놓을 때 저장)
  if (!rzDrag.raf) rzDrag.raf = requestAnimationFrame(() => { if (rzDrag) rzDrag.raf = 0; lastSize = ''; render(); });
}
/** 손잡이 끌기 끝 — 이벤트를 풀고 정한 크기를 설정 widgetBox[모양]에 저장(캐릭터는 한계 안으로 당긴 값). main에 크기 끝을 알려 커진 자리를 새 홈으로 삼게 함 */
function rzEnd(e) {
  if (!rzDrag || (e && e.pointerId !== undefined && e.pointerId !== rzDrag.id)) return;
  const { style, val, raf } = rzDrag, root = document.documentElement;
  rzDrag = null;
  if (raf) cancelAnimationFrame(raf);
  for (const [t, f] of [['pointermove', rzMove], ['pointerup', rzEnd], ['pointercancel', rzEnd], ['lostpointercapture', rzEnd]]) root.removeEventListener(t, f);
  try { root.releasePointerCapture(e?.pointerId); } catch {}
  root.classList.remove('resizing', ...Object.values(RZ_CURSOR).map((c) => `rzc-${c}`));
  let saved = val;
  if (style === 'character' && val) saved = character.stretch?.() || val;   // 한계 안으로 당긴 값으로 저장
  if (saved) api.setSettings?.({ widgetBox: { ...boxRaw(), [style]: saved } });
  api.widgetResize?.('end');   // main: 커진 자리를 새 홈으로
  lastSize = ''; render();
}
document.addEventListener('dblclick', (e) => {
  if (!e.target.closest?.('.rz')) return;
  e.stopPropagation();
  const style = panel.dataset.style === 'character' ? 'character' : currentStyle();
  const all = boxWithout(style);
  if (wstate?.settings) wstate.settings.widgetBox = all;
  api.setSettings?.({ widgetBox: all });
  lastSize = ''; render();
}, true);

/** 위젯에서 설정 열기 — 허브 창을 위젯 옆에 띄우고 설정 '위젯' 갈래를 엶(위젯은 그대로 떠 있어 바꾸는 대로 보임) — 22:26 */
//   긴 그림 경로 글은 + 로 이어 붙여 폈다(이어진 글은 그대로) — widget-higgs.js에 같은 톱니
const GEAR_ICON = ['M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  'M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8'
  + 'l.1-.1a1.7 1.7 0 0 0-1.2-2.9H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 2.9-1.2V3a2 2 0 1 1 4 0v.1'
  + 'a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0 1.2 2.9h.1a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z'];
/** 위젯의 톱니 단추 — 누르면 허브 창을 띄워 설정 위젯 갈래를 엶(api.openWidgetSettings). 누름이 끌기 · 넘기기로 번지지 않게 막음 · cls로 크기를 구분(기본 w-gear 13px, 그 밖 11px) */
function settingsBtn(cls = 'w-gear') {
  const b = el('button', { class: cls, type: 'button', title: T('위젯 설정 열기'), 'aria-label': T('위젯 설정') }, [icon(GEAR_ICON, cls === 'w-gear' ? 13 : 11)]);
  b.addEventListener('click', (e) => { e.stopPropagation(); api.openWidgetSettings?.(); });
  b.addEventListener('pointerdown', (e) => e.stopPropagation());
  return b;
}

/** 목록·하나: 면 아래쪽 크기 막대 + 면 좌우 넘기기 화살표(마우스를 올리면) — 그린 뒤 붙임 */
function panelExtras(style) {
  if (style !== 'list' && style !== 'focus') return;
  // 막대 둘(크기·투명도)은 면 '아래'에 — 면을 가리지 않게(12-12 22:37).
  //   창은 그만큼 아래로 투명 자리를 더 갖고(reportSize의 UNDER_H), main에는 그 자리를 '몸 밖'(ins.b)으로 알려 구석 배치는 면 기준 그대로
  const under = el('div', { class: 'w-under' }, sizeBars());
  under.style.setProperty('top', `${PAD + panel.offsetHeight + UNDER_GAP}px`);
  under.style.setProperty('width', `${panel.offsetWidth}px`);
  document.querySelector('.w-under')?.remove();
  document.body.append(under);
  const arrows = [[-1, '‹', T('이전 화면')], [1, '›', T('다음 화면')]].map(([d, t, label]) => {
    const b = el('button', { class: `scr-arrow ${d < 0 ? 'prev' : 'next'} in-panel`, type: 'button', title: label, 'aria-label': label, text: t });
    b.addEventListener('click', (e) => { e.stopPropagation(); channel.flip(d); });
    b.addEventListener('pointerdown', (e) => e.stopPropagation());
    return b;
  });
  panel.append(...arrows);
}
const UNDER_GAP = 6, UNDER_H = 62;   // 면과 막대 사이 · 막대 자리 전체(사이 + 막대 둘 56)
/** 막대 자리 놓기: 아래가 화면 밖이면 위 — 위젯을 옮길 때·마우스가 들어올 때도 다시 봄 */
function placeUnder() {
  const u = document.querySelector('.w-under');
  if (!u) return;
  const z = curZoom || 1;
  const below = curPad + UNDER_H + panel.offsetHeight + UNDER_GAP;
  const availBottom = (screen.availTop || 0) + screen.availHeight;
  const up = window.screenY + (below + UNDER_H) * z > availBottom + 1;
  u.style.setProperty('top', `${up ? curPad + UNDER_H - UNDER_GAP - 56 : below}px`);
  u.style.setProperty('width', `${panel.offsetWidth}px`);
  u.classList.toggle('up', up);
}
const hasUnder = () => !!document.querySelector('.w-under') && !document.documentElement.classList.contains('is-char');
