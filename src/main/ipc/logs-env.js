'use strict';
/**
 * src/main/ipc/logs-env.js — IPC 갈래 '기록(로그) · 환경 점검'.
 *
 * 맡은 일:
 *   - 기록 폴더 열기(logs:open) · 화면이 직접 남기는 기록(logs:event — 글 길이 제한).
 *   - 환경 점검(설정 › 일반 › 고급 '점검' — 12-16 09:36): 이 컴퓨터에서 허브가 기대는 것(명령 PATH · openclaw · agy · node · 세션 폴더 ·
 *     저장 폴더 · 저장소 · MCP 포트)을 하나씩 확인해 표로. 모으기 · 가리기 · 글 만들기는 src/env-check.js(순수 함수 + 시험 test/env-check.test.js).
 *     누를 때만 돌고 15초 안에 끝남. '결과 복사'는 화면이 글을 다시 보내지 않고, 여기 남겨 둔 마지막 결과를 바로 클립보드에(env:copy).
 * 누가 부르나: ipc/index.js registerIpc. 화면 쪽 이름은 preload.js openLogs · logEvent · envCheck · envCopy.
 * 조심할 것: 안전: 점검 결과에는 토큰 · 이메일 · 세션 제목 · 주소의 호스트 이름 · 사용자 이름이 든 경로가 들어가지 않는다(src/env-check.js 머리 주석).
 */
const { T } = require('../../../renderer/i18n');   // 화면 글 언어(한국어 · 영어) — renderer/i18n.js
const { app, ipcMain, shell, clipboard, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const S = require('../state');
const { ROOT } = require('../common');

/**
 * 기록 · 환경 점검 IPC 등록 — logs:open(기록 폴더 열기) · logs:event(화면이 남기는 기록, 이름 80자까지) · env:check(점검 — 도는 중에 또 누르면 같은 결과를 기다림) · env:copy(마지막 점검 글을 main에서
 *   클립보드로)
 */
function registerLogsEnvIpc() {
  const { log, store } = S;
  // 설정 '기록(로그) 폴더 열기'
  ipcMain.handle('logs:open', async () => { log.info('[설정] 기록 폴더 열기'); return (await shell.openPath(log.dir)) === ''; });

  let lastEnvCheck = null, envChecking = null;
  ipcMain.handle('env:check', () => {
    if (envChecking) return envChecking;   // 도는 중에 또 누르면 같은 결과를 기다림(명령을 겹쳐 돌리지 않음)
    let builtAt = null;
    try {
      builtAt = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'build.json'), 'utf8')).builtAt || null;
    } catch { /* 만든 시각 표시가 없는 실행(개발) */ }
    const displays = () => {
      const pid = screen.getPrimaryDisplay().id;
      return screen.getAllDisplays().map((d) => ({ w: d.size.width, h: d.size.height, scale: d.scaleFactor, primary: d.id === pid }));
    };
    envChecking = require('../../env-check').runEnvCheck({
      services: require('../../services'), userDataDir: app.getPath('userData'), phone: S.phone,
      settings: () => store.settings, accounts: () => store.accounts, mcpInfo: () => (S.mcp ? S.mcp.info() : null),
      app: { version: app.getVersion(), builtAt, packaged: app.isPackaged },
      displays,
    }).then((r) => {
      lastEnvCheck = r;
      const count = (k) => r.rows.filter((x) => x.status === k).length;
      log.info(`[환경 점검] ${r.ms}ms · 정상 ${count('ok')} · 없음 ${count('none')} · 실패 ${count('fail')}`);
      return r;
    }).catch((e) => {
      log.warn('[환경 점검] 실패', e.message);
      return { at: Date.now(), ms: 0, rows: [], text: '', brief: '', error: T('점검을 끝내지 못했어요') };
    })
      .finally(() => { envChecking = null; });
    return envChecking;
  });
  ipcMain.handle('env:copy', () => { if (!lastEnvCheck || !lastEnvCheck.text) return false; clipboard.writeText(lastEnvCheck.text); return true; });
  // 화면에서 직접 남기는 기록(테마 바꾸기 시간 등) — 글 길이 제한
  ipcMain.on('logs:event', (_e, name, data) => log.event(String(name).slice(0, 80), data));
}

module.exports = { registerLogsEnvIpc };
