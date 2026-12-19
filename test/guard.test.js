'use strict';
/**
 * guard.test.js — 12-12 검수(작업자 + 제미나이)에서 찾은 길이 다시 열리지 않게 지키는 시험
 *   ① 화면 HTML의 태그 짝(0.6.8~0.7.3에서 설정 줄 26곳의 닫는 태그가 빠져 위젯 설정 일부가 숨겨졌음)
 *   ② 저장소로 올리는 이름에 이메일이 들어가지 않음
 *   ③ 깨진 기록·설정 파일에서도 기본값으로 돎
 * 돌리기: node test/guard.test.js
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

let n = 0;
const ok = (name, fn) => { fn(); n += 1; console.log(`  통과: ${name}`); };

// ── ① HTML 태그 짝 ─────────────────────────────────────────────
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
/** 아주 작은 태그 읽기 — 여는·닫는 태그의 짝과 부모를 봄 */
function walk(html, onOpen) {
  const stack = [], bad = [];
  const re = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g;
  let m;
  while ((m = re.exec(html))) {
    if (!m[2]) continue;
    const tag = m[2].toLowerCase();
    if (tag === 'path' || tag === 'svg' || tag === 'circle' || tag === 'rect' || tag === 'line' || tag === 'polyline' || tag === 'g') continue;   // 그림 태그는 건너뜀
    const line = html.slice(0, m.index).split('\n').length;
    if (m[1]) {
      const top = stack[stack.length - 1];
      if (!top || top.tag !== tag) bad.push(`${line}줄: </${tag}> 가 <${top ? top.tag : '없음'}> 을 닫음`);
      const k = stack.map((x) => x.tag).lastIndexOf(tag);
      if (k >= 0) stack.length = k;
    } else if (!VOID.has(tag) && !/\/\s*$/.test(m[3])) {
      const cls = (/class="([^"]*)"/.exec(m[3]) || [, ''])[1].split(/\s+/).filter(Boolean);
      const node = { tag, cls, line };
      if (onOpen) onOpen(node, stack[stack.length - 1] || null);
      stack.push(node);
    }
  }
  for (const x of stack) bad.push(`${x.line}줄: <${x.tag}> 가 닫히지 않음`);
  return bad;
}

ok('화면 HTML 셋의 태그 짝이 맞음', () => {
  for (const f of ['index.html', 'widget.html', 'ghost.html']) {
    const bad = walk(fs.readFileSync(path.join(__dirname, '..', 'renderer', f), 'utf8'));
    assert.deepStrictEqual(bad, [], `${f}: ${bad.slice(0, 5).join(' / ')}`);
  }
});

ok('설정 줄(.set-row)은 다른 설정 줄 안에 들어가 있지 않음', () => {
  const nested = [];
  const html = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'index.html'), 'utf8');
  const parents = new Map();
  walk(html, (node, parent) => {
    parents.set(node, parent);
    if (!node.cls.includes('set-row')) return;
    for (let p = parent; p; p = parents.get(p)) if (p.cls.includes('set-row')) { nested.push(`${node.line}줄이 ${p.line}줄 안에`); break; }
  });
  assert.deepStrictEqual(nested, []);
});

// ── ② 이메일을 올리지 않음 ─────────────────────────────────────
ok('올리는 이름: 자동 이름이 이메일 꼴이면 계정 N, 직접 정한 이름은 그대로', () => {
  const { PhoneSync } = require('../src/phone-sync');
  const p = PhoneSync.buildPayload([
    { id: 'a', name: 'someone@gmail.com', customName: false, status: 'ok' },
    { id: 'b', name: '샘플B', customName: false, status: 'ok' },
    { id: 'c', name: 'me@work.kr', customName: true, status: 'ok' },
  ], '');
  assert.deepStrictEqual(p.accounts.map((a) => a.name), ['계정 1', '샘플B', 'me@work.kr']);
  assert.ok(!JSON.stringify(p.accounts[0]).includes('@'));
});

// ── ③ 깨진 파일 ───────────────────────────────────────────────
ok('알림 기록: 안쪽 모양이 틀린 원소는 버리고 사건 찾기가 오류 없이 돎', () => {
  const F = require('../renderer/widget-feed');
  const m = F.fixMemo({ recent: [null, [1, 'reply'], ['x', 1]], win: { 'a:5h': { fired: null }, 'b:5h': { resetsAt: null, fired: [], limited: false } },
    hist: { 'a:5h': 'bad', 'b:5h': [[1, 2], null, ['a', 'b']] }, run: { s1: 'bad', s2: { since: 5, acc: 'a' } }, err: { a: {}, b: 3 } });
  assert.deepStrictEqual(m.recent, [[1, 'reply']]);
  assert.deepStrictEqual(Object.keys(m.win), ['b:5h']);
  assert.deepStrictEqual(m.hist, { 'b:5h': [[1, 2]] });
  assert.deepStrictEqual(Object.keys(m.run), ['s2']);
  assert.deepStrictEqual(m.err, { b: 3 });
  const snap = F.snapshot({ accounts: [{ id: 'a', name: 'A', status: 'ok', usage: { session: { state: 'ok', percent: 10, resetsAt: Date.now() + 1e6 } }, sessions: [] }], settings: {} });
  F.detect(null, snap, Date.now(), m, {});
});

