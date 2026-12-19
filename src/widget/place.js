'use strict';
/**
 * src/widget/place.js — 위젯 자리 계산과 놓기.
 *
 * 맡은 일:
 *   - 자리 — 끌어 옮긴 자리를 설정 widgetPos에 '붙은 모서리'로 저장(오른쪽 아래에 두면 커져도 위·왼쪽으로 자람).
 *     저장한 자리가 화면 밖이면 기본 자리(허브가 있던 모니터 작업 영역의 오른쪽 아래, 여백 16px).
 *   - 놓인 화면에 맞춘 기본 크기(autoScale · forWidget) · 작업 영역 알리기(sendArea).
 *   - 무대(캐릭터가 창 안에서 걷기 — geom.js 주석) · 돌아다닌 거리(roamOff)를 넣은 자리(roamBounds · winOf · placeChar · placeWidget).
 * 누가 부르나: src/widget-window.js가 install(ctl)로 붙임.
 * 창 크기·자리 말:
 *   '창'  = BrowserWindow 전체(그림자 자리 pad 포함, 투명)
 *   '면'  = 위젯이 그린 판(창에서 사방 pad만큼 안쪽). 기본 자리 여백 16px·저장 자리는 면 기준.
 *   '몸'  = 보이는 몸(캐릭터는 바닥 그림자·투명 여백을 뺀 것 — size.ins).
 * 조심할 것: '캐릭터 자리' 계산은 캐릭터 창 크기 기준이고, 창에 놓을 때만 무대로 넓힌다(winOf).
 */
const { screen } = require('electron');
const Roam = require('../../renderer/widget-roam');
const { MARGIN, ROAM_RADIUS, STAGE_OK, STAGE_MARGIN, inset, alive, fitRect, moveTo } = require('./geom');

