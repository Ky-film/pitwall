'use strict';
/**
 * src/main/rooms.js — 같은 창 안의 방들(세션 칸) (12-11)
 *
 * 맡은 일:
 *   - 방 하나 = 서비스 화면(WebContentsView) 하나. 허브 창 위에 겹쳐 얹는다: 만들기(roomOpen) · 자리(roomLayout) · 뒤로(roomBack) · 닫기(roomClose).
 *     어느 자리에 얹을지는 화면(renderer)이 칸을 나눠 계산해서 room:layout 으로 알려 준다.
 *     위 줄과 칸 머리(뒤로·허브·분할·새 창·✕)는 화면이 그린 것이 그대로 보인다(방은 그 아래 몸통만 덮음).
 *   - 화면 프로세스가 죽으면 다시 불러오기(reviveContents) — 허브 · 방 · 따로 연 창이 함께 씀.
 *     허브 화면이 새로 뜨면 열어 둔 방을 모르므로 방부터 닫아야 해서 방과 같은 파일에 둔다.
 * 누가 부르나: ipc/rooms.js(room:*) · room-windows.js(칸 ↔ 따로 창 옮기기) · hub-window.js(창을 다시 만들 때 · 마우스 '뒤로')
 *   · ipc/accounts.js(계정을 지울 때) · test-hooks.js(권한 시험).
 * 조심할 것: 화면에 알리는 것은 'room-event' 하나(sendRoomEvent — type: focus · title · zoom · closed · adopt). 이름을 바꾸면 renderer/panes-sync.js · panes.js(onRoomEvent)도.
 */
const { T } = require('../../renderer/i18n');   // 화면 글 언어(한국어 · 영어) — renderer/i18n.js
const { WebContentsView, shell } = require('electron');
const S = require('./state');
const { IS_MAC } = require('./common');
const { wireUserZoom, fitRoomZoom, refitOnNavigate } = require('./room-zoom');
const { sessionUrl } = require('./session-url');
const { accountLabel } = require('./status');
const { shrinkBackAfterRooms } = require('./rooms-size');

let roomSeq = 0;

/** 사이트 이름뿐인 제목('Claude' · 'Claude Code' · 'ChatGPT' · 'New chat' · 'Higgsfield AI') — 세션 이름을 덮지 않음 */
const SITE_ONLY_TITLE = /^(claude( code)?|chatgpt|new chat|higgsfield( ai)?)$/i;
/**
 * 서비스 화면의 제목 → 칸 · 창에 보일 세션 이름("대화 이름 - Claude" → "대화 이름"). 사이트 이름뿐이면 null(세션 이름을 그대로 둠).
 *   같은 창 안의 방(roomOpen)과 따로 연 계정 창(room-windows.js)이 같이 씀 — 한쪽만 고쳐 따로 연 창 제목이 'Claude Code'로 덮였음(12-16 검수)
 */
function pageTitleOf(t) {
  const clean = String(t || '').replace(/\s*[-–|]\s*Claude(?: Code)?\s*$/i, '').trim();
  return clean && !SITE_ONLY_TITLE.test(clean) ? clean : null;
}

/** 허브 화면에 방 소식(room-event: focus · title · zoom · closed · adopt)을 보냄 — 창이 없으면 무시 */
function sendRoomEvent(ev) {
  if (S.win && !S.win.isDestroyed()) S.win.webContents.send('room-event', ev);
}

/** 방 만들기 — 자리는 아직 없음(숨김). 화면이 곧 roomLayout으로 자리를 준다. */
function roomOpen(account, session, urlOverride) {
  const { win } = S;
  if (!win || win.isDestroyed()) return null;
  const url = urlOverride || sessionUrl(session, account);   // urlOverride: 따로 연 창을 옆 칸으로 되돌릴 때(roomWindowToPane) 그 창이 보고 있던 주소
  if (!url) return null;
  const id = `r${++roomSeq}`;
  const view = new WebContentsView({ webPreferences: { partition: account.partition, sandbox: true, contextIsolation: true } });
  wireUserZoom(view, (z) => sendRoomEvent({ type: 'zoom', id, z }));   // 칸마다 확대(Ctrl+휠 · Ctrl +/-/0 · 칸 머리 버튼)
  view.webContents.on('did-navigate', () => refitOnNavigate(view));   // 다른 주소로 옮겨 가도 다시 맞춤
  view.setBackgroundColor('#1a1a1a');
  view.setVisible(false);
  view.webContents.setWindowOpenHandler(({ url: u }) => {
    if (/^https:\/\//.test(u)) shell.openExternal(u);   // 방 안의 바깥 링크는 평소 브라우저로
    return { action: 'deny' };
  });
  // Alt+← = 뒤로 (맥은 Cmd+[)
  view.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if ((input.alt && input.key === 'ArrowLeft') || (IS_MAC && input.meta && input.key === '[')) { e.preventDefault(); roomBack(id); }
    // Ctrl+Shift+W = 위젯으로 (방에 초점이 있어도)
    if ((input.control || input.meta) && input.shift && String(input.key).toLowerCase() === 'w') { e.preventDefault(); S.widget?.enter(); }
  });
  view.webContents.on('focus', () => { S.lastFocusedRoom = id; sendRoomEvent({ type: 'focus', id }); });
  // claude.ai 쪽 제목이 바뀌면 칸 머리 제목도 ("대화 이름 - Claude" → "대화 이름")
  // OpenClaw 화면 제목은 에이전트 이름이라(12-15 15:30 칸 제목이 에이전트 이름으로 바뀜) · Gemini는 늘 'Google Gemini' — 세션 이름을 그대로 둠
  if (session.kind !== 'openclaw' && session.kind !== 'gemini') view.webContents.on('page-title-updated', (_e, t) => {
    // 사이트 이름뿐인 제목은 세션 이름을 덮지 않음(12-16 노트북 실물: 코드 세션 칸 제목이 'Claude Code'로 바뀜) — pageTitleOf
    const clean = pageTitleOf(t);
    if (clean) sendRoomEvent({ type: 'title', id, title: clean });
  });
  reviveContents(view.webContents, '방');
  win.contentView.addChildView(view);
  S.rooms.set(id, { view, accountId: account.id, title: session.title || T('세션'), url });
  view.webContents.loadURL(url).catch(() => {});   // 인터넷 끊김·도중 이동은 화면이 스스로 오류 화면을 보임(처리 안 된 약속 거절로 기록만 쌓이던 것)
  S.lastFocusedRoom = id;
  return { id, title: session.title || T('세션'), account: accountLabel(account, '') };
}

