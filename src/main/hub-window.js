'use strict';
/**
 * src/main/hub-window.js — 허브 창 만들기 · 보이기 · 다시 만들기.
 *
 * 맡은 일:
 *   - 창 하나(허브 판 + 같은 창 안의 세션 칸들)를 만들고 창 사건을 단다(createWindow).
 *     창 닫기(X) = 트레이로 숨기기 · 끌어 정한 크기 기억 · 숨긴 사이 화면이 바뀌었으면 화면 안으로 · 마우스 '뒤로' 단추.
 *   - 보이는지에 따라 읽는 간격(updateVisibility) · 허브 보이기/숨기기(showWindow · toggleWindow — 위젯 모드면 허브로 돌아감).
 *   - '칸만 띄우기'를 켜고 끌 때 같은 자리 · 크기로 창을 다시 만들기(recreateWindow — 투명 창은 만들 때만 정할 수 있어서).
 * 누가 부르나: main.js(app.whenReady · second-instance · activate) · tray.js · settings-apply.js(칸만 띄우기) · 위젯(onVisibility).
 * 조심할 것:
 *   - 창을 다시 만들면 S.win이 바뀐다 — 다른 모듈은 창을 붙들어 두지 말고 늘 S.win으로 읽는다.
 *   - 창 사건을 다는 차례(close → will-resize → resized → show/restore → app-command → 링크 막기 → 보임 바뀜)를 바꾸지 않는다.
 */
const { BrowserWindow } = require('electron');
const path = require('path');
const { pageOpts } = require('./lang');   // 화면 주소에 언어(?lang=)
const S = require('./state');
const { ROOT, ICON, IS_MAC, BAR_H, FLOAT, guessBg } = require('./common');
const { appName } = require('./status');
const { rescueIfOffScreen, placeTopRight } = require('./window-fit');
const { shrinkBackAfterRooms } = require('./rooms-size');
const { roomBack, roomClose, reviveOnCrash } = require('./rooms');
const { kickCursorWatch } = require('./cursor-watch');

/**
 * 허브 창(S.win) 만들기 — bounds가 있으면 그 자리로(recreateWindow). 크기는 저장한 windowSize(없으면 1000×640) · 칸만 띄우기(FLOAT)면 틀 없는 투명 창. 닫기(X)는 끝내지 않고 트레이로 숨김 · 끄는 크기는
 *   기억 · 화면이 죽으면 다시 불러옴
 */
