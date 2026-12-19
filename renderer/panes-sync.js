'use strict';
/**
 * renderer/panes-sync.js — 칸 배열을 main에 알리기(sendPanes — 창 크기 · 방 목록)와 방 화면 자리(sendRoomLayout — rAF로 묶음) ·
 *   메뉴 · 보기 판이 방 위로 내려올 때 그 방만 그림으로 가리기(reconcileRoomCover) · 작은 창 동안 방 숨기기(setRoomsHidden) ·
 *   쌓는 방향 바꾸기(setRoomStack) · main이 보내는 방 소식(api.onRoomEvent).
 * 실리는 곳: index.html <script> 24개 가운데 13째(앞 panes-rooms.js · 뒤 panes-fit.js)
 * 전역으로 내놓는 이름(함수): sendPanes · cssPx · scheduleRoomLayout · sendRoomLayout · roomsUnderMenus · setRoomSnap · reconcileRoomCover · syncRoomCover
 *   setRoomsHidden · setRoomStack · syncStackPick
 * 전역으로 내놓는 이름(값): lastPanesKey · lastSent · layoutQueued · lastLayoutKey · lastRoomRect · coverIds · coverBusy · COVER_SEL · paneRO
 * 조심할 것: 방 화면(WebContentsView)은 페이지 위에 얹혀 있어 페이지가 그린 메뉴를 가린다 — 자리 알림을 빠뜨리면 메뉴가 방 밑에 숨는다.
 *   방 소식 콜백은 settings · app 쪽 함수도 부른다(그 파일들은 뒤에 실림 — 방 소식은 방을 연 뒤에만 옴).
 */

// ─────────────────────────────────────────────────────────────
// main에 알리기
// ─────────────────────────────────────────────────────────────
let lastPanesKey = '';
let lastSent = { open: 0, hub: true, stack: false };   // 지난번에 알린 꼴 — 세션이 늘었는지 봄
/**
 * 칸 수가 바뀌면 main에 알림 → main이 창을 세션 수에 맞게 키움(src/main/rooms-size.js setPanes).
 *   창을 키우는 때는 '세션을 새로 폈을 때 · 허브를 다시 놓았을 때 · 쌓는 방향을 바꿨을 때'뿐 — 접거나 닫을 때, 창이 좁아 저절로 접고 펼 때(keepWindow)는
 *   keep으로 알려 창을 그대로 둠(전에는 세션 하나를 접어도, 줄여 둔 창이 도로 커졌음).
 */
function sendPanes() {
  const open = openRooms().length, rail = foldedRooms().length ? RAIL_W : 0;
  const stack = stackV() ? open : 0;   // 아래로 쌓은 방 수(옆으로 쌓으면 0) — main이 창 높이를 정할 때 씀
  const key = `${shownPanes().length}:${open}:${rail}:${stack}`;
  const keepNow = keepWindow;
  keepWindow = false;
  if (key === lastPanesKey) return;
  const more = open > lastSent.open || (hasHub() && !lastSent.hub) || stackV() !== lastSent.stack;
  const keep = keepNow || !more;
  lastSent = { open, hub: hasHub(), stack: stackV() };
  lastPanesKey = key;
  // 창 너비를 정할 값도 함께: 허브 칸 너비(접었으면 띠) · 펴진 방 수 · 접은 방 목록 너비.
  //   펴진 방이 없으면 main은 방을 열기 전 창 크기로 되돌림(접은 방 목록이 있으면 그 너비만큼 더함)
  // size: 설정을 닫아 방을 되펼 때만 — 접기 전의 창 안쪽 크기. main이 평소 규칙(방마다 1000px) 대신 그 크기로 되돌림
  const size = open > 0 ? restoreSize : null;
  restoreSize = null;
  api.setPanes(shownPanes().length, open > 0, { hub: hasHub() ? (hubFolded ? HUB_FOLD_W : hubPx) : 0, rooms: roomCols(), rail, stack, keep, ...(size ? { size } : {}) });
}

/** :root의 px 변수 읽기(없으면 기본값) */
function cssPx(name, fallback) { const v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)); return Number.isFinite(v) ? v : fallback; }
let layoutQueued = false;
let lastLayoutKey = '';
/** 방 화면 자리 알리기 — rAF 한 번에 한 번으로 묶음 */
function scheduleRoomLayout() {
  if (layoutQueued) return;
  layoutQueued = true;
  requestAnimationFrame(() => { layoutQueued = false; sendRoomLayout(); });
}
/**
 * 열린 방 화면(WebContentsView)의 자리를 main에 알림(roomLayout) — 방 칸 몸체의 화면 좌표를 재어 보냄. 방 숨김 중(hideRooms)이면 빈 목록 · 접은 방 · 메뉴에 가려 둔 방은 뺌 · 틀 없는 창은 가장자리 손잡이
 *   폭만큼, 나눔선 쪽은 잡는 자리만큼 들여 놓음
 */
