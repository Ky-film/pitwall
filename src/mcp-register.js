'use strict';
/**
 * mcp-register.js — 설정 › AI 연결(MCP)의 '바로 등록': 고른 AI 앱의 설정에 허브(ai-hub)를 직접 넣는다.
 *   (12-18 — 처음 쓰는 사람이 설정 파일을 열어 붙여 넣는 일이 가장 막히는 곳이라서)
 *
 * ▣ 앱마다 넣는 길 (붙여 넣는 글은 mcp-clients.js의 '연결 방법 복사'와 같은 내용 — 두 곳을 같이 고친다)
 *   Claude 데스크톱  claude_desktop_config.json   mcpServers["ai-hub"] = { command, args }      (stdio — 토큰 없음)
 *   Antigravity      ~/.gemini/config/mcp_config.json   mcpServers["ai-hub"] = { serverUrl, headers }
 *   Gemini CLI       ~/.gemini/settings.json            mcpServers["ai-hub"] = { httpUrl, headers }
 *   Codex · ChatGPT  ~/.codex/config.toml               [mcp_servers.ai_hub] 표를 바꿔 넣음
 *   Hermes           ~/.hermes/config.yaml              mcp_servers: 아래 ai_hub 묶음을 바꿔 넣음
 *   Claude Code      `claude mcp remove` 뒤 `claude mcp add` (설정 파일 ~/.claude.json은 Claude Code가 자주 다시 쓰므로 직접 고치지 않음)
 *   OpenClaw         `openclaw mcp remove` 뒤 `openclaw mcp add`
 *
 * ▣ 지키는 것
 *   - 파일은 ai-hub 묶음만 더하거나 바꾼다. 다른 내용은 그대로(JSON은 다시 쓰므로 들여쓰기는 2칸으로 맞춰질 수 있음).
 *   - 처음 고치기 전의 파일을 '<이름>.before-aihub.bak'으로 한 번 남긴다(이미 있으면 그대로 — 허브가 손대기 전 원본을 지키려고).
 *   - 읽을 수 없는(형식이 깨진) 파일은 손대지 않고 알린다. 앱이 설치돼 있지 않아 보이면 새 폴더를 만들지 않는다.
 *   - 새 내용은 임시 파일에 쓴 뒤 바꿔 끼운다(쓰다 끊겨도 원래 파일이 반쯤 남지 않게).
 *
 * ▣ 다른 자리에 설치한 경우 (12-18)
 *   - 설정 폴더를 옮기는 환경 변수를 따른다: CODEX_HOME · CLAUDE_CONFIG_DIR · GEMINI_CLI_HOME · HERMES_HOME(각 공식 문서).
 *   - 명령은 PATH 다음에 흔한 설치 자리(npm · scoop · volta · pnpm · bun · nvm · homebrew …)를 더 본다.
 *     맥 · 리눅스는 앱으로 켠 허브가 셸 설정(~/.zshrc)의 PATH · 환경 변수를 못 받으므로 로그인 셸에 한 번 물어 채운다(loginShellEnv).
 *   - 그래도 못 찾으면 화면의 '직접 고르기'로 사용자가 설정 폴더(파일로 넣는 앱)나 실행 파일(명령으로 넣는 앱)을 고른다 → custom.
 *   - 허브 자체를 옮겼거나 포트가 바뀌면: 허브가 켜질 때 stale()로 보고 저절로 다시 넣는다(mcp-host.js autoFix).
 *
 * 누가 부르나: src/mcp-host.js(register · status · 저절로 고치기 · 토큰을 바꾼 뒤 다시 등록) · 시험 test/mcp-register.test.js.
 * 조심할 것: 안전: 토큰이 든 글 · 명령 인자는 로그에 남기지 않는다. 결과에는 파일 경로와 성공 여부만.
 *   CLI는 셸 없이(execFile) 인자 배열로 부른다 — 윈도우의 .cmd만 cmd.exe를 거치는데, 토큰 · 주소는 영문 · 숫자 · -_:/. 뿐이라 따옴표로 충분.
 */

