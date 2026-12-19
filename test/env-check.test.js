'use strict';
// 환경 점검(src/env-check.js) — 가리기 · 표 만들기 · 글 만들기 · 제한 시간. (12-16 w_표시3)
//   가장 중요한 것: 결과(줄 · 복사할 글)에 비밀(홈 폴더의 사용자 이름 · 이메일 · 토큰 · 주소의 호스트 이름 · 컴퓨터 이름 · 저장소 주소)이 새지 않는다.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const E = require('../src/env-check');
const { cliWhy } = require('../src/services');

let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log(`통과 ${name}`); };

// 결과 어디에도 나오면 안 되는 글들
const SECRET = {
  user: 'gildong', home: '/Users/gildong', winHome: 'C:\\Users\\gildong', host: 'Gildong-MacBook-Air',
  mail: 'gildong.hong@example.com', gw: 'gildong-mac.tail9f3a2.ts.net', token: 'sk-ant-api03-AbCdEf0123456789xyz', jwt: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTYifQ.s3cr3tS1gnatur3',
  storeUrl: 'https://abcdxyzprivatestore.supabase.co', storeKey: 'sb_publishable_Zz91kQp0aLmN', title: '비밀 세션 제목 — 연봉 협상', cookie: 'sessionKey=sk-ant-sid01-QWERTY99887766',
};
const ctx = { home: SECRET.home, user: SECRET.user, host: `${SECRET.host}.local` };
const leak = (text, extra = []) => [...Object.values(SECRET), ...extra].filter((v) => String(text).toLowerCase().includes(String(v).toLowerCase()));

