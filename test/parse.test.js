'use strict';
/**
 * parse.test.js — claude-api.js의 '해석' 부분 시험. (node test/parse.test.js)
 * 실제 응답을 아직 직접 보지 못해서, 공개된 형식 설명(limits 배열 / 옛 평평한 칸)대로 만든 표본으로 시험한다.
 * 실제 계정으로 '원본 보기'를 한 뒤 그 응답을 표본에 더하면 더 확실해진다.
 */
const assert = require('assert');
const { parseUsage, planOf, pickChatOrg } = require('../src/claude-api');

let passed = 0;
const t = (name, fn) => { fn(); passed++; console.log('  통과:', name); };

// 1) 프로: limits 배열에 session·weekly_all·Fable
t('프로 — 세 칸 다 있음', () => {
  const u = parseUsage({
    limits: [
      { kind: 'session', percent: 72, resets_at: '2026-12-11T06:00:00Z' },
      { kind: 'weekly_all', percent: 58, resets_at: '2026-12-15T00:00:00Z' },
      { kind: 'weekly_scoped', percent: 12, resets_at: '2026-12-15T00:00:00Z', scope: { model: { display_name: 'Fable' } } },
    ],
  }, 'Pro');
  assert.deepStrictEqual(u.session, { state: 'ok', percent: 72, resetsAt: Date.parse('2026-12-11T06:00:00Z') });
  assert.strictEqual(u.weekly.percent, 58);
  assert.strictEqual(u.fable.percent, 12);
});

// 2) 울트라: session 항목이 없음 → 5시간 '한도 없음'
t('울트라 — 5시간 한도 없음', () => {
  const u = parseUsage({
    limits: [
      { kind: 'weekly_all', percent: 31, resets_at: '2026-12-15T00:00:00Z' },
      { kind: 'weekly_scoped', percent: 44, resets_at: '2026-12-15T00:00:00Z', scope: { model: { display_name: 'Fable' } } },
    ],
    five_hour: null,
  }, 'Ultra');
  assert.deepStrictEqual(u.session, { state: 'none' });
  assert.strictEqual(u.weekly.percent, 31);
  assert.strictEqual(u.fable.percent, 44);
});

// 3) 프로인데 session이 빠짐(5시간 창 시작 전일 수 있음) → '쉬는 중'
t('프로 — 5시간 창 시작 전', () => {
  const u = parseUsage({ limits: [{ kind: 'weekly_all', percent: 5, resets_at: null }] }, 'Pro');
  assert.deepStrictEqual(u.session, { state: 'idle' });
  assert.deepStrictEqual(u.weekly, { state: 'ok', percent: 5, resetsAt: null });
  assert.deepStrictEqual(u.fable, { state: 'unknown' });
});

// 4) 옛 모양만 있는 응답
t('옛 평평한 칸만', () => {
  const u = parseUsage({
    five_hour: { utilization: 50, resets_at: '2026-01-22T09:00:00Z' },
    seven_day: { utilization: 25, resets_at: '2026-01-22T19:00:00Z' },
  }, 'Max');
  assert.strictEqual(u.session.percent, 50);
  assert.strictEqual(u.weekly.percent, 25);
  assert.strictEqual(u.fable.state, 'unknown');
});

// 5) 100 넘는 값은 100으로, 무료(전부 null)는 정보 없음
t('경계값', () => {
  const u = parseUsage({ limits: [{ kind: 'session', percent: 130, resets_at: null }] }, 'Pro');
  assert.strictEqual(u.session.percent, 100);
  const f = parseUsage({ five_hour: null, seven_day: null }, 'Free');
  assert.strictEqual(f.weekly.state, 'unknown');
});

// 6) 요금제 이름
t('요금제 이름', () => {
  assert.strictEqual(planOf({ rate_limit_tier: 'default_claude_max_20x' }), 'Ultra');
  assert.strictEqual(planOf({ rate_limit_tier: 'default_claude_max_5x' }), 'Max');
  assert.strictEqual(planOf({ rate_limit_tier: 'default_claude_ai', capabilities: ['chat', 'claude_pro'] }), 'Pro');
  assert.strictEqual(planOf({ rate_limit_tier: 'something_new' }), null);
});

