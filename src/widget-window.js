'use strict';
/**
 * widget-window.js — 위젯 모드 (12-11)
 *
 * 맡은 일: 위젯 컨트롤러를 만든다(createWidgetController) — 상태 상자(ctl)를 만들고 src/widget/*의 일을 붙여, main이 쓸 이름만 내보낸다.
 *   위젯 창 · 자리 · 허브↔위젯 모션 · 돌아다니기 · 끌기 · 크기 바꾸기 · Higgsfield 작은 창 · 띄울 위젯(widgetShow).
 * 누가 부르나: main.js(app.whenReady — createWidgetController(opts) 뒤 startup · registerIpc). 시험 차례(src/main/test-hooks.js)도 내보낸 이름을 씀.
 *
 * 파일 지도(src/widget/):
 *   geom.js       값과 작은 도우미(곡선 · 네모 · 화면 배율 눈금에 맞춰 놓기 · 무대 조건)
 *   windows.js    위젯 창 · 유령 창 만들기 · 첫 크기 기다리기 · 유령 그림 넣고 움직이기
 *   place.js      자리 계산(붙은 모서리 · 기본 자리 · 몸 상자) · 기본 크기 · 무대 · 놓기(placeWidget)
 *   motion.js     모션 도우미(찍기 · 트윈 · 흐려지기 · 동작 줄이기 · 단계 시간 기록)
 *   switch.js     허브 → 위젯(enter) · 위젯 → 허브(exit) · 켤 때 위젯으로(startup) · 창과 함께 보기
 *   drag-roam.js  끌어 옮기기 · 돌아다니기 · 자리 처음으로
 *   ipc.js        위젯 · 유령 창 화면에서 오는 요청(widget:* · ghost:*)
 *
 * main.js와는 아래 묶음(opts)으로만 닿는다:
 *   getHub()        지금 허브 창(칸만 띄우기를 바꾸면 창이 새로 만들어지므로 늘 함수로 받음)
 *   store, preload, rendererDir, icon
 *   onVisibility()  위젯이 보이거나 숨을 때(세션 목록 읽는 간격을 다시 정하게)
 *   isQuitting()    끝내는 중인지(위젯 창 닫기를 막을지)
 *   stateOut()      위젯이 처음 뜰 때 보낼 상태
 *   assetsDir       캐릭터 그림 폴더(assets) — 'widget:character'로 그림 정보를 건넴 (12-12)
 *   log             기록(src/logger.js) — 없으면 아무것도 안 하는 것
 *
 * ctl — 컨트롤러 안에서 나눠 쓰는 상자. 받은 것(위 opts) + 아래 상태 + src/widget/*가 install로 붙인 함수.
 *   함수끼리는 ctl.placeWidget()처럼 ctl을 거쳐 부른다(파일이 나뉘어도 한 컨트롤러). 상태를 바꾸는 곳은 각 값 옆 주석.
 *
 * Higgsfield 작은 창(12-16 00:27): src/widget-higgs-window.js — 위젯 모드에 들어오고 나갈 때·상태가 올 때·위젯이 옮겨질 때 여기서 알림.
 * 띄울 위젯(설정 widgetShow — 12-16 05:30): 'both' · 'widget' · 'higgs'(renderer/higgs-calc.js showOf).
 *   'Higgsfield 창만'이면 위젯 창은 만들어 자리까지 잡아 두되 보이지 않음(bodyOn) — 들어가기는 모션 없이 허브가 흐려지고 Higgsfield 창이 위젯 자리에 뜸.
 *   Higgsfield 계정이 없어지면 위젯을 띄우고, 설정을 바꾸면 위젯 모드인 채로 바로 맞춤(syncBody).
 * 조심할 것: 내보내는 이름(createWidgetController)과 돌려주는 API 이름은 main · 시험 차례가 쓴다 — 바꾸지 않는다.
 */

const { screen } = require('electron');
const { createHiggsWindow } = require('./widget-higgs-window');
const HiggsCalc = require('../renderer/higgs-calc');
const { MOVE_MS, alive } = require('./widget/geom');
const Windows = require('./widget/windows');
const Place = require('./widget/place');
const Motion = require('./widget/motion');
const Switch = require('./widget/switch');
const DragRoam = require('./widget/drag-roam');
const { registerWidgetIpc } = require('./widget/ipc');

