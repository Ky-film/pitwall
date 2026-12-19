'use strict';
/**
 * main.js — 앱 'AI 허브'의 시작점 (Electron 메인 프로세스). (12-11 이름: 클로드사용량 → AI 사용량 → AI 허브)
 *
 * 맡은 일: 시작과 이어 붙이기만 한다 — 한 번만 켜기 · 저장 폴더 · 기록 · 부품(저장소 · 읽기 · 위젯 …)을 만들어 상태 상자(S)에 넣고,
 *   창 · 트레이 · IPC를 차례대로 붙인다. 일 자체는 아래 파일들에 있다.
 *   하는 일 전체: ① 창 하나(허브 판 + 같은 창 안의 대화 화면들)와 트레이 아이콘을 띄운다.
 *                ② Poller가 계정들을 주기적으로 읽으면 → 창·트레이·폰/웹 보내기에 나눠 준다(src/main/status.js broadcast).
 *                ③ 화면(renderer)에서 오는 요청을 처리한다(src/main/ipc/).
 * 누가 부르나: Electron(package.json "main") · 시험 시작점(test/perf-main.js가 require).
 * 조심할 것:
 *   - app.whenReady 안의 차례(무엇을 먼저 만들고 붙이는지)를 바꾸지 않는다 — 허브 창이 처음 만들어지는 창이어야 하고(test/perf-main.js),
 *     위젯 시작 · 트레이 · IPC · MCP · 읽기 시작이 이 차례에 기댄다.
 *   - '--mcp-stdio'로 띄운 실행은 맨 위에서 끝난다(아래 코드가 돌지 않음).
 *
 * 파일 지도 — 메인 프로세스(src/main/):
 *   state.js          나눠 쓰는 상태 상자 S(값마다 쓰는 곳을 적어 둠)
 *   common.js         앱 폴더 · 아이콘 · 플랫폼 · 윗줄 높이 · 칸만 띄우기인가(FLOAT) · 처음 바탕색(guessBg)
 *   status.js         화면에 보낼 상태 만들기(stateOut) · 나눠 주기(broadcast) · 연결 코드 · 보일 이름 · 트레이 요약 글
 *   hub-window.js     허브 창 만들기 · 보이기/숨기기 · '칸만 띄우기'를 바꿀 때 다시 만들기
 *   window-fit.js     허브 창 크기 맞추기(처음 크기 · 칸 수 너비 · 내용 높이) · 화면 안으로 · 틀 없는 창 끌어 크기 바꾸기
 *   cursor-watch.js   마우스 자리 감시(칸만 띄우기 · 윗줄 자동 숨김)
 *   theme.js          창이 직접 그리는 테마(창 단추 줄 색 · 유리 재질)
 *   rooms.js          같은 창 안의 세션 칸(방) 만들기 · 자리 · 뒤로 · 닫기 · 화면이 죽으면 다시 불러오기
 *   rooms-size.js     방을 열고 닫을 때 허브 창 크기 · 자리(되돌리기 · 접은 목록 몫)
 *   room-zoom.js      세션 화면 확대(칸마다) · 자리에 맞춘 줄여 그리기
 *   room-windows.js   따로 창으로 연 방(계정 창) · 칸 ↔ 따로 창 옮기기
 *   session-url.js    세션 → 열 주소(허브가 아는 주소만)
 *   tray.js           트레이 아이콘 · 메뉴 · 맥 앱 메뉴 · 바탕 화면 알림
 *   settings-apply.js 설정 바꾸기 한 길(applySettings)
 *   higgs.js          Higgsfield 값 표 때맞춰 다시 배우기 + IPC
 *   background.js     뒤에서 도는 일(다른 컴퓨터 대화 읽기 · 절전 깨어남)
 *   test-hooks.js     시험 차례(CU_FEED · CU_SHOT · CU_WIDGET · CU_FUZZ) — 실제 사용에는 안 돎
 *   ipc/index.js      IPC 갈래 모아 달기: accounts · agy · rooms · window · settings · update · feedback · logs-env · web (+ mcp.js)
 * 그 밖의 src/: claude-api.js 사용량 읽기 · poller.js 주기적으로 읽기 · store.js 계정 · 설정 저장 · login-window.js 로그인 창 ·
 *   phone-sync.js 폰·웹 보내기 · widget-window.js(+ src/widget/) 위젯 모드 · feed-watch.js 채널과 알림 · mcp-*.js MCP 서버.
 *   preload.js · preload-room.js 화면과의 다리 · renderer/ 화면.
 */

