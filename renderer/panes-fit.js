'use strict';
/**
 * renderer/panes-fit.js — 창이 좁아지거나 낮아져 세션이 다 안 들어가면 저절로 접고, 창이 다시 커지면 그렇게 접힌 것만 되편다.
 *   (12-16 22:28 시안 5 나 — ·)
 * 실리는 곳: index.html <script> 24개 가운데 14째(앞 panes-sync.js · 뒤 settings.js)
 * 전역으로 내놓는 이름(함수): autoFolded · forgetAutoFolds · isSqueezed · roomRoom · fitsAt · roomsFit · autoFold · fitRooms · scheduleFitRooms · openNextAuto
 * 전역으로 내놓는 이름(값): FIT_FOLD · FIT_OPEN · autoSeq · hubAuto · keepWindow
 *
 * 규칙
 *   · 저절로 접힌 방에는 p.auto(접힌 차례 번호)가 붙는다. 사용자가 접은 방에는 없다 → 창을 늘려도 접힌 채.
 *   · 접는 차례: 맨 끝(오른쪽 · 아래) 방부터, 지금 쓰는 방(focusedRoom)은 마지막까지 남김. 하나는 늘 펴 둔다.
 *   · 하나만 남아도 좁으면 왼쪽 계정 목록을 띠로 접는다(hubAuto) — 접은 목록이 생기며 132px을 쓰므로, 이렇게 하지 않으면 남은 방이 오히려 더 좁아진다.
 *   · 되펴는 차례: 계정 목록 → 나중에 접힌 방부터. 창이 커졌을 때만(줄이는 동안이나 사용자가 다른 방을 접었을 때는 되펴지 않음).
 *   · 접는 크기(FIT_FOLD)와 되펴는 크기(FIT_OPEN)를 다르게 둬 경계에서 접혔다 펴졌다 하지 않게 함.
 *   · 저절로 접고 펼 때 main은 창 크기를 건드리지 않는다(keepWindow → sendPanes의 keep) — 사용자가 줄이는 중인 창을 도로 키우지 않게.
 * 조심할 것: 설정 판이 열린 동안에는 펴진 방이 없어(panes-rooms.js settingsStash) 아무 일도 하지 않는다. p.auto는 그대로 남아 있다가 설정을 닫으면 이어진다.
 */

const FIT_FOLD = { w: 220, h: 160 };   // 방 하나가 이보다 좁거나(옆으로) 낮아지면(아래로, 머리 포함) 접음
const FIT_OPEN = { w: 240, h: 180 };   // 되폈을 때 방마다 이만큼은 나와야 폄. 너비는 PANE_MIN_FLOOR(240)와 같게 — paneCap이 허락한 수는 늘 들어가게

let autoSeq = 0;          // 저절로 접힌 차례 번호(클수록 나중에 접힘 → 먼저 되폄)
let hubAuto = false;      // 계정 목록을 우리가 접었나(사용자가 접었으면 false — 창을 늘려도 그대로)
let keepWindow = false;   // 다음 sendPanes에서 창 크기를 그대로 두라고 알림(한 번 쓰고 꺼짐)

/** 저절로 접힌 방들 — 나중에 접힌 것부터 */
const autoFolded = () => foldedRooms().filter(p => p.auto).sort((a, b) => b.auto - a.auto);
/** 저절로 접힌 것을 모두 '사용자가 접은 것'으로 침 — 펴진 방을 사용자가 다 접었을 때(그 뒤 창을 늘려도 튀어나오지 않게) */
function forgetAutoFolds() { for (const p of panes) if (p.auto) p.auto = 0; }
/** 창이 좁아 무언가를 저절로 접어 둔 상태인가 — 이때 세션을 새로 펴면 창을 키우지 않고 자리를 바꿔 앉힘(panes-rooms.js placeRoom · unfoldRoom) */
const isSqueezed = () => hasOpenRoom() && (hubAuto || autoFolded().length > 0);

