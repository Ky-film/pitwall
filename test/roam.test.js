'use strict';
/**
 * roam.test.js — 캐릭터 돌아다니기 판단(renderer/widget-roam.js) 시험. 무작위는 씨앗으로 재현.
 *   node test/roam.test.js
 * 확인: 씨앗이 같으면 같은 차례 / 멈춤 조건 하나하나 / 홈 반지름·작업 영역 밖 금지 / 걷는 쪽 = 보는 방향 /
 *       한도면 걷지 않음 · 임박이면 더 자주·빠르게 / 홈 근처면 '홈으로' 없음 / 두리번은 방향이 둘 이상일 때만
 */
const assert = require('assert');
const R = require('../renderer/widget-roam');

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('  ✓', name); };

// ── 씨앗 ─────────────────────────────────────────────
ok('씨앗이 같으면 같은 차례, 다르면 다른 차례', () => {
  const a = R.rng(42), b = R.rng(42), c = R.rng(43);
  const xa = Array.from({ length: 5 }, a), xb = Array.from({ length: 5 }, b), xc = Array.from({ length: 5 }, c);
  assert.deepStrictEqual(xa, xb);
  assert.notDeepStrictEqual(xa, xc);
  for (const x of xa) assert.ok(x >= 0 && x < 1);
});

// ── 멈춤 조건 ─────────────────────────────────────────
const base = { enabled: true, style: 'character', widget: true, reduced: false, hold: false, hover: false, pressing: false, event: false, mood: 'normal' };
ok('평소에는 멈출 까닭 없음', () => assert.strictEqual(R.stopReason(base), null));
ok('멈춤 조건마다 까닭', () => {
  const cases = [
    [{ enabled: false }, 'off'], [{ style: 'list' }, 'style'], [{ style: 'strip' }, 'style'], [{ widget: false }, 'hub'],
    [{ reduced: true }, 'reduced'], [{ hold: true }, 'hold'], [{ pressing: true }, 'press'],
    [{ hover: true }, 'hover'], [{ event: true }, 'event'], [{ mood: 'login' }, 'login'],
  ];
  for (const [patch, why] of cases) assert.strictEqual(R.stopReason({ ...base, ...patch }), why, JSON.stringify(patch));
  assert.strictEqual(R.stopReason(null), 'off');
  // 한도·임박은 멈추지 않음(한도는 졸기, 임박은 종종걸음)
  assert.strictEqual(R.stopReason({ ...base, mood: 'limit' }), null);
  assert.strictEqual(R.stopReason({ ...base, mood: 'warn' }), null);
});

// ── 기다리는 시간 ─────────────────────────────────────
ok('얼마나 자주: 가끔 > 보통 > 자주, 임박이면 더 짧게', () => {
  const r = R.rng(7);
  const sample = (c) => Array.from({ length: 400 }, () => R.nextDelay(c, r));
  const avg = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;
  const low = sample({ freq: 'low' }), mid = sample({ freq: 'mid' }), high = sample({ freq: 'high' }), warn = sample({ freq: 'mid', mood: 'warn' });
  for (const [xs, [a, b]] of [[low, R.FREQ.low], [mid, R.FREQ.mid], [high, R.FREQ.high]]) for (const x of xs) assert.ok(x >= a * 1000 && x <= b * 1000);
  assert.ok(avg(low) > avg(mid) && avg(mid) > avg(high));
  assert.ok(avg(warn) < avg(mid) * 0.6);
  for (let i = 0; i < 200; i++) { const d = R.blinkDelay(r); assert.ok(d >= 3000 && d <= 7000); }
});

// ── 행동 고르기 ───────────────────────────────────────
const views3 = ['r', 'f', 'l'];
ok('한도면 졸기만(걷지 않음)', () => {
  const r = R.rng(1);
  for (let i = 0; i < 200; i++) assert.strictEqual(R.nextAction({ mood: 'limit', views: views3 }, r).type, 'doze');
});
ok('평소에는 걷기·두리번·통통이 다 나오고 홈 근처면 홈으로 없음', () => {
  const r = R.rng(2), seen = {};
  for (let i = 0; i < 600; i++) { const a = R.nextAction({ mood: 'normal', views: views3, off: { x: 0, y: 0 } }, r); seen[a.type] = (seen[a.type] || 0) + 1; assert.ok(!a.home); }
  assert.ok(seen.walk > seen.look && seen.look > 0 && seen.hop > 0, JSON.stringify(seen));
});
ok('방향 그림이 하나뿐이면 두리번 없음', () => {
  const r = R.rng(3);
  for (let i = 0; i < 300; i++) assert.notStrictEqual(R.nextAction({ mood: 'normal', views: ['r'] }, r).type, 'look');
});
ok('임박이면 걷기가 더 많고 더 빠름', () => {
  const r = R.rng(4);
  let wN = 0, wW = 0, spN = [], spW = [];
  for (let i = 0; i < 800; i++) {
    const a = R.nextAction({ mood: 'normal', views: views3 }, r); if (a.type === 'walk') { wN++; spN.push(a.speed); }
    const b = R.nextAction({ mood: 'warn', views: views3 }, r); if (b.type === 'walk') { wW++; spW.push(b.speed); }
  }
  assert.ok(wW > wN * 1.3, `${wW} ${wN}`);
  assert.ok(Math.min(...spW) >= R.WALK.trot[0] && Math.max(...spN) <= R.WALK.speed[1]);
});
ok('멀리 나가 있으면 홈으로 가는 걷기가 나오고, 홈 쪽을 향함', () => {
  const r = R.rng(5);
  let home = 0;
  for (let i = 0; i < 400; i++) {
    const a = R.nextAction({ mood: 'normal', views: views3, off: { x: 170, y: 10 } }, r);
    if (a.home) { home++; assert.deepStrictEqual([a.dx, a.dy, a.face], [-170, -10, 'r']); }
  }
  assert.ok(home > 30, String(home));
});

