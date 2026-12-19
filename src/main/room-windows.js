'use strict';
/**
 * src/main/room-windows.js — 따로 창으로 연 방(계정 창) — 계정마다 하나씩 두고 다시 쓰기(창이 마구 늘어나지 않게).
 *
 * 맡은 일:
 *   - 계정 창 = 허브가 그린 윗줄(renderer/roomwin.html — 제목·뒤로·'항상 위') + 그 아래 서비스 화면(WebContentsView).
 *     (12-15 19:32: 예전엔 서비스 화면을 창에 바로 띄워 단추를 둘 자리가 없었음)
 *   - 항상 위: 허브 윗줄 단추 = 전체 설정(settings.alwaysOnTop) · 계정 창의 단추 = 그 창만(settings.roomOnTop[계정 id]).
 *     전체 설정을 누르면 창마다 따로 정한 값은 지워지고 모두 그 값을 따른다.
 *   - 칸 ↔ 따로 창 옮기기: roomToWindow(칸에서 빼서 창으로) · roomWindowToPane(창을 닫고 옆 칸으로 되돌림).
 * 누가 부르나: ipc/rooms.js(session:open · room:toWindow · roomwin:*) · theme.js · settings-apply.js(syncRoomWindows) · test-hooks.js.
 * 조심할 것: 어느 창인지는 보낸 쪽(sender)으로 가린다(roomOfSender) — 화면이 보낸 창 번호를 믿지 않는다.
 */
const { T } = require('../../renderer/i18n');   // 화면 글 언어(한국어 · 영어) — renderer/i18n.js
const { BrowserWindow, WebContentsView, screen, shell } = require('electron');
const path = require('path');
const { pageOpts } = require('./lang');   // 화면 주소에 언어(?lang=)
const S = require('./state');
const { ROOT, ICON, IS_MAC, guessBg } = require('./common');
const { userZoomOf, applyUserZoom, wireUserZoom, fitRoomZoom, refitOnNavigate } = require('./room-zoom');
const { accountLabel } = require('./status');
const { roomOpen, roomClose, sendRoomEvent, reviveContents, pageTitleOf } = require('./rooms');

const ROOM_BAR_H = 36;          // 계정 창 윗줄 높이(renderer/roomwin.css 와 같게)

/** 그 계정 창이 항상 위인가 — 창마다 정한 값이 있으면 그것, 없으면 전체 설정 */
function roomOnTop(accountId) {
  const own = S.store.settings.roomOnTop?.[accountId];
  return typeof own === 'boolean' ? own : !!S.store.settings.alwaysOnTop;
}
/** 윗줄에 보낼 정보 */
function roomWinInfo(accountId) {
  const r = S.roomWindows.get(accountId);
  if (!r) return null;
  const { settings } = S.store;
  return { title: r.title, account: r.account, onTop: roomOnTop(accountId), look: settings.look, mode: settings.mode, platform: process.platform };
}
/** 계정 창들을 지금 설정(항상 위·테마)에 맞춤 — 설정이 바뀔 때마다 부름 */
function syncRoomWindows() {
  for (const [id, r] of S.roomWindows) {
    if (r.w.isDestroyed()) continue;
    const top = roomOnTop(id);
    if (r.w.isAlwaysOnTop() !== top) r.w.setAlwaysOnTop(top);
    if (!IS_MAC) {
      const { bar, symbol, mode } = S.themeBar;
      try {
        r.w.setTitleBarOverlay({
          color: bar || (mode === 'light' ? '#f5f5f6' : '#121212'),
          symbolColor: symbol || (mode === 'light' ? '#3c3c3c' : '#bdbdbd'),
          height: ROOM_BAR_H,
        });
      } catch {}
    }
    r.w.webContents.send('roomwin:info', roomWinInfo(id));
  }
}
/** 보낸 쪽(윗줄 화면)이 어느 계정 창인지 */
function roomOfSender(sender) {
  for (const [id, r] of S.roomWindows) if (!r.w.isDestroyed() && r.w.webContents === sender) return [id, r];
  return [null, null];
}
/**
 * 계정(account)의 방을 따로 창으로 엶 — 계정마다 창 하나(이미 있으면 그 창을 씀). 새로 만들 때는 허브 창이 있는 모니터 가운데에, 화면보다 크지 않게(최대 900×900), 여럿이면 28px씩 비껴 놓음. url · title은 처음 보일
 *   주소와 제목
 */
