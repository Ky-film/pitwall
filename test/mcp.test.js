'use strict';
/**
 * mcp.test.js — MCP 연결(src/mcp-*.js, 12-16)의 시험
 *   ① 규격 왕복: 옛 판(initialize → tools/list → tools/call 여섯) · 요즘 판(server/discover · _meta) · 모르는 판
 *   ② 비밀이 새지 않음: 가짜 비밀(쿠키 · 토큰 · API 키 · 연결 코드 · 게이트웨이 주소 · 이메일 · 결제 수단)을 심은 상태에서
 *      모든 도구 결과에 그 글이 없음 + '세션 제목 내보내기'를 끄면 제목 · 프롬프트가 없음
 *   ③ 로컬 HTTP: 토큰 없음/틀림 401 · Host/Origin 403 · GET 405 · 머리 불일치 400 · 알림 202 · 포트가 쓰이면 다음 포트
 *   ④ stdio 다리: 켜진 허브로 전달 · 허브 꺼짐 · MCP 꺼짐 · 토큰을 새로 만들어도 다시 읽음
 *   ⑤ 큰 상태(계정 12 · 세션 300): 결과 크기 상한 · 쪽 나눔으로 전부 돎
 *   ⑥ main 쪽 손잡이(mcp-host): 켜기/끄기 · 연결 글(클라이언트 여덟) · 토큰 새로 만들기
 * 돌리기: node test/mcp.test.js
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { PassThrough } = require('stream');

process.env.CU_SIM_MIX = '1';   // feed-sim: 서비스가 섞인 판(Claude 둘 · ChatGPT · Antigravity · Claude 맥스 · Gemini)
const { createFeedSim } = require('./feed-sim');
const { callTool, TOOLS, TOOL_NAMES, clean, MAX_CHARS } = require('../src/mcp-tools');
const { createCore, startHttp, readConfig, writeConfig, MODERN } = require('../src/mcp-server');
const bridge = require('../src/mcp-stdio');
const { createMcpHost } = require('../src/mcp-host');
const { CLIENTS } = require('../src/mcp-clients');

let n = 0;
const tests = [];
const ok = (name, fn) => tests.push([name, fn]);
const NOW = Date.now();
const MIN = 60000;

// ─────────────────────────────────────────────────────────────
// 가짜 상태 — feed-sim(MIX) + Higgsfield 칸 + OpenClaw 칸 + 심어 둔 비밀
// ─────────────────────────────────────────────────────────────
const SECRETS = ['SECRETCOOKIE', 'SECRETTOKEN', 'SECRETAPIKEY', 'SECRETWEBCODE', 'secret-gw', 'SECRETSTOREKEY', '@secret-mail.com', '@private.example', '4242', 'SECRETGWTOKEN', 'SECRETPAIR', 'sk-ant-'];
function fakeState({ titles = true } = {}) {
  const st = createFeedSim(NOW).state({ storeKey: 'SECRETSTOREKEY-abc', storeUrl: 'https://x.supabase.co', higgsShowModels: {}, mcpTitles: titles });
  const A = st.accounts;
  // 계정 이름이 이메일(개인 계정의 자동 이름) · 쿠키 · 토큰 같은 필드가 상태에 섞여 들어온 경우
  A[0].name = 'kim@secret-mail.com';
  A[0].orgName = "boss@secret-mail.com's Organization";
  A[0].cookie = 'sessionKey=SECRETCOOKIE-1';
  A[0].token = 'SECRETTOKEN-xyz';
  A[0].subscription.card = 'VISA •••• 4242';
  A[0].subscription.email = 'pay@secret-mail.com';
  A[0].api.key = 'sk-ant-SECRETAPIKEY-0123456789';
  A[0].api.grant.name = 'grant for kim@secret-mail.com';
  A[0].sessions[0].url = 'https://claude.ai/chat/abc?token=SECRETTOKEN';
  A[0].sessions[0].title = '메일 me@private.example 로 보내기';
  // 로그인 필요 + 오류 글에 주소 · 키가 섞인 계정
  A[1].status = 'error';
  A[1].error = 'fetch https://api.example.com/v1?key=SECRETAPIKEY failed: Bearer sk-ant-SECRETAPIKEYabcdefghijklmnopqrstuvwxyz0123';
  // OpenClaw 칸: 게이트웨이 주소 · 페어링 토큰
  A.push({ id: 'oc', name: 'macbook', status: 'ok', service: 'openclaw', gatewayUrl: 'https://secret-gw.tail1.ts.net/?t=SECRETGWTOKEN', pairToken: 'SECRETPAIR-1',
    usage: { costs: { today: { costText: 'US$1.20', tokens: '1.2M' } } },
    sessions: [{ id: 'oc:1', kind: 'openclaw', title: '자료조사', state: 'stopped', at: NOW - 3600000, atApprox: true, url: 'https://secret-gw.tail1.ts.net/chat', tail: '3.1M' }] });
  // Higgsfield 칸
  A.push({ id: 'h', name: 'someone', status: 'ok', service: 'higgsfield', planLabel: 'Lite',
    usage: { session: { state: 'ok', percent: 30, left: 840, total: 1200, renew: '2027년 12월 11일', renewAt: NOW + 2 * 86400000 }, week: { costText: 'US$1.20', credits: 60, gens: 4 }, creditUsd: 0.04,
      unlimited: { count: 2, saved: 'US$3.40', models: ['FLUX.2 Pro'] }, gen: { making: { video: 1, image: 0 }, limits: { video: 2, image: 4 }, free: { items: [{ name: 'Seedream 4.5', n: 29, kind: 'image' }] } } },
    sessions: [
      { id: 'hfg:g0', kind: 'higgsfield', gen: 'video', title: 'A lighthouse', state: 'running', at: NOW - 2 * MIN, detail: 'Kling 4.0 · 1080p · 5.0s', tail: '', prompt: 'A lighthouse in a storm, send to me@private.example', thumb: 'data:image/png;base64,SECRETTOKEN' },
      { id: 'hfg:g1', kind: 'higgsfield', gen: 'image', title: 'cat', state: 'stopped', at: NOW - 30 * MIN, detail: 'GPT Image 2.6 · 1k', tail: '−1', prompt: '정장 입은 치즈 고양이', took: 65000 },
    ] });
  // 숨긴 계정 — 어디에도 나오면 안 됨
  A.push({ id: 'hid', name: 'HIDDENACCOUNT', hidden: true, status: 'ok', service: 'claude', usage: { session: { state: 'ok', percent: 1, resetsAt: NOW + MIN } }, sessions: [{ id: 'x', title: 'HIDDENSESSION', state: 'running', at: NOW }] });
  Object.assign(st, {
    webCode: 'SECRETWEBCODE-9', phone: { ok: true, code: 'SECRETWEBCODE-9' }, appName: '경일 AI 허브',
    feed: { exhaust: { b: { kind: '5h', at: NOW + 40 * MIN, perHour: 22 } }, urgent: { id: 'b', reason: 'exhaust' } },
    higgs: { picks: { h: [{ name: 'Kling 4.0', c: 37.5, kind: 'video', rank: 0, q: '1080p', d: 5 }, { name: 'GPT Image 2.6', c: 1, kind: 'image', rank: 0, q: '1k' }, { name: 'Rare', c: 5, kind: 'video', rank: 30 }] } },
  });
  return st;
}
const ALL_CALLS = [
  ['list_accounts', {}], ['list_accounts', { service: 'claude' }],
  ['get_usage', {}], ['get_usage', { account_id: 'a' }],
  ['list_sessions', {}], ['list_sessions', { state: 'active' }], ['list_sessions', { service: 'openclaw' }], ['list_sessions', { since_hours: 1, limit: 5 }],
  ['recommend_account', {}], ['recommend_account', { service: 'claude', exclude_account_id: 'a' }],
  ['get_higgsfield', {}], ['get_higgsfield', { recent_limit: 50 }],
];
const ctxOf = (state, titles = true) => ({ state, titles, now: NOW, refresh: async () => ({ done: true }) });

// ── ① 도구 결과 · 비밀 ───────────────────────────────────────
ok('도구 여섯의 이름 · 설명 · 표시', () => {
  assert.deepStrictEqual(TOOL_NAMES, ['list_accounts', 'get_usage', 'list_sessions', 'recommend_account', 'get_higgsfield', 'refresh_usage']);
  for (const t of TOOLS) {
    assert.match(t.name, /^[a-z_]+$/);
    assert.ok(t.description.length > 60 && t.description.length < 600, t.name);
    assert.strictEqual(typeof t.annotations.readOnlyHint, 'boolean');
    assert.strictEqual(t.annotations.destructiveHint, false);
    assert.strictEqual(t.inputSchema.type, 'object');
  }
  assert.strictEqual(TOOLS.filter((t) => !t.annotations.readOnlyHint).map((t) => t.name).join(), 'refresh_usage');   // 읽기 전용이 아닌 것은 새로고침 하나
});

ok('가짜 비밀을 심은 상태 — 모든 도구 결과에 비밀 · 숨긴 계정이 없음', async () => {
  for (const titles of [true, false]) {
    for (const [name, args] of ALL_CALLS) {
      const r = await callTool(name, args, ctxOf(fakeState({ titles }), titles));
      const all = JSON.stringify(r);
      assert.ok(!r.isError, `${name} 오류: ${all.slice(0, 200)}`);
      for (const s of SECRETS) assert.ok(!all.includes(s), `${name}(${JSON.stringify(args)}) 결과에 '${s}'가 있음`);
      assert.ok(!/HIDDEN/.test(all), `${name}에 숨긴 계정`);
      assert.ok(!/data:image/.test(all), `${name}에 썸네일`);
    }
  }
});

ok("'세션 제목 내보내기'를 끄면 제목 · 프롬프트가 없음", async () => {
  const st = fakeState();
  const on = await callTool('list_sessions', {}, ctxOf(st, true));
  assert.ok(on.structuredContent.sessions.some((s) => s.title === '위젯 문서 정리' || s.title === '영어 단어 카드 만들기'));
  const off = await callTool('list_sessions', {}, ctxOf(st, false));
  assert.ok(off.structuredContent.sessions.length > 0 && off.structuredContent.sessions.every((s) => s.title === null));
  assert.strictEqual(off.structuredContent.titles_shared, false);
  for (const t of ['위젯 문서 정리', '영어 단어 카드', '표 정리', '자료조사']) assert.ok(!JSON.stringify(off).includes(t), t);
  const h = await callTool('get_higgsfield', {}, ctxOf(st, false));
  assert.ok(!JSON.stringify(h).includes('lighthouse') && !JSON.stringify(h).includes('고양이'));
  const h2 = await callTool('get_higgsfield', {}, ctxOf(st, true));
  assert.ok(JSON.stringify(h2).includes('정장 입은 치즈 고양이'));
});

ok('결과의 뜻: 한도 · 추천 · Higgsfield 횟수', async () => {
  const st = fakeState();
  const u = (await callTool('get_usage', { account_id: 'a' }, ctxOf(st))).structuredContent.accounts[0];
  assert.strictEqual(u.name, '(이메일)');   // 이메일 이름은 가림
  assert.strictEqual(u.windows.five_hour.used_percent, 31);
  assert.strictEqual(u.windows.five_hour.resets_in_minutes, 130);
  assert.ok(u.extra_usage && u.next_billing_at && u.api.month_cost === 'US$12.34');
  const b = (await callTool('get_usage', { account_id: 'b' }, ctxOf(st))).structuredContent.accounts[0];
  assert.strictEqual(b.status, 'read_failed');
  assert.ok(b.error.includes('(주소)') && !b.error.includes('SECRET'));
  assert.strictEqual(b.exhaust_forecast.window, 'five_hour');
  const r = (await callTool('recommend_account', {}, ctxOf(st))).structuredContent;
  // MIX: 쓸 수 있는 계정 중 가장 높은 한도가 가장 낮은 것 = 지피티A(주간 0%) — widget-feed suggestFor와 같은 규칙
  assert.strictEqual(r.recommended.account_id, 'c');
  assert.ok(r.usable.length >= 3 && r.usable[0].max_percent <= r.usable[r.usable.length - 1].max_percent);
  const rc = (await callTool('recommend_account', { service: 'claude', exclude_account_id: 'a' }, ctxOf(st))).structuredContent;
  assert.ok(rc.recommended.service === 'claude' && rc.recommended.account_id !== 'a');
  const h = (await callTool('get_higgsfield', {}, ctxOf(st))).structuredContent.accounts[0];
  assert.strictEqual(h.credits.left, 840);
  assert.deepStrictEqual(h.generations_possible.map((x) => [x.model, x.generations_possible]), [['Kling 4.0', 22], ['GPT Image 2.6', 840]]);   // 순위 밖(Rare)은 기본으로 안 보임
  assert.strictEqual(h.recent_generations[0].state, 'generating');
  assert.strictEqual(h.in_progress.video, 1);
});

ok('잘못된 인자 · 없는 계정 · 새로고침 간격', async () => {
  const st = fakeState();
  assert.ok((await callTool('get_usage', { nope: 1 }, ctxOf(st))).isError);
  assert.ok((await callTool('get_usage', { service: 'myspace' }, ctxOf(st))).isError);
  assert.ok((await callTool('get_usage', { account_id: 'zzz' }, ctxOf(st))).isError);
  assert.ok((await callTool('list_sessions', { cursor: 'bad' }, ctxOf(st))).isError);
  assert.strictEqual(await callTool('no_such_tool', {}, ctxOf(st)), null);
  const r = await callTool('refresh_usage', {}, { ...ctxOf(st), refresh: async () => ({ tooSoonSec: 42 }) });
  assert.strictEqual(r.structuredContent.retry_after_seconds, 42);
});

ok('글 가림(clean)', () => {
  assert.strictEqual(clean('a@b.co 에게 https://x.y/z?k=1 보냄'), '(이메일) 에게 (주소) 보냄');
  assert.strictEqual(clean('key ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'), 'key (가림)');
  assert.strictEqual(clean('가나 '.repeat(100), 10).length, 10);
  assert.strictEqual(clean(null), null);
});

// ── ② 규격 왕복(전송 없이) ────────────────────────────────────
const mkCore = (state = fakeState()) => createCore({ version: '9.9', callTool: (name, args) => callTool(name, args, ctxOf(state)) });
ok('옛 판: initialize → tools/list → tools/call 여섯', async () => {
  const core = mkCore();
  for (const want of ['2025-06-18', '2025-11-25', '2025-03-26', '2024-11-05']) {
    const init = await core.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: want, capabilities: {}, clientInfo: { name: 'test', version: '1' } } });
    assert.strictEqual(init.result.protocolVersion, want);
    assert.ok(init.result.capabilities.tools && init.result.serverInfo.name === 'ai-hub' && init.result.instructions);
  }
  const odd = await core.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2030-01-01' } });
  assert.strictEqual(odd.result.protocolVersion, '2025-11-25');   // 모르는 판 → 아는 가장 새 옛 판
  assert.strictEqual(await core.handle({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
  const list = await core.handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  assert.strictEqual(list.result.tools.length, 6);
  assert.strictEqual(list.result.resultType, undefined);   // 옛 판에는 요즘 판 덧붙임 없음
  for (const [i, [name, args]] of ALL_CALLS.entries()) {
    const r = await core.handle({ jsonrpc: '2.0', id: 10 + i, method: 'tools/call', params: { name, arguments: args } });
    assert.ok(r.result && Array.isArray(r.result.content) && r.result.structuredContent, name);
    assert.strictEqual(r.result.content[0].type, 'text');
    assert.deepStrictEqual(JSON.parse(r.result.content[1].text), r.result.structuredContent);
  }
  const bad = await core.handle({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'nope' } });
  assert.strictEqual(bad.error.code, -32602);
  assert.strictEqual((await core.handle({ jsonrpc: '2.0', id: 4, method: 'resources/list' })).error.code, -32601);
  assert.strictEqual((await core.handle([{ jsonrpc: '2.0', id: 5, method: 'ping' }])).error.code, -32600);
  assert.deepStrictEqual((await core.handle({ jsonrpc: '2.0', id: 6, method: 'ping' })).result, {});
});

const meta = (v = MODERN[0]) => ({ 'io.modelcontextprotocol/protocolVersion': v, 'io.modelcontextprotocol/clientInfo': { name: 'modern-test', version: '1' }, 'io.modelcontextprotocol/clientCapabilities': {} });
ok('요즘 판(2026-07-28): server/discover · _meta · 모르는 판', async () => {
  const core = mkCore();
  const d = await core.handle({ jsonrpc: '2.0', id: 'd', method: 'server/discover', params: { _meta: meta() } });
  assert.deepStrictEqual(d.result.supportedVersions, ['2026-07-28']);
  assert.strictEqual(d.result.resultType, 'complete');
  assert.strictEqual(d.result._meta['io.modelcontextprotocol/serverInfo'].name, 'ai-hub');
  const l = await core.handle({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: { _meta: meta() } });
  assert.ok(l.result.resultType === 'complete' && l.result.ttlMs > 0 && l.result.cacheScope === 'private' && l.result.tools.length === 6);
  const c = await core.handle({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'list_accounts', arguments: {}, _meta: meta() } });
  assert.strictEqual(c.result.resultType, 'complete');
  const u = await core.handle({ jsonrpc: '2.0', id: 3, method: 'tools/list', params: { _meta: meta('1900-01-01') } });
  assert.strictEqual(u.error.code, -32022);
  assert.ok(u.error.data.supported.includes('2026-07-28') && u.error.data.supported.includes('2025-11-25'));
});

// ── ③ 로컬 HTTP ───────────────────────────────────────────────
function post(port, body, headers = {}, method = 'POST', pathName = '/mcp') {
  return new Promise((resolve, reject) => {
    const data = body == null ? '' : typeof body === 'string' ? body : JSON.stringify(body);
    const req = http.request({ host: '127.0.0.1', port, path: pathName, method, headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...headers } }, (res) => {
      const ch = []; res.on('data', (c) => ch.push(c));
      res.on('end', () => { const t = Buffer.concat(ch).toString('utf8'); let j = null; try { j = t ? JSON.parse(t) : null; } catch { /* 글 */ } resolve({ status: res.statusCode, headers: res.headers, body: j, text: t }); });
    });
    req.on('error', reject); req.end(data);
  });
}
ok('로컬 HTTP: 토큰 · Host · Origin · 방법 · 머리 · 알림', async () => {
  const TOKEN = 'T'.repeat(43);
  const srv = await startHttp({ core: mkCore(), getToken: () => TOKEN, port: 0 });
  try {
    const p = srv.port, A = { Authorization: `Bearer ${TOKEN}` };
    const init = { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } };
    let r = await post(p, init);
    assert.strictEqual(r.status, 401); assert.match(r.headers['www-authenticate'], /^Bearer/);
    r = await post(p, init, { Authorization: 'Bearer wrong' }); assert.strictEqual(r.status, 401);
    r = await post(p, init, { Authorization: `Bearer ${TOKEN}x` }); assert.strictEqual(r.status, 401);
    r = await post(p, init, A); assert.strictEqual(r.status, 200); assert.strictEqual(r.body.result.protocolVersion, '2025-06-18');
    assert.strictEqual(r.headers['mcp-session-id'], undefined);   // 세션 id를 만들지 않음
    r = await post(p, init, { ...A, Origin: 'https://evil.example' }); assert.strictEqual(r.status, 403);
    r = await post(p, init, { ...A, Origin: 'null' }); assert.strictEqual(r.status, 403);
    r = await post(p, init, { ...A, Origin: `http://127.0.0.1:${p}` }); assert.strictEqual(r.status, 200);
    r = await post(p, init, { ...A, Host: `evil.example:${p}` }); assert.strictEqual(r.status, 403);   // DNS rebinding
    r = await post(p, null, A, 'GET'); assert.strictEqual(r.status, 405);
    r = await post(p, null, A, 'DELETE'); assert.strictEqual(r.status, 405);
    r = await post(p, init, A, 'POST', '/other'); assert.strictEqual(r.status, 404);
    r = await post(p, '{bad', A); assert.strictEqual(r.status, 400); assert.strictEqual(r.body.error.code, -32700);
    r = await post(p, { jsonrpc: '2.0', method: 'notifications/initialized' }, A); assert.strictEqual(r.status, 202);
    r = await post(p, { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'get_usage', arguments: {} } }, { ...A, 'MCP-Protocol-Version': '2025-06-18' });
    assert.strictEqual(r.status, 200); assert.ok(r.body.result.structuredContent.accounts.length >= 6);
    // 요즘 판: 머리가 본문과 맞아야 함
    const call = { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'list_accounts', arguments: {}, _meta: meta() } };
    r = await post(p, call, A); assert.strictEqual(r.status, 400); assert.strictEqual(r.body.error.code, -32020);
    r = await post(p, call, { ...A, 'MCP-Protocol-Version': MODERN[0], 'Mcp-Method': 'tools/call', 'Mcp-Name': 'get_usage' }); assert.strictEqual(r.body.error.code, -32020);
    r = await post(p, call, { ...A, 'MCP-Protocol-Version': MODERN[0], 'Mcp-Method': 'tools/call', 'Mcp-Name': 'list_accounts' }); assert.strictEqual(r.status, 200); assert.strictEqual(r.body.result.resultType, 'complete');
    r = await post(p, call, { ...A, 'MCP-Protocol-Version': MODERN[0], 'Mcp-Method': 'tools/call', 'Mcp-Name': `=?base64?${Buffer.from('list_accounts').toString('base64')}?=` }); assert.strictEqual(r.status, 200);
    r = await post(p, { jsonrpc: '2.0', id: 4, method: 'nope/x', params: { _meta: meta() } }, { ...A, 'MCP-Protocol-Version': MODERN[0], 'Mcp-Method': 'nope/x' }); assert.strictEqual(r.status, 404); assert.strictEqual(r.body.error.code, -32601);
    r = await post(p, { jsonrpc: '2.0', id: 5, method: 'tools/list', params: { _meta: meta('2099-01-01') } }, { ...A, 'MCP-Protocol-Version': '2099-01-01', 'Mcp-Method': 'tools/list' }); assert.strictEqual(r.status, 400); assert.strictEqual(r.body.error.code, -32022);
    r = await post(p, 'x'.repeat(300 * 1024), A).catch(() => ({ status: 'closed' })); assert.ok(r.status === 'closed' || r.status >= 400);   // 큰 본문은 끊음
  } finally { await srv.close(); }
});