// ── 걷기 ─────────────────────────────────────────────
ok('걷기는 홈 반지름·위아래 범위 안, 거리 40~180, 걷는 쪽을 향함', () => {
  const r = R.rng(6);
  for (let i = 0; i < 2000; i++) {
    const off = { x: Math.round((r() * 2 - 1) * 200), y: Math.round((r() * 2 - 1) * 40) };
    const w = R.pickWalk({ off, mood: 'normal' }, r);
    assert.ok(Math.abs(off.x + w.dx) <= R.RADIUS, JSON.stringify({ off, w }));
    assert.ok(Math.abs(off.y + w.dy) <= R.Y_RANGE, JSON.stringify({ off, w }));
    assert.ok(Math.abs(w.dx) <= R.WALK.dist[1] + 1);
    assert.strictEqual(w.face, w.dx < 0 ? 'r' : w.dx > 0 ? 'l' : 'f');
    assert.ok(w.speed >= 30 && w.speed <= 60);
  }
});
ok('오른쪽 끝에 있으면 대개 왼쪽으로', () => {
  const r = R.rng(8);
  let left = 0;
  for (let i = 0; i < 500; i++) if (R.pickWalk({ off: { x: 150, y: 0 } }, r).dx < 0) left++;
  assert.ok(left > 350, String(left));   // 반지름 75% 자리 → 왼쪽 확률 0.8
});
ok('보는 방향: 왼쪽 걷기 = r, 오른쪽 = l', () => {
  assert.strictEqual(R.facingFor(-10), 'r');
  assert.strictEqual(R.facingFor(10), 'l');
  assert.strictEqual(R.facingFor(0), 'f');
});
ok('두리번 차례는 쓸 수 있는 방향만, 연달아 같은 방향 없음', () => {
  const r = R.rng(9);
  for (let i = 0; i < 300; i++) {
    const seq = R.lookSeq(['r', 'f'], 'r', r);
    assert.ok(seq.length >= 2);
    let last = 'r';
    for (const s of seq) { assert.ok(['r', 'f'].includes(s.view)); assert.notStrictEqual(s.view, last); last = s.view; }
  }
  assert.deepStrictEqual(R.lookSeq(['r'], 'r', r), []);
});

// ── 자리 당기기 (main이 씀) ────────────────────────────
ok('홈 반지름 밖은 반지름 위로 당김', () => {
  const o = R.clampOffset({ x: 300, y: 400 }, { radius: 200 });
  assert.ok(Math.abs(Math.hypot(o.x, o.y) - 200) <= 1);
  assert.deepStrictEqual(R.clampOffset({ x: 50, y: -20 }, { radius: 200 }), { x: 50, y: -20 });
});
ok('작업 영역 밖으로는 절대 안 나감(오른쪽 아래 구석 홈)', () => {
  const area = { x: 0, y: 0, width: 1920, height: 1040 };
  const home = { x: 1920 - 16 - 300, y: 1040 - 16 - 400, width: 300, height: 400 };   // 오른쪽 아래 여백 16
  const r = R.rng(11);
  for (let i = 0; i < 2000; i++) {
    const want = { x: Math.round((r() * 2 - 1) * 400), y: Math.round((r() * 2 - 1) * 400) };
    const o = R.clampOffset(want, { radius: 200, home, area });
    assert.ok(home.x + o.x >= area.x && home.x + o.x + home.width <= area.x + area.width, JSON.stringify({ want, o }));
    assert.ok(home.y + o.y >= area.y && home.y + o.y + home.height <= area.y + area.height, JSON.stringify({ want, o }));
    assert.ok(Math.hypot(o.x, o.y) <= 201);
  }
  assert.deepStrictEqual(R.clampOffset({ x: 100, y: 100 }, { radius: 200, home, area }), { x: 16, y: 16 });
});
ok('둘째 모니터(왼쪽 음수 좌표)에서도', () => {
  const area = { x: -1280, y: 0, width: 1280, height: 760 };
  const home = { x: -1280, y: 300, width: 300, height: 400 };
  assert.deepStrictEqual(R.clampOffset({ x: -150, y: 0 }, { radius: 200, home, area }), { x: 0, y: 0 });
  assert.deepStrictEqual(R.clampOffset({ x: 150, y: 120 }, { radius: 200, home, area }), { x: 150, y: 60 });
});

console.log(`roam.test.js: ${n}개 통과`);
