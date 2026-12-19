'use strict';
/**
 * renderer/panes-rooms.js — 방 칸 열기 · 닫기 · 접기: 허브에서 열기(openRoomFromHub · placeRoom) · 제목 · 뒤로/닫기/새 창 · 분할 ·
 *   접기/펴기(foldRoom · foldAllRooms · unfoldRoom) · 설정을 여는 동안 접어 두기(settingsStash) · 접은 목록(roomRailEl) · 반짝(flashPane).
 *   규칙은 panes.js 머리의 '규칙'.
 * 실리는 곳: index.html <script> 24개 가운데 12째(앞 panes.js · 뒤 panes-sync.js)
 * 전역으로 내놓는 이름(함수): openRoomFromHub · placeRoom · roomListTitle · customRoomTitle · exitPane · closePane · roomToWindow · dropPane · splitWithHub
 *   normalizePanes · foldRoom · foldAllRooms · unfoldRoom · stashRoomsForSettings · restoreRoomsAfterSettings · settingsYieldsToRoom · refreshRoomRail · takeSeat · afterRoomGone
 *   roomRailEl · flashPane
 * 전역으로 내놓는 이름(값): settingsStash · restoreSize · railEl · focusedRoom
 * 조심할 것: 설정 판과 펴진 방은 함께 있지 않는다(test/fuzz-probe.js C-설정이 봄) — 방을 펴거나 여는 길은 settingsYieldsToRoom을 거칠 것.
 */

// ─────────────────────────────────────────────────────────────
// 방 열기·닫기
// ─────────────────────────────────────────────────────────────
/**
 * 허브에서 방 열기.
 *   mode 'side'(기본 동작) = 맨 오른쪽에 새 칸 — 칸이 다 찼으면 맨 오른쪽 방을 바꿈, 'replace' = 허브 칸을 그 방으로 바꿈
 *   같은 세션이 이미 칸에 열려 있으면 새로 열지 않고 그 칸을 반짝 알려 준다.
 */
async function openRoomFromHub(accountId, sess, mode = 'side') {
  if (opening) return;
  const same = panes.find(p => p.kind === 'room' && p.sid && p.sid === sess.id);
  if (same) { if (same.folded) unfoldRoom(same.id); else flashPane(same.id); return; }   // 접어 둔 세션이면 다시 폄
  opening = true;
  let r;
  try { r = await api.roomOpen(accountId, sess); } catch (e) { console.warn('방 열기 실패', e); }
  opening = false;
  if (!r || !r.id) return;
  const room = {   // sessTitle = 열 때 계정 칸에 떠 있던 세션 이름
    kind: 'room', id: r.id, title: customRoomTitle(sess.id) || r.title || sess.title, sessTitle: sess.title || '',
    account: r.account || '', sid: sess.id, accountId, w: 1,
  };
  if (typeof noteOpened === 'function') noteOpened(accountId);   // 세션을 연 계정을 줄 목록 맨 위로(sidelist.js)
  placeRoom(room, mode);
  focusedRoom = room.id;
  renderPanes();
}

/**
 * 창이 좁아 이미 무언가를 저절로 접어 둔 때(panes-fit.js)에 방을 새로 펴면, 창을 키우지 않고 자리를 바꿔 앉힌다 —
 *   사용자가 일부러 줄여 둔 창이라서. tight = 방을 펴기 전에 이미 그런 상태였나(isSqueezed — 펴고 나면 표시가 바뀌므로 부른 쪽이 먼저 봄). 자리가 모자라면 다른 방이 대신 저절로 접힘(새로 편 방은 남음).
 */
function takeSeat(room, tight) {
  if (!tight) return;
  keepWindow = true;
  while (openRooms().length > 1 && !roomsFit(openRooms().length)) if (!autoFold(room.id)) break;
}
/**
 * 새 방 칸을 칸 배열에 놓기(그리기는 부른 쪽이).
 *   'side'    맨 오른쪽에 더함 — 너비는 이미 열린 방들의 평균(처음이면 허브와 같게)이라 모든 칸이 같은 비율로 조금씩 좁아짐.
 *             칸이 다 찼으면(paneCap) 맨 오른쪽 방을 접고(닫지 않음 — 오른쪽 목록으로) 새 방을 더함.
 *   'replace' 허브 칸을 그 방으로 바꿈(허브가 없으면 끝에 더함)
 */
