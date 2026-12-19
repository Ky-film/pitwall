'use strict';
/**
 * src/widget/drag-roam.js — 위젯 끌어 옮기기 · 돌아다니기 · 자리 처음으로.
 *
 * 맡은 일:
 *   - 끌어 옮기기(dragStart · dragEnd) — 화면이 누름·뗌을 알려 주면 16ms마다 마우스를 따라 창을 옮김. 놓으면 그 자리가 새 홈(widgetPos).
 *     (-webkit-app-region: drag 를 쓰면 윈도우·맥에서 두 번 누르기가 화면에 오지 않아서 직접 함)
 *   - 돌아다니기(12-12, 캐릭터 — roamMove · roamStop): 화면(widget-pet.js)이 'widget:roam' {dx, dy, speed}로 '어디로 얼마나'만 청하면
 *     여기서 홈(widgetPos 자리) 반지름 200px·작업 영역 안으로 당겨(renderer/widget-roam.js clampOffset) 16ms마다 창을 옮김.
 *     홈에서 떨어진 거리 = ctl.roamOff. 무대(geom.js 주석)일 때는 화면이 스스로 걸음.
 *   - 위젯 자리·크기 처음으로(resetPos).
 * 누가 부르나: src/widget-window.js가 install(ctl)로 붙임 — 위젯 IPC(widget:dragStart · widget:roam …)와 시험 차례(reset)가 부름.
 * 조심할 것: 뗌 소식을 못 받아도 1분 뒤 멈춘다(dragging.guard).
 */
const { screen } = require('electron');
const Roam = require('../../renderer/widget-roam');
const { TICK, DRAG_SLOP, ROAM_RADIUS, lerp, alive, moveTo } = require('./geom');

