'use strict';
/**
 * channel.test.js — 위젯 화면 차례(renderer/widget-channel.js) 시험. 가짜 시계로 시간을 돌림.
 *   node test/channel.test.js
 * 확인(12-13 다시 짬): 쪽 단위 한 줄 차례 · 쪽마다 같은 시간 · 꺼진 화면 빠짐 · 넘기기는 같은 줄에서 앞뒤 ·
 *       화면 고정이면 멈춤 · 세션 화면은 30초 뒤 떠난 쪽으로 · 사건이 끝나면 보던 쪽부터
 */
const assert = require('assert');
const { createChannel } = require('../renderer/widget-channel');

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('  ✓', name); };

function make(o = {}) {
  let t = 1000000;
  const log = [];
  const ch = createChannel({ onChange: (i) => log.push(i), clock: () => t, autoTick: false });
  ch.setPages(6);
  ch.setOptions({ alerts: true, hold: false, home: 'home', screens: [{ id: 'home', on: true, sec: 20 }, { id: 'status', on: true, sec: 20 }, { id: 'calendar', on: true, sec: 20 }], ...o });
  /** ms만큼 250ms씩 흘리며, 화면이 바뀐 시각을 적음 */
  const run = (ms) => { const seen = []; for (let i = 0; i < ms; i += 250) { t += 250; const b = JSON.stringify(ch.current()); ch.tick(); const a = ch.current(); if (JSON.stringify(a) !== b) seen.push([i + 250, a.screen, a.sub]); } return seen; };
  return { ch, run, log, at: () => t };
}

ok('기본 차례: 목록 20초 → 작업 현황 20초 → 달력 20초 → 목록', () => {
  const { ch, run } = make();
  assert.strictEqual(ch.current().screen, 'home');
  assert.deepStrictEqual(run(60000).map((x) => [x[0], x[1]]), [[20000, 'status'], [40000, 'calendar'], [60000, 'home']]);
});
ok('화면마다 머무는 시간 · 꺼진 화면은 빠짐', () => {
  const { ch, run } = make({ screens: [{ id: 'home', on: true, sec: 10 }, { id: 'status', on: false, sec: 20 }, { id: 'calendar', on: true, sec: 30 }] });
  assert.deepStrictEqual(run(79000).map((x) => [x[0], x[1]]), [[10000, 'calendar'], [40000, 'home'], [50000, 'calendar']]);
});
ok('기본 화면이 작업 현황이면 거기서 시작, 차례는 목록 순서대로', () => {
  const { ch, run } = make({ home: 'status', screens: [{ id: 'calendar', on: true, sec: 5 }, { id: 'home', on: true, sec: 5 }, { id: 'status', on: true, sec: 5 }] });
  assert.strictEqual(ch.current().screen, 'status');
  assert.deepStrictEqual(run(15000).map((x) => x[1]), ['calendar', 'home', 'status']);
});
ok('켠 화면이 기본 하나뿐이고 1쪽이면 돌리지 않음', () => {
  const { ch, run } = make({ screens: [{ id: 'home', on: true, sec: 20 }, { id: 'status', on: false, sec: 20 }, { id: 'calendar', on: false, sec: 20 }] });
  assert.deepStrictEqual(run(90000), []);
  assert.strictEqual(ch.current().screen, 'home');
});
ok('쪽 단위 한 줄: 사용량 3쪽·작업 2쪽 → 쪽마다 그 화면 시간(8초)씩 똑같이', () => {
  const { ch, run, log } = make({ screens: [{ id: 'home', on: true, sec: 8 }, { id: 'status', on: true, sec: 8 }, { id: 'calendar', on: false, sec: 8 }] });
  ch.setGroups({ home: 3, status: 2 });
  const seen = run(40000);
  assert.deepStrictEqual(seen, [[8000, 'home', 1], [16000, 'home', 2], [24000, 'status', 0], [32000, 'status', 1], [40000, 'home', 0]]);
  assert.ok(log.some((x) => x.listFlip));
  const c = ch.current();
  assert.deepStrictEqual(c.seq, [{ id: 'home', n: 3 }, { id: 'status', n: 2 }]);
});
ok('사용량 한 화면만 켜도 쪽이 여럿이면 돈다', () => {
  const { ch, run } = make({ screens: [{ id: 'home', on: true, sec: 5 }, { id: 'status', on: false, sec: 5 }, { id: 'calendar', on: false, sec: 5 }] });
  ch.setGroups(2);
  assert.deepStrictEqual(run(10000).map((x) => [x[0], x[2]]), [[5000, 1], [10000, 0]]);
});
ok('넘기기: 같은 줄에서 앞·뒤 쪽 → 넘긴 쪽부터 다시 같은 간격', () => {
  const { ch, run } = make({ screens: [{ id: 'home', on: true, sec: 8 }, { id: 'status', on: true, sec: 8 }, { id: 'calendar', on: true, sec: 8 }] });
  ch.setGroups({ home: 2, status: 1 });
  run(3000);
  ch.flip(1); assert.deepStrictEqual([ch.current().screen, ch.current().sub], ['home', 1]);
  ch.flip(1); assert.strictEqual(ch.current().screen, 'status');
  ch.flip(-1); ch.flip(-1); ch.flip(-1); assert.strictEqual(ch.current().screen, 'calendar');   // 처음에서 앞으로 = 끝
  assert.strictEqual(ch.current().page, 0);
  const seen = run(8000);
  assert.deepStrictEqual(seen.map((x) => [x[0], x[1], x[2]]), [[8000, 'home', 0]]);
});
ok('화면 고정이면 쪽·돌리기 모두 멈춤', () => {
  const { ch, run } = make({ hold: true });
  ch.setGroups({ home: 3, status: 2 });
  assert.deepStrictEqual(run(60000), []);
});
ok('세션 화면은 30초 손대지 않으면 떠났던 쪽으로', () => {
  const { ch, run } = make({ screens: [{ id: 'home', on: true, sec: 8 }, { id: 'status', on: true, sec: 8 }, { id: 'calendar', on: false, sec: 8 }] });
  ch.flip(1); assert.strictEqual(ch.current().screen, 'status');
  ch.goto(2);
  assert.strictEqual(ch.current().screen, 'page');
  const seen = run(31000);
  assert.deepStrictEqual(seen.map((x) => x[1]), ['status']);
});
ok('쪽 수가 줄면 그대로 따라감', () => {
  const { ch, run } = make();
  ch.setGroups(3); ch.flip(1); ch.flip(1);
  assert.strictEqual(ch.current().sub, 2);
  ch.setGroups(2);
  assert.strictEqual(ch.current().sub, 0);
});
ok('사건이 끝나면 보던 쪽부터, 고정 중이면 보던 페이지로', () => {
  const { ch } = make();
  ch.flip(1);   // 작업 현황을 보던 중
  ch.push([{ type: 'reply', prio: 3, at: 1, ms: 5 }]);
  assert.strictEqual(ch.current().screen, 'event');
  return new Promise((r) => setTimeout(r, 30)).then(() => {
    assert.strictEqual(ch.current().screen, 'status');
    const h = make({ hold: true });
    h.ch.goto(3); h.ch.push([{ type: 'reply', prio: 3, at: 1, ms: 5 }]);
    return new Promise((r) => setTimeout(r, 30)).then(() => {
      assert.deepStrictEqual([h.ch.current().screen, h.ch.current().page], ['page', 3]);
      console.log('  ✓ (사건 뒤 확인 끝)');
    });
  });
});

console.log(`channel.test.js: ${n}개 통과`);
