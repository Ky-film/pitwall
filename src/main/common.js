'use strict';
/**
 * src/main/common.js — 메인 프로세스 여러 모듈이 같이 쓰는 값과 작은 도우미.
 *
 * 맡은 일: 앱 폴더 · 아이콘 경로, 플랫폼, 윗줄 높이, 그리고 설정에서 바로 읽는 창 모양 두 가지(칸만 띄우기인가 · 처음 바탕색).
 * 누가 부르나: src/main/* 거의 모두.
 * 조심할 것: ROOT는 main.js가 있는 앱 폴더다(전에 main.js의 __dirname). preload · renderer · assets · test 경로는 모두 ROOT에서 잇는다.
 */
const path = require('path');
const S = require('./state');

const ROOT = path.join(__dirname, '..', '..');
// 창 아이콘: 윈도우는 .ico(16~256 크기마다 따로 그린 PitwAll — 작업 표시줄 · 알림이 맞는 크기를 고름), 그 밖은 256 PNG (12-19 tools/logo/build.py)
const ICON = path.join(ROOT, 'assets', process.platform === 'win32' ? 'pitwail.ico' : 'icon.png');
const TRAY_ICON = path.join(ROOT, 'assets', 'tray.png');
const IS_MAC = process.platform === 'darwin';
const IS_WIN = process.platform === 'win32';
const BAR_H = 36;          // 위 줄 높이(화면 renderer/css/01-base.css --bar-h 와 같게)

const FLOAT = () => !!S.store?.settings?.floatFrame;   // '밖에 있을 때 칸만 띄우기' (0.6.2) — 틀 없는 투명 창

/** 테마를 아직 모를 때(화면이 뜨기 전) 쓸 바탕색 — 하얀 번쩍임이 없게 */
function guessBg() {
  const m = S.store.settings.mode;
  const dark = m === 'dark' || (m === 'system' && require('electron').nativeTheme.shouldUseDarkColors);
  return dark ? '#121212' : '#f5f5f6';
}

module.exports = { ROOT, ICON, TRAY_ICON, IS_MAC, IS_WIN, BAR_H, FLOAT, guessBg };
