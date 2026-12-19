'use strict';
/**
 * src/main/ipc/index.js — IPC — 화면에서 오는 요청을 갈래별로 단다. 채널 이름은 '무엇:어떻게' 꼴.
 *
 * 맡은 일: 갈래별 파일의 register…Ipc를 한 번에 부른다(registerIpc). 갈래 = 계정 · 안티그래비티 · 세션과 방 · 허브 창과 테마 · 설정 ·
 *   업데이트 · Higgsfield · 의견 · 기록과 환경 점검 · 폰·웹 · 알림 기록. (MCP는 ipc/mcp.js startMcp가 따로 — main.js가 registerIpc 다음에 부름)
 * 누가 부르나: main.js app.whenReady(트레이를 만든 뒤, 위젯 IPC 앞 — 전과 같은 자리).
 * 조심할 것:
 *   - 채널 이름은 preload.js · preload-room.js와 약속이다 — 바꾸지 않는다. 화면 쪽 이름표는 preload.js의 같은 갈래 묶음.
 *   - 업데이트(Updater)는 여기서 만들어진다(전에 registerIpc 안에서 만들던 것 그대로).
 *   - 채널마다 따로라 다는 차례가 동작을 바꾸지 않는다. 갈래 차례는 전 registerIpc와 거의 같다
 *     (다른 점: perms:reset이 설정 갈래로 · account:hide/remove/raw가 계정 갈래 끝으로 옮겨 감).
 */
const { registerAccountIpc } = require('./accounts');
const { registerAgyIpc } = require('./agy');
const { registerRoomIpc } = require('./rooms');
const { registerWindowIpc } = require('./window');
const { registerSettingsIpc } = require('./settings');
const { registerUpdateIpc } = require('./update');
const { registerHiggsIpc } = require('../higgs');
const { registerFeedbackIpc } = require('./feedback');
const { registerLogsEnvIpc } = require('./logs-env');
const { registerWebIpc } = require('./web');
const { registerAlertsIpc } = require('./alerts');

/**
 * IPC 등록 입구 — 파일별 register*Ipc를 차례로 부름(account · agy · room · window · settings · update · higgs · feedback · logs-env · web). main.js가 앱이 준비된 뒤 한
 *   번 부름
 */
function registerIpc() {
  registerAccountIpc();    // state:get · refresh · account:*
  registerAgyIpc();        // agy:install · agy:login
  registerRoomIpc();       // session:* · room:* · panes:set · roomwin:*
  registerWindowIpc();     // theme:apply · bar:height · window:* · win:*
  registerSettingsIpc();   // perms:reset · settings:*
  registerUpdateIpc();     // update:* (Updater를 만들고 자동 확인 시작)
  registerHiggsIpc();      // higgs:learn · clip:write
  registerFeedbackIpc();   // feedback:*
  registerLogsEnvIpc();    // logs:* · env:*
  registerWebIpc();        // web:*
  registerAlertsIpc();     // alerts:* (온 알림 기록 — 윗줄 '알림' 판)
}

module.exports = { registerIpc };