/** 지금 창에서 방 n개를 펴고 접은 목록(rail) · 계정 목록 띠(strip)가 그럴 때, 방 하나가 갖는 크기 { w, h } — h는 아래로 쌓을 때만 뜻이 있음 */
function roomRoom(n, rail, strip) {
  const host = $('#panes'), W = host.clientWidth, H = host.clientHeight;
  // 계정 목록은 HUB_MIN까지 양보하므로(panes.js hubWidthNow) 그 바닥으로 셈
  const hub = !hasHub() ? 0 : strip ? HUB_FOLD_W : Math.min(HUB_MIN, W / 2);
  const free = W - hub - (rail ? RAIL_W : 0);
  return stackV() ? { w: free - 1, h: (H - (n - 1)) / n } : { w: (free - n) / n, h: H };
}
/** 그렇게 폈을 때 방마다 min만큼 나오나. 아래로 쌓으면 높이도 봄 */
function fitsAt(n, rail, strip, min) {
  const s = roomRoom(n, rail, strip);
  return stackV() ? s.h >= min.h && (strip || s.w >= min.w) : s.w >= min.w;
}
/** 펴진 방 n개를 그대로 둬도 되나(접을 만큼 좁거나 낮지 않나) — 접으면 나아지는 쪽만 봄: 옆으로 쌓으면 너비, 아래로 쌓으면 높이 */
const roomsFit = (n) => { const s = roomRoom(n, foldedRooms().length > 0, hubFolded); return stackV() ? s.h >= FIT_FOLD.h : s.w >= FIT_FOLD.w; };
/** 펴진 방 하나를 저절로 접음(표시만 — 그리기는 부른 쪽이). except = 남겨 둘 방 id */
function autoFold(except) {
  const rs = openRooms();
  const p = [...rs].reverse().find(x => x.id !== except) || null;
  if (!p || rs.length < 2) return false;
  p.folded = true; p.auto = ++autoSeq;
  return true;
}

/**
 * 지금 창 크기에 맞게 접고 편다. grew = 창이 커졌나(이때만 되폄).
 *   부르는 곳: 창 크기가 바뀔 때(아래 resize) · 쌓는 방향을 바꿨을 때 · 방을 닫아 자리가 났을 때(openNextAuto)
 */
function fitRooms(grew) {
  const host = $('#panes');
  if (!host || !hasOpenRoom() || host.clientWidth < 200 || host.clientHeight < 60) return;   // 최소화 · 숨은 창에서 온 크기는 보지 않음
  const before = () => `${hubFolded}|${openRooms().map(p => p.id)}`;
  const was = before();
  // ① 접기
  while (openRooms().length > 1 && !roomsFit(openRooms().length)) if (!autoFold(focusedRoom)) break;
  // ② 하나만 남았는데(아래로 쌓으면 한 열이라 늘) 그래도 좁으면 계정 목록을 띠로
  if (hasHub() && !hubFolded && (stackV() || openRooms().length === 1) && roomRoom(1, foldedRooms().length > 0, false).w < FIT_FOLD.w) { hubFolded = true; hubAuto = true; }
  // ③ 되펴기 — 이번에 접은 것이 없고 창이 커졌을 때만
  if (grew && was === before()) {
    if (hubAuto && fitsAt(openRooms().length, foldedRooms().length > 0, false, FIT_OPEN)) { hubFolded = false; hubAuto = false; }
    for (const p of hubAuto ? [] : autoFolded()) {
      if (roomsFull() || !fitsAt(openRooms().length + 1, foldedRooms().length > 1, hubFolded, FIT_OPEN)) break;
      p.folded = false; p.auto = 0;
    }
  }
  if (was === before()) return;
  keepWindow = true;
  renderPanes();
}

/** 펴진 방을 닫아 자리가 났을 때 — 저절로 접혀 있던 방을 그 자리에 폄. 펴진 방이 하나도 안 남았으면 크기와 상관없이 하나는 폄 */
function openNextAuto() {
  const next = autoFolded()[0];
  if (!next) return;
  if (!hasOpenRoom()) { next.folded = false; next.auto = 0; focusedRoom = next.id; if (hasHub()) hubPx = sideWidthPref(); }
  keepWindow = true;
  renderPanes();
  fitRooms(true);
}

// 창 크기가 바뀔 때: 0.1초에 한 번씩만 봄(끄는 동안에도 따라가되, 매 틀마다 방을 접고 펴지 않게)
let fitRoomsT = 0, fitLastW = 0, fitLastH = 0;
/** 방 화면 크기 맞추기(fitRooms)를 창 크기 변화(resize) 100ms 뒤 한 번만 하게 예약 — 나눔선을 끄는 동안(body.resizing)은 미루고, 창이 커졌는지(grew)를 같이 넘김 */
function scheduleFitRooms() {
  if (fitRoomsT) return;
  fitRoomsT = setTimeout(() => {
    fitRoomsT = 0;
    if (document.body.classList.contains('resizing')) { scheduleFitRooms(); return; }   // 나눔선을 끄는 동안은 미룸
    const w = window.innerWidth, h = window.innerHeight;
    const grew = w > fitLastW + 1 || h > fitLastH + 1;
    fitLastW = w; fitLastH = h;
    fitRooms(grew);
  }, 100);
}
window.addEventListener('resize', scheduleFitRooms);