const { app, session, screen, BrowserWindow, dialog, desktopCapturer, webContents } = require('electron');
const path = require('path');

const { Store } = require('./src/store');
const { createSitePerms } = require('./src/site-perms');
const { Poller } = require('./src/poller');
const { PhoneSync, defaultConfigPath } = require('./src/phone-sync');
const { HiggsPrices } = require('./src/higgs-prices');
const { createWidgetController } = require('./src/widget-window');
const { createFeedWatch } = require('./src/feed-watch');
const { createAlertLog } = require('./src/alert-log');

// ── MCP stdio 다리(12-16 05:48) ──
//   AI 앱(Claude 데스크톱 등)이 '<허브 실행 파일> --mcp-stdio'로 띄운 것이면: 창 · 트레이 · 한 번만 켜기 없이 다리만 돌리고 여기서 끝.
//   다리는 값을 스스로 읽지 않고 켜져 있는 허브의 로컬 MCP 주소에 물어 전달한다(src/mcp-stdio.js 머리 주석).
//   (CommonJS 파일의 맨 위 return — 아래 코드는 이 실행에서 돌지 않음)
if (process.argv.includes('--mcp-stdio')) {
  app.dock?.hide();   // 맥: Dock에 아이콘이 뜨지 않게
  require('./src/mcp-stdio').run({ configDir: path.join(app.getPath('appData'), 'ClaudeUsage'), version: app.getVersion(), onExit: () => app.exit(0) });
  return;
}

// ── 시험용으로 따로 띄우기(12-17): 환경 변수 CU_DATA_DIR이 있으면 저장 폴더를 그 폴더로 옮긴다 ──
//   설치해 쓰는 허브(실제 계정 · 로그인)를 건드리지 않고 같은 컴퓨터에서 새 판을 나란히 띄워 보려는 것.
//   '한 번만 켜지게' 잠금도 저장 폴더를 따라가므로 아래 잠금보다 먼저 옮겨야 한다. 환경 변수가 없으면 아무 일도 없음.
const TEST_DATA_DIR = process.env.CU_DATA_DIR || '';
if (TEST_DATA_DIR) app.setPath('userData', TEST_DATA_DIR);

// ── 한 번만 켜지게 (두 번째로 켜면 이미 켜진 창을 앞으로) ──
if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

// 저장 폴더를 영문 이름으로 못 박는다(로그인 저장소가 여기 있어서 이름을 바꾸면 로그인이 사라짐).
//   윈도우: %APPDATA%\ClaudeUsage\  (accounts.json, settings.json, space.json, 계정별 로그인 저장소)
app.setPath('userData', TEST_DATA_DIR || path.join(app.getPath('appData'), 'ClaudeUsage'));   // 시험용 폴더가 있으면 그쪽(위 CU_DATA_DIR)

// 쓰는 동안 생긴 오류·멈춤을 파일로 (src/logger.js — <저장 폴더>\logs\허브_날짜.log, 비밀 값은 가림) — 12-12 06:19
const { createLogger } = require('./src/logger');
const log = createLogger(path.join(app.getPath('userData'), 'logs'), { version: app.getVersion() });
log.hookConsole();
log.hookProcess(app);