// 7) 채팅 조직 고르기
t('조직 고르기', () => {
  const org = pickChatOrg([{ uuid: 'a', capabilities: ['api'] }, { uuid: 'b', capabilities: ['chat'] }]);
  assert.strictEqual(org.uuid, 'b');
});

console.log(`\n${passed}개 통과`);

// 8) 계정 이름 (0.2) — /api/account 응답 모양은 직접 보지 못해 여러 모양을 받아 줌
const { accountNameOf } = require('../src/claude-api');
assert.strictEqual(accountNameOf({ display_name: '샘플', email_address: 'a@b.c' }), '샘플');
assert.strictEqual(accountNameOf({ account: { full_name: 'Kyungil Choi' } }), 'Kyungil Choi');
assert.strictEqual(accountNameOf({ email_address: 'a@b.c' }), 'a@b.c');
assert.strictEqual(accountNameOf(null), null);
console.log('  통과: 계정 이름');

// 9) 0.3판 — 세션·구독·API (2026-12-11 계정 1 실제 응답 모양으로 만든 표본)
const X = require('../src/extras');
const NOW = Date.parse('2026-12-11T01:30:00Z');
const since = NOW - 3 * 3600 * 1000;
const chats = X.parseChats([
  { name: '계정별 사용량 대시보드', updated_at: '2026-12-11T01:25:16Z', live_status: 'running' },
  { name: '사용량 및 토큰 확인', updated_at: '2026-12-11T01:23:37Z' },
  { name: '모니터 밝기', updated_at: '2026-12-07T22:11:39Z' },            // 기간 밖 → 빠짐
  { name: '보관된 것', updated_at: '2026-12-11T01:00:00Z', is_archived: true }, // 보관 → 빠짐
], since);
assert.deepStrictEqual(chats.map(c => [c.title, c.state]), [['계정별 사용량 대시보드', 'running'], ['사용량 및 토큰 확인', 'stopped']]);
const code = X.parseCodeSessions([
  { title: '하드지도 개발 인계', status: 'active', connection_status: 'connected', worker_status: 'idle', environment_kind: 'bridge', last_event_at: '2026-12-10T23:50:44Z' },
  { title: '일하는 세션', status: 'active', connection_status: 'connected', worker_status: 'running', environment_kind: 'bridge', last_event_at: '2026-12-11T01:29:00Z' },
  { title: '보관', status: 'archived', connection_status: 'disconnected', worker_status: 'idle', environment_kind: 'bridge', last_event_at: '2026-12-11T00:31:36Z' },
  { title: '옛 활성', status: 'active', connection_status: 'disconnected', worker_status: 'idle', environment_kind: 'bridge', last_event_at: '2026-11-28T07:59:09Z' },
], since);
assert.deepStrictEqual(code.map(c => [c.title, c.state, c.kind]), [['하드지도 개발 인계', 'stopped', 'pc'], ['일하는 세션', 'running', 'pc']]);
const merged = X.mergeSessions(chats, code);
assert.deepStrictEqual(merged.map(m => m.state), ['running', 'running', 'stopped', 'stopped']);
const sub = X.parseSubscription({ next_charge_at: '2026-12-14T15:31:54Z', plan_ending_at: null, billing_interval: 'monthly', status: 'active' });
assert.strictEqual(sub.nextChargeAt, Date.parse('2026-12-14T15:31:54Z'));
assert.strictEqual(X.parseSubscription({ next_charge_at: null }), null);
const cyc = X.cycleRange(sub.nextChargeAt, 'monthly');
assert.strictEqual(new Date(cyc.start).toISOString(), '2026-11-14T15:31:54.000Z');
assert.strictEqual(X.sumCostCents({ data: [{ cost: { amount: '20021.680145' } }, { cost: { amount: '100' } }] }).toFixed(2), '20121.68');
console.log('  통과: 세션·구독·API 해석');

// 10) 요금제 글자 (12-11)
const { planLabelOf } = require('../src/claude-api');
assert.strictEqual(planLabelOf({ rate_limit_tier: 'default_claude_max_20x' }, 'Ultra'), '울트라 20x');
assert.strictEqual(planLabelOf({ rate_limit_tier: 'default_claude_max_5x' }, 'Max'), '맥스 5x');   // 13:45 프로→맥스
assert.strictEqual(planLabelOf({ rate_limit_tier: 'team_something' }, 'Team'), '맥스 5x');   // 12-11 요청: 팀도 5x(13:45 프로→맥스)
console.log('  통과: 요금제 글자');

