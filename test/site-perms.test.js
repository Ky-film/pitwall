// 사이트 권한 시험 — src/site-perms.js (묻는 종류 가리기 · 사이트 이름 · 기억한 값으로 정하기 · 세션 처리기) · src/store.js(sitePerms 정규화)
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { createSitePerms, kindsOf, siteOf, decide, askText, DENY } = require('../src/site-perms');
const { Store } = require('../src/store');
let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('  통과:', name); };

ok('묻는 종류: 마이크 · 카메라는 요청의 mediaTypes로 · 화면 공유 · 위치 · 나머지는 묻지 않음', () => {
  assert.deepStrictEqual(kindsOf('media', { mediaTypes: ['audio'] }), ['mic']);
  assert.deepStrictEqual(kindsOf('media', { mediaTypes: ['video'] }), ['cam']);
  assert.deepStrictEqual(kindsOf('media', { mediaTypes: ['video', 'audio'] }), ['mic', 'cam']);
  assert.deepStrictEqual(kindsOf('media', {}), ['mic', 'cam']);   // 모르면 둘 다
  assert.deepStrictEqual(kindsOf('display-capture'), ['screen']);
  assert.deepStrictEqual(kindsOf('geolocation'), ['geo']);
  for (const p of ['notifications', 'clipboard-sanitized-write', 'clipboard-read', 'fullscreen', 'pointerLock', 'openExternal']) assert.strictEqual(kindsOf(p), null);
  for (const p of ['hid', 'serial', 'usb', 'fileSystem', 'midiSysex']) assert.ok(DENY.has(p));
});
ok('사이트: https의 호스트만 · 이 컴퓨터 주소는 시험 실행에서만', () => {
  assert.strictEqual(siteOf('https://Claude.ai/chat/1?x=1'), 'claude.ai');
  assert.strictEqual(siteOf('https://gemini.google.com:443/app'), 'gemini.google.com');
  for (const u of ['http://example.com/', 'file:///C:/x.html', 'data:text/html,hi', 'about:blank', '', null, 'http://127.0.0.1:8000/']) assert.strictEqual(siteOf(u), null);
  assert.strictEqual(siteOf('http://127.0.0.1:8000/', { loopback: true }), '127.0.0.1');
  assert.strictEqual(siteOf('http://example.com/', { loopback: true }), null);
});
ok('정하기: 거부해 둔 것이 하나라도 있으면 거부 · 다 허용해 뒀으면 허용 · 아니면 안 정한 것만 물음', () => {
  assert.deepStrictEqual(decide({}, ['mic']), { verdict: 'ask', need: ['mic'] });
  assert.deepStrictEqual(decide({ mic: true }, ['mic']), { verdict: 'allow', need: [] });
  assert.deepStrictEqual(decide({ mic: true }, ['mic', 'cam']), { verdict: 'ask', need: ['cam'] });
  assert.strictEqual(decide({ mic: false, cam: true }, ['mic', 'cam']).verdict, 'deny');
  assert.strictEqual(decide(null, ['geo']).verdict, 'ask');
});
ok('확인 창 글', () => {
  assert.strictEqual(askText(['mic']), '마이크를 사용하려고 해요.');
  assert.strictEqual(askText(['mic', 'cam']), '마이크와 카메라를 사용하려고 해요.');
  assert.strictEqual(askText(['screen']), '화면 전체를 공유하려고 해요.');
  assert.strictEqual(askText(['geo']), '위치를 확인하려고 해요.');
});
ok('설정 정규화: 호스트 꼴 · 아는 종류의 참 · 거짓만 남김', () => {
  const st = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'sp-')));
  st.setSettings({ sitePerms: { 'claude.ai': { mic: true, cam: 'yes', etc: true }, 'BAD HOST': { mic: true }, 'x.com': 5, 'y.com': {}, 'z.com': { geo: false } } });
  assert.deepStrictEqual(st.settings.sitePerms, { 'claude.ai': { mic: true }, 'z.com': { geo: false } });
  for (const v of [null, 'x', [], 5]) { st.setSettings({ sitePerms: v }); assert.deepStrictEqual(st.settings.sitePerms, {}); }
});

