'use strict';
/**
 * test/settings-apply.test.js — 설정 바꾸기 한 길(src/main/settings-apply.js applySettings)의 뒷일이 빠지지 않는지. 화면 없이 node로: node test/settings-apply.test.js
 *   지키는 것: '칸만 띄우기'(floatFrame)가 다른 값과 한 묶음으로 바뀌어도(설정 초기화 · 되돌리기) 창을 다시 만드는 것과 함께
 *     트레이 메뉴(밝기 · 테마의 고른 표시) · 트레이 풍선말(보일 이름) · 상태 다시 보내기를 한다 — 전에는 창을 다시 만들자마자 끝나 이것들을 건너뜀.
 *   창 다시 만들기는 IPC 답이 나간 뒤(setImmediate)여야 한다 — 답이 오기 전에 옛 창(답을 받을 쪽)을 부수지 않게.
 *   electron과 메인의 옆 모듈(창 · 트레이 · 상태 보내기)은 가짜로 바꿔 끼워, 무엇이 불렸는지만 센다.
 */
const assert = require('assert');
const Module = require('module');
const path = require('path');

let slowNet = false;   // true면 연결 코드 묻기가 끝나지 않음(느린 · 끊긴 연결)
const MAIN = path.join(__dirname, '..', 'src', 'main');
const calls = [];
const note = (name) => (...a) => { calls.push(name); return name === 'trayText' ? 'tip' : name === 'appName' ? 'AI 허브' : undefined; };
// 가짜로 바꿔 끼울 것 — settings-apply.js가 require하는 이름 그대로
const FAKE = {
  electron: { app: { setLoginItemSettings: note('setLoginItemSettings') } },
  [path.join(MAIN, 'status.js')]: {
    appName: note('appName'), stateOut: () => ({}), trayText: note('trayText'), recentForPhone: () => [],
    refreshWebCode: async () => { calls.push('refreshWebCode'); if (slowNet) await new Promise(() => {}); return null; }, broadcast: note('broadcast'),
  },
  [path.join(MAIN, 'room-windows.js')]: { syncRoomWindows: note('syncRoomWindows') },
  [path.join(MAIN, 'hub-window.js')]: { recreateWindow: note('recreateWindow') },
  [path.join(MAIN, 'tray.js')]: { buildTrayMenu: note('buildTrayMenu') },
  [path.join(MAIN, 'cursor-watch.js')]: { kickCursorWatch: note('kickCursorWatch') },
};
const realLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') return FAKE.electron;
  if (parent && request.startsWith('.')) { const f = Module._resolveFilename(request, parent, isMain); if (FAKE[f]) return FAKE[f]; }
  return realLoad.apply(this, arguments);
};

const S = require(path.join(MAIN, 'state.js'));
const { applySettings } = require(path.join(MAIN, 'settings-apply.js'));
Module._load = realLoad;

/** 가짜 저장소 · 읽기 · 폰 · 창 — setSettings는 진짜처럼 합친 새 설정을 돌려줌 */
function fresh(settings) {
  calls.length = 0;
  S.store = { settings: { ...settings }, setSettings(p) { this.settings = { ...this.settings, ...p }; return this.settings; } };
  S.poller = { state: () => ({ accounts: [] }), restartSchedule: note('restartSchedule'), pollSessions: note('pollSessions') };
  S.phone = { lastBody: null, push: async () => calls.push('phone.push') };
  S.win = { isDestroyed: () => false, setTitle: note('win.setTitle'), setAlwaysOnTop: note('win.setAlwaysOnTop') };
  S.tray = { setToolTip: note('tray.setToolTip') };
}
const BASE = { floatFrame: false, mode: 'dark', look: 'basic', appName: '', autoHideBar: false, alwaysOnTop: false, phoneSync: false };
const tick = () => new Promise((r) => setImmediate(r));

let n = 0;
const ok = async (name, fn) => { await fn(); n += 1; console.log(`  통과: ${name}`); };

(async () => {
  await ok('밝기 · 테마만 바뀌면 트레이 메뉴를 다시 짓고 창은 그대로', async () => {
    fresh(BASE);
    await applySettings({ mode: 'light' });
    await tick();
    assert.ok(calls.includes('buildTrayMenu'), '트레이 메뉴를 다시 짓지 않음');
    assert.ok(calls.includes('broadcast'), '상태를 다시 보내지 않음');
    assert.ok(!calls.includes('recreateWindow'), '창을 다시 만들면 안 됨');
  });
  await ok('칸만 띄우기 + 밝기 · 테마 · 이름이 한 묶음(설정 초기화)이어도 뒷일을 다 하고 창을 다시 만듦', async () => {
    fresh({ ...BASE, floatFrame: true, mode: 'light', look: 'glass', appName: '내 허브' });
    const st = await applySettings({ floatFrame: false, mode: 'dark', look: 'basic', appName: '' });
    assert.strictEqual(st.mode, 'dark');
    assert.ok(!calls.includes('recreateWindow'), '창 다시 만들기는 IPC 답이 나간 뒤(setImmediate)여야 함');
    await tick();
    for (const want of ['buildTrayMenu', 'tray.setToolTip', 'refreshWebCode', 'broadcast', 'recreateWindow']) {
      assert.ok(calls.includes(want), `${want}를 건너뜀 — 부른 것: ${calls.join(' · ')}`);
    }
    assert.strictEqual(calls.filter((c) => c === 'recreateWindow').length, 1, '창은 한 번만 다시 만듦');
  });
  await ok('칸만 띄우기만 바뀌어도 창을 한 번 다시 만듦', async () => {
    fresh(BASE);
    await applySettings({ floatFrame: true });
    await tick();
    assert.strictEqual(calls.filter((c) => c === 'recreateWindow').length, 1);
    assert.ok(!calls.includes('buildTrayMenu'), '밝기 · 테마가 그대로면 트레이 메뉴는 그대로');
  });
  await ok('폰 보내기를 켜 둔 채 연결이 느려도 칸만 띄우기는 바로 창을 다시 만듦(네트워크를 기다리지 않음)', async () => {
    fresh({ ...BASE, phoneSync: true });
    slowNet = true;
    await applySettings({ floatFrame: true });
    await tick();
    slowNet = false;
    assert.strictEqual(calls.filter((c) => c === 'recreateWindow').length, 1, '연결을 기다리느라 창을 다시 만들지 않음');
  });
  console.log(`settings-apply: ${n}개 통과`);
})().catch((e) => { console.error('✗', e.message); process.exit(1); });
