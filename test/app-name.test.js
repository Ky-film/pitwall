'use strict';
/**
 * test/app-name.test.js — 이름 바꿈(12-19 AI 허브 → PitwAll): 옛 기본 이름은 비워 로고가 나오고, 직접 지은 이름은 그대로인지
 *   store.js OLD_APP_NAME · 설정 읽기 옮김 / status.js appName(설치 때 넣던 '경일 AI 허브'는 건너뜀)
 * 안전: 밖으로 보내는 동작 없음(임시 폴더의 설정 파일만 읽고 씀)
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Store, OLD_APP_NAME } = require('../src/store');

for (const n of ['AI 허브', '경일 AI 허브', '경일AI허브', 'AI 사용량', '클로드사용량']) assert.ok(OLD_APP_NAME.test(n), n);
for (const n of ['내 허브', 'PitwAll', 'AI 허브 회사용', '경일']) assert.ok(!OLD_APP_NAME.test(n), n);
console.log('  통과: 옛 기본 이름만 골라냄(직접 지은 이름은 건드리지 않음)');

const d = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-name-'));
try {
  fs.writeFileSync(path.join(d, 'settings.json'), JSON.stringify({ appName: '경일 AI 허브' }));
  assert.strictEqual(new Store(d).settings.appName, '', '옛 이름은 비움 → 글자 로고');
  fs.writeFileSync(path.join(d, 'settings.json'), JSON.stringify({ appName: '내 허브' }));
  assert.strictEqual(new Store(d).settings.appName, '내 허브', '직접 지은 이름은 그대로');
  console.log('  통과: 설정 읽기 — 옛 이름은 비우고, 지은 이름은 그대로');
} finally { fs.rmSync(d, { recursive: true, force: true }); }

// status.js appName: 설치 때 넣어 준 옛 이름('경일 AI 허브')은 건너뛰고 PitwAll
const S = require('../src/main/state');
const { appName } = require('../src/main/status');
S.store = { settings: { appName: '' } }; S.phone = { presetAppName: '경일 AI 허브' };
assert.strictEqual(appName(), 'PitwAll');
S.phone = { presetAppName: '회사 PC' }; assert.strictEqual(appName(), '회사 PC');
S.store = { settings: { appName: '내 허브' } }; assert.strictEqual(appName(), '내 허브');
console.log('app-name: 3개 통과');