function placeRoom(room, mode) {
  settingsYieldsToRoom();   // 설정을 연 채 세션을 새로 엶 — 사용자의 뜻이 먼저(설정 판을 닫고, 접어 둔 방을 자동으로 다시 펴지 않음)
  // 첫 방: 허브 칸은 지금 너비(= 방을 열기 전의 창 너비)를 그대로 가짐. 창은 main이 방 자리만큼 넓힘(setPanes)
  if (!hasOpenRoom() && hasHub()) { hubPx = sideWidthPref(); hubFolded = false; }   // 첫 방: 허브는 계정 줄 목록 너비로
  let hi = panes.findIndex(p => p.kind === 'hub');
  if (hi < 0) hi = panes.length - 1;
  if (mode === 'side') {
    const rs = openRooms(), tight = isSqueezed();
    room.w = rs.length ? rs.reduce((s, p) => s + (p.w || 1), 0) / rs.length : (panes[hi].w || 1);
    if (roomsFull() && rs.length) { const last = rs[rs.length - 1]; last.folded = true; room.w = last.w || room.w; }
    panes.push(room);
    takeSeat(room, tight);
  } else if (panes[hi] && panes[hi].kind === 'hub') {
    room.w = panes[hi].w || 1;
    panes[hi] = room;
  } else {
    panes.push(room);
  }
}

/**
 * 접은 세션 목록에 보일 이름 — 계정 칸의 세션 목록에 떠 있는 그 이름(12-16 02:39).
 *   방 칸 제목(p.title)은 열린 페이지의 제목을 따라 바뀌어('Claude' 같은 사이트 이름이 되기도 함) 목록에서 어느 세션인지 알기 어려웠음.
 *   지금 상태의 세션 목록에서 찾고(이름을 바꿨으면 바뀐 이름), 목록에서 빠졌으면 열 때의 이름, 그것도 없으면 칸 제목.
 */
function roomListTitle(p) {
  if (p.sid) for (const a of state?.accounts || []) for (const x of a.sessions || []) if (x.id === p.sid && x.title) return x.title;
  return p.sessTitle || p.title || T('세션');
}
/** 세션 목록에서 사용자가 정한 방 이름(있으면 그게 칸 제목으로 먼저) */
function customRoomTitle(sid) {
  for (const a of state?.accounts || []) for (const x of a.sessions || []) if (x.id === sid && x.customTitle) return x.title;
  return null;
}

/** '뒤로'가 처음 화면일 때(main의 exit) · '허브' 단추: 허브가 없으면 이 칸을 허브로, 있으면 닫기 */
function exitPane(id) {
  const i = panes.findIndex(p => p.id === id);
  if (i < 0) return;
  api.roomClose(id);
  const seat = !panes[i].folded;
  if (!hasHub()) panes[i] = { kind: 'hub', w: panes[i].w || 1 };
  else panes.splice(i, 1);
  afterRoomGone(seat);
}

/** ✕ — 그 칸 닫기 (id 없으면 허브 칸) */
function closePane(id) {
  const i = id ? panes.findIndex(p => p.id === id) : panes.findIndex(p => p.kind === 'hub');
  if (i < 0) return;
  if (panes[i].kind === 'room') api.roomClose(panes[i].id);
  const seat = panes[i].kind === 'room' && !panes[i].folded;
  panes.splice(i, 1);
  afterRoomGone(seat);
}

/** 방을 따로 창으로 — 칸에서 바로 뺀다(main이 'closed'를 보내도 이미 없음) */
function roomToWindow(id) {
  const p = panes.find(x => x.id === id);
  api.roomToWindow(id, p ? { sid: p.sid || null, sessTitle: roomListTitle(p) } : null);   // 세션 id · 이름을 함께 — 그 창에서 '허브에 넣기'로 돌아올 때 다시 받음
  dropPane(id);
}

