'use strict';
// N분 동안 늘어난 사용량 계산 시험 (src/usage-trend.js grow)
const assert = require('assert');
const { grow } = require('../src/usage-trend');
const M = 60000, now = 1000 * M;
let n = 0; const ok = (name, f) => { f(); n++; console.log('  통과:', name); };

ok('창 앞 기록부터: 60분 동안 10→25 = +15', () => {
  const g = grow([[now - 90 * M, 5], [now - 70 * M, 10], [now - 30 * M, 18], [now, 25]], 60, now);
  assert.deepStrictEqual(g, { d: 15, covered: 60, full: true });
});
ok('리셋으로 떨어진 것은 빼지 않음: 90→0→12 = +12', () => {
  const g = grow([[now - 70 * M, 90], [now - 40 * M, 0], [now, 12]], 60, now);
  assert.strictEqual(g.d, 12);
});
ok('켠 지 20분: 처음 기록부터, covered 20', () => {
  const g = grow([[now - 20 * M, 3], [now, 8]], 60, now);
  assert.deepStrictEqual(g, { d: 5, covered: 20, full: false });
});
ok('기록 하나뿐이면 셈하지 않음', () => { assert.strictEqual(grow([[now, 3]], 60, now), null); });
ok('창 안에 새 기록이 없고 앞 기록만 있으면 +0', () => {
  assert.deepStrictEqual(grow([[now - 90 * M, 40]], 60, now), { d: 0, covered: 60, full: true });
});
ok('API 금액(센트) 늘어남', () => { assert.strictEqual(grow([[now - 65 * M, 1200], [now - 10 * M, 1320]], 60, now).d, 120); });
// 추가 API 최근 사용량 줄(1~4줄) — 12-15 01:24
ok('최근 사용량 줄: 구간마다 API 금액만, 24시간 전 기록도 남음', () => {
  const fs = require('fs'), os = require('os'), path = require('path');
  const { createUsageTrend } = require('../src/usage-trend');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trend-'));
  let t = now;
  const tr = createUsageTrend({ dir, clock: () => t });
  const st = (cents, pct) => ({ accounts: [{ id: 'a', usage: { session: { state: 'ok', percent: pct } }, api: { state: 'ok', monthCents: cents } }] });
  t = now - 1520 * M; tr.update(st(1000, 1));   // 25시간 넘게 전(지워져야 함)
  t = now - 1430 * M; tr.update(st(1100, 2));   // 23시간 50분 전
  t = now - 20 * M; tr.update(st(1500, 3));
  t = now; tr.update(st(1530, 4));
  const r = tr.info(0, [15, 60, 1440]);
  assert.strictEqual(r.mins, 0); assert.deepStrictEqual(r.acc, {});
  assert.deepStrictEqual(r.recent.map((x) => x.mins), [15, 60, 1440]);
  assert.strictEqual(r.recent[0].acc.a.d, 30);
  assert.strictEqual(r.recent[1].acc.a.d, 430);
  assert.strictEqual(r.recent[2].acc.a.d, 430);           // 25시간 넘은 기록은 지워져 23시간 50분부터
  assert.strictEqual(r.recent[2].acc.a.full, false);
  assert.ok(!('session' in r.recent[1].acc.a));
  tr.flush();
});
ok('설정: 최근 사용량 줄은 고를 수 있는 값만 1~4개, 틀리면 1시간 한 줄', () => {
  const fs = require('fs'), os = require('os'), path = require('path');
  const { Store, RECENT_SPANS } = require('../src/store');
  assert.deepStrictEqual(RECENT_SPANS.slice(0, 5), [5, 15, 30, 60, 120]); assert.strictEqual(RECENT_SPANS[RECENT_SPANS.length - 1], 1440);
  const st = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'store-')));
  assert.deepStrictEqual(st.settings.recentSpans, [60]);
  st.setSettings({ recentSpans: [5, 1440, 45, 120, 360, 60] });
  assert.deepStrictEqual(st.settings.recentSpans, [5, 1440, 120, 360]);
  st.setSettings({ recentSpans: 'x' });
  assert.deepStrictEqual(st.settings.recentSpans, [60]);
  // 세션 보일 기간 4·5일(12-15 12:04) — 고를 수 없는 값은 기본으로
  st.setSettings({ sessionWindowHours: 120 }); assert.strictEqual(st.settings.sessionWindowHours, 120);
  st.setSettings({ sessionWindowHours: 100 }); assert.strictEqual(st.settings.sessionWindowHours, 24);
  // 칸마다 값(12-15 12:07) — 틀린 값은 버리고, 없으면 기본값을 따름
  const { recentSpansOf, sessionHoursOf } = require('../src/store');
  st.setSettings({ recentSpans: [60], acctOpts: { a: { recentSpans: [5, 999, 1440], sessionWindowHours: 96 }, b: { sessionWindowHours: 7 }, c: 'x' } });
  assert.deepStrictEqual(st.settings.acctOpts, { a: { recentSpans: [5, 1440], sessionWindowHours: 96 } });
  assert.deepStrictEqual(recentSpansOf(st.settings, 'a'), [5, 1440]);
  assert.deepStrictEqual(recentSpansOf(st.settings, 'b'), [60]);
  assert.strictEqual(sessionHoursOf(st.settings, 'a'), 96);
  assert.strictEqual(sessionHoursOf(st.settings, 'b'), 24);
});
console.log(`trend.test.js: ${n}개 통과`);
