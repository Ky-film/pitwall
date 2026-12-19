'use strict';
/**
 * widget-box.test.js — 위젯 가로·세로 따로(renderer/widget-box.js) · Higgsfield 계산(renderer/higgs-calc.js) 시험 (12-16)
 *   node test/widget-box.test.js
 * 확인: 설정 다듬기(틀린 값 버림 · 한계) / 면 상자 한계(최소 · 작업 영역) / 캐릭터 늘리기 한계(크기 막대 40%보다 작아지지 않음)
 *       / 끌기 계산(변 = 한 축 · 모서리 = 두 축 · 반대쪽 붙듦) / store가 widgetBox · widgetShow를 다듬음(옛 widgetHiggs 옮김) / 띄울 위젯 판단(showOf)
 *       / Higgsfield 계산이 허브 칸(renderer/cards.js)의 같은 함수와 결과가 같음(두 곳이 어긋나지 않게)
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const B = require('../renderer/widget-box');
const H = require('../renderer/higgs-calc');

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('  ✓', name); };

// ── 설정 다듬기 ─────────────────────────────────────────
ok('다듬기: 모양 아닌 값 · 틀린 꼴은 버림', () => {
  for (const bad of [null, 3, 'x', [], [1, 2]]) assert.deepStrictEqual(B.normalize(bad), {});
  assert.deepStrictEqual(B.normalize({ nope: { w: 300 }, list: 'x', focus: { w: 'abc' } }), {});
});
ok('다듬기: 면 모양은 한계 안 정수 px · 정한 축만 남음', () => {
  const o = B.normalize({ list: { w: 10, h: 99999 }, focus: { h: '260.4' }, strip: { w: 300.6 } });
  assert.deepStrictEqual(o.list, { w: B.PANEL.list.minW, h: B.PANEL.list.maxH });
  assert.deepStrictEqual(o.focus, { h: 260 });
  assert.deepStrictEqual(o.strip, { w: 301 });
});
ok('다듬기: 캐릭터는 배율 0.2~2.2, 둘 다 1이면 지움', () => {
  assert.deepStrictEqual(B.normalize({ character: { x: 5, y: 0 } }).character, { x: B.CHAR.max, y: 0.2 });
  assert.deepStrictEqual(B.normalize({ character: { x: 1, y: 1 } }), {});
  assert.deepStrictEqual(B.normalize({ character: { x: 1.234 } }).character, { x: 1.23, y: 1 });
});

// ── 면 상자 ─────────────────────────────────────────────
ok('면 상자: 정하지 않은 모양 · 축은 null(내용에 맞춤)', () => {
  assert.deepStrictEqual(B.panelBox({}, 'list'), { w: null, h: null });
  assert.deepStrictEqual(B.panelBox({ list: { w: 300 } }, 'list'), { w: 300, h: null });
  assert.deepStrictEqual(B.panelBox({ list: { w: 300 } }, 'character'), { w: null, h: null });
});
ok('면 상자: 최소 크기 아래로 안 감 · 작업 영역 90%(배율 반영)를 넘지 않음', () => {
  assert.deepStrictEqual(B.panelBox({ focus: { w: 1, h: 1 } }, 'focus'), { w: B.PANEL.focus.minW, h: B.PANEL.focus.minH });
  const b = B.panelBox({ list: { w: 5000, h: 5000 } }, 'list', { zoom: 2, area: { width: 1000, height: 800 } });
  assert.strictEqual(b.w, 450);   // 1000 × 0.9 ÷ 2
  assert.strictEqual(b.h, 360);   //  800 × 0.9 ÷ 2
  // 영역이 아주 작아도 최소 크기는 지킴(글이 겹치지 않는 것이 먼저)
  const tiny = B.panelBox({ list: { w: 5000, h: 5000 } }, 'list', { zoom: 1.8, area: { width: 300, height: 200 } });
  assert.deepStrictEqual(tiny, { w: B.PANEL.list.minW, h: B.PANEL.list.minH });
});

// ── 캐릭터 늘리기 ───────────────────────────────────────
ok('캐릭터: 아래 끝 = 크기 막대 40% 그림 폭(+1px) — 어느 축도 그보다 작아지지 않음', () => {
  const lim = B.charLimits({ W: 304, Wmin: 121.6, ratio: 0.7, area: { width: 1920, height: 1200 } });
  assert.ok(Math.abs(lim.minX - 122.6 / 304) < 1e-9 && lim.minY === lim.minX);
  const k = B.charStretch({ character: { x: 0.01, y: 0.01 } }, lim);
  assert.ok(304 * k.x >= 121.6 && 304 * k.y >= 121.6);
  // 크기 막대를 이미 40%로 줄였으면 더 줄이지 않음(배율 1이 아래 끝)
  const lim2 = B.charLimits({ W: 121.6, Wmin: 121.6, ratio: 0.7 });
  assert.strictEqual(B.charStretch({ character: { x: 0.5, y: 0.5 } }, lim2).x, 1);
});
ok('캐릭터: 위 끝 = 가로 작업 영역 60% · 세로 90% · 2.2배', () => {
  const lim = B.charLimits({ W: 400, Wmin: 100, ratio: 0.5, area: { width: 1000, height: 1000 } });
  assert.strictEqual(lim.maxX, 1.5);              // 1000 × 0.6 ÷ 400
  assert.strictEqual(lim.maxY, 1.125);            // 1000 × 0.9 ÷ 800
  assert.deepStrictEqual(B.charStretch({ character: { x: 9, y: 9 } }, lim), { x: 1.5, y: 1.125 });
  assert.strictEqual(B.charLimits({ W: 100, Wmin: 40 }).maxX, B.CHAR.max);
});

// ── 끌기 ───────────────────────────────────────────────
ok('끌기: 변은 한 축만, 모서리는 두 축(비율 매이지 않음)', () => {
  const s = { w: 280, h: 300 };
  assert.deepStrictEqual(B.dragPanel('e', s, 40, 99), { w: 320, h: 300 });
  assert.deepStrictEqual(B.dragPanel('w', s, 40, 0), { w: 240, h: 300 });   // 왼쪽 변을 오른쪽으로 = 좁아짐
  assert.deepStrictEqual(B.dragPanel('n', s, 0, -50), { w: 280, h: 350 });
  assert.deepStrictEqual(B.dragPanel('se', s, 20, -60), { w: 300, h: 240 });
  assert.deepStrictEqual(B.dragPanel('e', s, 40, 0, 2), { w: 300, h: 300 });   // 크기 막대 200%: 화면 40px = 면 20px
});
ok('끌기: 캐릭터는 보이는 몸이 손가락을 따라 커지는 만큼 배율이 바뀜', () => {
  const s = { x: 1, y: 1.2, bw: 300, bh: 450 };
  assert.deepStrictEqual(B.dragChar('e', s, 60, 0), { x: 1.2, y: 1.2 });
  assert.deepStrictEqual(B.dragChar('s', s, 0, -90), { x: 1, y: 0.96 });
  assert.deepStrictEqual(B.dragChar('nw', s, 30, 45), { x: 0.9, y: 1.08 });
});
ok('끌기: 붙드는 모서리는 끄는 쪽의 반대', () => {
  assert.deepStrictEqual(B.pinOf('e'), { ax: 'l', ay: 't' });
  assert.deepStrictEqual(B.pinOf('w'), { ax: 'r', ay: 't' });
  assert.deepStrictEqual(B.pinOf('n'), { ax: 'l', ay: 'b' });
  assert.deepStrictEqual(B.pinOf('nw'), { ax: 'r', ay: 'b' });
  assert.deepStrictEqual(B.pinOf('se'), { ax: 'l', ay: 't' });
  assert.strictEqual(B.DIRS.length, 8);
});

// ── store ──────────────────────────────────────────────
ok('store: widgetBox · widgetShow · widgetHiggsPos 기본값과 다듬기 · 옛 widgetHiggs 옮김', () => {
  const { Store, DEFAULT_SETTINGS } = require('../src/store');
  assert.deepStrictEqual(DEFAULT_SETTINGS.widgetBox, {});
  assert.strictEqual(DEFAULT_SETTINGS.widgetShow, 'both');
  assert.ok(!('widgetHiggs' in DEFAULT_SETTINGS));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wbox-'));
  try {
    const st = new Store(dir);
    assert.strictEqual(st.settings.widgetShow, 'both');
    st.setSettings({ widgetBox: { list: { w: 5, h: 400 }, character: { x: 1.5 }, bad: 1 }, widgetShow: 'x', widgetHiggsPos: { x: 10.4, y: 'a' } });
    assert.deepStrictEqual(st.settings.widgetBox, { list: { w: 200, h: 400 }, character: { x: 1.5, y: 1 } });
    assert.strictEqual(st.settings.widgetShow, 'both');
    assert.strictEqual(st.settings.widgetHiggsPos, null);
    st.setSettings({ widgetShow: 'higgs', widgetHiggsPos: { x: 10.4, y: 20, ax: 'l', ay: 'x' } });
    assert.strictEqual(st.settings.widgetShow, 'higgs');
    assert.deepStrictEqual(st.settings.widgetHiggsPos, { x: 10, y: 20, ax: 'l', ay: 'b' });
    // 위젯 화면 차례에 Higgsfield가 붙고, 기본 화면은 될 수 없음
    st.setSettings({ widgetScreens: [{ id: 'home', on: true, sec: 12 }], widgetHome: 'higgs' });
    assert.ok(st.settings.widgetScreens.some((x) => x.id === 'higgs' && x.on));
    assert.strictEqual(st.settings.widgetHome, 'home');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  // 옛 설정 파일: widgetHiggs false → '위젯만', true → '둘 다', 옛 키는 지움
  for (const [old, want] of [[false, 'widget'], [true, 'both']]) {
    const d2 = fs.mkdtempSync(path.join(os.tmpdir(), 'wbox-'));
    try {
      fs.writeFileSync(path.join(d2, 'settings.json'), JSON.stringify({ widgetHiggs: old }));
      const s2 = new Store(d2);
      assert.strictEqual(s2.settings.widgetShow, want);
      assert.ok(!('widgetHiggs' in s2.settings));
    } finally { fs.rmSync(d2, { recursive: true, force: true }); }
  }
});
ok('띄울 위젯: 셋 가운데 하나 · Higgsfield 계정이 없으면 위젯', () => {
  const H2 = [{ service: 'claude' }, { service: 'higgsfield' }], none = [{ service: 'claude' }, { service: 'higgsfield', hidden: true }];
  const f = (mode, accs) => { const v = H.showOf({ widgetShow: mode }, accs); return [v.body, v.win, v.screen, v.hideInBody]; };
  assert.deepStrictEqual(f(undefined, H2), [true, true, false, true]);    // 기본 둘 다: Higgsfield는 창 쪽에만
  assert.deepStrictEqual(f('both', H2), [true, true, false, true]);
  assert.deepStrictEqual(f('widget', H2), [true, false, true, false]);    // 위젯만: 본체에 Higgsfield 화면이 지나감
  assert.deepStrictEqual(f('higgs', H2), [false, true, false, true]);     // Higgsfield 창만
  for (const m of ['both', 'widget', 'higgs']) assert.deepStrictEqual(f(m, none), [true, false, false, false]);   // 계정이 없으면(숨김 포함) 위젯만
});

// ── Higgsfield 계산 = 허브 칸(cards.js)과 같은 결과 ──────────
//   cards.js는 브라우저 파일이라 통째로 못 읽음 → 같은 이름 함수의 글을 떼어 와 같은 입력으로 돌려 봄
const cardsSrc = fs.readFileSync(path.join(__dirname, '../renderer/cards.js'), 'utf8');
function pick(re) { const m = re.exec(cardsSrc); assert.ok(m, `cards.js에서 못 찾음: ${re}`); return m[0]; }
const { T } = require('../renderer/i18n');   // cards.js 글은 T('…')로 감싸여 있음(12-19 영어판) — 떼어 온 함수가 쓰게 넘김
const cardsFns = new Function('state', 'T', [
  pick(/const HIGGS_DAYS = \[[^\]]*\];/), pick(/const higgsDaysOf = [^\n]*/),
  pick(/function higgsSum\(ledger, min, now = Date\.now\(\)\) \{[\s\S]*?\n\}/),
  pick(/const HIGGS_RECENT = \[[^\]]*\];/), pick(/const HIGGS_RECENT_KEY = [^\n]*/), pick(/const higgsSpanText = [^\n]*/),
  pick(/function higgsRecentOf\(id, what\) \{[\s\S]*?\n\}/),
  'return { higgsDaysOf, higgsSum, higgsSpanText, higgsRecentOf };',
].join('\n'));
const MIN = 60000, NOW = 1_800_000_000_000;
const ledger = [[2, -2, 'v'], [9, -1.5, 'i'], [14, -2, 'v', 2], [20, -25, 'e'], [31, -1, 'i'], [36, 0, 'i'], [44, 0, 'a'], [300, -20, 'v'], [2000, -30, 'v'], [5000, 1200, 'e'], [-5, -3, 'v']]
  .map(([m, c, k, nn]) => ({ at: NOW - m * MIN, c, use: c <= 0, n: nn || 1, k }));
