'use strict';
/**
 * src/main/ipc/window.js — IPC 갈래 '허브 창 · 테마': 테마 · 윗줄 높이 · 창 크기 맞추기 · 틀 없는 창의 창 단추와 가장자리 끌기.
 *
 * 누가 부르나: ipc/index.js registerIpc. 화면 쪽 이름은 preload.js '테마' · '틀 없는 창' · '설정·창' 묶음(applyTheme · fit · fitHeight · winMin …).
 * 조심할 것: 크기 계산은 window-fit.js · 창 색은 theme.js에 있다. 여기는 채널을 이어 주기만 한다.
 */
const { ipcMain } = require('electron');
const S = require('../state');
const { BAR_H } = require('../common');
const { applyTheme, applyOverlay } = require('../theme');
const { onNaturalSize, fitCols, fitHeight, setSizeMode, resizeStart, resizeEnd } = require('../window-fit');
const { setFloatPass } = require('../cursor-watch');

/**
 * 창 IPC 등록 — theme:apply · bar:height(윗줄 높이) · window:fit / fitCols / fitHeight(내용에 맞춰 창 크기, window-fit.js) · win:min / max / close / resizeStart · float:solid(빈 곳 클릭 통과)
 *   / resizeEnd(틀 없는 창의 단추 · 가장자리 끌기)
 */
function registerWindowIpc() {
  // 테마 (0.6.0)
  ipcMain.handle('theme:apply', (_e, t) => applyTheme(t));
  // 맨 윗줄 자동 숨김 (0.6.1): 접히면 창 단추 줄도 같이 작게
  ipcMain.on('bar:height', (_e, h) => { S.barHeight = Number(h) || BAR_H; applyOverlay(); });

  ipcMain.on('window:fit', (_e, w, h) => onNaturalSize(w, h));
  // '한 줄 칸 수'를 바꾸면 창 너비를 그 칸 수에 맞춤(window-fit.js fitCols)
  ipcMain.on('window:fitCols', (_e, w) => fitCols(w));
  // 보기 조절 판 '창 크기': 'fit'(칸에 맞춤) · 'fixed'(지금 크기로 고정) → 저장된 창 크기(없으면 null). window-fit.js setSizeMode
  ipcMain.handle('window:setSizeMode', (_e, mode) => setSizeMode(mode === 'fixed' ? 'fixed' : 'fit'));
  // 창 높이를 내용에 딱 맞추기(window-fit.js fitHeight) — force: 줄이 새로 생긴 그때
  ipcMain.on('window:fitHeight', (_e, h, force) => fitHeight(h, force));

  // 틀 없는 창(칸만 띄우기)의 창 단추와 가장자리 끌어 크기 바꾸기 — 화면이 그린 단추·손잡이에서 옴
  const hubAlive = () => S.win && !S.win.isDestroyed();
  ipcMain.on('win:min', () => { if (hubAlive()) S.win.minimize(); });
  // 칸만 띄우기 빈 곳 클릭 통과(12-19) — 화면이 '지금 커서가 보이는 것 위인가'를 알려 줌 → 아니면 마우스를 뒤로 흘려보냄(cursor-watch.js)
  ipcMain.on('float:solid', (e, solid) => { if (hubAlive() && e.sender === S.win.webContents) setFloatPass(!solid); });
  ipcMain.on('win:max', () => { if (!hubAlive()) return; if (S.win.isMaximized()) S.win.unmaximize(); else S.win.maximize(); });
  ipcMain.on('win:close', () => { if (hubAlive()) S.win.hide(); });
  ipcMain.on('win:resizeStart', (_e, edge) => resizeStart(edge));
  ipcMain.on('win:resizeEnd', () => resizeEnd());
}

module.exports = { registerWindowIpc };
