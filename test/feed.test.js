'use strict';
/**
 * feed.test.js — renderer/widget-feed.js(위젯 채널과 알림 판단) 시험. 시간은 인자로 돌린다.
 *   node test/feed.test.js
 * 확인: 문턱은 리셋 창 하나에 한 번만 · 답변 감지 · 리셋(숫자·시각) · 바닥 시각 추정 · 급한 계정 규칙 ·
 *       로그인 풀림 · 갱신 실패 · 오래 작업 중 · 지금 쓰면 이득 · 제안 끄기 · 첫 판은 조용히
 */
const assert = require('assert');
const F = require('../renderer/widget-feed');

const MIN = 60000, H = 60 * MIN;
const T0 = Date.UTC(2026, 11, 12, 3, 0, 0);
let passed = 0;
function test(name, fn) { fn(); passed++; console.log('  통과:', name); }

/** 계정 하나(poller 상태 꼴) */
function acc(id, { p5 = null, pw = 20, r5 = T0 + 3 * H, rw = T0 + 90 * H, status = 'ok', sessions = [], fetchedAt = null, idle = false, name } = {}) {
  return {
    id, name: name || `계정 ${id}`, status, fetchedAt,
    usage: status === 'auth' && p5 === null ? null : {
      session: idle ? { state: 'idle' } : p5 === null ? { state: 'none' } : { state: 'ok', percent: p5, resetsAt: r5 },
      weekly: { state: 'ok', percent: pw, resetsAt: rw },
    },
    sessions,
  };
}
const snap = (accounts, iv = 180) => F.snapshot({ accounts, settings: { intervalSec: iv }, lastPollAt: T0 });

/** 차례대로 상태를 넣으며 사건을 모음 */
function run(steps, opts) {
  let prev = null, memo = F.newMemo(); const all = [];
  for (const [now, accounts] of steps) {
    const next = snap(accounts);
    const r = F.detect(prev, next, now, memo, opts);
    memo = r.memo; prev = next; all.push(r.events);
  }
  return { all, memo, last: prev };
}
const types = (evs) => evs.map((e) => `${e.type}${e.step ? ':' + e.step : ''}`);

test('첫 판은 기준만 잡고 사건을 내지 않음(이미 85%여도)', () => {
  const { all, memo } = run([[T0, [acc('a', { p5: 85 })]]]);
  assert.deepStrictEqual(all[0], []);
  assert.deepStrictEqual(memo.win['a:5h'].fired.sort((x, y) => x - y), [50, 60, 70, 80]);
});

test('50·60·70은 usage-info, 건너뛰면 가장 높은 하나만', () => {
  const { all } = run([[T0, [acc('a', { p5: 40 })]], [T0 + MIN, [acc('a', { p5: 52 })]], [T0 + 2 * MIN, [acc('a', { p5: 75 })]]]);
  assert.deepStrictEqual(types(all[1]), ['usage-info:50']);
  assert.deepStrictEqual(types(all[2]), ['usage-info:70']);
  assert.strictEqual(all[2][0].level, 'info');
  assert.strictEqual(all[2][0].ms, 5000);
});

test('같은 문턱은 리셋 창 하나에 한 번만 — 내려갔다 다시 넘어도 안 냄, 리셋 시각이 조금 흔들려도 같은 창', () => {
  const { all } = run([
    [T0, [acc('a', { p5: 40 })]],
    [T0 + MIN, [acc('a', { p5: 61 })]],
    [T0 + 2 * MIN, [acc('a', { p5: 55, r5: T0 + 3 * H + 30000 })]],
    [T0 + 3 * MIN, [acc('a', { p5: 62, r5: T0 + 3 * H - 20000 })]],
  ]);
  assert.deepStrictEqual(types(all[1]), ['usage-info:60']);
  assert.deepStrictEqual(all[2], []);
  assert.deepStrictEqual(all[3], []);
});

test('새 리셋 창이면 같은 문턱을 다시 냄', () => {
  const { all } = run([
    [T0, [acc('a', { p5: 40 })]],
    [T0 + MIN, [acc('a', { p5: 61 })]],
    [T0 + 3 * H + MIN, [acc('a', { p5: 5, r5: T0 + 8 * H })]],
    [T0 + 3 * H + 2 * MIN, [acc('a', { p5: 63, r5: T0 + 8 * H })]],
  ]);
  assert.deepStrictEqual(types(all[3]), ['usage-info:60']);
});

