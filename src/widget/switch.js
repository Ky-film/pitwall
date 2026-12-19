'use strict';
/**
 * src/widget/switch.js — 허브 → 위젯(enter) · 위젯 → 허브(exit) · 켤 때 위젯으로 시작(startup).
 *
 * 맡은 일:
 *   - 바꾸기 모션 — 허브를 찍은 그림을 '유령' 창(ghost.html)에 띄우고 위젯 자리·크기로 줄이며 미끄러뜨림(약 320ms).
 *     유령 창은 시작·끝을 다 덮게 한 번만 깔고 그림만 transform으로 움직임(창 크기를 매 장면 바꾸면 윈도우에서 끊김 — 12-12).
 *     위젯은 보이기 전에 처음 화면으로 다 그려 둠(widget:prepare) → 보인 뒤 크기가 바뀌어 흔들리지 않음.
 *     돌아갈 땐 위젯을 찍어 허브 자리로 키움. 찍기 실패·동작 줄이기면 그냥 흐려졌다 나타나기.
 *   - 위젯 모드를 설정 widgetMode에 저장 → 다음에 켤 때 위젯으로 시작.
 *   - 창과 위젯을 함께 보기(keepHub · hubToFront).
 * 누가 부르나: src/widget-window.js가 install(ctl)로 붙임 — main(트레이 · 단축키 · 시험 차례)과 위젯 IPC가 enter · exit를 부름.
 * 조심할 것:
 *   - 무엇이 실패해도 위젯이나 허브 둘 중 하나는 보이게(catch).
 *   - 모션 중(busy)에 또 누르면 무시하되, 5초 넘게 묶여 있으면 풀고 다시 함. 늦게 끝난 앞 전환이 새 전환의 잠금을 풀지 않게(moveSeq).
 */
const { app, screen } = require('electron');
const { FADE_MS, inset, wait, alive, gridOf, fitRect } = require('./geom');

