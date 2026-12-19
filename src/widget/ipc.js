'use strict';
/**
 * src/widget/ipc.js — 위젯 · 유령 창 화면에서 오는 요청(widget:* · ghost:*).
 *
 * 맡은 일: 바꾸기(widget:enter · widget:exit) · 자리 처음으로 · 크기 알림(widget:size) · 돌아다니기 · 가로·세로 크기 바꾸기(widget:resize)
 *   · 위젯의 '설정' · 끌기 · 무대 마우스 · 캐릭터 그림 정보 · 작업 영역 · 세션 열기 · 유령 창 · 준비됨 알림.
 * 누가 부르나: src/widget-window.js registerIpc(main.js가 허브 IPC 다음에 부름). 화면 쪽 이름은 preload.js '위젯 모드' 묶음.
 * 조심할 것:
 *   - 채널 이름은 preload.js와 약속 — 바꾸지 않는다.
 *   - 보낸 쪽이 위젯(또는 Higgsfield 작은 창 · 유령 창)일 때만 받는다(e.sender 확인).
 *   - 가로·세로 따로(12-16 00:33 · 01:04): 가장자리 손잡이가 끄는 쪽(n·s·e·w·ne …)을 보내면 반대쪽 모서리를 붙든 채(resizeAnchor)
 *     화면이 알려 주는 새 크기로 창을 놓음. 값 계산은 renderer/widget-box.js.
 */
const { ipcMain } = require('electron');
const WidgetBox = require('../../renderer/widget-box');
const { characterInfo } = require('../characters');
const { alive } = require('./geom');

/**
 * 위젯 IPC 등록(widget:enter · exit · resetPos …) — ctl을 받아 위젯 창이 보낸 요청인지(fromWidget) 보며 처리, Higgsfield 창 IPC도 같이 등록(higgs.registerIpc). '창으로'는 함께 보기면
 *   허브를 앞으로만, 아니면 위젯을 끔(ctl.exit)
 */
