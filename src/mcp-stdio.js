'use strict';
/**
 * mcp-stdio.js — stdio로 붙는 클라이언트(Claude 데스크톱 등)를 위한 작은 다리. (12-16 05:48)
 *
 * ▣ 어떻게 뜨나
 *   - 설치본: 클라이언트가 허브 실행 파일을 '--mcp-stdio'를 붙여 띄운다 → main.js 맨 위가 창 · 트레이 없이 이 파일의 run()만 부름.
 *     (ELECTRON_RUN_AS_NODE로 asar 안의 스크립트를 돌리는 길은 쓰지 못함: package.json build.electronFuses.runAsNode가 false라
 *      설치본에서는 그 환경 변수가 무시됨 — 보안상 일부러 끈 것이라 그대로 둠)
 *   - 개발 · 시험: `node src/mcp-stdio.js [--config-dir <저장 폴더>]`
 *
 * ▣ 하는 일: 표준 입력의 줄마다 JSON-RPC 하나를 받아, 첫 인사(initialize · server/discover) · 도구 목록은 스스로 답하고,
 *   도구 부르기(tools/call)만 켜져 있는 허브의 로컬 HTTP(src/mcp-server.js)에 물어 그대로 돌려준다.
 *   값을 스스로 읽지 않는다(로그인 · 쿠키에 닿지 않음). 포트와 토큰은 <저장 폴더>/mcp.json에서 — 부를 때마다 다시 읽어서
 *   허브가 포트를 바꾸거나 토큰을 새로 만들어도 클라이언트를 다시 켤 필요가 없다.
 *   허브가 꺼져 있으면 도구 오류로 "AI 허브가 꺼져 있어요"를 돌려준다(모델이 사용자에게 그대로 전할 수 있게).
 *
 * ▣ stdout에는 프로토콜 글만 쓴다(한 줄에 JSON 하나). 로그는 stderr로.
 *
 * 누가 부르나: main.js(맨 위 — '--mcp-stdio'로 떴을 때 run()) · 시험 test/mcp.test.js.
 * 조심할 것: stdout에 다른 글(console.log)을 쓰면 클라이언트가 끊는다 — 기록은 stderr로만.
 */

const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const readline = require('readline');
const { createCore, readConfig, MODERN, META_VER, META_CLIENT } = require('./mcp-server');

/** 허브의 저장 폴더 — main.js의 app.setPath('userData', <appData>/ClaudeUsage)와 같은 자리 */
function defaultConfigDir(appData) {
  if (appData) return path.join(appData, 'ClaudeUsage');
  const home = os.homedir();
  if (process.platform === 'win32') return path.join(process.env.APPDATA || path.join(home, 'AppData', 'Roaming'), 'ClaudeUsage');
  if (process.platform === 'darwin') return path.join(home, 'Library', 'Application Support', 'ClaudeUsage');
  return path.join(process.env.XDG_CONFIG_HOME || path.join(home, '.config'), 'ClaudeUsage');
}

const HUB_OFF = 'PitwAll이 꺼져 있어요 — PitwAll is not running on this computer. Ask the user to open PitwAll, then try again.';
const MCP_OFF = 'PitwAll의 MCP 연결이 꺼져 있어요 — Ask the user to turn on PitwAll settings › MCP connection, then try again.';
const BAD_TOKEN = 'PitwAll이 이 연결을 거절했어요(토큰이 바뀜) — Ask the user to restart this AI app, or copy the connection text again from PitwAll settings.';
const errResult = (text) => ({ content: [{ type: 'text', text }], isError: true });

/** 켜져 있는 허브에 도구 부르기를 전달(요즘 판 꼴 + 머리) — 돌려줌: CallToolResult */
function forward(configDir, name, args, clientName) {
  const cfg = readConfig(configDir);
  if (cfg.on === false) return Promise.resolve(errResult(MCP_OFF));
  if (!cfg.port || !cfg.token) return Promise.resolve(errResult(HUB_OFF));
  const body = JSON.stringify({
    jsonrpc: '2.0', id: 1, method: 'tools/call',
    params: { name, arguments: args, _meta: { [META_VER]: MODERN[0], [META_CLIENT]: { name: `stdio:${String(clientName || 'client').slice(0, 40)}`, version: '1' } } },
  });
  // Mcp-Name: 머리에 넣을 수 없는 글자가 있으면 규격대로 base64 꼴로
  const safe = /^[\x21-\x7e]+$/.test(name) && !/^=\?base64\?.*\?=$/.test(name);
  return new Promise((resolve) => {
    const req = http.request({
      host: '127.0.0.1', port: cfg.port, path: '/mcp', method: 'POST', timeout: 45000,
      headers: {
        'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'Content-Length': Buffer.byteLength(body),
        Authorization: `Bearer ${cfg.token}`, 'MCP-Protocol-Version': MODERN[0], 'Mcp-Method': 'tools/call',
        'Mcp-Name': safe ? name : `=?base64?${Buffer.from(name, 'utf8').toString('base64')}?=`,
      },
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        if (res.statusCode === 401) return resolve(errResult(BAD_TOKEN));
        try {
          const j = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          if (j.result) { const { resultType, _meta, ...rest } = j.result; return resolve(rest); }   // 요즘 판 덧붙임은 떼고(클라이언트가 옛 판일 수 있음)
          resolve(errResult(`PitwAll error: ${String(j.error && j.error.message || res.statusCode).slice(0, 120)}`));
        } catch { resolve(errResult(`PitwAll answered ${res.statusCode}`)); }
      });
    });
    req.on('timeout', () => { req.destroy(); resolve(errResult('PitwAll did not answer in time. Try again.')); });
    req.on('error', (e) => resolve(errResult(e && (e.code === 'ECONNREFUSED' || e.code === 'ECONNRESET') ? HUB_OFF : `Cannot reach PitwAll (${e && e.code})`)));
    req.end(body);
  });
}