/** ctl에 허브 ↔ 위젯 바꾸기(keepHub · hubToFront · enter · exit · startup)를 붙임 */
function install(ctl) {
  /**
   * 창과 위젯을 함께 보기(설정 widgetKeepHub, 12-15 19:39)
   *   꺼짐(기본): 위젯으로 바꾸면 창이 숨고, 위젯에서 돌아오면 위젯이 숨음(서로 바뀌는 모션).
   *   켜짐: 위젯은 창과 따로 켜고 끔 — 창의 '위젯' 단추·단축키가 켜기/끄기, 위젯의 '창으로'는 창을 앞으로만 가져옴. 바뀌는 모션 없음.
   */
  const keepHub = () => !!ctl.store.settings.widgetKeepHub;
  /** 허브 창을 앞으로(위젯은 그대로) */
  function hubToFront() {
    const hub = ctl.getHub();
    if (!alive(hub)) return false;
    try { hub.setOpacity(1); } catch {}
    if (hub.isMinimized()) hub.restore();
    hub.show(); hub.focus();
    ctl.onVisibility();
    return true;
  }

  // ── 허브 → 위젯 ───────────────────────────────────────────
  async function enter({ reduced } = {}) {
    const { store, log, higgs, stateOut, onVisibility } = ctl;
    if (ctl.busy && Date.now() - ctl.busySince < 5000) return false;
    const stuck = ctl.busy;   // 앞 전환이 5초 넘게 안 끝남 → active가 이미 바뀌어 있어도 다시 하게 둠(제미나이 검수 2번)
    if (ctl.active && !stuck && keepHub()) return exit({ reduced });   // 함께 보기: 켜져 있으면 끔(창은 그대로)
    if (ctl.active && !stuck) {
      // 위젯 모드인데 허브가 같이 떠 있음(위젯의 '설정'으로 띄운 것) → 허브만 숨김
      const hub = ctl.getHub();
      if (alive(hub) && hub.isVisible()
        && ((alive(ctl.widget) && ctl.widget.isVisible()) || higgs.shown())) { hub.hide(); onVisibility(); return true; }
      return false;
    }
    if (stuck) log.warn('[위젯] 앞 전환이 5초 넘게 끝나지 않아 풀고 다시 함');
    const my = ++ctl.moveSeq;
    ctl.busy = true; ctl.busySince = Date.now();
    ctl.bodyClosed = false;   // 지난번 ✕는 이번 위젯 모드에 안 이어짐
    ctl.lastShow = ctl.store.settings.widgetShow;
    const t = ctl.stepTimer('위젯으로');
    try {
      const hub = ctl.getHub();
      const hubShown = alive(hub) && hub.isVisible() && !hub.isMinimized();
      ctl.defaultAnchor = ctl.computeDefaultAnchor();   // 허브가 지금 있는 모니터 기준
      ctl.roamOff = { x: 0, y: 0 };
      ctl.active = true;
      store.setSettings(store.settings.widgetUsed ? { widgetMode: true } : { widgetMode: true, widgetUsed: true });   // widgetUsed = 써 본 적 있음(아래 warm)
      const w = ctl.ensureWidget();
      const keep = keepHub();   // 함께 보기: 창은 그대로 두고 위젯만 나타남
      const body = ctl.bodyOn();    // 'Higgsfield 창만'이면 위젯은 그려 두기만(보이지 않음) — 모션도 없음
      const motion = hubShown && !ctl.reducedMotion(reduced) && !keep && body;
      // 위젯을 처음 화면으로 다 그려 두기 · 허브 찍기를 함께
      const [sz, shot] = await Promise.all([
        ctl.prepareWidget(w).then((v) => { t.mark('위젯준비'); return v; }),
        motion ? ctl.snapshot(hub, null, !!store.settings.floatFrame).then((v) => { t.mark('허브찍기'); return v; }) : Promise.resolve(null),
      ]);
      const target = fitRect(ctl.boundsFor(ctl.currentAnchor(), sz));   // 캐릭터 자리(무대면 창은 이보다 넓음 — placeChar)
      ctl.placeChar(target);
      { const d = screen.getDisplayMatching(target); log.event('[위젯] 화면 배율', { scale: d.scaleFactor, grid: gridOf(d.scaleFactor || 1) }); }   // 상자 원인 확인용
      // 걸을 때 '흰 바탕 + 흐린 몸' 상자(12-13 03:44 녹화) 원인 확인용 — 그림을 GPU로 그리는지(소프트웨어면 다시 칠하기가 느림)
      try {
        const g = app.getGPUFeatureStatus();
        log.event('[위젯] GPU', { gpu_compositing: g.gpu_compositing, rasterization: g.rasterization, '2d_canvas': g['2d_canvas'] });
      } catch {}
      try { w.setOpacity(0); } catch {}

      let ghostUsed = false;
      if (motion && shot) {
        const from = hub.getContentBounds();
        const to = inset(target, sz.pad);
        const win = ctl.unionIfSameDisplay(from, to);
        const ok = win ? await ctl.loadGhost(shot, win, 8, from, to) : await ctl.loadGhost(shot, from, 8);
        t.mark('유령그림');
        if (ok !== false && alive(ctl.ghost)) {
          ghostUsed = true;
          ctl.ghost.showInactive();
          await wait(34);   // 유령이 한 번 칠해진 뒤 허브를 숨김(빈 장면이 비치지 않게)
          if (alive(hub)) hub.hide();
          await ctl.playGhost(from, to, sz.radius, 0.9, !!win);
          t.mark('움직임');
        }
      }
      if (!ghostUsed && hubShown && !keep) {   // 찍기 실패·동작 줄이기: 허브를 흐리게 사라지게
        await ctl.fade(hub, 1, 0, FADE_MS);
        if (alive(hub)) { hub.hide(); try { hub.setOpacity(1); } catch {} }
      }
      // 위젯은 이미 다 그려져 있음 → 투명하게 보인 뒤 한두 장면 칠할 틈을 주고, 유령과 겹쳐 바뀜
      if (!alive(w)) throw new Error('위젯 창이 없어짐');
      if (body) {
        w.showInactive();
        await wait(34);
        if (ghostUsed && alive(ctl.ghost)) ctl.ghost.webContents.send('ghost:out', { ms: FADE_MS + 40 });
        await ctl.fade(w, 0, 1, FADE_MS);
        if (ghostUsed) { await wait(50); ctl.hideGhost(); }
      }
      ctl.busy = false;   // (Higgsfield 창은 전환이 끝난 것으로 보고 뜸 — wanted)
      higgs.enter(ctl.forWidget(stateOut()));   // 위젯이 다 보인 뒤 Higgsfield 창(있으면) · 'Higgsfield 창만'이면 이것만
      onVisibility();
      t.done({ ghost: ghostUsed, shot: !!shot });
      return true;
    } catch (e) {
      // 무엇이 실패해도 위젯은 보이게(허브도 위젯도 없는 상태가 되지 않게)
      console.log('[위젯] 바꾸기 실패', e.message);
      t.done({ error: e.message });
      if (alive(ctl.widget)) { try { ctl.widget.setOpacity(1); } catch {} ctl.widget.show(); }
      ctl.hideGhost();
      return false;
    } finally {
      if (ctl.moveSeq === my) ctl.busy = false;   // 늦게 끝난 앞 전환이 새 전환의 잠금을 풀지 않게
      ctl.placeWidget();   // 모션 중에 크기가 바뀌었으면 맞춤
    }
  }

  // ── 위젯 → 허브 ───────────────────────────────────────────
  async function exit({ reduced } = {}) {
    const { store, log, higgs, onVisibility } = ctl;
    if (ctl.busy && Date.now() - ctl.busySince < 5000) return false;
    const stuck = ctl.busy;
    if (!ctl.active && !stuck) return false;
    if (stuck) log.warn('[위젯] 앞 전환이 5초 넘게 끝나지 않아 풀고 다시 함');
    const my = ++ctl.moveSeq;
    ctl.busy = true; ctl.busySince = Date.now();
    const t = ctl.stepTimer('허브로');
    try {
      const hub = ctl.getHub();
      ctl.roamStop();
      ctl.dragEnd(false);        // 끄는 중에 허브로 돌아가면 끌기를 멈춤
      ctl.resizeAnchor = null;
      ctl.active = false;
      // 둘 다 띄워 두고 ✕로 하나만 닫은 채 허브로 오면: 설정 '띄울 위젯'을 남은 것으로(12-18)
      const remain = store.settings.widgetShow !== 'both' ? null
        : ctl.bodyClosed && higgs.shown() ? 'higgs'
          : higgs.userClosed() && alive(ctl.widget) && ctl.widget.isVisible() ? 'widget' : null;
      ctl.bodyClosed = false;
      higgs.exit();          // Higgsfield 창도 같이 닫힘
      store.setSettings(remain ? { widgetMode: false, widgetShow: remain } : { widgetMode: false });
      if (remain) {
        if (alive(hub)) hub.webContents.send('settings:changed', { widgetShow: remain });   // 설정 화면의 '띄울 위젯'이 바로 바뀌게
        log.event('[위젯] 남은 위젯으로 설정 바꿈', remain);
      }
      const w = alive(ctl.widget) && ctl.widget.isVisible() ? ctl.widget : null;
      const keep = keepHub();   // 함께 보기: 위젯만 흐려지며 꺼짐(창은 건드리지 않음)
      const motion = !!w && alive(hub) && !ctl.reducedMotion(reduced) && !keep;
      const pad = ctl.size?.pad || 0;
      let ghostUsed = false;
      if (motion) {
        const wb = ctl.charRect();   // 무대면 캐릭터가 지금 있는 자리
        const win0 = w.getBounds();
        const face = { x: wb.x - win0.x + pad, y: wb.y - win0.y + pad, width: wb.width - 2 * pad, height: wb.height - 2 * pad };
        const shot = await ctl.snapshot(w, face, true);
        t.mark('위젯찍기');
        if (shot) {
          const from = inset(wb, pad);
          const to = hub.getContentBounds();   // 허브는 숨겨 둔 동안 자리·최대화 상태가 그대로 → 그 안쪽 자리로 커짐
          const win = ctl.unionIfSameDisplay(from, to);
          const ok = win ? await ctl.loadGhost(shot, win, ctl.size?.radius || 12, from, to) : await ctl.loadGhost(shot, from, ctl.size?.radius || 12);
          if (ok !== false && alive(ctl.ghost)) {
            ghostUsed = true;
            ctl.ghost.showInactive();
            await wait(34);
            if (alive(w)) w.hide();
            await ctl.playGhost(from, to, 8, 0.9, !!win);
            t.mark('움직임');
          }
        }
      }
      if (!ghostUsed && w) { await ctl.fade(w, 1, 0, FADE_MS); }
      if (alive(ctl.widget)) { ctl.widget.hide(); try { ctl.widget.setOpacity(1); } catch {} }
      ctl.roamOff = { x: 0, y: 0 };   // 다음에 위젯으로 오면 홈에서 시작
      if (ctl.stage && alive(ctl.widget)) {
        ctl.stage = null; ctl.widget.setIgnoreMouseEvents(false); ctl.widget.webContents.send('widget:stage', { on: false });
      }
      if (alive(hub) && !keep) {
        try { hub.setOpacity(1); } catch {}
        hub.show(); hub.focus();
      }
      if (ghostUsed) {   // 허브가 한 번 칠해진 뒤 유령이 흐려지며 걷힘
        await wait(60);
        if (alive(ctl.ghost)) ctl.ghost.webContents.send('ghost:out', { ms: FADE_MS });
        await wait(FADE_MS + 20);
        ctl.hideGhost();
      }
      onVisibility();
      t.done({ ghost: ghostUsed });
      return true;
    } catch (e) {
      console.log('[위젯] 돌아가기 실패', e.message);
      t.done({ error: e.message });
      const hub = ctl.getHub();
      if (alive(hub)) { try { hub.setOpacity(1); } catch {} hub.show(); }
      ctl.hideGhost();
      return false;
    } finally {
      if (ctl.moveSeq === my) ctl.busy = false;
    }
  }

  /** 앱을 켤 때 위젯 모드로 끝냈었으면: 허브는 숨긴 채로, 위젯만 그 자리에 바로 */
  async function startup() {
    if (!ctl.store.settings.widgetMode) return;
    ctl.active = true;
    ctl.busy = true;
    ctl.bodyClosed = false;
    ctl.lastShow = ctl.store.settings.widgetShow;
    try {
      const w = ctl.ensureWidget();
      const sz = await ctl.waitSize();
      ctl.defaultAnchor = ctl.computeDefaultAnchor();
      ctl.placeChar(fitRect(ctl.boundsFor(ctl.currentAnchor(), sz)));
      if (ctl.bodyOn()) w.showInactive();   // 'Higgsfield 창만'이면 위젯은 자리만 잡아 둠
      ctl.busy = false;
      ctl.higgs.enter(ctl.forWidget(ctl.stateOut()));
      ctl.onVisibility();   // (함께 보기면 허브 창은 main이 평소처럼 보임 — createWindow의 ready-to-show)
    } finally { ctl.busy = false; }
  }

  /**
   * 위젯 창을 미리 만들어 둠(숨긴 채) — 위젯을 써 본 사람에게만(설정 widgetUsed), 앱을 켜고 조금 뒤에.
   *   그날 첫 '위젯으로'는 창을 새로 만들고 화면을 불러오느라 늦었음(12-17 노트북 검수: 2.2초 가운데 '위젯준비'가 1초 · 둘째부터는 0.6초대).
   *   미리 만든 창은 '허브로' 돌아온 뒤와 같은 상태(살아 있고 숨겨짐) — 한 번 쓰면 어차피 남는 창이라 메모리를 더 쓰지는 않고 앞당길 뿐.
   *   위젯을 안 쓰는 사람에게는 만들지 않음. 유령 창은 미리 만들지 않음(쓴 뒤 20초면 없애기로 한 창 — windows.js ensureGhost)
   */
  function warm(delay = 4000) {
    if (!ctl.store.settings.widgetUsed) return;
    setTimeout(() => {
      if (ctl.isQuitting() || ctl.busy || alive(ctl.widget)) return;   // 이미 있음(위젯 모드로 시작 · 그새 바꿈)
      try { ctl.ensureWidget(); ctl.log.event('[위젯] 창을 미리 만들어 둠'); } catch (e) { ctl.log.warn('[위젯] 미리 만들기 실패', e.message); }
    }, delay);
  }

  Object.assign(ctl, { keepHub, hubToFront, enter, exit, startup, warm });
}

module.exports = { install };
