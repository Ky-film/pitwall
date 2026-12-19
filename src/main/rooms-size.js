'use strict';
/**
 * src/main/rooms-size.js — 세션 칸(방)을 열고 닫을 때 허브 창 크기 · 자리.
 *
 * 맡은 일:
 *   - 방이 생기면 창을 키우고(setPanes), 다 닫히면 방을 열기 전 크기로 되돌림(shrinkBackAfterRooms).
 *   - 접은 세션 목록 몫(S.railAdded)만큼 창 너비를 더하고 빼기.
 *   - 방이 열려 있는 동안 사용자가 창을 옮겼는지 기억(noteUserMove) — 옮겼으면 되돌릴 때 자리는 그대로.
 * 누가 부르나: ipc/rooms.js(panes:set — 화면이 칸 수가 바뀔 때 알려 줌) · rooms.js(허브 화면을 다시 불러올 때) · hub-window.js(창을 다시 만들 때).
 * 조심할 것: 이 모듈만 S.sizeBeforeRoom · S.railAdded · S.posAfterGrow · S.movedWithRooms · S.roomsShown을 쓴다.
 *   시험 test/fuzz-driver.js가 S.roomsShown · S.railAdded · S.sizeBeforeRoom을 읽어 화면과 견준다(M-상태 · W-되돌림).
 */
const { screen } = require('electron');
const S = require('./state');
const { keepOnScreen } = require('./window-fit');

/**
 * 칸 수가 바뀔 때(화면이 알려 줌).
 *  - 방이 처음 생기면 지금 창 자리 · 크기를 기억, 방이 다 없어지면 그대로 되돌림(12-16 01:13)
 *  - 방이 있으면 창을 키움(줄이지는 않음): 너비 = 허브 칸 + 방마다 넉넉한 너비, 화면이 작으면 화면을 거의 채움
 *      작업 영역 너비 1700 아래 = 98%까지 · 2300 아래 = 94% · 그보다 크면 86%까지. 높이도 같은 식(1000 아래 96% · 그 위 88%).
 *  want = { hub: 허브 칸 너비(px), rooms: 옆으로 나란히 놓인 방 칸 수(아래로 쌓으면 1), rail: 접은 방 목록 너비(px — 접은 방이 없으면 0),
 *           stack: 아래로 쌓은 방 수(옆으로 쌓으면 0 — 12-16 01:22) }
 *      아래로 쌓으면 너비는 허브 + 방 하나 몫, 높이는 방마다 ROOM_IDEAL_H씩(화면 높이의 fillH까지)
 *      keep: 창 크기를 건드리지 않음 — 세션 수가 늘지 않은 때(renderer/panes-sync.js sendPanes)
 *      size: { w, h } — 설정을 닫아 접어 둔 방을 되펼 때만 옴(renderer/panes-rooms.js restoreRoomsAfterSettings, 12-16 10:55 시안 1 가): 접기 전의 창 안쪽 크기.
 *            펴진 방이 새로 생기는 그때(방을 열기 전 크기를 막 적은 때)면 위 규칙 대신 그 크기로 되돌림 — 여닫기를 되풀이해도 창이 처음 그대로이게
 *  hasRoom = 펴진 방이 있나. 방을 모두 접으면(12-16 02:16) 닫은 것처럼 방을 열기 전 크기로 되돌리되, 접은 방 목록 너비만큼 더 넓힘(railAdded).
 *    그 뒤 접은 방을 닫아 목록이 없어지면 그만큼 다시 줄이고, 하나를 펴면 그 너비를 뺀 크기를 '방을 열기 전 크기'로 기억함.
 */
const ROOM_IDEAL_W = 1000;   // 방 하나에 주고 싶은 너비(Higgsfield 같은 데스크톱 화면이 덜 줄어들게)
const ROOM_IDEAL_H = 520;    // 아래로 쌓을 때 방 하나에 주고 싶은 높이(머리 포함)

