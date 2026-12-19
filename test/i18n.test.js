'use strict';
/**
 * test/i18n.test.js — 영어판(12-19): 화면 글이 빠짐없이 영어 사전에 있는지, 시간 글이 고른 꼴인지.
 *   1) 소스의 한국어 글이 모두 T('…')로 감싸였나(tools/i18n/wrap.js 검사 — 감쌀 글 0개)
 *   2) T('…') · K('…')의 한국어 열쇠가 모두 renderer/i18n-en.js에 있나
 *   3) HTML에 박힌 한국어(글 · title · placeholder · aria-label)가 모두 사전에 있나
 *   4) 자리표시자 {0} {1} … 이 한국어와 영어에서 같은가
 *   5) T(): 값 채우기 · 사전에 없을 때 한국어 그대로 · 이름('Claude')은 경고 없이 그대로
 *   6) util.js 시간 글: 영어는 "in 4d 3h · 50m ago · 11:24 PM"(고른 짧은 꼴), 한국어는 그대로
 * 안전: 파일을 읽기만 함
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const acorn = require('acorn');
const walk = require('acorn-walk');

const ROOT = path.join(__dirname, '..');
const EN = require('../renderer/i18n-en.js');
const wrap = require('../tools/i18n/wrap.js');

// 1) 감싸지 않은 한국어 글
const keep = wrap.loadKeep();
const loose = [];
const keys = [];
for (const rel of wrap.sourceFiles()) {
  const r = wrap.processFile(rel, keep);
  for (const it of r.items) loose.push(`${rel}:${it.line}  ${it.key.slice(0, 60)}`);
  const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  let ast;
  try { ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'script', allowHashBang: true, allowReturnOutsideFunction: true, locations: true }); } catch { ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'module', locations: true }); }
  walk.simple(ast, { CallExpression(n) {
    if (n.callee.type === 'Identifier' && (n.callee.name === 'T' || n.callee.name === 'K') && n.arguments[0]?.type === 'Literal' && typeof n.arguments[0].value === 'string') keys.push({ rel, line: n.loc.start.line, key: n.arguments[0].value });
  } });
}
assert.deepStrictEqual(loose, [], `T()로 감싸지 않은 한국어 글 ${loose.length}개 — T('…')로 감싸고 사전에 영어를 더하거나, 화면에 안 나오면 tools/i18n/keep-ko.json에:\n${loose.slice(0, 20).join('\n')}`);
console.log('  통과: 소스의 한국어 글은 모두 T()로 감쌈(또는 일부러 둔 기록 · 맞춰 보기 글)');

// 2) 사전에 없는 열쇠
const miss = keys.filter((k) => /[가-힣]/.test(k.key) && EN[k.key] === undefined).map((k) => `${k.rel}:${k.line}  ${k.key.slice(0, 60)}`);
assert.deepStrictEqual(miss, [], `영어 사전(renderer/i18n-en.js)에 없는 글 ${miss.length}개:\n${miss.slice(0, 20).join('\n')}`);
console.log(`  통과: T() 열쇠 ${new Set(keys.map((k) => k.key)).size}개 모두 사전에 있음`);

// 3) HTML 글
const htmlMiss = [];
for (const f of ['index.html', 'widget.html', 'widget-higgs.html', 'roomwin.html']) {
  const src = fs.readFileSync(path.join(ROOT, 'renderer', f), 'utf8')
    .replace(/<!--[\s\S]*?-->/g, '').replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '');
  const dec = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, '\u00a0').trim();
  const texts = [];
  for (const m of src.matchAll(/(?:title|placeholder|aria-label|alt|data-tip|data-label|data-i18n)="([^"]*[가-힣][^"]*)"/g)) texts.push(dec(m[1]));
  for (const t of src.replace(/<[^>]*>/g, '\u0001').split('\u0001')) if (/[가-힣]/.test(t)) texts.push(dec(t));
  for (const t of texts) if (EN[t] === undefined) htmlMiss.push(`${f}  ${t.slice(0, 60)}`);
}
assert.deepStrictEqual(htmlMiss, [], `HTML 글 가운데 사전에 없는 것 ${htmlMiss.length}개:\n${htmlMiss.slice(0, 20).join('\n')}`);
console.log('  통과: HTML 글(본문 · 풍선말 · 자리 글) 모두 사전에 있음');

// 4) 자리표시자
const ph = (s) => [...new Set(s.match(/\{\d+\}/g) || [])].sort().join(',');
// 자리 열쇠('w|…')는 좁은 자리라 영어가 값 일부를 뺄 수 있음(예: 위젯은 시각만 — 간격은 풍선말) — 그 밖에는 같아야 함
const sub = (k, v) => (v.match(/\{\d+\}/g) || []).every((p) => k.includes(p));
const bad = Object.entries(EN).filter(([k, v]) => (/^[a-z][a-z0-9-]*\|/.test(k) ? !sub(k, v) : ph(k) !== ph(v))).map(([k, v]) => `${k} → ${v}`);
assert.deepStrictEqual(bad, [], `자리표시자가 다른 글:\n${bad.join('\n')}`);
console.log(`  통과: 사전 ${Object.keys(EN).length}줄의 자리표시자가 한국어와 같음`);

// 5) T()
const I18N = require('../renderer/i18n');
I18N.setLang('ko');
assert.strictEqual(I18N.T('{0}분마다', [3]), '3분마다');
I18N.setLang('en');
assert.strictEqual(I18N.T('{0}분마다 갱신', [3]), 'Refreshes every 3m');
assert.strictEqual(I18N.T('사전에 없는 글 {0}', ['x']), '사전에 없는 글 x', '없으면 한국어 그대로');
assert.strictEqual(I18N.T('Claude'), 'Claude');
assert.strictEqual(I18N.K('세션'), '세션', 'K는 열쇠 표시만');
I18N.setLang('ko');
console.log('  통과: T() 값 채우기 · 없는 글은 한국어 그대로 · K()는 바꾸지 않음');

// 6) util.js 시간 글 — 화면처럼 i18n.js를 먼저 싣고 util.js를 돌림(el · $ 같은 DOM 함수는 부르지 않음)
function utilIn(lang, now) {
  const ctx = { console, matchMedia: () => ({ matches: false, addEventListener() {} }), document: undefined, Date: class extends Date { constructor(...a) { if (a.length) super(...a); else super(now); } static now() { return now; } }, location: { search: `?lang=${lang}` }, URLSearchParams };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'renderer/i18n-en.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'renderer/i18n.js'), 'utf8'), ctx);
  vm.runInContext(`${fs.readFileSync(path.join(ROOT, 'renderer/util.js'), 'utf8')}\n;globalThis.__u = { fmtLeft, leftReset, untilReset, leftBare, fmtLeftShort, leftTiny, ago, hhmm, fmtDate, fmtDay, clockSec };`, ctx);
  return ctx.__u;
}
const now = new Date(2026, 11, 19, 23, 24, 5).getTime();   // 12월 19일(토) 23:24:05
const H = 3600e3, M = 60e3;
const en = utilIn('en', now), ko = utilIn('ko', now);
assert.strictEqual(en.fmtLeft(now + 4 * 24 * H + 3 * H + 30e3), 'in 4d 3h');
assert.strictEqual(en.fmtLeft(now + 72 * M + 30e3), 'in 1h 12m');
assert.strictEqual(en.ago(now - 50 * M), '50m ago');
assert.strictEqual(en.ago(now - 10e3), 'Just now');
assert.strictEqual(en.hhmm(now), '11:24 PM');
assert.strictEqual(en.leftReset(now + 8 * M + 30e3), 'Resets in 8m');
assert.strictEqual(en.leftReset(now + 20e3), 'Resets soon');
assert.strictEqual(en.leftBare(now + 20e3), '<1m');
assert.strictEqual(en.leftTiny(now + 3 * H + 30e3), '3h');
assert.strictEqual(en.fmtDay(now), 'Sat 12/19');
assert.strictEqual(en.fmtDate(now), 'Sat 12/19 11:24 PM');
assert.strictEqual(en.clockSec(now), '11:24 PM');
assert.strictEqual(ko.fmtLeft(now + 4 * 24 * H + 3 * H + 30e3), '4일 3시간 뒤');
assert.strictEqual(ko.ago(now - 50 * M), '50분 전');
assert.strictEqual(ko.hhmm(now), '23:24');
assert.strictEqual(ko.leftReset(now + 20e3), '곧 리셋');
assert.strictEqual(ko.untilReset(now + 72 * M + 30e3), '리셋까지 1시간 12분');
assert.strictEqual(ko.leftTiny(now + 20e3), '곧');
assert.strictEqual(ko.fmtDate(now), '12/19(토) 23:24');
assert.strictEqual(ko.clockSec(now), '23:24:05');
console.log('  통과: 시간 글 — 영어 짧은 꼴(in 4d 3h · 50m ago · 11:24 PM) · 한국어는 그대로');
