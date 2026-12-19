'use strict';
/**
 * src/main/ipc/rooms.js — IPC 갈래 '세션 · 방': 세션 이름 · 세션 열기(따로 창 · 평소 브라우저) · 같은 창 안의 방(room:*) · 칸 수(panes:set)
 *   · 따로 연 계정 창의 윗줄(roomwin:*).
 *
 * 누가 부르나: ipc/index.js registerIpc. 화면 쪽 이름은 preload.js '세션 이름' · '방' 묶음과 preload-room.js(roomWin).
 * 조심할 것:
 *   - 안전: 여는 주소는 허브가 아는 주소만(session-url.js) — 화면이 보낸 주소로 열지 않는다. 평소 브라우저로는 https만.
 *   - roomwin:* 은 어느 창인지 보낸 쪽(sender)으로 가린다.
 */
const { ipcMain, shell } = require('electron');
const S = require('../state');
const { broadcast } = require('../status');
const { sessionUrl } = require('../session-url');
const { roomOpen, roomLayout, roomBack, roomClose, sendRoomEvent } = require('../rooms');
const { stepUserZoom } = require('../room-zoom');
const { roomOnTop, roomWinInfo, roomOfSender, openRoomWindow, roomWinBack, roomToWindow, roomWindowToPane } = require('../room-windows');
const { setPanes } = require('../rooms-size');
const { applySettings, tellSettings } = require('../settings-apply');

/**
 * 안전: 방 · 세션 IPC 등록(session:* · room:* · panes:set · roomwin:*) — 여는 주소는 화면이 준 것이 아니라 허브가 아는 주소(sessionUrl)로만 만들고, 평소 브라우저로 열
 *   때(session:openExternal)는 https만
 */
function registerRoomIpc() {
  const { store, poller } = S;
  const acc = (id) => store.accounts.find(a => a.id === id);

  // 세션(방) 이름 정하기 (빈 글자 = 원래 제목) / 모두 되돌리기(0.6.0)
  ipcMain.handle('session:rename', (_e, sessionId, name) => { store.setSessionName(sessionId, name); broadcast(poller.state()); });
  ipcMain.handle('session:resetAllNames', () => { const n = store.resetAllSessionNames(); broadcast(poller.state()); return n; });

  // 평소 쓰는 브라우저로 열기 — 허브가 아는 주소(sessionUrl)만, https만
  ipcMain.handle('session:openExternal', (_e, accountId, s) => {
    const account = acc(accountId);
    if (!account || !s?.id) return false;
    const url = sessionUrl(s, account);
    if (!url || !/^https:\/\//.test(url)) return false;
    shell.openExternal(url);
    return true;
  });
  // 처음부터 새 창으로 열기
  ipcMain.handle('session:open', (_e, accountId, s) => {
    const account = acc(accountId);
    if (!account || !s?.id) return;
    const url = sessionUrl(s, account);
    if (url) openRoomWindow(account, url, s.title);
  });

  // 같은 창 안의 방들 (0.6.0)
  ipcMain.handle('room:open', (_e, accountId, s) => {
    const account = acc(accountId);
    if (!account || !s?.id) return null;
    return roomOpen(account, s);
  });
  ipcMain.on('room:layout', (_e, list) => roomLayout(list));
  ipcMain.handle('room:back', (_e, id) => roomBack(id));
  // 세션 화면 한 장 찍기 — 메뉴 · 보기 판이 방 위로 내려올 때 화면(panes-sync.js syncRoomCover)이 방을 숨기고 이 그림을 대신 깔아 둠.
  //   그림은 화면에만 잠깐 쓰이고 저장하지 않음. 보이지 않는 방 · 빈 그림은 null.
  ipcMain.handle('room:snap', async (_e, id) => {
    try {
      const room = S.rooms.get(id);
      if (!room || !room.view.getVisible() || room.view.webContents.isDestroyed()) return null;
      const img = await room.view.webContents.capturePage();
      return img.isEmpty() ? null : `data:image/jpeg;base64,${img.toJPEG(82).toString('base64')}`;
    } catch { return null; }
  });
  // 칸 머리의 − · % · + 버튼: dir = 'in' | 'out' | 'reset' → 새 배율(없는 방이면 1)
  ipcMain.handle('room:zoom', (_e, id, dir) => {
    const room = S.rooms.get(id);
    if (!room) return 1;
    const z = stepUserZoom(room.view, dir === 'in' || dir === 'out' ? dir : 'reset');
    sendRoomEvent({ type: 'zoom', id, z });
    return z;
  });
  ipcMain.handle('room:close', (_e, id) => roomClose(id));
  ipcMain.handle('room:toWindow', (_e, id, meta) => roomToWindow(id, meta));
  ipcMain.handle('panes:set', (_e, n, hasRoom, want) => setPanes(n, hasRoom, want));

  // 따로 연 계정 창의 윗줄 (preload-room.js) — 어느 창인지는 보낸 쪽으로 가림
  ipcMain.handle('roomwin:info', (e) => { const [id] = roomOfSender(e.sender); return id ? roomWinInfo(id) : null; });
  ipcMain.on('roomwin:back', (e) => { const [, r] = roomOfSender(e.sender); if (r) roomWinBack(r); });
  ipcMain.on('roomwin:toPane', (e) => { const [id] = roomOfSender(e.sender); if (id) roomWindowToPane(id); });
  ipcMain.on('roomwin:pin', (e) => {
    const [id] = roomOfSender(e.sender);
    if (!id) return;
    applySettings({ roomOnTop: { ...(store.settings.roomOnTop || {}), [id]: !roomOnTop(id) } }).then(tellSettings).catch(() => {});
  });
}

module.exports = { registerRoomIpc };
