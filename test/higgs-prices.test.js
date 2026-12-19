'use strict';
/**
 * higgs-prices.test.js — src/higgs-prices.js의 순수 함수 시험(Electron 없이).
 *   node test/higgs-prices.test.js
 * 확인: 화면이 준 값 → 표(초당 값 · 기본 조건) · 길이를 바꾼 값 · 사용 내역으로 '값이 바뀜' 판단 · 칸에 보일 모델 고르기 · 다시 배울 때
 */
const assert = require('assert');
const os = require('os'); const fs = require('fs'); const path = require('path');
const { HiggsPrices, toTable, costOf, findModel, mismatch, pickModels } = require('../src/higgs-prices');
let passed = 0;
function test(name, fn) { fn(); passed++; console.log('  통과:', name); }

// 12-15 실제 화면에서 읽은 꼴(Seedance 2.5 · Kling 4.0)
const RAW = { models: [
  { name: 'Seedance 2.5', spec: '4K 4s-30s', base: 80, q: [{ q: '480p', d: 5, c: 15, d1: 6, c1: 18 }, { q: '720p', d: 5, c: 35, d1: 6, c1: 42 }, { q: '1080p', d: 5, c: 80, d1: 6, c1: 96 }, { q: '4K', d: 5, c: 140, d1: 6, c1: 168 }], dur: { min: 4, max: 30 } },
  { name: 'Seedance 2.5 Flash', spec: '480p-720p 4s-30s', base: 20, q: [{ q: '720p', d: 5, c: 20, d1: 6, c1: 24 }], dur: { min: 4, max: 30 } },
  { name: 'Kling 4.0', spec: '4K 3s-30s', base: 37.5, q: [{ q: '720p', d: 10, c: 25, d1: 11, c1: 27.5 }, { q: '1080p', d: 10, c: 37.5, d1: 11, c1: 41.25 }], dur: { min: 3, max: 30 } },
  { name: '값 없는 모델', spec: '1080p', base: null, q: [{ q: '1080p', c: null }] },
  { name: '길이 없는 모델', spec: '2K', base: 4, q: [{ q: '2K', c: 4 }] },
] };
const T = toTable(RAW, 1000);

test('표 만들기: 초당 값 · 대표 조건(영상 1080p·5초, 길이 범위 안) · 값 없는 모델은 뺌 · 이미지는 고를 때 화질', () => {
  const img = toTable({ models: [{ name: 'Nano Banana 3', q0: '1K', base: 0.5, q: [{ q: '1K', c: 0.5 }, { q: '4K', c: 2 }] }, { name: 'Z-Image', q0: '', base: 0.15, q: [{ q: '', c: 0.15 }] }] }, 1, 'seed', 'image');
  assert.deepStrictEqual(img.models.map((m) => [m.kind, m.def.q, m.def.c]), [['image', '1K', 0.5], ['image', '', 0.15]]);
  const mm = toTable({ models: [{ name: 'MiniMax H3', dur: { min: 6, max: 15 }, q: [{ q: '2K', d: 6, c: 12, d1: 7, c1: 14 }] }] }, 1).models[0];
  assert.deepStrictEqual(mm.def, { q: '2K', d: 6, c: 12 }, '5초가 안 되는 모델은 가장 짧은 길이');
  assert.deepStrictEqual(T.models.map((m) => m.name), ['Seedance 2.5', 'Seedance 2.5 Flash', 'Kling 4.0', '길이 없는 모델']);
  const s = T.models[0];
  assert.deepStrictEqual(s.def, { q: '1080p', d: 5, c: 80 });
  assert.deepStrictEqual(s.rows.map((r) => r.perSec), [3, 7, 16, 28]);
  assert.strictEqual(T.models[2].rows[1].perSec, 3.75);
  assert.strictEqual(T.models[3].rows[0].perSec, null);
  assert.strictEqual(T.readAt, 1000); assert.strictEqual(T.source, 'hub');
});

test('길이를 바꾼 값: 읽은 길이에서 초당 값만큼', () => {
  const s = T.models[0];
  assert.strictEqual(costOf(s, '1080p'), 80);
  assert.strictEqual(costOf(s, '1080p', 10), 160);
  assert.strictEqual(costOf(s, '480p', 4), 12);
  assert.strictEqual(costOf(T.models[3], '2K', 99), 4);
  assert.strictEqual(costOf(s, '8K'), null);
});

