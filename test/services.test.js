'use strict';
/** services.test.js — 다른 서비스 사용량 화면 읽기 (제미나이 글은 2026-12-12 계정 화면 그대로) */
const assert = require('assert');
const S = require('../src/services');
let n = 0;
const ok = (name, fn) => { fn(); n += 1; console.log(`  통과: ${name}`); };

const GEMINI_PRO = `새 채팅
Google 계정: KY C(someone@example.com)
KY C
Pro
사용량 한도
PRO

요금제의 한도에 따라 Gemini를 사용할 수 있는 시간이 결정됩니다. 고급 모델 및 기능에는 더 많은 사용량이 들 수 있습니다. 자세히 알아보기

방금 업데이트됨

현재 사용량
info
0% 사용됨
오전 2:12에 초기화
주간 한도
12월 16일 오후 3:12에 초기화
1% 사용됨
AI Ultra(으)로 사용량 5배 늘리기
₩119,000/월
업그레이드
사용량 설정
추가 사용량
사용 안 함`;

const NOW = new Date(2026, 11, 12, 22, 48).getTime();   // 12-12 22:48 (현지)

ok('제미나이 Pro 화면: 현재 0%·주간 1%, 초기화 시각, 요금제', () => {
  const r = S.parseGeminiText(GEMINI_PRO, NOW);
  assert.strictEqual(r.usage.session.state, 'ok');
  assert.strictEqual(r.usage.session.percent, 0);
  assert.strictEqual(r.usage.session.resetsAt, new Date(2026, 11, 13, 2, 12).getTime());   // 오전 2:12 → 내일 새벽
  assert.strictEqual(r.usage.weekly.percent, 1);
  assert.strictEqual(r.usage.weekly.resetsAt, new Date(2026, 11, 16, 15, 12).getTime());
  assert.strictEqual(r.plan, 'Pro');
  assert.strictEqual(r.planLabel, '프로');
  assert.strictEqual(r.accountName, 'KY C');
});
ok('초기화 글의 여러 꼴', () => {
  assert.strictEqual(S.resetOf('오후 11:30에 초기화', NOW), new Date(2026, 11, 12, 23, 30).getTime());
  assert.strictEqual(S.resetOf('내일 오전 9:05에 초기화', NOW), new Date(2026, 11, 13, 9, 5).getTime());
  assert.strictEqual(S.resetOf('1월 3일 오전 12:10에 초기화', NOW), new Date(2027, 0, 3, 0, 10).getTime());
  assert.strictEqual(S.resetOf('3시간 20분 후 초기화', NOW), NOW + (3 * 60 + 20) * 60000);
  assert.strictEqual(S.resetOf('아무 글', NOW), null);
});
ok('주간만 있는 화면(무료로 보이는 꼴)은 5시간 칸이 없음', () => {
  const r = S.parseGeminiText('사용량 한도\n무료\n주간 한도\n12월 16일 오후 3:12에 초기화\n40% 사용됨\n업그레이드', NOW);
  assert.strictEqual(r.usage.session.state, 'none');
  assert.strictEqual(r.usage.weekly.percent, 40);
  assert.strictEqual(r.plan, 'Free');
});
ok('사용량 글이 없으면 unknown', () => {
  const r = S.parseGeminiText('안녕하세요. 저는 Gemini입니다.\n로그인', NOW);
  assert.strictEqual(r.usage.session.state, 'unknown');
  assert.strictEqual(r.usage.weekly.state, 'unknown');
});
ok('ChatGPT 무료: 30일 창 하나 → 긴 칸, 5시간 칸 없음, 크레딧', () => {
  const r = S.parseChatgptUsage({ email: 'someone@example.com', plan_type: 'free', rate_limit: { limit_reached: false,
    primary_window: { used_percent: 0, limit_window_seconds: 2592000, reset_after_seconds: 2592000, reset_at: 1799675416 }, secondary_window: null },
    credits: { has_credits: true, unlimited: false, balance: '127.2779122500' } });
  assert.strictEqual(r.usage.session.state, 'none');
  assert.strictEqual(r.usage.weekly.percent, 0);
  assert.strictEqual(r.usage.weekly.label, '30일');
  assert.strictEqual(r.usage.weekly.resetsAt, 1799675416000);
  assert.deepStrictEqual(r.usage.credits, { balance: 127.28 });
  assert.strictEqual(r.planLabel, '무료');
  assert.strictEqual(r.accountName, 'someone');   // 이메일 앞부분만
});
ok('ChatGPT 유료로 보이는 꼴: 5시간 + 주간', () => {
  const r = S.parseChatgptUsage({ plan_type: 'plus', rate_limit: {
    primary_window: { used_percent: 42, limit_window_seconds: 18000, reset_at: 1800000000 },
    secondary_window: { used_percent: 13, limit_window_seconds: 604800, reset_at: 1800300000 } } });
  assert.strictEqual(r.usage.session.percent, 42); assert.strictEqual(r.usage.session.label, '5시간');
  assert.strictEqual(r.usage.weekly.percent, 13); assert.strictEqual(r.usage.weekly.label, '주간');
  assert.strictEqual(r.planLabel, '플러스');
});
ok('안티그래비티 /usage 글: 남은 % → 쓴 %, 묶음 둘, 새로 채워지는 시각', () => {
  const T = `\u001b[1m└ Models & Quota\u001b[0m

  Account: someone@example.com

GEMINI MODELS
  Models within this group: Gemini 4 Neon, Gemini 4 Carbon, Gemini 4 Hydrogen, Orchestrator (Neon), Orchestrator (Carbon)

  Weekly Limit Remaining
    [\u001b[32m██████████\u001b[0m░░░░░░] 62.51%
    Refreshes in 6d 11h 59m

  Five Hour Limit Remaining
    [\u001b[31m█\u001b[0m░░░░░░░░░░░░░░] 6.91%
    Refreshes in 1h 18m


CLAUDE AND GPT MODELS
  Models within this group: Claude Opus 5.5, Claude Sonnet 5.5

  Weekly Limit Remaining
    [████████████████] 100.00%
    Quota available

  Five Hour Limit Remaining
    [████████████████] 100.00%
    Quota available
`;
  const r = S.parseAntigravityText(T, NOW);
  assert.strictEqual(r.usage.groups.length, 2);
  assert.strictEqual(r.usage.groups[0].name, 'Gemini');
  assert.strictEqual(r.usage.weekly.percent, 37.49);
  assert.strictEqual(r.usage.weekly.resetsAt, NOW + (6 * 24 * 60 + 11 * 60 + 59) * 60000);
  assert.strictEqual(r.usage.session.percent, 93.09);
  assert.strictEqual(r.usage.session.resetsAt, NOW + 78 * 60000);
  assert.strictEqual(r.usage.groups[1].name, 'Claude·GPT');
  assert.strictEqual(r.usage.groups[1].weekly.percent, 0);
  assert.strictEqual(r.usage.groups[1].session.resetsAt, null);
  assert.strictEqual(r.accountName, 'someone');
});
ok('agy usage 표 꼴(셸): 남은 % → 쓴 %, KST 시각', () => {
  const T = `Quota:
Gemini Models          Weekly Limit Remaining     63%   2026-12-19 10:54 KST
Gemini Models          Five Hour Limit Remaining  7%    2026-12-13 00:13 KST
Claude and GPT models  Weekly Limit Remaining     100%
Claude and GPT models  Five Hour Limit Remaining  100%
`;
  const r = S.parseAntigravityText(T, NOW);
  assert.strictEqual(r.usage.groups.length, 2);
  assert.strictEqual(r.usage.weekly.percent, 37);
  assert.strictEqual(r.usage.weekly.resetsAt, Date.parse('2026-12-19T10:54:00+09:00'));
  assert.strictEqual(r.usage.session.percent, 93);
  assert.strictEqual(r.usage.session.resetsAt, Date.parse('2026-12-13T00:13:00+09:00'));
  assert.strictEqual(r.usage.groups[1].name, 'Claude·GPT');
  assert.strictEqual(r.usage.groups[1].session.percent, 0);
  assert.strictEqual(r.usage.groups[1].weekly.resetsAt, null);
});
ok('Gemini 최근 대화: 화면 글 뒤에 붙은 링크 목록을 떼어 세션 줄로(겹치는 id는 한 번)', () => {
  const S2 = require('../src/services');
  const raw = '사용량 한도\n12% 사용' + '\n@@AIHUB_GEMINI_LINKS@@' + JSON.stringify([{ id: '9aeb95a313f1adab', t: '로컬 환경 개발 지원 설정' }, { id: '9aeb95a313f1adab', t: '같은 것' }, { id: 'zz', t: '이상한 것' }]);
  const [text, list] = S2.splitGeminiRead(raw);
  assert.strictEqual(text, '사용량 한도\n12% 사용');
  assert.strictEqual(list.length, 1);
  assert.strictEqual(list[0].url, 'https://gemini.google.com/app/9aeb95a313f1adab');
  assert.strictEqual(list[0].kind, 'gemini');
  assert.deepStrictEqual(S2.splitGeminiRead('글만'), ['글만', null]);
});
console.log(`services.test.js: ${n}개 통과`);
