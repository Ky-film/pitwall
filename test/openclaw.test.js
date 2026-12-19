'use strict';
// OpenClaw 읽기(12-14) — 웹 화면에서 뽑은 JSON(2026.12.1 화면 구조, 12-14 데스크톱 크롬에서 봄)·명령 JSON(모양은 짐작)·주소 다듬기
const assert = require('assert');
const S = require('../src/services');

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log(`  통과: ${name}`); };

// 화면에서 뽑은 꼴 그대로(값은 바꿈). 에이전트 이름 칩은 뽑지 않으므로 여기에도 없음
const WEB = {
  path: '/usage', paired: true, pairing: false, sorted: true, len: 5000,
  win: [
    { label: '선택한 기간', value: 'US$532.12', meta: '812.1M 토큰 · US$17.74 / 일' },
    { label: '오늘', value: 'US$114.20', meta: '124.1M 토큰' },
    { label: '최근 7일', value: 'US$263.29', meta: '399.7M 토큰 · US$37.61 / 일' },
  ],
  badges: ['812.1M|토큰', 'US$532.12|비용', '381|세션'],
  rows: [
    { title: '증류 / 증류진행', meta: 'telegram · Anthropic · claude-opus-5-5 · 545 메시지 · 387 호출 · 25 오류 · 19시간 30분', value: '168.0M' },
    { title: '노션 작품 대사 정리', meta: 'Anthropic · claude-opus-5-5 · 355 메시지', value: '99.6M' },
    { title: '', meta: '', value: '' },
  ],
};

ok('웹 화면: 오늘·7일·30일 비용과 토큰', () => {
  const r = S.parseOpenclawWeb(WEB);
  assert.deepStrictEqual([r.costs.today.cost, r.costs.week.cost, r.costs.month.cost], [114.2, 263.29, 532.12]);
  assert.deepStrictEqual([r.costs.today.tokens, r.costs.week.tokens, r.costs.month.tokens], ['124.1M', '399.7M', '812.1M']);
});

ok('웹 화면: 세션은 제목·토큰·채널·모델만(빈 줄은 뺌, 에이전트 이름 없음)', () => {
  const r = S.parseOpenclawWeb(WEB);
  assert.strictEqual(r.sessions.length, 2);
  assert.deepStrictEqual(r.sessions[0], { id: 'oc:증류 / 증류진행', kind: 'openclaw', title: '증류 / 증류진행', state: 'stopped', at: null, noGo: true, tail: '168.0M', detail: 'telegram · claude-opus-5-5' });
  assert.ok(!JSON.stringify(r).includes('샘플봇'));
});

ok('웹 화면: 영어 화면이어도 차례로 잡음', () => {
  const r = S.parseOpenclawWeb({ win: [{ label: 'Selected range', value: '$10.50', meta: '1.2M tokens' }, { label: 'Today', value: '$1.00', meta: '50K tokens' }, { label: 'Last 7 days', value: '$5.25', meta: '600K tokens' }], rows: [] });
  assert.deepStrictEqual([r.costs.today.cost, r.costs.week.cost, r.costs.month.cost], [1, 5.25, 10.5]);
});

ok('명령 JSON: 비용 칸을 찾고, 실패(ok:false)는 null', () => {
  assert.strictEqual(S.costInCli({ ok: true, totals: { totalCost: 12.5 } }), 12.5);
  assert.strictEqual(S.costInCli({ summary: { cost: 3 } }), 3);
  assert.strictEqual(S.costInCli({ ok: false, error: { type: 'gateway_credentials_required' } }), null);
  assert.strictEqual(S.costInCli({ days: [] }), null);
});

ok('게이트웨이 주소 다듬기', () => {
  assert.strictEqual(S.normalizeGatewayUrl('macbookair.tail1.ts.net/'), 'https://macbookair.tail1.ts.net');
  assert.strictEqual(S.normalizeGatewayUrl(' https://x.ts.net/usage '), 'https://x.ts.net');
  // 주소창에서 통째로 붙여 넣은 주소는 화면 길 앞까지만(12-15 01:46), basePath는 남김
  assert.strictEqual(S.normalizeGatewayUrl('https://x.ts.net/chat/main'), 'https://x.ts.net');
  assert.strictEqual(S.normalizeGatewayUrl('https://x.ts.net/openclaw/chat/main?x=1#y'), 'https://x.ts.net/openclaw');
  assert.strictEqual(S.normalizeGatewayUrl('https://x.ts.net/openclaw/'), 'https://x.ts.net/openclaw');
  assert.strictEqual(S.normalizeGatewayUrl(''), '');
});

