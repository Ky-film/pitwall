'use strict';
/**
 * renderer/panes.js — 창 안을 칸(pane)으로 나누기: 허브 칸 0~1개 + 방 칸, 모두 합쳐 최대 MAX_PANES칸(화면 폭이 좁으면 그보다 적게 — paneCap).
 *   panes = [{ kind:'hub', w } | { kind:'room', id, title, account, sid, accountId, w }]
 *     w = 너비 비율(flex-grow). 나눔선을 끌면 두 칸의 w가 바뀌고, 두 번 누르면 모두 같게.
 *   방 칸의 몸통은 비워 두고(main이 진짜 claude.ai 화면을 그 자리에 얹음) 그 자리를 roomLayout으로 알린다.
 *
 *   규칙
 *   · 줄을 누르면(기본) '옆에 나눠서 열기' → 허브는 그대로, 맨 오른쪽에 새 방 칸. 이미 열린 칸들은 조금씩 좁아지며 옆으로 쌓임(12-16 00:06).
 *       칸이 다 찼으면(paneCap) 맨 오른쪽 방을 접고 그 자리에 새 방
 *   · 방 접기
 *       접은 방(room.folded)은 닫지 않고(화면 · 로그인 · 쓰던 글 그대로) 칸에서만 빼서, 창 오른쪽 끝의 좁은 목록(#room-rail)에 한 줄씩 쌓음.
 *       줄을 누르면 제자리에 다시 펴짐. 펴진 방이 하나도 없으면 허브는 칸 격자로 돌아가고 창도 방을 열기 전 크기(+ 목록 너비)로.
 *       '펴진 방이 있나'(hasOpenRoom)가 옆 칸 모드 · 허브 너비 · 창 크기를 정함 — 접은 방은 세지 않음.
 *   · '이 칸에서 열기'(메뉴) → 그 허브 칸이 방 칸으로 바뀜. [허브, 방1] → [방2, 방1]
 *   · 방 칸 '← 뒤로'가 처음 화면이라 main이 exit를 보내면 / '허브' 단추:
 *       허브가 어디에도 없으면 그 칸을 허브로, 있으면 그 칸을 닫음
 *   · ✕ = 그 칸 닫기. 칸이 다 없어지면 허브 하나.
 *   · 방이 열려 있는 동안 허브 칸은 너비가 고정(hubPx — 기본 SIDE_W, 나눔선으로 바꾸면 그 너비를 설정 sideW에 기억).
 *       방을 더 열거나 창을 키우고 줄여도 그대로이고 방 칸들만 달라짐(12-16 02:07).
 *       창이 아주 좁아 방마다 240px도 안 나올 때만 허브가 HUB_MIN까지 양보함. 허브 머리의 접기 단추로 좁은 띠(HUB_FOLD_W)로 접음.
 *       방이 다 닫히면 허브는 다시 창을 채우고, 창 크기 · 자리는 main이 방을 열기 전으로 되돌림. (12-16 01:13)
 *   · '분할'(칸 < 3이고 허브가 안 보일 때) → 그 방 왼쪽에 허브 칸을 더함
 *   · 설정 판과 펴진 방은 함께 있지 않음(12-16 10:55 시안 1 가): 설정을 열면 펴 둔 방을 잠깐 접고, 닫으면 그대로 다시 폄.
 *       설정을 연 채 세션을 펴거나 새로 열면 설정 판이 닫힘 — 아래 '설정을 여는 동안 세션 접어 두기'
 *   · 쌓는 방향(설정 roomStack — 12-16 01:22):
 *       'h'(기본) 방 칸을 옆으로 나란히 / 'v' 허브 오른쪽 한 열에 위에서 아래로 쌓음(방 사이 나눔선은 가로선 — 끌면 높이).
 *       'v'일 때 #panes는 격자(grid — applyStack이 열 · 줄을 정함), 허브는 늘 맨 왼쪽, 칸 수 한도는 화면 높이로 셈(roomCapV).
 *       DOM 차례는 두 방향이 같음(칸 · 나눔선 · 칸 …) — 격자에서의 자리만 applyStack이 줌.
 *
 * 창 나누기 전체(12-16 정리에서 나눔 — 함수 본문은 그대로):
 *   panes.js        (이 파일) 칸 짜기: 값 · 상태(panes) · 허브 칸/방 칸 요소 · 칸 격자 ↔ 줄 목록 · 허브 너비 · 아래로 쌓기 격자 ·
 *                   그리기(renderPanes) · 나눔선
 *   panes-rooms.js  방 칸: 열기 · 닫기 · 분할 · 접기/펴기 · 설정을 여는 동안 접어 두기 · 접은 목록(#room-rail) · 반짝
 *   panes-fit.js    창이 좁아지면 세션을 저절로 접고, 커지면 그것만 되펴기
 *   panes-sync.js   main에 알리기(칸 · 방 화면 자리) · 메뉴가 방 위로 내려올 때 가리기 · 방 숨기기 · 쌓는 방향 · 방 소식(api.onRoomEvent)
 * 실리는 곳: index.html <script> 24개 가운데 11째(앞 drag.js · 뒤 panes-rooms.js)
 * 전역으로 내놓는 이름(함수): paneCap · paneMin · roomCapV · roomsFull · roomCols · showPaneZoom · zoomPane · roomPaneEl · hideHubForSwitch · settleHubSwitch
 *   applySideMode · hubWidthNow · applyHubWidth · applyStack · foldHub · renderPanes · dividerEl · applyWeights · startDividerDrag
 * 전역으로 내놓는 이름(값): MAX_PANES · PANE_MIN · PANE_MIN_FLOOR · paneMinBase · HUB_MIN · HUB_FOLD_W · SIDE_W · hubSettings · sideWidthPref · hubPx · hubFolded
 *   modeJustSwitched · panes · roomEls · hideRooms · opening · hasHub · openRooms · foldedRooms · hasOpenRoom · shownPanes · stackV
 *   ROOM_CAP_H · ROOM_CAP_MAX · ROOM_MIN_H · ROOM_FLOOR_H · RAIL_W · hubPaneEl · hubPark · sideMode · modeFadeT · modeFadeStart
 * 조심할 것: 이 파일은 app.js(`let state`)보다 먼저 실린다 — 실리는 동안이나 그 직후 사건(resize)에서 state를 바로 읽지 말 것
 *   (hubSettings가 typeof로 막는 까닭). 시험(test/fuzz-probe.js · run24/27/28의 hjs:)이 panes · placeRoom · foldRoom ·
 *   renderPanes 등을 직접 부른다. RAIL_W는 test/fuzz-driver.js · css/03-panes.css와 같은 값.
 */

