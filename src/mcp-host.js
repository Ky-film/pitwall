'use strict';
/**
 * mcp-host.js — main 쪽 MCP 손잡이: 설정 mcpOn에 맞춰 로컬 HTTP 서버를 열고 닫고, 화면(설정)에 상태와 연결 글을 준다. (12-16)
 *
 *   메인(src/main/ipc/mcp.js startMcp)은 이것 하나만 만들고 IPC 몇 줄로 잇는다(창 · 방 · 업데이트 둘레는 건드리지 않음).
 *
 *   sync()          설정을 보고 켜기/끄기(이미 맞으면 아무것도 안 함). 포트 설정이 바뀌었으면 다시 엶
 *   info()          { on, running, url, port, error, titles, clients:[{id,label,via,note}] } — 토큰은 없음
 *   connect(id)     클라이언트 하나의 연결 글 { label, via, where, text, steps, note } — http 글에는 토큰이 들어 있음(화면에만)
 *   register(id)    '바로 등록' — 고른 앱의 설정에 허브를 직접 넣음(src/mcp-register.js) → { ok, files, backups, next, msg }
 *   regStatus(id)   그 앱에 지금 등록돼 있나 → { registered, found, where, custom, can, pick }
 *   setCustomPath(id, p)  '직접 고르기'로 고른 자리 저장(<저장 폴더>/mcp-paths.json)
 *   fixStale()      등록해 둔 앱의 값이 지금과 다르면 다시 넣기 — autoFix면 서버를 열 때마다 저절로
 *   rotate()        토큰 새로 만들기 — '바로 등록'해 둔 http 앱은 새 토큰으로 다시 넣음(그 밖에 손으로 붙인 앱은 다시 붙여야 함 · stdio는 그대로)
 *   stop()          끝낼 때
 *
 * 누가 부르나: src/main/ipc/mcp.js(startMcp — 만들고 IPC 몇 줄로 이음) · 시험 test/mcp.test.js · test/mcp-register.test.js.
 * 조심할 것: 안전: info()에는 토큰을 넣지 않는다(토큰은 connect(id)의 http 글에만 — 화면 전용).
 */

const { T } = require('../renderer/i18n');   // 화면 글 언어(한국어 · 영어) — renderer/i18n.js
const fs = require('fs');
const path = require('path');
const { createCore, startHttp, readConfig, writeConfig, newToken, DEFAULT_PORT } = require('./mcp-server');
const { callTool, TOOL_NAMES, REFRESH_GAP_MS, REFRESH_WAIT_MS } = require('./mcp-tools');
const { CLIENTS, connectText } = require('./mcp-clients');
const { createRegistrar } = require('./mcp-register');

const PATHS_FILE = 'mcp-paths.json';   // { [앱 id]: 직접 고른 설정 폴더 · 실행 파일 }

/**
 * @param o.dir       저장 폴더(app.getPath('userData'))
 * @param o.store     Store — settings.mcpOn · mcpTitles · mcpPort
 * @param o.getState  () => 화면 상태(main stateOut()) — 도구가 여기서 고른 값만 내보냄
 * @param o.refresh   () => Promise — 지금 새로 읽기(poller.pollAll({ manual: true }))
 * @param o.exe       { path, args } — stdio 연결 글에 넣을 실행 파일과 앞 인자
 * @param o.version   앱 버전
 * @param o.onChange  상태가 바뀌면(켜짐 · 꺼짐 · 오류) — main이 화면에 알림
 */