// 11) 안 읽음 (12-11 실제 응답 모양: last_settled_at > last_read_at 이면 새 답)
{
  const X2 = require('../src/extras');
  const since2 = Date.parse('2026-12-11T00:00:00Z');
  const r = X2.parseChats([
    { name: '새 답', updated_at: '2026-12-11T01:41:19Z', last_settled_at: '2026-12-11T01:41:19Z', last_read_at: '2026-12-11T01:30:00Z' },
    { name: '읽음', updated_at: '2026-12-11T01:28:40Z', last_settled_at: '2026-12-11T01:28:40Z', last_read_at: '2026-12-11T01:28:40Z' },
    { name: '옛 새 답', updated_at: '2026-12-01T00:00:00Z', last_settled_at: '2026-12-01T00:00:00Z', last_read_at: null },
  ], since2);
  assert.deepStrictEqual(r.map(x => [x.title, x.state]), [['새 답', 'unread'], ['읽음', 'stopped'], ['옛 새 답', 'unread']]);
  const c = X2.parseCodeSessions([{ title: 'c', status: 'active', worker_status: 'idle', unread: true, last_event_at: '2026-11-01T00:00:00Z' }], since2);
  assert.strictEqual(c[0].state, 'unread');
  console.log('  통과: 안 읽음');

  // 12) '새 답변' 기한: 기한보다 오래된 새 답변은 멈춤으로 → 보일 시간 밖이면 빠짐
  const keep = Date.parse('2026-12-05T00:00:00Z');   // 이 시각 전에 온 답은 기한 지남
  const r2 = X2.parseChats([
    { name: '최근 새 답', updated_at: '2026-12-10T00:00:00Z', last_settled_at: '2026-12-10T00:00:00Z', last_read_at: null },
    { name: '옛 새 답', updated_at: '2026-12-01T00:00:00Z', last_settled_at: '2026-12-01T00:00:00Z', last_read_at: null },
  ], since2, keep);
  assert.deepStrictEqual(r2.map(x => [x.title, x.state]), [['최근 새 답', 'unread']]);
  const r3 = X2.parseChats([{ name: '옛 새 답', updated_at: '2026-12-01T00:00:00Z', last_settled_at: '2026-12-01T00:00:00Z' }], Date.parse('2026-11-01T00:00:00Z'), keep);
  assert.strictEqual(r3[0].state, 'stopped');   // 기한 지나도 보일 시간 안이면 멈춤으로 남음
  const c2 = X2.parseCodeSessions([{ title: 'c', status: 'active', worker_status: 'idle', unread: true, last_event_at: '2026-11-01T00:00:00Z' }], since2, keep);
  assert.strictEqual(c2.length, 0);
  const c3 = X2.parseCodeSessions([{ title: 'c', status: 'active', worker_status: 'idle', unread: true, last_event_at: '2026-11-01T00:00:00Z' }], since2, 0);
  assert.strictEqual(c3[0].state, 'unread');    // 0 = 기한 없음
  console.log('  통과: 새 답변 기한');
}

// 13) 듀엣 크레딧 (12-11 실제 응답 칸 maple_sundial 모양)
{
  const C3 = require('../src/claude-api');
  const d = C3.parsePromo({ maple_sundial: { utilization: 0.46, resets_at: '2026-12-16T03:00:00+00:00', limit_dollars: 500, used_dollars: 2.32, remaining_dollars: 497.68, state: 'available', ends_at: '2027-01-09T07:59:59+00:00', total_used_dollars: 2.32, total_limit_dollars: 3500 } });
  assert.strictEqual(d.remaining, 497.68); assert.strictEqual(d.limit, 500); assert.strictEqual(d.totalLimit, 3500);
  assert.strictEqual(d.resetsAt, Date.parse('2026-12-16T03:00:00Z'));
  assert.strictEqual(C3.parsePromo({ maple_sundial: null }), null);
  assert.strictEqual(C3.parseUsage({ limits: [], maple_sundial: null }, 'Ultra').duet, null);
  console.log('  통과: 듀엣 크레딧');
}