ok('세션 키 → 대화 주소 · 이름 없는 줄은 세션 화면 이름으로', () => {
  assert.strictEqual(S.ocKeyPath('agent:main:main'), '/chat/main');
  assert.strictEqual(S.ocKeyPath('agent:main:dashboard:5d2c2a53-3ad0-4ac4-ba9b-f147e00a2b6f'), '/chat/main/5d2c2a533ad04ac4ba9bf147e00a2b6f');
  assert.strictEqual(S.ocKeyPath('agent:main:telegram:group:-1005746083439:topic:3'), '/chat/main/telegram/group/-1005746083439/topic/3');
  assert.strictEqual(S.ocKeyPath('agent:main:release-deadbeef'), '/chat/main/~key/release-deadbeef');
  assert.strictEqual(S.ocKeyPath('agent:main:dashboard:incognito-12345678-90ab-cdef-1234-567890abcdef'), null);
  assert.strictEqual(S.ocPathKey('/chat/main/telegram/group/-5330422243'), 'agent:main:telegram:group:-5330422243');
  assert.strictEqual(S.ocPathKey('/chat/main'), 'agent:main:main');
  assert.strictEqual(S.ocPathKey('/chat/main/ai-c26ab29e6e8a48ec9d8bef7082842a94'), null);
});
ok('세션 차례 = 세션 화면 차례(최근 움직인 차례) · 토큰은 사용량 화면에서 · 지워진 세션은 뺌', () => {
  const now = Date.parse('2026-12-15T07:00:00Z');
  const names = [
    { h: '/chat/main/ai-c26ab29e6e8a48ec9d8bef7082842a94', t: 'AI 과외 자료조사', w: '2시간 전' },
    { h: '/chat/main/briny-crayfish-692b9d53a9a94c9793a8ef16e5e460ea?hl=ko', t: 'briny-crayfish', w: '21시간 전' },
    { h: '/chat/main/telegram/group/-1005746083439/topic/3', t: '증류 / 증류진행', w: '3일 전' }];
  const rows = [
    { key: 'agent:main:telegram:group:-1005746083439:topic:3', title: '증류 / 증류진행', meta: 'telegram · Anthropic · claude-opus-5-5', value: '168.0M' },
    { key: 'agent:main:dashboard:c26ab29e-6e8a-48ec-9d8b-ef7082842a94', title: 'AI 과외 자료조사', meta: '', value: '42.3M' },
    { key: 'agent:main:telegram:group:-5330422243', title: '쇼핑몰', meta: '', value: '37.7M' },
    { key: 'agent:main:f4361c0a-1111-2222-3333-444455556666', title: 'agent:main:f4361c0a-1111-2222-3333-444455556666', value: '203.9K' }];
  const r = S.parseOpenclawWeb({ win: [], rows }, names, 'https://g.ts.net', now);
  // 과외 자료조사(2시간 전)가 증류(3일 전)보다 먼저 — 12-15 16:11
  assert.deepStrictEqual(r.sessions.map((x) => x.title), ['AI 과외 자료조사', 'briny-crayfish', '증류진행', '그룹 대화']);
  assert.strictEqual(r.sessions[0].at, now - 2 * 3600000);
  assert.strictEqual(r.sessions[0].tail, '42.3M');
  assert.strictEqual(r.sessions[0].id, 'oc:u:c26ab29e6e8a48ec9d8bef7082842a94');
  assert.strictEqual(r.sessions[0].url, 'https://g.ts.net/chat/main/ai-c26ab29e6e8a48ec9d8bef7082842a94');
  assert.strictEqual(r.sessions[1].tail, '');                       // 사용량 화면 10줄 밖 — 토큰 모름
  assert.strictEqual(r.sessions[1].url, 'https://g.ts.net/chat/main/briny-crayfish-692b9d53a9a94c9793a8ef16e5e460ea');
  assert.strictEqual(r.sessions[2].projectName, '증류');
  assert.strictEqual(r.sessions[2].id, 'oc:agent:main:telegram:group:-1005746083439:topic:3');
  assert.strictEqual(r.sessions[3].projectName, '쇼핑몰');           // 세션 화면 25줄 밖이지만 이름 있는 세션 — 뒤에
  assert.strictEqual(r.sessions[3].at, null);
  assert.strictEqual(S.ocWhen('3d ago', now), now - 3 * 86400000);
  assert.strictEqual(S.ocWhen('방금', now), now);
  assert.strictEqual(S.ocWhen('샘플봇', now), null);
});
ok('그룹·주제 묶음: 텔레그램 그룹은 묶음, 주제는 줄 이름 · 그룹이 아니면 묶음 없음', () => {
  const a = S.ocGroupOf('agent:main:telegram:group:-1005746083439:topic:3', '증류 / 증류진행');
  assert.deepStrictEqual([a.project, a.projectName, a.title], ['oc-grp:telegram:-1005746083439', '증류', '증류진행']);
  const b = S.ocGroupOf('agent:main:telegram:group:-5330422243', '쇼핑몰');
  assert.deepStrictEqual([b.projectName, b.title], ['쇼핑몰', '그룹 대화']);
  const c = S.ocGroupOf('agent:main:telegram:group:-1005618392598:topic:7', 'telegram:g-1005618392598');
  assert.deepStrictEqual([c.projectName, c.title], ['그룹 2598', '주제 7']);
  assert.deepStrictEqual(S.ocGroupOf('agent:main:dashboard:5d2c2a53-3ad0-4ac4-ba9b-f147e00a2b6f', '인계 문서'), {});
  const r = S.parseOpenclawWeb({ win: [], rows: [{ key: 'agent:main:telegram:group:-1005746083439:topic:3', title: '증류 / 증류진행', meta: '', value: '1M' }] }, null, 'https://g.ts.net');
  assert.strictEqual(r.sessions[0].title, '증류진행');
  assert.strictEqual(r.sessions[0].projectName, '증류');
});
console.log(`openclaw.test.js: ${n}개 통과`);
