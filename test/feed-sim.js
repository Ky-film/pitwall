'use strict';
/**
 * feed-sim.js — 시험용 가짜 계정 상태(로그인 없이 위젯 채널·알림을 일으켜 찍으려고). CU_FEED가 있을 때만 main이 부른다.
 *   main의 CU_WIDGET 차례에서 'sim:이름'으로 한 단계씩:
 *     base   계정 넷(계정 1 · 계정 2 이름이 꽤 길 때 · 팀 C 한도 · 예비 D 로그인) — 기준
 *     reply  계정 2의 '표 정리'가 작업 중(2분 40초 전부터) → 답 옴
 *     info   계정 2 5시간 58 → 62%  (usage-info 60)
 *     warn   계정 2 5시간 → 86%      (usage-warn 80, 최근 30분 기록으로 바닥 시각)
 *     limit  계정 2 5시간 → 100%     (limit)
 *     reset  팀 C 한도 → 3%          (reset)
 *     login  계정 1 로그인 풀림       (login-lost)
 *   단계마다 [{ now, silent }] 를 돌려준다 — silent는 기록만 쌓는 준비 단계.
 */
const MIN = 60000;

function createFeedSim(R = Date.now()) {
  const ok = (p, resetsAt) => ({ state: 'ok', percent: p, resetsAt });
  const ses = (id, title, state, at, project, projectName) => ({ id, kind: 'chat', title, state, at, project: project || null, projectName: projectName || null });
  const A = {
    // 계정 1: 결제일·듀엣·추가 API까지 있는 Claude 칸(자리 맞춤 시험) — 팀 C는 ChatGPT 칸(크레딧 한 줄, 듀엣·API 없음)
    a: { id: 'a', name: '계정 1', status: 'ok', fetchedAt: null, planLabel: '맥스 20x',
      usage: { session: ok(31, R + 130 * MIN), weekly: ok(40, R + 60 * 60 * MIN), duet: { remaining: 320, limit: 500, used: 180, resetsAt: R + 3 * 24 * 60 * MIN } },
      subscription: { nextChargeAt: R + 9 * 24 * 60 * MIN },
      api: { state: 'ok', monthCents: 1234, balanceCents: -49, grant: { cents: 20000, usedCents: 20049, start: R - 22 * 60 * MIN, end: R + 30 * 24 * 60 * MIN, name: 'API credit (Ultra)' } },
      sessions: [ses('a1', '위젯 문서 정리', 'running', R, 'p1', 'AI 허브'), ses('a2', '영어 단어 카드 만들기', 'running', R, 'p2', '영단어장'), ses('a3', '카메라 가이드북 표', 'stopped', R - 35 * MIN), ses('a4', '개발일지 정리', 'stopped', R - 40 * MIN, 'p1', 'AI 허브')] },
    b: { id: 'b', name: '계정 2 이름이 꽤 길 때', status: 'ok', fetchedAt: null, usage: { session: ok(55, R + 101 * MIN), weekly: ok(58, R + 125 * 60 * MIN) },
      sessions: [ses('b2', '위젯 모션 다듬기', 'running', R), ses('b3', '영어 단어 카드', 'stopped', R - 50 * MIN), ses('b4', '개발일지 3.2판', 'stopped', R - 120 * MIN),
        // 터미널 대화 본보기: 이 컴퓨터 것('로컬')과 다른 컴퓨터 것(컴퓨터 이름)
        { id: 'lc:me:1', kind: 'local', title: '설치 스크립트 고치기', state: 'stopped', at: R - 20 * MIN, noGo: true, local: true, host: 'me', via: 'cli', project: 'dir:me:/w/hub', projectName: 'hub' },
        { id: 'lc:DESKTOP-K:2', kind: 'local', title: '단어 팩 검사', state: 'stopped', at: R - 70 * MIN, noGo: true, local: true, remote: true, host: 'DESKTOP-K', via: 'app', project: 'dir:DESKTOP-K:/w/words', projectName: 'words' }] },
    c: { id: 'c', name: '팀 C', status: 'ok', fetchedAt: null, service: 'chatgpt', planLabel: '플러스', api: { state: 'ok', kind: 'openai', source: 'OpenAI 플랫폼', totalText: '$12.40', balanceText: '$7.60', projects: [{ id: 'Default project', name: 'Default project', monthText: '$2.40', limitText: '' }, { id: 'words', name: 'words', monthText: '$10.00', limitText: '$50.00' }] }, usage: { session: ok(100, R + 22 * MIN), weekly: ok(81, R + 26 * 60 * MIN), credits: { balance: 127.28 } }, sessions: [] },
    d: { id: 'd', name: '예비 D', status: 'auth', fetchedAt: null, usage: null, sessions: null, fresh: true },   // fresh: 한 번도 로그인 안 한 빈 칸 → '로그인'이 서비스부터 물음
  };
  // 화면 시험용: CU_SIM_GEMINI=1 이면 팀 C를 Gemini 칸(세션을 읽지 못하는 서비스)으로 바꿔 봄
  if (process.env.CU_SIM_GEMINI) { A.c.service = 'gemini'; A.c.sessions = process.env.CU_SIM_GEMINI === '2' ? ['로컬 환경 개발 지원 설정', '12월 베트남 날씨', '여행 경비 정산 — 아주 긴 제목이 들어가면 어떻게 보이는지'].map((t, i) => ({ id: `gem:${i}abc1234`, kind: 'gemini', title: t, state: 'stopped', at: null, url: 'https://gemini.google.com/app/0abc1234' })) : null; A.c.planLabel = '프로'; delete A.c.usage.credits; A.c.api = { state: 'ok', kind: 'google', totalText: '₩1,010', balanceText: '', projects: [] }; }
  // CU_SIM_MIX=1 이면 서비스가 섞인 판(12-16 02:01 화면 — 자리 맞춤 · 빈 자리 시험):
  //   Claude 둘(듀엣 있음) · ChatGPT 무료(세션 없음) · Antigravity(세션 없음) · Claude 맥스 · Gemini(대화 다섯 넘게)
  if (process.env.CU_SIM_MIX) {
    delete A.d;
    A.a.usage.duet = { remaining: 0, limit: 500, used: 500, state: 'used_up', totalLimit: 3500, totalUsed: 500, resetsAt: R + 10 * 60 * MIN };
    A.b.usage.duet = { remaining: 489.58, limit: 500, used: 10.42, totalLimit: 3500, totalUsed: 512, resetsAt: R + 3 * 24 * 60 * MIN }; A.b.subscription = { nextChargeAt: R + 6 * 24 * 60 * MIN };
    A.c = { id: 'c', name: '지피티A', status: 'ok', fetchedAt: null, service: 'chatgpt', planLabel: '무료', usage: { weekly: ok(0, R + 29 * 24 * 60 * MIN), credits: { balance: 127.28 } }, sessions: [] };
    A.e = { id: 'e', name: '안티그래비티', status: 'ok', fetchedAt: null, service: 'antigravity', usage: { session: ok(0, R + 298 * MIN), weekly: ok(55, R + 80 * 60 * MIN) }, sessions: [] };
    A.f = { id: 'f', name: '샘플 맥스', status: 'ok', fetchedAt: null, planLabel: '맥스 5x', usage: { session: ok(76, R + 280 * MIN), weekly: ok(34, R + 152 * 60 * MIN), duet: { remaining: 426.36, limit: 500, used: 73.64, resetsAt: R + 3 * 24 * 60 * MIN } }, sessions: [ses('f1', '시나리오 3고', 'stopped', R - 50 * MIN)] };
    A.g = { id: 'g', name: '제미나이A', status: 'ok', fetchedAt: null, service: 'gemini', planLabel: '프로', usage: { session: ok(0, R + 192 * MIN), weekly: ok(1, R + 13 * 60 * MIN) }, api: { state: 'ok', kind: 'google', totalText: '₩0', balanceText: '', projects: [] },
      sessions: ['로컬 환경 개발 지원 설정', '제미나이 채팅 삭제', '12월 베트남 날씨', '여행 경비 정산', '5080·5070 병렬 AI 성능', '촬영 장비 목록', '영어 표현 묻기', '드론 비행 구역', '색보정 순서', '자막 번역'].map((t, i) => ({ id: `gem:${i}abc1234`, kind: 'gemini', title: t, state: 'stopped', at: null, url: 'https://gemini.google.com/app/0abc1234' })) };
  }
  // CU_SIM_DUETUP=1 이면 계정 1의 듀엣 크레딧을 이번 주 다 쓴 상태로(12-15)
  if (process.env.CU_SIM_DUETUP) Object.assign(A.a.usage.duet, { remaining: 0, used: 500, state: 'used_up', totalLimit: 3500, totalUsed: 500 });
  // CU_SIM_HIGGS=1 이면 팀 C를 Higgsfield 칸(월간 크레딧 하나)으로 (12-15)
  if (process.env.CU_SIM_HIGGS) { A.c = { id: 'c', name: 'someone', status: 'ok', fetchedAt: null, service: 'higgsfield', plan: 'Lite', planLabel: 'Lite', api: null, sessions: null,
    usage: { session: { state: 'ok', percent: 30, resetsAt: null, label: '월간 크레딧', left: 840, total: 1200, renew: '2027년 12월 11일' }, weekly: { state: 'none' }, credits: { balance: '840 / 1,200', renew: '2027년 12월 11일' },
      week: { costText: 'US$1.20', credits: 60, features: 2, gens: 4 },
      unlimited: { count: 2, free: 12, saved: 'US$3.40', models: ['Seedream 5.0 Lite', 'FLUX.2 Pro'] },
      hist: [{ feature: 'Kling 4.0', credits: -37.5, at: 1 }, { feature: 'Kling 4.0', credits: -25, at: 2 }, { feature: 'Seedance 2.5', credits: -80, at: 3 }] },   // 값 표(src/higgs-prices.js)와 맞춰 볼 사용 내역
    sessions: (() => {
      // 생성물(만드는 중 하나 · 썸네일 · 프롬프트 · 걸린 시간 · 크레딧/무제한/무료) + 그 밖의 크레딧 내역 — src/services/higgsfield-gens.js higgsSessionsOf와 같은 꼴
      const sw = (c1, c2) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="56" height="56"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs><rect width="56" height="56" fill="url(#g)"/></svg>`)}`;
      const G = [
        ['g0', 'video', 'A lighthouse in a storm, waves crashing, handheld camera', 'Kling 4.0 · 1080p · 5.0s · 16:9', '', 2, true, null, null],
        ['g1', 'video', 'A small paper boat drifting on a calm pond, soft morning light', 'Happy Wan · 480p · 2.0s · 16:9', '−2', 14, false, 65000, sw('#5b8def', '#b8e0c8')],
        ['g2', 'image', '정장 입은 치즈 고양이가 회의실에서 분기 실적을 발표한다', 'GPT Image 2.6 · 1k · 1024x1024', '−1', 31, false, null, sw('#f2a65a', '#772f1a')],
        ['g3', 'image', 'Portrait of a woman in a diner, warm tungsten light, shallow depth of field, 35mm', 'Soul Cinematic · 2k', '무료', 36, false, null, sw('#e9c46a', '#264653')],
        ['g4', 'image', 'Minimal product shot of a ceramic cup on linen', 'FLUX.2 Pro · 1k', '무제한', 44, false, null, sw('#d8e2dc', '#9d8189')],
        ['g5', 'image', '', 'Seedream 4.5', '무료', 44, false, null, null],
        ['g6', 'video', 'The camera starts with a high-angle, sweeping jib-style wide shot of an interrogation room', 'Kling 3.0 · 720p · 15.0s · 16:9 · 오디오', '−20', 300, false, 372000, sw('#3d405b', '#81b29a')],
      ].map(([id, gen, prompt, detail, tail, m, run, took, thumb]) => ({ id: `hfg:${id}`, kind: 'higgsfield', gen, title: (prompt || detail.split(' · ')[0]).slice(0, 60), state: run ? 'running' : 'stopped', at: R - m * MIN,
        tail, detail, ...(took ? { took } : {}), ...(thumb ? { thumb } : {}), ...(prompt ? { prompt } : {}) }));
      const L = [['구독 크레딧', '지급됨', '+1200', 5000], ['Subscription Credits Reset', '차감됨', '−100', 5000], ['Soul ID', '사용', '−25', 20]]
        .map(([f, act, tail, m], i) => ({ id: `hf:${i}`, kind: 'higgsfield', ...(act === '사용' ? { gen: 'etc' } : {}), title: f, state: 'stopped', at: R - m * MIN, noGo: true, tail, detail: act === '사용' ? '' : act }));
      return [...G, ...L].sort((a, b) => (b.state === 'running') - (a.state === 'running') || b.at - a.at);
    })() };
    A.c.usage.gen = { making: { video: 1, image: 0 }, limits: { video: 2, image: 4 }, free: { at: R - 20 * MIN, items: [{ name: 'Kling 4.5 Preview', n: 6, kind: 'video' }, { name: 'Seedance 2.0 Fast', n: 5, kind: 'video' }, { name: 'Higgsfield Soul 2.0', n: 2797, kind: 'image' }, { name: 'Seedream 4.5', n: 29, kind: 'image' }, { name: 'Nano Banana 3', n: 5, kind: 'image' }] } };
    A.c.usage.ledger = [[2, -2, 'v'], [9, -1.5, 'i'], [14, -2, 'v'], [20, -25, 'e'], [31, -1, 'i'], [36, 0, 'i', 'free'], [44, 0, 'i', 'unlim'], [300, -20, 'v'], [2000, -30, 'v'], [5000, 1200, 'e']].map(([m, c, k, how]) => ({ at: R - m * MIN, c, use: c <= 0, n: 1, k, ...(how ? { how } : {}) }));
    A.c.usage.creditUsd = 0.04;
    A.c.usage.unlimited.used = 3;
    A.c.usage.session.renewAt = R + 2 * 24 * 60 * MIN; }
  // CU_SIM_HIGGS=2 이면 예비 D도 Higgsfield 칸으로(Higgsfield 계정 둘 — 설정 › 서비스 › Higgsfield의 '전체 기본' 묶음은 둘 이상일 때 보임, 12-16 10:55)
  if (process.env.CU_SIM_HIGGS === '2') { A.d = JSON.parse(JSON.stringify(A.c)); A.d.id = 'd'; A.d.name = 'studio'; }
  // CU_SIM_OPENCLAW=1 이면 예비 D를 OpenClaw 칸(비용 동그라미 · 시각 대신 토큰인 세션)으로, =2면 연결 전(주소 없음) 칸으로 (12-14)
  if (process.env.CU_SIM_OPENCLAW === '1') {
    const oc = (t, tok, det) => ({ id: `oc:${t}`, kind: 'openclaw', title: t, state: 'stopped', at: null, url: 'https://macbook.example.ts.net/chat/main', tail: tok, detail: det });
    A.d = { id: 'd', name: 'macbook', status: 'ok', fetchedAt: null, service: 'openclaw', gatewayUrl: 'https://macbook.example.ts.net',
      usage: { via: 'web', costs: { today: { label: '오늘', cost: 114.2, costText: 'US$114.20', tokens: '124.1M' }, week: { label: '7일', cost: 263.29, costText: 'US$263.29', tokens: '399.7M' }, month: { label: '30일', cost: 532.12, costText: 'US$532.12', tokens: '812.1M' } } },
      // 그룹·주제·이어진 세션 묶음 · 최근순(시각) 보기(12-15 16:08·16:11)
      sessions: [{ ...oc('자료조사 이어서', '35.9M', 'Anthropic · claude-opus-5-5'), at: Date.now() - 2 * 3600000, atApprox: true },
        { ...oc('[소넷] 현지 검색어 만들기', '2.1M', 'claude-sonnet-5-5'), id: 'oc:child', parent: 'oc:자료조사 이어서', at: Date.now() - 3 * 3600000, atApprox: true },
        { ...oc('번역 시험', '', 'claude-sonnet-5-5'), at: Date.now() - 21 * 3600000, atApprox: true },
        { ...oc('증류진행', '168.0M', 'telegram · claude-opus-5-5'), project: 'oc-grp:telegram:-100574', projectName: '증류', at: Date.now() - 3 * 86400000, atApprox: true },
        { ...oc('그룹 대화', '37.7M', 'telegram · claude-opus-5-5'), project: 'oc-grp:telegram:-533', projectName: '쇼핑몰' }] };
  } else if (process.env.CU_SIM_OPENCLAW === '3') {   // 페어링은 됐는데 권한 부족(12-15)
    A.d = { id: 'd', name: 'OpenClaw', status: 'auth', error: 'OpenClaw 권한 부족 — 연결하기 창의 받은 편지함에서 관리자 권한을 요청하고, 본체에서 openclaw devices approve로 승인하세요', fetchedAt: null, service: 'openclaw', gatewayUrl: 'https://macbookair.tail1.ts.net', usage: null, sessions: null };
  } else if (process.env.CU_SIM_OPENCLAW === '2') {
    A.d = { id: 'd', name: 'OpenClaw', status: 'error', errorCode: 'OC_NO_URL', error: '게이트웨이 주소가 필요해요', fetchedAt: null, service: 'openclaw', gatewayUrl: '', usage: null, sessions: null };
  }
  // CU_SIM_MANY=12 이면 위에서 만든 칸들을 되풀이해 계정을 그 수까지 불림(성능 시험 — 12-16 w_성능: 계정이 많을 때 다시 그리기 비용을 재려고)
  //   id · 이름 · 세션 id에 '-2' '-3' …을 붙여 서로 다른 칸으로. 단계(sim:…)는 처음 칸들에만 걸림.
  if (Number(process.env.CU_SIM_MANY) > 0) {
    const base = Object.values(A), want = Number(process.env.CU_SIM_MANY);
    for (let k = 0; Object.keys(A).length < want; k++) {
      const src = base[k % base.length], tag = `-${Math.floor(k / base.length) + 2}`;
      const c = JSON.parse(JSON.stringify(src));
      c.id = `${src.id}${tag}`; c.name = `${src.name}${tag}`;
      if (Array.isArray(c.sessions)) c.sessions = c.sessions.map((x) => ({ ...x, id: `${x.id}${tag}` }));
      A[c.id] = c;
    }
  }
  // CU_SIM_COUNT=n 이면 계정을 딱 n개로(경우의 수 훑기 — test/fuzz-layout.sh: 계정 1 · 2개일 때의 화면). 위에서 만든 차례의 앞에서부터 남기되,
  //   Higgsfield 칸(CU_SIM_HIGGS)은 자리가 하나라도 있으면 꼭 남김(그 칸이 있을 때의 배치를 보려는 것이라). 모자라면 CU_SIM_MANY로 먼저 불림
  if (Number(process.env.CU_SIM_COUNT) > 0) {
    const want = Number(process.env.CU_SIM_COUNT), ids = Object.keys(A);
    const higgs = ids.find((id) => A[id].service === 'higgsfield');
    const keep = ids.filter((id) => id !== higgs).slice(0, higgs ? Math.max(0, want - 1) : want);
    if (higgs) keep.push(higgs);
    for (const id of ids) if (!keep.includes(id)) delete A[id];
  }
  const b1 = (state) => ses('b1', '표 정리', state, R - 9 * MIN);
  const setB = (p, t) => { A.b.usage.session.percent = p; A.b.fetchedAt = t; };

  const steps = {
    base: () => { setB(55, R - 30 * MIN); return [{ now: R - 30 * MIN }]; },
    reply: () => {
      A.b.sessions.unshift(b1('running')); setB(58, R - 11 * MIN - 40000);
      const first = { now: R - 11 * MIN - 40000, silent: true };
      return [first, { now: R - 9 * MIN, before: () => { A.b.sessions[0] = b1('unread'); A.b.fetchedAt = R - 9 * MIN; } }];
    },
    info: () => { setB(62, R - 8 * MIN); return [{ now: R - 8 * MIN }]; },
    warn: () => { setB(86, R); return [{ now: R }]; },
    limit: () => { setB(100, R + MIN); return [{ now: R + MIN }]; },
    reset: () => { A.c.usage.session = ok(3, R + 5 * 60 * MIN); A.c.fetchedAt = R + 2 * MIN; return [{ now: R + 2 * MIN }]; },
    login: () => { A.a.status = 'auth'; return [{ now: R + 3 * MIN }]; },
  };

  return {
    names: Object.keys(steps),
    /** 지금 가짜 상태 (poller.state() 꼴) */
    state(settings) { return { accounts: Object.values(A).map((a) => JSON.parse(JSON.stringify(a))), lastPollAt: Date.now() - 60000, settings }; },
    step(name) { return steps[name] ? steps[name]() : []; },
  };
}

module.exports = { createFeedSim };