function sendRoomLayout() {
  reconcileRoomCover();   // 메뉴 · 보기 판과 겹치는 방은 가리고, 벗어난 방은 풀어 줌(아래 '메뉴 · 보기 판이 방 화면 위로 내려올 때')
  const list = hideRooms > 0 ? [] : openRooms().filter(p => roomEls.has(p.id) && roomEls.get(p.id).isConnected && !coverIds.has(p.id)).map(p => {   // 접은 방 · 메뉴에 가려 둔 방은 목록에 없음 → main이 그 화면을 숨김
    const b = $('.pane-body', roomEls.get(p.id)).getBoundingClientRect();
    // 틀 없는 창(칸만 띄우기): 방 화면은 페이지 위에 얹혀 가장자리 손잡이(.rz)를 가림 → 창 끝에 닿는 쪽은 손잡이 폭만큼 들여 놓음
    //   (12-16 02:21 — 방을 연 채로는 오른쪽 · 아래를 잡을 수 없었음)
    //   들여 놓는 폭은 손잡이 폭(css/10-float.css --rz · --rz-r)을 따르되 10px까지
    const fl = document.documentElement.classList.contains('float');
    const rz = fl ? Math.min(10, cssPx('--rz', 16)) : 0, rzR = fl ? Math.min(10, cssPx('--rz-r', 8)) : 0;   // 방 화면 둘레의 빈 띠가 너무 넓어지지 않게 10px까지만
    let cutR = fl && b.right > window.innerWidth - rzR ? Math.round(b.right - (window.innerWidth - rzR)) : 0;
    const cutB = fl && b.bottom > window.innerHeight - rz ? Math.round(b.bottom - (window.innerHeight - rz)) : 0;
    let cutL = fl && b.left < rz ? Math.round(rz - b.left) : 0;
    // 나눔선에 닿는 쪽도 잡는 자리(--div-grab)만큼 들여 놓음 — 방 화면이 나눔선의 잡는 자리를 덮어, 방과 방 사이에서는 1px 선만 잡혔음
    const grab = cssPx('--div-grab', 6), node = roomEls.get(p.id);
    const prev = node.previousElementSibling, next = node.nextElementSibling;
    const rowsMode = node.parentElement?.classList.contains('stack-v');
    let cutT = 0, cutBot = cutB;
    // 아래로 쌓았을 때: 방 사이는 가로선(위 · 아래를 들임), 허브와의 세로선은 모든 방의 왼쪽에 닿음
    if (prev?.classList.contains('divider')) { if (prev.classList.contains('h')) cutT = grab; else cutL = Math.max(cutL, grab); }
    if (next?.classList.contains('divider')) { if (next.classList.contains('h')) cutBot = Math.max(cutBot, grab); else cutR = Math.max(cutR, grab); }
    if (rowsMode && hasHub()) cutL = Math.max(cutL, grab);
    // fit: 아래로 쌓아 낮아진 방 — main이 화면을 조금 줄여 그려 더 많이 보이게 함(roomLayout)
    return {
      id: p.id, x: Math.round(b.left) + cutL, y: Math.round(b.top) + cutT,
      w: Math.max(0, Math.round(b.width) - cutL - cutR), h: Math.max(0, Math.round(b.height) - cutT - cutBot), fit: rowsMode ? 1 : 0,
    };
  });
  for (const r of list) lastRoomRect.set(r.id, r);   // 메뉴에 가릴 때 찍은 그림을 같은 자리에 깔려고 기억
  const key = JSON.stringify(list);
  if (key === lastLayoutKey) return;
  lastLayoutKey = key;
  api.roomLayout(list);
}
// ─────────────────────────────────────────────────────────────
// 메뉴 · 보기 판이 방 화면 위로 내려올 때 (12-16 노트북 실물 검수: 세션을 연 채 '보기'를 누르면 판의 첫 줄만 보이고 '세션 쌓기'는 가려 누를 수 없었음)
//   방 화면(WebContentsView)은 페이지 위에 얹혀 있어, 페이지가 그린 메뉴를 가린다. 메뉴바에서 내려오는 메뉴는 칸 안에 가둘 수 없으므로
//   메뉴가 방과 겹치는 동안만 그 방 화면을 숨기고, 그 자리에 방금 찍은 그림(main room:snap)을 깔아 둔다 — 화면이 비지 않고 메뉴만 위에 뜸.
//   겹치지 않는 방은 그대로 둠. 작은 창(의견 · 확인)은 전처럼 방을 모두 숨김(setRoomsHidden).
// ─────────────────────────────────────────────────────────────
const lastRoomRect = new Map();   // 방 id → 마지막으로 main에 알린 자리 {x, y, w, h}
const coverIds = new Set();       // 지금 메뉴에 가려 화면을 숨겨 둔 방
const coverBusy = new Set();      // 그림을 찍는 중인 방
const COVER_SEL = ['#menu', '#view-pop', '#alert-pop'];
/** 지금 열려 있는 메뉴 · 판과 겹치는 방 */
function roomsUnderMenus() {
  const rects = COVER_SEL.map(sel => $(sel)).filter(n => n && !n.hidden).map(n => n.getBoundingClientRect()).filter(r => r.width > 0 && r.height > 0);
  const hit = new Set();
  if (!rects.length || hideRooms > 0) return hit;
  for (const p of openRooms()) {
    const n = roomEls.get(p.id);
    if (!n || !n.isConnected) continue;
    const b = $('.pane-body', n).getBoundingClientRect();
    if (rects.some(r => r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top)) hit.add(p.id);
  }
  return hit;
}
/** 방 칸에 찍어 둔 그림 깔기(url이 없으면 걷기) */
function setRoomSnap(id, url) {
  const body = roomEls.get(id) && $('.pane-body', roomEls.get(id));
  if (!body) return;
  let snap = $('.pane-snap', body);
  if (!url) { snap?.remove(); body.classList.remove('covered'); return; }
  if (!snap) body.append(snap = el('div', { class: 'pane-snap', 'aria-hidden': 'true' }));
  const b = body.getBoundingClientRect(), r = lastRoomRect.get(id);
  if (r) Object.assign(snap.style, { left: `${r.x - Math.round(b.left)}px`, top: `${r.y - Math.round(b.top)}px`, width: `${r.w}px`, height: `${r.h}px` });
  snap.style.backgroundImage = `url("${url}")`;
  body.classList.add('covered');
}
/**
 * 가릴 방 다시 맞추기 — 방 자리를 알릴 때마다(sendRoomLayout) 먼저 한 번.
 *   메뉴가 걷힌 방은 바로 풀고(메뉴가 닫히는 길이 여럿이고, 열린 판 아래로 방이 새로 열리거나 옮겨 오기도 해서 자리를 알릴 때마다 봄),
 *   새로 겹친 방은 그림을 찍은 뒤 가림(찍는 동안은 그대로 보이다가, 그림이 오면 자리를 다시 알림).
 */