const { T } = require('../renderer/i18n');   // 화면 글 언어(한국어 · 영어) — renderer/i18n.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

const NAME = 'ai-hub';        // JSON · CLI에 쓰는 서버 이름
const NAME_U = 'ai_hub';      // TOML 표 이름 · YAML 키('-'를 피함) — mcp-clients.js와 같게
const BACKUP_SUFFIX = '.before-aihub.bak';
const CLI_TIMEOUT_MS = 30000;   // CLI 한 번(추가 · 지우기)을 기다리는 한도

// ─────────────────────────────────────────────────────────────
// 글 고치기 (순수 함수 — 시험이 바로 부름)
// ─────────────────────────────────────────────────────────────

/** JSON 글에 mcpServers[name] = entry를 넣은 새 글. 빈 글이면 새로. 깨진 글이면 throw(호출 쪽이 '손대지 않음'으로 알림) */
function setJsonServer(text, entry, name = NAME) {
  const src = String(text || '').replace(/^\uFEFF/, '');
  const obj = src.trim() ? JSON.parse(src) : {};
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('not an object');
  if (obj.mcpServers == null) obj.mcpServers = {};
  if (typeof obj.mcpServers !== 'object' || Array.isArray(obj.mcpServers)) throw new Error('mcpServers is not an object');
  obj.mcpServers[name] = entry;
  return JSON.stringify(obj, null, 2) + '\n';
}

/** JSON 글에 mcpServers[name]이 있나 — 읽지 못하면 null */
function hasJsonServer(text, name = NAME) {
  try {
    const src = String(text || '').replace(/^\uFEFF/, '');
    if (!src.trim()) return false;
    const o = JSON.parse(src);
    return !!(o && o.mcpServers && typeof o.mcpServers === 'object' && o.mcpServers[name]);
  } catch { return null; }
}