/** 화면이 계산한 자리대로 방들을 놓는다. 목록에 없는 방은 숨긴다. */
function roomLayout(list) {
  const seen = new Set();
  for (const r of list || []) {
    const room = S.rooms.get(r.id);
    if (!room) continue;
    seen.add(r.id);
    room.view.setBounds({ x: Math.round(r.x), y: Math.round(r.y), width: Math.max(0, Math.round(r.w)), height: Math.max(0, Math.round(r.h)) });
    fitRoomZoom(room.view, r.w, r.h, !!r.fit);
    if (!room.view.getVisible()) {
      room.view.setVisible(true);
      // 처음 보일 때만 초점을 방으로(작은 창을 닫거나 나눔선을 놓을 때마다 초점이 튀지 않게)
      if (!room.shownOnce) { room.shownOnce = true; room.view.webContents.focus(); }
    }
  }
  for (const [id, room] of S.rooms) if (!seen.has(id)) room.view.setVisible(false);
}

/**
 * 방 안에서 뒤로. 처음 연 화면이면 아무 일도 하지 않는다 — 전에는 그 칸을 닫았는데(이 칸에서 연 방이면 허브로 돌아감),
 *   닫기는 × 가 따로 있어 뒤로를 누르다 창이 꺼지는 것이 뜻밖이었음
 *   Alt+← · 마우스 뒤로 버튼도 같은 길이라 같음.
 */
function roomBack(id) {
  const room = S.rooms.get(id);
  if (!room) return;
  const nav = room.view.webContents.navigationHistory;
  if (nav.canGoBack() && nav.getActiveIndex() > 0) nav.goBack();
}

/** 방(WebContentsView)을 닫음 — 창에서 떼고 내용을 닫고 S.rooms에서 지움, 마지막으로 초점 받은 방이면 그 표시도 지움. 없는 id면 아무것도 안 함 */
function roomClose(id) {
  const room = S.rooms.get(id);
  if (!room) return;
  try { S.win.contentView.removeChildView(room.view); } catch {}
  try { room.view.webContents.close(); } catch {}
  S.rooms.delete(id);
  if (S.lastFocusedRoom === id) S.lastFocusedRoom = null;
}

// ─────────────────────────────────────────────────────────────
// 화면이 죽으면 다시 불러오기
// ─────────────────────────────────────────────────────────────
/**
 * 화면 프로세스가 죽으면(메모리 부족·그래픽 드라이버 등) 빈 창으로 남지 않게 다시 불러옴 — 5분에 3번까지만(계속 죽으면 멈춤)
 *   (12-12 검수: 예전엔 기록만 남기고 창은 하얗게 멈춘 채였음)
 */
function reviveOnCrash(w, tag) { reviveContents(w.webContents, tag, w); }
/** 화면 프로세스가 죽으면(render-process-gone) 0.5초 뒤 다시 불러옴(wc.reload) — 5분에 3번까지만. w가 허브 창이면 열어 둔 방을 먼저 닫고 창 크기를 되돌림(방만 남지 않게) · 정상 종료나 앱 끝내는 중은 무시 */
function reviveContents(wc, tag, w = null) {
  const times = [];
  wc.on('render-process-gone', (_e, d) => {
    if (d?.reason === 'clean-exit' || S.quitting || wc.isDestroyed()) return;
    const now = Date.now();
    while (times.length && now - times[0] > 5 * 60000) times.shift();
    if (times.length >= 3) { console.error(`[${tag}] 화면이 계속 멈춰 다시 불러오기를 그만둠`); return; }
    times.push(now);
    // 허브 화면이 새로 뜨면 열어 둔 방(칸)을 모르므로, 화면 위에 방만 남지 않게 먼저 닫음
    if (w && w === S.win) { for (const id of [...S.rooms.keys()]) roomClose(id); shrinkBackAfterRooms(); }
    setTimeout(() => { if (!wc.isDestroyed()) { console.warn(`[${tag}] 화면을 다시 불러옴`); wc.reload(); } }, 500);
  });
}

module.exports = { sendRoomEvent, roomOpen, roomLayout, roomBack, roomClose, reviveOnCrash, reviveContents, pageTitleOf };