ok('설정: null·빈 글자·틀린 모양은 기본값으로(0으로 바뀌지 않음), 계정·방 이름은 글자만', () => {
  const { Store, DEFAULT_SETTINGS } = require('../src/store');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aihub-guard-'));
  fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ widgetScale: null, unreadKeepDays: '', trendMin: false, hubOpacity: [], trendMinX: 1, storeUrl: {}, widgetPin: true, cardScale: 0.6, perRow: 'abc' }));
  fs.writeFileSync(path.join(dir, 'accounts.json'), JSON.stringify([{ id: 'a1', partition: 'persist:acct-a1', name: { x: 1 }, planLabel: 5 }, null, { id: 7 }]));
  fs.writeFileSync(path.join(dir, 'session-names.json'), JSON.stringify({ s1: '내 방', s2: { a: 1 }, s3: 5 }));
  const st = new Store(dir);
  assert.strictEqual(st.settings.widgetScale, DEFAULT_SETTINGS.widgetScale);
  assert.strictEqual(st.settings.unreadKeepDays, DEFAULT_SETTINGS.unreadKeepDays);
  assert.strictEqual(st.settings.trendMin, DEFAULT_SETTINGS.trendMin);
  assert.strictEqual(st.settings.hubOpacity, DEFAULT_SETTINGS.hubOpacity);
  assert.strictEqual(st.settings.storeUrl, '');
  assert.strictEqual(st.settings.widgetPin, '');
  assert.strictEqual(st.settings.cardScale, 0.6);   // 칸 크기 하한 60% (12-13 11:25)
  assert.strictEqual(st.settings.perRow, 5);
  assert.deepStrictEqual(st.accounts.map((a) => [a.id, a.name, a.planLabel]), [['a1', null, null]]);
  assert.deepStrictEqual(st.sessionNames, { s1: '내 방' });
  fs.rmSync(dir, { recursive: true, force: true });
});

// Higgsfield 기간 · 구간의 전체 기본(12-16 10:55 시안 7 나) — 설정 키 higgsDays · higgsRecentG · higgsRecentC
ok('설정: Higgsfield 전체 기본 — 없으면 1일 · 15분, 틀린 값은 기본으로, 계정 값은 기본과 같아도(1일 · 15분) 그대로 남음', () => {
  const { Store } = require('../src/store');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aihub-higgs-'));
  fs.writeFileSync(path.join(dir, 'settings.json'), '{}');
  fs.writeFileSync(path.join(dir, 'accounts.json'), '[]');
  const st = new Store(dir);
  assert.deepStrictEqual([st.settings.higgsDays, st.settings.higgsRecentG, st.settings.higgsRecentC], [1, [15], [15]]);
  st.setSettings({ higgsDays: 7, higgsRecentG: [60, 5, 5, 999], higgsRecentC: [], acctOpts: { h1: { higgsDays: 1, higgsRecentG: [15] }, h2: { higgsDays: 4, higgsRecentC: [3, 5, 10, 15, 30] } } });
  assert.deepStrictEqual([st.settings.higgsDays, st.settings.higgsRecentG, st.settings.higgsRecentC], [7, [5, 60], [15]]);   // 겹침 · 모르는 값은 빼고 짧은 것부터, 비면 15분
  assert.deepStrictEqual(st.settings.acctOpts, { h1: { higgsDays: 1, higgsRecentG: [15] }, h2: { higgsRecentC: [3, 5, 10, 15] } });   // 이 계정만 1일 · 15분이 남음, 고를 수 없는 4일은 빠짐, 넷까지
  st.setSettings({ higgsDays: 'x', higgsRecentG: 'no' });
  assert.deepStrictEqual([st.settings.higgsDays, st.settings.higgsRecentG], [1, [15]]);
  // 다시 읽어도 같음(파일에 남는 꼴)
  st.setSettings({ higgsDays: 14, higgsRecentC: [30] });
  const again = new Store(dir);
  assert.deepStrictEqual([again.settings.higgsDays, again.settings.higgsRecentC], [14, [30]]);
  fs.rmSync(dir, { recursive: true, force: true });
});

ok('칸의 서비스 바꾸기: 모르는 서비스·같은 서비스는 안 바뀜, 바꾸면 로그인 길·읽힌 표시를 지우고 저장소(partition)는 그대로', () => {
  const { Store } = require('../src/store');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aihub-svc-'));
  fs.writeFileSync(path.join(dir, 'settings.json'), '{}');
  fs.writeFileSync(path.join(dir, 'accounts.json'), JSON.stringify([{ id: 'a1', partition: 'persist:acct-a1' }]));
  const st = new Store(dir);
  const a = () => st.accounts[0];
  assert.strictEqual(st.setService('a1', 'nope'), false);       // 모르는 서비스
  assert.strictEqual(st.setService('a1', 'claude'), false);     // 옛 칸(서비스 칸 없음) = claude → 같은 서비스
  assert.strictEqual(st.setService('없는칸', 'gemini'), false);
  st.markEverOk('a1'); st.setUa('a1', 'firefox');
  assert.strictEqual(a().everOk, true);
  assert.strictEqual(st.setService('a1', 'gemini'), true);
  assert.deepStrictEqual([a().service, a().ua, a().everOk, a().partition], ['gemini', undefined, undefined, 'persist:acct-a1']);
  assert.strictEqual(st.setService('a1', 'claude'), true);      // claude로 되돌리면 서비스 칸을 비움(addAccount와 같은 꼴)
  assert.strictEqual('service' in a(), false);
  const saved = JSON.parse(fs.readFileSync(path.join(dir, 'accounts.json'), 'utf8'));
  assert.deepStrictEqual(saved, [{ id: 'a1', partition: 'persist:acct-a1' }]);   // 파일에도 같은 꼴로
  fs.rmSync(dir, { recursive: true, force: true });
});

console.log(`guard.test.js: ${n}개 통과`);
