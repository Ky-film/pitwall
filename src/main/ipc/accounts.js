'use strict';
/**
 * src/main/ipc/accounts.js — IPC 갈래 '상태 · 계정': 상태 묻기 · 새로고침 · 계정 칸 더하기 · 로그인 · 서비스 바꾸기 · 이름 · 차례 · 숨기기 · 지우기 · 원본 보기.
 *
 * 누가 부르나: ipc/index.js registerIpc. 화면 쪽 이름은 preload.js의 '상태 · 계정' 묶음(getState · addAccount · login …).
 * 조심할 것:
 *   - 채널 이름('state:get' · 'account:*')은 preload.js와 약속 — 바꾸지 않는다.
 *   - 안전: 계정을 지우면 그 계정으로 열어 둔 방 · 방 창을 먼저 닫고 로그인 저장소까지 지운다(지운 저장소에 다시 쓰지 않게).
 *   - state:get을 허브 화면이 처음 물으면 '잘 켜졌음' 표시(updater.markAlive) — 업데이트를 바꿔 끼운 스크립트가 이것을 기다린다.
 */
const { T } = require('../../../renderer/i18n');   // 화면 글 언어(한국어 · 영어) — renderer/i18n.js
const { BrowserWindow, ipcMain, session } = require('electron');
const S = require('../state');
const { stateOut, broadcast } = require('../status');
const { roomClose, sendRoomEvent } = require('../rooms');
const { openLoginWindow, clearAccountSession } = require('../../login-window');

/**
 * 안전: 계정 IPC 등록(state:get · refresh · account:*) — account:remove는 그 계정으로 열어 둔 방 · 방 창을 먼저 닫은 뒤 로그인 저장소까지 지움. state:get은 허브 화면의 첫 요청을 업데이트의 '잘 켜짐'
 *   표시(markAlive)로 씀
 */