/** 위젯 컨트롤러 ctl에 끌어 옮기기 · 돌아다니기 함수(roamStop · roamMove · dragStart · dragEnd · resetPos)를 붙임 — 기준 자리 · 시간 상태는 모두 ctl에 둠 */
function install(ctl) {
  // ── 돌아다니기 ────────────────────────────────────────────
  function roamStop() {
    if (!ctl.roamJob) return;
    const job = ctl.roamJob;
    ctl.roamJob = null;
    clearInterval(job.timer);
    job.resolve({ ok: true, stopped: true, off: { ...ctl.roamOff } });
  }

  /** 홈 둘레로 걷기 — 다 걷거나 멈추면 { ok, off(홈에서 거리), ms } */
  function roamMove(o) {
    roamStop();
    if (ctl.stage) return Promise.resolve({ ok: false, off: { ...ctl.roamOff } });   // 무대: 화면이 스스로 걸음
    if (!alive(ctl.widget) || !ctl.size || ctl.busy || ctl.dragging || !ctl.active || !ctl.widget.isVisible()) {
      return Promise.resolve({ ok: false, off: { ...ctl.roamOff } });
    }
    const body = ctl.bodyRect(ctl.homeBounds());   // 보이는 몸 기준(투명 여백은 화면 밖으로 나가도 됨)
    const want = { x: ctl.roamOff.x + (Number(o?.dx) || 0), y: ctl.roamOff.y + (Number(o?.dy) || 0) };
    const to = Roam.clampOffset(want, { radius: ROAM_RADIUS, home: body, area: screen.getDisplayMatching(body).workArea });
    const from = { ...ctl.roamOff };
    const dist = Math.hypot(to.x - from.x, to.y - from.y);
    if (dist < 1) return Promise.resolve({ ok: true, off: from, ms: 0 });
    const speed = Math.min(200, Math.max(10, Number(o?.speed) || 40));   // px/초
    const ms = (dist / speed) * 1000;
    return new Promise((resolve) => {
      const t0 = Date.now();
      const job = { resolve };
      const step = () => {
        if (ctl.roamJob !== job) return;
        if (!alive(ctl.widget)) { roamStop(); return; }
        const t = Math.min(1, (Date.now() - t0) / ms);
        ctl.roamOff = { x: Math.round(lerp(from.x, to.x, t)), y: Math.round(lerp(from.y, to.y, t)) };
        const home = ctl.homeBounds();
        moveTo(ctl.widget, home.x + ctl.roamOff.x, home.y + ctl.roamOff.y, home.width, home.height);   // 눈금에 맞춰(geom.js '눈금 맞추기')
        if (ctl.sizeLog) { const gb = ctl.widget.getBounds(); ctl.sizeLog.add(`${gb.width}x${gb.height}`); }
        if (t >= 1) { ctl.roamJob = null; clearInterval(job.timer); resolve({ ok: true, off: { ...ctl.roamOff }, ms: Math.round(ms) }); }
      };
      ctl.roamJob = job;
      job.timer = setInterval(step, TICK);
      step();
    });
  }

  // ── 끌어 옮기기 — 화면이 누름·뗌을 알려 주면 16ms마다 마우스를 따라 창을 옮김 ──
  function dragStart(walk) {
    if (!alive(ctl.widget) || ctl.busy) return;
    if (ctl.stage && walk) ctl.stage.walk = { x: Number(walk.x) || 0, y: Number(walk.y) || 0 };
    dragEnd(false);
    roamStop();
    ctl.resizeAnchor = null;   // 크기 막대 끌기의 '끝' 소식을 못 받았더라도 끌어 옮긴 자리가 이기게
    const start = screen.getCursorScreenPoint();
    const origin = ctl.widget.getBounds();
    const dragging = ctl.dragging = { start, origin, moved: false, guard: setTimeout(() => dragEnd(true), 60000) };   // 뗌 소식을 못 받아도 1분 뒤 멈춤
    dragging.timer = setInterval(() => {
      if (!alive(ctl.widget)) return dragEnd(false);
      const p = screen.getCursorScreenPoint();
      const dx = p.x - start.x, dy = p.y - start.y;
      if (!ctl.dragging.moved && Math.abs(dx) < DRAG_SLOP && Math.abs(dy) < DRAG_SLOP) return;
      ctl.dragging.moved = true;
      moveTo(ctl.widget, origin.x + dx, origin.y + dy, origin.width, origin.height);
    }, TICK);
  }
  function dragEnd(save = true) {
    if (!ctl.dragging) return;
    clearInterval(ctl.dragging.timer);
    clearTimeout(ctl.dragging.guard);
    const moved = ctl.dragging.moved;
    ctl.dragging = null;
    if (!save || !moved || !alive(ctl.widget) || !ctl.size) return;
    const anchor = ctl.anchorFromBounds(ctl.charRect(), ctl.size.pad);
    ctl.store.setSettings({ widgetPos: anchor });
    ctl.roamOff = { x: 0, y: 0 };   // 끌어 둔 자리가 새 홈
    ctl.placeWidget();   // 화면 밖으로 조금 나갔으면 안으로 당김
    ctl.sendArea();      // 다른 모니터로 옮겼으면 캐릭터 크기 한계가 바뀜
  }

  function resetPos() {
    // 자리와 끌어서 바꾼 크기 모두 처음으로(07:17) — 크기는 다시 화면에 맞춰 자동 · 가로·세로 따로 정한 것(widgetBox)과 Higgsfield 창 자리도(12-16) · Higgsfield 창 크기도(12-18)
    ctl.store.setSettings({ widgetPos: null, widgetScale: 1, widgetScaleAuto: true, widgetBox: {}, widgetHiggsPos: null, widgetHiggsSoloPos: null, widgetHiggsBox: {} });
    if (alive(ctl.widget)) ctl.widget.webContents.send('state', ctl.forWidget(ctl.stateOut()));
    roamStop();
    ctl.roamOff = { x: 0, y: 0 };
    ctl.defaultAnchor = ctl.computeDefaultAnchor();
    ctl.placeWidget();
    ctl.higgs.resetPos();
    return true;
  }

  Object.assign(ctl, { roamStop, roamMove, dragStart, dragEnd, resetPos });
}

module.exports = { install };
