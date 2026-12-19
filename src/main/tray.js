'use strict';
/**
 * src/main/tray.js — 트레이(맥은 메뉴 막대) 아이콘과 메뉴 · 앱 메뉴 · 바탕 화면(OS) 알림.
 *
 * 맡은 일:
 *   - 트레이 아이콘을 만들고(createTray) 메뉴를 짓는다(buildTrayMenu — 열기 · 위젯 전환 · 새로고침 · 밝기 · 테마 · 끝내기).
 *   - 맥 앱 메뉴(setAppMenu — 입력칸에서 Cmd+C·V가 되게).
 *   - 바탕 화면 알림(osNotify — feed-watch가 부름).
 * 누가 부르나: main.js(app.whenReady) · settings-apply.js(설정이 바뀌면 메뉴의 고른 표시를 다시) · src/feed-watch.js(notify).
 * 조심할 것: 시험(CU_SHOT) 때는 바탕 화면 알림을 띄우지 않고 터미널에만 적는다 — 시험 도구가 그 줄('[바탕 화면 알림] …')을 읽는다.
 */
const { T } = require('../../renderer/i18n');   // 화면 글 언어(한국어 · 영어) — renderer/i18n.js
const { app, Tray, Menu, nativeImage, Notification } = require('electron');
const path = require('path');
const S = require('./state');
const { ROOT, ICON, TRAY_ICON, IS_MAC } = require('./common');
const { appName, broadcast } = require('./status');
const { showWindow, toggleWindow } = require('./hub-window');

/** 트레이(맥은 메뉴 막대) 아이콘 만들기 — S.tray에 두고 풍선말 · 누르면 toggleWindow · 메뉴(buildTrayMenu). 맥은 밝기에 따라 색이 바뀌는 템플릿 그림 */
function createTray() {
  // 맥 메뉴 막대: 검은 '템플릿' 그림(16pt, @2x 함께) — 밝은·어두운 막대에 맞춰 macOS가 색을 바꿈. 32px 색 그림은 막대보다 큼(12-13 맥 검수)
  const img = IS_MAC ? nativeImage.createFromPath(path.join(ROOT, 'assets', 'trayTemplate.png')) : nativeImage.createFromPath(TRAY_ICON);
  if (IS_MAC) img.setTemplateImage(true);
  const tray = S.tray = new Tray(img);
  tray.setToolTip(appName());
  tray.on('click', toggleWindow);
  buildTrayMenu();
}
/**
 * 트레이(맥은 메뉴 막대) 메뉴 — 테마·밝기도 여기서 바꿈(12-15 17:32).
 *   고른 것에 표시가 붙으므로 설정이 바뀔 때마다 다시 지음(settings:set).
 */
function buildTrayMenu() {
  const { tray, store } = S;
  if (!tray) return;
  const st = store?.settings || {};
  const setTheme = async (patch) => {
    S.store.setSettings(patch);
    if (S.win && !S.win.isDestroyed()) S.win.webContents.send('settings:changed', patch);   // 화면이 바로 새 테마로(app-init.js onSettingsChanged)
    broadcast(S.poller.state());
    buildTrayMenu();
  };
  const radio = (label, key, value, cur) => ({ label, type: 'radio', checked: cur === value, click: () => setTheme({ [key]: value }) });
  const mode = st.mode || 'dark', look = st.look || 'basic';
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: T('열기'), click: () => showWindow() },
    { label: T('위젯 / 허브 창 전환'), click: () => S.widget?.toggle() },
    { label: T('지금 새로고침'), click: () => S.poller.pollAll({ manual: true }) },
    { type: 'separator' },
    { label: T('밝기'), submenu: [radio(T('밝게'), 'mode', 'light', mode), radio(T('어둡게'), 'mode', 'dark', mode), radio(T('시스템 설정'), 'mode', 'system', mode)] },
    { label: T('테마'), submenu: [radio(T('기본'), 'look', 'basic', look), radio(T('유리'), 'look', 'glass', look)] },
    { type: 'separator' },
    { label: T('끝내기'), click: () => { S.quitting = true; app.quit(); } },
  ]));
}

/** 맥: 앱 메뉴가 있어야 입력칸에서 Cmd+C·V 가 된다. 윈도우: 메뉴 줄 없음 */
function setAppMenu() {
  if (!IS_MAC) { Menu.setApplicationMenu(null); return; }
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' },
  ]));
}

/**
 * 바탕 화면(OS) 알림 — 임박·한도·리셋·로그인 풀림 (12-12). 누르면 위젯이면 그 계정 세션 페이지, 아니면 허브.
 *   시험(CU_SHOT) 때는 띄우지 않고 터미널에만 적는다.
 */
function osNotify(ev, text, { silent }) {
  if (process.env.CU_SHOT) { console.log('[바탕 화면 알림]', ev.type, '|', text.title, '|', text.body, '| 소리', !silent); return; }
  try {
    if (!Notification.isSupported()) return;
    const n = new Notification({ title: text.title, body: text.body, silent, icon: ICON });
    n.on('click', () => { if (S.widget?.active()) S.widget.send('feed:goto', ev.acc); else showWindow(); });
    n.show();
  } catch (e) { console.log('[알림] 실패', e.message); }
}

module.exports = { createTray, buildTrayMenu, setAppMenu, osNotify };