function createMcpHost({ dir, store, getState, refresh, exe, version, onChange = () => {}, registrar = null, autoFix = false }) {
  // '직접 고르기'로 정한 자리 — 설정(settings)이 아니라 저장 폴더의 작은 파일에(이 컴퓨터에만 맞는 경로라서)
  const pathsFile = path.join(dir, PATHS_FILE);
  const readPaths = () => { try { return JSON.parse(fs.readFileSync(pathsFile, 'utf8')) || {}; } catch { return {}; } };
  registrar = registrar || createRegistrar({ custom: readPaths });
  let srv = null;          // { port, url, close }
  let openPort = null;     // 지금 연 서버를 연 때의 바라는 포트(설정이 바뀌면 다시 엶)
  let lastError = null;
  let busy = Promise.resolve();
  let lastRefreshAt = 0;
  const token = () => readConfig(dir).token || writeConfig(dir, {}).token;

  // 새로고침 도구: 2분에 한 번, 25초까지만 기다림
  async function refreshOnce() {
    const now = Date.now();
    if (now - lastRefreshAt < REFRESH_GAP_MS) return { tooSoonSec: Math.ceil((REFRESH_GAP_MS - (now - lastRefreshAt)) / 1000) };
    lastRefreshAt = now;
    let done = false;
    const p = Promise.resolve(refresh()).then(() => { done = true; }).catch(() => {});
    await Promise.race([p, new Promise((r) => setTimeout(r, REFRESH_WAIT_MS))]);
    return { done };
  }

  const core = createCore({
    version,
    log: (what, d) => { if (what === 'initialize') console.log('[MCP] 연결', String(d.client || '-').slice(0, 40), d.protocolVersion); },
    callTool: async (name, args, info) => {
      if (!TOOL_NAMES.includes(name)) return null;
      console.log('[MCP] 도구', name, String(info.client || '').slice(0, 40));   // 인자 · 결과는 남기지 않음
      return callTool(name, args, { state: getState(), titles: store.settings.mcpTitles !== false, now: Date.now(), refresh: refreshOnce });
    },
  });

  async function open() {
    const want = Number(store.settings.mcpPort) || DEFAULT_PORT;
    const cfg = writeConfig(dir, {});   // 토큰이 없으면 여기서 처음 만듦
    try {
      srv = await startHttp({ core, getToken: () => readConfig(dir).token || cfg.token, port: want });
      openPort = want; lastError = null;
      writeConfig(dir, { on: true, port: srv.port, pid: process.pid, at: Date.now() });
      console.log('[MCP] 켜짐', srv.url);   // 토큰은 남기지 않음
      if (autoFix) fixStale();   // 기다리지 않음 — 서버를 여는 일을 늦추지 않게
    } catch (e) {
      srv = null; lastError = String(e && e.message || e).slice(0, 120);
      writeConfig(dir, { on: true, port: null, pid: process.pid, at: Date.now() });
      console.warn('[MCP] 열지 못함', lastError);
    }
  }
  async function close(mark = true) {
    if (srv) { const s = srv; srv = null; await s.close().catch(() => {}); console.log('[MCP] 꺼짐'); }
    if (mark) { try { writeConfig(dir, { on: false, port: null, pid: null, at: Date.now() }); } catch { /* 다음에 */ } }
  }

  /** 설정에 맞추기 — 겹쳐 불려도 차례대로 */
  function sync() {
    busy = busy.then(async () => {
      const on = !!store.settings.mcpOn;
      const want = Number(store.settings.mcpPort) || DEFAULT_PORT;
      if (on && srv && openPort === want) return;
      if (!on && !srv) { if (readConfig(dir).on !== false) writeConfig(dir, { on: false, port: null, pid: null }); return; }
      if (srv) await close(!on);
      if (on) await open();
      onChange(info());
    }).catch((e) => { lastError = String(e && e.message || e).slice(0, 120); });
    return busy;
  }

  function info() {
    return {
      on: !!store.settings.mcpOn, running: !!srv, url: srv ? srv.url : null, port: srv ? srv.port : null, error: lastError,
      titles: store.settings.mcpTitles !== false,
      clients: CLIENTS.map(({ id, label, via, note }) => ({ id, label, via, note: note || '' })),
    };
  }

  /** 연결 글 — 서버가 꺼져 있으면 null(화면이 '먼저 켜세요'를 보임) */
  function connect(id) {
    if (!srv) return null;
    return connectText(id, { exe: exe.path, exeArgs: exe.args, url: srv.url, token: token(), platform: process.platform });
  }

  /** '바로 등록' — 고른 앱의 설정에 허브를 넣음(src/mcp-register.js). 서버가 꺼져 있으면 주소가 없어 못 넣음 */
  async function register(id) {
    if (!srv) return { ok: false, files: [], backups: [], next: '', msg: T('먼저 MCP 연결을 켜세요') };
    const r = await registrar.register(id, { exe: exe.path, exeArgs: exe.args, url: srv.url, token: token() });
    console.log('[MCP] 바로 등록', id, r.ok ? '됨' : '안 됨');   // 안전: 경로 · 토큰은 남기지 않음
    return r;
  }
  /** 지금 등록돼 있나 → { registered: true|false|null, found, where:[경로], custom, can: 바로 등록을 지원하나, pick: {kind, name} } */
  async function regStatus(id) {
    await registrar.ready;   // 맥: 로그인 셸의 PATH를 받은 뒤에 찾아야 '찾지 못했어요'가 잘못 뜨지 않음
    const can = registrar.supported().includes(id);
    return can ? { ...registrar.status(id), can, pick: registrar.pickKind(id) } : { registered: null, found: false, where: [], custom: '', can, pick: null };
  }

  /** '직접 고르기' — 고른 자리를 저장(빈 값이면 지움) → regStatus */
  async function setCustomPath(id, p) {
    const all = readPaths();
    if (p) all[id] = String(p); else delete all[id];
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(pathsFile, JSON.stringify(all, null, 1), 'utf8');
    return regStatus(id);
  }

  /**
   * 저절로 고치기 — 등록해 둔 앱의 값이 지금과 다르면(허브를 옮겼거나 다시 깔아 실행 파일 자리가 바뀜 · 포트가 바뀜) 다시 넣음.
   *   (12-18) — 설치본에서만(main이 autoFix로 켬): 개발 · 시험 실행이 사용자의 설정을 바꾸지 않게
   */
  async function fixStale() {
    try {
      await registrar.ready;
      if (!srv) return [];
      const o = { exe: exe.path, exeArgs: exe.args, url: srv.url, token: token() };
      const fixed = [];
      for (const id of registrar.supported()) {
        if (!registrar.stale(id, o)) continue;
        const r = await register(id);
        if (r.ok) fixed.push(id);
      }
      if (fixed.length) console.log('[MCP] 저절로 다시 등록', fixed.join(','));
      return fixed;
    } catch (e) { console.warn('[MCP] 저절로 고치기 실패', String(e && e.message || e).slice(0, 80)); return []; }
  }

  /**
   * 토큰 새로 만들기 — 이미 '바로 등록'해 둔 앱 가운데 토큰이 글에 들어가는 앱(Claude 데스크톱 빼고 전부)은 새 토큰으로 다시 넣음
   *   (12-18: 토큰을 바꾸면 붙여 둔 앱이 모두 끊기므로) → info + redone:[앱 이름]
   */
  async function rotate() {
    writeConfig(dir, { token: newToken() });
    console.log('[MCP] 토큰 새로 만듦');
    const redone = [];
    if (srv) {
      for (const c of CLIENTS) {
        if (!registrar.usesToken(c.id) || registrar.status(c.id).registered !== true) continue;
        const r = await register(c.id);
        if (r.ok) redone.push(c.label);
      }
    }
    return { ...info(), redone };
  }

  /** 앱을 끝낼 때 — 설정(on)은 그대로 두고 포트만 비움 → stdio 다리가 'MCP 꺼짐'이 아니라 '허브가 꺼져 있어요'로 답함 */
  async function stop() {
    await close(false);
    try { writeConfig(dir, { port: null, pid: null, at: Date.now() }); } catch { /* 끝내는 중 */ }
  }

  return { sync, info, connect, register, regStatus, setCustomPath, fixStale, rotate, stop, core, configPath: path.join(dir, 'mcp.json') };
}

module.exports = { createMcpHost };