// claude.ai가 보통 크롬처럼 보도록 'Electron' 표시를 뺀 브라우저 이름을 쓴다(로그인 화면 호환).
//   12-13: 앱 이름이 'AI허브'로 바뀐 뒤 'AI허브/0.7.14'가 남아 있었음(한글이 든 브라우저 이름 — 제미나이 사용량 화면이 안 그려진 것과 겹침).
//   → '(KHTML, like Gecko)'와 'Chrome/' 사이에 낀 것은 이름이 무엇이든 다 뺀다.
app.userAgentFallback = app.userAgentFallback.replace(/\s?Electron\/\S+/, '').replace(/(\(KHTML, like Gecko\))\s+.*?(?=Chrome\/)/, '$1 ');

// ── 메인 프로세스 모듈들(src/main/) — 여기서 처음 불러옴. cursor-watch.js가 불릴 때 마우스 자리 감시 둘이 돌기 시작함(전과 같은 때) ──
const S = require('./src/main/state');
S.log = log;
const { ICON, IS_WIN } = require('./src/main/common');
const { stateOut, broadcast, refreshWebCode } = require('./src/main/status');
const { createWindow, updateVisibility, showWindow } = require('./src/main/hub-window');
const { rescueIfOffScreen } = require('./src/main/window-fit');
const { createTray, setAppMenu, osNotify } = require('./src/main/tray');
const { startHiggsSchedule } = require('./src/main/higgs');
const { startRemoteLocalPull, watchResume } = require('./src/main/background');
const { registerIpc } = require('./src/main/ipc');
const { startMcp } = require('./src/main/ipc/mcp');
const { runTestHooks } = require('./src/main/test-hooks');
const { firstCardScale } = require('./src/main/first-defaults');
const { initLang } = require('./src/main/lang');

