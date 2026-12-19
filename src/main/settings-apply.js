'use strict';
/**
 * src/main/settings-apply.js — 설정 바꾸기 한 길(applySettings).
 *
 * 맡은 일: 설정을 저장하고, 바뀐 값에 따라 창 · 계정 창 · 예약 · 세션 읽기 · MCP · 폰 보내기 · 트레이 메뉴까지 맞춘 뒤 상태를 다시 보낸다.
 * 누가 부르나: ipc/settings.js(settings:set · 초기화 · 되돌리기) · ipc/rooms.js(roomwin:pin — 그 창만 항상 위) · ipc/mcp.js(mcp:set).
 *   (전에는 MCP가 registerIpc 안의 함수를 applySettingsRef로 빌려 썼음 — 이제 모두 이 모듈을 부름)
 * 조심할 것:
 *   - '칸만 띄우기'를 바꾸면 뒷일(트레이 메뉴 · 이름 · 상태 보내기)을 다 한 뒤 창을 다시 만든다(setImmediate — 지금 IPC 답이 나간 뒤).
 *     폰 보내기 · 연결 코드(네트워크)는 기다리지 않고 뒤에서 돈다 — 느린 연결에서 창이 늦게 바뀌지 않게.
 *     전에는 창을 다시 만들자마자 끝나, 한 묶음으로 같이 바뀐 밝기 · 테마(설정 초기화 · 되돌리기)가 트레이 메뉴에 안 들어갔음(test/settings-apply.test.js).
 *   - 시험용 가짜 상태(CU_FEED)는 밖(폰·웹)으로 보내지 않는다.
 */
const { app, BrowserWindow } = require('electron');
const S = require('./state');
const { appName, stateOut, trayText, recentForPhone, refreshWebCode, broadcast } = require('./status');
const { syncRoomWindows } = require('./room-windows');
const { recreateWindow } = require('./hub-window');
const { buildTrayMenu } = require('./tray');
const { kickCursorWatch } = require('./cursor-watch');
const { applyLang } = require('./lang');
const { roomClose } = require('./rooms');
const { shrinkBackAfterRooms } = require('./rooms-size');

/** 설정 바꾸기 — 바뀐 값에 따라 창·예약·세션 읽기·폰 보내기까지 맞춤. settings:set · 설정 초기화·되돌리기가 함께 씀 */
const applySettings = async (patch) => {
  const { store, poller, phone } = S;
  const before = { ...store.settings };
  const s = store.setSettings(patch);
  // 윗줄 자동 숨김을 켜면 마우스 자리 감시를 바로 한 번(쉬는 동안에는 1초마다만 봄)
  if (s.autoHideBar !== before.autoHideBar) kickCursorWatch();
  if (s.alwaysOnTop !== before.alwaysOnTop && S.win && !S.win.isDestroyed()) S.win.setAlwaysOnTop(s.alwaysOnTop);
  syncRoomWindows();   // 따로 연 계정 창: 항상 위(전체·창마다)와 테마를 맞춤
  if (s.openAtLogin !== before.openAtLogin) app.setLoginItemSettings({ openAtLogin: s.openAtLogin, path: process.execPath });
  if (s.intervalSec !== before.intervalSec) poller.restartSchedule();
  if (s.mcpOn !== before.mcpOn || s.mcpPort !== before.mcpPort) S.mcp?.sync();   // MCP 연결 켜기 · 끄기(ipc/mcp.js)
  // 세션 목록 기간·'새 답변' 기한을 바꾸면 세션 목록을 바로 다시 읽기
  if (s.sessionWindowHours !== before.sessionWindowHours || s.unreadKeepDays !== before.unreadKeepDays
    || JSON.stringify(s.acctOpts) !== JSON.stringify(before.acctOpts)) poller.pollSessions();   // 칸마다 세션 시간이 바뀌어도 다시 읽음(12-15)
  // 보일 이름
  if (s.appName !== before.appName) {
    if (S.win && !S.win.isDestroyed()) S.win.setTitle(appName());
    if (S.tray) S.tray.setToolTip(trayText(stateOut()));
  }
  if (s.mode !== before.mode || s.look !== before.look) buildTrayMenu();   // 트레이 메뉴의 고른 표시
  // 언어(12-19 영어판): IPC 답이 나간 뒤 모든 앱 화면을 새 언어로 다시 불러옴(창을 1초쯤 다시 그림 — 고른 것)
  if (s.lang !== before.lang && s.lang) {
    setImmediate(() => applyLang(s.lang, { S, BrowserWindow, buildTrayMenu,
      closeRooms: () => { for (const id of [...S.rooms.keys()]) roomClose(id); shrinkBackAfterRooms(); } }));
    if (S.tray) S.tray.setToolTip(trayText(stateOut()));
  }
  // 저장소를 바꾸거나 보내기를 켜면 바로 한 번 보냄(칸 준비 + 연결 코드) — 네트워크라 느릴 수 있음
  const storeChanged = s.storeUrl !== before.storeUrl || s.storeKey !== before.storeKey;
  if (storeChanged) phone.lastBody = null;
  const sendOut = async () => {
    if (s.phoneSync && (!before.phoneSync || storeChanged) && !process.env.CU_FEED) {
      await phone.push(poller.state().accounts.filter(a => !a.hidden), { force: true, appName: appName(), recent: recentForPhone() });
    }
    await refreshWebCode();   // 연결 코드가 바뀌면 스스로 상태를 다시 보냄
  };
  // 칸만 띄우기를 바꾸면 창을 다시 만듦 — 위 뒷일(트레이 메뉴 · 이름)을 다 한 뒤, 네트워크(sendOut)는 기다리지 않음.
  //   폰 보내기를 켜 두면 refreshWebCode가 늘 연결을 한 번 묻기 때문에, 기다리면 창이 그만큼 늦게 바뀜(12-16 버그 3 고친 뒤 주 방이 손봄).
  //   setImmediate — 지금 IPC 답이 나간 뒤 옛 창을 부숨. 새 창은 처음 뜰 때 상태 · 설정을 스스로 받음.
  if (s.floatFrame !== before.floatFrame) {
    broadcast(S.poller.state());
    sendOut().catch(() => {});
    setImmediate(recreateWindow);
    return s;
  }
  await sendOut();
  broadcast(S.poller.state());
  return s;
};

/** 화면에 설정 전체를 다시 알림(초기화 · 되돌리기 · 계정 창 '항상 위') */
const tellSettings = (st) => { if (S.win && !S.win.isDestroyed()) S.win.webContents.send('settings:changed', { ...st, __all: true }); };

module.exports = { applySettings, tellSettings };