test('5시간·주간은 따로 센다', () => {
  const { all } = run([[T0, [acc('a', { p5: 10, pw: 45 })]], [T0 + MIN, [acc('a', { p5: 51, pw: 51 })]]]);
  assert.deepStrictEqual(all[1].map((e) => `${e.kind}:${e.step}`).sort(), ['5h:50', 'wk:50']);
});

test('80은 주의, 90·95는 긴급, 100은 limit — 추천은 쓸 수 있는 계정 중 가장 낮은 것', () => {
  const others = [acc('b', { p5: 30, pw: 40 }), acc('c', { p5: 10, pw: 12 }), acc('d', { status: 'auth' }), acc('e', { p5: 100, pw: 5 })];
  const { all } = run([
    [T0, [acc('a', { p5: 70 }), ...others]],
    [T0 + MIN, [acc('a', { p5: 81 }), ...others]],
    [T0 + 2 * MIN, [acc('a', { p5: 91 }), ...others]],
    [T0 + 3 * MIN, [acc('a', { p5: 100 }), ...others]],
  ]);
  assert.strictEqual(all[1][0].type, 'usage-warn'); assert.strictEqual(all[1][0].level, 'caution');
  assert.strictEqual(all[2][0].level, 'urgent'); assert.strictEqual(all[2][0].ms, 9000);
  assert.strictEqual(all[3][0].type, 'limit'); assert.strictEqual(all[3][0].level, 'urgent');
  assert.strictEqual(all[1][0].suggest.id, 'c');
  assert.strictEqual(all[3][0].suggest.id, 'c');
});

test('바닥 시각 추정: 30분 기록으로 속도 → 리셋 전에 바닥나면 beforeReset', () => {
  // 10분에 10%씩 → 82%에서 18% 남음 → 18분 뒤 바닥, 리셋은 3시간 뒤
  const steps = [[T0, [acc('a', { p5: 52 })]]];
  for (let i = 1; i <= 3; i++) steps.push([T0 + i * 10 * MIN, [acc('a', { p5: 52 + i * 10, fetchedAt: T0 + i * 10 * MIN })]]);
  const { all } = run(steps);
  const warn = all[3].find((e) => e.type === 'usage-warn');
  assert.ok(warn, '임박 사건');
  // 첫 점은 fetchedAt 없이 T0 → 52%, 마지막 82% @ +30분 → 1%/분
  assert.strictEqual(warn.exhaustAt, T0 + 30 * MIN + 18 * MIN);
  assert.strictEqual(warn.beforeReset, true);
  // 리셋이 더 이르면 beforeReset=false
  const e2 = F.estimate([[T0, 50], [T0 + 10 * MIN, 60]], T0 + 20 * MIN);
  assert.strictEqual(e2.beforeReset, false);
  // 기록이 3분 안 되면 추정 안 함 · 줄어들면 추정 안 함
  assert.strictEqual(F.estimate([[T0, 50], [T0 + 2 * MIN, 60]], null), null);
  assert.strictEqual(F.estimate([[T0, 60], [T0 + 10 * MIN, 50]], null), null);
});

test('리셋: 한도였던 계정이 100 밑으로 / 리셋 시각이 지나면(읽기 전이어도) 한 번', () => {
  const a = run([[T0, [acc('a', { p5: 95 })]], [T0 + MIN, [acc('a', { p5: 100 })]], [T0 + 3 * H + MIN, [acc('a', { p5: 2, r5: T0 + 8 * H })]]]);
  assert.deepStrictEqual(types(a.all[1]), ['limit:100']);
  assert.deepStrictEqual(types(a.all[2]), ['reset']);
  // 시각만 지남(같은 낡은 숫자로 확인) → 리셋 한 번, 그 뒤 같은 낡은 숫자로 limit를 다시 내지 않음
  const b = run([[T0, [acc('a', { p5: 100 })]], [T0 + 3 * H + 10000, [acc('a', { p5: 100 })]], [T0 + 3 * H + 40000, [acc('a', { p5: 100 })]]]);
  assert.deepStrictEqual(types(b.all[1]), ['reset']);
  assert.deepStrictEqual(b.all[2], []);
});

