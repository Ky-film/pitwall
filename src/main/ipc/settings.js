'use strict';
/**
 * src/main/ipc/settings.js — IPC 갈래 '설정': 설정 바꾸기 · 설정 초기화와 되돌리기 · 사이트 권한 초기화.
 *
 * 누가 부르나: ipc/index.js registerIpc. 화면 쪽 이름은 preload.js setSettings · resetSettings · undoResetSettings · hasResetBackup · resetSitePerms.
 * 조심할 것:
 *   - 바꾸는 길은 settings-apply.js applySettings 하나 — 여기서 store.setSettings를 따로 부르지 않는다.
 *   - 초기화는 지금 설정을 settings.before-reset.json에 남긴 뒤 한다('이전 설정으로 되돌리기'). 계정 · 로그인 · 세션 이름은 설정 파일 밖이라 그대로.
 */
const { app, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');   // 설정 초기화 · 되돌리기가 씀
const S = require('../state');
const { DEFAULT_SETTINGS } = require('../../store');
const { applySettings, tellSettings } = require('../settings-apply');

/**
 * 안전: 설정 IPC 등록 — settings:set(applySettings) · perms:reset(기억한 사이트 허용·거부를 지움) · settings:reset(설정 초기화 — 계정 · 로그인은 그대로, RESET_KEEP은 지키고 되돌릴 사본을
 *   남김) · resetUndo
 */
function registerSettingsIpc() {
  const { store, log } = S;
  // 사이트 권한 초기화(설정) — 기억한 허용 · 거부를 모두 지움 → 지운 사이트 수. 다음 요청부터 다시 물음
  ipcMain.handle('perms:reset', () => S.sitePerms.reset());

  ipcMain.handle('settings:set', (_e, patch) => applySettings(patch));

  // 설정 초기화(12-15 19:28) — 설정 › 정보
  //   화면·창·세션·위젯·알림 설정을 기본값으로. 계정·로그인·세션 이름은 설정 파일 밖이라 그대로이고,
  //   폰·웹 연결(보내기·저장소)·보일 이름·처음 안내 봄 표시는 지킴(RESET_KEEP).
  //   지금 설정을 settings.before-reset.json에 남겨 '이전 설정으로 되돌리기'로 돌아올 수 있음.
  //   MCP 연결도 지킴(초기화로 AI 앱 연결이 끊기지 않게, 12-16)
  const RESET_KEEP = ['phoneSync', 'storeUrl', 'storeKey', 'appName', 'onboarded', 'mcpOn', 'mcpTitles', 'mcpPort'];
  const resetBackup = path.join(app.getPath('userData'), 'settings.before-reset.json');
  ipcMain.handle('settings:hasResetBackup', () => fs.existsSync(resetBackup));
  ipcMain.handle('settings:reset', async () => {
    fs.writeFileSync(resetBackup, JSON.stringify(store.settings, null, 1));
    const keep = Object.fromEntries(RESET_KEEP.map((k) => [k, store.settings[k]]));
    S.sessionUserH = 0;   // 손으로 정한 창 높이도 잊음 — 처음 창 크기로
    log.info('[설정] 기본값으로 초기화(이전 설정은 settings.before-reset.json)');
    const st = await applySettings({ ...DEFAULT_SETTINGS, ...keep });
    tellSettings(st);
    return true;
  });
  ipcMain.handle('settings:resetUndo', async () => {
    let old = null;
    try { old = JSON.parse(fs.readFileSync(resetBackup, 'utf8')); } catch { return false; }
    if (!old || typeof old !== 'object') return false;
    log.info('[설정] 초기화 전 설정으로 되돌림');
    const st = await applySettings(old);
    // 창 크기도 그때 것으로(방을 열어 둔 때·최대화면 그대로 둠)
    const { win } = S;
    if (st.windowSize && win && !win.isDestroyed() && !S.roomsShown && !win.isMaximized()) win.setContentSize(st.windowSize.w + S.railAdded, st.windowSize.h);
    try { fs.rmSync(resetBackup); } catch { /* 남아 있어도 됨 */ }
    tellSettings(st);
    return true;
  });
}

module.exports = { registerSettingsIpc };