const MAX_PANES = 6;          // 허브 + 방 다섯까지(12-16 00:06 — 전에는 3)
const PANE_MIN = 300;         // 칸 최소 너비 — 칸이 많아 다 못 들어가면 paneMin()이 창 폭에 맞춰 줄임
const PANE_MIN_FLOOR = 240;   // 이보다 좁은 칸은 만들지 않음(paneCap이 이 값으로 한 번에 둘 수 있는 칸 수를 셈)
/**
 * 이 화면에서 둘 수 있는 칸 수(허브 포함) — 창이 넓어질 수 있는 폭(src/main/rooms-size.js setPanes의 한도와 같게: 화면 폭의 98 · 94 · 86%)에서
 *   허브의 바닥 너비(HUB_MIN)와 접은 세션 목록(RAIL_W)을 뺀 자리에 방 칸마다 PANE_MIN_FLOOR(240px)가 나오는 만큼. 적어도 둘.
 *   전에는 화면 폭 ÷ 240이라 허브 · 접은 목록 몫을 안 쳐서, 1280 화면에서 방 넷(칸마다 220px) · 1536 화면에서 방 다섯(226px)까지 펴졌음
 *   (12-16 경우의 수 훑기 — 05:09). 이제 1280 → 방 셋(294px) · 1366 → 넷(241px) · 1536 → 넷(283px) · 1920부터는 전과 같이 다섯.
 */
function paneCap() {
  const sw = window.screen?.availWidth || 1280;
  const maxW = sw * (sw < 1700 ? 0.98 : sw < 2300 ? 0.94 : 0.86);
  return Math.max(2, Math.min(MAX_PANES, 1 + Math.floor((maxW - HUB_MIN - RAIL_W) / PANE_MIN_FLOOR)));
}
/** 지금 칸 수에서의 칸 최소 너비 — 창 폭을 칸 수로 나눈 것보다 크지 않게(넘치면 끝 칸이 잘려 보임) */
/** 방 칸 최소 너비의 기본값(창 폭과 상관없이) */
const paneMinBase = () => PANE_MIN;
/** 방 칸 하나의 최소 너비(px) — 판 너비에서 허브(접은 목록 포함)를 뺀 몫을 방 수로 나눈 값, 바닥 48 · 위쪽 PANE_MIN. 창이 좁아도 방이 창 밖으로 나가지 않게 줄어듦 */
function paneMin() {
  const host = $('#panes'); const w = host ? host.clientWidth : 0;
  const hub = (hubWidthNow() || 0) + (foldedRooms().length ? RAIL_W : 0), rooms = Math.max(1, stackV() && hasOpenRoom() ? 1 : (openRooms().length || shownPanes().length));
  // 바닥 48px(머리의 접기 · 닫기 버튼 자리): 전에는 120px이라, 방 넷을 연 채 창을 381px로 줄이면 4 × 120이 창보다 넓어 끝 방이 창 밖으로 나갔음(12-16 경우의 수 훑기)
  return Math.max(48, Math.min(PANE_MIN, w ? Math.floor((w - hub) / rooms) - 8 : PANE_MIN));
}
const HUB_MIN = 240;          // 허브가 양보하는 바닥
const HUB_FOLD_W = 34;        // 접은 허브(펴기 단추만 있는 띠)
const SIDE_W = 320;           // 방이 열려 있는 동안 허브(계정을 가로 줄로 나열 — sidelist.js)의 기본 너비(12-16 02:07 화면의 너비 — 전에는 470)
/** 허브 칸의 '정한 너비' — 끌어 바꾼 적이 있으면 그 값(설정 sideW), 없으면 기본 */
/**
 * 허브 설정 읽기 — 이 파일은 app.js(`let state`)보다 먼저 읽히므로, app.js가 읽히기 전에 창 크기 변화(resize)가 오면
 *   `state`를 건드리는 것만으로 ReferenceError가 났음('state is not defined' — 12-16 검수). 그때는 빈 설정으로 봄.
 */
