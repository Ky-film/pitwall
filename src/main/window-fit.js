'use strict';
/**
 * src/main/window-fit.js — 허브 창 크기 · 자리 맞추기.
 *
 * 맡은 일:
 *   - 처음 창 크기(onNaturalSize) · '한 줄 칸 수'에 맞춘 너비(fitCols) · 내용에 맞춘 높이(fitHeight)
 *   - 화면 밖으로 나가지 않게(keepOnScreen · rescueIfOffScreen · pullUpIfBelow)
 *   - 틀 없는 창(칸만 띄우기) 가장자리 끌어 크기 바꾸기(resizeStart · resizeEnd)
 * 누가 부르나: ipc/window.js(window:fit · window:fitCols · window:fitHeight · win:resizeStart/End) · hub-window.js(rescueIfOffScreen)
 *   · rooms-size.js(keepOnScreen) · main.js(모니터가 빠지거나 바뀔 때 rescueIfOffScreen).
 * 조심할 것:
 *   - 방을 펴 둔 동안(S.roomsShown) · 최대화 · 전체 화면 · 최소화에서는 크기를 건드리지 않는다(방 크기는 rooms-size.js가 맡음).
 *   - 저장하는 창 크기(windowSize)에서는 접은 세션 목록 몫(S.railAdded)을 뺀다 — 목록이 없을 때의 창 크기.
 *   - 사용자가 끌어 정한 높이(S.sessionUserH)는 이번 실행 동안만 지킨다.
 */
const { screen } = require('electron');
const S = require('./state');

/**
 * 화면이 처음 크기를 알려 줄 때 — 사용자가 창 크기를 정한 적이 없을 때만 그 크기로 맞춘다.
 * (0.5.x까지는 내용에 맞춰 계속 확대했음 → 0.6.0에서 확대를 없애고 화면이 배열을 바꿈)
 */
// 창을 띄우는 기본 자리 = 모니터 오른쪽 위(12-17 — 그 전에는 가운데).
//   우리가 놓은 자리(S.autoPos)에 그대로 있는 동안은 창이 커지고 작아져도 오른쪽 위에 붙여 둠. 사용자가 옮겼으면 그 자리를 지킴.
const EDGE = 20;   // 화면 끝에서 띄우는 틈(px)
/** 창을 지금 걸친 모니터(작업 영역)의 오른쪽 위에 둠. always가 아니면 우리가 놓은 자리에 그대로 있을 때만. 놓았으면 true */
function placeTopRight(always) {
  const { win } = S;
  if (!win || win.isDestroyed() || win.isMaximized() || win.isFullScreen() || win.isMinimized()) return false;
  const b = win.getBounds();
  if (!always && !(S.autoPos && b.x === S.autoPos.x && b.y === S.autoPos.y)) return false;
  const wa = screen.getDisplayMatching(b).workArea;
  win.setPosition(Math.max(wa.x, wa.x + wa.width - b.width - EDGE), wa.y + Math.min(EDGE, Math.max(0, wa.height - b.height)));
  const nb = win.getBounds();
  S.autoPos = { x: nb.x, y: nb.y };
  return true;
}
/**
 * 저장한 창 크기(설정 windowSize)를 바꾼다 — 있으면 '고정'(그 크기를 지킴), 없으면 '칸에 맞춤'(창이 칸을 따라 늘고 줄어듦).
 *   고정 ↔ 칸에 맞춤이 바뀔 때만 화면에 알린다('window:sizeMode' — 보기 조절 판의 '창 크기' 두 단추와 화면의 창 맞추기 판단이 따라가게).
 *   크기 숫자만 바뀔 때는 알리지 않음(끄는 동안 자주 바뀌어서. 화면은 '있나 없나'만 씀 — renderer/layout.js sendNaturalSize).
 */