/** main이 닫았다고 알려 준 방 → 칸에서 빼기 */
function dropPane(id) {
  const i = panes.findIndex(p => p.id === id);
  if (i < 0) return;
  const seat = !panes[i].folded;
  panes.splice(i, 1);
  afterRoomGone(seat);
}
/** 방이 칸에서 빠진 뒤 다시 그리기. seat = 펴져 있던 방이라 자리가 났나 → 창이 좁아 저절로 접혔던 방이 있으면 그 자리에 폄(panes-fit.js) */
function afterRoomGone(seat) {
  normalizePanes();
  if (seat && autoFolded().length) openNextAuto(); else renderPanes();
}

/** '분할' — 그 방 왼쪽에 허브 칸 */
function splitWithHub(id) {
  if (hasHub() || shownPanes().length >= paneCap()) return;
  const i = panes.findIndex(p => p.id === id);
  if (i < 0) return;
  panes.forEach(p => { p.w = 1; });
  panes.splice(i, 0, { kind: 'hub', w: 1 });
  renderPanes();
}

/** 칸 판(panes) 보정 — 비었으면 허브 칸 하나로 · 펴진 방도 허브도 없으면(접은 방만 남음) 허브를 맨 앞에 다시 놓음(빈 창이 되지 않게) */
function normalizePanes() {
  if (!panes.length) panes = [{ kind: 'hub', w: 1 }];
  if (!hasHub() && !hasOpenRoom()) panes.unshift({ kind: 'hub', w: 1 });   // 접은 방만 남았으면 허브를 다시 놓음(빈 창이 되지 않게)
}