test('답변 감지: 작업 중 → 끝(세션 id 기준), 걸린 시간·다른 작업 수', () => {
  const s = (id, state, title = '표 정리') => ({ id, kind: 'chat', title, state, at: T0 });
  const { all, memo } = run([
    [T0, [acc('a', { p5: 10, sessions: [s('x', 'running'), s('y', 'running', '다른 방')] })]],
    [T0 + 160000, [acc('a', { p5: 10, sessions: [s('x', 'unread'), s('y', 'running', '다른 방')] })]],
    [T0 + 200000, [acc('a', { p5: 10, sessions: [s('x', 'unread'), s('y', 'running', '다른 방')] })]],
  ]);
  assert.deepStrictEqual(types(all[1]), ['reply']);
  assert.strictEqual(all[1][0].session.title, '표 정리');
  assert.strictEqual(all[1][0].took, 160000);
  assert.strictEqual(all[1][0].others, 1);
  assert.deepStrictEqual(all[2], [], '같은 끝을 두 번 내지 않음');
  assert.strictEqual(F.recentCounts(memo, T0 + 200000).replies, 1);
  assert.strictEqual(F.dur(160000), '2분 40초');
});

test('세션 목록을 아직 못 읽은 판(null)은 답으로 보지 않음', () => {
  const s = { id: 'x', kind: 'chat', title: 't', state: 'running' };
  const a1 = acc('a', { p5: 10, sessions: [s] }); const a2 = acc('a', { p5: 10 }); a2.sessions = null;
  const { all } = run([[T0, [a1]], [T0 + MIN, [a2]]]);
  assert.deepStrictEqual(all[1], []);
});

test('로그인 풀림(잘 읽히던 계정만) · 갱신 실패가 주기×2 넘게 · 제안 끄기', () => {
  const r = run([[T0, [acc('a', { p5: 10, fetchedAt: T0 })]], [T0 + MIN, [acc('a', { p5: 10, status: 'auth' })]], [T0 + 2 * MIN, [acc('a', { p5: 10, status: 'auth' })]]]);
  assert.deepStrictEqual(types(r.all[1]), ['login-lost']);
  assert.deepStrictEqual(r.all[2], []);
  const st = run([[T0, [acc('a', { p5: 10, fetchedAt: T0 })]], [T0 + 4 * MIN, [acc('a', { p5: 10, status: 'error', fetchedAt: T0 })]], [T0 + 7 * MIN, [acc('a', { p5: 10, status: 'error', fetchedAt: T0 })]]]);
  assert.deepStrictEqual(st.all[1], [], '주기 3분 × 2 = 6분 안');
  assert.deepStrictEqual(types(st.all[2]), ['stale']);
  const off = run([[T0, [acc('a', { p5: 10, fetchedAt: T0 })]], [T0 + 7 * MIN, [acc('a', { p5: 10, status: 'error', fetchedAt: T0 })]]], { suggest: false });
  assert.deepStrictEqual(off.all[1], []);
});

test('오래 작업 중(25분) · 지금 쓰면 이득(창마다 한 번)', () => {
  const s = { id: 'x', kind: 'code', title: '긴 작업', state: 'running' };
  const r = run([[T0, [acc('a', { p5: 10, sessions: [s] })]], [T0 + 26 * MIN, [acc('a', { p5: 10, sessions: [s] })]], [T0 + 30 * MIN, [acc('a', { p5: 10, sessions: [s] })]]]);
  assert.deepStrictEqual(types(r.all[1]), ['stuck']);
  assert.deepStrictEqual(r.all[2], []);
  const w = run([[T0, [acc('a', { p5: 20, r5: T0 + 2 * H })]], [T0 + 70 * MIN, [acc('a', { p5: 25, r5: T0 + 2 * H })]], [T0 + 80 * MIN, [acc('a', { p5: 26, r5: T0 + 2 * H })]]]);
  assert.deepStrictEqual(types(w.all[1]), ['idle-waste']);
  assert.deepStrictEqual(w.all[2], []);
  // 120분 남았을 때 한 번, 60분 남았을 때 한 번 더 — 그 사이와 그 뒤에는 다시 내지 않음(12-16 03:55)
  const R = T0 + 4 * H;
  const e = run([[T0, [acc('a', { p5: 10, r5: R })]], [T0 + 125 * MIN, [acc('a', { p5: 12, r5: R })]], [T0 + 150 * MIN, [acc('a', { p5: 12, r5: R })]],
    [T0 + 185 * MIN, [acc('a', { p5: 15, r5: R })]], [T0 + 200 * MIN, [acc('a', { p5: 15, r5: R })]]]);
  assert.deepStrictEqual(types(e.all[1]), ['idle-waste']);   // 115분 남음
  assert.deepStrictEqual(e.all[2], []);                      // 90분 남음 — 같은 단계
  assert.deepStrictEqual(types(e.all[3]), ['idle-waste']);   // 55분 남음
  assert.deepStrictEqual(e.all[4], []);
  assert.notStrictEqual(e.all[1][0].id, e.all[3][0].id);     // 두 알림은 서로 다른 것으로 셈
});

