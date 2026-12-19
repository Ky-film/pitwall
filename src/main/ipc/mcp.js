'use strict';
/**
 * src/main/ipc/mcp.js — MCP 연결 (12-16 05:48)
 *
 * 맡은 일: 다른 AI 앱이 허브의 사용량 · 세션 · 크레딧을 '읽기만' 하게 — 이 컴퓨터 안(127.0.0.1)에서만, 토큰으로.
 *   서버 · 도구 · 연결 글은 src/mcp-*.js. 여기는 만들기(startMcp — S.mcp)와 IPC(mcp:*)만.
 * 누가 부르나: main.js(app.whenReady — registerIpc 다음, 전과 같은 자리). 화면 쪽 이름은 preload.js mcpInfo · mcpSet · mcpConnect · mcpCopy · mcpRegister · mcpRegStatus · mcpRotate · onMcp.
 * 조심할 것: 안전: 토큰이 든 연결 글은 화면으로 보내지 않고(mcp:connect는 hasText만) 로그에도 남기지 않는다 — 복사는 mcp:copy가 main에서 바로 클립보드로.
 */
const { T } = require('../../../renderer/i18n');   // 화면 글 언어(한국어 · 영어) — renderer/i18n.js
const fs = require('fs');
const path = require('path');
const { app, ipcMain, clipboard, dialog } = require('electron');
const S = require('../state');
const { stateOut } = require('../status');
const { applySettings } = require('../settings-apply');

/** 안전: MCP 서버(src/mcp-host.js)를 만들어 S.mcp에 두고 mcp:* IPC를 등록 — 읽기 전용 · 이 컴퓨터(127.0.0.1)에서만. 토큰이 든 연결 글은 화면에 보내지 않고(hasText만) 복사는 main에서 바로 클립보드로 */
function startMcp() {
  const { createMcpHost } = require('../../mcp-host');
  const mcp = S.mcp = createMcpHost({
    dir: app.getPath('userData'), store: S.store, version: app.getVersion(),
    getState: () => stateOut(),
    refresh: () => S.poller.pollAll({ manual: true }),
    // stdio 연결 글에 넣을 실행 파일: 설치본은 AIHub(.exe) 하나, 개발 실행(electron .)은 앱 폴더를 앞 인자로
    exe: { path: process.execPath, args: app.isPackaged ? [] : [app.getAppPath()] },
    onChange: (i) => { if (S.win && !S.win.isDestroyed()) S.win.webContents.send('mcp', i); },
    // 저절로 고치기는 설치본에서만 — 개발 실행 · 시험용 따로 띄우기(CU_DATA_DIR)가 사용자 AI 앱 설정을 바꾸지 않게
    autoFix: app.isPackaged && !process.env.CU_DATA_DIR,
  });
  ipcMain.handle('mcp:info', () => mcp.info());
  // 켜기 · 끄기 · 제목 내보내기 — 설정 저장(applySettings가 서버를 맞춤) 뒤 지금 상태를 돌려줌
  ipcMain.handle('mcp:set', async (_e, patch) => {
    const p = {};
    if (patch && typeof patch.on === 'boolean') p.mcpOn = patch.on;
    if (patch && typeof patch.titles === 'boolean') p.mcpTitles = patch.titles;
    if (Object.keys(p).length) { await applySettings(p); await mcp.sync(); }
    return mcp.info();
  });
  // 화면에는 붙여 넣을 자리 · 차례만 보낸다 — 토큰이 든 text는 빼고(복사는 아래 mcp:copy가 main에서 바로)
  ipcMain.handle('mcp:connect', (_e, id) => {
    const c = mcp.connect(String(id || ''));
    if (!c) return null;
    const { text, ...rest } = c;
    return { ...rest, hasText: !!text };
  });
  ipcMain.handle('mcp:copy', (_e, id) => { const c = mcp.connect(String(id || '')); if (!c || !c.text) return false; clipboard.writeText(c.text); return true; });
  // '바로 등록'(12-18) — 결과에는 경로 · 성공 여부 · 다음 할 일만(토큰은 화면으로 가지 않음)
  ipcMain.handle('mcp:register', (_e, id) => mcp.register(String(id || '')));
  ipcMain.handle('mcp:regStatus', (_e, id) => mcp.regStatus(String(id || '')));
  // '직접 고르기'(12-18) — 다른 자리에 설치한 앱: 설정 폴더(파일로 넣는 앱)나 실행 파일(명령으로 넣는 앱)을 골라 저장하고 바로 등록
  ipcMain.handle('mcp:pick', async (_e, id) => {
    id = String(id || '');
    const st = await mcp.regStatus(id);
    if (!st.pick) return { ok: false, msg: T('이 앱은 고를 수 없어요') };
    const dirKind = st.pick.kind === 'dir';
    const r = await dialog.showOpenDialog(S.win && !S.win.isDestroyed() ? S.win : undefined, {
      title: dirKind ? T('설정 폴더를 골라 주세요 — 이 안의 {0} 에 넣어요', [st.pick.name]) : T('\'{0}\' 실행 파일을 골라 주세요', [st.pick.name]),
      properties: dirKind ? ['openDirectory', 'showHiddenFiles'] : ['openFile', 'showHiddenFiles'],
    });
    if (r.canceled || !r.filePaths?.[0]) return { ok: false, canceled: true, msg: '' };
    const p = r.filePaths[0];
    const okPick = dirKind ? fs.statSync(p).isDirectory() : fs.statSync(p).isFile();
    if (!okPick) return { ok: false, msg: dirKind ? T('폴더를 골라 주세요') : T('실행 파일을 골라 주세요') };
    await mcp.setCustomPath(id, p);
    const res = await mcp.register(id);
    return { ...res, picked: dirKind ? path.join(p, st.pick.name) : p };
  });
  ipcMain.handle('mcp:rotate', () => mcp.rotate());
  mcp.sync();
}

module.exports = { startMcp };
