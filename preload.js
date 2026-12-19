'use strict';
/**
 * preload.js — 화면(renderer)이 쓸 수 있는 기능만 골라 window.board 로 열어 주는 다리.
 *
 * 맡은 일: 허브 창 · 위젯 창 · 유령 창 · 위젯 모드의 Higgsfield 작은 창(모두 이 다리를 씀)에 이름 붙인 기능만 연다.
 *   화면은 Node나 Electron에 직접 닿지 못한다(contextIsolation + sandbox). 화면과 메인 사이의 약속은 여기 한 곳에 모인다.
 * 누가 부르나: 메인이 창을 만들 때 preload로 붙임 — src/main/hub-window.js(허브) · src/widget/windows.js(위젯 · 유령) · src/widget-higgs-window.js.
 *   받는 쪽(메인의 IPC)은 src/main/ipc/*(갈래별 파일 이름이 아래 묶음 주석에 있음) · src/widget/ipc.js · src/widget-higgs-window.js.
 * 조심할 것:
 *   - window.board의 이름과 IPC 채널 이름을 바꾸지 않는다 — renderer/*.js와 시험 도구(test/*)가 이 이름에 기댄다.
 *   - 안전: 비밀 값(토큰 · 연결 글)은 이 다리로 오가지 않게 메인이 가린다(MCP · 환경 점검).
 *   - 따로 연 계정 창의 윗줄은 다른 다리(preload-room.js)를 쓴다.
 */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('board', {
  // ── 상태 · 계정 (src/main/ipc/accounts.js · agy.js) ──
  getState: () => ipcRenderer.invoke('state:get'),
  refresh: () => ipcRenderer.invoke('refresh'),
  refreshAccount: (id) => ipcRenderer.invoke('account:refresh', id),   // 한 칸만 새로고침
  addAccount: (service, opts) => ipcRenderer.invoke('account:add', service, opts || null),   // service: claude(기본)·gemini … · opts: { gatewayUrl } (OpenClaw)
  openclawConnect: (id, gatewayUrl) => ipcRenderer.invoke('account:openclawConnect', id, gatewayUrl),   // OpenClaw 주소 바꾸기 + 연결
  agyInstall: (id) => ipcRenderer.invoke('agy:install', id),   // 안티그래비티 명령줄 도구 설치 창(PowerShell)
  agyLogin: (id) => ipcRenderer.invoke('agy:login', id),       // 안티그래비티 로그인 창(PowerShell에서 agy)
  login: (id, clear, alt) => ipcRenderer.invoke('account:login', id, !!clear, !!alt),   // alt: 다른 방법으로 로그인(막혔을 때)
  // login: 이어서 로그인 창
  setService: (id, service, login) => ipcRenderer.invoke('account:setService', id, service, !!login),   // 칸의 서비스 바꾸기
  consoleLogin: (id) => ipcRenderer.invoke('account:consoleLogin', id),
  rename: (id, name) => ipcRenderer.invoke('account:rename', id, name),
  setPlanLabel: (id, label) => ipcRenderer.invoke('account:planLabel', id, label),
  move: (id, delta) => ipcRenderer.invoke('account:move', id, delta),
  setOrder: (ids) => ipcRenderer.invoke('account:order', ids),
  hideAccount: (id, hidden) => ipcRenderer.invoke('account:hide', id, !!hidden),
  remove: (id) => ipcRenderer.invoke('account:remove', id),
  raw: (id) => ipcRenderer.invoke('account:raw', id),
  // ── 세션(방) 이름 (src/main/ipc/rooms.js) ──
  renameSession: (sessionId, name) => ipcRenderer.invoke('session:rename', sessionId, name),
  resetAllSessionNames: () => ipcRenderer.invoke('session:resetAllNames'),
  // ── 방 — 새 창 / 같은 창 안의 칸 (src/main/ipc/rooms.js) ──
  openSession: (accountId, session) => ipcRenderer.invoke('session:open', accountId, session),
  openSessionExternal: (accountId, session) => ipcRenderer.invoke('session:openExternal', accountId, session),   // 평소 쓰는 브라우저로
  roomOpen: (accountId, session) => ipcRenderer.invoke('room:open', accountId, session),
  roomLayout: (list) => ipcRenderer.send('room:layout', list),
  roomBack: (id) => ipcRenderer.invoke('room:back', id),
  // 세션 화면을 그림으로(메뉴가 그 위로 내려올 때 화면 대신 깔아 둠) → data: 주소 | null
  roomSnap: (id) => ipcRenderer.invoke('room:snap', id),
  roomZoom: (id, dir) => ipcRenderer.invoke('room:zoom', id, dir),   // 세션 칸 확대: 'in' | 'out' | 'reset' → 새 배율(12-16)
  roomClose: (id) => ipcRenderer.invoke('room:close', id),
  roomToWindow: (id, meta) => ipcRenderer.invoke('room:toWindow', id, meta),
  onRoomEvent: (fn) => ipcRenderer.on('room-event', (_e, ev) => fn(ev)),
  // want = { hub: 허브 칸 너비, rooms: 방 수, rail, stack, size? } — 창 크기를 정하는 데 씀(src/main/rooms-size.js setPanes)
  setPanes: (n, hasRoom, want) => ipcRenderer.invoke('panes:set', n, !!hasRoom, want || null),
  // ── 테마 · 창 높이 (src/main/ipc/window.js) ──
  applyTheme: (t) => ipcRenderer.invoke('theme:apply', t),
  setBarHeight: (h) => ipcRenderer.send('bar:height', h),
  fitHeight: (h, force) => ipcRenderer.send('window:fitHeight', h, !!force),   // force: 줄이 새로 생겼을 때 — 높이 상한을 넘겨 키움
  // ── 틀 없는 창(칸만 띄우기)용 창 단추·크기 바꾸기 (src/main/ipc/window.js) ──
  winMin: () => ipcRenderer.send('win:min'),
  winMax: () => ipcRenderer.send('win:max'),
  winClose: () => ipcRenderer.send('win:close'),
  resizeStart: (edge) => ipcRenderer.send('win:resizeStart', edge),
  resizeEnd: () => ipcRenderer.send('win:resizeEnd'),
  // ── 설정 · 창 크기 (src/main/ipc/settings.js · window.js) ──
  setSettings: (patch) => ipcRenderer.invoke('settings:set', patch),
  fit: (w, h) => ipcRenderer.send('window:fit', w, h),
  fitCols: (w) => ipcRenderer.send('window:fitCols', w),
  // 보기 조절 판 '창 크기' — 'fit'(칸에 맞춤: 저장한 창 크기를 잊음) · 'fixed'(지금 크기로 고정) → 저장된 windowSize(없으면 null)
  setWinSizeMode: (mode) => ipcRenderer.invoke('window:setSizeMode', mode),
  onWinSizeMode: (fn) => ipcRenderer.on('window:sizeMode', (_e, ws) => fn(ws)),   // 고정 ↔ 칸에 맞춤이 main에서 바뀜(가장자리 끌기 등)   // '한 줄 칸 수'를 바꿨을 때 창 너비를 그 칸 수에 맞춤
  onSettingsChanged: (fn) => ipcRenderer.on('settings:changed', (_e, p) => fn(p)),   // 트레이 메뉴에서 테마·밝기를 바꿨을 때
  // ── 폰·웹 (src/main/ipc/web.js) ──
  webOpen: () => ipcRenderer.invoke('web:open'),
  webRotate: () => ipcRenderer.invoke('web:rotate'),   // 연결 코드 새로 만들기
  webCopyCode: () => ipcRenderer.invoke('web:copyCode'),
  // ── 위젯 모드 (위 줄 '위젯' 단추·위젯 창·유령 창 — src/widget/ipc.js) — o.reduced: 화면의 prefers-reduced-motion ──
  toWidget: (o) => ipcRenderer.invoke('widget:enter', o || {}),
  toHub: (o) => ipcRenderer.invoke('widget:exit', o || {}),
  widgetResetPos: () => ipcRenderer.invoke('widget:resetPos'),
  widgetClose: () => ipcRenderer.send('widget:close'),   // 위젯 ✕(12-18) — Higgsfield 창이 있으면 위젯만, 없으면 모두 닫고 트레이에만
  widgetSize: (w, h, pad, radius, ins) => ipcRenderer.send('widget:size', w, h, pad, radius, ins || null),   // ins: 캐릭터 몸 둘레 투명 여백
  widgetDragStart: (walk) => ipcRenderer.send('widget:dragStart', walk || null),   // walk: 무대에서 걸어 간 거리
  // 무대: 캐릭터·메뉴 위인가(아니면 마우스를 뒤로)
  widgetMouse: (over) => ipcRenderer.send('widget:mouse', !!over),
  onWidgetStage: (fn) => ipcRenderer.on('widget:stage', (_e, s) => fn(s)),          // 무대 { on, x, y, lim, reset }
  onStageWalkReset: (fn) => ipcRenderer.on('widget:stageWalkReset', () => fn()),
  // 크기 바꾸기 — hold: 'bottom'(크기 막대 · 아래 가운데를 붙듦)
  //   · 'n'·'s'·'e'·'w'·'ne'·'nw'·'se'·'sw'(가장자리 손잡이, 반대쪽을 붙듦 — 12-16)
  widgetResize: (phase, hold) => ipcRenderer.send('widget:resize', phase === 'start' ? 'start' : 'end', ['bottom', 'n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'].includes(hold) ? hold : 'topleft'),
  // 위젯 모드의 Higgsfield 작은 창(renderer/widget-higgs.js — 12-16, src/widget-higgs-window.js): 크기 알리기 · 끌어 옮기기
  higgsWinSize: (w, h, pad, ins) => ipcRenderer.send('higgswin:size', w, h, pad, ins || null),   // ins: 면 위·아래 크기 막대 자리 { t, b }
  higgsResize: (phase, dir) => ipcRenderer.send('higgswin:resize', phase === 'start' ? 'start' : 'end', ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw', 'bottom'].includes(dir) ? dir : 'se'),   // 가장자리 끌기 시작·끝 + 방향(12-18) · bottom = 크기 막대
  higgsClose: () => ipcRenderer.send('higgswin:close'),                       // Higgsfield 창 ✕(12-18)
  higgsDragStart: () => ipcRenderer.send('higgswin:dragStart'),
  higgsDragEnd: () => ipcRenderer.send('higgswin:dragEnd'),
  // 위젯 끌기 끝 · 유령 창(바꾸기 모션)
  widgetDragEnd: () => ipcRenderer.send('widget:dragEnd'),
  onGhost: (fn) => {
    ipcRenderer.on('ghost:img', (_e, d) => fn('img', d));
    ipcRenderer.on('ghost:play', (_e, d) => fn('play', d));
    ipcRenderer.on('ghost:clear', () => fn('clear'));
    ipcRenderer.on('ghost:out', (_e, d) => fn('out', d));   // 끝에 흐려지며 사라짐(위젯·허브와 겹쳐 바뀜)
  },
  ghostReady: () => ipcRenderer.send('ghost:ready'),
  ghostDone: () => ipcRenderer.send('ghost:done'),           // 움직임이 끝남
  // 위젯을 보이기 전에: 처음 화면으로 다 그려 두고 크기를 알린 뒤 '준비됨' (보인 뒤 흔들리지 않게)
  onWidgetPrepare: (fn) => ipcRenderer.on('widget:prepare', () => fn()),
  // 위젯 창이 보이는지(숨은 동안 다시 그리기를 쉼)
  onWidgetVisible: (fn) => ipcRenderer.on('widget:visible', (_e, v) => fn(!!v)),
  widgetPrepared: () => ipcRenderer.send('widget:prepared'),
  // ── 위젯 채널과 알림 · 캐릭터 (12-12 — src/feed-watch.js · src/widget/ipc.js) ──
  onFeed: (fn) => ipcRenderer.on('feed:events', (_e, evs) => fn(evs)),       // main(feed-watch)이 찾은 사건들
  onFeedGoto: (fn) => ipcRenderer.on('feed:goto', (_e, accId) => fn(accId)),  // 바탕 화면 알림을 누름 → 그 계정 페이지
  // ── 온 알림 기록 — 윗줄 '알림' 판 (src/alert-log.js · src/main/ipc/alerts.js). 셋 다 { items(새것부터), unread }를 돌려줌 ──
  alertsList: () => ipcRenderer.invoke('alerts:list'),
  alertsRead: () => ipcRenderer.invoke('alerts:read'),     // 모두 읽음으로
  alertsClear: () => ipcRenderer.invoke('alerts:clear'),   // 모두 지우기
  onAlerts: (fn) => ipcRenderer.on('alerts', (_e, a) => fn(a)),   // 기록이 바뀔 때마다
  widgetCharacter: (id) => ipcRenderer.invoke('widget:character', id),
  widgetArea: () => ipcRenderer.invoke('widget:area'),                           // 위젯이 놓인 모니터 작업 영역
  onWidgetArea: (fn) => ipcRenderer.on('widget:area', (_e, a) => fn(a)),
  widgetOpenSession: (accountId, session) => ipcRenderer.invoke('widget:openSession', accountId, session),
  // ── 돌아다니기 · 위젯 설정 (12-12) — 화면은 '어디로 얼마나'만, 창 옮기기·자리 당기기는 main(src/widget/drag-roam.js) ──
  widgetRoam: (o) => ipcRenderer.invoke('widget:roam', o || {}),               // { dx, dy, speed } → { ok, off, ms }
  widgetRoamStop: () => ipcRenderer.send('widget:roamStop'),
  // 위젯: 허브 창을 옆에 띄우고 설정 '위젯' 갈래 열기
  openWidgetSettings: () => ipcRenderer.send('widget:openSettings'),
  onHubOpenSettings: (fn) => ipcRenderer.on('hub:openSettings', (_e, tab) => fn(tab)),
  onHubOpen: (fn) => ipcRenderer.on('hub:openSession', (_e, d) => fn(d)),     // 허브: 위젯에서 누른 세션을 칸에서 열기
  // ── 설정 초기화 · 되돌리기 (설정 › 정보 — src/main/ipc/settings.js) ──
  resetSettings: () => ipcRenderer.invoke('settings:reset'),
  undoResetSettings: () => ipcRenderer.invoke('settings:resetUndo'),
  hasResetBackup: () => ipcRenderer.invoke('settings:hasResetBackup'),
  // ── 업데이트 — src/main/ipc/update.js · src/updater.js (상태 보기 · 새 판 확인 · 받아서 바꿔 끼우기) ──
  updateState: () => ipcRenderer.invoke('update:state'),
  updateCheck: () => ipcRenderer.invoke('update:check'),
  updateStart: () => ipcRenderer.invoke('update:start'),
  updateNoticeSeen: () => ipcRenderer.invoke('update:noticeSeen'),   // 지난 업데이트의 실패 · 되돌림 알림을 보였음
  // 사이트 권한(마이크 · 카메라 · 화면 공유 · 위치) — 기억한 허용 · 거부를 모두 지움 → 지운 사이트 수
  //   (설정 갈래: src/main/ipc/settings.js · src/site-perms.js)
  resetSitePerms: () => ipcRenderer.invoke('perms:reset'),
  onUpdate: (fn) => ipcRenderer.on('update', (_e, u) => fn(u)),   // 업데이트 상태가 바뀔 때
  // ── 기록(로그) — src/main/ipc/logs-env.js · src/logger.js ──
  openLogs: () => ipcRenderer.invoke('logs:open'),
  // ── 환경 점검(설정 › 일반 › 고급 — src/main/ipc/logs-env.js) — 누를 때만 돎(15초 안) ──
  //   결과 { at, ms, rows:[{ group, name, status, where, why, detail? }], text, brief, error? } — 비밀 값은 main이 가려서 줌(src/env-check.js)
  envCheck: () => ipcRenderer.invoke('env:check'),
  // 마지막 점검 결과 글을 클립보드에(main이 가진 글 — 화면이 글을 보내지 않음)
  envCopy: () => ipcRenderer.invoke('env:copy'),
  // ── Higgsfield (src/main/higgs.js) ──
  copyText: (text) => ipcRenderer.invoke('clip:write', text),   // 글 복사(Higgsfield 프롬프트)
  higgsLearn: () => ipcRenderer.invoke('higgs:learn'),   // Higgsfield 모델별 값 다시 읽기(몇 분 걸림)
  // ── 의견 보내기 — 개발자 저장소에 한 줄 넣음(읽지는 못함) · 함께 보내는 정보(판·운영체제) (src/main/ipc/feedback.js) ──
  feedbackInfo: () => ipcRenderer.invoke('feedback:info'),
  feedbackSend: (text, images) => ipcRenderer.invoke('feedback:send', text, images),
  // ── 기록(로그) 이어서 (src/main/ipc/logs-env.js) ──
  logEvent: (name, data) => ipcRenderer.send('logs:event', name, data),
  // ── 마우스 자리(main이 봄 — src/main/cursor-watch.js) ──
  onFloatInside: (fn) => ipcRenderer.on('float:inside', (_e, v) => fn(!!v)),   // 칸만 띄우기: 커서가 창 안인지
  onFloatProbe: (fn) => ipcRenderer.on('float:probe', (_e, p) => fn(p || {})),  // 칸만 띄우기: 이 자리가 보이는 것 위인가 물음 { x, y }(창 안 자리)
  floatSolid: (solid) => ipcRenderer.send('float:solid', !!solid),             // 그 답 — false면 main이 마우스를 뒤로 흘려보냄(12-19)
  onBarHover: (fn) => ipcRenderer.on('bar:hover', (_e, v) => fn(!!v)),   // 윗줄 자동 숨김: 커서가 창 위인지
  // ── MCP 연결(12-16 — src/main/ipc/mcp.js · src/mcp-host.js). 토큰이 든 연결 글은 화면으로 보내지 않음(복사는 mcpCopy가 main에서 바로 클립보드로) ──
  mcpInfo: () => ipcRenderer.invoke('mcp:info'),                         // { on, running, url, port, error, titles, clients }
  mcpSet: (patch) => ipcRenderer.invoke('mcp:set', patch || {}),          // { on?: bool, titles?: bool } → info
  // 클라이언트 id → { label, via, where, steps, note, hasText } | null(꺼짐) — 토큰이 든 글은 화면으로 오지 않음
  mcpConnect: (id) => ipcRenderer.invoke('mcp:connect', id),
  mcpCopy: (id) => ipcRenderer.invoke('mcp:copy', id),                    // 연결 글을 바로 클립보드로(화면을 거치지 않음) → true/false
  mcpRegister: (id) => ipcRenderer.invoke('mcp:register', id),            // '바로 등록' → { ok, files, backups, next, msg }
  mcpRegStatus: (id) => ipcRenderer.invoke('mcp:regStatus', id),          // 등록돼 있나 → { registered, found, where, custom, can, pick }
  mcpPick: (id) => ipcRenderer.invoke('mcp:pick', id),                    // '직접 고르기' → 고른 자리 저장 + 바로 등록 결과
  mcpRotate: () => ipcRenderer.invoke('mcp:rotate'),                      // 토큰 새로 만들기 → info + redone(다시 넣은 앱)
  onMcp: (fn) => ipcRenderer.on('mcp', (_e, i) => fn(i)),                 // 켜짐 · 꺼짐 · 오류가 바뀔 때
  // ── 메인이 밀어 주는 것 (src/main/status.js broadcast) ──
  onState: (fn) => ipcRenderer.on('state', (_e, s) => fn(s)),
  onPhone: (fn) => ipcRenderer.on('phone', (_e, p) => fn(p)),
});