function saveWindowSize(v) {
  const { win, store } = S;
  const was = !!store.settings.windowSize;
  store.setSettings({ windowSize: v });
  const ws = store.settings.windowSize || null;
  if (was !== !!ws && win && !win.isDestroyed()) win.webContents.send('window:sizeMode', ws);
}
/**
 * 보기 조절 판 '창 크기'(12-18 — 칸 크기는 정한 %로 고정, 창 크기는 따로).
 *   'fit'  칸에 맞춤: 저장한 크기를 잊고(끌어 정한 높이 · 둘째 줄 때문에 키운 높이도) 창을 지금 칸에 맞춘다. 그 뒤로도 계정을 더하고 빼면 따라감.
 *          맞추는 것은 화면이 잰 크기로 — 화면(layout.js setWinSizeMode)이 이 답을 받은 뒤 sendNaturalSize로 다시 보냄 → onNaturalSize.
 *   'fixed' 고정: 지금 창 크기를 저장(가장자리를 끌어도 이렇게 됨 — resizeEnd). 최대화 · 전체 화면 · 최소화 중이면 저장하지 않음.
 * @returns {{w:number,h:number}|null} 바뀐 뒤 저장된 창 크기
 */
function setSizeMode(mode) {
  const { win, store } = S;
  if (!win || win.isDestroyed()) return store.settings.windowSize || null;
  if (mode === 'fixed') {
    if (!win.isMaximized() && !win.isFullScreen() && !win.isMinimized()) {
      const [cw, ch] = win.getContentSize();
      saveWindowSize({ w: Math.max(360, cw - S.railAdded), h: Math.max(260, ch) });
    }
  } else {
    S.sessionUserH = 0; S.autoH = 0;
    saveWindowSize(null);
  }
  return store.settings.windowSize || null;
}
const FIRST_W = (area) => Math.round(area.width * 0.8);    // 처음 창 폭 상한: 화면의 80%(12-16 10:55 시안 3 가 — 전에는 1/5)
// 처음 창 높이 상한: 화면 끝까지(작업 영역 − 20px) — 내용(칸)에 맞춤. 12-17
//   (12-13 09:45부터는 화면의 30%였음 — 한 줄도 다 안 들어가 칸이 줄거나 잘려 보였음: 12-17 검수)
const FIRST_H = (area) => Math.max(260, area.height - 20);
function onNaturalSize(w, h) {
  const { win, store } = S;
  // 창 크기를 정한 적이 없는 동안만(설정 windowSize 없음 — 창을 끌거나 '한 줄 칸 수'를 바꾸면 저장됨).
  //   방을 펴 둔 때 · 최대화 · 전체 화면 · 최소화에서는 하지 않음
  if (!win || win.isDestroyed() || store.settings.windowSize || S.roomsShown
    || win.isMaximized() || win.isFullScreen() || win.isMinimized()) return;
  const area = screen.getDisplayMatching(win.getBounds()).workArea;
  // 처음 창은 화면 크기를 보고 정한다 (12-13 09:40)
  //   너비(12-16 10:55 시안 3 가): 화면(renderer/layout.js sendNaturalSize)이 잰 '한 줄 칸 수만큼 — 계정이 그보다 적으면 계정 수만큼 — 칸이 들어가는 폭',
  //     화면의 80%까지. 계정을 더하고 뺄 때마다 그 폭으로 다시 맞춤. (전에는 12-13 09:45 — 계정이 몇이든 좁은 창이었음)
  //   높이: 내용 높이, 화면 끝까지(작업 영역 − 20px. 12-17 — 그 전에는 12-13 09:45) — 창 최소(360×260)보다는 작아지지 않음
  //   칸이 길면 '자동' 칸 크기가 창 높이에 맞춰 줄어들고, 그래도 넘치면 창 안에서 내려 본다
  const [cw0, ch0] = win.getContentSize();
  const frame = win.getSize()[0] - cw0;   // 창 틀 너비(틀 없는 창은 0)
  const cw = Math.max(360, Math.min(Math.ceil(w), FIRST_W(area) - frame));
  if (cw < cw0 - 2) S.autoH = 0;   // 계정이 줄어 폭이 좁아짐 — 둘째 줄 때문에 키워 둔 높이도 처음(내용 높이)으로(12-16 22:28 시안 6 나)
  const ch = Math.max(260, Math.min(Math.ceil(h), Math.max(S.autoH, FIRST_H(area))));
  if (Math.abs(cw - cw0) < 2 && Math.abs(ch - ch0) < 2) return;
  win.setContentSize(cw, ch);   // 접은 세션 목록이 있으면 그 몫은 화면이 잰 폭에 이미 들어 있음(colsFitWidth의 '판 바깥')
  if (!placeTopRight(false)) {   // 우리가 놓은 자리(오른쪽 위)에 있으면 거기 붙여 두고, 사용자가 옮긴 창은 넓어져 화면 오른쪽을 넘을 때만 왼쪽으로 당김
    const b = win.getBounds();
    if (b.x + b.width > area.x + area.width) win.setPosition(Math.max(area.x, area.x + area.width - b.width), b.y);
  }
}

