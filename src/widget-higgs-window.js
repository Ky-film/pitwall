'use strict';
/**
 * widget-higgs-window.js — 위젯 모드의 Higgsfield 작은 창 (12-16 00:27)
 *
 * 왜 따로 창인가: 위젯(목록 · 띠 · 하나 · 배터리)은 5시간 · 주간 '한도 %' 중심 화면이라 크레딧으로 쓰는 Higgsfield가 맞지 않음.
 *   그래서 위젯 옆에 크레딧 · 생성물 중심의 작은 창을 하나 더 띄운다. 화면은 renderer/widget-higgs.html · .js · .css.
 *
 * 언제 뜨나: 위젯 모드이고 + 설정 widgetShow가 'both'(기본) 또는 'higgs'이고 + 숨기지 않은 Higgsfield 계정이 있을 때
 *   (renderer/higgs-calc.js showOf). 'both'면 위젯이 보인 뒤에, 'higgs'(Higgsfield 창만 — 12-16 05:30)면 위젯 없이 혼자.
 *   위젯 모드를 나가면(exit) 창을 없앰(메모리를 잡고 있지 않게). 다시 들어오면 새로 만듦.
 * 성질은 위젯 창과 같게: 틀 없음 · 투명 · 항상 위 · 작업 표시줄에 안 보임 · 끌어서 옮김(자리는 widgetHiggsPos에 '붙은 모서리'로)
 *   · 두 번 누르면 허브로(화면이 api.toHub — main의 widget:exit가 이 창도 위젯처럼 받음) · 투명도 · 테마는 화면이 상태에서 읽음.
 * 자리: 저장한 자리가 없으면 위젯 몸 옆(위젯이 화면 오른쪽 반이면 왼쪽에, 아니면 오른쪽에), 아래 끝을 위젯과 맞춤.
 *   위젯을 옮기면 따라감(저장한 자리가 없을 때만).
 *
 * 혼자 뜰 때(12-18):
 *   'Higgsfield 창만'이거나 위젯을 ✕로 닫아 이 창만 남으면 '혼자' — 자리는 widgetHiggsSoloPos(없으면 화면 오른쪽 아래).
 *   둘 다 뜰 때의 자리(widgetHiggsPos · 없으면 위젯 옆)와 따로 기억한다.
 * 크기(12-18): 화면이 면 가장자리 · 모서리를 끌어 widgetHiggsBox { w, h }를 정함.
 *   끄는 동안은 끄는 쪽의 반대 모서리를 붙듦(hold — 왼쪽 변을 끌면 오른쪽 끝이 제자리). (ins = 면 위·아래 투명 띠 — 지금은 0)
 * ✕(12-18): 화면이 higgswin:close → 이번 위젯 모드 동안 닫음 → onClosed(위젯도 없으면 모두 닫힘).
 *
 * src/widget-window.js와는 아래 묶음(opts)으로만 닿는다:
 *   store, preload, rendererDir, icon, isQuitting, log
 *   widgetBody()  지금 위젯의 보이는 몸 자리(화면 좌표) — 없으면 null
 *   anchor()      위젯의 붙은 모서리(widgetPos 또는 기본 자리) — 위젯이 아직 안 보일 때 그 자리에
 *   wanted()      위젯 쪽 조건(위젯 모드 · 위젯 보임)이 맞는지
 *   solo()        이 창 혼자인지(Higgsfield 창만 · 위젯을 닫음)
 *   soloDefault() 혼자일 때 기본 자리(화면 오른쪽 아래 붙은 모서리 — 위젯의 기본 자리와 같은 계산)
 *   onClosed()    사용자가 ✕로 이 창을 닫은 뒤
 */
const { BrowserWindow, screen, ipcMain } = require('electron');
const path = require('path');
const { pageOpts } = require('./main/lang');   // 화면 주소에 언어(?lang=)
const HiggsCalc = require('../renderer/higgs-calc');

const GAP = 10;           // 위젯 몸과 이 창 사이
const TICK = 16;
const DRAG_SLOP = 3;
const alive = (w) => !!w && !w.isDestroyed();