/** ctl에 위젯 자리 계산 함수들을 붙임 — 기본 자리(허브 모니터 작업 영역의 오른쪽 아래 여백) · 저장 자리 · 놓인 화면에 맞춘 크기 · 걷는 자리 · 작업 영역 알림 등 */
function install(ctl) {
  /** 허브가 있던 모니터 작업 영역의 오른쪽 아래 */
  function computeDefaultAnchor() {
    const hub = ctl.getHub();
    const base = alive(hub) ? hub.getBounds() : screen.getPrimaryDisplay().bounds;
    const wa = screen.getDisplayMatching(base).workArea;
    return { x: wa.x + wa.width - MARGIN, y: wa.y + wa.height - MARGIN, ax: 'r', ay: 'b' };
  }

  /**
   * 붙은 모서리가 속한 모니터 — 모서리 점은 몸의 '바깥 경계'라(오른쪽·아래에 붙으면 x·y가 끝 좌표)
   *   모니터 두 대의 이음매에서는 옆 모니터로 판정됨 → 몸 안쪽으로 1px 들어간 점으로 고름
   *   (12-12 제미나이 검수 7번: 왼쪽 모니터 오른쪽 끝에 붙이면 놓는 순간 오른쪽 모니터로 튀는 길)
   */
  function displayOf(a) {
    return screen.getDisplayNearestPoint({ x: Math.round(a.x) - (a.ax === 'r' ? 1 : 0), y: Math.round(a.y) - (a.ay === 'b' ? 1 : 0) });
  }

  /**
   * 저장된 붙은 모서리 — 가장 가까운 화면 작업 영역 안으로 당겨 씀(멀리 떨어진 모니터가 빠졌으면 기본).
   *   예전엔 조금이라도 화면 밖이면 버리고 기본 자리(끝에서 16px 안)로 돌아가서, 구석으로 끌어 놓으면 안으로 튀어 들어갔음
   */
  function currentAnchor() {
    const p = ctl.store.settings.widgetPos;
    if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) {
      const wa = displayOf(p).workArea;
      const far = p.x < wa.x - 400 || p.x > wa.x + wa.width + 400 || p.y < wa.y - 400 || p.y > wa.y + wa.height + 400;
      if (!far) return { ...p, x: Math.min(Math.max(p.x, wa.x), wa.x + wa.width), y: Math.min(Math.max(p.y, wa.y), wa.y + wa.height) };
    }
    return ctl.defaultAnchor || (ctl.defaultAnchor = computeDefaultAnchor());
  }

  /**
   * 붙은 모서리 + 크기 → 창 자리. 보이는 몸이 그 화면 작업 영역을 벗어나지 않게 당겨 넣음.
   *   붙은 모서리 = 보이는 몸의 모서리(캐릭터는 바닥 그림자·투명 여백을 뺀 몸 — sz.ins).
   *   투명한 여백은 화면 밖으로 나가도 됨 → 캐릭터를 화면 구석에 딱 붙일 수 있음 (12-12 06:32)
   */
  function boundsFor(anchor, sz) {
    const ins = sz.ins || { l: 0, t: 0, r: 0, b: 0 };
    const pw = sz.w - 2 * sz.pad, ph = sz.h - 2 * sz.pad;           // 면(창 - 그림자 자리)
    const bw = pw - ins.l - ins.r, bh = ph - ins.t - ins.b;          // 보이는 몸
    let left = anchor.ax === 'r' ? anchor.x - bw : anchor.ax === 'c' ? anchor.x - bw / 2 : anchor.x;   // 몸의 왼쪽·위(c = 가운데)
    let top = anchor.ay === 'b' ? anchor.y - bh : anchor.y;
    const wa = displayOf(anchor).workArea;
    left = Math.min(Math.max(wa.x, left), wa.x + wa.width - bw);
    top = Math.min(Math.max(wa.y, top), wa.y + wa.height - bh);
    return { x: Math.round(left - ins.l - sz.pad), y: Math.round(top - ins.t - sz.pad), width: sz.w, height: sz.h };
  }

  /** 창 자리 → 보이는 몸 상자(그림자 자리·캐릭터 투명 여백을 뺌) */
  function bodyRect(b) {
    const face = inset(b, ctl.size?.pad || 0), i = ctl.size?.ins || { l: 0, t: 0, r: 0, b: 0 };
    return { x: face.x + i.l, y: face.y + i.t, width: Math.max(1, face.width - i.l - i.r), height: Math.max(1, face.height - i.t - i.b) };
  }

  /** 창 자리 → 붙은 모서리 (보이는 몸의 가운데가 화면 오른쪽 반이면 오른쪽에, 아래 반이면 아래에 붙음) */
  function anchorFromBounds(b, pad, ins = ctl.size?.ins) {
    const face = inset(b, pad);
    const i = ins || { l: 0, t: 0, r: 0, b: 0 };
    const body = { x: face.x + i.l, y: face.y + i.t, width: Math.max(1, face.width - i.l - i.r), height: Math.max(1, face.height - i.t - i.b) };
    const wa = screen.getDisplayMatching(body).workArea;
    const cx = body.x + body.width / 2, cy = body.y + body.height / 2;
    const ax = cx > wa.x + wa.width / 2 ? 'r' : 'l';
    const ay = cy > wa.y + wa.height / 2 ? 'b' : 't';
    // 몸이 이음매에 몇 px 걸쳤어도 고른 모니터(wa) 안의 점으로 저장 — 다시 놓을 때 옆 모니터로 튀지 않게(제미나이 검수 7번)
    const cx2 = Math.min(Math.max(ax === 'r' ? body.x + body.width : body.x, wa.x), wa.x + wa.width);
    const cy2 = Math.min(Math.max(ay === 'b' ? body.y + body.height : body.y, wa.y), wa.y + wa.height);
    return { x: cx2, y: cy2, ax, ay };
  }

  /**
   * 위젯이 놓인(놓일) 모니터 작업 영역(DIP) — 캐릭터 크기 한계(가로 30%·세로 60%)에 씀.
   *   시험: CU_AREA=1280x760 이면 그 크기로 알려 줌(여러 모니터 크기를 흉내)
   */
  function workArea() {
    const m = /^(\d+)x(\d+)$/.exec(process.env.CU_AREA || '');
    if (m) return { width: Number(m[1]), height: Number(m[2]) };
    const a = currentAnchor();
    const wa = displayOf(a).workArea;
    return { width: wa.width, height: wa.height };
  }
  /**
   * 위젯 기본 크기 — 놓인 화면에 맞춰 저절로
   *   목록 위젯 폭이 작업 영역 너비의 약 8.3%가 되게: 배율 = 너비 × 0.1 × 5/6 ÷ 275(100%일 때 면 폭).
   *   (처음에는 10%였음 — 12-18 로 5/6.)
   *    노트북(너비 2000) = 0.61, 1920 → 0.60(아래 끝), 2560 → 0.78, 3840 → 1.16. 작은 화면은 0.6에서 멈추고(글씨가 읽히게), 큰 화면은 1.8까지.
   *   크기 막대를 손으로 끌면(widgetScaleAuto=false) 그 값을 그대로 쓰고, '위젯 자리·크기 처음으로'를 누르면 다시 자동.
   *   너비는 운영체제 배율이 반영된 값(DIP)이라 해상도·배율이 달라도 '화면에서 차지하는 비율'이 같음.
   */
  const WIDGET_BASE_W = 275, WIDGET_SCREEN_SHARE = 0.1 * 5 / 6;
  function autoScale() {
    const a = workArea();
    const k = (a.width * WIDGET_SCREEN_SHARE) / WIDGET_BASE_W;
    return Math.round(Math.max(0.6, Math.min(1.8, k)) * 100) / 100;
  }
  /** 위젯 화면에 보낼 상태: 크기가 자동이면 지금 화면에 맞춘 배율을 넣어 보냄(화면 쪽은 widgetScale만 보면 됨) */
  function forWidget(state) {
    if (!state || !state.settings || state.settings.widgetScaleAuto === false) return state;
    return { ...state, settings: { ...state.settings, widgetScale: autoScale() } };
  }
  /** 작업 영역이 바뀌었으면 위젯 화면에 알림(캐릭터 크기 한계) — 크기가 자동이면 상태도 다시 */
  function sendArea() {
    if (!alive(ctl.widget)) return;
    const a = workArea();
    const k = `${a.width}x${a.height}`;
    if (k === ctl.lastArea) return;
    ctl.lastArea = k;
    ctl.widget.webContents.send('widget:area', a);
    if (ctl.store.settings.widgetScaleAuto !== false) ctl.widget.webContents.send('state', forWidget(ctl.stateOut()));   // 화면이 바뀌면 자동 크기도 다시
  }

  /** 홈 자리 — 창 기준. 크기 막대를 끄는 동안은 그 붙든 자리(resizeAnchor)가 먼저 */
  function homeBounds() { return boundsFor(ctl.resizeAnchor || currentAnchor(), ctl.size); }

  /** 홈 자리 + 돌아다닌 거리(작업 영역·반지름 안으로 당김) */
  function roamBounds() {
    const home = homeBounds();
    if (!ctl.roamOff.x && !ctl.roamOff.y) return home;
    const body = bodyRect(home);   // 보이는 몸만 화면 안에(투명 여백은 밖으로 나가도 됨 — 06:32)
    ctl.roamOff = Roam.clampOffset(ctl.roamOff, { radius: ROAM_RADIUS, home: body, area: screen.getDisplayMatching(body).workArea });
    return { ...home, x: home.x + ctl.roamOff.x, y: home.y + ctl.roamOff.y };
  }

  /** 무대를 쓸 때인가 — 캐릭터 모양 + 돌아다니기 켬 + 위젯 모드 */
  function stageWanted() {
    const s = ctl.store.settings;
    return STAGE_OK && ctl.active && s.widgetStyle === 'character' && s.widgetRoam !== false;
  }
  /** 캐릭터 자리(c) → 창 자리: 무대면 둘레를 반지름만큼 넓힘(그 모니터 안으로 자르되 캐릭터 자리는 늘 품음) */
  function winOf(c) {
    if (!stageWanted()) return fitRect(c);
    const d = screen.getDisplayMatching(c).bounds, R = ROAM_RADIUS + STAGE_MARGIN;
    const x0 = Math.min(c.x, Math.max(d.x, c.x - R)), y0 = Math.min(c.y, Math.max(d.y, c.y - R));
    const x1 = Math.max(c.x + c.width, Math.min(d.x + d.width, c.x + c.width + R));
    const y1 = Math.max(c.y + c.height, Math.min(d.y + d.height, c.y + c.height + R));
    return fitRect({ x: x0, y: y0, width: x1 - x0, height: y1 - y0 });
  }
  /** 지금 캐릭터가 있는 자리(창 기준 크기) — 무대면 창 자리 + 무대 안 자리 + 걸어 간 거리 */
  function charRect() {
    const b = ctl.widget.getBounds();
    const { stage, size } = ctl;
    if (!stage || !size) return b;
    return { x: b.x + stage.off.x + stage.walk.x, y: b.y + stage.off.y + stage.walk.y, width: size.w, height: size.h };
  }
  /**
   * 캐릭터를 c 자리에 놓음 — 무대면 무대 창을 놓고 화면에 '무대 안 캐릭터 자리 + 걸을 수 있는 범위'를 알림.
   *   범위: 보이는 몸이 작업 영역 밖으로 안 나가고, 홈에서 반지름 안, 무대 창 안(widget-roam.js clampOffset과 같은 뜻)
   *   reset: 홈이 바뀌었으니 화면의 걸어 간 거리를 0으로
   */
  function placeChar(c, reset = true) {
    const widget = ctl.widget;
    if (!alive(widget)) return;
    const win = winOf(c);
    const cur = widget.getBounds();
    if (win.x !== cur.x || win.y !== cur.y || win.width !== cur.width || win.height !== cur.height) widget.setBounds(win);
    if (!stageWanted()) {
      if (ctl.stage) { ctl.stage = null; widget.setIgnoreMouseEvents(false); widget.webContents.send('widget:stage', { on: false }); }
      return;
    }
    const off = { x: c.x - win.x, y: c.y - win.y };
    const body = bodyRect(c), wa = screen.getDisplayMatching(body).workArea, R = ROAM_RADIUS;
    const lim = {
      minX: Math.max(-R, wa.x - body.x, win.x - c.x), maxX: Math.min(R, wa.x + wa.width - body.x - body.width, win.x + win.width - c.x - c.width),
      minY: Math.max(-R, wa.y - body.y, win.y - c.y), maxY: Math.min(R, wa.y + wa.height - body.y - body.height, win.y + win.height - c.y - c.height),
    };
    for (const [a, b] of [['minX', 'maxX'], ['minY', 'maxY']]) if (lim[a] > lim[b]) lim[a] = lim[b] = 0;
    const first = !ctl.stage;
    ctl.stage = { off, walk: { x: 0, y: 0 } };   // (끌기를 시작할 때 화면이 지금 걸어 간 거리를 다시 알려 줌)
    if (first && !process.env.CU_STAGE) widget.setIgnoreMouseEvents(true, { forward: true });   // 빈 곳은 뒤로(화면이 몸 위에서만 받음)
    widget.webContents.send('widget:stage', { on: true, x: off.x, y: off.y, lim, reset: reset || first });
  }

  function placeWidget(reset = true) {
    if (!alive(ctl.widget) || !ctl.size || ctl.busy) return;
    if (stageWanted()) { placeChar(homeBounds(), reset); ctl.higgs.follow(); return; }   // 무대: 걷기는 화면 안에서
    if (ctl.stage) placeChar(homeBounds());                         // 무대에서 나옴(돌아다니기 끔 등) → 보통 창으로
    const b = roamBounds();
    moveTo(ctl.widget, b.x, b.y, b.width, b.height);   // 눈금에 맞춰
    ctl.higgs.follow();   // Higgsfield 창이 위젯 옆을 따라감(자리를 따로 정하지 않았을 때)
  }

  Object.assign(ctl, {
    computeDefaultAnchor, displayOf, currentAnchor, boundsFor, bodyRect, anchorFromBounds, workArea, forWidget, sendArea,
    homeBounds, stageWanted, charRect, placeChar, placeWidget,
  });
}

module.exports = { install };