/**
 * '한 줄 칸 수'를 바꾸면 창 너비를 그 칸 수에 맞춤(12-15 17:35)
 *   화면(renderer/layout.js fitWindowToCols)이 그 칸 수가 다 보이는 너비를 재서 보냄. 설정을 바꾼 그때만 — 그 뒤 손으로 바꾼 크기는 그대로.
 *   방을 열어 둔 때·최대화·전체 화면에서는 하지 않음. 화면 밖으로 나가지 않게 화면 너비까지만, 넘치면 왼쪽으로 당김.
 */
function fitCols(w) {
  const { win, store } = S;
  if (!win || win.isDestroyed() || S.roomsShown || win.isMaximized() || win.isFullScreen() || win.isMinimized() || !(Number(w) > 0)) return;
  const area = screen.getDisplayMatching(win.getBounds()).workArea;
  const [cw, ch] = win.getContentSize();
  const frame = win.getSize()[0] - cw;   // 창 틀 너비(틀 없는 창은 0)
  const nw = Math.max(360, Math.min(Math.ceil(Number(w)), area.width - frame));
  if (Math.abs(nw - cw) < 2) return;
  win.setContentSize(nw, ch);
  if (!placeTopRight(false)) {
    const b = win.getBounds();
    if (b.x + b.width > area.x + area.width) win.setPosition(Math.max(area.x, area.x + area.width - b.width), b.y);
  }
  saveWindowSize({ w: Math.max(360, nw - S.railAdded), h: ch });   // 접은 세션 목록 몫은 빼고 기억
}

/** 창 높이를 내용에 딱 맞추기 (0.6.2, 12-11 21:22) — 너비는 사용자가 정한 대로 */
function fitHeight(h, force) {
  const { win, store } = S;
  if (!win || win.isDestroyed() || store.settings.fitHeight === false || S.roomsShown
    || win.isMaximized() || win.isFullScreen() || win.isMinimized() || resizing || S.nativeSizing) return;
  const area = screen.getDisplayMatching(win.getBounds()).workAreaSize;
  const [cw, ch] = win.getContentSize();
  // 사용자가 끌어서 정한 높이가 있으면 그 높이까지만 키운다 — 내용이 더 길면 창 안에서 내려 보기.
  //   (12-13 09:03: 줄여도 내용 높이로 곧바로 다시 늘어났음)
  // 높이 상한: 이번 실행에서 끌어 정한 높이 → 그것까지 · 처음 설치(창 크기를 정한 적 없음) → 화면 끝까지(12-17 전에는 화면의 30% · 그 밖 → 화면 끝까지
  //   (12-13 11:10 — 예전에 끌어 줄인 높이를 저장해 두고 켤 때마다 그 높이에 묶였음.
  //    읽는 중이라 칸이 짧을 때 줄어든 높이가 저장되기도 했음 → 끈 높이는 그 실행 동안만 지킴)
  const cap = Math.min(area.height - 20, S.sessionUserH > 0 ? Math.max(260, S.sessionUserH)
    : store.settings.windowSize ? area.height : Math.max(260, S.autoH, FIRST_H(area)));
  // force(12-15 17:41): 줄이 새로 생긴 그때는
  //   위 상한(끌어 정한 높이)을 넘겨 화면 끝까지 키우고, 그 높이를 새 기준으로 삼음(바로 다시 줄어들지 않게)
  if (force) {
    const fh = Math.min(area.height - 20, Math.max(260, Math.round(Number(h) || ch)));
    if (fh > ch + 2) {
      win.setContentSize(cw, fh);
      if (S.sessionUserH > 0) S.sessionUserH = fh;
      // 창 크기를 정한 적이 있을 때만 새 크기로 기억. 정한 적이 없으면 저장하지 않고 이 실행 동안의 높이로만 둠 —
      //   전에는 여기서 저장해, 둘째 줄이 한 번 생기면 '크기를 정한 창'이 되어 계정을 줄여도 폭이 그대로였음(시안 6 나)
      if (store.settings.windowSize) saveWindowSize({ w: Math.max(360, cw - S.railAdded), h: fh });
      else S.autoH = fh;
      pullUpIfBelow();   // 화면 아래로 넘치면 위로 당김
    }
    return;
  }
  const nh = Math.min(cap, Math.max(260, Math.round(Number(h) || ch)));
  if (Math.abs(nh - ch) > 2) {
    win.setContentSize(cw, nh);
    // 키운 만큼 아래로 넘치면 위로 당김 — 전에는 줄이 새로 생긴 그때(force)만 당겨서, 켤 때(가운데에 뜬 뒤 내용만큼 자람)나
    //   세션 줄 수를 늘릴 때 창 아래가 화면 밖(작업 표시줄 아래)으로 나갔음(12-16 검수: 1080 화면에서 370px)
    if (nh > ch) pullUpIfBelow();
  }
}