/**
 * 표준 입력 스트림.
 *   윈도우의 Electron 메인 프로세스에서는 process.stdin이 빈 스트림이라 곧바로 끝난다
 *   (12-16 윈도우 실물에서 확인 — 'end'가 바로 와서 다리가 아무것도 못 받고 꺼졌음).
 *   fd 0을 직접 열면 읽힌다: net.Socket(파이프로 엶 — 끝낼 때 걸리지 않음)이 먼저, 안 되면 fs 읽기 스트림.
 *   맥 · 리눅스와 그냥 node로 돌릴 때는 process.stdin 그대로.
 */
function openStdin() {
  if (process.platform === 'win32' && process.versions.electron) {
    try { return new net.Socket({ fd: 0, readable: true, writable: false }); }
    catch (e) { process.stderr.write(`[ai-hub mcp] stdin(pipe) ${e && (e.code || e.message)}\n`); }
    try { return fs.createReadStream(null, { fd: 0 }); }
    catch (e) { process.stderr.write(`[ai-hub mcp] stdin(fd) ${e && (e.code || e.message)}\n`); }
  }
  return process.stdin;
}

/**
 * 다리 돌리기
 *   configDir: 허브 저장 폴더(없으면 기본 자리) · input/output: 시험용(기본 표준 입출력) · onExit: 입력이 끝났을 때
 */
function run({ configDir, input = openStdin(), output = process.stdout, onExit = () => process.exit(0), version } = {}) {
  const dir = configDir || defaultConfigDir();
  let clientName = '';
  const core = createCore({
    version: version || readVersion(),
    callTool: async (name, args, info) => {
      const { TOOL_NAMES } = require('./mcp-tools');
      if (!TOOL_NAMES.includes(name)) return null;
      return forward(dir, name, args, info.client || clientName);
    },
  });
  const write = (obj) => output.write(`${JSON.stringify(obj)}\n`);
  const rl = readline.createInterface({ input, crlfDelay: Infinity });
  let pending = 0, closed = false;
  const maybeExit = () => { if (closed && pending === 0) onExit(); };
  rl.on('line', async (line) => {
    if (!line.trim()) return;
    let msg;
    try { msg = JSON.parse(line); } catch { write({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); return; }
    if (msg && msg.method === 'initialize' && msg.params && msg.params.clientInfo) clientName = String(msg.params.clientInfo.name || '');
    pending++;
    try { const out = await core.handle(msg); if (out) write(out); }
    catch (e) { process.stderr.write(`[ai-hub mcp] ${e && e.message}\n`); write({ jsonrpc: '2.0', id: msg && msg.id, error: { code: -32603, message: 'Internal error' } }); }
    finally { pending--; maybeExit(); }
  });
  rl.on('close', () => { closed = true; maybeExit(); });
  input.on('error', (e) => { process.stderr.write(`[ai-hub mcp] stdin ${e && (e.code || e.message)}\n`); closed = true; maybeExit(); });   // 클라이언트가 파이프를 끊은 것 — 조용히 끝냄
  process.stderr.write(`[ai-hub mcp] stdio bridge ready (config: ${path.basename(dir)})\n`);
}

/** 앱 버전(package.json) — 못 읽으면 '0' */
function readVersion() { try { return require('../package.json').version; } catch { return '0'; } }

module.exports = { run, defaultConfigDir, forward, HUB_OFF, MCP_OFF };

// `node src/mcp-stdio.js [--config-dir <폴더>]` 로 바로 돌릴 때
if (require.main === module) {
  const i = process.argv.indexOf('--config-dir');
  run({ configDir: i > 0 ? process.argv[i + 1] : process.env.AIHUB_CONFIG_DIR || undefined });
}