(async () => {
  await ok('maskText: 홈 폴더는 ~, 남의 홈은 이름만 가림(윈도우 \\ · / 모두)', () => {
    assert.strictEqual(E.maskText('/Users/gildong/.nvm/versions/node/v22.1.0/bin/openclaw', ctx), '~/.nvm/versions/node/v22.1.0/bin/openclaw');
    assert.strictEqual(E.maskText('/Users/younghee/bin:/home/chulsoo/.local/bin', ctx), '/Users/…/bin:/home/…/.local/bin');
    const w = { home: SECRET.winHome, user: SECRET.user, host: 'DESKTOP-GD01' };
    assert.strictEqual(E.maskText('C:\\Users\\gildong\\AppData\\Roaming\\npm\\openclaw.cmd', w), '~\\AppData\\Roaming\\npm\\openclaw.cmd');
    assert.strictEqual(E.maskText('c:/users/GILDONG/scoop/shims', w), '~/scoop/shims');
    assert.strictEqual(E.maskText('D:\\Users\\other\\x', w), 'D:\\Users\\…\\x');
  });

  await ok('maskText: 이메일 · 주소의 호스트 · 테일넷 이름 · 토큰 꼴 · 컴퓨터 이름 · 사용자 이름', () => {
    const src = [`로그인 ${SECRET.mail}`, `https://${SECRET.gw}/chat/main?token=${SECRET.token}`, 'http://127.0.0.1:18789/usage', `ws://${SECRET.gw}:443`,
      `host ${SECRET.gw}`, `Authorization: Bearer ${SECRET.jwt}`, `cookie=${SECRET.cookie}`, SECRET.token, SECRET.jwt, `on ${SECRET.host}`, `${SECRET.host}.local`, `by ${SECRET.user}.`, SECRET.storeKey].join('\n');
    const out = E.maskText(src, ctx);
    assert.deepStrictEqual(leak(out), [], `샌 것: ${leak(out)}`);
    assert.ok(out.includes('(이메일)') && out.includes('(주소: 원격)') && out.includes('(주소: localhost)') && out.includes('(가림)') && out.includes('(이 컴퓨터)') && out.includes('(사용자)'));
  });

  await ok('maskText: 도구 이름과 같은 사용자 이름은 낱말로 가리지 않음(경로는 ~로) · 평범한 글은 그대로', () => {
    const c = { home: '/home/claude', user: 'claude', host: 'localhost' };
    assert.strictEqual(E.maskText('/home/claude/.claude/projects · localhost:18789', c), '~/.claude/projects · localhost:18789');
    assert.strictEqual(E.maskText('로그인 셸 · 14곳', ctx), '로그인 셸 · 14곳');
    assert.strictEqual(E.maskText('/opt/homebrew/bin · 22.11.0', ctx), '/opt/homebrew/bin · 22.11.0');
    assert.strictEqual(E.maskText('~/.local/share/pnpm', ctx), '~/.local/share/pnpm');
    assert.strictEqual(E.maskText('', ctx), '');
  });

  await ok('gatewayKind · versionOf', () => {
    assert.strictEqual(E.gatewayKind(''), '없음');
    assert.strictEqual(E.gatewayKind(SECRET.gw), '원격');
    assert.strictEqual(E.gatewayKind(`https://${SECRET.gw}/chat`), '원격');
    assert.strictEqual(E.gatewayKind('http://127.0.0.1:18789'), 'localhost');
    assert.strictEqual(E.gatewayKind('localhost:18789'), 'localhost');
    assert.strictEqual(E.versionOf('v22.11.0\n'), '22.11.0');
    assert.strictEqual(E.versionOf('openclaw 2026.12.3-beta.1 (build abc)'), '2026.12.3-beta.1');
    assert.strictEqual(E.versionOf('usage: agy <command>'), '');
  });

  // 비밀을 곳곳에 심은 '모은 것' — 맥에서 Dock으로 켠 경우(openclaw는 있는데 node를 못 찾음)
  const facts = {
    platform: 'darwin',
    userPath: { text: `${SECRET.home}/.nvm/versions/node/v22.1.0/bin:/opt/homebrew/bin:/usr/bin:/Users/younghee/bin` },
    commonDirs: ['/opt/homebrew/bin', `${SECRET.home}/.local/bin`],
    cli: {
      node: { found: [`${SECRET.home}/.nvm/versions/node/v22.1.0/bin/node`], runs: [{ bin: `${SECRET.home}/.nvm/versions/node/v22.1.0/bin/node`, ok: true, code: 0, killed: false, out: 'v22.1.0\n' }] },
      openclaw: { found: [`${SECRET.home}/.npm-global/bin/openclaw`], runs: [
        { bin: `${SECRET.home}/.npm-global/bin/openclaw`, ok: false, code: 127, killed: false, out: 'env: node: No such file or directory\n' },
        { bin: `${SECRET.home}/.npm-global/bin/openclaw`, ok: false, code: 127, killed: false, out: 'env: node: No such file or directory\n' }] },
      agy: { found: [], runs: [{ bin: 'agy', ok: false, code: 'ENOENT', killed: false, out: '\n' }] },
    },
    gatewayUp: false,
    gateways: [`https://${SECRET.gw}`, '', 'http://127.0.0.1:18789'],
    dirs: { claude: { path: `${SECRET.home}/.claude/projects`, ok: true }, codex: { path: `${SECRET.home}/.codex/sessions`, ok: false } },
    storage: { dir: `${SECRET.home}/Library/Application Support/ClaudeUsage`, ok: true },
    phone: { available: true, custom: true, on: true, error: `ENOTFOUND ${SECRET.storeUrl}` },
    mcp: { on: true, running: false, port: 47821, error: `listen EADDRINUSE token=${SECRET.token} ${SECRET.mail}`, portOpen: false },
    app: { version: '0.7.14', builtAt: Date.UTC(2026, 11, 16, 0, 30), packaged: true, osRelease: '24.1.0', arch: 'arm64', electron: '45.7.0', chrome: '140.0.1', node: '22.9.0' },
    displays: [{ w: 2560, h: 1440, scale: 2, primary: true }, { w: 1920, h: 1080, scale: 1.25, primary: false }],
  };
  const rows = E.envRows(facts, ctx, { cliWhy });
  const row = (name) => rows.find((r) => r.name === name);

  await ok('envRows: 항목마다 정상 · 없음 · 실패 · 정보와 자리 · 까닭', () => {
    assert.deepStrictEqual([row('사용자 PATH').status, row('사용자 PATH').where], ['ok', '로그인 셸 · 4곳']);
    assert.deepStrictEqual(row('사용자 PATH').detail, ['~/.nvm/versions/node/v22.1.0/bin', '/opt/homebrew/bin', '/usr/bin', '/Users/…/bin']);
    assert.deepStrictEqual([row('node').status, row('node').where], ['ok', '~/.nvm/versions/node/v22.1.0/bin/node · 22.1.0']);
    assert.deepStrictEqual([row('openclaw').status, row('openclaw').where, row('openclaw').why], ['fail', '~/.npm-global/bin/openclaw', 'Node.js가 PATH에 없어요']);
    assert.strictEqual(row('agy (Antigravity)').status, 'none');
    assert.strictEqual(row('OpenClaw 게이트웨이').status, 'none');
    assert.strictEqual(row('OpenClaw 계정 주소').where, '계정 3개 — 원격 1 · localhost 1 · 주소 없음 1');
    assert.deepStrictEqual([row('Claude Code 세션 폴더').status, row('Claude Code 세션 폴더').where], ['ok', '~/.claude/projects']);
    assert.strictEqual(row('Codex 세션 폴더').status, 'none');
    assert.deepStrictEqual([row('저장 폴더').status, row('저장 폴더').where], ['ok', '~/Library/Application Support/ClaudeUsage · 쓰기 가능']);
    assert.deepStrictEqual([row('폰·웹 저장소').status, row('폰·웹 저장소').where], ['fail', '내 저장소']);
    assert.deepStrictEqual([row('MCP 포트').status, row('MCP 포트').where], ['fail', 'localhost:47821']);
    assert.strictEqual(row('앱 버전').where, '0.7.14 · 만든 시각 2026-12-16 00:30 UTC · 설치본');
    assert.strictEqual(row('운영체제').where, 'darwin 24.1.0 · arm64');
    assert.strictEqual(row('화면').where, '2개 — 2560×1440 배율 200%(주) · 1920×1080 배율 125%');
    for (const r of rows) assert.ok(['ok', 'none', 'fail', 'info'].includes(r.status) && r.group && r.name, JSON.stringify(r));
  });

  await ok('envRows · envText: 심어 둔 비밀이 줄에도 글에도 없음', () => {
    const text = E.envText(rows, { at: Date.UTC(2026, 11, 16, 0, 50) });
    assert.deepStrictEqual(leak(JSON.stringify(rows), ['younghee']), []);
    assert.deepStrictEqual(leak(text, ['younghee']), []);
    assert.ok(text.startsWith('[PitwAll 환경 점검] 2026-12-16 00:50 UTC\n■ 명령 환경\n정상  사용자 PATH — 로그인 셸 · 4곳\n      ~/.nvm/versions/node/v22.1.0/bin\n'), text.slice(0, 200));
    assert.ok(text.includes('실패  openclaw — ~/.npm-global/bin/openclaw · Node.js가 PATH에 없어요'));
    assert.ok(text.includes('없음  OpenClaw 게이트웨이 — 이 컴퓨터에서 실행 중이 아니에요'));
  });

  await ok('envRows: 명령 줄의 갈래 — 이름만으로 돌려 안 되면 없음 · 늦으면 실패 · 오류로 끝나면 첫 줄만(가려서)', () => {
    const one = (fact) => E.envRows({ platform: 'win32', cli: { openclaw: fact } }, { home: SECRET.winHome, user: SECRET.user, host: 'DESKTOP-GD01' }, { cliWhy }).find((r) => r.name === 'openclaw');
    // 윈도우: 없는 명령은 종료 코드 1 + (깨진) 안내 글
    assert.strictEqual(one({ found: [], runs: [{ bin: 'openclaw.cmd', ok: false, code: 1, killed: false, out: '\'openclaw.cmd\'\uFFFD\uFFFD \uFFFD\uFFFD\uFFFD\uFFFD' }] }).status, 'none');
    assert.strictEqual(one({ late: true }).status, 'fail');
    assert.strictEqual(one({ found: ['C:\\Users\\gildong\\AppData\\Roaming\\npm\\openclaw.cmd'], runs: [{ bin: 'C:\\Users\\gildong\\AppData\\Roaming\\npm\\openclaw.cmd', ok: true, code: 0, killed: false, out: '2026.12.1' }] }).where, '~\\AppData\\Roaming\\npm\\openclaw.cmd · 2026.12.1');
    const bad = one({ found: ['C:\\Users\\gildong\\AppData\\Roaming\\npm\\openclaw.cmd'], runs: [{ bin: 'C:\\Users\\gildong\\AppData\\Roaming\\npm\\openclaw.cmd', ok: false, code: 1, killed: false, out: `\n  SyntaxError at C:\\Users\\gildong\\x.js for ${SECRET.mail}\n second line ${SECRET.title}` }] });
    assert.strictEqual(bad.status, 'fail');
    assert.ok(/종료 코드 1/.test(bad.why) && bad.why.includes('SyntaxError'));
    assert.deepStrictEqual(leak(JSON.stringify(bad)), []);
    const slow = one({ found: ['C:\\x\\openclaw.cmd'], runs: [{ bin: 'C:\\x\\openclaw.cmd', ok: false, code: null, killed: true, out: '' }] });
    assert.deepStrictEqual([slow.status, slow.why], ['fail', '실행했지만 제한 시간 안에 끝나지 않았어요']);
    // 버전 인자는 안 되지만 도움말은 되는 명령 → 정상(실행됨)
    assert.strictEqual(E.envRows({ cli: { agy: { found: ['/opt/x/agy'], runs: [{ bin: '/opt/x/agy', ok: false, code: 2, killed: false, out: 'unknown flag' }, { bin: '/opt/x/agy', ok: true, code: 0, killed: false, out: 'usage: agy' }] } } }, ctx, { cliWhy }).find((r) => r.name.startsWith('agy')).where, '/opt/x/agy · 실행됨');
  });

  await ok('envRows: 모은 것이 비어도(전부 늦음) 줄을 만들고 던지지 않음', () => {
    const r = E.envRows({}, ctx, {});
    assert.ok(r.length >= 10);
    assert.strictEqual(r.find((x) => x.name === '저장 폴더').status, 'fail');
    assert.strictEqual(r.find((x) => x.name === '폰·웹 저장소').why, '제한 시간 안에 확인하지 못했어요');
  });

  await ok('envText: 한도를 넘으면 덧줄부터 줄이고, 그래도 넘으면 자름', () => {
    const long = rows.map((r) => (r.name === '사용자 PATH' ? { ...r, detail: Array.from({ length: 40 }, (_, i) => `/opt/dir${i}/bin`) } : r));
    const full = E.envText(long, {}), brief = E.envText(long, {}, 1500);
    assert.ok(full.includes('/opt/dir39/bin') && !brief.includes('/opt/dir0/bin') && brief.length <= 1500);
    assert.ok(brief.includes('정보  화면'));
    assert.ok(E.envText(long, {}, 80).length <= 80);
  });

  // 실제로 한 번 돌려 봄 — 가짜 services · 가짜 홈 · 가짜 fetch(리눅스 · 맥에서만: 임시 폴더의 셸 스크립트를 명령으로 씀)
  if (process.platform !== 'win32') {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-env-'));
    const bin = path.join(tmp, 'bin'); fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, 'openclaw'), '#!/bin/sh\necho "openclaw 2026.12.9"\n', { mode: 0o755 });
    fs.writeFileSync(path.join(bin, 'agy'), '#!/bin/sh\necho "env: node: No such file or directory" 1>&2\nexit 127\n', { mode: 0o755 });
    fs.mkdirSync(path.join(tmp, '.claude', 'projects'), { recursive: true });
    const data = path.join(tmp, 'data'); fs.mkdirSync(data);
    const calls = [];
    const services = {
      cliWhy, userPath: async () => bin, commonBinDirs: () => [bin], agyCandidates: () => ['agy'], localGatewayUp: async () => false,
      cliEnv: async () => ({ ...process.env }),
      findCli: async (names) => names.map((x) => path.join(bin, x)).filter((p) => fs.existsSync(p)),
    };
    const deps = {
      services, userDataDir: data, home: tmp,
      phone: { store: { url: SECRET.storeUrl, key: SECRET.storeKey, custom: true } }, settings: () => ({ phoneSync: true }),
      accounts: () => [{ id: 'x', service: 'openclaw', gatewayUrl: `https://${SECRET.gw}`, name: SECRET.mail }, { id: 'y', service: 'claude', sessions: [{ title: SECRET.title }] }],
      mcpInfo: () => ({ on: false, running: false, port: null, error: null }),
      app: { version: '0.0.1', builtAt: null, packaged: false }, displays: () => [{ w: 1920, h: 1200, scale: 1, primary: true }],
      fetch: async (url, opt) => { calls.push({ url, opt }); return { status: 401 }; },
    };

    await ok('runEnvCheck: 찾고 · 돌리고 · 저장 폴더에 써 보고 · 저장소에는 값 없이 HEAD 한 번', async () => {
      const r = await E.runEnvCheck(deps);
      const get = (name) => r.rows.find((x) => x.name === name);
      assert.deepStrictEqual([get('openclaw').status, get('openclaw').where], ['ok', '~/bin/openclaw · 2026.12.9']);
      assert.deepStrictEqual([get('agy (Antigravity)').status, get('agy (Antigravity)').why], ['fail', 'Node.js가 PATH에 없어요']);
      assert.strictEqual(get('Claude Code 세션 폴더').status, 'ok');
      assert.strictEqual(get('Codex 세션 폴더').status, 'none');
      assert.deepStrictEqual([get('저장 폴더').status, get('저장 폴더').where], ['ok', '~/data · 쓰기 가능']);
      assert.deepStrictEqual(fs.readdirSync(data), [], '써 본 파일을 지웠어야 함');
      assert.strictEqual(get('폰·웹 저장소').status, 'ok');
      assert.ok(/^내 저장소 · 응답 401/.test(get('폰·웹 저장소').where));
      assert.strictEqual(get('MCP 포트').status, 'none');
      assert.strictEqual(get('OpenClaw 계정 주소').where, '계정 1개 — 원격 1 · localhost 0 · 주소 없음 0');
      // 저장소에 보낸 것: HEAD 한 번, 머리 · 본문 없음(키 · 값이 나가지 않음)
      assert.strictEqual(calls.length, 1);
      assert.strictEqual(calls[0].opt.method, 'HEAD');
      assert.ok(!('headers' in calls[0].opt) && !('body' in calls[0].opt));
      // 결과 전체에 비밀 없음(임시 홈 폴더 경로도 ~로)
      const all = JSON.stringify(r);
      assert.deepStrictEqual(leak(all, [tmp]), []);
      assert.ok(r.text.length > 200 && r.brief.length <= 2600 && r.ms < 8000);
    });

    await ok('runEnvCheck: 응답이 없는 항목은 제한 시간에 끊고 나머지는 그대로(전체가 멈추지 않음)', async () => {
      const never = new Promise(() => {});
      const t0 = Date.now();
      const r = await E.runEnvCheck({ ...deps, limits: { path: 60, cli: 150, run: 100, net: 80, port: 50, fs: 500 },
        services: { ...services, userPath: () => never, findCli: () => never, localGatewayUp: () => never }, fetch: () => never });
      const get = (name) => r.rows.find((x) => x.name === name);
      assert.ok(Date.now() - t0 < 3000, `걸린 시간 ${Date.now() - t0}ms`);
      assert.strictEqual(get('사용자 PATH').status, 'fail');
      assert.deepStrictEqual([get('openclaw').status, get('openclaw').why], ['fail', '제한 시간 안에 확인하지 못했어요']);
      assert.strictEqual(get('OpenClaw 게이트웨이').status, 'fail');
      assert.strictEqual(get('폰·웹 저장소').status, 'fail');
      assert.strictEqual(get('저장 폴더').status, 'ok');
    });
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  await ok('제한 시간: 항목이 함께 돌아 가장 긴 것(명령 13초)이 15초 안', () => {
    assert.ok(Math.max(E.LIMIT.path, E.LIMIT.cli, E.LIMIT.net + 1000, E.LIMIT.fs) <= 13000);
    assert.ok(E.LIMIT.run * 2 <= E.LIMIT.cli);
  });

  console.log(`env-check: ${n}개 통과`);
})().catch((e) => { console.error('실패:', e); process.exit(1); });