function reconcileRoomCover() {
  if (!coverIds.size && !COVER_SEL.some(sel => { const n = $(sel); return n && !n.hidden; })) return;   // 열린 메뉴도 가린 방도 없음 — 평소
  const want = roomsUnderMenus();
  for (const id of [...coverIds]) if (!want.has(id)) {
    coverIds.delete(id);
    setTimeout(() => { if (!coverIds.has(id)) setRoomSnap(id, ''); }, 90);   // 화면이 다시 뜬 뒤에 그림을 걷음(사이에 빈 판이 비치지 않게)
  }
  for (const id of want) if (!coverIds.has(id) && !coverBusy.has(id)) {
    coverBusy.add(id);
    const done = (url) => {
      coverBusy.delete(id);
      if (!roomsUnderMenus().has(id)) return;   // 찍는 사이 메뉴가 닫혔음
      setRoomSnap(id, typeof url === 'string' ? url : '');
      coverIds.add(id);
      lastLayoutKey = ''; sendRoomLayout();
    };
    // 그림이 늦으면(무거운 화면) 기다리지 않고 가림 — 그때는 '잠시 가려 둠' 글이 보임
    Promise.race([Promise.resolve(api.roomSnap ? api.roomSnap(id) : null), new Promise(res => setTimeout(() => res(null), 220))]).then(done, () => done(null));
  }
}
/** 메뉴가 열리고 닫히고 크기가 바뀔 때: 자리를 다시 알림(그 안에서 가릴 방을 맞춤) */
function syncRoomCover() { lastLayoutKey = ''; sendRoomLayout(); }
document.addEventListener('DOMContentLoaded', () => {
  const mo = new MutationObserver(() => syncRoomCover());
  for (const sel of COVER_SEL) { const n = $(sel); if (n) mo.observe(n, { attributes: true, attributeFilter: ['hidden', 'style'], childList: true }); }
});
/** 작은 창·나눔선 끌기 동안 방 화면 숨기기(+1) / 다시 보이기(-1) */
function setRoomsHidden(delta) {
  hideRooms = Math.max(0, hideRooms + delta);
  document.body.classList.toggle('rooms-hidden', hideRooms > 0);
  if (hideRooms > 0) sendRoomLayout(); else scheduleRoomLayout();
}
const paneRO = new ResizeObserver(() => scheduleRoomLayout());
window.addEventListener('resize', () => { $('#panes')?.style.setProperty('--pane-min', `${paneMin()}px`); applyHubWidth(); applyStack(); scheduleRoomLayout(); });
/**
 * 쌓는 방향 바꾸기(보기 판의 '세션 쌓기' — 옆으로 / 아래로). 바꾸면 방들의 비율을 똑같이 되돌림(너비 비율을 높이 비율로 물려받지 않게).
 *   펴진 방이 한도를 넘으면(화면이 낮아 아래로는 셋까지인데 넷이 펴져 있음 등) 오른쪽 · 아래 끝 방부터 접음.
 */