/** TOML 표 머리가 [mcp_servers.ai_hub] 또는 그 아래 표([mcp_servers.ai_hub.env] …)인가 — 이름에 따옴표를 써도 같게 */
function isHubTable(line, name = NAME_U) {
  const m = /^\s*\[\s*([^\]]+?)\s*\]\s*(#.*)?$/.exec(line);
  if (!m) return false;
  const parts = m[1].split('.').map((p) => p.trim().replace(/^["']|["']$/g, ''));
  return parts[0] === 'mcp_servers' && parts[1] === name;
}

/** TOML 글에서 [mcp_servers.ai_hub] 표(아래 표 포함)를 빼고 block을 맨 끝에 붙인 새 글 */
function setTomlTable(text, block, name = NAME_U) {
  const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/);
  const out = [];
  let skipping = false;
  for (const l of lines) {
    if (/^\s*\[/.test(l)) skipping = isHubTable(l, name);   // 새 표가 시작될 때마다 허브 표인지 다시 판단
    if (!skipping) out.push(l);
  }
  while (out.length && !out[out.length - 1].trim()) out.pop();
  const body = out.join('\n');
  return (body ? body + '\n\n' : '') + block.replace(/\n+$/, '') + '\n';
}

/** TOML 글에 허브 표가 있나 */
function hasTomlTable(text, name = NAME_U) {
  return String(text || '').split(/\r?\n/).some((l) => isHubTable(l, name));
}

const indentOf = (l) => /^ */.exec(l)[0].length;

/**
 * YAML 글의 mcp_servers: 아래에 ai_hub 묶음을 넣거나 바꾼 새 글.
 *   블록 꼴(mcp_servers:\n  이름:\n    …)만 다룬다. mcp_servers: { … }처럼 한 줄 꼴이면 throw(손대지 않음).
 *   entryLines: ai_hub 아래에 들어갈 줄들(들여쓰기 없이 'url: …', 'headers:', '  Authorization: …')
 */
function setYamlServer(text, entryLines, name = NAME_U) {
  const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/);
  const top = lines.findIndex((l) => /^mcp_servers\s*:/.test(l));
  const child = (ind) => [`${' '.repeat(ind)}${name}:`, ...entryLines.map((e) => ' '.repeat(ind + 2) + e)];
  if (top < 0) {
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
    const body = lines.join('\n');
    return (body ? body + '\n\n' : '') + ['mcp_servers:', ...child(2)].join('\n') + '\n';
  }
  if (!/^mcp_servers\s*:\s*(#.*)?$/.test(lines[top])) throw new Error('inline mcp_servers');
  // mcp_servers 묶음의 끝: 들여쓰기 없는 다음 줄(빈 줄 · 주석 제외)
  let end = top + 1;
  while (end < lines.length && (!lines[end].trim() || indentOf(lines[end]) > 0 || /^\s*#/.test(lines[end]))) end++;
  const firstKid = lines.slice(top + 1, end).find((l) => l.trim() && !/^\s*#/.test(l));
  const ind = firstKid ? indentOf(firstKid) : 2;
  // 이미 있는 ai_hub 묶음 빼기
  const kept = [];
  for (let i = top + 1; i < end; i++) {
    const l = lines[i];
    if (indentOf(l) === ind && new RegExp(`^\\s*["']?${name}["']?\\s*:`).test(l)) {
      i++;
      while (i < end && (!lines[i].trim() || indentOf(lines[i]) > ind)) i++;
      i--; continue;
    }
    kept.push(l);
  }
  const next = [...lines.slice(0, top + 1), ...child(ind), ...kept, ...lines.slice(end)];
  return next.join('\n').replace(/\n*$/, '\n');
}

/** YAML 글에 mcp_servers 아래 ai_hub가 있나(대강 — 들여쓴 'ai_hub:' 줄) */
function hasYamlServer(text, name = NAME_U) {
  const s = String(text || '');
  return /^mcp_servers\s*:/m.test(s) && new RegExp(`^\\s+["']?${name}["']?\\s*:`, 'm').test(s);
}

// ─────────────────────────────────────────────────────────────
// 파일 · 명령
// ─────────────────────────────────────────────────────────────

/** 안전: 처음 한 번 원본을 남기고, 임시 파일에 쓴 뒤 바꿔 끼움 → { backup } */
function writeSafely(file, text) {
  let backup = null;
  if (fs.existsSync(file)) {
    backup = file + BACKUP_SUFFIX;
    if (!fs.existsSync(backup)) fs.copyFileSync(file, backup);
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.aihub-tmp`;
  fs.writeFileSync(tmp, text, 'utf8');
  try { fs.renameSync(tmp, file); } catch (e) {   // 윈도우: 앱이 파일을 잡고 있으면 바꿔 끼우기가 막힐 수 있음 → 덮어쓰기
    fs.writeFileSync(file, text, 'utf8');
    try { fs.unlinkSync(tmp); } catch { /* 남아도 해 없음 */ }
  }
  return { backup };
}


const readText = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };
const isDir = (d) => { try { return fs.statSync(d).isDirectory(); } catch { return false; } };
const isFile = (f) => { try { return fs.statSync(f).isFile(); } catch { return false; } };

/** 그 폴더가 '자료가 다른 곳으로 옮겨 갔음' 표시를 가진 빈 껍데기인가(윈도우 스토어판 Claude가 남김 — 12-18 실물에서 봄) */
function isLeftBehind(dir) {
  try { return fs.readdirSync(dir).some((n) => n.startsWith('.user-data-left')); } catch { return false; }
}

/**
 * Claude 데스크톱 설정 파일 자리 — 있는 파일 전부(보통 하나). 없으면 만들 자리 하나(앱 폴더가 있을 때만), 그것도 없으면 [].
 *   설정 파일 자리는 앱을 어느 폴더에 설치했는지와 상관없이 사용자 폴더 안에 정해져 있다.
 *   윈도우: %LOCALAPPDATA%\Claude-Data\<패키지>\ (12-18 데스크톱 실물 — 요즘 판) · 스토어판 LocalCache\Roaming\Claude · %APPDATA%\Claude
 *   맥: ~/Library/Application Support/Claude (12-18 맥북 실물에서 확인)
 */
function claudeDesktopFiles(env) {
  const F = 'claude_desktop_config.json';
  const dirs = [];
  if (env.platform === 'win32') {
    const dataRoot = path.join(env.localAppData, 'Claude-Data');
    try { for (const n of fs.readdirSync(dataRoot)) if (isDir(path.join(dataRoot, n))) dirs.push(path.join(dataRoot, n)); } catch { /* 없음 */ }
    const pk = path.join(env.localAppData, 'Packages');
    try {
      for (const n of fs.readdirSync(pk)) if (/claude/i.test(n)) dirs.push(path.join(pk, n, 'LocalCache', 'Roaming', 'Claude'));
    } catch { /* 없음 */ }
    dirs.push(path.join(env.appData, 'Claude'));
  } else if (env.platform === 'darwin') {
    dirs.push(path.join(env.home, 'Library', 'Application Support', 'Claude'));
  } else {
    dirs.push(path.join(env.home, '.config', 'Claude'));
  }
  const live = dirs.filter((d) => isDir(d) && !isLeftBehind(d));
  const have = live.map((d) => path.join(d, F)).filter((f) => fs.existsSync(f));
  if (have.length) return have;
  return live.length ? [path.join(live[0], F)] : [];
}

/** nvm처럼 판마다 폴더가 갈리는 곳: <root>/<판>/bin — 새 판부터 */
function versionBins(root, sub = 'bin') {
  try {
    return fs.readdirSync(root).sort((a, b) => b.localeCompare(a, undefined, { numeric: true })).map((v) => path.join(root, v, sub));
  } catch { return []; }
}

/**
 * 명령을 찾아볼 폴더 — PATH 다음에 흔한 설치 자리.
 *   앱으로 켠 허브는 터미널의 PATH를 다 받지 못할 수 있다(특히 맥: 로그인 셸의 PATH가 없음 → loginShellEnv가 채움).
 */
function commandDirs(env, name) {
  const h = env.home;
  const extra = env.platform === 'win32'
    ? [
      path.join(h, '.local', 'bin'), path.join(env.appData, 'npm'), path.join(env.localAppData, 'Programs', name),
      path.join(h, 'scoop', 'shims'), path.join(env.localAppData, 'Volta', 'bin'), path.join(env.localAppData, 'pnpm'),
      path.join(h, '.bun', 'bin'), (env.vars || {}).NVM_SYMLINK || '', 'C:\\Program Files\\nodejs',
    ]
    : [
      path.join(h, '.local', 'bin'), '/opt/homebrew/bin', '/usr/local/bin', path.join(h, '.npm-global', 'bin'),
      path.join(h, '.volta', 'bin'), path.join(h, '.bun', 'bin'), path.join(h, 'Library', 'pnpm'), path.join(h, `.${name}`, 'local'),
      ...versionBins(path.join(h, '.nvm', 'versions', 'node')),
    ];
  return [...String(env.pathEnv || '').split(path.delimiter), ...extra].filter(Boolean);
}

/** PATH(와 흔한 설치 자리)에서 실행 파일 찾기 → 경로 | null */
function findCommand(env, name) {
  const names = env.platform === 'win32' ? [`${name}.exe`, `${name}.cmd`, `${name}.bat`] : [name];
  for (const d of commandDirs(env, name)) for (const n of names) {
    const f = path.join(d, n);
    if (isFile(f)) return f;
  }
  return null;
}

// 설정 폴더를 옮기는 환경 변수(각 앱의 공식 문서 · 2026-12-18 확인) — 비어 있으면 기본 자리
const ENV_KEYS = ['CODEX_HOME', 'CLAUDE_CONFIG_DIR', 'GEMINI_CLI_HOME', 'HERMES_HOME', 'NVM_SYMLINK'];
const SHELL_MARK = '__AIHUB_ENV__';

/**
 * 맥 · 리눅스: 로그인 셸이 아는 PATH와 위 환경 변수 — 앱으로 켠 허브는 ~/.zshrc 등에서 정한 값을 받지 못해서.
 *   셸이 띄우는 인사말 등이 섞여도 되게 표시(SHELL_MARK) 사이만 읽는다. 4초 안에 안 오면 빈 값.
 *   → Promise<{ PATH?, CODEX_HOME?, … }>
 */
function loginShellEnv(platform = process.platform) {
  if (platform === 'win32') return Promise.resolve({});   // 윈도우는 앱도 사용자 환경 변수를 그대로 받음
  const keys = ['PATH', ...ENV_KEYS];
  const script = `printf '${SHELL_MARK}'; ${keys.map((k) => `printf '%s\\n' "$${k}"`).join('; ')}; printf '${SHELL_MARK}'`;
  return new Promise((resolve) => {
    execFile(process.env.SHELL || '/bin/zsh', ['-ilc', script], { timeout: 4000, windowsHide: true }, (e, out) => {
      const m = String(out || '').split(SHELL_MARK);
      if (e || m.length < 3) return resolve({});
      const vals = m[1].split('\n');
      const o = {};
      keys.forEach((k, i) => { if (vals[i]) o[k] = vals[i]; });
      resolve(o);
    });
  });
}

/** 안전: 명령 한 번 — 셸 없이. 인자는 로그에 남기지 않음 → { code, out, err } */
function runCommand(env, cmd, args) {
  return new Promise((resolve) => {
    const childEnv = { ...process.env, ...env.vars, PATH: env.pathEnv || process.env.PATH };
    let file = cmd, argv = args, opts = { timeout: CLI_TIMEOUT_MS, windowsHide: true, env: childEnv };
    if (env.platform === 'win32' && /\.(cmd|bat)$/i.test(cmd)) {   // .cmd는 cmd.exe가 있어야 돈다
      const q = (s) => `"${String(s).replace(/"/g, '')}"`;
      file = process.env.ComSpec || 'cmd.exe';
      argv = ['/d', '/s', '/c', `"${[q(cmd), ...args.map(q)].join(' ')}"`];
      opts = { ...opts, windowsVerbatimArguments: true };
    }
    execFile(file, argv, opts, (e, out, err) => resolve({ code: e ? (typeof e.code === 'number' ? e.code : 1) : 0, out: String(out || ''), err: String(err || '') }));
  });
}

// ─────────────────────────────────────────────────────────────
// 앱마다
// ─────────────────────────────────────────────────────────────

/**
 * @param env0 { platform, home, appData, localAppData, pathEnv, vars, run?, custom?, shellEnv? }
 *   vars:   위 ENV_KEYS 값(기본: process.env) · run: 시험이 명령을 흉내 낼 때
 *   custom: () => { [앱 id]: 경로 } — 사용자가 '직접 고르기'로 정한 자리(파일로 넣는 앱은 설정 폴더, 명령으로 넣는 앱은 실행 파일)
 *   shellEnv: Promise<{PATH, …}> — 로그인 셸 값(맥 · 리눅스). 기본은 loginShellEnv()
 * @returns { ready(로그인 셸 값을 받은 뒤 풀리는 약속 — 읽을 때 처음 물음), register(id, o), status(id), stale(id, o), pickKind(id), supported(), usesToken(id) }
 *   o: { exe, exeArgs, url, token } · register 결과: { ok, found, files:[경로], backups:[경로], next, msg }
 */
function createRegistrar(env0 = {}) {
  const env = {
    platform: process.platform, home: os.homedir(),
    appData: process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'),
    localAppData: process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'),
    pathEnv: process.env.PATH || '',
    vars: Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k] || ''])),
    custom: () => ({}),
    ...env0,
  };
  // 로그인 셸 값이 오면 PATH 앞에 붙이고, 비어 있는 환경 변수만 채움(허브가 이미 받은 값이 먼저).
  //   처음 쓸 때 한 번만 물음(MCP를 쓰지 않는 사람의 컴퓨터에서 셸을 띄우지 않게)
  let readyP = null;
  const ensureReady = () => readyP || (readyP = Promise.resolve(env0.shellEnv || (env0.run ? {} : loginShellEnv(env.platform))).then((sh) => {
    if (sh.PATH) env.pathEnv = [sh.PATH, env.pathEnv].filter(Boolean).join(path.delimiter);
    for (const k of ENV_KEYS) if (!env.vars[k] && sh[k]) env.vars[k] = sh[k];
  }).catch(() => {}));
  const run = env.run || ((cmd, args) => runCommand(env, cmd, args));
  const bearer = (o) => `Bearer ${o.token}`;
  const custom = (id) => { try { return (env.custom() || {})[id] || ''; } catch { return ''; } };
  // 앱마다 기본 설정 폴더 — 환경 변수가 있으면 그것(CODEX_HOME · GEMINI_CLI_HOME · HERMES_HOME)
  const dirs = {
    codex: () => env.vars.CODEX_HOME || path.join(env.home, '.codex'),
    gemini: () => path.join(env.vars.GEMINI_CLI_HOME || env.home, '.gemini'),
    hermes: () => env.vars.HERMES_HOME || path.join(env.home, '.hermes'),
    claudeJson: () => path.join(env.vars.CLAUDE_CONFIG_DIR || env.home, '.claude.json'),
  };
  // 직접 고른 폴더가 있으면 그 안의 파일 하나, 없으면 기본 찾기
  const fileIn = (id, name, auto) => { const c = custom(id); return c ? (isDir(c) ? [path.join(c, name)] : []) : auto(); };

  // 파일로 넣는 앱: files() 넣을 파일들 · entry(o) 넣을 값 · edit(글, o) 새 글 · has(글) · same(글, o) 지금 값과 같나
  const jsonApp = (entry) => ({
    entry,
    edit: (t, o) => setJsonServer(t, entry(o)),
    has: hasJsonServer,
    same: (t, o) => { try { return JSON.stringify(JSON.parse(String(t).replace(/^\uFEFF/, '')).mcpServers[NAME]) === JSON.stringify(entry(o)); } catch { return false; } },
  });
  const FILE = {
    claude_desktop: {
      label: T('Claude 데스크톱'), next: T('Claude 데스크톱을 완전히 끄고 다시 켜세요'), fileName: 'claude_desktop_config.json',
      files: () => fileIn('claude_desktop', 'claude_desktop_config.json', () => claudeDesktopFiles(env)),
      ...jsonApp((o) => ({ command: o.exe, args: [...(o.exeArgs || []), '--mcp-stdio'] })),
    },
    antigravity: {
      label: 'Antigravity', next: T('Antigravity의 MCP Servers 목록에서 새로고침하세요'), fileName: 'mcp_config.json',
      files: () => fileIn('antigravity', 'mcp_config.json', () => (isDir(path.join(env.home, '.gemini')) ? [path.join(env.home, '.gemini', 'config', 'mcp_config.json')] : [])),
      ...jsonApp((o) => ({ serverUrl: o.url, headers: { Authorization: bearer(o) } })),
    },
    gemini_cli: {
      label: 'Gemini CLI', next: T('Gemini CLI를 다시 켜고 /mcp 로 확인하세요'), fileName: 'settings.json',
      // ~/.gemini는 Antigravity도 쓰므로, Gemini CLI가 있다고 볼 때만(설정 파일이 있거나 명령이 보이면)
      files: () => fileIn('gemini_cli', 'settings.json', () => {
        const f = path.join(dirs.gemini(), 'settings.json');
        return fs.existsSync(f) || findCommand(env, 'gemini') ? [f] : [];
      }),
      // httpUrl: 새 판은 url + type:'http'도 받지만, 옛 판까지 되는 쪽(공식 문서 2026-12-18 확인 — httpUrl은 '옛 이름'으로 계속 받음)
      ...jsonApp((o) => ({ httpUrl: o.url, headers: { Authorization: bearer(o) } })),
    },
    codex: {
      label: T('ChatGPT 데스크톱 · Codex'), next: T('ChatGPT 데스크톱(또는 Codex)을 다시 켜세요'), fileName: 'config.toml',
      files: () => fileIn('codex', 'config.toml', () => (isDir(dirs.codex()) ? [path.join(dirs.codex(), 'config.toml')] : [])),
      edit: (t, o) => setTomlTable(t, `[mcp_servers.${NAME_U}]\nurl = "${o.url}"\nhttp_headers = { "Authorization" = "${bearer(o)}" }\n`),
      has: hasTomlTable,
      same: (t, o) => hasTomlTable(t) && String(t).includes(`url = "${o.url}"`) && String(t).includes(`"${bearer(o)}"`),
    },
    hermes: {
      label: 'Hermes Agent', next: T('Hermes에서 /reload-mcp 를 입력하세요'), fileName: 'config.yaml',
      files: () => fileIn('hermes', 'config.yaml', () => (isDir(dirs.hermes()) ? [path.join(dirs.hermes(), 'config.yaml')] : [])),
      edit: (t, o) => setYamlServer(t, [`url: "${o.url}"`, 'headers:', `  Authorization: "${bearer(o)}"`]),
      has: hasYamlServer,
      same: (t, o) => hasYamlServer(t) && String(t).includes(`url: "${o.url}"`) && String(t).includes(`"${bearer(o)}"`),
    },
  };

  // 명령으로 넣는 앱 — 같은 이름이 있으면 add가 실패하므로 먼저 remove(없어서 실패해도 괜찮음)
  const claudeEntry = () => { try { return JSON.parse(readText(dirs.claudeJson()) || '{}').mcpServers?.[NAME] || null; } catch { return null; } };
  const CLI = {
    claude_code: {
      label: 'Claude Code', cmd: 'claude', next: T('Claude Code에서 /mcp 로 확인하세요'),
      remove: () => ['mcp', 'remove', NAME, '--scope', 'user'],
      add: (o) => ['mcp', 'add', '--transport', 'http', '--scope', 'user', NAME, o.url, '--header', `Authorization: ${bearer(o)}`],
      // 상태: Claude Code의 사용자 설정(~/.claude.json, CLAUDE_CONFIG_DIR이 있으면 그 안)을 읽기만 함
      has: () => (fs.existsSync(dirs.claudeJson()) ? !!claudeEntry() : false),
      same: (o) => { const e = claudeEntry(); return !!e && e.url === o.url && JSON.stringify(e.headers || {}).includes(bearer(o)); },
    },
    openclaw: {
      label: 'OpenClaw', cmd: 'openclaw', next: T('openclaw mcp doctor ai-hub --probe 로 확인하세요'),
      remove: () => ['mcp', 'remove', NAME],
      add: (o) => ['mcp', 'add', NAME, '--url', o.url, '--transport', 'streamable-http', '--header', `Authorization: ${bearer(o)}`],
      has: () => null,   // 설정 자리가 판마다 달라 확인하지 않음
      same: () => true,  // 모르므로 '저절로 고치기'에서 건드리지 않음
    },
  };
  const cliExe = (id) => { const c = custom(id); return c ? (isFile(c) ? c : null) : findCommand(env, CLI[id].cmd); };
  const fail = (msg) => ({ ok: false, found: true, files: [], backups: [], next: '', msg });

  async function register(id, o) {
    await ensureReady();
    if (FILE[id]) {
      const t = FILE[id];
      const files = t.files();
      if (!files.length) return { ...fail(T('{0}: 이 컴퓨터에서 찾지 못했어요 — 다른 곳에 설치했으면 \'직접 고르기\'로 설정 폴더를 골라 주세요', [t.label])), found: false };
      const done = [], backups = [];
      for (const f of files) {
        let next;
        try { next = t.edit(readText(f) || '', o); } catch { return { ...fail(T('설정 파일을 읽지 못해서 손대지 않았어요 — {0}', [f])), files: done, backups }; }
        try { const w = writeSafely(f, next); done.push(f); if (w.backup) backups.push(w.backup); } catch {
          return { ...fail(T('설정 파일에 쓰지 못했어요 — {0}', [f])), files: done, backups };
        }
      }
      return { ok: true, found: true, files: done, backups, next: t.next, msg: T('등록했어요. {0}', [t.next]) };
    }
    if (CLI[id]) {
      const c = CLI[id];
      const exe = cliExe(id);
      if (!exe) return { ...fail(T('\'{0}\' 명령을 찾지 못했어요 — 다른 곳에 설치했으면 \'직접 고르기\'로 실행 파일을 골라 주세요', [c.cmd])), found: false };
      await run(exe, c.remove());
      const r = await run(exe, c.add(o));
      if (r.code !== 0) {
        console.warn('[MCP] 바로 등록 실패', id, r.code);   // 안전: 인자 · 출력(토큰이 섞일 수 있음)은 남기지 않음
        return fail(T('{0}: 등록하지 못했어요 — \'연결 방법 복사\'로 넣어 보세요', [c.label]));
      }
      return { ok: true, found: true, files: [], backups: [], next: c.next, msg: T('등록했어요. {0}', [c.next]) };
    }
    return { ...fail(T('이 앱은 바로 등록할 수 없어요')), found: false };
  }

  /** 지금 등록돼 있나 — { registered: true | false | null(모름), found: 앱 자리를 찾았나, where: [경로], custom: 직접 고른 자리 } */
  function status(id) {
    const c = custom(id);
    if (FILE[id]) {
      const files = FILE[id].files();
      const hits = files.filter((f) => FILE[id].has(readText(f)));
      return { registered: hits.length > 0, found: files.length > 0, where: hits, custom: c };
    }
    if (CLI[id]) return { registered: CLI[id].has(), found: !!cliExe(id), where: [], custom: c };
    return { registered: null, found: false, where: [], custom: '' };
  }

  /** 등록은 돼 있는데 지금 값(허브 실행 파일 자리 · 주소 · 토큰)과 다른가 — 허브를 옮겼거나 포트가 바뀐 경우 */
  function stale(id, o) {
    if (FILE[id]) {
      return FILE[id].files().some((f) => { const t = readText(f); return FILE[id].has(t) && !FILE[id].same(t, o); });
    }
    if (CLI[id]) return CLI[id].has() === true && !CLI[id].same(o);
    return false;
  }

  /** '직접 고르기'로 고를 것 — 'dir'(설정 폴더) | 'file'(실행 파일) | null, 그리고 찾을 이름 */
  const pickKind = (id) => (FILE[id] ? { kind: 'dir', name: FILE[id].fileName } : CLI[id] ? { kind: 'file', name: CLI[id].cmd } : null);
  /** 바로 등록을 지원하는 앱 id */
  const supported = () => [...Object.keys(FILE), ...Object.keys(CLI)];
  /** 토큰이 글에 들어가는(http) 앱 — 토큰을 바꾸면 다시 등록해야 함 */
  const usesToken = (id) => id !== 'claude_desktop' && supported().includes(id);

  return { get ready() { return ensureReady(); }, register, status, stale, pickKind, supported, usesToken };
}

module.exports = {
  createRegistrar, setJsonServer, hasJsonServer, setTomlTable, hasTomlTable, setYamlServer, hasYamlServer,
  claudeDesktopFiles, findCommand, commandDirs, loginShellEnv, writeSafely, BACKUP_SUFFIX, NAME, NAME_U, ENV_KEYS,
};