ok('Higgsfield: 쓴 크레딧 · 만든 수(전체 · 종류별)가 cards.js higgsSum과 같음', () => {
  const C = cardsFns({ settings: {} }, T);
  for (const min of [3, 15, 60, 1440, 7 * 1440, 30 * 1440]) assert.deepStrictEqual(H.sum(ledger, min, NOW), C.higgsSum(ledger, min, NOW), `${min}분`);
});
ok('Higgsfield: 기간 · 최근 구간 · 구간 이름이 cards.js와 같음', () => {
  const settings = { acctOpts: { a: { higgsDays: 7, higgsRecentG: [60, 5, 5, 999], higgsRecentC: [] }, b: { higgsDays: 4 } } };
  const C = cardsFns({ settings }, T);
  for (const id of ['a', 'b', 'zz']) {
    assert.strictEqual(H.daysOf(settings, id), C.higgsDaysOf(id));
    for (const w of ['g', 'c']) assert.deepStrictEqual(H.recentOf(settings, id, w), C.higgsRecentOf(id, w));
  }
  for (const m of [3, 15, 60, 180, 720]) assert.strictEqual(H.spanText(m), C.higgsSpanText(m));
});
// 전체 기본(12-16 10:55 시안 7 나): 계정 값 → 전체 기본(settings.higgsDays · higgsRecentG · C) → 1일 · 15분 — cards.js와 higgs-calc.js가 같은 차례
ok('Higgsfield: 전체 기본을 계정 값 다음으로 따르고, 틀린 전체 기본은 1일 · 15분 — cards.js와 같음', () => {
  const settings = { higgsDays: 7, higgsRecentG: [30, 5], higgsRecentC: [999], acctOpts: { a: { higgsDays: 1, higgsRecentG: [15] }, b: { higgsRecentC: [60] } } };
  const C = cardsFns({ settings }, T);
  for (const id of ['a', 'b', 'zz', null]) {
    assert.strictEqual(H.daysOf(settings, id), C.higgsDaysOf(id));
    for (const w of ['g', 'c']) assert.deepStrictEqual(H.recentOf(settings, id, w), C.higgsRecentOf(id, w));
  }
  assert.strictEqual(H.daysOf(settings, 'a'), 1);                      // 이 계정만 1일(전체 기본 7일)
  assert.strictEqual(H.daysOf(settings, 'b'), 7);                      // 따로 정하지 않음 → 전체 기본
  assert.deepStrictEqual(H.recentOf(settings, 'a', 'g'), [15]);        // 이 계정만 15분(전체 기본 5 · 30분)
  assert.deepStrictEqual(H.recentOf(settings, 'b', 'g'), [5, 30]);     // 전체 기본(짧은 것부터)
  assert.deepStrictEqual(H.recentOf(settings, 'b', 'c'), [60]);
  assert.deepStrictEqual(H.recentOf(settings, 'zz', 'c'), [15]);       // 전체 기본이 틀린 값 → 15분
  assert.strictEqual(H.daysOf({ higgsDays: 4 }, 'x'), 1);              // 고를 수 없는 전체 기본 → 1일
});
ok('Higgsfield 창 요약: 남은 · 비율 · 기간 사용 · 최근 첫 구간 · 동시 생성', () => {
  const a = { id: 'a', usage: { session: { left: 100, total: 1200 }, ledger, gen: { making: { video: 1, image: 0 }, limits: { video: 2, image: 4 } } } };
  const v = H.summary(a, { acctOpts: { a: { higgsRecentG: [60] } } }, NOW);
  assert.strictEqual(v.left, 100); assert.strictEqual(v.leftPct, 8); assert.strictEqual(v.low, true);
  assert.strictEqual(v.days, 1); assert.strictEqual(v.dayText, '1일');
  assert.strictEqual(v.used, H.sum(ledger, 1440, NOW).credits); assert.strictEqual(v.made, H.sum(ledger, 1440, NOW).gens);
  assert.deepStrictEqual(v.recent, { g: 60, c: 15, rg: H.sum(ledger, 60, NOW).gens, rc: H.sum(ledger, 15, NOW).credits });
  assert.deepStrictEqual(v.making, { video: 1, image: 0 });
  // 내역이 아직 없으면 사이트 요약(최근 7일)
  const w = H.summary({ id: 'b', usage: { session: {}, week: { credits: 60, gens: 4 } } }, {}, NOW);
  assert.deepStrictEqual([w.days, w.used, w.made, w.recent, w.left, w.leftPct], [7, 60, 4, null, null, null]);
});

ok('위젯 화면 차례: Higgsfield 화면은 쪽 수가 있을 때만(\'위젯만\'이고 계정이 있을 때) 지나감', () => {
  const { createChannel } = require('../renderer/widget-channel');
  const ch = createChannel({ onChange() {}, clock: () => 0, autoTick: false });
  ch.setOptions({ alerts: true, hold: false, home: 'home', screens: [{ id: 'home', on: true, sec: 12 }, { id: 'higgs', on: true, sec: 12 }, { id: 'calendar', on: true, sec: 12 }] });
  assert.deepStrictEqual(ch.current().seq.map((x) => x.id), ['home', 'calendar']);   // 기본 0쪽 → 빠짐
  ch.setGroups({ higgs: 2 });
  assert.deepStrictEqual(ch.current().seq.map((x) => [x.id, x.n]), [['home', 1], ['higgs', 2], ['calendar', 1]]);
  ch.setGroups({ higgs: 0 });
  assert.deepStrictEqual(ch.current().seq.map((x) => x.id), ['home', 'calendar']);
});

console.log(`widget-box.test 모두 통과 (${n}개)`);