// ─────────────────────────────────────────────────────────────
// 방 접기 · 펴기 — 접은 방은 오른쪽 끝 목록(#room-rail)에 한 줄씩
// ─────────────────────────────────────────────────────────────
/** 방 하나 접기(사용자가 누름) — 저절로 접힌 것(p.auto)과 달리 창을 늘려도 접힌 채로 있음 */
function foldRoom(id) {
  const p = panes.find(x => x.id === id && x.kind === 'room');
  if (!p || p.folded) return;
  p.folded = true; p.auto = 0;
  if (focusedRoom === id) focusedRoom = null;
  if (!hasOpenRoom()) forgetAutoFolds();   // 마지막 방까지 접음 = 계정 칸으로 돌아가겠다는 뜻 → 저절로 접혔던 것도 그대로 접어 둠
  normalizePanes();
  renderPanes();
}
/** 펴진 방을 모두 접기 — 허브는 칸 격자로 돌아감. keepAuto: 설정을 여는 동안 잠깐 접는 것 — 닫으면 이어지게 '저절로 접힘' 표시를 남김 */
function foldAllRooms(keepAuto = false) {
  if (!hasOpenRoom()) return;
  if (!keepAuto) forgetAutoFolds();
  for (const p of openRooms()) p.folded = true;
  focusedRoom = null;
  normalizePanes();
  renderPanes();
}
/** 접은 방 다시 펴기 — 칸이 다 찼으면 맨 오른쪽에 펴져 있던 방을 대신 접음 */
function unfoldRoom(id) {
  const p = panes.find(x => x.id === id && x.kind === 'room');
  if (!p || !p.folded) return;
  settingsYieldsToRoom();   // 설정을 연 채 접은 목록에서 직접 폄 — 그 방만 펴고 설정 판은 닫음(placeRoom과 같은 규칙)
  if (!hasOpenRoom() && hasHub()) { hubPx = sideWidthPref(); hubFolded = false; }   // 펴진 방이 다시 생김: 허브는 계정 줄 목록 너비로
  const rs = openRooms(), tight = isSqueezed();
  if (roomsFull() && rs.length) rs[rs.length - 1].folded = true;
  p.w = rs.length ? rs.reduce((s, x) => s + (x.w || 1), 0) / rs.length : 1;
  p.folded = false; p.auto = 0;
  focusedRoom = id;
  takeSeat(p, tight);
  if (typeof noteOpened === 'function' && p.accountId) noteOpened(p.accountId);   // 그 계정을 줄 목록 맨 위로
  renderPanes();
}
// ─────────────────────────────────────────────────────────────
// 설정을 여는 동안 세션 접어 두기 (12-16 10:55 시안 1 가)
//   까닭: 세션을 펴 둔 동안 허브는 좁은 계정 줄 목록(320px)이라, 그 안에 뜨는 설정 판은 라벨이 잘리고 줄이 꺾였음(경우의 수 훑기의 '옆 칸 모드의 설정 판').
//   설정을 여닫는 길은 모두 settings.js toggleSettings 하나로 모인다(메뉴바 설정 버튼 · 설정 판의 닫기 · 처음 안내의 '설정 열기' · 위젯의 설정 열기 → main → onHubOpenSettings).
//   toggleSettings가 열 때 stashRoomsForSettings, 닫을 때 restoreRoomsAfterSettings를 부른다.
//   규칙
//   · 열 때: 펴져 있던 방의 id · 차례 · 비율(w) · 허브 접힘 · 허브 칸 유무 · 초점 · 창 안쪽 크기를 적어 두고 모두 접음(닫지 않음 — 화면 · 쓰던 글 그대로).
//       창은 평소 '모두 접기'와 같은 길로 방을 열기 전 크기 + 접은 목록이 됨(sendPanes → main setPanes).
//   · 닫을 때: 적어 둔 방을 그 차례 · 비율로 다시 폄. 창도 접기 전 크기로(want.size — main setPanes). 원래부터 접혀 있던 방은 접힌 채.
//       그사이 닫은 방은 건너뜀. 쌓는 방향을 바꿨으면 비율은 똑같이(setRoomStack과 같은 규칙), 한도를 넘는 방은 접힌 채.
//   · 설정을 연 채 사용자가 세션을 펴거나(접은 목록 · 같은 세션 다시 누르기) 새로 열면(계정 칸 · 따로 연 창에서 '허브에 넣기'): 사용자의 뜻이 먼저 —
//       적어 둔 것을 버리고(나머지는 접힌 채, 자동으로 다시 펴지 않음) 설정 판을 닫는다. 그래서 '설정 판이 열려 있으면 펴진 방이 없다'가 늘 지켜진다
//       (test/fuzz-probe.js C-설정).
// ─────────────────────────────────────────────────────────────
let settingsStash = null;   // 설정을 여는 동안 접어 둔 것 { open: [{ id, w }], focused, hubFolded, hubAuto, hadHub, stack, size: { w, h } } — 없으면 null
/** 설정을 열 때 — 펴진 방이 있으면 적어 두고 모두 접음 */
function stashRoomsForSettings() {
  if (settingsStash || !hasOpenRoom()) return;
  settingsStash = {
    open: openRooms().map(p => ({ id: p.id, w: p.w || 1 })), focused: focusedRoom, hubFolded, hubAuto, hadHub: hasHub(), stack: stackV(),
    size: { w: window.innerWidth, h: window.innerHeight },
  };
  foldAllRooms(true);
}
/** 설정을 닫을 때 — 적어 둔 방을 접기 전 그대로 다시 폄(위 규칙) */
function restoreRoomsAfterSettings() {
  const st = settingsStash;
  settingsStash = null;
  if (!st) return;
  const back = st.open.map(o => ({ o, p: panes.find(x => x.kind === 'room' && x.id === o.id && x.folded) })).filter(x => x.p);
  if (!back.length) return;   // 그사이 다 닫았음
  // 허브 칸을 닫아 둔 꼴(방만 있던 꼴)이었으면, 모두 접을 때 다시 놓인 허브 칸(normalizePanes)을 뺌
  if (!st.hadHub) { const hi = panes.findIndex(p => p.kind === 'hub'); if (hi >= 0) panes.splice(hi, 1); }
  if (hasHub()) hubPx = sideWidthPref();   // 허브는 계정 줄 목록 너비로(unfoldRoom과 같음 — 끌어 바꾼 너비는 설정 sideW에 있음)
  const sameStack = st.stack === stackV();
  let n = 0;
  for (const { o, p } of back) {
    if (n && roomsFull()) break;   // 쌓는 방향을 바꿔 한도가 줄었으면 앞에서부터 들어가는 만큼만
    p.folded = false; p.w = sameStack ? o.w : 1; n++;
  }
  hubFolded = st.hubFolded && hasHub(); hubAuto = hubFolded && st.hubAuto;
  focusedRoom = back.some(x => x.o.id === st.focused && !x.p.folded) ? st.focused : back[0].o.id;
  if (n === back.length && n === st.open.length && sameStack) restoreSize = st.size;   // 모두 그대로 되폈을 때만 창도 접기 전 크기로
  normalizePanes();
  renderPanes();
}
/** 설정을 연 채 사용자가 세션을 펴거나 새로 엶 — 적어 둔 것을 버리고 설정 판을 닫음(placeRoom · unfoldRoom이 부름) */
function settingsYieldsToRoom() {
  if (settingsStash) forgetAutoFolds();
  settingsStash = null;
  if ($('#settings-wrap')?.classList.contains('open') && typeof toggleSettings === 'function') toggleSettings(false);
}
let restoreSize = null;   // 다음 sendPanes에 실어 보낼 '되돌릴 창 안쪽 크기'(설정을 닫아 방을 되펼 때 한 번)