app.whenReady().then(() => {
  const store = S.store = new Store(app.getPath('userData'));
  initLang(store, app);   // 화면 언어(한국어 · 영어) — 트레이 · 창보다 먼저(src/main/lang.js)
  // 사이트 권한(src/site-perms.js): 마이크 · 카메라 · 화면 공유 · 위치는 사이트마다 처음 한 번 묻고, 기기 · 파일 접근은 막고, 나머지는 허용.
  //   세션(로그인 저장소)이 어디서 만들어지든 — 방 · 계정 창 · 로그인 창 · 숨은 읽기 창 — 만들어질 때 한 곳에서 처리기를 검('session-created').
  //   숨은 읽기 창은 같은 저장소를 쓰지만 사용자가 보는 창이 아니라 요청이 늘 거부됨(userWindowOf).
  const sitePerms = S.sitePerms = createSitePerms({
    store, dialog, BrowserWindow, webContents, desktopCapturer, screen, log: (m) => log.info(m),
    hostWindowOf: (wc) => {   // 창 안에 얹은 화면(방 · 계정 창의 서비스 화면)이 놓인 창
      for (const room of S.rooms.values()) if (room.view.webContents === wc) return S.win;
      for (const r of S.roomWindows.values()) if (r.view.webContents === wc) return r.w;
      return null;
    },
    onChange: () => { if (S.poller) broadcast(S.poller.state()); },
    testAnswer: process.env.CU_SHOT ? (process.env.CU_PERM_ANSWER || '') : '',   // 시험 실행에서만: 확인 창 대신 정해 둔 답
  });
  app.on('session-created', (ses) => sitePerms.guard(ses));
  sitePerms.guard(session.defaultSession);
  console.log('[시작] 저장 폴더:', app.getPath('userData'), '계정 수:', store.accounts.length);
  S.phone = new PhoneSync(defaultConfigPath(__dirname), app.getPath('userData'), () => store.settings);
  const poller = S.poller = new Poller({ deps: { BrowserWindow, session, settings: () => store.settings }, store, onUpdate: broadcast });
  // Higgsfield 값 표: 저장된 것(없으면 앱에 든 처음 표). 배우기는 src/main/higgs.js가 때맞춰.
  require('./src/services').setHiggsDir(app.getPath('userData'));   // 생성물 썸네일·프롬프트를 남길 곳(higgs-gens.json)
  S.higgsPrices = new HiggsPrices(app.getPath('userData'), path.join(__dirname, 'assets', 'higgs-prices.json'));
  startHiggsSchedule();   // 30분마다 · 켜고 3분 뒤 한 번

  // '켤 때 같이 켜기'가 켜져 있으면 지금 실행 파일 자리로 다시 등록한다
  if (store.settings.openAtLogin) app.setLoginItemSettings({ openAtLogin: true, path: process.execPath });
  // 윈도우 바탕 화면 알림은 앱 id가 있어야 뜬다(설치 안 한 실행에서도) — package.json build.appId 와 같게
  if (IS_WIN) app.setAppUserModelId('kr.kyungil.claude-usage-board');

  // 온 알림 기록(윗줄 '알림' 판) — 바뀔 때마다 허브 창에 알림
  S.alerts = createAlertLog({ dir: app.getPath('userData'), onChange: (a) => { if (S.win && !S.win.isDestroyed()) S.win.webContents.send('alerts', a); } });
  const feed = S.feed = createFeedWatch({
    store, dir: app.getPath('userData'), notify: osNotify, widgetShown: () => !!S.widget?.shown(),
    record: (e, text) => S.alerts.add(e, text),
    emit: (events) => { if (S.widget?.shown()) S.widget.send('feed:events', events); },   // 위젯이 보일 때만 화면에
  });

  S.trend = require('./src/usage-trend').createUsageTrend({ dir: app.getPath('userData') });

  const widget = S.widget = createWidgetController({
    getHub: () => S.win, store, icon: ICON,
    preload: path.join(__dirname, 'preload.js'), rendererDir: path.join(__dirname, 'renderer'), assetsDir: path.join(__dirname, 'assets'),
    onVisibility: updateVisibility, isQuitting: () => S.quitting, stateOut, log,
  });

  setAppMenu();
  // 새 설치: 주 모니터 크기에 맞는 칸 크기를 한 번 고름(12-17 모니터마다 고른 값 — src/main/first-defaults.js)
  if (store.fresh) { try { store.setSettings({ cardScale: firstCardScale(screen.getPrimaryDisplay().size) }); } catch (e) { log.info(`[처음 설정] 칸 크기 고르기 실패: ${e.message}`); } }
  createWindow();
  // 모니터가 빠지거나 해상도 · 배율이 바뀌면 허브 창을 남은 화면 안으로 — 숨겨 둔 창(트레이 · 위젯 모드)은 운영체제가 옮겨 주지 않을 수 있음.
  //   다시 보일 때도 한 번 더 봄(createWindow의 'show' · 'restore'). 위젯 창은 src/widget-window.js가 같은 사건에서 따로 맞춤
  for (const ev of ['display-removed', 'display-metrics-changed']) screen.on(ev, () => setTimeout(rescueIfOffScreen, 500));
  widget.startup();   // 위젯 모드로 끝냈었으면 위젯으로 시작(허브는 숨긴 채)
  widget.warm();      // 위젯을 써 본 사람이면 위젯 창을 미리 만들어 둠 — 그날 첫 '위젯으로'가 늦지 않게
  createTray();
  registerIpc();
  widget.registerIpc();
  startMcp();   // MCP 연결(설정에서 켰을 때만 서버를 엶)
  poller.start();
  startRemoteLocalPull();   // 다른 컴퓨터의 터미널 대화(20초 뒤 · 2분마다)
  feed.start();
  refreshWebCode();
  watchResume();            // 절전에서 깨어나면 새로 읽기

  runTestHooks();           // 개발 시험용(CU_FEED · CU_SHOT · CU_WIDGET · CU_FUZZ) — 환경 변수가 없으면 아무 일도 없음
});

app.on('second-instance', showWindow);
app.on('activate', showWindow);   // 맥: Dock 아이콘을 누르면 창 보이기
app.on('before-quit', () => { S.quitting = true; S.poller?.stop(); S.feed?.stop(); S.mcp?.stop(); try { S.trend?.flush(); } catch {} try { S.alerts?.flush(); } catch {} });
// 창을 숨겨도 트레이로 계속 돌아야 하므로, 창이 다 닫혀도 끝내지 않는다
app.on('window-all-closed', () => {});