function openRoomWindow(account, url, title) {
  const { win, roomWindows } = S;
  let r = roomWindows.get(account.id);
  if (!r || r.w.isDestroyed()) {
    const bg = guessBg();
    // 자리 · 크기: 허브 창이 있는 모니터의 가운데에, 그 화면보다 크지 않게. 이미 떠 있는 계정 창이 있으면 조금씩 비껴 놓음.
    //   전에는 늘 900×900을 주 모니터 가운데에 띄워서 — 허브를 둘째 모니터에서 쓰면 새 창이 다른 모니터에 떴고, 작은 화면(작업 영역 높이 900 미만)에서는
    //   창이 화면보다 커지며, 계정 창 여럿이 같은 자리에 겹쳐 하나처럼 보였음(12-16 검수 — 여러 모니터는 직접 보지 못함)
    const hubAt = win && !win.isDestroyed() ? win.getBounds() : null;
    const wa = (hubAt ? screen.getDisplayMatching(hubAt) : screen.getPrimaryDisplay()).workArea;
    const winW = Math.min(900, wa.width), winH = Math.min(900, wa.height), step = (roomWindows.size % 6) * 28;
    const w = new BrowserWindow({
      width: winW, height: winH, minWidth: Math.min(420, winW), minHeight: Math.min(320, winH), backgroundColor: bg, icon: ICON,
      x: Math.min(wa.x + Math.round((wa.width - winW) / 2) + step, wa.x + wa.width - winW),
      y: Math.min(wa.y + Math.round((wa.height - winH) / 2) + step, wa.y + wa.height - winH),
      alwaysOnTop: roomOnTop(account.id),
      // 허브 창과 같은 틀: 윈도우는 판 색 제목줄 + 오른쪽 창 단추, 맥은 신호등
      ...(IS_MAC
        ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 14, y: 12 } }
        : { titleBarStyle: 'hidden', titleBarOverlay: { color: bg, symbolColor: bg === '#121212' ? '#bdbdbd' : '#3c3c3c', height: ROOM_BAR_H } }),
      webPreferences: { preload: path.join(ROOT, 'preload-room.js'), contextIsolation: true, sandbox: true, nodeIntegration: false },
    });
    const view = new WebContentsView({ webPreferences: { partition: account.partition, sandbox: true, contextIsolation: true } });
    view.webContents.on('did-navigate', () => refitOnNavigate(view));   // 다른 주소로 옮겨 가도 다시 맞춤
    wireUserZoom(view);   // 따로 연 창에서도 Ctrl+휠 · Ctrl +/-/0으로 확대(버튼은 옆 칸 머리에만)
    view.setBackgroundColor('#1a1a1a');
    w.contentView.addChildView(view);
    r = { w, view, title: title || T('세션'), account: accountLabel(account), full: false };
    roomWindows.set(account.id, r);
    // 서비스 화면 자리 = 윗줄 아래 전부(영상 전체 화면이면 창 전부)
    const place = () => {
      if (w.isDestroyed()) return;
      const [cw, ch] = w.getContentSize(), top = r.full ? 0 : ROOM_BAR_H;
      view.setBounds({ x: 0, y: top, width: cw, height: Math.max(0, ch - top) });
      fitRoomZoom(view, cw, 0, false);
    };
    w.on('resize', place);
    view.webContents.on('enter-html-full-screen', () => { r.full = true; place(); });
    view.webContents.on('leave-html-full-screen', () => { r.full = false; place(); });
    place();
    // 제목: Claude는 대화 이름이 바뀌면 따라감. OpenClaw 화면 제목은 에이전트 이름 · Gemini는 늘 'Google Gemini' → 허브가 정한 세션 이름 그대로
    //   사이트 이름뿐인 제목('Claude Code' 등)은 무시 — 같은 창 안 방과 같은 규칙(rooms.js pageTitleOf)
    if (account.service !== 'openclaw' && account.service !== 'gemini') view.webContents.on('page-title-updated', (_e, t) => {
      const clean = pageTitleOf(t);
      if (!clean || w.isDestroyed()) return;
      r.title = clean;
      w.setTitle(`${r.title} — ${r.account}`);
      w.webContents.send('roomwin:info', roomWinInfo(account.id));
    });
    // Alt+← = 뒤로 (맥은 Cmd+[) — 같은 창 안의 방과 같게
    view.webContents.on('before-input-event', (e, input) => {
      if (input.type !== 'keyDown') return;
      if ((input.alt && input.key === 'ArrowLeft') || (IS_MAC && input.meta && input.key === '[')) { e.preventDefault(); roomWinBack(r); }
    });
    w.on('closed', () => { roomWindows.delete(account.id); try { view.webContents.close(); } catch {} });
    reviveContents(view.webContents, '방 창');
    // 방 안에서 바깥 링크는 평소 브라우저로
    view.webContents.setWindowOpenHandler(({ url: u }) => {
      if (/^https:\/\//.test(u)) shell.openExternal(u);
      return { action: 'deny' };
    });
    w.loadFile(path.join(ROOT, 'renderer', 'roomwin.html'), pageOpts()).catch((e) => console.error('[방 창] 윗줄 불러오기 실패', e.message));
  }
  r.title = title || T('세션'); r.account = accountLabel(account);
  r.w.setTitle(`${r.title} — ${r.account}`);
  r.w.webContents.send('roomwin:info', roomWinInfo(account.id));
  r.view.webContents.loadURL(url).catch(() => {});   // 인터넷 끊김·도중 이동은 화면이 스스로 오류 화면을 보임
  r.w.show(); r.w.focus();
  r.view.webContents.focus();
}
/** 계정 창에서 뒤로(처음 화면이면 아무 일도 없음) */
function roomWinBack(r) {
  const nav = r?.view?.webContents?.navigationHistory;
  if (nav && nav.canGoBack()) nav.goBack();
}

