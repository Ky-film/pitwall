'use strict';
/**
 * src/main/theme.js — 테마 (12-11)
 *
 * 맡은 일: 색은 화면(themes.css)이 정하고, 여기서는 창이 직접 그리는 것만 맞춘다:
 *   ① 윈도우 최소화·닫기 단추 줄 색(applyOverlay)  ② 유리일 때 창 재질(윈도우 11 아크릴 · 맥 비침 — applyTheme)
 * 누가 부르나: ipc/window.js(theme:apply · bar:height).
 * 조심할 것: 틀 없는 창(칸만 띄우기)에는 창 재질 · 창 단추 줄이 없다(FLOAT). 따로 연 계정 창의 윗줄도 같이 칠한다(syncRoomWindows).
 */
const os = require('os');
const S = require('./state');
const { IS_MAC, IS_WIN, BAR_H, FLOAT } = require('./common');
const { syncRoomWindows } = require('./room-windows');

/** 윈도우 11 22H2(빌드 22621) 이상이면 창 재질(아크릴)을 쓸 수 있다 */
function canWinMaterial() {
  if (!IS_WIN) return false;
  const build = Number(String(os.release()).split('.')[2] || 0);
  return build >= 22621 && typeof S.win.setBackgroundMaterial === 'function';
}

/** 허브 창 테마 적용(theme:apply) — look 'glass'면 창 재질(윈도우 acrylic · 맥 vibrancy)을 켜고 아니면 끔, 칸만 띄우기(투명 창)는 재질을 안 씀. 돌려주는 { glassNative } = 창 재질이 실제로 켜졌나 */
function applyTheme({ look, mode, bar, symbol } = {}) {
  const { win } = S;
  if (!win || win.isDestroyed()) return { glassNative: false };
  const wantGlass = look === 'glass' && !FLOAT();   // 투명 창에는 창 재질을 쓰지 않음
  let glassNative = false;
  try {
    if (wantGlass && canWinMaterial()) {
      win.setBackgroundColor('#00000000');
      win.setBackgroundMaterial('acrylic');
      glassNative = true;
    } else if (wantGlass && IS_MAC) {
      win.setVibrancy('under-window');
      win.setBackgroundColor('#00000000');
      glassNative = true;
    } else {
      if (S.glassOn && IS_WIN && canWinMaterial()) win.setBackgroundMaterial('none');
      if (S.glassOn && IS_MAC) win.setVibrancy(null);
      // 칸만 띄우기(투명 창)에는 바탕색을 칠하지 않음 — 칠하면 칸 뒤에 검은 판이 남음 (12-12 06:27)
      if (FLOAT()) win.setBackgroundColor('#00000000');
      else if (bar) win.setBackgroundColor(bar);
    }
    S.themeBar = { bar, symbol, mode, glassNative };
  } catch (e) {
    console.log('[테마] 창 재질 실패', e.message);
    glassNative = false;
  }
  const wasGlass = S.glassOn;
  S.glassOn = glassNative;
  S.themeBar = { bar, symbol, mode, glassNative };
  applyOverlay();
  syncRoomWindows();   // 따로 연 계정 창의 윗줄도 같은 색으로
  // 12-11 21:10 사용자 화면: 유리에서 다른 테마로 돌아오면 창 단추(—☐✕) 줄이 하얗게 남음
  //   → 창 재질을 끈 뒤 윈도우가 늦게 다시 칠하는 것으로 보고, 조금 뒤 두 번 더 칠한다 [윈도우에서 직접 보지 못함]
  if (wasGlass && !glassNative) { setTimeout(applyOverlay, 150); setTimeout(applyOverlay, 700); }
  return { glassNative };
}

/** 윈도우 최소화·닫기 단추 줄을 지금 테마·윗줄 높이에 맞춰 칠함 */
function applyOverlay() {
  const { win } = S;
  if (!win || win.isDestroyed() || FLOAT()) return;   // 틀 없는 창에는 창 버튼 줄이 없음
  if (IS_MAC) { try { win.setWindowButtonVisibility(S.barHeight >= BAR_H); } catch {} return; }
  const { bar, symbol, mode, glassNative } = S.themeBar;
  try {
    win.setTitleBarOverlay({
      color: glassNative ? '#00000000' : (bar || (mode === 'light' ? '#f5f5f6' : '#121212')),
      symbolColor: symbol || (mode === 'light' ? '#3c3c3c' : '#bdbdbd'),
      height: Math.max(1, Math.round(S.barHeight)),
    });
  } catch {}
}

module.exports = { applyTheme, applyOverlay };
