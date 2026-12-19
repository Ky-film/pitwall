// Higgsfield 구독 화면 글 읽기 시험 (12-15) — 화면 글은 12-15 크롬에서 본 모양(한국어). 영어는 도움말 낱말로 짐작한 모양.
const assert = require('assert');
const { parseHiggsfieldText, parseHiggsfieldUsage, higgsDate } = require('../src/services');
const { activeCreditGrant } = require('../src/extras');
let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('  통과:', name); };

ok('한국어 구독 화면: 요금제 · 남은 월간 크레딧 · 갱신일 · 워크스페이스 이름', () => {
  const r = parseHiggsfieldText('someone님의 워크스페이스\n개인 프로필\n구독\n요금제, 크레딧, 무제한 모델을 관리해 보세요\n구독\nLite 요금제\n요금제 갱신일: 2027년 12월 11일\n요금제 업그레이드\n매월 100 크레딧\n크레딧\n자세히 알아보기\n남은 월간 크레딧\n40/ 100\n크레딧 구매');
  assert.strictEqual(r.planLabel, 'Lite');
  assert.strictEqual(r.accountName, 'someone');
  assert.strictEqual(r.usage.session.state, 'ok');
  assert.strictEqual(r.usage.session.percent, 60);   // 100 중 60 씀
  assert.strictEqual(r.usage.session.left, 40);
  assert.strictEqual(r.usage.session.renew, '2027년 12월 11일');
  assert.strictEqual(r.usage.weekly.state, 'none');
  assert.strictEqual(r.usage.credits.balance, '40 / 100');
});
ok('영어 화면(짐작한 모양)과 천 단위 쉼표', () => {
  const r = parseHiggsfieldText("someone's workspace\nLite plan\nRenews on: Dec 11, 2027\nMonthly credits left\n1,200 / 1,500");
  assert.strictEqual(r.planLabel, 'Lite');
  assert.strictEqual(r.usage.session.percent, 20);
  assert.strictEqual(r.usage.credits.balance, '1,200 / 1,500');
});
ok('크레딧 글이 없으면 읽지 못함(state unknown)', () => {
  const r = parseHiggsfieldText('로그인\n이메일로 계속하기');
  assert.strictEqual(r.usage.session.state, 'unknown');
});
ok('사용 내역 화면: 최근 7일 요약 · 크레딧이 오간 줄', () => {
  const r = parseHiggsfieldUsage({ text: '사용 요약\n자세히 알아보기\nUS$1.20\n총 비용\n35\n사용한 크레딧\n2\n사용한 기능\n3\n총 생성 수',
    rows: [['20 크레딧', 'Kling 3.0', '사용', '2026년 12월 15일오후 1:20'], ['+100 크레딧', '구독 크레딧', '지급됨', '2026년 12월 11일오후 8:59']] });
  assert.deepStrictEqual(r.week, { costText: 'US$1.20', credits: 35, features: 2, gens: 3 });
  assert.strictEqual(r.history[0].credits, -20);
  assert.strictEqual(r.history[1].credits, 100);
  assert.strictEqual(r.history[0].feature, 'Kling 3.0');
  const d = new Date(higgsDate('2026년 12월 11일오후 8:59'));
  assert.deepStrictEqual([d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()], [12, 11, 20, 59]);
});
ok('사용 내역: 덜 뜬 줄(첫 칸이 비었거나 숫자 없음)은 버림', () => {
  const r = parseHiggsfieldUsage({ text: '0\n사용한 크레딧', rows: [['', '', '', ''], ['크레딧', '', '', ''], ['+100 크레딧', '구독 크레딧', '지급됨', '2026년 12월 11일오후 8:59']] });
  assert.strictEqual(r.history.length, 1);
  assert.strictEqual(r.history[0].credits, 100);
});
// 콘솔 '이번 주기' — 지금 유효한 크레딧에서 쓴 금액(12-15 13:37 계정: $200 크레딧 · 잔액 −$0.49)
ok('콘솔 크레딧: 지금 유효한 묶음만 · 쓴 금액 = 받은 것 − 잔액', () => {
  const inv = { invoices: [
    { amount: 20000, effective_at: '2026-12-14T15:00:00Z', expires_at: '2027-01-14T15:32:55Z', name: 'API credit (Ultra)', type: 'free_credits' },
    { amount: 20000, effective_at: '2026-11-25T13:00:00Z', expires_at: '2026-12-14T15:31:54Z', name: 'API credit (Ultra)', type: 'free_credits' }] };
  const g = activeCreditGrant(inv, { amount: -49 }, Date.parse('2026-12-15T04:40:00Z'));
  assert.strictEqual(g.cents, 20000);
  assert.strictEqual(g.usedCents, 20049);
  assert.strictEqual(g.name, 'API credit (Ultra)');
  assert.strictEqual(activeCreditGrant({ invoices: [] }, { amount: 0 }), null);
});
ok('구독 화면: 활성 무제한 모델 · 무료 생성 수 · 절약 금액(12-15 샘플 캡처 꼴)', () => {
  const text = ['Starter 요금제', '요금제 갱신일: 2027년 1월 15일', '매월 270 크레딧', '크레딧', '남은 월간 크레딧', '270 / 270', '활성 무제한 모델', '모델 2개', '현재 무제한', '0', '총 무료 생성 수', '+ US$0', '총 절약 금액',
    '모델 이름', '시작', '만료일', '상태', 'Seedream 5.0 Lite Unlimited', '요금제에 포함', '2026년 12월 15일', '구독 기간 동안', '활성', 'FLUX.2 Pro Unlimited', '요금제에 포함, 1K 화질', '2026년 12월 15일', '구독 기간 동안', '활성',
    '무제한 액세스 내역', '무제한 액세스를 이용했던 모든 모델', 'Unlimited 기록 보기'].join('\n');
  const r = parseHiggsfieldText(text);
  assert.strictEqual(r.usage.session.left, 270); assert.strictEqual(r.usage.session.total, 270);
  assert.deepStrictEqual(r.usage.unlimited, { count: 2, free: 0, saved: 'US$0', models: ['Seedream 5.0 Lite', 'FLUX.2 Pro'] });
  // 무제한 글이 없는 화면은 그 칸이 없음
  assert.strictEqual(parseHiggsfieldText('Lite 요금제\n남은 월간 크레딧\n40 / 100').usage.unlimited, undefined);
});