// 세션 처리기: 가짜 세션 · 가짜 창으로 — 보이는 창은 묻고 기억, 숨은 창은 늘 거부, 나머지 권한은 허용, 기기 접근은 거부
(async () => {
  const st = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'sp-')));
  const asked = [];
  let answer = 0;   // 확인 창의 답: 0 허용 · 1 거부
  const winOf = (o = {}) => ({ isDestroyed: () => false, isVisible: () => o.visible !== false, isMinimized: () => false, isFocusable: () => o.focusable !== false, getOpacity: () => (o.opacity ?? 1), getBounds: () => ({ x: 0, y: 0, width: 10, height: 10 }) });
  const wcOf = (w, url, off = false) => ({ isDestroyed: () => false, isOffscreen: () => off, getURL: () => url, __win: w });
  const perms = createSitePerms({
    store: st, BrowserWindow: { fromWebContents: (wc) => wc.__win }, hostWindowOf: () => null,
    dialog: { showMessageBox: async (_w, o) => { asked.push(`${o.title}|${o.detail.split('\n')[0]}`); return { response: answer }; } },
  });
  let req, chk;
  const ses = { setPermissionRequestHandler: (f) => { req = f; }, setPermissionCheckHandler: (f) => { chk = f; }, setDevicePermissionHandler: () => {}, setDisplayMediaRequestHandler: () => {} };
  perms.guard(ses); perms.guard(ses);   // 두 번 걸어도 한 번만
  const ask = (wc, perm, details) => new Promise((r) => req(wc, perm, r, details));
  const shown = wcOf(winOf(), 'https://claude.ai/chat/1');
  const mic = { mediaTypes: ['audio'], requestingUrl: 'https://claude.ai/chat/1' };
  assert.strictEqual(await ask(shown, 'media', mic), true);
  assert.strictEqual(await ask(shown, 'media', mic), true);
  assert.deepStrictEqual(asked, ['claude.ai|마이크를 사용하려고 해요.']);   // 처음 한 번만 물음
  assert.deepStrictEqual(st.settings.sitePerms, { 'claude.ai': { mic: true } });
  answer = 1;
  assert.strictEqual(await ask(shown, 'geolocation', { requestingUrl: 'https://claude.ai/' }), false);
  assert.strictEqual(await ask(shown, 'geolocation', { requestingUrl: 'https://claude.ai/' }), false);
  assert.strictEqual(asked.length, 2);                                       // 거부도 기억
  assert.strictEqual(st.settings.sitePerms['claude.ai'].geo, false);
  // 같은 것을 동시에 두 번 청하면 확인 창은 하나
  answer = 0;
  const both = await Promise.all([ask(shown, 'media', { mediaTypes: ['video'], requestingUrl: 'https://claude.ai/' }), ask(shown, 'media', { mediaTypes: ['video'], requestingUrl: 'https://claude.ai/' })]);
  assert.deepStrictEqual(both, [true, true]); assert.strictEqual(asked.length, 3);
  // 숨은 창(안 보임 · 투명 · 초점 못 받음 · 화면 밖 그리기)은 허용해 둔 사이트라도 거부, 묻지도 않음
  for (const wc of [wcOf(winOf({ visible: false }), 'https://claude.ai/'), wcOf(winOf({ opacity: 0 }), 'https://claude.ai/'), wcOf(winOf({ focusable: false }), 'https://claude.ai/'), wcOf(winOf(), 'https://claude.ai/', true), wcOf(null, 'https://claude.ai/')])
    assert.strictEqual(await ask(wc, 'media', mic), false);
  assert.strictEqual(asked.length, 3);
  // https가 아닌 쪽은 묻지 않고 거부 · 나머지 권한은 허용 · 기기 접근은 거부
  assert.strictEqual(await ask(wcOf(winOf(), 'http://example.com/'), 'media', { mediaTypes: ['audio'], requestingUrl: 'http://example.com/' }), false);
  for (const p of ['notifications', 'clipboard-sanitized-write', 'fullscreen', 'pointerLock']) assert.strictEqual(await ask(shown, p, {}), true);
  for (const p of ['hid', 'serial', 'usb', 'fileSystem', 'midiSysex']) assert.strictEqual(await ask(shown, p, {}), false);
  // 미리 묻기: 거부해 둔 것만 '안 됨'
  assert.strictEqual(chk(shown, 'geolocation', 'https://claude.ai', {}), false);
  assert.strictEqual(chk(shown, 'media', 'https://claude.ai', { mediaType: 'audio' }), true);
  assert.strictEqual(chk(shown, 'media', 'https://new.example', { mediaType: 'audio' }), true);   // 아직 안 정함 → 요청이 오면 물음
  assert.strictEqual(chk(shown, 'usb', 'https://claude.ai', {}), false);
  assert.strictEqual(chk(shown, 'notifications', 'https://claude.ai', {}), true);
  // 초기화
  assert.strictEqual(perms.reset(), 1); assert.deepStrictEqual(st.settings.sitePerms, {});
  assert.strictEqual(await ask(shown, 'media', mic), true); assert.strictEqual(asked.length, 4);   // 다시 물음
  n++; console.log('  통과: 세션 처리기 — 처음 한 번만 묻고 기억 · 숨은 창은 거부 · 기기 접근 거부 · 초기화');
  console.log(`site-perms.test.js: ${n}개 통과`);
})().catch((e) => { console.error(e); process.exit(1); });