/**
 * 우리가 놓은 자리(posAfterGrow)에서 창이 달라졌으면 '사용자가 옮겼음'으로 적어 둠 — 방 수가 바뀔 때마다(setPanes) · 되돌리기 직전에 부름.
 *   전에는 마지막에 놓은 자리와만 견줘서, 창을 옮긴 뒤 방을 하나 더 열거나 · 둘 중 하나를 닫거나 · 접으면 그 자리가 새 기준이 되어
 *   '안 옮긴 것'으로 보고 방을 다 닫을 때 옛 자리(옛 모니터)로 되돌렸음
 *   (12-16 검수 — 03:28 이 방 둘 이상에서 그대로 남)
 *   최대화 · 전체 화면 · 최소화 동안의 자리는 옮긴 것으로 치지 않음.
 */
function noteUserMove() {
  const { win } = S;
  if (!S.posAfterGrow || win.isMaximized() || win.isFullScreen() || win.isMinimized()) return;
  const c = win.getBounds();
  if (Math.abs(c.x - S.posAfterGrow.x) > 2 || Math.abs(c.y - S.posAfterGrow.y) > 2) S.movedWithRooms = true;
}
/**
 * 방을 보려고 키운 창을 방을 열기 전 크기로 되돌림(rail = 접은 방 목록 몫으로 더할 너비). 키운 적이 없으면 아무 일도 없음.
 *   자리는 — 그동안 사용자가 창을 옮겼으면(다른 모니터로 끌고 간 것 포함) 지금 자리 그대로, 안 옮겼으면 열기 전 자리로.
 *   부르는 곳: 펴진 방이 다 없어졌을 때(setPanes) · 허브 화면을 다시 불러올 때(reviveContents) · 창을 다시 만들 때(recreateWindow).
 */
function shrinkBackAfterRooms(rail = 0) {
  const { win } = S;
  const was = S.sizeBeforeRoom;
  S.sizeBeforeRoom = null; S.roomsShown = false;
  if (was && win && !win.isDestroyed()) {
    noteUserMove();
    if (!was.maximized && win.isMaximized()) win.unmaximize();
    if (!was.maximized) {
      noteUserMove();   // 최대화해 둔 동안에는 위에서 못 봤으니 풀린 자리로 한 번 더
      const cur = win.getBounds();
      const moved = S.movedWithRooms || !S.posAfterGrow;
      const at = moved ? { x: cur.x, y: cur.y } : { x: was.bounds.x, y: was.bounds.y };
      S.sizeQuietUntil = Date.now() + 1500;
      win.setBounds({ ...at, width: was.bounds.width + rail, height: was.bounds.height });
      keepOnScreen();
      console.log(`[창 크기] 세션 칸이 없어져 되돌림 ${was.bounds.width}×${was.bounds.height}${rail ? ` + 접은 목록 ${rail}` : ''} → ${win.getBounds().width}×${win.getBounds().height}`);
      // 접은 목록 몫으로 실제로 넓어진 만큼만 적음 — 화면 폭을 꽉 채운 창은 더 넓어지지 못하는데 132px을 더한 것으로 적어 두면,
      //   다시 펴고 닫을 때 그만큼 빼서 창이 처음보다 132px 좁게 돌아왔음(12-16 경우의 수 훑기)
      S.railAdded = Math.max(0, Math.min(rail, win.getBounds().width - was.bounds.width));
    }
  }
  S.posAfterGrow = null; S.movedWithRooms = false;
}
/**
 * 칸 수(n) · 열린 방 유무(hasRoom)에 맞춰 허브 창 크기를 정함 — 방이 처음 열릴 때 열기 전 크기를 적어 두고(sizeBeforeRoom), 방이 없어지면 되돌림. want = { rail 접은 목록 폭 · rooms · hub · stack
 *   · keep(크기를 건드리지 않음) } · 최대화 · 전체 화면이면 키우지 않음
 */