// ─────────────────────────────────────────────────────────────
// 칸 ↔ 따로 창 옮기기
// ─────────────────────────────────────────────────────────────
/** 그 방을 따로 창으로 옮김 → 칸에서 빠짐. meta = { sid, sessTitle } — 화면이 아는 세션 id · 계정 칸의 세션 이름(되돌릴 때 다시 줌) */
function roomToWindow(id, meta) {
  const room = S.rooms.get(id);
  if (!room) return;
  const account = S.store.accounts.find(a => a.id === room.accountId);
  const url = room.view.webContents.getURL() || room.url;
  const title = room.title;
  const zoom = userZoomOf(room.view);   // 보던 배율을 새 창으로 가져감
  roomClose(id);
  sendRoomEvent({ type: 'closed', id });
  if (account) {
    openRoomWindow(account, url, title);
    const r = S.roomWindows.get(account.id);
    if (r && zoom !== 1) { r.view.__userZoom = zoom; applyUserZoom(r.view); }
    if (r) {
      r.sid = meta && typeof meta.sid === 'string' ? meta.sid : null;
      r.sessTitle = meta && typeof meta.sessTitle === 'string' ? meta.sessTitle : '';
    }
  }
}

/**
 * 따로 연 계정 창을 허브 창의 옆 칸으로 되돌림 (12-16 02:43).
 *   나갈 때(roomToWindow)와 같은 길을 거꾸로: 그 창이 보고 있던 주소로 허브 창에 방을 새로 만들고, 화면에 'adopt'로 알려 칸을 더하게 한 뒤 창을 닫음.
 *   화면을 옮기는 것이 아니라 같은 주소를 다시 여는 것이라, 보내지 않은 입력 글은 남지 않음(나갈 때도 같음).
 */
function roomWindowToPane(accountId) {
  const { win } = S;
  const r = S.roomWindows.get(accountId);
  const account = S.store.accounts.find(a => a.id === accountId);
  if (!r || r.w.isDestroyed() || !account || !win || win.isDestroyed()) return;
  const url = r.view.webContents.getURL() || '';
  if (!/^https?:\/\//.test(url)) return;
  // 제목을 페이지 제목으로 따라갈지(roomOpen)
  const kind = account.service === 'openclaw' ? 'openclaw' : account.service === 'gemini' ? 'gemini' : 'chat';
  const made = roomOpen(account, { title: r.title, kind }, url);
  if (!made) return;
  if (win.isMinimized()) win.restore();
  if (!win.isVisible()) win.show();
  win.focus();
  const zoom = userZoomOf(r.view);
  if (zoom !== 1) { const nr = S.rooms.get(made.id); if (nr) { nr.view.__userZoom = zoom; applyUserZoom(nr.view); } }
  sendRoomEvent({
    type: 'adopt', id: made.id, title: made.title, account: made.account, accountId,
    sid: r.sid || null, sessTitle: r.sessTitle || r.title || '', zoom,
  });
  r.w.close();
}

module.exports = { roomOnTop, roomWinInfo, syncRoomWindows, roomOfSender, openRoomWindow, roomWinBack, roomToWindow, roomWindowToPane };
