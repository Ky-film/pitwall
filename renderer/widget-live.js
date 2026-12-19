'use strict';
/**
 * renderer/widget-live.js — 위젯에서 늘 살아 있는 것들과 그리기:
 *   채널(createChannel) · 캐릭터(createCharacter) · 돌아다니기(createPet) · 무대(main이 창을 넓힌 투명 무대 안에서 걷기) ·
 *   마우스 들고 남 · 메뉴 줄 붙들기 · 보임/준비 알림(widget:visible · widget:prepare) · 사건 화면의 남은 초 · 지금 모양(currentStyle) ·
 *   그리기(render — 상태 → 모양별 그리기 → 면 상자 · 목록 묶음 · 넘침 덜기 → 크기 알리기) · 테마(applyWidgetTheme) ·
 *   가로·세로 따로 정한 면 상자(applyPanelBox · fitBoxed) · 확대(setBodyZoom) · 크기 알리기(reportSize) · 허브로(toHub).
 * 실리는 곳: widget.html <script> 14개 가운데 12째(앞 widget-draw.js · 뒤 widget-resize.js)
 * 전역으로 내놓는 이름(함수): petCtx · stagePlace · stageStop · stageRoam · stageRoamStop · stageHit · stageMouse · currentStyle · currentAxis · applyWidgetTheme
 *   render · applyPanelBox · fitBoxed · setBodyZoom · reportSize · toHub
 * 전역으로 내놓는 이름(값): freshEvent · listFlip · channel · character · hover · placeAt · stage · clampW · stageLeaveT · menuKeepT · pet · widgetShown
 *   dirtyHidden · lastSize · curPad · curZoom · lastView · wArea · lastSt · NO_BOX · curBox · boxRaw
 * 조심할 것:
 *   · 채널 · 캐릭터를 만드는 곳과 render · lastSize를 한 파일에 둔 까닭: 캐릭터가 만들어질 때 main에 작업 영역을 묻고(api.widgetArea)
 *     답이 오면 onRendered(lastSize = '' · render())를 부른다. 답은 다음 파일이 실리기 전에 올 수도 있어, 둘을 가르면
 *     'lastSize is not defined'가 날 수 있음. render는 상태(wstate)가 오기 전에는 바로 돌아가므로 뒤 파일의 함수까지 닿지 않는다.
 *   · 그 밖의 콜백(마우스 · main 알림 · 채널 차례)이 부르는 placeUnder · settingsBtn · markMore · press 등은 뒤 파일에 있다 —
 *     창은 숨긴 채 뜨고(src/widget/windows.js show:false) 상태 · 준비 알림은 화면이 다 실린 뒤에 오므로 실리는 동안 불리지 않는다.
 *   · render는 위젯이 숨은 동안 그리지 않고 미뤄 둔다(dirtyHidden). 크기는 바뀌었을 때만 main에 보낸다(lastSize).
 *   · 시험 손잡이 window.__wtest(widget-input.js)가 channel · character · pet · petCtx를 직접 부른다.
 */

// ─────────────────────────────────────────────────────────────
// 채널 · 캐릭터 · 돌아다니기
// ─────────────────────────────────────────────────────────────
let freshEvent = null;   // 방금 나타난 사건(캐릭터 통통)
let listFlip = false;    // 목록 묶음이 자동으로 넘어감(0.2초 겹쳐 바꾸기)
const channel = createChannel({
  onChange: (info) => {
    freshEvent = info.newEvent || null;
    listFlip = !!info.listFlip;
    if (freshEvent?.type === 'reply') pet.onReply();
    render();
    pet.poke();   // 사건 화면이 뜨면 걷기를 멈춤
  },
});
const character = createCharacter({
  panel,
  onRendered: () => { lastSize = ''; render(); },
  actions: {
    flip: (d) => channel.flip(d),
    gotoAccount: (i) => channel.goto(1 + i),
    toggleMini: () => api.setSettings?.({ widgetCharMini: !wstate?.settings?.widgetCharMini }),
    topBtn: (cls) => topBtn(cls),   // 항상 위(12-18 — 전에는 화면 고정 holdBtn)
    toHub: () => toHub(),
    sizeBars: () => sizeBars(),
    settingsBtn: (cls) => settingsBtn(cls),
    closeWidget: () => api.widgetClose?.(),   // ✕(12-18) — 캐릭터 메뉴 '닫기'
  },
});