test('급한 계정: ① 바닥 빠른 순 ② 큰 값·작업 중 ③ 한도 제외 ④ 로그인 제외 · 고정', () => {
  const run1 = { id: 'r', state: 'running', title: 't' };
  const memo = F.newMemo();
  const s1 = snap([acc('a', { p5: 70 }), acc('b', { p5: 40, pw: 70, sessions: [run1] }), acc('c', { p5: 100 }), acc('d', { status: 'auth' })]);
  // ② 둘 다 70 → 작업 중인 b
  assert.deepStrictEqual(F.pickUrgent(s1, memo, T0), { id: 'b', reason: 'usage' });
  // ① a가 리셋 전에 바닥날 기록이 있으면 a
  memo.hist['a:5h'] = [[T0 - 20 * MIN, 50], [T0, 70]];
  const u = F.pickUrgent(s1, memo, T0);
  assert.strictEqual(u.id, 'a'); assert.strictEqual(u.reason, 'exhaust');
  // ③ 모두 한도 → limit / ④ 모두 로그인 → login
  assert.strictEqual(F.pickUrgent(snap([acc('c', { p5: 100 }), acc('d', { status: 'auth' })]), memo, T0).reason, 'limit');
  assert.strictEqual(F.pickUrgent(snap([acc('d', { status: 'auth' })]), memo, T0).reason, 'login');
  // 고정
  assert.deepStrictEqual(F.pickUrgent(s1, memo, T0, 'c'), { id: 'c', reason: 'pinned' });
});

test('표정: normal · warn(80~99) · limit(쓸 수 있는 계정 없음) · login(모두 로그인 필요)', () => {
  const m = F.newMemo();
  const mood = (accs) => { const s = snap(accs); return F.moodOf(s, F.pickUrgent(s, m, T0)); };
  assert.strictEqual(mood([acc('a', { p5: 30 })]), 'normal');
  // 12-12 07:2x 상황별: 일하는 중이 아니면 웃음, 일하는 중이면 집중, 일하는 계정이 80%↑이면 땀, 10분 조용하면 졸림
  const run = [{ id: 's1', state: 'running', title: 'x', at: T0 }];
  assert.strictEqual(mood([acc('a', { p5: 85 }), acc('b', { p5: 20 })]), 'normal');
  assert.strictEqual(mood([acc('a', { p5: 30, sessions: run }), acc('b', { p5: 20 })]), 'focus');
  assert.strictEqual(mood([acc('a', { p5: 85, sessions: run }), acc('b', { p5: 20 })]), 'warn');
  { const s = snap([acc('a', { p5: 30 })]);
    assert.strictEqual(F.moodOf(s, F.pickUrgent(s, m, T0), T0, { since: T0 - 11 * MIN, recent: [] }), 'sleepy');
    assert.strictEqual(F.moodOf(s, F.pickUrgent(s, m, T0), T0, { since: T0 - 11 * MIN, recent: [[T0 - 2 * MIN, 'reply']] }), 'normal'); }
  assert.strictEqual(mood([acc('a', { p5: 100 }), acc('d', { status: 'auth' })]), 'limit');
  assert.strictEqual(mood([acc('d', { status: 'auth' })]), 'login');
  assert.strictEqual(mood([]), 'normal');
});

test('숨긴 계정은 판단에서 빠짐 · 깨진 기록도 받아 줌', () => {
  const a = acc('a', { p5: 90 }); a.hidden = true;
  assert.strictEqual(F.snapshot({ accounts: [a] }).accounts.length, 0);
  const m = F.fixMemo({ win: 'x', run: { q: { since: 1, acc: 'z' } } });
  assert.deepStrictEqual(m.win, {}); assert.ok(m.run.q);
});

test('바탕 화면 알림 글', () => {
  const t = F.eventText({ type: 'usage-warn', name: '계정 2', label: '5시간', p: 86, exhaustAt: T0 + 38 * MIN, beforeReset: true, resetsAt: T0 + 101 * MIN, suggest: { name: '계정 1', p: 31 } }, T0);
  assert.strictEqual(t.title, '계정 2 · 5시간 한도 임박 · 86%');
  assert.strictEqual(t.body, '이 속도면 38분 뒤 소진 · 리셋까지 1시간 41분 · 다른 계정 추천: 계정 1 (31% 사용)');
});