/** Higgsfield 작은 창 손잡이를 만든다 — opts는 머리 주석. 돌려주는 것: { registerIpc, sync, follow, send(state), … } */
function createHiggsWindow(opts) {
  const { store, preload, rendererDir, icon, isQuitting, widgetBody, wanted, anchor } = opts;
  const solo = () => !!opts.solo?.();
  const posKey = () => (solo() ? 'widgetHiggsSoloPos' : 'widgetHiggsPos');   // 혼자일 때와 둘일 때 자리를 따로
  const log = opts.log || { event() {}, warn() {}, attachWindow() {} };
  let win = null;
  let size = null;          // 화면이 알려 준 창 크기 { w, h, pad, ins: { t, b } } — ins = 면 위·아래 막대 자리(투명)
  let hold = null;          // 가장자리를 끄는 동안 붙든 면의 모서리 { x, y, ax, ay }
  let lastState = null;     // 마지막으로 받은 상태(창을 새로 만들 때 보냄)
  let dragging = null;

  function create() {
    size = null;
    win = new BrowserWindow({
      width: 280, height: 200, show: false, frame: false, transparent: true, backgroundColor: '#00000000',
      resizable: false, maximizable: false, minimizable: false, fullscreenable: false, focusable: true,
      alwaysOnTop: store.settings.widgetOnTop !== false, skipTaskbar: true, hasShadow: false, thickFrame: false, icon, title: 'Higgsfield',
      webPreferences: { preload, contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false },
    });
    opts.applyOnTop?.(win);   // 항상 위: 위젯과 같은 설정 widgetOnTop(12-18)
    if (process.platform === 'darwin') { try { win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true }); } catch {} }
    if (process.env.CU_SHOT) win.webContents.on('console-message', (e) => { if (e.level === 'error' || e.level === 'warning') console.log('[힉스 창 화면]', e.level, e.message); });
    log.attachWindow?.(win, 'Higgsfield 창');
    win.loadFile(path.join(rendererDir, 'widget-higgs.html'), pageOpts()).catch((e) => console.error('[Higgsfield 창] 화면 불러오기 실패', e.message));
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('did-finish-load', () => { if (alive(win) && lastState) win.webContents.send('state', lastState); });
    // Alt+F4 등으로 닫으면: 이번 위젯 모드 동안만 닫힘(설정은 그대로 — 다음에 위젯으로 오면 다시 뜸)
    win.on('close', (e) => { if (!isQuitting() && !closing) { e.preventDefault(); suppressed = true; destroy(); } });
    win.on('closed', () => { win = null; size = null; });
  }
  let closing = false;      // destroy() 안에서 부르는 close는 막지 않음
  let suppressed = false;   // 사용자가 이번 위젯 모드에서 창을 닫음

  function destroy() {
    dragEnd(false);
    hold = null;
    if (!alive(win)) { win = null; return; }
    closing = true;
    try { win.destroy(); } finally { closing = false; win = null; size = null; }
  }

  /** 지금 떠 있어야 하는가 */
  const shouldShow = () => !suppressed && HiggsCalc.showOf(store.settings, lastState?.accounts).win && wanted();

  /** 조건을 다시 보고 창을 만들거나 없앰 */
  function sync() {
    if (!shouldShow()) { if (alive(win)) destroy(); return; }
    if (!alive(win)) create();
    else if (size && !win.isVisible()) { place(); win.showInactive(); }
  }

  // ── 자리 ─────────────────────────────────────────────
  const insT = () => size?.ins?.t || 0, insB = () => size?.ins?.b || 0;
  const faceW = () => size.w - 2 * size.pad, faceH = () => size.h - 2 * size.pad - insT() - insB();
  /** 창 자리 → 면(그림자 자리 · 막대 자리를 뺀 판) */
  const faceOf = (b) => ({ x: b.x + size.pad, y: b.y + size.pad + insT(), width: Math.max(1, b.width - 2 * size.pad), height: Math.max(1, b.height - 2 * size.pad - insT() - insB()) });
  /** 면의 붙은 모서리(면의 가운데가 화면 오른쪽 반이면 오른쪽 끝, 아래 반이면 아래 끝) — 크기가 바뀌어도 그 모서리가 제자리 */
  function cornerOf(f) {
    const wa = screen.getDisplayMatching(f).workArea;
    const ax = f.x + f.width / 2 > wa.x + wa.width / 2 ? 'r' : 'l', ay = f.y + f.height / 2 > wa.y + wa.height / 2 ? 'b' : 't';
    return { x: ax === 'r' ? f.x + f.width : f.x, y: ay === 'b' ? f.y + f.height : f.y, ax, ay };
  }
  const validPos = (p) => !!p && Number.isFinite(p.x) && Number.isFinite(p.y);
  /** 면을 작업 영역 안으로 당긴 창 자리(left · top = 면의 왼쪽 위) */
  function fitIn(left, top) {
    const pw = faceW(), ph = faceH();
    const wa = screen.getDisplayNearestPoint({ x: Math.round(left + pw / 2), y: Math.round(top + ph / 2) }).workArea;
    const l = Math.min(Math.max(wa.x, left), wa.x + wa.width - pw), t = Math.min(Math.max(wa.y, top), wa.y + wa.height - ph);
    return { x: Math.round(l - size.pad), y: Math.round(t - size.pad - insT()), width: size.w, height: size.h };
  }
  /** 붙은 모서리 → 창 자리 */
  const fromCorner = (a) => fitIn(a.ax === 'r' ? a.x - faceW() : a.ax === 'c' ? a.x - faceW() / 2 : a.x, a.ay === 'b' ? a.y - faceH() : a.y);
  /** 끄는 중 붙든 자리 · 저장한 자리 · 혼자면 오른쪽 아래 · 아니면 위젯 옆 → 창 자리 */
  function targetBounds() {
    const pw = faceW(), ph = faceH();
    if (hold) return fromCorner(hold);
    const p = store.settings[posKey()];
    if (validPos(p)) return fromCorner(p);
    if (solo()) {
      const d = opts.soloDefault?.();
      if (d) return fromCorner(d);
    }
    const body = widgetBody();
    const a = !body && anchor ? anchor() : null;
    if (a) return fromCorner(a);   // 위젯이 아직 안 보임 — 위젯 자리에
    if (!body) {
      const wa = screen.getPrimaryDisplay().workArea;
      return fitIn(wa.x + wa.width - pw - 16, wa.y + wa.height - ph - 16);
    }
    const wa = screen.getDisplayMatching(body).workArea;
    const onRight = body.x + body.width / 2 > wa.x + wa.width / 2;
    const left = onRight ? body.x - GAP - pw : body.x + body.width + GAP;
    const top = body.y + body.height / 2 > wa.y + wa.height / 2 ? body.y + body.height - ph : body.y;   // 위젯이 아래쪽이면 아래 끝을, 위쪽이면 위 끝을 맞춤
    return fitIn(left, top);
  }
  function place() {
    if (!alive(win) || !size || dragging) return;
    const b = targetBounds(), cur = win.getBounds();
    if (b.x !== cur.x || b.y !== cur.y || b.width !== cur.width || b.height !== cur.height) win.setBounds(b);
  }
  /** 위젯이 옮겨지거나 크기가 바뀜 — 저장한 자리가 없을 때만 따라감 */
  function follow() { if (!solo() && !store.settings.widgetHiggsPos) place(); }

  // ── 끌어 옮기기(위젯 창과 같은 방식: 화면이 누름·뗌만 알리고 여기서 16ms마다 마우스를 따라감) ──
  function dragStart() {
    if (!alive(win)) return;
    dragEnd(false);
    const start = screen.getCursorScreenPoint(), origin = win.getBounds();
    dragging = { start, origin, moved: false, guard: setTimeout(() => dragEnd(true), 60000) };
    dragging.timer = setInterval(() => {
      if (!alive(win)) return dragEnd(false);
      const p = screen.getCursorScreenPoint(), dx = p.x - start.x, dy = p.y - start.y;
      if (!dragging.moved && Math.abs(dx) < DRAG_SLOP && Math.abs(dy) < DRAG_SLOP) return;
      dragging.moved = true;
      win.setBounds({ x: origin.x + dx, y: origin.y + dy, width: origin.width, height: origin.height });
    }, TICK);
  }
  function dragEnd(save = true) {
    if (!dragging) return;
    clearInterval(dragging.timer); clearTimeout(dragging.guard);
    const moved = dragging.moved;
    dragging = null;
    if (!save || !moved || !alive(win) || !size) return;
    // 붙은 모서리로 저장 — 혼자면 widgetHiggsSoloPos, 둘이면 widgetHiggsPos
    const key = posKey();
    store.setSettings({ [key]: cornerOf(faceOf(win.getBounds())) });
    place();   // 화면 밖으로 나갔으면 안으로
    log.event?.('[Higgsfield 창] 옮김', key, store.settings[key]);
  }

  function registerIpc() {
    const mine = (e) => alive(win) && e.sender === win.webContents;
    ipcMain.on('higgswin:size', (e, w, h, pad, ins) => {
      if (!mine(e)) return;
      const n = { w: Math.max(80, Math.ceil(Number(w) || 0)), h: Math.max(40, Math.ceil(Number(h) || 0)), pad: Math.max(0, Number(pad) || 0) };
      // 면 위·아래 막대 자리(투명) — 창 높이의 1/3을 넘지 않게
      const cl = (v) => Math.max(0, Math.min(n.h / 3, Number(v) || 0));
      n.ins = { t: cl(ins?.t), b: cl(ins?.b) };
      const first = !size;
      size = n;
      place();
      if (first && shouldShow()) win.showInactive();
    });
    ipcMain.on('higgswin:dragStart', (e) => { if (mine(e)) dragStart(); });
    ipcMain.on('higgswin:dragEnd', (e) => { if (mine(e)) dragEnd(true); });
    // 가장자리 · 모서리 끌기: 끄는 쪽의 반대 모서리를 붙듦 · 놓으면 저장한 자리가 있으면(또는 혼자면) 새 크기로 다시 저장
    ipcMain.on('higgswin:resize', (e, phase, dir) => {
      if (!mine(e) || !size) return;
      if (phase === 'start') {
        const f = faceOf(win.getBounds()), d = String(dir || '');
        if (d === 'bottom') { hold = { x: f.x + f.width / 2, y: f.y + f.height, ax: 'c', ay: 'b' }; return; }   // 크기 막대(혼자일 때) — 아래 가운데를 붙듦(막대가 손 밑에)
        const ax = d.includes('w') ? 'r' : 'l', ay = d.includes('n') ? 'b' : 't';
        hold = { x: ax === 'r' ? f.x + f.width : f.x, y: ay === 'b' ? f.y + f.height : f.y, ax, ay };
        return;
      }
      if (!hold) return;
      hold = null;
      const key = posKey();
      if (validPos(store.settings[key]) || solo()) store.setSettings({ [key]: cornerOf(faceOf(win.getBounds())) });
      place();
    });
    // ✕: 이번 위젯 모드 동안 닫음(설정은 그대로) → 위젯 쪽이 '모두 닫힘'인지 봄
    ipcMain.on('higgswin:close', (e) => {
      if (!mine(e)) return;
      suppressed = true;
      destroy();
      log.event?.('[Higgsfield 창] ✕로 닫음');
      opts.onClosed?.();
    });
  }

  return {
    registerIpc, sync, follow,
    /** 상태를 받음(main broadcast → 위젯과 함께) — 창이 있으면 넘기고, 떠야 할지 다시 봄 */
    send(state) { lastState = state; if (alive(win)) win.webContents.send('state', state); sync(); },
    /** 위젯 모드에 들어옴 — 지난번에 닫았어도 다시 뜨게 */
    enter(state) { suppressed = false; if (state) lastState = state; sync(); },
    /** 위젯 모드를 나감 — 같이 닫힘 */
    exit() { destroy(); },
    /** 자리 처음으로(설정 '위젯 자리·크기 처음으로') */
    resetPos() { place(); },
    /** 위젯을 ✕로 닫아 이 창만 남음 — 지금 자리를 '혼자일 때 자리'로 저장(위젯이 사라져도 이 창은 제자리) */
    pinSolo() {
      if (!alive(win) || !size || !win.isVisible()) return;
      store.setSettings({ widgetHiggsSoloPos: cornerOf(faceOf(win.getBounds())) });
    },
    /** 이번 위젯 모드에서 사용자가 이 창을 닫았는지 */
    userClosed: () => suppressed,
    /** ✕로 닫아 둔 것을 풂(설정 '띄울 위젯'을 바꿈) — 뜰지는 다음 sync가 봄 */
    reopen() { suppressed = false; },
    owns: (wc) => alive(win) && win.webContents === wc,
    shown: () => alive(win) && win.isVisible(),
    state: () => lastState,
    window: () => (alive(win) ? win : null),
  };
}

module.exports = { createHiggsWindow };