function setPanes(n, hasRoom, want) {
  const { win } = S;
  if (!win || win.isDestroyed()) return;
  const [cw, ch] = win.getContentSize();
  const rail = Math.max(0, Math.round(Number(want?.rail) || 0));
  let fresh = false;   // 이번에 펴진 방이 새로 생겼나(방을 열기 전 크기를 막 적음)
  if (hasRoom && !S.sizeBeforeRoom) {
    const b = win.getBounds(), max = win.isMaximized();
    S.sizeBeforeRoom = { bounds: max ? b : { ...b, width: b.width - S.railAdded }, maximized: max };
    S.railAdded = 0;
    S.posAfterGrow = null; S.movedWithRooms = false;
    fresh = true;
  }
  S.roomsShown = !!hasRoom;
  if (!hasRoom) {
    // 크기는 방을 열기 전으로. 자리는 그동안 사용자가 창을 옮겼으면 지금 자리 그대로(shrinkBackAfterRooms)
    //   전에는 자리까지 늘 되돌려서, 다른 모니터로 옮겨 쓰다 방을 다 닫으면 창이 옛 모니터로 튀어 갔음
    if (S.sizeBeforeRoom) shrinkBackAfterRooms(rail);
    else if (rail !== S.railAdded && !win.isMaximized() && !win.isFullScreen()) {
      const b = win.getBounds();
      win.setBounds({ ...b, width: Math.max(300, b.width + rail - S.railAdded) }); keepOnScreen();
      // 실제로 달라진 만큼만(화면 폭에 걸려 덜 넓어졌을 수 있음 — 위와 같은 까닭)
      S.railAdded = Math.max(0, Math.min(rail, S.railAdded + win.getBounds().width - b.width));
    }
    return;
  }
  noteUserMove();   // 지난번에 우리가 놓은 자리에서 달라졌으면 사용자가 옮긴 것 — 아래에서 기준 자리를 새로 적기 전에
  if (want?.keep) return;   // 세션이 늘지 않았음(접기 · 닫기 · 창이 좁아 저절로 접힘) — 사용자가 정한 창 크기를 그대로 둠
  if (win.isMaximized() || win.isFullScreen()) return;
  const area = screen.getDisplayMatching(win.getBounds()).workAreaSize;
  const rooms = Math.max(1, Number(want?.rooms) || n - 1 || 1), hub = Math.max(0, Number(want?.hub) || 0);
  const fillW = area.width < 1700 ? 0.98 : area.width < 2300 ? 0.94 : 0.86, fillH = area.height < 1000 ? 0.96 : 0.88;
  const maxW = Math.floor(area.width * fillW), maxH = Math.floor(area.height * fillH);
  // 작은 화면: 방을 열면 곧바로 화면을 거의 채움. 큰 화면: 허브 + 방마다 ROOM_IDEAL_W까지
  const needW = Math.min(maxW, Math.max(cw, area.width < 1700 ? maxW : hub + rooms * ROOM_IDEAL_W));
  const stackN = Math.max(0, Math.round(Number(want?.stack) || 0));
  const needH = Math.min(maxH, Math.max(ch, area.height < 1000 ? maxH : Math.max(900, stackN * ROOM_IDEAL_H)));
  // 설정을 닫아 되펴는 방: 접기 전 크기 그대로(화면보다 크면 keepOnScreen이 줄임)
  const back = fresh && Number(want?.size?.w) >= 300 && Number(want?.size?.h) >= 200
    ? { w: Math.round(Number(want.size.w)), h: Math.round(Number(want.size.h)) }
    : null;
  if (back) {
    if (back.w !== cw || back.h !== ch) { win.setContentSize(back.w, back.h); keepOnScreen(); }
  } else if (needW > cw || needH > ch) {
    S.sizeQuietUntil = Date.now() + 1500;
    win.setContentSize(Math.max(cw, needW), Math.max(ch, needH));
    keepOnScreen();
    console.log(`[창 크기] 세션 칸 때문에 키움 ${cw}×${ch} → ${Math.max(cw, needW)}×${Math.max(ch, needH)} (열기 전 ${S.sizeBeforeRoom ? `${S.sizeBeforeRoom.bounds.width}×${S.sizeBeforeRoom.bounds.height}` : '없음'})`);
  }
  { const b = win.getBounds(); S.posAfterGrow = { x: b.x, y: b.y }; }   // 우리가 놓은 자리 — 다음에 볼 때 이 자리에서 달라졌으면 사용자가 옮긴 것(noteUserMove)
}

module.exports = { setPanes, shrinkBackAfterRooms };
