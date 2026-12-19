'use strict';
/**
 * mcp-register.test.js — 설정 › AI 연결(MCP)의 '바로 등록'(src/mcp-register.js, 12-18) 시험
 *   ① 글 고치기: JSON(mcpServers) · TOML([mcp_servers.ai_hub]) · YAML(mcp_servers: ai_hub) — 다른 내용은 그대로, 다시 넣으면 바꿔 끼움, 깨진 글은 throw
 *   ② 파일로 넣는 앱: 가짜 집 폴더에서 Claude 데스크톱(윈도우 Claude-Data · 스토어판 빈 껍데기 · 맥) · Codex · Antigravity · Gemini CLI · Hermes
 *      — 앱이 없으면 폴더를 만들지 않음 · 처음 한 번만 원본 백업 · 깨진 파일은 손대지 않음 · 상태(registered)
 *   ③ 명령으로 넣는 앱: Claude Code · OpenClaw — remove 뒤 add, 실패 · 명령 없음
 *   ③-2 다른 자리: 환경 변수로 옮긴 설정 폴더 · 흔한 설치 자리 · 로그인 셸 PATH · 직접 고르기 · 저절로 고치기(stale)
 *   ④ mcp-host: 토큰을 새로 만들면 '바로 등록'해 둔 http 앱만 다시 넣음 · 직접 고른 자리 저장 · 서버를 열 때 저절로 고치기
 * 돌리기: node test/mcp-register.test.js
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const R = require('../src/mcp-register');
const { createMcpHost } = require('../src/mcp-host');

const tests = [];
const ok = (name, fn) => tests.push([name, fn]);
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-reg-'));
const O = { exe: 'C:\\Users\\k\\AppData\\Local\\Programs\\AI 허브\\AIHub.exe', exeArgs: [], url: 'http://127.0.0.1:39517/mcp', token: 'tok_ABC-123_xyz' };
const write = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t, 'utf8'); };
const read = (f) => fs.readFileSync(f, 'utf8');

// ── ① 글 고치기 ────────────────────────────────────────────────
ok('JSON: 빈 글 · 다른 서버 보존 · 다시 넣으면 바꿈 · 깨진 글은 throw · BOM', () => {
  const a = JSON.parse(R.setJsonServer('', { command: 'x' }));
  assert.deepStrictEqual(a, { mcpServers: { 'ai-hub': { command: 'x' } } });
  const src = '\uFEFF{"preferences":{"a":1},"mcpServers":{"other":{"command":"o"},"ai-hub":{"command":"old"}}}';
  const b = JSON.parse(R.setJsonServer(src, { command: 'new' }));
  assert.deepStrictEqual(b.preferences, { a: 1 });
  assert.deepStrictEqual(b.mcpServers.other, { command: 'o' });
  assert.deepStrictEqual(b.mcpServers['ai-hub'], { command: 'new' });
  assert.throws(() => R.setJsonServer('{ "a": ', {}));
  assert.throws(() => R.setJsonServer('{"mcpServers":[]}', {}));
  assert.strictEqual(R.hasJsonServer(JSON.stringify(b)), true);
  assert.strictEqual(R.hasJsonServer('{"mcpServers":{}}'), false);
  assert.strictEqual(R.hasJsonServer('{ broken'), null);
});

ok('TOML: 허브 표(아래 표 포함)만 바꿔 끼움 · 다른 표 보존', () => {
  const src = [
    'model = "gpt-5"', '', '[mcp_servers.other]', 'url = "http://o"', '',
    '[mcp_servers.ai_hub]', 'url = "http://old"', '', '[mcp_servers.ai_hub.env]', 'X = "1"', '',
    '[profiles.fast]', 'model = "mini"', '',
  ].join('\n');
  const out = R.setTomlTable(src, '[mcp_servers.ai_hub]\nurl = "http://new"\n');
  assert.ok(out.includes('model = "gpt-5"') && out.includes('[mcp_servers.other]') && out.includes('[profiles.fast]') && out.includes('model = "mini"'));
  assert.ok(!out.includes('http://old') && !out.includes('ai_hub.env') && !out.includes('X = "1"'));
  assert.strictEqual(out.match(/\[mcp_servers\.ai_hub\]/g).length, 1);
  assert.ok(out.endsWith('[mcp_servers.ai_hub]\nurl = "http://new"\n'));
  assert.strictEqual(R.setTomlTable('', '[mcp_servers.ai_hub]\nurl = "u"\n'), '[mcp_servers.ai_hub]\nurl = "u"\n');
  assert.ok(R.hasTomlTable('[mcp_servers."ai_hub"]\nurl="u"'));
  assert.ok(!R.hasTomlTable('[mcp_servers.ai_hub_two]'));
});

ok('YAML: 없으면 붙임 · 있으면 ai_hub만 바꿈 · 들여쓰기 따름 · 한 줄 꼴은 throw', () => {
  const E = ['url: "u"', 'headers:', '  Authorization: "Bearer t"'];
  const a = R.setYamlServer('model: x\n', E);
  assert.strictEqual(a, 'model: x\n\nmcp_servers:\n  ai_hub:\n    url: "u"\n    headers:\n      Authorization: "Bearer t"\n');
  const src = 'model: x\nmcp_servers:\n    other:\n        url: "o"\n    ai_hub:\n        url: "old"\n        headers:\n            Authorization: "Bearer old"\nskills:\n  - a\n';
  const b = R.setYamlServer(src, E);
  assert.ok(b.includes('    other:\n        url: "o"') && b.includes('skills:\n  - a') && b.startsWith('model: x\n'));
  assert.ok(!b.includes('old'));
  assert.ok(b.includes('mcp_servers:\n    ai_hub:\n      url: "u"'));
  assert.strictEqual(b.match(/ai_hub:/g).length, 1);
  assert.throws(() => R.setYamlServer('mcp_servers: {}\n', E));
  assert.ok(R.hasYamlServer(b) && !R.hasYamlServer('mcp_servers:\n  other:\n    url: o\n'));
});

// ── ② 파일로 넣는 앱 ───────────────────────────────────────────
function winEnv(home) {
  return { platform: 'win32', home, appData: path.join(home, 'AppData', 'Roaming'), localAppData: path.join(home, 'AppData', 'Local'), pathEnv: '', vars: {}, shellEnv: {} };
}

ok('Claude 데스크톱(윈도우): Claude-Data의 파일을 고르고, 스토어판 빈 껍데기는 건너뜀 · 백업은 처음 한 번', async () => {
  const home = tmp();
  try {
    const env = winEnv(home);
    const real = path.join(env.localAppData, 'Claude-Data', 'anthropicpbc.claude_x', 'claude_desktop_config.json');
    write(real, JSON.stringify({ preferences: { sidebarMode: 'chat' }, mcpServers: { laptop: { command: 'l' } } }));
    write(path.join(env.localAppData, 'Packages', 'AnthropicPBC.Claude_x', 'LocalCache', 'Roaming', 'Claude', '.user-data-left.anthropicpbc.claude_x'), '');
    write(path.join(env.appData, 'Claude', '.user-data-left.anthropicpbc.claude_x'), '');
    assert.deepStrictEqual(R.claudeDesktopFiles(env), [real]);
    const reg = R.createRegistrar(env);
    assert.strictEqual(reg.status('claude_desktop').registered, false);
    const r = await reg.register('claude_desktop', O);
    assert.ok(r.ok, r.msg); assert.deepStrictEqual(r.files, [real]);
    const j = JSON.parse(read(real));
    assert.deepStrictEqual(j.mcpServers['ai-hub'], { command: O.exe, args: ['--mcp-stdio'] });
    assert.deepStrictEqual(j.mcpServers.laptop, { command: 'l' });
    assert.deepStrictEqual(j.preferences, { sidebarMode: 'chat' });
    assert.ok(!read(real).includes(O.token));   // stdio — 토큰이 들어가지 않음
    const bak = real + R.BACKUP_SUFFIX;
    assert.ok(!read(bak).includes('ai-hub'));   // 원본
    await reg.register('claude_desktop', { ...O, exe: 'D:\\other.exe' });
    assert.ok(!read(bak).includes('ai-hub'));   // 두 번째에도 원본 그대로
    assert.strictEqual(JSON.parse(read(real)).mcpServers['ai-hub'].command, 'D:\\other.exe');
    assert.deepStrictEqual(reg.status('claude_desktop'), { registered: true, found: true, where: [real], custom: '' });
    assert.ok(!fs.readdirSync(path.dirname(real)).some((n) => n.endsWith('.aihub-tmp')));
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});

ok('Claude 데스크톱: 파일이 없으면 살아 있는 폴더에 새로 만들고, 앱 폴더가 없으면 찾지 못함(폴더를 만들지 않음)', async () => {
  const home = tmp();
  try {
    const env = winEnv(home);
    const reg = R.createRegistrar(env);
    const none = await reg.register('claude_desktop', O);
    assert.ok(!none.ok && /찾지 못했어요/.test(none.msg));
    assert.ok(!fs.existsSync(path.join(env.appData, 'Claude')));
    fs.mkdirSync(path.join(env.appData, 'Claude'), { recursive: true });
    const r = await reg.register('claude_desktop', O);
    assert.ok(r.ok && r.backups.length === 0);
    assert.ok(R.hasJsonServer(read(path.join(env.appData, 'Claude', 'claude_desktop_config.json'))));
    // 맥 자리
    const mac = { platform: 'darwin', home, appData: '', localAppData: '', pathEnv: '', vars: {}, shellEnv: {} };
    fs.mkdirSync(path.join(home, 'Library', 'Application Support', 'Claude'), { recursive: true });
    assert.deepStrictEqual(R.claudeDesktopFiles(mac), [path.join(home, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json')]);
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});

ok('깨진 설정 파일은 손대지 않음', async () => {
  const home = tmp();
  try {
    const env = winEnv(home);
    const f = path.join(env.appData, 'Claude', 'claude_desktop_config.json');
    write(f, '{ "mcpServers": { ');
    const r = await R.createRegistrar(env).register('claude_desktop', O);
    assert.ok(!r.ok && /손대지 않았어요/.test(r.msg));
    assert.strictEqual(read(f), '{ "mcpServers": { ');
    assert.ok(!fs.existsSync(f + R.BACKUP_SUFFIX));
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});

ok('Codex · Antigravity · Gemini CLI · Hermes: 앱이 있을 때만, 토큰 · 주소가 들어감', async () => {
  const home = tmp();
  try {
    const env = { ...winEnv(home), platform: 'linux' };
    const reg = R.createRegistrar(env);
    for (const id of ['codex', 'antigravity', 'gemini_cli', 'hermes']) {
      const r = await reg.register(id, O);
      assert.ok(!r.ok && /찾지 못했어요/.test(r.msg), id);
    }
    assert.ok(!fs.existsSync(path.join(home, '.codex')) && !fs.existsSync(path.join(home, '.gemini')) && !fs.existsSync(path.join(home, '.hermes')));
    write(path.join(home, '.codex', 'config.toml'), 'model = "gpt-5"\n');
    fs.mkdirSync(path.join(home, '.gemini'));
    write(path.join(home, '.hermes', 'config.yaml'), 'model: x\n');
    for (const id of ['codex', 'antigravity', 'hermes']) { const r = await reg.register(id, O); assert.ok(r.ok, `${id} ${r.msg}`); }
    // Gemini CLI: ~/.gemini는 Antigravity도 쓰므로 settings.json이나 명령이 없으면 찾지 못함
    assert.ok(!(await reg.register('gemini_cli', O)).ok);
    write(path.join(home, '.gemini', 'settings.json'), '{"theme":"dark"}');
    assert.ok((await reg.register('gemini_cli', O)).ok);
    const toml = read(path.join(home, '.codex', 'config.toml'));
    assert.ok(toml.startsWith('model = "gpt-5"\n') && toml.includes(`url = "${O.url}"`) && toml.includes(`"Bearer ${O.token}"`));
    const ag = JSON.parse(read(path.join(home, '.gemini', 'config', 'mcp_config.json')));
    assert.deepStrictEqual(ag.mcpServers['ai-hub'], { serverUrl: O.url, headers: { Authorization: `Bearer ${O.token}` } });
    const gm = JSON.parse(read(path.join(home, '.gemini', 'settings.json')));
    assert.strictEqual(gm.theme, 'dark'); assert.strictEqual(gm.mcpServers['ai-hub'].httpUrl, O.url);
    assert.ok(read(path.join(home, '.hermes', 'config.yaml')).includes(`  ai_hub:\n    url: "${O.url}"`));
    for (const id of ['codex', 'antigravity', 'gemini_cli', 'hermes']) assert.strictEqual(reg.status(id).registered, true, id);
    assert.strictEqual(reg.status('web').registered, null);
    assert.ok(!(await reg.register('web', O)).ok);
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});

// ── ③ 명령으로 넣는 앱 ─────────────────────────────────────────
ok('Claude Code · OpenClaw: 명령을 찾아 remove 뒤 add · 실패 · 명령 없음', async () => {
  const home = tmp();
  try {
    const bin = path.join(home, 'bin');
    write(path.join(bin, 'claude'), '#!/bin/sh\n');
    const calls = [];
    let addCode = 0;
    const env = { platform: 'linux', home, appData: '', localAppData: '', pathEnv: bin, vars: {}, run: async (cmd, args) => { calls.push([cmd, args]); return { code: args[1] === 'add' ? addCode : 1, out: '', err: '' }; } };
    const reg = R.createRegistrar(env);
    const r = await reg.register('claude_code', O);
    assert.ok(r.ok, r.msg);
    assert.strictEqual(calls.length, 2);
    assert.deepStrictEqual(calls[0], [path.join(bin, 'claude'), ['mcp', 'remove', 'ai-hub', '--scope', 'user']]);
    assert.deepStrictEqual(calls[1][1], ['mcp', 'add', '--transport', 'http', '--scope', 'user', 'ai-hub', O.url, '--header', `Authorization: Bearer ${O.token}`]);
    addCode = 1;
    const f = await reg.register('claude_code', O);
    assert.ok(!f.ok && !f.msg.includes(O.token));
    const n = await reg.register('openclaw', O);
    assert.ok(!n.ok && /openclaw/.test(n.msg));
    // 상태: ~/.claude.json을 읽기만
    assert.strictEqual(reg.status('claude_code').registered, false);
    write(path.join(home, '.claude.json'), JSON.stringify({ mcpServers: { 'ai-hub': { type: 'http' } } }));
    assert.strictEqual(reg.status('claude_code').registered, true);
    assert.strictEqual(reg.status('openclaw').registered, null);
    assert.ok(reg.usesToken('codex') && !reg.usesToken('claude_desktop') && !reg.usesToken('web'));
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});

// ── ③-2 다른 자리에 설치 ───────────────────────────────────────
ok('환경 변수로 옮긴 설정 폴더(CODEX_HOME · GEMINI_CLI_HOME · HERMES_HOME · CLAUDE_CONFIG_DIR)를 따름', async () => {
  const home = tmp();
  try {
    const alt = path.join(home, 'alt');
    const vars = { CODEX_HOME: path.join(alt, 'codex'), GEMINI_CLI_HOME: path.join(alt, 'g'), HERMES_HOME: path.join(alt, 'hermes'), CLAUDE_CONFIG_DIR: path.join(alt, 'cc') };
    write(path.join(vars.CODEX_HOME, 'config.toml'), '');
    write(path.join(vars.GEMINI_CLI_HOME, '.gemini', 'settings.json'), '{}');
    fs.mkdirSync(vars.HERMES_HOME, { recursive: true });
    write(path.join(vars.CLAUDE_CONFIG_DIR, '.claude.json'), JSON.stringify({ mcpServers: { 'ai-hub': { url: O.url, headers: { Authorization: `Bearer ${O.token}` } } } }));
    const reg = R.createRegistrar({ platform: 'linux', home, appData: '', localAppData: '', pathEnv: '', vars, shellEnv: {} });
    for (const id of ['codex', 'gemini_cli', 'hermes']) assert.ok((await reg.register(id, O)).ok, id);
    assert.ok(read(path.join(vars.CODEX_HOME, 'config.toml')).includes('[mcp_servers.ai_hub]'));
    assert.ok(R.hasJsonServer(read(path.join(vars.GEMINI_CLI_HOME, '.gemini', 'settings.json'))));
    assert.ok(R.hasYamlServer(read(path.join(vars.HERMES_HOME, 'config.yaml'))));
    assert.ok(!fs.existsSync(path.join(home, '.codex')) && !fs.existsSync(path.join(home, '.hermes')));
    assert.strictEqual(reg.status('claude_code').registered, true);   // CLAUDE_CONFIG_DIR 안의 .claude.json
    // 로그인 셸 값은 비어 있는 변수만 채움
    const r2 = R.createRegistrar({ platform: 'linux', home, appData: '', localAppData: '', pathEnv: '/a', vars: { CODEX_HOME: vars.CODEX_HOME }, shellEnv: { PATH: '/sh/bin', CODEX_HOME: '/nope', HERMES_HOME: vars.HERMES_HOME } });
    await r2.ready;
    assert.strictEqual(r2.status('codex').registered, true);
    assert.strictEqual(r2.status('hermes').registered, true);
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});

ok("명령 찾기: 흔한 설치 자리(nvm 새 판 먼저 · homebrew · scoop …) · 로그인 셸 PATH", async () => {
  const home = tmp();
  try {
    write(path.join(home, '.nvm', 'versions', 'node', 'v18.1.0', 'bin', 'gemini'), '');
    write(path.join(home, '.nvm', 'versions', 'node', 'v22.3.0', 'bin', 'gemini'), '');
    const env = { platform: 'linux', home, appData: '', localAppData: '', pathEnv: '', vars: {} };
    assert.strictEqual(R.findCommand(env, 'gemini'), path.join(home, '.nvm', 'versions', 'node', 'v22.3.0', 'bin', 'gemini'));
    const w = { platform: 'win32', home, appData: path.join(home, 'r'), localAppData: path.join(home, 'l'), pathEnv: '', vars: {} };
    write(path.join(home, 'scoop', 'shims', 'claude.cmd'), '');
    assert.strictEqual(R.findCommand(w, 'claude'), path.join(home, 'scoop', 'shims', 'claude.cmd'));
    // 로그인 셸에서 PATH 받기 — 셸 인사말이 섞여도 표시 사이만 읽음
    const fake = path.join(home, 'fakesh');
    write(fake, '#!/bin/sh\necho "welcome banner"\nexport PATH="/from/shell:$PATH"; export HERMES_HOME=/h/x\nshift; eval "$1"\n');
    fs.chmodSync(fake, 0o755);
    const old = process.env.SHELL; process.env.SHELL = fake;
    try {
      const e = await R.loginShellEnv('linux');
      assert.ok(e.PATH.startsWith('/from/shell'), e.PATH);
      assert.strictEqual(e.HERMES_HOME, '/h/x');
      assert.ok(!('CODEX_HOME' in e));
    } finally { process.env.SHELL = old; }
    assert.deepStrictEqual(await R.loginShellEnv('win32'), {});
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});

ok("직접 고르기: 고른 설정 폴더 · 실행 파일을 씀(없는 자리면 찾지 못함)", async () => {
  const home = tmp();
  try {
    const custom = {};
    const calls = [];
    const env = { platform: 'win32', home, appData: path.join(home, 'r'), localAppData: path.join(home, 'l'), pathEnv: '', vars: {}, custom: () => custom,
      run: async (cmd, args) => { calls.push(cmd); return { code: 0, out: '', err: '' }; } };
    const reg = R.createRegistrar(env);
    assert.strictEqual(reg.status('claude_desktop').found, false);
    const odd = path.join(home, 'D', 'MyClaude');
    fs.mkdirSync(odd, { recursive: true });
    custom.claude_desktop = odd;
    assert.ok((await reg.register('claude_desktop', O)).ok);
    assert.ok(R.hasJsonServer(read(path.join(odd, 'claude_desktop_config.json'))));
    assert.deepStrictEqual(reg.status('claude_desktop'), { registered: true, found: true, where: [path.join(odd, 'claude_desktop_config.json')], custom: odd });
    custom.codex = path.join(home, 'nope');
    assert.strictEqual((await reg.register('codex', O)).found, false);
    const exe = path.join(home, 'tools', 'claude-x.exe'); write(exe, '');
    custom.claude_code = exe;
    assert.ok((await reg.register('claude_code', O)).ok);
    assert.deepStrictEqual(calls, [exe, exe]);
    assert.deepStrictEqual(reg.pickKind('codex'), { kind: 'dir', name: 'config.toml' });
    assert.deepStrictEqual(reg.pickKind('openclaw'), { kind: 'file', name: 'openclaw' });
    assert.strictEqual(reg.pickKind('web'), null);
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});

ok('저절로 고치기: 허브 실행 파일 자리 · 주소 · 토큰이 달라졌는지(stale)', async () => {
  const home = tmp();
  try {
    const env = { ...winEnv(home) };
    fs.mkdirSync(path.join(env.appData, 'Claude'), { recursive: true });
    write(path.join(home, '.codex', 'config.toml'), '');
    const reg = R.createRegistrar(env);
    await reg.register('claude_desktop', O); await reg.register('codex', O);
    assert.ok(!reg.stale('claude_desktop', O) && !reg.stale('codex', O));
    assert.ok(reg.stale('claude_desktop', { ...O, exe: 'E:\\AI 허브\\AIHub.exe' }));   // 허브를 옮김
    assert.ok(!reg.stale('codex', { ...O, exe: 'E:\\AI 허브\\AIHub.exe' }));            // http 앱은 실행 파일과 상관없음
    assert.ok(reg.stale('codex', { ...O, url: 'http://127.0.0.1:39518/mcp' }));         // 포트가 바뀜
    assert.ok(reg.stale('codex', { ...O, token: 'other' }));
    assert.ok(!reg.stale('hermes', O));   // 등록 안 된 앱은 건드리지 않음
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});

// ── ④ mcp-host ────────────────────────────────────────────────
ok("mcp-host: 꺼져 있으면 등록 안 함 · 토큰을 바꾸면 '바로 등록'해 둔 http 앱만 다시 넣음", async () => {
  const dir = tmp();
  const store = { settings: { mcpOn: false, mcpTitles: true, mcpPort: 0 } };
  const done = [];
  const registrar = {
    register: async (id, o) => { done.push([id, o.token]); return { ok: true, files: [], backups: [], next: '', msg: '' }; },
    status: (id) => ({ registered: id === 'codex' || id === 'claude_desktop', where: [] }),
    supported: () => ['claude_desktop', 'codex', 'claude_code'],
    usesToken: (id) => id !== 'claude_desktop',
    pickKind: () => ({ kind: 'dir', name: 'x' }),
    stale: () => false,
    ready: Promise.resolve(),
  };
  const host = createMcpHost({ dir, store, getState: () => ({ accounts: [] }), refresh: async () => {}, exe: { path: 'x', args: [] }, version: 't', registrar });
  try {
    const off = await host.register('codex');
    assert.ok(!off.ok && done.length === 0);
    store.settings.mcpOn = true; await host.sync();
    assert.ok((await host.register('codex')).ok);
    assert.deepStrictEqual(await host.regStatus('codex'), { registered: true, where: [], can: true, pick: { kind: 'dir', name: 'x' } });
    assert.strictEqual((await host.regStatus('web')).can, false);
    assert.strictEqual((await host.setCustomPath('codex', '/x/y')).can, true);
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(dir, 'mcp-paths.json'), 'utf8')), { codex: '/x/y' });
    await host.setCustomPath('codex', '');
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(dir, 'mcp-paths.json'), 'utf8')), {});
    done.length = 0;
    const i = await host.rotate();
    assert.deepStrictEqual(done.map((d) => d[0]), ['codex']);   // Claude 데스크톱(stdio)은 다시 넣지 않음 · 등록 안 된 Claude Code도
    assert.ok(i.redone.length === 1 && i.running);
    assert.ok(!JSON.stringify(i).includes(done[0][1]));   // 결과에 토큰 없음
  } finally { await host.stop().catch(() => {}); fs.rmSync(dir, { recursive: true, force: true }); }
});

ok('mcp-host autoFix: 서버를 열 때 값이 달라진 앱만 다시 넣음 · autoFix가 꺼져 있으면 안 함', async () => {
  for (const autoFix of [true, false]) {
    const dir = tmp();
    const store = { settings: { mcpOn: true, mcpTitles: true, mcpPort: 0 } };
    const done = [];
    const registrar = {
      register: async (id) => { done.push(id); return { ok: true }; },
      status: () => ({ registered: true, where: [] }), supported: () => ['claude_desktop', 'codex'], usesToken: () => true,
      pickKind: () => null, ready: Promise.resolve(), stale: (id) => id === 'claude_desktop',
    };
    const host = createMcpHost({ dir, store, getState: () => ({ accounts: [] }), refresh: async () => {}, exe: { path: 'x', args: [] }, version: 't', registrar, autoFix });
    try {
      await host.sync();
      await new Promise((r) => setTimeout(r, 50));
      assert.deepStrictEqual(done, autoFix ? ['claude_desktop'] : [], `autoFix=${autoFix}`);
    } finally { await host.stop().catch(() => {}); fs.rmSync(dir, { recursive: true, force: true }); }
  }
});

(async () => {
  let n = 0;
  for (const [name, fn] of tests) {
    try { await fn(); n += 1; console.log(`  통과: ${name}`); } catch (e) { console.error(`  실패: ${name}\n`, e); process.exit(1); }
  }
  console.log(`mcp-register.test.js: ${n}개 통과`);
})();