const hubSettings = () => (typeof state === 'undefined' || !state ? {} : state.settings || {});
const sideWidthPref = () => { const v = Number(hubSettings().sideW); return v >= HUB_MIN && v <= 1200 ? Math.round(v) : SIDE_W; };
let hubPx = 0;                // 방이 열려 있는 동안의 허브 칸 너비(px). 0 = 아직 안 정함
let hubFolded = false;        // 허브 칸을 접었나(방이 있을 때만 뜻이 있음)
let modeJustSwitched = false; // 방금 칸 격자 ↔ 계정 줄 목록이 바뀌었나(applySideMode가 켜고 renderPanes가 끔)
let panes = [{ kind: 'hub', w: 1 }];
const roomEls = new Map();   // 방 id → 칸 element
let hideRooms = 0;           // 0보다 크면 방 화면을 잠시 숨김(작은 창·나눔선 끄는 중 — 방 화면은 화면 맨 위에 얹혀 가려서)
let opening = false;         // 방을 여는 중(두 번 눌림 막기)

const hasHub = () => panes.some(p => p.kind === 'hub');
const openRooms = () => panes.filter(p => p.kind === 'room' && !p.folded);     // 칸으로 펴져 있는 방
const foldedRooms = () => panes.filter(p => p.kind === 'room' && p.folded);    // 접어서 오른쪽 목록에 있는 방
const hasOpenRoom = () => panes.some(p => p.kind === 'room' && !p.folded);
/** 화면에 칸으로 놓이는 것(허브 + 펴진 방) — 차례가 #panes 안 .pane 들의 차례와 같음 */
const shownPanes = () => panes.filter(p => p.kind === 'hub' || !p.folded);
/** 방 칸을 아래로 쌓나(설정 roomStack 'v') — 기본은 옆으로('h') */
const stackV = () => hubSettings().roomStack === 'v';
const ROOM_CAP_H = 230;       // 아래로 쌓을 때 방 하나 몫으로 치는 높이 — (화면 작업 영역 높이 − 90) ÷ 이 값 = 한 번에 쌓을 수 있는 방 수.
                              //   1080 화면에서 넷이 되게: 윈도우는 작업 표시줄을 뺀 높이가 1032라 240이면 3.9 → 셋이 됐음(12-16 기록 일꾼이 셈으로 찾음) → 230
const ROOM_CAP_MAX = 4;       // 많아야 넷 — 다섯째부터는 접은 목록으로(12-16 05:30)
const ROOM_MIN_H = 140;       // 아래로 쌓은 방 칸의 최소 높이(머리 포함) — 나눔선을 끌어 줄일 수 있는 바닥
/**
 * 창이 아주 낮아 방마다 ROOM_MIN_H도 안 나올 때 방 칸이 줄어드는 바닥(머리 32px + 몸통 조금) — 옆으로 쌓기의 너비 바닥(paneMin 48px)과 같은 값.
 *   전에는 90px이라 창을 605×265로 낮추면 방 셋이 3 × 90 + 2 = 272px로 칸 판(229px)보다 커서 맨 아래 방 · 접은 목록이 창 밖으로 나갔음
 *   (12-16 경우의 수 훑기 1280x720:1005@29). 창 최소 높이(260px)에서 방 넷(ROOM_CAP_MAX)까지 이 바닥으로 들어간다.
 */
