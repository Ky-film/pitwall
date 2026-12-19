'use strict';
/**
 * src/main/ipc/alerts.js — IPC 갈래 '알림 기록'(12-17)
 *
 * 맡은 일: 허브 윗줄 '알림' 판이 목록을 받고(alerts:list) · 읽음으로 바꾸고(alerts:read) · 지우는(alerts:clear) 채널.
 *   목록이 바뀌면 main.js가 허브 창에 'alerts'로 밀어 준다(createAlertLog의 onChange).
 * 누가 부르나: ipc/index.js registerIpc. 화면 쪽 이름은 preload.js alertsList · alertsRead · alertsClear · onAlerts.
 * 조심할 것: 기록 자체는 src/alert-log.js(S.alerts). 여기서는 전달만 한다. 밖으로 보내는 것 없음.
 */
const { ipcMain } = require('electron');
const S = require('../state');

const EMPTY = Object.freeze({ items: [], unread: 0 });

/** 알림 기록 IPC 등록 — alerts:list · alerts:read(모두 읽음) · alerts:clear(모두 지우기). 셋 다 { items, unread }를 돌려줌 */
function registerAlertsIpc() {
  ipcMain.handle('alerts:list', () => (S.alerts ? S.alerts.list() : EMPTY));
  ipcMain.handle('alerts:read', () => (S.alerts ? S.alerts.markRead() : EMPTY));
  ipcMain.handle('alerts:clear', () => (S.alerts ? S.alerts.clear() : EMPTY));
}

module.exports = { registerAlertsIpc };