let hover = false;   // 마우스가 위젯 위에 있음
document.addEventListener('mouseover', () => { if (!hover) { hover = true; pet.poke(); } });
// 메뉴·막대 자리(위·아래)는 마우스가 창에 들어올 때마다 다시 봄 — 창이 옮겨졌거나 모양이 바뀌었을 수 있음
document.documentElement.addEventListener('pointerenter', () => { character.placeMenu?.(); placeUnder(); });
// 확대·크기 바꾸기처럼 창이 마우스 밑에서 옮겨지면 pointerenter가 다시 오지 않음 → 움직일 때 0.3초에 한 번 다시 봄
//   (12-12 23:24 — 창이 자리를 잡기 전의 자리로 정한 위·아래가 그대로 남았음)
let placeAt = 0;
document.addEventListener('pointermove', () => { const t = performance.now(); if (t - placeAt < 300) return; placeAt = t; character.placeMenu?.(); placeUnder(); });
document.documentElement.addEventListener('mouseleave', () => { hover = false; });
/** 돌아다니기 멈춤 판단에 넣을 상태 (WidgetRoam.stopReason) */
function petCtx() {
  const st = wstate?.settings || {};
  return {
    enabled: st.widgetRoam !== false, freq: st.widgetRoamFreq || 'mid',
    style: currentStyle() === 'character' && panel.dataset.style === 'character' ? 'character' : 'other',
    widget: document.visibilityState === 'visible',
    reduced: reduceMotion.matches, hold: !!st.widgetHold,
    hover, pressing: !!press || !!rzDrag || !!sbDrag, event: channel.current().screen === 'event',   // 가장자리·크기 막대를 끄는 동안도 걷지 않음
    mood: lastView?.mood || 'normal',
  };
}
// ─────────────────────────────────────────────────────────────
// 무대(12-13 04:40)
//   main이 창을 홈 둘레로 넓힌 투명 '무대'로 두면(widget:stage), 캐릭터 면을 그 안 (x, y)에 놓고 걷기는 여기서 매끄럽게 움직임.
//   마우스: 보이는 몸·메뉴 위에서만 받고, 빈 곳이면 main에 알려 뒤로 흘려보냄(widget:mouse). 누르는 동안은 늘 받음.
// ─────────────────────────────────────────────────────────────
const stage = { on: false, x: 0, y: 0, lim: null, walk: { x: 0, y: 0 }, anim: 0, done: null, over: null };
/** 무대(캐릭터가 창 안에서 걷는 모드) 상태 stage를 CSS에 반영 — html.stage 클래스 · --stage-x / --stage-y(무대 자리 + 걸은 거리). 꺼져 있으면 0 */
function stagePlace() {
  const root = document.documentElement;
  root.classList.toggle('stage', stage.on);
  root.style.setProperty('--stage-x', `${stage.on ? stage.x + stage.walk.x : 0}px`);
  root.style.setProperty('--stage-y', `${stage.on ? stage.y + stage.walk.y : 0}px`);
}
/** 걸은 거리 o{x, y}를 무대 한계(stage.lim) 안으로 당김 */
const clampW = (o) => {
  const l = stage.lim || { minX: 0, maxX: 0, minY: 0, maxY: 0 };
  return { x: Math.min(l.maxX, Math.max(l.minX, o.x)), y: Math.min(l.maxY, Math.max(l.minY, o.y)) };
};
/** 걷는 중(stage.anim)이면 멈추고, 기다리던 쪽(stage.done)에 { ok: true, stopped: true, off }를 알림 — 걷는 중이 아니면 아무것도 안 함 */
function stageStop() {
  if (!stage.anim) return;
  cancelAnimationFrame(stage.anim); stage.anim = 0;
  const d = stage.done; stage.done = null;
  d?.({ ok: true, stopped: true, off: { ...stage.walk } });
}
/** 화면 안에서 걷기 — 속도(px/초)대로 매 장면(작은 소수점까지) 옮김 → { ok, off, ms } (widget-pet.js가 기다림) */
function stageRoam(o) {
  if (!stage.on) return api.widgetRoam?.(o);
  stageStop();
  const from = { ...stage.walk }, to = clampW({ x: from.x + (Number(o?.dx) || 0), y: from.y + (Number(o?.dy) || 0) });
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  if (dist < 1) return Promise.resolve({ ok: true, off: from, ms: 0 });
  const ms = (dist / Math.min(200, Math.max(10, Number(o?.speed) || 40))) * 1000;
  return new Promise((resolve) => {
    const t0 = performance.now();
    stage.done = resolve;
    const step = (now) => {
      const t = Math.min(1, (now - t0) / ms);
      stage.walk = { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
      stagePlace();
      if (t < 1) { stage.anim = requestAnimationFrame(step); return; }
      stage.anim = 0; stage.done = null;
      stage.walk = { x: Math.round(stage.walk.x), y: Math.round(stage.walk.y) }; stagePlace();
      resolve({ ok: true, off: { ...stage.walk }, ms: Math.round(ms) });
    };
    stage.anim = requestAnimationFrame(step);
  });
}
/** 걷기 멈춤 — 무대 모드면 화면에서 직접(stageStop), 아니면 main에(api.widgetRoamStop) */
function stageRoamStop() { if (stage.on) stageStop(); else api.widgetRoamStop?.(); }
api.onWidgetStage?.((s) => {
  const was = stage.on;
  stage.on = !!s?.on;
  if (!stage.on) { stageStop(); stage.walk = { x: 0, y: 0 }; stage.over = null; stagePlace(); lastSize = ''; reportSize(); return; }
  stage.x = Number(s.x) || 0; stage.y = Number(s.y) || 0; stage.lim = s.lim || null;
  if (s.reset || !was) { stageStop(); stage.walk = { x: 0, y: 0 }; pet.newHome(); } else stage.walk = clampW(stage.walk);
  stage.over = null;
  stagePlace();
  setTimeout(() => character.placeMenu?.(), 60);
});
api.onStageWalkReset?.(() => { stageStop(); stage.walk = { x: 0, y: 0 }; stagePlace(); });
/** 마우스가 보이는 몸·(보이는) 메뉴 위인가 */
function stageHit(x, y) {
  const bb = character.bodyBox();
  if (!bb) return true;
  let l = bb.l, t = bb.t, r = bb.r, b = bb.b;
  const menu = panel.querySelector('.ch-menu');
  if (menu && getComputedStyle(menu).visibility === 'visible') {
    const m = menu.getBoundingClientRect();
    l = Math.min(l, m.left); t = Math.min(t, m.top); r = Math.max(r, m.right); b = Math.max(b, m.bottom);   // 몸과 메뉴 사이 틈까지(메뉴로 내려가는 길)
  }
  return x >= l && x <= r && y >= t && y <= b;
}
let stageLeaveT = 0;   // '창을 벗어남'을 잠깐 미룸
function stageMouse(e) {
  if (!stage.on) return;
  const over = !!press || !!sbDrag || !!rzDrag || (e ? stageHit(e.clientX, e.clientY) : false);
  clearTimeout(stageLeaveT);
  if (over === stage.over) return;
  // 벗어남(mouseleave)은 0.15초 기다렸다가 알림 — 마우스를 받기/흘리기로 바꾸는 순간 창이 '나갔다 들어옴'을 잇달아 보내면
  //   받기·흘리기가 번갈아 바뀌며 메뉴가 깜빡일 수 있음(12-15 19:31). 그 사이 몸·메뉴 위에서 움직이면 취소됨.
  if (!e && !over) { stageLeaveT = setTimeout(() => { stage.over = false; api.widgetMouse?.(false); }, 150); return; }
  stage.over = over;
  api.widgetMouse?.(over);
}
document.addEventListener('mousemove', stageMouse, { passive: true });
document.addEventListener('mouseleave', () => stageMouse(null));

// 메뉴 줄 붙들기 — 마우스가 면을 벗어나도 0.35초는 메뉴를 그대로 둠(잠깐 끊긴 hover로 메뉴가 사라졌다 다시 뜨지 않게, 12-15 19:31).
//   CSS: html.menu-keep .ch-menu (widget.css)
let menuKeepT = 0;
panel.addEventListener('mouseover', () => { clearTimeout(menuKeepT); document.documentElement.classList.add('menu-keep'); });
panel.addEventListener('mouseleave', () => { clearTimeout(menuKeepT); menuKeepT = setTimeout(() => document.documentElement.classList.remove('menu-keep'), 350); });

const pet = createPet({ character, getCtx: petCtx, roam: stageRoam, roamStop: stageRoamStop });
// 위젯을 켜면(허브 → 위젯) 기본 화면부터 — main이 보이기 '전에' 부름(widget:prepare).
//   그려 둔 뒤 크기(widget:size)가 먼저 가고 '준비됨'이 뒤따름 → main은 맞는 크기·자리로 한 번에 보임.
//   예전처럼 보인 뒤(visibilitychange)에 다시 그리면 크기가 바뀌어 창이 한 번 더 움직였음(12-12 06:02).
// 위젯 창이 숨어 있는 동안(허브를 쓰는 동안)에는 다시 그리지 않음 — 창이 숨어도 화면 넘기기·30초 다시 그리기가 뒤에서 계속 돌았음
//   (12-12 제미나이 검수 15번). main이 보임·숨김을 알려 줌(widget:visible). 처음엔 '보임'으로 시작(보이기 전 첫 그림을 그려야 함)
let widgetShown = true, dirtyHidden = false;
api.onWidgetVisible?.((v) => {
  widgetShown = v;
  if (v && dirtyHidden) { dirtyHidden = false; lastSize = ''; render(); }
});

api.onWidgetPrepare?.(() => {
  widgetShown = true; dirtyHidden = false;   // 곧 보임 — 보이기 전에 처음 화면으로 그려 둬야 함
  channel.clear();
  setTimeout(() => api.widgetPrepared?.(), 0);   // 다시 그린 뒤 크기 알림이 먼저 가게
});

// 사건 화면 아래 남은 초 — 1초마다 글자만 고침(막대는 CSS가 줄임)
setInterval(() => {
  if (!widgetShown) return;
  for (const n of document.querySelectorAll('.sc-cd-n[data-cd-end]')) {
    const t = T('{0}초', [Math.max(0, Math.ceil((Number(n.dataset.cdEnd) - Date.now()) / 1000))]);
    if (n.textContent !== t) n.textContent = t;
  }
}, 250);

/** 지금 위젯 모양(설정 widgetStyle 가운데 WIDGET_STYLES에 있는 것) — 옛 이름 'tv'는 'character'로 보고, 모르는 값은 'list' */
function currentStyle() {
  const st = wstate?.settings || {};
  const s = st.widgetStyle === 'tv' ? 'character' : st.widgetStyle;   // 옛 이름
  return WIDGET_STYLES[s] ? s : 'list';
}
/** 넘기는 방향 — 캐릭터는 그 캐릭터의 axis('x' | 'y'), 그 밖의 모양은 'x' */
function currentAxis() { return currentStyle() === 'character' ? character.axis() : 'x'; }

// ─────────────────────────────────────────────────────────────
// 그리기 · 크기 알리기 · 테마
// ─────────────────────────────────────────────────────────────
let lastSize = '';
let curPad = PAD;
let curZoom = 1;     // 목록·가장 급한 하나의 확대(body zoom). 캐릭터는 그림을 키우므로 1
let lastView = null;
let wArea = null;    // 위젯이 놓인 모니터 작업 영역(목록 묶음 한계)
api.widgetArea?.().then((a) => { if (a) { wArea = a; render(); } }).catch(() => {});
api.onWidgetArea?.((a) => { wArea = a; render(); });

/** 위젯 창에 테마를 입힘(html data-look · data-mono · data-mode와 CSS 변수) — mode가 시스템이면 OS 밝기를 따름 · 위젯 면은 허브 투명도를 물려받지 않고 위젯 투명도(--w-t, 0~0.7)만 따름 */
function applyWidgetTheme(st) {
  const root = document.documentElement;
  const look = ['basic', 'glass'].includes(st?.look) ? st.look : 'basic';
  const m = st?.mode || 'dark';
  root.dataset.look = look;
  root.dataset.mono = st?.mono ? '1' : '0';   // 흑백(widget.css)
  // 세션 목록 모양 — 허브 설정 '세션 목록 모양'(상자 · 줄)을 위젯의 세션 줄도 따름(12-18)
  root.dataset.sess = st?.sessStyle === 'plain' ? 'plain' : 'box';
  root.dataset.mode = m === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : m;
  // 위젯 면은 '위젯 투명도'만 따름 — 예전엔 유리 테마에서 허브의 투명도(--glass-a)까지 물려받아
  //   위젯 투명도가 0이어도 비쳐 보였음 (12-12 22:26)
  root.style.setProperty('--glass-a', '1');
  // 위젯 투명도 0~0.7 (12-12 06:30) — widget.css가 바탕(목록·띠·하나)·몸 전체(캐릭터)에 씀
  const wt = Number(st?.widgetOpacity);
  root.style.setProperty('--w-t', String(Number.isFinite(wt) ? Math.max(0, Math.min(0.7, wt)) : 0));
  root.classList.toggle('w-clear', Number.isFinite(wt) && wt > 0);   // 비칠 때만 글 둘레 테(widget.css)
}

let lastSt = null;   // 지금 설정(작은 조각들이 씀)
function render() {
  if (!wstate) return;
  if (!widgetShown) { dirtyHidden = true; return; }   // 숨은 동안은 미뤄 둠(다시 보일 때 한 번 그림)
  const st = wstate.settings || {};
  lastSt = st;
  if (document.documentElement.dataset.platform !== (wstate.platform || 'win32')) { document.documentElement.dataset.platform = wstate.platform || 'win32'; macKeyLabels(wstate.platform); }
  applyWidgetTheme(st);
  channel.setOptions({
    alerts: st.widgetAlerts !== false, hold: !!st.widgetHold, alertMs: (Number(st.widgetAlertSec) || 60) * 1000, home: st.widgetHome || 'home',
    ...(Array.isArray(st.widgetScreens) ? { screens: st.widgetScreens } : {}),
  });
  let style = currentStyle();
  const view = buildView(wstate);
  lastView = view;
  const flipNow = listFlip; listFlip = false;
  const pagesN = Screens.pagesOf(view).length + 2;   // 0 = 돌리기 화면 · 계정들('한도·세션'에서 켠 것만) · 달력

  if (style === 'character') {
    applyPanelBox(NO_BOX);   // 캐릭터는 면이 아니라 그림을 늘림(widget-character.js)
    panel.dataset.style = 'character';
    document.documentElement.classList.add('is-char');
    document.querySelector('.w-under')?.remove();   // 캐릭터는 메뉴 줄에 막대가 있음
    setBodyZoom(1);
    const prep = character.prepare(view, st);
    if (prep.ready === false) return;      // 그림 정보를 불러오는 중 — 다 오면 다시 그림
    if (prep.ready === true) {
      curPad = 0;
      channel.setGroups(prep.groups);
      channel.setPages(st.widgetCharMini ? 1 : pagesN);
      const fresh = freshEvent; freshEvent = null;
      character.render(view, channel.current(), st, fresh, flipNow);
      if (!sbDrag) { showBar('size', scaleNow()); showBar('op', barNow('op')); }   // 메뉴 줄을 다시 짓지 않으므로 막대 값은 여기서 채움
      panel.querySelectorAll('.sc-scroll').forEach(markMore);
      placeCharHandles();
      reportSize();
      return;
    }
    style = 'list';                        // 그림이 없으면 목록으로
  }
  setBodyZoom(style === 'strip' ? 1 : Math.max(0.6, Math.min(1.8, Number(st.widgetScale) || 1)));   // 크기 막대로 정한 크기(작은 띠는 늘 1)
  applyPanelBox(WidgetBox.panelBox(boxRaw(), style, { zoom: curZoom, area: wArea }));   // 가로·세로 따로 정한 면 크기(12-16) — 그리기 전에(채널 칸·목록 묶음이 이 값을 봄)
  channel.setPages(WIDGET_STYLES[style].noPages ? 1 : pagesN);
  channel.setGroups({ home: style === 'list' ? listGroups(Screens.listOf(view).length) : 1, status: 1, account: Screens.accountList(view).length, higgs: view.higgs.length });
  let ch = channel.current();
  freshEvent = null;
  document.documentElement.classList.remove('is-char');
  panel.classList.remove('mini', 'roam');
  document.querySelector('.w-under')?.remove();   // 목록·하나만 다시 붙임(panelExtras)
  curPad = PAD;
  panel.dataset.style = style;
  panel.dataset.screen = ch.screen;
  const oldRows = flipNow && style === 'list' ? panel.querySelector('.l-rows') : null;
  panel.replaceChildren(...WIDGET_STYLES[style].draw(view, ch).filter(Boolean));
  // 목록 묶음: 계정 수·작업 영역·확대가 바뀌면 묶지 않고 다 그린 채 재서, 넘치면 묶어서 다시 그림
  if (style === 'list' && ch.screen === 'home' && listKey(view, curZoom) !== listFitKey) {
    if (Number.isFinite(listFit)) { listFit = Infinity; panel.replaceChildren(...drawList(view, ch)); }
    if (measureList(view, curZoom)) {
      channel.setGroups({ home: listGroups(Screens.listOf(view).length) });
      ch = channel.current();
      panel.replaceChildren(...drawList(view, ch));
    }
  }
  footToTop();
  panelExtras(style);
  // 채널 화면은 평소 화면과 같은 높이로(창이 화면마다 흔들리지 않게) — 한 번 재서 맞춤. 세로를 정해 둔 면은 그 높이가 이미 고정
  const box = panel.querySelector('.w-chan');
  if (box && homeH[style] && !curBox.h) {
    const d = panel.offsetHeight - homeH[style];
    if (d) box.style.height = `${Math.max(150, box.offsetHeight - d)}px`;
  }
  if (box && curBox.h) { if (box.clientHeight < 150) box.dataset.short = '1'; else delete box.dataset.short; }   // 낮은 칸: 달력 날짜판 대신 '다음' 줄(widget.css)
  fitBoxed();
  if (style === 'strip') fitStrip();
  Screens.fit(panel);
  panel.querySelectorAll('.sc-scroll').forEach(markMore);
  if (oldRows) Screens.slideRows(oldRows, panel.querySelector('.l-rows'));
  if (ch.screen === 'home') {
    if (style === 'strip') { if (!curBox.w) stripW = panel.offsetWidth; }
    else if (!curBox.h) homeH[style] = panel.offsetHeight;
  }
  panel.append(resizeHandles());   // 가장자리 손잡이(다시 그릴 때마다 새로 — 끄는 중 상태는 문서에 붙어 있어 끊기지 않음)
  reportSize();
}

// ─────────────────────────────────────────────────────────────
// 가로·세로 따로 — 면 상자 적용 · 넘침 덜기 (12-16)
// ─────────────────────────────────────────────────────────────
const NO_BOX = { w: null, h: null };
let curBox = NO_BOX;   // 지금 면에 씌운 상자 { w, h } (px, 크기 막대 100% 기준 · 없는 축은 null)
const boxRaw = () => wstate?.settings?.widgetBox || {};
/** 면에 상자를 씌움 — 없는 축은 CSS 그대로(내용·모양별 폭) */
function applyPanelBox(b) {
  curBox = b || NO_BOX;
  panel.style.width = curBox.w ? `${curBox.w}px` : '';
  panel.style.height = curBox.h ? `${curBox.h}px` : '';
  panel.classList.toggle('boxed-w', !!curBox.w);
  panel.classList.toggle('boxed-h', !!curBox.h);
}
/** 세로를 정해 둔 면이 넘치면: 덜 중요한 줄(data-wopt 작은 것부터 — 하나: 다른 계정 줄 → 진행 막대 → 리셋 줄 → 막대)부터 뺌 */
function fitBoxed() {
  if (!curBox.h) return;
  const over = () => panel.scrollHeight > panel.clientHeight + 1;
  const opts = [...panel.querySelectorAll(':scope > [data-wopt]')].sort((a, b) => a.dataset.wopt - b.dataset.wopt);
  while (opts.length && over()) opts.shift().remove();
}

/** 목록·가장 급한 하나의 크기 — body 통째로(CSS zoom) */
function setBodyZoom(z) {
  if (z === curZoom) return;
  curZoom = z;
  document.body.style.zoom = String(z);
}

/** 면 크기 + 그림자 자리 → main (바뀌었을 때만, 보냈으면 true). 숨긴 창에서도 offset 값은 바로 계산됨 */
function reportSize() {
  document.documentElement.style.setProperty('--w-pad', `${curPad}px`);
  const z = curZoom;   // offsetWidth는 줌 전 값 → 창 크기는 ×z
  const w = Math.ceil((panel.offsetWidth + curPad * 2) * z);
  const underH = hasUnder() ? UNDER_H : 0;   // 목록·하나: 면 아래 막대 자리(투명)
  // 막대 자리는 면 위·아래 둘 다 비워 둠(투명) — 화면 아래 끝에 붙어 아래 자리가 화면 밖이면 위에 띄움(면을 가리지 않게, 22:37)
  document.documentElement.style.setProperty('--w-above', `${underH}px`);
  if (underH) placeUnder();
  const h = Math.ceil((panel.offsetHeight + curPad * 2 + underH * 2) * z);   // 막대 자리 위·아래
  const r = parseFloat(getComputedStyle(panel).borderTopLeftRadius);
  const radius = (Number.isFinite(r) ? r : 12) * z;
  // 캐릭터: 몸 둘레 투명 여백도 함께(모서리에 붙일 때 이만큼은 화면 밖으로) — 06:32
  // 몸 둘레 투명 자리 = 창 가장자리에서 보이는 몸까지(창 둘레 여백·그림 투명 여백·메뉴 줄 자리 모두) — 07:15
  let ins = null;
  if (document.documentElement.classList.contains('is-char')) {
    const bb = character.bodyBox();
    const sx = stage.on ? stage.x + stage.walk.x : 0, sy = stage.on ? stage.y + stage.walk.y : 0;   // 무대 안에서 옮긴 만큼 빼고 캐릭터 면 기준으로
    if (bb) ins = { l: bb.l - sx, t: bb.t - sy, r: Math.max(0, w - (bb.r - sx)), b: Math.max(0, h - (bb.b - sy)) };
  }
  else if (underH) ins = { l: 0, t: Math.round(underH * z), r: 0, b: Math.round(underH * z) };   // 막대 자리(위·아래)는 몸 밖 — 구석에 붙여도 면이 끝에 닿음
  const insK = ins ? [ins.l, ins.t, ins.r, ins.b].map((v) => Math.round(v)).join(',') : '';
  const key = `${w}x${h}x${radius}x${curPad}x${insK}`;
  if (key === lastSize) return false;
  lastSize = key;
  api.widgetSize?.(w, h, curPad * z, radius, ins);
  for (const ms of [200, 700]) setTimeout(() => { character.placeMenu?.(); placeUnder(); }, ms);   // main이 새 크기로 창을 놓은 뒤 메뉴 자리를 다시 봄
  return true;
}

/** 위젯 → 허브로 돌아가기 요청(api.toHub) — 동작 줄이기 여부를 같이 넘겨 main이 바뀌는 모션을 정함 */
function toHub() { api.toHub?.({ reduced: reduceMotion.matches }); }