// ── 12-15 22:07~22:24: 사용 내역의 부호 · 무제한 · 무료 생성 · 생성물과 짝짓기 · 구독 화면의 동시 생성 한도 ──
ok('사용 내역: 부호 없는 줄은 쓴 것(−), +는 받은 것, 무제한·무료 생성은 크레딧 0', () => {
  const { parseHiggsfieldUsage } = require('../src/services');
  const r = parseHiggsfieldUsage({ text: '3.5\n사용한 크레딧', rows: [
    ['무제한', 'Seedream 5.0 Lite', '사용', '2026년 12월 15일오후 10:11'], ['무료 생성', 'Soul Cinematic', '사용', '2026년 12월 15일오후 10:13'],
    ['1.5 크레딧', 'Nano Banana 2', '사용', '2026년 12월 15일오후 9:58'], ['+270 크레딧', '구독 크레딧', '지급됨', '2026년 12월 15일오후 9:15'],
    ['100 크레딧', 'Subscription Credits Reset', '차감됨', '2026년 12월 15일오후 9:15'], ['0 크레딧', 'Free Auto mode', '사용', '2026년 12월 15일오후 10:17']] });
  assert.deepStrictEqual(r.history.map((h) => `${h.credits + 0}${h.how ? `/${h.how}` : ''}`), ['0/unlim', '0/free', '-1.5', '270', '-100', '0']);
});
ok('생성물 줄: 같은 때·같은 모델의 내역 줄을 붙이고(−2 · 무제한 · 무료) 그 내역 줄은 뺌, 0 크레딧 줄은 버림', () => {
  const { higgsSessionsOf } = require('../src/services');
  const at = (h, m, sec = 0) => new Date(2026, 11, 15, h, m, sec).getTime();
  const hist = [
    { credits: 0, feature: 'Free Auto mode', action: '사용', at: at(22, 17) },
    { credits: 0, how: 'free', feature: 'Soul Cinematic', action: '사용', at: at(22, 13) }, { credits: 0, how: 'free', feature: 'Seedream 4.5', action: '사용', at: at(22, 13) },
    { credits: -0.5, feature: 'Nano Banana 3', action: '사용', at: at(22, 13) }, { credits: 0, how: 'unlim', feature: 'FLUX.2 Pro', action: '사용', at: at(22, 10) },
    { credits: -2, feature: 'Happy Wan Video', action: '사용', at: at(21, 53) }, { credits: 270, feature: '구독 크레딧', action: '지급됨', at: at(21, 15) }];
  const gens = [
    { id: 'm', kind: 'video', at: null, making: true, model: 'Kling 4.0', prompt: 'storm' },
    { id: 'a', kind: 'image', at: at(22, 13, 29), model: 'Nano Banana 3', prompt: 'cat' }, { id: 'b', kind: 'image', at: at(22, 13, 15), model: 'Seedream 4.5', prompt: 'dog' },
    { id: 'c', kind: 'image', at: at(22, 13, 4), model: '', prompt: '' },   // 모델을 아직 모름(상세를 아직 안 읽음)
    { id: 'd', kind: 'image', at: at(22, 10, 40), model: 'FLUX.2 Pro', prompt: 'cup' },
    { id: 'e', kind: 'video', at: at(21, 53, 12), model: 'Happy Wan', prompt: 'paper boat\nsecond line', meta: '480p · 2.0s', took: 65000, thumb: 'data:image/jpeg;base64,AA' }];
  const out = higgsSessionsOf(gens, hist);
  const by = Object.fromEntries(out.map((x) => [x.id, x]));
  assert.strictEqual(out[0].id, 'hfg:m'); assert.strictEqual(out[0].state, 'running');   // 만드는 중이 맨 위
  assert.strictEqual(by['hfg:a'].tail, '−0.5'); assert.strictEqual(by['hfg:b'].tail, '무료'); assert.deepStrictEqual([by['hfg:c'].tail, by['hfg:c'].title], ['무료', 'Soul Cinematic']);   // 모델 모르는 것: 남은 줄 하나를 받음
  assert.strictEqual(by['hfg:d'].tail, '무제한');
  assert.deepStrictEqual([by['hfg:e'].tail, by['hfg:e'].title, by['hfg:e'].took, by['hfg:e'].detail, by['hfg:e'].gen], ['−2', 'paper boat', 65000, 'Happy Wan · 480p · 2.0s', 'video']);
  assert.ok(by['hfg:e'].prompt.includes('second line') && by['hfg:e'].thumb);
  // 에셋이 안 생기는 사용(캐릭터 만들기)은 생성물 목록에 'etc' 줄로, 채움·차감만 크레딧 내역에
  const o2 = higgsSessionsOf([], [{ credits: -25, feature: 'Soul ID', action: '사용', at: at(22, 26) }, { credits: -100, feature: 'Subscription Credits Reset', action: '차감됨', at: at(21, 15) }]);
  assert.deepStrictEqual(o2.map((x) => [x.title, x.gen || '', x.tail]), [['Soul ID', 'etc', '−25'], ['Subscription Credits Reset', '', '−100']]);
  const ledger = out.filter((x) => !x.gen).map((x) => `${x.title}|${x.tail}`);
  assert.deepStrictEqual(ledger, ['구독 크레딧|+270']);   // 채움만 남음 · 'Free Auto mode 0'은 빠짐
});
ok('구독 화면: 동시 생성 한도와 갱신일 · 에셋 상세 글', () => {
  const { parseHiggsfieldText, parseHiggsDetail, higgsDay } = require('../src/services');
  const r = parseHiggsfieldText('Starter 요금제\n요금제 갱신일: 2027년 1월 15일\n남은 월간 크레딧\n267/ 270\n동시 생성: 최대 동영상 2개, 이미지 4개');
  assert.deepStrictEqual(r.usage.limits, { video: 2, image: 4 });
  assert.strictEqual(r.usage.session.renewAt, new Date(2027, 0, 15).getTime());
  assert.strictEqual(higgsDay('없음'), null);
  const d = parseHiggsDetail(['작성자', 'Info', '프롬프트', '복사', 'A small paper boat', 'on a pond', '세부 정보', '모델', 'Nano Banana 2', '품질', '1k', '크기', '1024x1024', '생성됨', '2026년 12월 15일 오후 9:58']);
  assert.deepStrictEqual(d, { prompt: 'A small paper boat\non a pond', model: 'Nano Banana 2', q: '1k', size: '1024x1024' });
  assert.strictEqual(parseHiggsDetail(['다른 글']), null);
  // 12-19 화면: 프롬프트 아래 '모두 보기' 단추 글은 프롬프트에 넣지 않음
  const d2 = parseHiggsDetail(['someone', '작성자', 'Info', '편집', '댓글', '프롬프트', '복사', 'Looping animated GIF', '모두 보기', '세부 정보', '모델', 'GPT Image 2.6 Sunburst', '품질', 'Medium', '크기', '512x512']);
  assert.deepStrictEqual(d2, { prompt: 'Looping animated GIF', model: 'GPT Image 2.6 Sunburst', q: 'Medium', size: '512x512' });
});
ok('내역 줄의 종류: 영상 · 이미지 · 사운드 · 그 밖(캐릭터 만들기) — 칸의 풍선말이 종류별로 나눠 보임', () => {
  const { higgsKindOf } = require('../src/services');
  assert.strictEqual(higgsKindOf('Happy Wan'), 'v');
  assert.strictEqual(higgsKindOf('Kling 4.5 Preview'), 'v');
  assert.strictEqual(higgsKindOf('FLUX.2 Pro'), 'i');
  assert.strictEqual(higgsKindOf('Soul Cinematic'), 'i');
  assert.strictEqual(higgsKindOf('Soul ID'), 'e');          // 캐릭터 만들기는 생성물이 아님
  assert.strictEqual(higgsKindOf('Voice Clone'), 'a');
  assert.strictEqual(higgsKindOf('Free Auto mode'), 'e');
  assert.strictEqual(higgsKindOf(''), 'e');
});
console.log(`higgsfield.test.js: ${n}개 통과`);
