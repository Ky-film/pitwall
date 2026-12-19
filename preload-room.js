'use strict';
/**
 * preload-room.js — 따로 연 계정 창의 윗줄(renderer/roomwin.html)만 쓰는 다리 (12-15)
 *
 * 맡은 일: 윗줄 화면에 window.roomWin(정보 · 뒤로 · 옆 칸으로 되돌리기 · 이 창만 항상 위)을 연다.
 *   계정 창 = 허브가 그린 윗줄(이 파일이 붙는 화면) + 그 아래 서비스 화면(WebContentsView — 이 다리가 닿지 않음).
 * 누가 부르나: src/main/room-windows.js openRoomWindow가 창을 만들 때 preload로 붙임. 받는 쪽은 src/main/ipc/rooms.js(roomwin:*).
 * 조심할 것: 어느 창인지는 main이 보낸 쪽(sender)으로 가려내므로 화면에서 창 번호를 넘기지 않는다. 이름 · 채널 이름을 바꾸지 않는다.
 */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('roomWin', {
  /** 지금 정보 { title, account, onTop, look, mode, platform } */
  info: () => ipcRenderer.invoke('roomwin:info'),
  /** 정보가 바뀔 때(제목·항상 위·테마) */
  onInfo: (fn) => ipcRenderer.on('roomwin:info', (_e, v) => fn(v)),
  /** 뒤로 */
  back: () => ipcRenderer.send('roomwin:back'),
  /** 이 창을 닫고 허브 창의 옆 칸으로 되돌리기 */
  toPane: () => ipcRenderer.send('roomwin:toPane'),
  /** 이 창만 항상 위 켜기/끄기 */
  togglePin: () => ipcRenderer.send('roomwin:pin'),
});