function createWindow(bounds) {
  const { store, log } = S;
  const saved = store.settings.windowSize; // 사용자가 끌어서 정한 크기(없으면 화면이 처음 크기를 알려 줌)
  const bg = guessBg();
  const float = FLOAT();
  const win = S.win = new BrowserWindow({
    width: saved?.w || 1000,
    height: saved?.h || 640,
    useContentSize: true,
    minWidth: 360,
    minHeight: 260,
    show: false,
    icon: ICON,
    title: appName(),
    backgroundColor: bg,
    // 윈도우: 제목줄을 판과 같은 색으로(오른쪽에 최소화·닫기 단추만) / 맥: 신호등 단추를 판 위에
    // 칸만 띄우기: 틀 없음 + 투명(창 단추는 화면이 그림) / 아니면 윈도우는 판 색 제목줄 + 오른쪽 창 단추, 맥은 신호등
    ...(float
      ? { frame: false, transparent: true, backgroundColor: '#00000000', hasShadow: false }
      : IS_MAC
        ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 14, y: 12 } }
        : { titleBarStyle: 'hidden', titleBarOverlay: { color: bg, symbolColor: bg === '#121212' ? '#bdbdbd' : '#3c3c3c', height: BAR_H } }),
    alwaysOnTop: store.settings.alwaysOnTop,
    webPreferences: {
      preload: path.join(ROOT, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  if (bounds) win.setBounds(bounds);
  else placeTopRight(true);   // 새로 뜨는 창은 모니터 오른쪽 위에(12-17). 다시 만드는 창(bounds)은 있던 자리 그대로
  log.attachWindow(win, '허브');
  win.loadFile(path.join(ROOT, 'renderer', 'index.html'), pageOpts()).catch((e) => console.error('[허브] 화면 불러오기 실패', e.message));
  reviveOnCrash(win, '허브');
  // 위젯 모드로 켜졌으면(또는 위젯 모드 중 창을 다시 만들면) 허브는 숨긴 채로
  //   위젯 모드로 켜졌어도 '창과 함께 보기'면 창도 보임
  win.once('ready-to-show', () => { if (!S.widget?.active() || store.settings.widgetKeepHub) win.show(); });

  // 창 닫기(X) = 트레이로 숨기기. 끝내기는 트레이 메뉴에서.
  win.on('close', (e) => {
    if (!S.quitting) { e.preventDefault(); win.hide(); }
  });

  // 사용자가 창 가장자리를 끄는 동안에는 '높이를 내용에 맞추기'가 끼어들지 않게 (12-13 09:03)
  win.on('will-resize', () => { S.nativeSizing = true; });
  // 다 끌면 그 크기를 기억한다 (방을 보려고 키운 크기는 판 크기로 기억하지 않음)
  win.on('resized', () => {
    const byHand = S.nativeSizing;
    S.nativeSizing = false;
    if (S.roomsShown) return;
    // 세션 칸 때문에 허브가 키우고 줄인 크기는 저장하지 않음 — 맥은 resized가 늦게 와서, 키운 크기가 '고정 창 크기'로 저장되면
    //   그 뒤로 세션을 접어도 창이 그 크기로 돌아가 칸 양옆에 빈 곳이 남았음(12-19)
    if (!byHand && Date.now() < (S.sizeQuietUntil || 0)) return;
    const [w, h] = win.getContentSize();
    store.setSettings({ windowSize: { w: w - S.railAdded, h } });   // 접은 세션 목록 몫은 빼고 기억(목록이 없을 때의 창 크기)
    console.log(`[창 크기] 저장 ${w - S.railAdded}×${h} (${byHand ? '끌어서' : '저절로'})`);
    if (byHand) S.sessionUserH = h;   // 이번에 켜 있는 동안만 이 높이를 넘겨 키우지 않음
  });
  // 숨겨 둔 사이 모니터가 빠졌거나 해상도가 바뀌었으면, 다시 보일 때 남은 화면 안으로(트레이 '열기' · 위젯에서 돌아오기 · 최소화에서 되돌리기)
  win.on('show', rescueIfOffScreen);
  win.on('restore', rescueIfOffScreen);
  // 마우스 '뒤로' 단추 (윈도우) — 마지막으로 누른 방에서 뒤로
  win.on('app-command', (_e, cmd) => {
    if (cmd === 'browser-backward' && S.lastFocusedRoom && S.rooms.has(S.lastFocusedRoom)) roomBack(S.lastFocusedRoom);
  });

  // 판 안의 바깥 주소 링크는 앱 안에서 열지 않는다
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  // 창이 보이는지 → 세션 목록 읽는 간격(보일 때 20초 · 숨겼을 때 2분)
  for (const ev of ['show', 'hide', 'minimize', 'restore']) win.on(ev, updateVisibility);
}

/** 허브나 위젯 중 하나라도 보이면 '보임' (위젯이 떠 있으면 작업 중 표시가 늦지 않게) */
function updateVisibility() {
  const { win } = S;
  const hub = !!win && !win.isDestroyed() && win.isVisible() && !win.isMinimized();
  S.poller?.setVisible(hub || !!S.widget?.shown());
  kickCursorWatch();   // 창이 보이게 됐으면 마우스 자리 감시(칸만 띄우기 · 윗줄 자동 숨김)를 바로 한 번 — 쉬는 동안에는 1초마다만 봄
}

/** '칸만 띄우기'를 켜고 끌 때: 창을 같은 자리·크기로 다시 만든다(투명 창은 만들 때만 정할 수 있어서). 방은 닫힘 */
function recreateWindow() {
  if (!S.win || S.win.isDestroyed()) return;
  for (const id of [...S.rooms.keys()]) roomClose(id);
  // 방을 보려고 키운 창이면 열기 전 크기로 먼저 되돌림 — 전에는 키운 크기 그대로 새 창이 떠서, 방은 닫혔는데 창만 화면을 채운 채 남았음(12-16 검수)
  shrinkBackAfterRooms();
  const b = S.win.getBounds();
  // 새 화면에는 커서가 창 안인지를 다시 알림(같은 값이면 보내지 않아, 메뉴바 자동 숨김이 커서를 뺐다 넣을 때까지 접혀 있었음)
  S.floatInside = S.barHover = S.floatProbe = null;
  const old = S.win;
  old.removeAllListeners('close');
  S.glassOn = false;   // 새 창에는 창 재질이 없음 — 옛 창의 상태로 '재질 끄기'를 부르지 않게(제미나이 검수 17번)
  createWindow(b);
  old.destroy();
}

/** 허브 보이기 — 위젯 모드면 위젯에서 허브로 돌아감(모션) */
function showWindow() {
  const { widget, win, store } = S;
  if (widget?.active() && !store.settings.widgetKeepHub) { widget.exit(); return; }   // 함께 보기면 위젯은 그대로 두고 창만
  if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
}
/** 트레이 아이콘 누르기 — 위젯 모드(함께 보기 아님)면 허브로 돌아가고, 아니면 보이면서 초점이 있을 때는 숨기고 그 밖에는 보임(showWindow) */
function toggleWindow() {
  const { widget, win, store } = S;
  // 위젯 모드에서 트레이 누르기 = 허브로(함께 보기면 평소처럼 창만 보이기/숨기기)
  if (widget?.active() && !store.settings.widgetKeepHub) { widget.exit(); return; }
  if (!win || win.isDestroyed()) return;
  if (win.isVisible() && win.isFocused()) win.hide(); else showWindow();
}

module.exports = { createWindow, updateVisibility, recreateWindow, showWindow, toggleWindow };