// ─────────────────────────────────────────────────────────────
// 화면 밖으로 나가지 않게
// ─────────────────────────────────────────────────────────────
/**
 * 창이 화면(지금 걸쳐 있는 모니터의 작업 영역) 밖으로 나가지 않게: 크기가 작업 영역보다 크면 줄이고, 자리를 안으로 당김.
 *   위 · 왼쪽 끝을 마지막에 맞춤 — 창이 화면보다 클 때도 메뉴바(위쪽)는 늘 화면 안에 있게
 *   (전에는 아래 · 오른쪽을 마지막에 맞춰, 높이가 화면보다 큰 창은 위가 화면 밖으로 잘려 나갔음 — 12-16 03:28 화면)
 */
function keepOnScreen() {
  const { win } = S;
  let b = win.getBounds();
  const wa = screen.getDisplayMatching(b).workArea;
  if (b.width > wa.width || b.height > wa.height) {
    win.setSize(Math.min(b.width, wa.width), Math.min(b.height, wa.height));
    b = win.getBounds();
  }
  const x = Math.max(wa.x, Math.min(b.x, wa.x + wa.width - b.width));
  const y = Math.max(wa.y, Math.min(b.y, wa.y + wa.height - b.height));
  if (x !== b.x || y !== b.y) win.setPosition(x, y);
}
/**
 * 창이 어느 화면에도 제대로 걸쳐 있지 않으면 가장 가까운 화면 안으로 당김 — 창을 숨겨 둔 사이(트레이 · 위젯 모드) 모니터가 빠지거나
 *   해상도가 바뀌면 다시 보일 때 화면 밖에 떠서 찾을 수 없었음(12-16 검수). 조금 벗어난 것은 그대로 둠(일부러 걸쳐 둔 것일 수 있음):
 *   보이는 부분이 가로 120px · 세로 60px도 안 되거나, 메뉴바(창 끌기 자리)가 화면 위로 나갔을 때만.
 */
function rescueIfOffScreen() {
  const { win } = S;
  if (!win || win.isDestroyed() || win.isMaximized() || win.isFullScreen() || win.isMinimized()) return;
  const b = win.getBounds(), wa = screen.getDisplayMatching(b).workArea;
  const seenW = Math.min(b.x + b.width, wa.x + wa.width) - Math.max(b.x, wa.x);
  const seenH = Math.min(b.y + b.height, wa.y + wa.height) - Math.max(b.y, wa.y);
  if (seenW < 120 || seenH < 60 || b.y < wa.y - 4) keepOnScreen();
}
/** 높이를 키운 뒤: 창 아래 끝이 작업 영역 아래로 넘치면 위로 당김(위 끝은 화면 안에). 가로 자리는 건드리지 않음 */
function pullUpIfBelow() {
  const { win } = S;
  const b = win.getBounds(), wa = screen.getDisplayMatching(b).workArea;
  if (b.y + b.height > wa.y + wa.height) {
    const ours = S.autoPos && b.x === S.autoPos.x && b.y === S.autoPos.y;   // 우리가 놓은 자리였으면 당긴 뒤에도 '우리가 놓은 자리'로 침
    win.setPosition(b.x, Math.max(wa.y, wa.y + wa.height - b.height));
    if (ours) { const nb = win.getBounds(); S.autoPos = { x: nb.x, y: nb.y }; }
  }
}