function registerAccountIpc() {
  const { store, poller } = S;
  const deps = { BrowserWindow, session, saveUa: (id, ua) => store.setUa(id, ua) };
  const hubOrNull = () => (S.win && !S.win.isDestroyed() ? S.win : undefined);   // 로그인 창의 부모(없어졌으면 부모 없이)
  const acc = (id) => store.accounts.find(a => a.id === id);

  ipcMain.handle('state:get', (e) => {
    const { win, widget } = S;
    // 허브 화면이 상태를 처음 물음 = 이 앱이 잘 켜졌음 — 업데이트를 바꿔 끼운 스크립트가 이 표시를 기다림(src/updater.js markAlive)
    if (win && !win.isDestroyed() && e.sender === win.webContents) S.updater?.markAlive();
    return widget?.owns?.(e.sender) ? widget.forWidget(stateOut()) : stateOut();   // 위젯에는 화면에 맞춘 크기를 넣어서
  });
  ipcMain.handle('refresh', () => poller.pollAll({ manual: true }));
  // 한 칸만 새로고침(12-15 23:02)
  ipcMain.handle('account:refresh', (_e, id) => (store.accounts.some((a) => a.id === id) ? poller.pollOne(id) : null));

  // 새 계정 칸을 만들고 바로 로그인 창을 연다
  ipcMain.handle('account:add', async (_e, service, opts) => {
    const gw = require('../../services').normalizeGatewayUrl(opts?.gatewayUrl);
    const account = store.addAccount(String(service || 'claude'), { gatewayUrl: gw });
    broadcast(poller.state());
    // 로그인 창이 없는 서비스(안티그래비티 — 이 PC의 agy 로그인을 씀): 바로 읽음
    if (require('../../services').serviceOf(account).noLogin) { await poller.pollOne(account.id); return account.id; }
    // OpenClaw: 먼저 읽어 봄(본체면 명령으로 바로 됨) → 안 되고 주소가 있으면 웹 화면 페어링 창
    if (account.service === 'openclaw') { await openclawConnect(account); return account.id; }
    const ok = await openLoginWindow(deps, account, hubOrNull());
    if (ok) await poller.pollOne(account.id);
    else broadcast(poller.state());
    return account.id;
  });

  // 다시 로그인 (clear=true면 저장소를 비우고 처음부터 → 다른 계정으로 바꿀 때)
  ipcMain.handle('account:login', async (_e, id, clear, alt) => {
    const account = acc(id);
    if (!account) return false;
    if (require('../../services').serviceOf(account).noLogin) { await poller.pollOne(id); return true; }   // 안티그래비티: 다시 읽기만
    if (account.service === 'openclaw' && !clear) return openclawConnect(account);
    if (clear) { await clearAccountSession(session, account.partition); poller.forget(id); }
    const ok = await openLoginWindow(deps, account, hubOrNull(), 'claude', { alt: !!alt });   // alt: ② 길(막혔을 때)
    await poller.pollOne(id);
    return ok;
  });

  /**
   * OpenClaw 연결(12-14): 읽어 보고 → 안 되면(명령에 열쇠 없음 = 본체가 아님) 칸의 게이트웨이 주소로 웹 화면을 열어
   *   '이 브라우저 페어링' → 본체에서 `openclaw pair 코드` 승인을 기다림(로그인 창) → 다시 읽음.
   */
  async function openclawConnect(account) {
    // 창을 바로 엶(12-15 12:32) — 전에는 먼저 한 번 읽어 보느라(최대 30초+) 창이 늦게 떴음.
    //   이미 연결돼 있으면 창이 비용 숫자를 보자마자 저절로 닫히고, 아래에서 칸을 다시 읽음.
    if (!account.gatewayUrl) { await poller.pollOne(account.id); return false; }
    const ok = await openLoginWindow(deps, account, hubOrNull());
    await poller.pollOne(account.id);
    return ok;
  }
  // OpenClaw 칸의 주소 바꾸기 + 연결(칸의 '연결하기')
  ipcMain.handle('account:openclawConnect', async (_e, id, gatewayUrl) => {
    const account = acc(id);
    if (!account) return false;
    if (gatewayUrl !== undefined) store.setGatewayUrl(id, require('../../services').normalizeGatewayUrl(gatewayUrl));
    broadcast(poller.state());
    return openclawConnect(account);
  });

  // 칸의 서비스 바꾸기(12-14) — 빈 칸의 '로그인'과 칸 메뉴 '서비스 바꾸기'가 부른다.
  //   바뀌었으면 앞 서비스의 읽은 값을 버리고, login이 true면 새 서비스의 로그인 창까지 연다(계정 추가와 같은 흐름).
  ipcMain.handle('account:setService', async (_e, id, service, login) => {
    const account = acc(id);
    if (!account) return false;
    if (store.setService(id, String(service || ''))) { poller.forget(id); broadcast(poller.state()); }
    if (require('../../services').serviceOf(account).noLogin) { await poller.pollOne(id); return true; }   // 안티그래비티: 로그인 창 없이 읽기만
    if (account.service === 'openclaw') return openclawConnect(account);   // OpenClaw: 읽어 보고, 주소가 있으면 페어링 창
    const ok = login ? await openLoginWindow(deps, account, hubOrNull()) : true;
    await poller.pollOne(id);
    return ok;
  });

  // 콘솔(API) 로그인 — 같은 계정 칸 저장소에 콘솔 로그인을 더한다
  ipcMain.handle('account:consoleLogin', async (_e, id) => {
    const account = acc(id);
    if (!account) return false;
    // 다른 서비스는 그 서비스의 API 화면 로그인
    const ok = await openLoginWindow(deps, account, hubOrNull(), account.service && account.service !== 'claude' ? 'api' : 'console');
    poller.refreshApiSoon(id);
    await poller.pollOne(id);
    return ok;
  });

  ipcMain.handle('account:rename', (_e, id, name) => { store.renameAccount(id, name); broadcast(poller.state()); });
  ipcMain.handle('account:planLabel', (_e, id, label) => { store.setPlanLabel(id, label); broadcast(poller.state()); });
  ipcMain.handle('account:move', (_e, id, delta) => { store.moveAccount(id, delta); broadcast(poller.state()); });
  // 끌어서 바꾼 순서 (0.6.0)
  ipcMain.handle('account:order', (_e, ids) => { store.setOrder(ids); broadcast(poller.state()); });

  // 숨기기·다시 보이기 (0.6.1) — 다시 보이면 바로 한 번 읽음
  ipcMain.handle('account:hide', async (_e, id, hidden) => {
    store.setHidden(id, !!hidden);
    broadcast(poller.state());
    if (!hidden) await poller.pollOne(id);
  });

  ipcMain.handle('account:remove', async (_e, id) => {
    const account = acc(id);
    if (!account) return;
    // 안전: 그 계정으로 열어 둔 방(칸)·방 창을 먼저 닫음 — 지운 저장소에 다시 쓰지 않게(제미나이 검수 11번)
    for (const [rid, room] of [...S.rooms]) if (room.accountId === id) { roomClose(rid); sendRoomEvent({ type: 'closed', id: rid }); }
    // roomWindows의 값은 { w: 창, view, … } — 전에는 값에 바로 isDestroyed()를 불러 오류가 나고 계정이 지워지지 않았음(12-16 검수)
    { const rw = S.roomWindows.get(id); if (rw && !rw.w.isDestroyed()) rw.w.destroy(); }
    await clearAccountSession(session, account.partition); // 로그인 정보도 같이 지운다
    store.removeAccount(id);
    poller.forget(id);
    broadcast(poller.state());
  });

  // '원본 보기' — 마지막 응답을 글자 그대로 (형식이 바뀌었을 때 고치려고)
  ipcMain.handle('account:raw', (_e, id) => {
    const raw = poller.raw.get(id);
    return raw ? JSON.stringify(raw, null, 2) : T('아직 읽은 원본이 없어요.');
  });
}

module.exports = { registerAccountIpc };