test('내역 이름 → 모델: 같은 이름 · 긴 이름 먼저', () => {
  assert.strictEqual(findModel(T, 'seedance 2.5').name, 'Seedance 2.5');
  assert.strictEqual(findModel(T, 'Seedance 2.5 Flash').name, 'Seedance 2.5 Flash');
  assert.strictEqual(findModel(T, 'Kling 4.0 (video)').name, 'Kling 4.0');
  assert.strictEqual(findModel(T, 'Nano Banana'), null);
});

test('값이 바뀌었나: 표로 설명되는 차감은 괜찮음 · 세 줄 넘게 어긋나면 바뀐 것', () => {
  const h = (feature, credits) => ({ feature, credits, at: 1 });
  // 1080p 5초(80) · 480p 10초(30) · 4K 6초(168) · 720p 5초 두 개(70) · 표에 없는 모델 · 충전(+)
  const ok = [h('Seedance 2.5', -80), h('Seedance 2.5', -30), h('Seedance 2.5', -168), h('Seedance 2.5', -70), h('Nano Banana', -2), h('구독 크레딧 지급됨', 1200)];
  assert.strictEqual(mismatch(T, ok), false);
  // 어떤 화질·길이·개수로도 안 맞는 값(97)이 세 줄
  assert.strictEqual(mismatch(T, [h('Seedance 2.5', -97), h('Seedance 2.5', -97), h('Seedance 2.5', -97)]), true);
  assert.strictEqual(mismatch(T, [h('Seedance 2.5', -97), h('Seedance 2.5', -97)]), false, '두 줄까지는 봐줌');
  assert.strictEqual(mismatch(null, ok), false);
});

test('칸에 보일 모델: 내역에 자주 나온 것부터, 모자라면 표 앞에서', () => {
  const h = (feature) => ({ feature, credits: -10, at: 1 });
  const p = pickModels(T, [h('Kling 4.0'), h('Kling 4.0'), h('Seedance 2.5 Flash')], 3);
  assert.deepStrictEqual(p.map((x) => x.name), ['Kling 4.0', 'Seedance 2.5 Flash', 'Seedance 2.5']);
  assert.deepStrictEqual(p[0], { name: 'Kling 4.0', q: '1080p', d: 5, c: 18.75 }, '대표 조건은 1080p · 5초(읽은 10초 값에서 초당 값으로)');
  // 표에 없는 기능은 내역의 실제 차감(가운데 값)
  const mix = pickModels(T, [{ feature: '업스케일', credits: -4 }, { feature: '업스케일', credits: -6 }, { feature: '업스케일', credits: -5 }, h('Kling 4.0')], 2);
  assert.deepStrictEqual(mix[0], { name: '업스케일', q: '', d: null, c: 5, hist: true });
  assert.strictEqual(mix[1].name, 'Kling 4.0');
  assert.strictEqual(T.models[0].kind, 'video');
  assert.deepStrictEqual(pickModels(T, [], 2).map((x) => x.name), ['Seedance 2.5', 'Seedance 2.5 Flash']);
  assert.deepStrictEqual(pickModels(T, [], 2)[1], { name: 'Seedance 2.5 Flash', q: '720p', d: 5, c: 20 });
  assert.deepStrictEqual(pickModels(null, [], 3), []);
});

test('다시 배울 때: 표 없음 · 처음 표 · 7일 넘음 · 값 어긋남 — 방금 해 봤으면 6시간 쉼', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hp-'));
  const hp = new HiggsPrices(dir, path.join(dir, 'none.json'));
  assert.strictEqual(hp.table, null);
  assert.strictEqual(hp.due([], 10), true);
  hp.table = toTable(RAW, 1000, 'seed'); assert.strictEqual(hp.due([], 2000), true, '처음 표뿐이면 배움');
  hp.table = toTable(RAW, 1000, 'hub'); assert.strictEqual(hp.due([], 2000), false);
  assert.strictEqual(hp.due([], 1000 + 8 * 24 * 3600 * 1000), true);
  const bad = [1, 2, 3].map(() => ({ feature: 'Seedance 2.5', credits: -97 }));
  assert.strictEqual(hp.due(bad, 2000), true);
  hp.lastTry = 2000; assert.strictEqual(hp.due(bad, 3000), false, '6시간 안에는 다시 안 함');
  assert.strictEqual(hp.out().models.length, 4);
});

console.log(`higgs-prices.test 모두 통과 (${passed}개)`);
