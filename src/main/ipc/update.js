'use strict';
/**
 * src/main/ipc/update.js — 앱 업데이트(12-15 16:10): Updater를 만들고 update:* IPC를 단다.
 *
 * 맡은 일: 새 판이 처음 보이면 바탕 화면 알림 한 번, 화면에는 윗줄 '업데이트' 단추(update 알림). 자동 확인 시작(startAuto).
 * 누가 부르나: ipc/index.js registerIpc(전에 registerIpc 안에서 만들던 자리 그대로). 화면 쪽 이름은 preload.js updateState · updateCheck · updateStart · updateNoticeSeen.
 * 조심할 것:
 *   - 안전: 실제로 받는 동작(update:start)은 시험에서 부르지 않는다. 시험은 CU_SIM_UPDATE(available · downloading · latest · error · retry · rolledback)로 화면만 본다.
 *   - 업데이트가 앱을 끝낼 때는 S.quitting을 먼저 켠다(창 닫기 = 숨기기가 끼어들지 않게).
 */
const { T } = require('../../../renderer/i18n');   // 화면 글 언어(한국어 · 영어) — renderer/i18n.js
const { app, ipcMain, net, Notification } = require('electron');
const path = require('path');
const S = require('../state');
const { ROOT, ICON } = require('../common');
const { appName } = require('../status');
const { showWindow } = require('../hub-window');
const { Updater } = require('../../updater');

/** 안전: 업데이트 IPC 등록 — update:state · check · start(실제로 받아 설치) · noticeSeen. Updater를 만들고 자동 확인을 시작. 환경 변수 CU_SIM_UPDATE면 시험용 가짜 상태를 보냄 */
function registerUpdateIpc() {
  const { store, log } = S;
  // CU_SIM_UPDATE(시험): available · downloading · latest · error — 묶이지 않은 실행에서 화면만 보려고
  const simUpdate = () => {
    const k = process.env.CU_SIM_UPDATE; if (!k) return null;
    const own = { version: app.getVersion(), builtAt: Date.now() - 5 * 3600000 };
    const feed = { version: app.getVersion(), builtAt: Date.now() - 600000, notes: 'OpenClaw 세션 최근순 · 그룹 묶음', notes_en: 'OpenClaw sessions sorted by recent · grouped', size: 214404582 };
    // retry = 받다 실패해 '다시 시도'를 기다림 · rolledback = 새 판이 안 켜져 되돌린 뒤 처음 켬(알림 한 번 + 그 판은 건너뜀)
    if (k === 'retry') {
      return {
        status: 'available', own, feed, canInstall: true, progress: 0,
        error: '새 버전을 받지 못했어요 — 한동안 진행이 없었어요', notice: '', checkedAt: Date.now(),
      };
    }
    if (k === 'rolledback') {
      return {
        status: 'skipped', own, feed, canInstall: false, progress: 0, error: '',
        notice: simNoticeSeen ? '' : '새 버전이 실행되지 않아 이전 버전으로 되돌렸어요.', checkedAt: Date.now(),
      };
    }
    return {
      status: k, own, feed: k === 'latest' ? { ...feed, builtAt: own.builtAt } : feed, canInstall: k !== 'noasset',
      progress: k === 'downloading' ? 0.42 : 0,
      error: k === 'error' ? '새 버전을 확인하지 못했어요 — 인터넷 연결을 확인해 주세요' : '', notice: '', checkedAt: Date.now(),
    };
  };
  let updateTold = 0, simNoticeSeen = false;
  const updater = S.updater = new Updater({
    app, net, assetsDir: path.join(ROOT, 'assets'), log: (m) => log.info(m), stateDir: app.getPath('userData'),
    autoCheck: () => store.settings.autoUpdateCheck !== false,
    quit: () => { S.quitting = true; app.quit(); },
    onState: (u) => {
      if (S.win && !S.win.isDestroyed()) S.win.webContents.send('update', u);
      if (u.status === 'available' && u.feed && updateTold !== u.feed.builtAt) {
        updateTold = u.feed.builtAt;
        try {
          if (Notification.isSupported()) {
            const body = T('새 버전이 있어요. 메뉴바의 \'업데이트\'를 눌러 설치하세요.');
            const n = new Notification({ title: T('{0} 업데이트', [appName()]), body, silent: true, icon: ICON });
            n.on('click', () => showWindow());
            n.show();
          }
        } catch { /* 알림 없음 */ }
        // 알림 기록에도 쌓음(윗줄 '알림' 판) — 바탕 화면 알림을 못 띄웠어도
        try { S.alerts?.add({ id: `update:${u.feed.builtAt}`, type: 'update' }, { title: T('{0} 업데이트', [appName()]), body: T('새 버전이 있어요. 메뉴바의 \'업데이트\'를 눌러 설치하세요.') }); } catch { /* 기록 없음 */ }
      }
    },
  });
  ipcMain.handle('update:state', () => simUpdate() || updater.state());
  ipcMain.handle('update:check', () => (simUpdate() || updater.check({ manual: true })));
  ipcMain.handle('update:start', () => (simUpdate() || updater.start()));
  // 지난 업데이트의 실패 · 되돌림 알림을 화면이 보였음(한 번만 보이게)
  ipcMain.handle('update:noticeSeen', () => { simNoticeSeen = true; return updater.ackNotice(); });
  updater.startAuto();
}

module.exports = { registerUpdateIpc };