ok('로컬 HTTP: 127.0.0.1에만 열고, 포트가 쓰이면 다음 포트로', async () => {
  const blocker = http.createServer(() => {});
  await new Promise((r) => blocker.listen(0, '127.0.0.1', r));
  const busy = blocker.address().port;
  const srv = await startHttp({ core: mkCore(), getToken: () => 'x'.repeat(40), port: busy });
  try {
    assert.notStrictEqual(srv.port, busy);
    assert.strictEqual(srv.url, `http://127.0.0.1:${srv.port}/mcp`);
    // 바깥 주소로는 열리지 않음: 이 컴퓨터의 다른 주소(있으면)로는 닿지 않아야 함
    const ext = Object.values(os.networkInterfaces()).flat().find((x) => x && x.family === 'IPv4' && !x.internal);
    if (ext) {
      const reached = await new Promise((resolve) => { const s = require('net').connect(srv.port, ext.address); s.on('connect', () => { s.destroy(); resolve(true); }); s.on('error', () => resolve(false)); });
      assert.strictEqual(reached, false, `바깥 주소 ${ext.address}로 닿음`);
    }
  } finally { await srv.close(); blocker.close(); }
});

// ── ④ stdio 다리 ──────────────────────────────────────────────
/** 다리를 띄우고 줄을 보내 답을 모음 */
function runBridge(dir, lines) {
  return new Promise((resolve) => {
    const input = new PassThrough(), output = new PassThrough();
    const got = []; let buf = '';
    output.on('data', (c) => { buf += c; let i; while ((i = buf.indexOf('\n')) >= 0) { got.push(JSON.parse(buf.slice(0, i))); buf = buf.slice(i + 1); } });
    const errw = process.stderr.write; process.stderr.write = () => true;   // 다리의 '준비됨' 한 줄을 시험 출력에서 숨김
    bridge.run({ configDir: dir, input, output, onExit: () => { process.stderr.write = errw; resolve(got); }, version: 't' });
    for (const l of lines) input.write(`${JSON.stringify(l)}\n`);
    input.end();
  });
}
ok('stdio 다리: 켜진 허브로 전달 · 허브 꺼짐 · MCP 꺼짐 · 토큰 바뀜', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-br-'));
  const cfg = writeConfig(dir, {});
  const srv = await startHttp({ core: mkCore(), getToken: () => readConfig(dir).token, port: 0 });
  writeConfig(dir, { on: true, port: srv.port });
  const seq = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-ai', version: '1' } } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    ...TOOL_NAMES.filter((t) => t !== 'refresh_usage').map((t, i) => ({ jsonrpc: '2.0', id: 3 + i, method: 'tools/call', params: { name: t, arguments: {} } })),
  ];
  try {
    let got = await runBridge(dir, seq);
    const byId = Object.fromEntries(got.map((g) => [g.id, g]));
    assert.strictEqual(byId[1].result.protocolVersion, '2025-06-18');
    assert.strictEqual(byId[2].result.tools.length, 6);
    for (let i = 3; i < 8; i++) { assert.ok(byId[i].result && !byId[i].result.isError, JSON.stringify(byId[i]).slice(0, 200)); assert.strictEqual(byId[i].result.resultType, undefined); }
    assert.strictEqual(got.length, 7);   // 알림에는 답하지 않음
    // 요즘 판 클라이언트의 탐색
    got = await runBridge(dir, [{ jsonrpc: '2.0', id: 'd', method: 'server/discover', params: { _meta: meta() } }]);
    assert.deepStrictEqual(got[0].result.supportedVersions, ['2026-07-28']);
    // 토큰을 새로 만들어도(허브가 같은 파일을 읽음) 다리가 다시 읽어서 됨
    writeConfig(dir, { token: 'N'.repeat(43) });
    got = await runBridge(dir, [{ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'list_accounts', arguments: {} } }]);
    assert.ok(!got[0].result.isError);
    // 허브 꺼짐(포트에 아무도 없음)
    await srv.close();
    got = await runBridge(dir, [{ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_usage', arguments: {} } }, { jsonrpc: '2.0', id: 2, method: 'tools/list' }]);
    assert.strictEqual(got.find((g) => g.id === 1).result.isError, true);
    assert.match(got.find((g) => g.id === 1).result.content[0].text, /PitwAll이 꺼져 있어요/);
    assert.strictEqual(got.find((g) => g.id === 2).result.tools.length, 6);   // 목록은 허브 없이도
    // MCP 연결을 끔
    writeConfig(dir, { on: false });
    got = await runBridge(dir, [{ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_usage', arguments: {} } }]);
    assert.match(got[0].result.content[0].text, /MCP 연결이 꺼져 있어요/);
    assert.ok(cfg.token.length >= 40);
  } finally { await srv.close().catch(() => {}); fs.rmSync(dir, { recursive: true, force: true }); }
});

// ── ⑤ 큰 상태 ─────────────────────────────────────────────────
ok('큰 상태(계정 12 · 세션 300): 크기 상한 · 쪽 나눔', async () => {
  const st = fakeState();
  const base = st.accounts.filter((a) => !a.hidden);
  st.accounts = Array.from({ length: 12 }, (_, i) => {
    const a = JSON.parse(JSON.stringify(base[i % base.length]));
    a.id = `acc${i}`; a.name = `계정 ${i}`;
    a.sessions = Array.from({ length: 25 }, (_, k) => ({ id: `s${i}-${k}`, kind: 'chat', title: `긴 세션 제목 ${'가'.repeat(150)} ${i}-${k}`, state: k === 0 ? 'running' : k === 1 ? 'unread' : 'stopped', at: NOW - k * MIN, projectName: '프로젝트' }));
    return a;
  });
  for (const [name, args] of ALL_CALLS) {
    const r = await callTool(name, args.account_id ? {} : args, ctxOf(st));
    const len = r.content.reduce((s, c) => s + c.text.length, 0);
    assert.ok(len < MAX_CHARS * 2 + 4000, `${name} ${len}자`);
  }
  // 쪽 나눔으로 300개를 빠짐없이 · 겹침 없이
  const seen = new Set(); let cursor; let pages = 0;
  do {
    const r = (await callTool('list_sessions', { limit: 100, ...(cursor ? { cursor } : {}) }, ctxOf(st))).structuredContent;
    assert.strictEqual(r.total, 300);
    for (const s of r.sessions) { assert.ok(!seen.has(s.session_id)); seen.add(s.session_id); }
    cursor = r.next_cursor; pages++;
  } while (cursor && pages < 10);
  assert.strictEqual(seen.size, 300); assert.strictEqual(pages, 3);
  const first = (await callTool('list_sessions', {}, ctxOf(st))).structuredContent;
  assert.strictEqual(first.sessions.length, 30);
  assert.ok(first.sessions.slice(0, 12).every((s) => s.state === 'running'));   // 작업 중이 먼저
  assert.ok(first.sessions.every((s) => s.title.length <= 100));
});

// ── ⑥ main 쪽 손잡이 ──────────────────────────────────────────
ok('mcp-host: 켜기 · 연결 글 · 토큰 새로 만들기 · 끄기', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-host-'));
  const store = { settings: { mcpOn: false, mcpTitles: true, mcpPort: 0 } };
  const host = createMcpHost({ dir, store, getState: () => fakeState(), refresh: async () => {}, exe: { path: 'C:\\Users\\k\\AppData\\Local\\Programs\\AI 허브\\AIHub.exe', args: [] }, version: 't',
    registrar: { register: async () => ({ ok: true }), status: () => ({ registered: false, where: [] }), supported: () => [], usesToken: () => false } });   // 실제 집 폴더를 건드리지 않게
  try {
    await host.sync();
    assert.strictEqual(host.info().running, false);
    assert.strictEqual(host.connect('claude_code'), null);   // 꺼져 있으면 연결 글 없음
    store.settings.mcpOn = true; store.settings.mcpPort = 0;
    await host.sync();
    const i = host.info();
    assert.ok(i.running && /^http:\/\/127\.0\.0\.1:\d+\/mcp$/.test(i.url));
    assert.ok(!JSON.stringify(i).includes(readConfig(dir).token));   // 상태에 토큰 없음
    assert.strictEqual(i.clients.length, CLIENTS.length);
    const tok = readConfig(dir).token;
    for (const c of CLIENTS) {
      const t = host.connect(c.id);
      assert.ok(t && t.label && Array.isArray(t.steps) && t.steps.length, c.id);
      if (c.via === 'http') { assert.ok(t.text.includes(i.url) && t.text.includes(tok), c.id); }
      if (c.via === 'stdio') { assert.ok(t.text.includes('--mcp-stdio') && !t.text.includes(tok), c.id); JSON.parse(t.text); }
      if (c.via === 'none') assert.strictEqual(t.text, '');
    }
    JSON.parse(host.connect('antigravity').text);
    assert.match(host.connect('codex').text, /^\[mcp_servers\.ai_hub\]\nurl = "http:\/\/127\.0\.0\.1:\d+\/mcp"\nhttp_headers = \{ "Authorization" = "Bearer [A-Za-z0-9_-]+" \}\n$/);
    // 실제로 붙어 봄 → 토큰을 새로 만들면 옛 토큰은 401
    const init = { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'list_accounts', arguments: {} } };
    assert.strictEqual((await post(i.port, init, { Authorization: `Bearer ${tok}` })).status, 200);
    await host.rotate();
    assert.notStrictEqual(readConfig(dir).token, tok);
    assert.strictEqual((await post(i.port, init, { Authorization: `Bearer ${tok}` })).status, 401);
    assert.strictEqual((await post(i.port, init, { Authorization: `Bearer ${readConfig(dir).token}` })).status, 200);
    if (process.platform !== 'win32') assert.strictEqual(fs.statSync(path.join(dir, 'mcp.json')).mode & 0o777, 0o600);
    store.settings.mcpOn = false; await host.sync();
    assert.strictEqual(host.info().running, false);
    assert.strictEqual(readConfig(dir).on, false);
    await assert.rejects(post(i.port, init, { Authorization: `Bearer ${readConfig(dir).token}` }));   // 닫힘
    store.settings.mcpOn = true; await host.sync(); await host.stop();
    assert.strictEqual(readConfig(dir).on, true); assert.strictEqual(readConfig(dir).port, null);   // 앱을 끝내면 '허브 꺼짐'(MCP 꺼짐이 아님)
  } finally { await host.stop().catch(() => {}); fs.rmSync(dir, { recursive: true, force: true }); }
});

(async () => {
  for (const [name, fn] of tests) {
    try { await fn(); n += 1; console.log(`  통과: ${name}`); }
    catch (e) { console.error(`  실패: ${name}\n`, e); process.exit(1); }
  }
  console.log(`mcp.test.js: ${n}개 통과`);
})();
