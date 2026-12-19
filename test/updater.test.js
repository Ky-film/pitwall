// 업데이트 판단 시험 — src/updater.js (새 판 견주기 · 설치 파일 고르기 · 주소·sha 검사)
const assert = require('assert');
const { isNewer, assetFor, validAsset, validAsar, planFor, ALLOWED_PREFIX, ALLOWED_PREFIXES, FEED_URLS, WIN_PS1 } = require('../src/updater');
let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('  통과:', name); };
const sha = 'a'.repeat(64);
const feed = { version: '0.7.14', builtAt: 2000000000000,
  win: { url: `${ALLOWED_PREFIX}r1/w.zip`, sha256: sha, size: 10 }, mac: { url: `${ALLOWED_PREFIX}r1/m.zip`, sha256: sha, size: 10 } };
ok('새 판: 만든 시각이 1분 넘게 뒤일 때만', () => {
  assert.strictEqual(isNewer(feed, { builtAt: feed.builtAt - 3600000 }), true);
  assert.strictEqual(isNewer(feed, { builtAt: feed.builtAt - 30000 }), false);   // 같은 판(올리는 사이의 차이)
  assert.strictEqual(isNewer(feed, { builtAt: feed.builtAt + 1 }), false);
  assert.strictEqual(isNewer(feed, null), false);
});
ok('설치 파일: 윈도우 x64 · 맥 애플 실리콘만, 그 밖은 없음', () => {
  assert.strictEqual(assetFor(feed, 'win32', 'x64').url.endsWith('w.zip'), true);
  assert.strictEqual(assetFor(feed, 'darwin', 'arm64').url.endsWith('m.zip'), true);
  assert.strictEqual(assetFor(feed, 'darwin', 'x64'), null);
  assert.strictEqual(assetFor(feed, 'linux', 'x64'), null);
});
ok('주소는 정해진 저장소의 릴리스만 · sha256 64자 · 크기', () => {
  assert.strictEqual(validAsset({ url: 'https://example.com/w.zip', sha256: sha, size: 10 }), false);
  assert.strictEqual(validAsset({ url: `${ALLOWED_PREFIX}r1/w.zip`, sha256: 'abc', size: 10 }), false);
  // 12-19 저장소를 Ky-film으로 옮긴 뒤: 그 자리만 받고, 그 밖(옛 개인 계정 포함)은 거절
  assert.ok(ALLOWED_PREFIX.startsWith('https://github.com/Ky-film/pitwall/') && ALLOWED_PREFIXES.some((p) => p.startsWith('https://github.com/Ky-film/ai-hub/')) && FEED_URLS[0].startsWith('https://github.com/Ky-film/'));
  assert.strictEqual(ALLOWED_PREFIXES.length, 2);   // pitwall(새) · ai-hub(옛 이름)
  assert.strictEqual(validAsset({ url: 'https://github.com/old-owner/ai-hub/releases/download/r1/w.zip', sha256: sha, size: 10 }), false);
  for (const p of ALLOWED_PREFIXES) assert.strictEqual(validAsset({ url: `${p}r1/w.zip`, sha256: sha, size: 10 }), true);
  assert.strictEqual(validAsset({ url: 'https://github.com/someone/ai-hub/releases/download/r1/w.zip', sha256: sha, size: 10 }), false);
  assert.strictEqual(validAsset({ url: `${ALLOWED_PREFIX}r1/w.zip`, sha256: sha, size: 0 }), false);
  assert.strictEqual(validAsset(feed.win), true);
});
ok('윈도우 스크립트는 ASCII만(한글 경로는 인자로) · 지우지 않는 복사(/E)', () => {
  assert.ok(/^[\x00-\x7f]*$/.test(WIN_PS1));
  assert.ok(WIN_PS1.includes('/E ') && !WIN_PS1.includes('/MIR'));
});
ok('알맹이만 받기: 바탕(Electron) 판이 같을 때만 · 조각 크기 합 = 전체 · 아니면 앱 전체, 그것도 없으면 없음', () => {
  const asar = { electron: '45.7.0', sha256: sha, size: 15, parts: [{ url: `${ALLOWED_PREFIX}r1/p00`, size: 10 }, { url: `${ALLOWED_PREFIX}r1/p01`, size: 5 }] };
  assert.strictEqual(validAsar(asar), true);
  assert.strictEqual(validAsar({ ...asar, size: 16 }), false);
  assert.strictEqual(validAsar({ ...asar, parts: [{ url: 'https://example.com/p00', size: 15 }] }), false);
  const f = { ...feed, asar };
  assert.strictEqual(planFor(f, { platform: 'win32', arch: 'x64', electron: '45.7.0' }).kind, 'asar');
  assert.strictEqual(planFor(f, { platform: 'darwin', arch: 'arm64', electron: '45.7.0' }).parts.length, 2);
  assert.strictEqual(planFor(f, { platform: 'win32', arch: 'x64', electron: '46.0.0' }).kind, 'full');     // 바탕 판이 다르면 앱 전체
  assert.strictEqual(planFor({ builtAt: 1, asar }, { platform: 'win32', arch: 'x64', electron: '46.0.0' }), null);   // 앱 전체가 판 정보에 없으면 직접 설치
  assert.strictEqual(planFor(f, { platform: 'linux', arch: 'x64', electron: '45.7.0' }), null);
});
// 받기: 조각 셋을 차례로 받아 이어 붙이고 sha256이 맞을 때만 바꿔 끼우기로 넘어감(가짜 net·app, 바꿔 끼우기는 가로챔)
(async () => {
  const { Updater } = require('../src/updater');
  const crypto = require('crypto'), fs = require('fs'), os = require('os'), path = require('path');
  const whole = crypto.randomBytes(250000);
  const cut = [whole.subarray(0, 100000), whole.subarray(100000, 200000), whole.subarray(200000)];
  const net = { fetch: async (url) => { const i = Number(/p0(\d)$/.exec(url)[1]); return { ok: true, body: new Blob([cut[i]]).stream() }; } };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'upd-'));
  fs.mkdirSync(path.join(tmp, 'assets')); fs.writeFileSync(path.join(tmp, 'assets', 'build.json'), JSON.stringify({ version: '0', builtAt: 1000 }));
  const mk = (sha) => {
    const u = new Updater({ app: { isPackaged: true, getPath: () => tmp }, net, assetsDir: path.join(tmp, 'assets'), autoCheck: () => false, onState: () => {}, quit: () => {} });
    u.s = { ...u.s, status: 'available', feed: { builtAt: 2000 } };
    u.plan = { kind: 'asar', size: whole.length, sha256: sha, parts: cut.map((c, i) => ({ url: `${ALLOWED_PREFIX}r/p0${i}`, size: c.length })) };
    u.applied = null; u.apply = (kind, file) => { u.applied = { kind, file }; };
    return u;
  };
  const good = mk(crypto.createHash('sha256').update(whole).digest('hex'));
  await good.start();
  assert.strictEqual(good.applied.kind, 'asar');
  assert.ok(fs.readFileSync(good.applied.file).equals(whole));
  const bad = mk('b'.repeat(64));
  await bad.start();
  assert.strictEqual(bad.applied, null);
  assert.strictEqual(bad.state().status, 'available');
  assert.ok(/달라요/.test(bad.state().error));
  n++; console.log('  통과: 조각 받아 이어 붙이기 · sha256이 다르면 바꿔 끼우지 않음');

  // ── 실패했을 때(12-16 시안 7 다) ──
  const EventEmitter = require('events');
  const feedOf = (builtAt) => ({ version: '9', builtAt, notes: '' });
  const mkU = (o = {}) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'upd-'));
    fs.mkdirSync(path.join(dir, 'assets')); fs.writeFileSync(path.join(dir, 'assets', 'build.json'), JSON.stringify({ version: '0', builtAt: o.own || 1000 }));
    for (const [name, data] of Object.entries(o.marks || {})) fs.writeFileSync(path.join(dir, `update-${name}`), typeof data === 'string' ? data : JSON.stringify(data));
    const u = new Updater({ app: { isPackaged: true, getPath: () => dir }, net: o.net || net, assetsDir: path.join(dir, 'assets'), autoCheck: () => false, onState: () => {},
      quit: () => { u.quitN = (u.quitN || 0) + 1; }, stateDir: dir, spawn: o.spawn, idleMs: o.idleMs, startWaitMs: o.startWaitMs, platform: 'darwin-test' });
    u.dir = dir; u.has = (name) => fs.existsSync(path.join(dir, `update-${name}`));
    u.s = { ...u.s, status: 'available', feed: { builtAt: 200000 } };
    u.plan = { kind: 'asar', size: whole.length, sha256: crypto.createHash('sha256').update(whole).digest('hex'), parts: cut.map((c, i) => ({ url: `${ALLOWED_PREFIX}r/p0${i}`, size: c.length })) };
    return u;
  };
  // (a) 받다가 멈춤: 몸통이 오다 마는 경우 · 응답 머리조차 안 오는 경우 → 끊고 '다시 시도'할 수 있는 상태로
  for (const [what, stuck] of [
    ['몸통이 멈춤', { fetch: async () => ({ ok: true, body: new ReadableStream({ start(c) { c.enqueue(new Uint8Array(10)); } }) }) }],
    ['응답이 안 옴', { fetch: (_u, { signal }) => new Promise((_r, rej) => signal.addEventListener('abort', () => rej(new Error('aborted')))) }],
  ]) {
    const u = mkU({ net: stuck, idleMs: 120 });
    u.apply = () => { throw new Error('여기까지 오면 안 됨'); };
    const t0 = Date.now(); await u.start();
    assert.ok(Date.now() - t0 < 3000, what);
    assert.strictEqual(u.state().status, 'available', what);
    assert.ok(/진행이 없었어요/.test(u.state().error), `${what}: ${u.state().error}`);
  }
  n++; console.log('  통과: 받다가 진행이 없으면 끊고 알림 — 상태는 다시 시도할 수 있게(available)');
  // (b) 스크립트를 못 띄움 · 띄웠는데 바로 끝남 · 돌기 시작하지 않음 → 앱을 끄지 않고 알림, '그만' 표시를 남김
  const child = (fn) => () => { const c = new EventEmitter(); c.kill = () => { c.killed = true; }; c.unref = () => {}; setTimeout(() => fn(c), 20); return c; };
  for (const [what, spawn, re] of [
    ['못 띄움', child((c) => c.emit('error', Object.assign(new Error('spawn powershell.exe ENOENT'), { code: 'ENOENT' }))), /실행하지 못했어요/],
    ['바로 끝남', child((c) => c.emit('exit', 1)), /바로 끝났어요/],
    ['시작 안 함', child(() => {}), /시작되지 않았어요/],
  ]) {
    const u = mkU({ spawn, startWaitMs: 400 });
    await u.start();
    assert.strictEqual(u.quitN || 0, 0, `${what}: 앱을 끄면 안 됨`);
    assert.strictEqual(u.state().status, 'available', what);
    assert.ok(re.test(u.state().error), `${what}: ${u.state().error}`);
    assert.ok(u.has('cancel') && !u.has('pending.json'), `${what}: 그만 표시 · 하던 중 표시`);
  }
  n++; console.log('  통과: 스크립트를 못 띄웠거나 돌지 않으면 앱을 끄지 않고 알림');
  { // 스크립트가 돌기 시작하면(시작 표시) 그때 앱을 끔 · 하던 중 표시에 새 판의 만든 시각
    let dirOf = null;
    const u = mkU({ spawn: child(() => fs.writeFileSync(path.join(dirOf, 'update-started'), '1')), startWaitMs: 2000 });
    dirOf = u.dir;
    await u.start(); await new Promise((r) => setTimeout(r, 400));
    assert.strictEqual(u.quitN, 1);
    assert.strictEqual(JSON.parse(fs.readFileSync(path.join(u.dir, 'update-pending.json'), 'utf8')).target, 200000);
    assert.ok(!u.has('cancel'));
    n++; console.log('  통과: 스크립트가 돌기 시작한 것을 본 뒤에만 앱을 끔');
  }
  // (c)(d) 다음에 켰을 때: 스크립트의 결과를 읽어 한 번 알림 · 되돌린 판은 자동 확인에서 건너뜀
  {
    const T = 5000000;
    const rb = mkU({ marks: { 'result.json': '﻿{"status":"rolledback","why":"no-start","target":5000000}', 'pending.json': { target: T } } });
    assert.ok(/이전 버전으로 되돌렸어요/.test(rb.state().notice));
    assert.ok(!rb.has('result.json') && !rb.has('pending.json') && rb.has('skip.json'));
    rb.net = { fetch: async () => ({ ok: true, json: async () => feedOf(T) }) };
    rb.s = { ...rb.s, status: 'idle', feed: null };
    assert.strictEqual((await rb.check()).status, 'skipped');                    // 자동 확인: 되돌린 판은 권하지 않음
    rb.net = { fetch: async () => ({ ok: true, json: async () => feedOf(T + 3600000) }) };
    assert.strictEqual((await rb.check()).status, 'available');                  // 더 새 판이 나오면 다시 권함
    rb.net = { fetch: async () => ({ ok: true, json: async () => feedOf(T) }) };
    assert.strictEqual((await rb.check({ manual: true })).status, 'available');  // 직접 확인하면 그 판도 다시 권함
    assert.ok(!rb.has('skip.json'));
    rb.ackNotice(); assert.strictEqual(rb.state().notice, '');
    const failed = mkU({ marks: { 'result.json': { status: 'failed', why: 'backup', target: T }, 'pending.json': { target: T } } });
    assert.ok(/업데이트하지 못했어요/.test(failed.state().notice) && /설치 폴더/.test(failed.state().notice) && !failed.has('skip.json'));
    const died = mkU({ marks: { 'pending.json': { target: T } } });               // 결과 없이 '하던 중'만 남고 이 앱은 옛 판 = 스크립트가 끝까지 못 돎
    assert.ok(/업데이트하지 못했어요/.test(died.state().notice));
    const fine = mkU({ own: T, marks: { 'pending.json': { target: T }, 'skip.json': { builtAt: T } } });   // 이 앱이 그 새 판 = 잘 올라옴
    assert.strictEqual(fine.state().notice, ''); assert.ok(!fine.has('pending.json') && !fine.has('skip.json'));
    const noRb = mkU({ marks: { 'result.json': { status: 'failed', why: 'rollback', target: T } } });
    assert.ok(/되돌리지도 못했어요/.test(noRb.state().notice));
    fine.markAlive(); fine.markAlive();
    assert.strictEqual(fs.readFileSync(path.join(fine.dir, 'update-ok'), 'utf8'), String(T));
    n++; console.log('  통과: 지난 결과 읽기 — 되돌림은 알리고 그 판을 건너뜀 · 실패는 알림 · 잘 됐으면 조용히 · 잘 켜짐 표시');
  }
  {
    // 12-19 판 정보는 새 자리(Ky-film)부터 — 404면 옛 자리
    const { Updater } = require('../src/updater');
    const fs = require('fs'), os = require('os'), path = require('path');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'upd-feed-'));
    fs.mkdirSync(path.join(tmp, 'assets')); fs.writeFileSync(path.join(tmp, 'assets', 'build.json'), JSON.stringify({ version: '0', builtAt: 1000 }));
    for (const newOk of [false, true]) {
      const asked = [];
      const net = { fetch: async (url) => {
        asked.push(url);
        const isNew = url.startsWith(FEED_URLS[0]);
        if (isNew && !newOk) return { ok: false, status: 404 };
        return { ok: true, json: async () => ({ version: isNew ? 'new' : 'old', builtAt: 5000 }) };
      } };
      const u = new Updater({ app: { isPackaged: true, getPath: () => tmp }, net, assetsDir: path.join(tmp, 'assets'), autoCheck: () => false, onState: () => {}, quit: () => {} });
      await u.check({ manual: true });
      assert.ok(asked[0].startsWith(FEED_URLS[0]));
      // 12-19 pitwall로 합친 뒤: 새 자리(pitwall)를 먼저 읽고, 못 읽으면 옛 자리(ai-hub)를 읽음
      assert.strictEqual(asked.length, newOk ? 1 : FEED_URLS.length);
      assert.strictEqual(u.state().feed.version, newOk ? 'new' : 'old');
    }
    fs.rmSync(tmp, { recursive: true, force: true });
    n++; console.log('  통과: 판 정보는 목록의 자리부터 차례로(pitwall → ai-hub)');
  }
  console.log(`updater.test.js: ${n}개 통과`);
})().catch((e) => { console.error(e); process.exit(1); });
