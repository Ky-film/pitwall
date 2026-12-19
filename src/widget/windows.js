'use strict';
/**
 * src/widget/windows.js — 위젯 창과 유령 창 만들기 · 첫 크기 기다리기 · 유령 그림 넣고 움직이기.
 *
 * 맡은 일:
 *   - 위젯 창(ensureWidget) — 틀 없음 · 투명 · 항상 위 · 작업 표시줄에 안 보임. 내용 크기는 화면(renderer/widget-live.js reportSize)이 재서 알려 줌.
 *   - 유령 창(ensureGhost · hideGhost) — 허브↔위젯 바꾸기 모션에 쓰는 그림 창. 쓴 뒤 20초 동안 안 쓰면 없앰.
 *   - 위젯을 보이기 전에 처음 화면으로 다 그려 두기(prepareWidget · waitSize).
 *   - 유령 창에 그림을 넣고(loadGhost) 움직이기(playGhost).
 * 누가 부르나: src/widget-window.js가 install(ctl)로 붙임 — 그 뒤에는 ctl.ensureWidget() 처럼 부름.
 * 조심할 것: 상태는 모두 ctl(위젯 컨트롤러의 상자 — src/widget-window.js 머리 주석)에 있다. 창 사건 안에서는 늘 ctl.widget으로 읽는다.
 */
const { BrowserWindow } = require('electron');
const path = require('path');
const { pageOpts } = require('../main/lang');   // 화면 주소에 언어(?lang=)
const { wait, alive, logConsole } = require('./geom');