function setRoomStack(dir) {
  const v = dir === 'v' ? 'v' : 'h';
  if ((hubSettings().roomStack === 'v' ? 'v' : 'h') === v) return;
  if (state) state.settings = { ...(state.settings || {}), roomStack: v };   // 저장 응답을 기다리지 않고 바로 반영
  saveSettings({ roomStack: v });
  panes.forEach(p => { if (p.kind === 'room') p.w = 1; });
  for (let rs = openRooms(); rs.length > 1 && (v === 'v' ? rs.length > roomCapV() : shownPanes().length > paneCap()); rs = openRooms()) rs[rs.length - 1].folded = true;
  lastLayoutKey = '';
  renderPanes();
  scheduleFitRooms();   // 방향이 바뀌면 들어가는 수도 달라짐
}
/** 보기 판의 '세션 쌓기' 두 버튼에 지금 값 표시 */
function syncStackPick() {
  const v = stackV();
  $('#stack-h')?.classList.toggle('on', !v);
  $('#stack-v')?.classList.toggle('on', v);
}
// 허브 머리의 접기 · 접은 띠의 펴기
document.addEventListener('DOMContentLoaded', () => {
  $('#hub-fold')?.addEventListener('click', () => foldHub(true));
  $('#hub-unfold')?.addEventListener('click', () => foldHub(false));
  $('#btn-fold-all')?.addEventListener('click', () => foldAllRooms());
  $('#stack-h')?.addEventListener('click', () => setRoomStack('h'));
  $('#stack-v')?.addEventListener('click', () => setRoomStack('v'));
  syncStackPick();
});

// main이 보내는 방 소식
api.onRoomEvent((ev) => {
  if (!ev || !ev.id) return;
  // 따로 연 창에서 '허브에 넣기' — main이 방을 이미 만들어 둠. 옆 칸으로 더함(같은 세션이 접혀 있거나 열려 있어도 새 칸 — 주소가 달라졌을 수 있어서)
  if (ev.type === 'adopt') {
    if (panes.some(p => p.id === ev.id)) return;
    const room = { kind: 'room', id: ev.id, title: ev.title || T('세션'), sessTitle: ev.sessTitle || ev.title || '', account: ev.account || '', sid: ev.sid || null, accountId: ev.accountId || null, w: 1 };
    if (typeof noteOpened === 'function' && room.accountId) noteOpened(room.accountId);
    placeRoom(room, 'side');
    focusedRoom = room.id;
    renderPanes();
    if (ev.zoom && ev.zoom !== 1) showPaneZoom(room.id, ev.zoom);
    return;
  }
  if (ev.type === 'zoom') { showPaneZoom(ev.id, ev.z); return; }   // Ctrl+휠 · 단축키로 바뀐 배율
  if (ev.type === 'exit') exitPane(ev.id);
  else if (ev.type === 'closed') dropPane(ev.id);
  else if (ev.type === 'title') {
    const p = panes.find(x => x.id === ev.id);
    if (!p) return;
    const custom = p.sid ? customRoomTitle(p.sid) : null;   // 사용자가 정한 방 이름이 먼저
    p.title = custom || ev.title || p.title;
    renderPanes();
  } else if (ev.type === 'focus') {
    focusedRoom = ev.id;
    for (const [id, n] of roomEls) n.classList.toggle('active', id === ev.id && panes.length > 1);
  }
});
