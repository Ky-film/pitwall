'use strict';
/**
 * src/main/state.js — 메인 프로세스 모듈들이 나눠 쓰는 상태 상자(S) 하나.
 *
 * 맡은 일: main.js를 나누기 전에 파일 맨 위의 `let`이던 값들을 한곳에 모은다. 값만 두고 함수는 두지 않는다.
 * 누가 부르나: main.js와 src/main/* 모두 `const S = require('./state')`로 읽는다(ipc/ 아래는 '../state').
 * 조심할 것:
 *   - 값마다 '쓰는 곳'을 적어 두었다. 그 밖의 모듈은 읽기만 한다 — 새로 쓰는 곳을 만들면 여기 주석도 고친다.
 *   - rooms · roomWindows는 Map 하나를 끝까지 같이 쓴다(시험 도구 test/fuzz-driver.js가 같은 Map을 받아 봄) — 새 Map으로 바꿔 끼우지 않는다.
 *   - 한 모듈 안에서만 쓰는 값(방 번호 roomSeq · 틀 없는 창 끌기 타이머 …)은 여기 두지 않고 그 모듈 안에 둔다.
 */

const S = {
  // ── 앱 부품 — main.js의 app.whenReady가 한 번 만들어 넣음(아래 둘만 예외) ──
  log: null,          // 기록(src/logger.js) — main.js가 시작하자마자
  store: null,        // 계정 목록 · 설정 저장(src/store.js)
  sitePerms: null,    // 사이트 권한 요청(src/site-perms.js)
  phone: null,        // 폰·웹 보내기(src/phone-sync.js)
  poller: null,       // 계정 읽기(src/poller.js) — 시험(CU_FEED)에서는 test-hooks.js가 poller.state를 가짜로 바꿈
  higgsPrices: null,  // Higgsfield 모델별 값 표(src/higgs-prices.js)
  feed: null,         // 위젯 채널과 알림(src/feed-watch.js)
  trend: null,        // N분 동안 늘어난 사용량(src/usage-trend.js)
  widget: null,       // 위젯 모드(src/widget-window.js)
  updater: null,      // 앱 업데이트(src/updater.js) — 쓰는 곳: ipc/update.js
  mcp: null,          // MCP 연결(src/mcp-host.js) — 쓰는 곳: ipc/mcp.js
  tray: null,         // 트레이 아이콘 — 쓰는 곳: tray.js
  win: null,          // 허브 창 — 쓰는 곳: hub-window.js createWindow(칸만 띄우기를 바꾸면 새로 만들어짐 → 늘 S.win으로 읽음)
  quitting: false,    // 진짜 끝내는 중인지(아니면 창 닫기 = 트레이로 숨기기) — 쓰는 곳: tray.js '끝내기' · ipc/update.js · main.js before-quit · test-hooks.js
  lastWebCode: null,  // 화면에 보여 줄 연결 코드(보내기가 켜져 있고 칸이 준비됐을 때) — 쓰는 곳: status.js refreshWebCode

  // ── 세션 칸(방) ──
  rooms: new Map(),        // 방 id → { view, accountId, title, url, shownOnce? } — 쓰는 곳: rooms.js
  lastFocusedRoom: null,   // 마지막으로 누른 방 id(마우스 '뒤로' 단추가 씀) — 쓰는 곳: rooms.js
  roomWindows: new Map(),  // 계정 id → { w: BrowserWindow, view: WebContentsView, title, account, full, sid?, sessTitle? } — 쓰는 곳: room-windows.js

  // ── 방을 열고 닫을 때 창 크기 — 쓰는 곳: rooms-size.js ──
  sizeBeforeRoom: null,    // 방을 처음 열기 전 창 { bounds, maximized } — 방이 다 닫히면 돌아감
  railAdded: 0,            // 펴진 방이 없는 동안 접은 방 목록 몫으로 창에 더해 둔 너비(px)
  posAfterGrow: null,      // 우리가 마지막으로 놓은 창 자리 { x, y } — 여기서 달라졌으면 사용자가 옮긴 것
  movedWithRooms: false,   // 방이 열려 있는 동안 사용자가 창을 옮겼나 — 한 번 옮겼으면 방을 다 닫을 때까지 기억(noteUserMove)
  roomsShown: false,       // 펴진 방이 있나(화면이 알려 준 값). 접어 둔 방만 있으면 false — 그때는 평소처럼 창 높이 · 너비 맞추기와 창 크기 기억이 돎

  // ── 허브 창 크기를 손으로 정할 때 ──
  autoPos: null,           // 우리가 창을 놓은 자리 {x,y}(오른쪽 위) — 창이 아직 거기 있으면 크기가 바뀌어도 오른쪽 위에 붙여 둠. 쓰는 곳: window-fit.js
  alerts: null,            // 온 알림 기록(src/alert-log.js createAlertLog) — main.js가 켤 때 만듦. 쓰는 곳: feed-watch(쌓기) · ipc/alerts.js · ipc/update.js
  autoH: 0,                // 창 크기를 정한 적이 없는 동안, 새 줄이 보이게 우리가 키운 높이(0 = 없음) — 쓰는 곳: window-fit.js
  nativeSizing: false,     // 윈도우·맥 기본 틀로 크기를 끄는 중 — 쓰는 곳: hub-window.js(will-resize · resized)
  sessionUserH: 0,         // 이번 실행에서 사용자가 끌어 정한 높이(0 = 아직) — 다음에 켤 때는 다시 내용에 맞춤
                           //   쓰는 곳: hub-window.js(resized) · window-fit.js(틀 없는 창 끌기 · fitHeight force) · ipc/settings.js(초기화 = 0)

  // ── 테마 — 쓰는 곳: theme.js(창을 다시 만들 때 glassOn만 hub-window.js recreateWindow가 false로) ──
  glassOn: false,          // 지금 창 재질(아크릴 · 비침)을 켜 두었나
  themeBar: { bar: null, symbol: null, mode: 'dark', glassNative: false },   // 창 단추 줄 색 — room-windows.js도 읽음
  barHeight: 36,           // 맨 윗줄 높이(자동 숨김이면 접혔을 때 작아짐 — 화면이 알려 줌, ipc/window.js가 씀). 처음 값 = common.js BAR_H

  // ── 마우스 자리 감시가 마지막으로 화면에 알린 값 — 쓰는 곳: cursor-watch.js(창을 다시 만들 때 hub-window.js가 null로) ──
  floatInside: null,       // 칸만 띄우기: 커서가 창 안인가
  barHover: null,          // 윗줄 자동 숨김: 커서가 창 위인가
  sizeQuietUntil: 0,       // 이 시각까지 '저절로 바뀐 창 크기'는 저장하지 않음 — 세션 칸 때문에 키우고 줄인 크기(맥은 resized가 늦게 옴, rooms-size.js)
  floatPass: null,         // 칸만 띄우기 · 바탕 숨김: 지금 빈 곳이라 마우스를 뒤로 흘려보내는 중인가(cursor-watch.js setFloatPass)
  floatPassWin: null,      // floatPass를 건 창의 id — 창을 다시 만들면 새 창은 흘려보내지 않는 상태로 시작하므로 다시 맞춤
  floatProbe: null,        // 마지막으로 화면에 물어본 커서 자리('x,y') — 같은 자리를 되묻지 않게
};

module.exports = S;