const ROOM_FLOOR_H = 48;
/** 아래로 쌓을 때 이 화면에서 펼 수 있는 방 수 — 창은 화면 높이까지 커지므로(main setPanes) 화면 높이로 셈. 적어도 둘, 많아야 넷 */
function roomCapV() { return Math.max(2, Math.min(ROOM_CAP_MAX, Math.floor(((window.screen?.availHeight || 800) - 90) / ROOM_CAP_H))); }
/** 펴진 방을 더 둘 자리가 없나 — 옆으로는 화면 폭(허브 포함 칸 수), 아래로는 화면 높이(방 수)로 */
function roomsFull() { return stackV() ? openRooms().length >= roomCapV() : shownPanes().length >= paneCap(); }
/** 옆으로 나란히 놓이는 방 칸 수(허브 너비 · 칸 최소 너비 · 창 너비 셈) — 아래로 쌓으면 방이 몇이든 한 열 */
function roomCols() { const n = openRooms().length; return stackV() ? Math.min(1, n) : n; }
const RAIL_W = 132;           // 접은 방 목록(오른쪽 끝)의 너비 — css/03-panes.css #room-rail과 같게(12-16 02:39 — 처음 176)

/** 허브 칸 element (index.html 에 한 개, 빠졌다 들어와도 같은 것) */
const hubPaneEl = $('#hub-pane');
/**
 * 허브 칸을 닫아 둔 동안(방만 있는 꼴 — '이 칸에서 열기' · 허브 칸 ×)의 보관 자리. 문서에서 떼지 않고 숨긴 채 여기에 둔다(renderPanes).
 *   허브 칸 안에 설정 판 · 칸 격자 · 계정 줄 목록 · 허브 머리가 있어, 문서에서 떼면 그것들을 찾는 $()가 모두 null이 됐음 —
 *   상태가 올 때마다(app.js render → renderBar · renderSettings) 오류가 나고, 설정 저장(saveSettings → renderSettings)이 저장 전에 멈춰
 *   허브를 닫아 둔 동안 메뉴바의 테마 · 보기 조절(세션 쌓기 방향 등)이 먹지 않았음(12-16 경우의 수 훑기 — test/fuzz-layout.sh)
 */
const hubPark = el('div', { id: 'hub-park' });
hubPark.hidden = true;

/** 세션 칸의 확대율 글자를 고침(z: 배율 — 1 = 100%) */
function showPaneZoom(id, z) {
  const p = panes.find(x => x.id === id); if (p) p.zoom = z;
  const n = roomEls.get(id); const b = n && $('.zoom-pct', n);
  if (b) { b.textContent = `${Math.round((z || 1) * 100)}%`; b.classList.toggle('changed', Math.abs((z || 1) - 1) > 0.01); }
}
/** 칸 머리의 − · % · + : main이 그 화면에만 배율을 넣고 새 값을 돌려줌 */
async function zoomPane(id, dir) {
  if (typeof api.roomZoom !== 'function') return;
  try { showPaneZoom(id, await api.roomZoom(id, dir)); } catch { /* 방이 닫히는 중 */ }
}
/** 방 칸 element 만들기 (한 방에 한 번) */
function roomPaneEl(p) {
  let n = roomEls.get(p.id);
  if (n) return n;
  const title = el('span', { class: 'pane-title' });
  const sub = el('span', { class: 'pane-sub' });
  const btn = (cls, label, tip, ic, fn) => el('button', { class: `pane-btn ${cls}`, title: tip, 'aria-label': tip, onclick: fn }, [
    ic ? icon(ic, 13) : null,
    label ? el('span', { text: label }) : null,
  ]);
  const head = el('div', { class: 'pane-head' }, [
    btn('back', T('뒤로'), T('뒤로 (Alt+← · 마우스 뒤로 버튼)'), ICON.back, () => api.roomBack(p.id)),
    // '허브' 버튼은 뺌(12-16 02:43) — 허브 칸이 있을 때는 이 방을 닫는 것이라 × 와 같았고,
    //   '세션을 둔 채 허브로 돌아가기'는 접기(하나) · 세션 전체 접기가 맡음. 허브 칸을 닫아 둔 때에도 접으면 허브가 다시 놓임(normalizePanes).
    el('div', { class: 'pane-titles' }, [title, sub]),
    // 이 세션 화면만 확대 · 축소(12-16 09:36) — 가운데 숫자를 누르면 100%로. Ctrl+휠 · Ctrl +/-/0도 같음(main wireUserZoom)
    el('div', { class: 'pane-zoom', role: 'group', 'aria-label': T('화면 확대') }, [
      el('button', { class: 'pane-btn zoom-out', title: T('축소 (Ctrl + 휠 · Ctrl + -)'), 'aria-label': T('축소'), text: '−', onclick: () => zoomPane(p.id, 'out') }),
      el('button', { class: 'pane-btn zoom-pct', title: T('100%로 (Ctrl + 0)'), 'aria-label': T('확대율 — 누르면 100%'), text: '100%', onclick: () => zoomPane(p.id, 'reset') }),
      el('button', { class: 'pane-btn zoom-in', title: T('확대 (Ctrl + 휠 · Ctrl + +)'), 'aria-label': T('확대'), text: '+', onclick: () => zoomPane(p.id, 'in') }),
    ]),
    btn('split', T('분할'), T('허브를 옆에 같이 보기'), ICON.split, () => splitWithHub(p.id)),
    // '세션 전체 접기'는 메뉴바(#btn-fold-all)에 있음 — 허브 머리(처음) → 맨 오른쪽 방 머리(12-16 02:42) → 메뉴바(03:11: 방이 하나 남으면 버튼이 사라져 보이고 자리가 애매하다고 해서)
    btn('fold', T('접기'), T('세션을 닫지 않고 오른쪽 목록으로 접어 둬요'), ICON.foldRight, () => foldRoom(p.id)),
    btn('to-win', T('새 창'), T('이 세션을 새 창으로 옮기기'), ICON.win, () => roomToWindow(p.id)),
    btn('close', '', T('이 세션 닫기'), ICON.close, () => closePane(p.id)),
  ]);
  const body = el('div', { class: 'pane-body' }, [
    el('div', { class: 'pane-wait' }, [spinner(T('불러오는 중')), el('span', { class: 'wait-text', text: T('불러오는 중…') })]),
  ]);
  n = el('section', { class: 'pane room', 'data-room': p.id }, [head, body]);
  n.addEventListener('mouseup', (e) => { if (e.button === 3) api.roomBack(p.id); });   // 마우스 뒤로 버튼(칸 머리 위)
  roomEls.set(p.id, n);
  paneRO.observe(body);
  return n;
}