test('갱신 임박(Higgsfield): 갱신일이 정한 날 수 안으로 들어오면 그 갱신일에 한 번 · 첫 판은 조용히 · 0이면 끔 · 생성 끝 글', () => {
  const DAY = 24 * 60 * MIN;
  const hg = (renewAt) => ({ id: 'h', name: '힉스', service: 'higgsfield', status: 'ok', usage: { session: { state: 'ok', percent: 10, resetsAt: null, left: 900, total: 1200, renewAt }, weekly: { state: 'none' } }, sessions: [] });
  const sn = (renewAt, days = 3) => F.snapshot({ accounts: [hg(renewAt)], settings: { intervalSec: 180, higgsRenewDays: days }, lastPollAt: T0 });
  const soon = (r) => r.events.filter((e) => e.type === 'renew-soon');
  let r = F.detect(null, sn(T0 + 2 * DAY), T0, null); assert.strictEqual(soon(r).length, 0, '첫 판은 조용히');
  let memo = r.memo, prev = sn(T0 + 2 * DAY);
  r = F.detect(prev, sn(T0 + 2 * DAY), T0 + 3 * MIN, memo); assert.strictEqual(soon(r).length, 1); memo = r.memo;
  r = F.detect(prev, sn(T0 + 2 * DAY), T0 + 6 * MIN, memo); assert.strictEqual(soon(r).length, 0, '같은 갱신일은 한 번만');
  r = F.detect(sn(T0 + 9 * DAY), sn(T0 + 9 * DAY), T0, F.newMemo()); assert.strictEqual(soon(r).length, 0, '아직 멂');
  r = F.detect(sn(T0 + 2 * DAY, 0), sn(T0 + 2 * DAY, 0), T0, F.newMemo()); assert.strictEqual(soon(r).length, 0, '0 = 끔');
  assert.strictEqual(F.eventText({ type: 'renew-soon', name: '힉스', renewAt: T0 + 2 * DAY, left: 900 }, T0).body, '2일 뒤 갱신 · 남은 크레딧 900 (이월 안 됨)');
  assert.strictEqual(F.eventText({ type: 'reply', name: '힉스', session: { kind: 'higgsfield', title: 'paper boat' }, took: 65000 }, T0).title, '힉스 · 생성 끝');
});

test('크레딧 적음(Higgsfield): 기준 이하로 내려갈 때 한 번 · 다시 채워지면 풀림 · 첫 판은 조용히', () => {
  const hg = (left) => ({ id: 'h', name: '힉스', service: 'higgsfield', status: 'ok', usage: { session: { state: 'ok', percent: 10, resetsAt: null, left, total: 1200 }, weekly: { state: 'none' } }, sessions: [] });
  const sn = (left, lim = 200) => F.snapshot({ accounts: [hg(left)], settings: { intervalSec: 180, higgsLowCredits: lim }, lastPollAt: T0 });
  const low = (r) => r.events.filter((e) => e.type === 'credits-low');
  let prev = null, memo = null, r;
  r = F.detect(prev, sn(900), T0, memo); assert.strictEqual(low(r).length, 0); prev = sn(900); memo = r.memo;
  r = F.detect(prev, sn(180), T0 + MIN, memo); assert.strictEqual(low(r).length, 1); assert.strictEqual(low(r)[0].left, 180); assert.strictEqual(low(r)[0].limit, 200); prev = sn(180); memo = r.memo;
  r = F.detect(prev, sn(120), T0 + 2 * MIN, memo); assert.strictEqual(low(r).length, 0, '같은 적음은 한 번만'); prev = sn(120); memo = r.memo;
  r = F.detect(prev, sn(1200), T0 + 3 * MIN, memo); assert.strictEqual(low(r).length, 0); prev = sn(1200); memo = r.memo;
  r = F.detect(prev, sn(150), T0 + 4 * MIN, memo); assert.strictEqual(low(r).length, 1, '채워진 뒤 다시 적어지면 또 알림');
  // 기준을 바꾸면 그 값으로: 900은 기준 1000 이하
  r = F.detect(sn(1100, 1000), sn(900, 1000), T0, null); assert.strictEqual(low(r).length, 1);
  // 켤 때 이미 적으면(첫 판) 알리지 않음
  r = F.detect(null, sn(50), T0, null); assert.strictEqual(low(r).length, 0);
  assert.strictEqual(F.eventText({ type: 'credits-low', name: '힉스', left: 180, limit: 200 }, T0).body, '남은 크레딧 180 · 기준 200 이하');
  assert.ok(F.OS_TYPES.includes('credits-low'));
});

console.log(`feed.test 모두 통과 (${passed}개)`);