function registerWidgetIpc(ctl) {
  const { store, log, higgs, assetsDir, onVisibility } = ctl;
  /** 보낸 쪽이 지금 위젯 창인가 */
  const fromWidget = (e) => alive(ctl.widget) && e.sender === ctl.widget.webContents;

  higgs.registerIpc();
  ipcMain.handle('widget:enter', (_e, o) => ctl.enter(o || {}));
  // 위젯의 '창으로': 함께 보기면 창만 앞으로(위젯은 그대로)
  //   (Higgsfield 창에서 두 번 누른 것도 위젯과 같이 받음)
  ipcMain.handle('widget:exit', (e, o) => (
    ctl.keepHub() && ctl.active && alive(ctl.widget) && (e.sender === ctl.widget.webContents || higgs.owns(e.sender))
      ? ctl.hubToFront()
      : ctl.exit(o || {})));
  ipcMain.handle('widget:resetPos', () => ctl.resetPos());
  // 위젯의 ✕(12-18) — Higgsfield 창이 있으면 위젯만, 없으면 모두 닫고 트레이에만(src/widget-window.js closeBody)
  ipcMain.on('widget:close', (e) => { if (fromWidget(e)) ctl.closeBody(); });
  ipcMain.on('widget:size', (e, w, h, pad, radius, ins) => {
    if (!alive(ctl.widget) || e.sender !== ctl.widget.webContents) return;
    const n = {
      w: Math.max(40, Math.ceil(Number(w) || 0)), h: Math.max(24, Math.ceil(Number(h) || 0)), pad: Math.max(0, Number(pad) || 0),
      radius: Number.isFinite(Number(radius)) ? Number(radius) : 12,   // 캐릭터는 0
    };
    // 캐릭터 몸 둘레 투명 여백(면 안쪽 px) — 면의 절반을 넘지 않게
    const cl = (v, m) => Math.max(0, Math.min(m, Number(v) || 0));
    n.ins = ins ? { l: cl(ins.l, n.w / 2), t: cl(ins.t, n.h / 2), r: cl(ins.r, n.w / 2), b: cl(ins.b, n.h / 2) } : null;
    const size = ctl.size;
    const changed = !size || n.w !== size.w || n.h !== size.h || JSON.stringify(n.ins) !== JSON.stringify(size.ins);
    ctl.size = n;
    for (const r of ctl.sizeWaiters.splice(0)) r(ctl.size);
    if (changed && ctl.widget.isVisible()) ctl.placeWidget(false);   // 크기만 바뀜 — 걷던 자리는 그대로(무대)
  });
  ipcMain.handle('widget:roam', (e, o) => (fromWidget(e) ? ctl.roamMove(o || {}) : { ok: false }));
  ipcMain.on('widget:roamStop', (e) => { if (fromWidget(e)) ctl.roamStop(); });
  ipcMain.on('widget:resize', (e, phase, hold) => {
    if (!alive(ctl.widget) || e.sender !== ctl.widget.webContents || !ctl.size) return;
    if (phase === 'start') {
      ctl.roamStop(); ctl.roamOff = { x: 0, y: 0 };
      if (ctl.stage) ctl.widget.webContents.send('widget:stageWalkReset');   // 크기를 바꾸면 홈 자리에서
      const bb = ctl.bodyRect(ctl.stage ? ctl.charRect() : ctl.widget.getBounds());
      // 크기 막대(아래 가운데)는 몸의 아래 가운데를 붙듦 → 막대가 손가락 밑에 머묾
      // 가장자리 손잡이(n·s·e·w·ne·nw·se·sw — 12-16)는 끄는 쪽의 반대 모서리를 붙듦(왼쪽 변을 끌면 오른쪽 끝이 제자리)
      if (hold === 'bottom') ctl.resizeAnchor = { x: bb.x + bb.width / 2, y: bb.y + bb.height, ax: 'c', ay: 'b' };
      else {
        const pin = WidgetBox.DIRS.includes(hold) ? WidgetBox.pinOf(hold) : { ax: 'l', ay: 't' };
        ctl.resizeAnchor = { x: pin.ax === 'r' ? bb.x + bb.width : bb.x, y: pin.ay === 'b' ? bb.y + bb.height : bb.y, ...pin };
      }
    } else if (ctl.resizeAnchor) {
      ctl.resizeAnchor = null;
      // 커진 자리를 새 홈으로
      store.setSettings({ widgetPos: ctl.anchorFromBounds(ctl.stage ? ctl.charRect() : ctl.widget.getBounds(), ctl.size.pad) });
      log.event('[위젯] 크기 바꿈', { scale: store.settings.widgetScale, box: store.settings.widgetBox });
    }
  });
  // 위젯의 '설정' 단추: 위젯 모드인 채로 허브 창을 띄워 설정 '위젯' 갈래를 엶 — 바꾸는 대로 위젯에서 보임
  //   허브를 닫거나(✕) 허브의 '위젯' 단추를 누르면 허브만 다시 숨음
  ipcMain.on('widget:openSettings', (e) => {
    // Higgsfield 창의 '설정'도(Higgsfield 창만일 때 길이 이것뿐)
    if (!((alive(ctl.widget) && e.sender === ctl.widget.webContents) || higgs.owns(e.sender))) return;
    const hub = ctl.getHub();
    if (!alive(hub)) return;
    try { hub.setOpacity(1); } catch {}
    if (hub.isMinimized()) hub.restore();
    hub.show(); hub.focus();
    hub.webContents.send('hub:openSettings', 'widget');
    onVisibility();
  });
  ipcMain.on('widget:dragStart', (e, walk) => { if (fromWidget(e)) ctl.dragStart(walk); });
  // 무대: 마우스가 캐릭터·메뉴 위면 받고, 빈 곳이면 뒤로 흘려보냄
  ipcMain.on('widget:mouse', (e, over) => {
    if (!alive(ctl.widget) || e.sender !== ctl.widget.webContents || !ctl.stage || process.env.CU_STAGE) return;
    ctl.widget.setIgnoreMouseEvents(!over, { forward: true });
  });
  ipcMain.on('widget:dragEnd', (e) => { if (fromWidget(e)) ctl.dragEnd(true); });
  // 캐릭터 그림 정보 (src/characters.js)
  ipcMain.handle('widget:character', (_e, id) => (assetsDir ? characterInfo(assetsDir, String(id || '')) : null));
  ipcMain.handle('widget:area', () => ctl.workArea());
  // 위젯에서 세션을 누르면: 허브로 돌아가며 그 방을 허브 칸에서 연다(허브 화면의 openRoomFromHub 흐름 그대로)
  ipcMain.handle('widget:openSession', async (e, accountId, session) => {
    if (!alive(ctl.widget) || e.sender !== ctl.widget.webContents || !session?.id) return false;
    if (ctl.active && ctl.keepHub()) ctl.hubToFront(); else if (ctl.active) await ctl.exit({});
    const hub = ctl.getHub();
    if (!alive(hub)) return false;
    hub.webContents.send('hub:openSession', {
      accountId: String(accountId),
      session: { id: String(session.id), kind: session.kind || 'chat', title: String(session.title || '') },
    });
    return true;
  });
  ipcMain.on('ghost:done', (e) => {
    if (alive(ctl.ghost) && e.sender === ctl.ghost.webContents && ctl.ghostDoneFn) { const r = ctl.ghostDoneFn; ctl.ghostDoneFn = null; r(); }
  });
  ipcMain.on('widget:prepared', (e) => {
    if (fromWidget(e) && ctl.preparedFn) { const r = ctl.preparedFn; ctl.preparedFn = null; r(); }
  });
  ipcMain.on('ghost:ready', (e) => {
    if (alive(ctl.ghost) && e.sender === ctl.ghost.webContents && ctl.ghostReady) { const r = ctl.ghostReady; ctl.ghostReady = null; r(true); }
  });
}

module.exports = { registerWidgetIpc };