/**
 * 접은 방 목록(오른쪽 끝) — 줄 하나 = 방 하나: 누르면 펴기, × 는 닫기. 하나만 만들어 두고 내용만 다시 채움.
 *   줄은 세 줄 높이: 제목 두 줄(넘치면 줄임표) + 셋째 줄에 계정 이름 · 서비스(Claude · Gemini · Higgsfield …)
 */
let railEl = null;
/** 상태가 새로 왔을 때(세션 이름이 바뀌었을 수 있음) 접은 목록의 이름만 다시 — app.js render가 부름 */
function refreshRoomRail() { if (railEl && railEl.isConnected) roomRailEl(foldedRooms()); }
/** 접은 방 목록(#room-rail)을 list(접은 방 panes 항목들)로 다시 채워 돌려줌(없으면 만듦) — 줄마다 방 이름 · 계정 · 서비스 꼬리표, 누르면 펴짐. 저절로 접힌 방(p.auto)은 풍선말로 '창을 넓히면 다시 펴요'를 알림 */
function roomRailEl(list) {
  if (!railEl) railEl = el('aside', { id: 'room-rail', 'aria-label': T('접은 세션') });
  railEl.replaceChildren(
    el('div', { class: 'rr-head' }, [el('span', { text: T('접은 세션') }), el('span', { class: 'rr-n', text: String(list.length) })]),
    el('div', { class: 'rr-list' }, list.map((p) => {
      const name = roomListTitle(p);
      const acc = (state?.accounts || []).find((a) => a.id === p.accountId);
      const svc = acc ? (acc.service || 'claude') : '';
      const svcName = svc ? (typeof SERVICE_LABEL !== 'undefined' && SERVICE_LABEL[svc]) || svc : '';
      const who = acc?.name || p.account || '';
      return el('div', { class: 'rr-row' }, [
      el('button', { class: 'rr-open', title: `${name}${who ? `\n${who}${svcName ? ` · ${svcName}` : ''}` : ''}\n${p.auto ? T('창이 좁아서 접혔어요. 창을 넓히거나 누르면 다시 펴져요') : T('눌러서 다시 펴기')}`, onclick: () => unfoldRoom(p.id) }, [
        el('span', { class: 'rr-t', text: name }),
        who || svcName ? el('span', { class: 'rr-a' }, [who ? el('span', { class: 'rr-who', text: who }) : null, svcName ? el('span', { class: `rr-svc svc-${svc}`, text: svcName }) : null]) : null]),
      el('button', { class: 'rr-x', title: T('이 세션 닫기'), 'aria-label': T('이 세션 닫기'), onclick: () => closePane(p.id) }, [icon(ICON.close, 11)]),
    ]); })),
  );
  return railEl;
}

let focusedRoom = null;
/** 같은 세션을 또 열려 할 때 그 칸 머리를 반짝 */
function flashPane(id) {
  const n = roomEls.get(id);
  if (!n) return;
  const h = $('.pane-head', n);
  h.animate([{ backgroundColor: 'var(--accent-soft)' }, { backgroundColor: 'var(--bar-bg)' }], { duration: 700, easing: 'ease-out' });
}