/** ctl에 위젯 창 · 유령 창 만들기와 유령 그림 움직이기(ensureWidget · ensureGhost · hideGhost · loadGhost · playGhost · prepareWidget · waitSize)를 붙임 */
function install(ctl) {
  // ── 창 만들기 ─────────────────────────────────────────────
  function ensureWidget() {
    if (alive(ctl.widget)) return ctl.widget;
    const { icon, preload, rendererDir, log, isQuitting, onVisibility, stateOut } = ctl;
    ctl.size = null;
    const widget = ctl.widget = new BrowserWindow({
      width: 308, height: 200, show: false, frame: false, transparent: true, backgroundColor: '#00000000',
      resizable: false, maximizable: false, minimizable: false, fullscreenable: false,
      alwaysOnTop: ctl.onTop(), skipTaskbar: true, hasShadow: false, icon, title: '위젯',   // 항상 위: 설정 widgetOnTop(12-18 — 위젯 윗줄 핀)
      // 윈도우 '두꺼운 창틀'(WS_THICKFRAME) 끔 — 켜 두면 투명 창을 옮길 때 둘레에 창틀·테두리가 잠깐 그려져
      //   '움직일 때 상자 + 깜박임'으로 보였음 (12-12 07:15·19:08). 위젯은 크기를 창틀로 바꾸지 않으니 필요 없음
      thickFrame: false,
      webPreferences: { preload, contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false },
    });
    // 윈도우에서 '항상 위'를 작업 표시줄 위 단계로(전체 화면 앱 위에는 안 뜸)
    ctl.applyOnTop(widget);
    // 맥: 데스크톱(스페이스)을 바꾸거나 다른 앱이 전체 화면이어도 위젯이 따라오게 (12-13 맥 검수)
    if (process.platform === 'darwin') {
      try { widget.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true }); } catch {}
    }
    logConsole(widget, '위젯 화면');
    log.attachWindow(widget, '위젯');
    widget.loadFile(path.join(rendererDir, 'widget.html'), pageOpts()).catch((e) => console.error('[위젯] 화면 불러오기 실패', e.message));
    widget.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    // 화면 프로세스가 죽으면 다시 불러옴(5분에 3번까지) — 빈 투명 창으로 남지 않게
    { const w = widget, times = [];
      w.webContents.on('render-process-gone', (_e, d) => {
        if (d?.reason === 'clean-exit' || isQuitting() || !alive(w)) return;
        const now = Date.now();
        while (times.length && now - times[0] > 5 * 60000) times.shift();
        if (times.length >= 3) return;
        times.push(now);
        setTimeout(() => { if (alive(w)) { ctl.size = null; w.webContents.reload(); } }, 500);
      }); }
    // 다시 불러올 때마다 상태를 새로 보냄(once가 아니라 on)
    widget.webContents.on('did-finish-load', () => {
      if (alive(ctl.widget)) { ctl.lastArea = ''; ctl.widget.webContents.send('state', ctl.forWidget(stateOut())); ctl.sendArea(); }
    });
    // Alt+F4 등으로 닫으면: 끝내는 중이 아니면 허브로 돌아가기
    widget.on('close', (e) => { if (!isQuitting()) { e.preventDefault(); ctl.exit(); } });
    widget.on('closed', () => { ctl.widget = null; });
    for (const ev of ['show', 'hide']) {
      widget.on(ev, () => { onVisibility(); if (alive(ctl.widget)) ctl.widget.webContents.send('widget:visible', ev === 'show'); });
    }
    return widget;
  }

  function ensureGhost() {
    clearTimeout(ctl.ghostKill);
    if (alive(ctl.ghost)) return ctl.ghost;
    const { preload, rendererDir, log } = ctl;
    const ghost = ctl.ghost = new BrowserWindow({
      width: 100, height: 100, show: false, frame: false, transparent: true, backgroundColor: '#00000000',
      resizable: false, focusable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false, thickFrame: false,
      maximizable: false, minimizable: false, fullscreenable: false,
      webPreferences: { preload, contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false },
    });
    try { ghost.setAlwaysOnTop(true, 'floating'); } catch {}
    ghost.setIgnoreMouseEvents(true);   // 모션 중 눌러도 아래로 통과
    logConsole(ghost, '유령 화면');
    log.attachWindow(ghost, '유령');
    ghost.loadFile(path.join(rendererDir, 'ghost.html')).catch(() => {});
    ghost.on('closed', () => { ctl.ghost = null; });
    // 화면 프로세스가 죽은 유령 창을 계속 쓰면 전환마다 0.8초씩 헛기다림 → 없애고 다음 전환 때 새로 만듦
    { const g = ghost; g.webContents.on('render-process-gone', () => { if (alive(g)) g.destroy(); }); }
    return ghost;
  }

  /** 유령 창은 쓴 뒤 20초 동안 쓰지 않으면 없앰(숨겨 둔 채 메모리 40~60MB를 계속 쓰던 것 — 12-12 07:20) */
  function hideGhost() {
    if (!alive(ctl.ghost)) return;
    ctl.ghost.hide();
    ctl.ghost.webContents.send('ghost:clear');
    clearTimeout(ctl.ghostKill);
    ctl.ghostKill = setTimeout(() => { if (alive(ctl.ghost) && !ctl.ghost.isVisible() && !ctl.busy) ctl.ghost.destroy(); }, 20000);
  }

  /**
   * 유령 창에 그림을 넣고 다 풀릴 때까지(최대 800ms) 기다림.
   *   win: 유령 창 자리 · from/to: 그림의 시작·끝 자리(화면 좌표) · 둘 다 주면 '자리 모드'
   *   자리 모드: 창은 win(시작·끝을 다 덮음)에 한 번만 놓고 그림만 화면 안에서 움직임(ghost.js)
   */
  async function loadGhost(img, win, radius, from, to) {
    const g = ensureGhost();
    if (g.webContents.isLoading()) await Promise.race([new Promise((r) => g.webContents.once('did-finish-load', r)), wait(1500)]);
    const ready = new Promise((r) => { ctl.ghostReady = r; setTimeout(() => r(false), 800); });
    g.setBounds(win);
    const rel = (r) => (r ? { x: r.x - win.x, y: r.y - win.y, width: r.width, height: r.height } : null);
    // 그림은 둘 중 큰 쪽에 놓음(큰 화면이 확대돼 흐려지지 않게)
    const big = from && to ? (from.width * from.height >= to.width * to.height ? from : to) : null;
    g.webContents.send('ghost:img', { url: img, radius, place: rel(big), from: rel(from), to: rel(to) });
    ctl.ghostRel = { from: rel(from), to: rel(to) };
    return ready;
  }

  /** 유령 움직임 하나: 자리 모드면 화면 안 애니메이션이 끝날 때까지, 아니면 창째 옮김(다른 모니터로 갈 때) */
  async function playGhost(from, to, radius, opacity, placed) {
    const { motionMs } = ctl;
    if (placed) {
      const done = new Promise((r) => { ctl.ghostDoneFn = r; setTimeout(r, motionMs + 400); });
      if (alive(ctl.ghost)) ctl.ghost.webContents.send('ghost:play', { ms: motionMs, radius, opacity, from: ctl.ghostRel.from, to: ctl.ghostRel.to });
      await done;
      ctl.ghostDoneFn = null;
    } else {
      if (alive(ctl.ghost)) ctl.ghost.webContents.send('ghost:play', { ms: motionMs, radius, opacity });
      await ctl.tween(ctl.ghost, from, to, motionMs);
    }
  }

  /**
   * 위젯을 보이기 전에 처음 화면으로 다 그려 두게 함(최대 700ms).
   *   화면이 새 크기를 먼저 보내고(widget:size) '준비됨'을 보냄 → 그 뒤의 size가 맞는 크기.
   */
  async function prepareWidget(w) {
    const first = await waitSize();
    if (!alive(w)) return first;
    await new Promise((r) => { ctl.preparedFn = r; w.webContents.send('widget:prepare'); setTimeout(r, 700); });
    ctl.preparedFn = null;
    return ctl.size || first;
  }

  /** 위젯 창 첫 크기를 기다림(최대 1.5초) */
  function waitSize() {
    if (ctl.size) return Promise.resolve(ctl.size);
    return new Promise((r) => {
      ctl.sizeWaiters.push(r);
      setTimeout(() => r(ctl.size || { w: 308, h: 200, pad: 14, radius: 12 }), 1500);
    });
  }

  Object.assign(ctl, { ensureWidget, ensureGhost, hideGhost, loadGhost, playGhost, prepareWidget, waitSize });
}

module.exports = { install };