/**
 * 위젯 컨트롤러 ctl을 만들어 돌려줌 — opts(getHub · store · preload · 화면 폴더 · icon · stateOut 등)와 창 · 상태를 한 상자(ctl)에 모은 뒤 src/widget/*.js의 install(ctl)로 기능을
 *   붙임. 시험용 환경 변수(CU_MOTION_MS 등)도 여기서 받음
 */
function createWidgetController(opts) {
  const { getHub, store, preload, rendererDir, icon, onVisibility, isQuitting, stateOut, assetsDir } = opts;
  const log = opts.log || { event() {}, info() {}, warn() {}, error() {}, attachWindow() {} };   // src/logger.js

  const ctl = {
    // ── 받은 것(바뀌지 않음) ──
    getHub, store, preload, rendererDir, icon, onVisibility, isQuitting, stateOut, assetsDir, log,
    motionMs: Number(process.env.CU_MOTION_MS) || MOVE_MS,   // 시험: 느린 모션으로 중간 장면 찍기
    motionLog: process.env.CU_MOTION_LOG ? [] : null,         // 시험: 유령 창 자리 기록
    sizeLog: process.env.CU_SIZE_LOG ? new Set() : null,      // 시험: 걷는 동안 창 크기가 몇 가지였는지
    higgs: null,                // Higgsfield 작은 창(아래에서 만듦)

    // ── 창 — 쓰는 곳: windows.js ──
    widget: null,               // 위젯 창
    ghost: null,                // 유령 창(한 번 만들면 숨겨 두고 다시 씀)
    ghostKill: null,            // 유령 창을 없앨 타이머(hideGhost)
    ghostReady: null,           // 유령 창이 그림을 다 풀었을 때 부를 함수(ipc.js ghost:ready가 부름)
    ghostDoneFn: null,          // 유령 움직임이 끝났을 때 부를 함수(ipc.js ghost:done이 부름)
    ghostRel: { from: null, to: null },   // 자리 모드: 유령 창 안에서 그림의 시작·끝 자리
    preparedFn: null,           // 위젯이 '처음 화면 다 그림'을 알릴 때 부를 함수(ipc.js widget:prepared가 부름)
    size: null,                 // 화면이 알려 준 위젯 창 크기 { w, h, pad, radius, ins } — 쓰는 곳: ipc.js widget:size(창을 새로 만들면 windows.js가 null로)
    sizeWaiters: [],            // 첫 크기를 기다리는 것들

    // ── 전환 — 쓰는 곳: switch.js ──
    active: false,              // 위젯 모드인지
    busy: false,                // 모션 중(이때 또 누르면 무시)
    moveSeq: 0,                 // 전환 차례 번호 — 늦게 끝난 앞 전환을 가려냄
    busySince: 0,               // 모션을 시작한 때 — 5초 넘게 묶여 있으면 풀어 줌(어느 단계가 멈춰도 버튼이 죽지 않게)

    // ── 자리 — 쓰는 곳: place.js · switch.js · drag-roam.js · ipc.js ──
    defaultAnchor: null,        // 이번 위젯 모드의 기본 자리(허브가 있던 모니터 기준)
    lastArea: '',               // 마지막으로 화면에 알린 작업 영역('너비x높이')
    resizeAnchor: null,         // 손잡이로 크기 바꾸는 동안: 붙든 몸의 모서리(07:17) — ipc.js widget:resize
    dragging: null,             // 끌기 중 { timer, start, origin, moved, guard } — drag-roam.js
    roamOff: { x: 0, y: 0 },    // 돌아다니기: 홈에서 떨어진 거리
    roamJob: null,              // 걷는 중 { timer, resolve } — drag-roam.js
    stage: null,                // 무대 { off:{x,y} 창 안 캐릭터 자리, walk:{x,y} 화면이 걸어 간 거리(끌기 시작 때 받음) } — 무대가 아니면 null
    bodyClosed: false,          // 이번 위젯 모드에서 위젯(본체)을 ✕로 닫음(12-18) — 들어올 때마다 false
    lastShow: null,             // 위젯 모드에 들어올 때의 설정 '띄울 위젯' — 모드 안에서 바뀌면 ✕로 닫아 둔 것을 풂(syncBody)
  };

  /**
   * 항상 위(12-18) — 설정 widgetOnTop, 위젯 윗줄 핀.
   *   켬: 윈도우는 작업 표시줄 위 단계('floating' — 전과 같음) · 끔: 보통 창처럼 다른 창 뒤로 갈 수 있음. 위젯 · Higgsfield 창 함께.
   */
  const onTop = ctl.onTop = () => store.settings.widgetOnTop !== false;
  function applyOnTop(w) {
    if (!alive(w)) return;
    const on = onTop();
    try { if (on) w.setAlwaysOnTop(true, 'floating'); else if (w.isAlwaysOnTop()) w.setAlwaysOnTop(false); } catch {}
  }
  ctl.applyOnTop = applyOnTop;

  // 일을 붙임(함수만 — 부작용 없음)
  Windows.install(ctl);
  Place.install(ctl);
  Motion.install(ctl);
  Switch.install(ctl);
  DragRoam.install(ctl);

  // Higgsfield 작은 창(12-16) — 위젯의 보이는 몸 옆에 붙고, 위젯 모드일 때만('둘 다'면 위젯이 보인 뒤, 'Higgsfield 창만'이면 위젯 자리에 혼자)
  const higgs = ctl.higgs = createHiggsWindow({
    store, preload, rendererDir, icon, isQuitting, log,
    widgetBody: () => (alive(ctl.widget) && ctl.widget.isVisible() && ctl.size ? ctl.bodyRect(ctl.stage ? ctl.charRect() : ctl.widget.getBounds()) : null),
    wanted: () => ctl.active && !ctl.busy && (!bodyOn() || (alive(ctl.widget) && ctl.widget.isVisible())),
    anchor: () => ctl.currentAnchor(),
    solo: () => !bodyOn(),
    soloDefault: () => ctl.defaultAnchor || (ctl.defaultAnchor = ctl.computeDefaultAnchor()),   // 위젯의 기본 자리와 같은 오른쪽 아래
    onClosed: () => { if (ctl.active && !ctl.busy && !(alive(ctl.widget) && ctl.widget.isVisible())) closeAll(); },
    applyOnTop: (w) => applyOnTop(w),
  });
  /** 띄울 위젯 — 위젯(본체)을 보여야 하는가(Higgsfield 창만이고 계정이 있으면 false · ✕로 닫았으면 false) */
  const bodyOn = ctl.bodyOn = () => !ctl.bodyClosed && HiggsCalc.showOf(store.settings, (higgs.state() || stateOut()).accounts).body;
  /** 위젯 모드인 채로 띄울 위젯이 바뀌면(설정 · 계정이 생기거나 없어짐) 위젯을 보이거나 숨김 */
  function syncBody() {
    const widget = ctl.widget;
    if (!ctl.active || ctl.busy || !alive(widget)) return;
    // ✕로 닫아 둔 것(12-18)을 풀어야 할 때 — 경우를 따져 설정이 불편하지 않게
    //   ① 위젯 모드인 채로 설정 '띄울 위젯'을 바꿈 → 사용자가 직접 고른 것이니 닫아 둔 것을 풀고 고른 대로 띄움
    //   ② 위젯만 닫아 둔 사이 Higgsfield 창이 뜰 조건이 사라짐(계정 숨김 · 지움) → 아무것도 안 보이는 위젯 모드가 되지 않게 위젯을 다시 띄움
    const show = store.settings.widgetShow;
    if (show !== ctl.lastShow) {
      ctl.lastShow = show;
      if (ctl.bodyClosed || higgs.userClosed()) { ctl.bodyClosed = false; higgs.reopen(); log.event('[위젯] 띄울 위젯을 바꿔 닫아 둔 것을 풂', show); }
    }
    if (ctl.bodyClosed && !HiggsCalc.showOf(store.settings, (higgs.state() || stateOut()).accounts).win) ctl.bodyClosed = false;
    const on = bodyOn();
    if (on && !widget.isVisible()) { try { widget.setOpacity(1); } catch {} widget.showInactive(); ctl.placeWidget(); onVisibility(); }
    else if (!on && widget.isVisible()) { widget.hide(); onVisibility(); }
    higgs.sync();
  }

  /**
   * 위젯(본체)의 ✕ (12-18)
   *   Higgsfield 창이 떠 있으면 위젯만 숨김(이번 위젯 모드 동안 — bodyClosed) · Higgsfield 창은 그 자리에 남음(pinSolo).
   *   남은 것이 없으면 모두 닫음(closeAll).
   */
  function closeBody() {
    if (!ctl.active || ctl.busy) return;
    if (!higgs.shown()) { closeAll(); return; }
    higgs.pinSolo();
    ctl.bodyClosed = true;
    ctl.roamStop(); ctl.dragEnd(false); ctl.resizeAnchor = null;
    syncBody();
    log.event('[위젯] ✕로 위젯만 닫음 — Higgsfield 창은 남음');
  }
  /**
   * 위젯도 Higgsfield 창도 없음 → 위젯 모드를 끝내되 허브 창은 띄우지 않음(트레이에만 남음).
   *   다시 띄우기: 트레이 '위젯 / 허브 창 전환' · 허브의 '위젯' 단추. 설정 '띄울 위젯'은 그대로(둘 다 닫은 것은 고른 것이 아님).
   */
  function closeAll() {
    if (!ctl.active || ctl.busy) return;
    ctl.roamStop(); ctl.dragEnd(false); ctl.resizeAnchor = null;
    ctl.active = false;
    ctl.bodyClosed = false;
    higgs.exit();
    if (alive(ctl.widget)) { ctl.widget.hide(); try { ctl.widget.setOpacity(1); } catch {} }
    ctl.roamOff = { x: 0, y: 0 };
    if (ctl.stage && alive(ctl.widget)) {
      ctl.stage = null; ctl.widget.setIgnoreMouseEvents(false); ctl.widget.webContents.send('widget:stage', { on: false });
    }
    store.setSettings({ widgetMode: false });
    onVisibility();
    log.event('[위젯] 모두 닫음 — 트레이에만 남음');
  }
  Object.assign(ctl, { closeBody, closeAll });

  // 모니터가 빠지거나 해상도·배율이 바뀌면: 캐릭터 크기 한계를 다시 알리고, 위젯을 남은 화면 안으로 다시 놓음(12-12 검수)
  for (const ev of ['display-added', 'display-removed', 'display-metrics-changed']) {
    screen.on(ev, () => {
      ctl.lastArea = ''; ctl.sendArea();
      if (ev !== 'display-added') { ctl.defaultAnchor = null; setTimeout(() => ctl.placeWidget(), 300); }
    });
  }

  return {
    registerIpc: () => registerWidgetIpc(ctl),
    enter: ctl.enter, exit: ctl.exit, startup: ctl.startup, warm: ctl.warm, resetPos: ctl.resetPos,
    toggle: (o) => (ctl.active ? ctl.exit(o) : ctl.enter(o)),
    active: () => ctl.active,
    shown: () => (alive(ctl.widget) && ctl.widget.isVisible()) || higgs.shown(),   // 'Higgsfield 창만'이어도 보이는 것으로(읽는 간격 · 알림)
    /** 상태를 위젯 창에도 */
    send: (ch, data) => {
      if (alive(ctl.widget)) ctl.widget.webContents.send(ch, ch === 'state' ? ctl.forWidget(data) : data);
      if (ch === 'state') {
        higgs.send(ctl.forWidget(data)); syncBody();
        if (ctl.lastOnTop !== onTop()) { ctl.lastOnTop = onTop(); applyOnTop(ctl.widget); applyOnTop(higgs.window()); }   // 핀을 바꿨으면 두 창 모두
      }   // Higgsfield 창도 같은 상태 · 띄울 위젯이 바뀌었으면 맞춤
    },
    owns: (wc) => alive(ctl.widget) && ctl.widget.webContents === wc,
    forWidget: ctl.forWidget,   // 위젯 화면이 상태를 직접 물을 때(state:get)도 같은 크기를 받게
    window: () => (alive(ctl.widget) ? ctl.widget : null),
    ghostWindow: () => (alive(ctl.ghost) ? ctl.ghost : null),
    higgsWindow: () => higgs.window(),   // 시험(CU_WIDGET hgjs: · shotHG:)
    motionLog: () => ctl.motionLog,
    sizeLog: () => (ctl.sizeLog ? [...ctl.sizeLog] : null),
  };
}

module.exports = { createWidgetController };