// ─────────────────────────────────────────────────────────────
// 틀 없는 창 크기 바꾸기 (칸만 띄우기) — 투명 창은 운영체제 가장자리 끌기가 안 될 수 있어서 직접.
//   화면의 손잡이(네 변 · 네 모서리 — edge 글자 l r t b의 조합)를 누르면 시작, 놓으면 끝. 그동안 16ms마다 마우스 자리를 보고 창을 맞춘다.
//   (12-16 02:21 — 전에는 위쪽 손잡이가 없고 폭이 6px)
// ─────────────────────────────────────────────────────────────
let resizing = null, resizeGuard = null, resizeEdge = '';
/** 틀 없는 창의 가장자리 끌기 시작 — edge(l · r · t · b 조합)에 따라 커서 이동량으로 창 크기를 계속 바꿈(최소 360×260). 끄는 도중 창이 새로 만들어지면 멈추고, 놓는 소식이 안 와도 1분 뒤 멈춤(resizeGuard) */
function resizeStart(edge) {
  if (!S.win || S.win.isDestroyed()) return;
  resizeEnd();
  edge = resizeEdge = String(edge || '');
  const start = screen.getCursorScreenPoint();
  const b = S.win.getBounds();
  const MIN_W = 360, MIN_H = 260;
  resizing = setInterval(() => {
    const win = S.win;
    if (!win || win.isDestroyed()) { resizeEnd(); return; }   // 끄는 도중 창이 새로 만들어졌으면 멈춤
    const p = screen.getCursorScreenPoint();
    const dx = p.x - start.x, dy = p.y - start.y;
    const nb = { ...b };
    if (edge.includes('r')) nb.width = Math.max(MIN_W, b.width + dx);
    if (edge.includes('b')) nb.height = Math.max(MIN_H, b.height + dy);
    if (edge.includes('l')) { nb.width = Math.max(MIN_W, b.width - dx); nb.x = b.x + b.width - nb.width; }
    if (edge.includes('t')) { nb.height = Math.max(MIN_H, b.height - dy); nb.y = b.y + b.height - nb.height; }
    win.setBounds(nb);
  }, 16);
  resizeGuard = setTimeout(resizeEnd, 60000);   // 놓는 소식을 못 받아도 1분 뒤 멈춤
}
/** 가장자리 끌기 끝 — 타이머 · 지킴이를 정리. 위 · 아래를 끌었으면 그 높이를 sessionUserH로 기억(높이 자동 맞춤이 되돌리지 않게) · 방이 안 열려 있으면 새 크기를 설정 windowSize로 저장(접은 목록 폭 railAdded는 뺌) */
function resizeEnd() {
  clearTimeout(resizeGuard); resizeGuard = null;   // 앞 끌기의 1분 지킴이가 다음 끌기를 끊지 않게
  if (!resizing) return;
  clearInterval(resizing); resizing = null;
  const { win, store } = S;
  if (win && !win.isDestroyed()) {
    const [w, h] = win.getContentSize();
    // 위 · 아래를 끌어 정한 높이는 기본 틀로 끈 것과 똑같이 기억 — 안 그러면 '창 높이를 내용에 맞추기'가 놓자마자 되돌렸음
    if (/[tb]/.test(resizeEdge)) S.sessionUserH = h;
    if (!S.roomsShown) saveWindowSize({ w: Math.max(360, w - S.railAdded), h });
  }
}

module.exports = { placeTopRight, setSizeMode, onNaturalSize, fitCols, fitHeight, keepOnScreen, rescueIfOffScreen, pullUpIfBelow, resizeStart, resizeEnd };