/** 옆 칸 모드인가 — 방이 열려 있고 허브 칸이 접혀 있지 않을 때. 이때 허브는 칸 격자 대신 계정 줄 목록(sidelist.js)을 보임 */
const sideMode = () => hasOpenRoom() && hasHub() && !hubFolded;
/**
 * 칸 격자 ↔ 계정 줄 목록을 오갈 때 허브 안을 잠깐 가렸다가, 창 크기 · 칸 자리 · 배율이 자리 잡은 뒤 서서히 나타나게 한다.
 *   돌아올 때 한꺼번에 일어나는 일: main이 창을 방 열기 전 크기로 줄임 → 칸 수 · 배율을 다시 셈 → 창 높이를 내용에 맞춤.
 *   이 사이의 화면이 그대로 보여 칸이 두세 번 튀었음. 가린 동안 창 크기가 바뀌면 조금 더 기다림(많아야 0.7초).
 */
let modeFadeT = 0, modeFadeStart = 0;
/** 옆 칸 모드 ↔ 칸 격자로 바꿀 때 허브 내용을 잠깐 가림(#hub-scroll.switching) — 동작 줄이기면 안 함. 240ms 뒤 settleHubSwitch가 풂 */
function hideHubForSwitch() {
  const sc = $('#hub-scroll');
  if (!sc || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  sc.classList.add('switching');
  modeFadeStart = performance.now();
  settleHubSwitch(240);
}
/** ms 뒤에 허브 가림(.switching)을 풀고 시작 시각(modeFadeStart)을 지움 — 앞의 예약은 취소. 가리는 동안 창이 또 resize되면 140ms로 다시 예약됨(아래 resize 듣개) */
function settleHubSwitch(ms) {
  clearTimeout(modeFadeT);
  modeFadeT = setTimeout(() => { $('#hub-scroll')?.classList.remove('switching'); modeFadeStart = 0; }, ms);
}
window.addEventListener('resize', () => { if (modeFadeStart && performance.now() - modeFadeStart < 560) settleHubSwitch(140); });
/**
 * 옆 칸 모드(sideMode() — 펴진 방이 있으면 켜짐)가 바뀌었으면 body.side-list를 맞추고 계정 줄 목록을 다시 그림, 그대로면 켜 있을 때 목록만 다시 그림. 바뀔 때는 허브를 잠깐 가리고, 칸 격자로 돌아오면 updateGrid로
 *   자리·배율을 다시 잼
 */
function applySideMode() {
  const on = sideMode();
  if (document.body.classList.contains('side-list') === on) { if (on) renderSideList(); return; }
  hideHubForSwitch();
  document.body.classList.toggle('side-list', on);
  renderSideList();
  modeJustSwitched = true;
  if (!on) updateGrid(false);   // 칸 격자로 돌아옴 — 자리 · 배율을 다시(미끄러짐 없이 바로 — 가린 동안이라)
}
/** 지금 창에서 허브 칸이 가질 너비 — 방이 없으면 null(창을 채움) */
function hubWidthNow() {
  const rooms = openRooms().length;
  if (!rooms || !hasHub()) return null;
  if (hubFolded) return HUB_FOLD_W;
  const W = ($('#panes')?.clientWidth || window.innerWidth) - (foldedRooms().length ? RAIL_W : 0);
  const want = hubPx || sideWidthPref();
  // 정한 너비 그대로. 방마다 최소 너비(240px까지)도 안 나오는 좁은 창에서만 줄어듦 — 방 수 · 창 크기로는 달라지지 않음
  const share = Math.min(paneMinBase(), 240);
  return Math.round(Math.max(Math.min(HUB_MIN, W / 2), Math.min(want, W - roomCols() * share)));
}
/** 허브 칸에 너비를 줌(방이 있으면 고정 px, 없으면 창을 채움) */
function applyHubWidth() {
  const w = hubWidthNow();
  hubPaneEl.style.flex = w == null ? '' : `0 0 ${w}px`;
  hubPaneEl.style.minWidth = w == null ? '' : `${Math.min(w, HUB_MIN)}px`;
  hubPaneEl.classList.toggle('folded', w != null && hubFolded);
  $('#panes')?.style.setProperty('--hub-w', `${w == null ? 0 : w}px`);   // 아래로 쌓을 때(격자)의 허브 열 너비
}
/**
 * 아래로 쌓기(roomStack 'v')의 격자 자리 주기 — 옆으로 쌓을 때는 준 것을 모두 걷음.
 *   열: [허브(--hub-w) · 세로 나눔선 1px] · 방 열(남는 폭) · [접은 목록 RAIL_W]
 *   줄: 방마다 한 줄(높이 비율 = p.w), 방 사이에 가로 나눔선 1px. 허브 · 세로 나눔선 · 접은 목록은 모든 줄에 걸침.
 *   방이 많아 창 높이에 다 안 들어가면 최소 높이를 창 높이 ÷ 방 수까지(바닥 ROOM_FLOOR_H) 낮춤(넘쳐서 맨 아래 방이 잘리지 않게).
 */
function applyStack() {
  const host = $('#panes');
  if (!host) return;
  const rooms = openRooms(), v = stackV() && rooms.length > 0;
  host.classList.toggle('stack-v', v);
  const kids = [...host.children];
  if (!v) {
    host.style.gridTemplateColumns = host.style.gridTemplateRows = '';
    for (const n of kids) n.style.gridColumn = n.style.gridRow = '';
    return;
  }
  const hub = hasHub(), rail = foldedRooms().length > 0;
  const minH = Math.max(ROOM_FLOOR_H, Math.min(ROOM_MIN_H, Math.floor((host.clientHeight || window.innerHeight) / rooms.length) - 2));
  host.style.gridTemplateColumns = `${hub ? 'var(--hub-w) 1px ' : ''}minmax(0, 1fr)${rail ? ` ${RAIL_W}px` : ''}`;
  host.style.gridTemplateRows = rooms.map(p => `minmax(${minH}px, ${Math.max(0.001, Number(p.w) || 1)}fr)`).join(' 1px ');
  const colRoom = hub ? 3 : 1, all = '1 / -1';
  let ri = 0;   // 지금까지 놓은 방 수
  for (const n of kids) {
    if (n === hubPaneEl) { n.style.gridColumn = '1'; n.style.gridRow = all; }
    else if (n.id === 'room-rail') { n.style.gridColumn = String(colRoom + 1); n.style.gridRow = all; }
    else if (n.classList.contains('divider')) {
      if (n.classList.contains('h')) { n.style.gridColumn = String(colRoom); n.style.gridRow = String(ri * 2); }   // 앞 방 바로 아래 줄
      else { n.style.gridColumn = '2'; n.style.gridRow = all; }                                                    // 허브와 방 열 사이
    } else if (n.classList.contains('room')) { n.style.gridColumn = String(colRoom); n.style.gridRow = String(ri * 2 + 1); ri++; }
  }
}
/** 허브 칸 접기 · 펴기(방이 있을 때) — 접으면 그만큼 방이 넓어짐 */
function foldHub(on) {
  hubFolded = !!on && hasOpenRoom() && hasHub(); hubAuto = false;   // 사용자가 접고 편 것 — 창을 늘리고 줄여도 panes-fit.js가 되돌리지 않음
  applyHubWidth(); applySideMode(); scheduleRoomLayout(); updateGrid(false);
}
/** 칸 배열대로 DOM을 맞춘다 (허브 칸은 옮기지 않고 그대로 두어 스크롤 자리 유지) */
function renderPanes() {
  const host = $('#panes');
  const want = [];
  // 아래로 쌓기: 허브는 늘 맨 왼쪽 열 — 칸 차례에서도 맨 앞에 둠(나눔선이 '허브 | 방 열' 하나 + 방 사이 가로선들이 되게)
  if (stackV() && hasOpenRoom()) { const hi = panes.findIndex(p => p.kind === 'hub'); if (hi > 0) panes.unshift(panes.splice(hi, 1)[0]); }
  const vis = shownPanes();
  const rowsMode = stackV() && hasOpenRoom();
  vis.forEach((p, i) => {
    if (i > 0) want.push(dividerEl(rowsMode && vis[i - 1].kind === 'room' && p.kind === 'room'));
    const n = p.kind === 'hub' ? hubPaneEl : roomPaneEl(p);
    if (p.kind === 'room') n.style.flexGrow = String(p.w || 1);
    if (p.kind === 'room') {
      $('.pane-title', n).textContent = p.title || T('세션');
      $('.pane-sub', n).textContent = p.account || '';
      n.title = '';
      $('.split', n).hidden = roomsFull() || hasHub();
      // 접기 버튼의 방향: 펴진 방이 이것 하나뿐이면 접을 때 칸 격자로 돌아가며 창이 왼쪽으로 줄어듦 → 왼쪽 화살표
      //   (12-16 02:39). 여럿이면 오른쪽 목록으로 가니 오른쪽 화살표
      { const last = openRooms().length === 1, fb = $('.fold', n);
        if (fb && fb.dataset.dir !== (last ? 'l' : 'r')) {
          fb.dataset.dir = last ? 'l' : 'r';
          fb.replaceChildren(icon(last ? ICON.foldLeft : ICON.foldRight, 13), el('span', { text: T('접기') }));
          fb.title = last ? T('세션을 닫지 않고 접어 계정 칸 화면으로 돌아가요') : T('세션을 닫지 않고 오른쪽 목록으로 접어 둬요');
          fb.setAttribute('aria-label', fb.title);
        } }
      n.classList.toggle('active', focusedRoom === p.id && vis.length > 1);
    }
    want.push(n);
  });
  // 접은 방이 있으면 맨 오른쪽에 그 목록
  const folded = foldedRooms();
  if (folded.length) want.push(roomRailEl(folded));
  // 허브 칸이 칸 배열에 없으면 보관 자리로(문서에서 떼지 않음 — hubPark 주석). 다시 놓일 때는 아래 '순서대로 끼우기'가 꺼내 옴
  if (!hasHub() && hubPaneEl.parentElement === host) { if (!hubPark.isConnected) document.body.append(hubPark); hubPark.append(hubPaneEl); }
  // 순서대로 끼우기 — 이미 제자리면 건드리지 않음
  want.forEach((n, i) => { if (host.children[i] !== n) host.insertBefore(n, host.children[i] || null); });
  while (host.children.length > want.length) host.lastElementChild.remove();
  // 빠진 방 칸 정리
  for (const [id, n] of roomEls) {
    if (!panes.some(p => p.id === id)) { paneRO.unobserve($('.pane-body', n)); n.remove(); roomEls.delete(id); coverIds.delete(id); coverBusy.delete(id); lastRoomRect.delete(id); }
  }
  // 허브 칸 머리: 방이 하나라도 있을 때만
  hubPaneEl.classList.toggle('with-head', hasOpenRoom());
  { const fa = $('#btn-fold-all'); if (fa) fa.hidden = !hasOpenRoom(); }   // 메뉴바의 '세션 전체 접기': 펴진 방이 있을 때만
  if (!hasOpenRoom()) { hubPx = 0; hubFolded = false; hubAuto = false; }   // 펴진 방이 없으면(다 닫았거나 다 접음) 처음으로
  applyHubWidth();
  applyStack();
  syncStackPick();
  applySideMode();
  host.style.setProperty('--pane-min', `${paneMin()}px`);
  document.body.classList.toggle('split', vis.length > 1);
  sendPanes();
  scheduleRoomLayout();
  updateGrid(!modeJustSwitched);   // 모드가 바뀐 그때는 칸을 미끄러뜨리지 않음(숨겨져 있던 칸은 옛 자리가 없어 엉뚱한 데서 날아왔음)
  modeJustSwitched = false;
}

/** 나눔선 (끌어서 너비, 두 번 눌러 똑같이). rows = 아래로 쌓은 방 사이의 가로선(끌어서 높이) */
function dividerEl(rows) {
  const d = rows
    ? el('div', { class: 'divider h', role: 'separator', 'aria-orientation': 'horizontal', title: T('끌어서 높이 조절 · 두 번 눌러 똑같이') })
    : el('div', { class: 'divider', role: 'separator', 'aria-orientation': 'vertical', title: T('끌어서 너비 조절 · 두 번 눌러 똑같이') });
  d.addEventListener('pointerdown', (e) => startDividerDrag(e, d));
  d.addEventListener('dblclick', () => { panes.forEach(p => { p.w = 1; }); applyWeights(); scheduleRoomLayout(); });
  return d;
}
/** 방 칸 비율(panes의 w)을 flex-grow로, 허브 너비(applyHubWidth)와 쌓기(applyStack)까지 DOM에 반영 — 보이는 칸(shownPanes)과 DOM 칸을 순서대로 짝지음 */
function applyWeights() {
  const host = $('#panes');
  const vis = shownPanes();
  [...host.children].filter(n => n.classList.contains('pane')).forEach((n, i) => { if (vis[i] && vis[i].kind === 'room') n.style.flexGrow = String(vis[i].w); });
  applyHubWidth();
  applyStack();
}

/** 나눔선 끌기 — 방 화면은 이 동안 숨긴다(방 화면 위로 포인터가 가면 끌기가 끊겨서) */
function startDividerDrag(e, d) {
  if (e.button !== 0) return;
  e.preventDefault();
  const paneNodes = [...$('#panes').children].filter(n => n.classList.contains('pane'));
  const left = d.previousElementSibling, right = d.nextElementSibling;
  const li = paneNodes.indexOf(left), ri = paneNodes.indexOf(right);
  // 지금 픽셀 크기를 그대로 비율로 — 옆으로 쌓았으면 너비, 아래로 쌓았으면 방의 높이(허브는 비율을 안 씀)
  const vis = shownPanes();   // .pane 차례와 같은 차례(접은 방은 칸이 아님)
  const rowsMode = $('#panes').classList.contains('stack-v'), rowDrag = d.classList.contains('h');
  paneNodes.forEach((n, i) => {
    if (!vis[i]) return;
    const r = n.getBoundingClientRect();
    if (rowsMode) { if (vis[i].kind === 'room') vis[i].w = r.height; } else vis[i].w = r.width;
  });
  applyWeights();
  const wa = vis[li].w, wb = vis[ri].w, sx = e.clientX, sy = e.clientY;
  // 허브 옆 나눔선: 허브 너비(hubPx)만 바꿈 — 방들은 남은 자리를 지금 비율대로 나눔
  const hubSide = vis[li].kind === 'hub' ? 1 : vis[ri].kind === 'hub' ? -1 : 0;
  if (hubSide && hubFolded) return;   // 접은 허브는 끌지 않음(펴기 버튼으로)
  const hub0 = hubPaneEl.getBoundingClientRect().width, hostW = $('#panes').clientWidth - (foldedRooms().length ? RAIL_W : 0), nRooms = roomCols();
  try { d.setPointerCapture(e.pointerId); } catch {}
  d.classList.add('active');
  document.body.classList.add('resizing');
  document.body.classList.toggle('rows', rowDrag);   // 커서 모양(위아래)
  setRoomsHidden(+1);
  const move = (ev) => {
    if (hubSide) {
      hubPx = Math.round(Math.max(Math.min(HUB_MIN, hostW / 2), Math.min(hostW - nRooms * Math.min(paneMin(), 240), hub0 + hubSide * (ev.clientX - sx))));
      hubPaneEl.style.flex = `0 0 ${hubPx}px`;
      $('#panes').style.setProperty('--hub-w', `${hubPx}px`);
      // 방 칸의 최소 너비도 허브가 넓어진 만큼 다시 — 전에는 끌기 전 값이 남아, 좁은 창에서 허브를 넓히면 방 칸이 그 너비 아래로 줄지 못하고
      //   창 오른쪽 밖으로 밀려 닫기 버튼이 잘렸음(12-16 경우의 수 훑기: 창 602px에서 방 칸이 43px 밖으로)
      $('#panes').style.setProperty('--pane-min', `${paneMin()}px`);
      return;
    }
    if (rowDrag) {   // 위아래 두 방의 높이만 주고받음
      const min = Math.min(ROOM_MIN_H, (wa + wb) / 2);
      const a = Math.max(min, Math.min(wa + wb - min, wa + ev.clientY - sy));
      vis[li].w = a; vis[ri].w = wa + wb - a;
      applyStack();
      return;
    }
    const min = Math.min(paneMin(), (wa + wb) / 2);
    const a = Math.max(min, Math.min(wa + wb - min, wa + ev.clientX - sx));
    vis[li].w = a; vis[ri].w = wa + wb - a;
    left.style.flexGrow = String(a); right.style.flexGrow = String(wa + wb - a);
  };
  const up = () => {
    d.removeEventListener('pointermove', move);
    d.removeEventListener('pointerup', up);
    d.removeEventListener('pointercancel', up);
    d.classList.remove('active');
    document.body.classList.remove('resizing', 'rows');
    setRoomsHidden(-1);
    if (hubSide) { updateGrid(true); if (hubPx && hubPx !== sideWidthPref()) saveSettings({ sideW: hubPx }); }   // 끌어 바꾼 너비는 다음에도 그대로
  };
  d.addEventListener('pointermove', move);
  d.addEventListener('pointerup', up);
  d.addEventListener('pointercancel', up);
}

