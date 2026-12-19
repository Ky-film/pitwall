#!/usr/bin/env node
'use strict';
/**
 * tools/i18n/wrap.js — 소스의 한국어 글을 T('…')로 감싸는 도구 · 감싸지 않은 한국어 글을 찾는 검사(12-19 영어판).
 *
 * ▣ 쓰는 법
 *   node tools/i18n/wrap.js                  감쌀 글만 보고(파일은 안 고침) 몇 개인지 알려 줌
 *   node tools/i18n/wrap.js --write          실제로 고침
 *   node tools/i18n/wrap.js --keys 파일.json  T()로 감싼(또는 감쌀) 글의 열쇠 목록을 씀(사전 만들기·검사용)
 *   main 쪽 파일의 함수 밖 글은 T 대신 K('…')(표시만 하고 바꾸지 않음) — 쓰는 곳에서 T(값)으로 바꿔 보여 줄 것
 *   node tools/i18n/wrap.js --seed merged.json  (처음 한 번) 문구 검수 표에서 '로그·맞춰 보기·안 보임' 글을 keep-ko.json으로
 *
 * ▣ 감싸는 꼴
 *   '세션 접기'               → T('세션 접기')
 *   `${n}분 전`               → T('{0}분 전', [n])        자리표시자 번호는 식이 나오는 차례
 *   `${a} · ${`${b}개`}`      → T('{0} · {1}', [a, T('{0}개', [b])])   안쪽부터
 *
 * ▣ 감싸지 않는 것(그대로 한국어)
 *   · 주석(애초에 글이 아님) · 정규식 · 객체 열쇠 · require 경로 · 'use strict'
 *   · 같다/다르다 비교(=== 등) · switch case · .includes/.startsWith/.match/.split/.replace 같은 맞춰 보기의 값
 *   · console.* 로 남기는 기록 · '[위젯] …'처럼 대괄호 꼬리표로 시작하는 기록 글 · 이미 T() 안
 *   · keep-ko.json 에 적힌 글 — 화면에 안 나오는 기록 글, 바깥 화면(Higgsfield·Gemini)의 글과 맞춰 보는 글 등
 *   · '// i18n-off' 와 '// i18n-on' 주석 사이(이미 언어별로 갈라 쓴 곳)
 *   · SKIP_FILES 파일 통째(시험 갈고리 · 기록기 · 환경 점검 · 두 말로 이미 쓴 MCP 안내)
 *
 * ▣ 검사로 쓸 때(test/i18n.test.js가 부름): 감쌀 글이 0개여야 함 — 새 한국어 글을 넣었으면
 *   T()로 감싸고 renderer/i18n-en.js에 영어를 더하거나, 화면에 안 나오는 글이면 keep-ko.json에 넣는다.
 */
const fs = require('fs');
const path = require('path');
const acorn = require('acorn');
const walk = require('acorn-walk');

const ROOT = path.resolve(__dirname, '..', '..');
const HAN = /[가-힣]/;
const KEEP_FILE = path.join(__dirname, 'keep-ko.json');
// 통째로 건너뛰는 파일 — 화면에 안 나오는 글만 있음
const SKIP_FILES = new Set([
  'src/main/test-hooks.js',   // 시험 갈고리(기록 · 시험 계정 이름)
  'src/logger.js',            // 기록 파일 글
  'src/env-check.js',         // 환경 점검 기록
  'src/mcp-stdio.js',         // 다른 AI 앱이 띄우는 작은 프로그램 — 안내를 이미 한 · 영 두 말로 씀(언어 설정을 모름)
  'renderer/i18n.js', 'renderer/i18n-en.js', 'renderer/logo-art.js',
]);
// 맞춰 보기 쪽 메서드 — 이 메서드의 값으로 쓴 글은 바깥 글과 견주는 것이라 그대로
const MATCH_METHODS = new Set(['includes', 'startsWith', 'endsWith', 'indexOf', 'lastIndexOf', 'match', 'matchAll', 'test', 'split', 'replace', 'replaceAll', 'search', 'localeCompare', 'has', 'get', 'set', 'delete']);
const LOG_OBJECTS = new Set(['console']);

/** 소스 파일 목록 — renderer · src · main.js (node_modules · test · tools 제외) */
function sourceFiles() {
  const out = ['main.js'];
  (function w(d) {
    for (const n of fs.readdirSync(path.join(ROOT, d))) {
      const rel = path.posix.join(d, n);
      const st = fs.statSync(path.join(ROOT, rel));
      if (st.isDirectory()) { if (!['node_modules', 'fonts', 'vendor'].includes(n)) w(rel); } else if (n.endsWith('.js')) out.push(rel);
    }
  })('renderer');
  (function w(d) {
    for (const n of fs.readdirSync(path.join(ROOT, d))) {
      const rel = path.posix.join(d, n);
      const st = fs.statSync(path.join(ROOT, rel));
      if (st.isDirectory()) w(rel); else if (n.endsWith('.js')) out.push(rel);
    }
  })('src');
  return out.filter((f) => !SKIP_FILES.has(f));
}

function parse(src, comments) {
  const o = { ecmaVersion: 'latest', locations: true, allowHashBang: true, allowReturnOutsideFunction: true, onComment: comments };
  try { return acorn.parse(src, { ...o, sourceType: 'script' }); } catch { return acorn.parse(src, { ...o, sourceType: 'module' }); }
}

/** 문구 검수 표·keep-ko에 맞춰 보는 글(문서 뽑기 도구와 같은 꼴): 식은 '${식 60자}' */
function matchText(src, n) {
  if (n.type === 'Literal') return n.value;
  let t = '';
  n.quasis.forEach((q, i) => {
    t += q.value.cooked;
    if (i < n.expressions.length) { const e = n.expressions[i]; t += '${' + src.slice(e.start, e.end).replace(/\s+/g, ' ').slice(0, 60) + '}'; }
  });
  return t;
}
const hasHan = (n) => (n.type === 'Literal' ? typeof n.value === 'string' && HAN.test(n.value) : n.quasis.some((q) => HAN.test(q.value.cooked || '')));

/** 이 글이 놓인 자리 때문에 감싸면 안 되나 */
function structuralSkip(n, anc) {
  const p = anc[anc.length - 2];
  if (!p) return 'top';
  if (n.type === 'Literal' && n.regex) return 'regex';
  if (p.type === 'TaggedTemplateExpression') return 'tagged';
  if ((p.type === 'Property' || p.type === 'MethodDefinition' || p.type === 'PropertyDefinition') && p.key === n && !p.computed) return 'key';
  if (p.type === 'ExpressionStatement' && p.directive) return 'directive';
  if (p.type === 'BinaryExpression' && ['===', '!==', '==', '!=', 'in'].includes(p.operator)) return 'compare';
  if (p.type === 'SwitchCase' && p.test === n) return 'case';
  if (p.type === 'ImportExpression' || p.type === 'ImportDeclaration') return 'import';
  if (p.type === 'MemberExpression' && p.property === n) return 'member';
  for (let i = anc.length - 2; i >= 0; i--) {
    const a = anc[i];
    if (a.type === 'CallExpression' || a.type === 'NewExpression') {
      const c = a.callee;
      if (c.type === 'Identifier' && ['T', 'K', 'require', 'RegExp'].includes(c.name)) return c.name === 'T' || c.name === 'K' ? 'already' : 'require';
      if (c.type === 'MemberExpression' && c.object.type === 'Identifier' && LOG_OBJECTS.has(c.object.name)) return 'log';
      // 맞춰 보기 메서드의 바로 그 값(인수)일 때만 — 더 바깥의 부름은 상관없음
      if (i === anc.length - 2 && c.type === 'MemberExpression' && !c.computed && MATCH_METHODS.has(c.property.name) && a.arguments.includes(n)) return 'match';
    }
  }
  return null;
}

function loadKeep() {
  try { return JSON.parse(fs.readFileSync(KEEP_FILE, 'utf8')); } catch { return {}; }
}
const keepHas = (keep, file, text) => (keep[file] || []).includes(text);

/** 따옴표 하나로 감싼 JS 글(소스 꼴과 같게) */
function q(s) { return "'" + s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029') + "'"; }

/**
 * 한 파일: 감쌀 글(targets)을 찾고, 고친 소스를 만듦.
 * 돌려주는 것 { out, items: [{ line, key, match, top }], skipped: [{line, why, text}] }
 */
function processFile(rel, keep) {
  return processSource(fs.readFileSync(path.join(ROOT, rel), 'utf8'), rel, keep);
}
/** 글(소스) 하나를 처리 — processFile과 같음. 앱 밖의 글(폰 · 웹 앱 <script>)에도 씀. rel은 keep · K 판단용 이름 */
function processSource(src, rel, keep) {
  const comments = [];
  const ast = parse(src, comments);
  // '// i18n-off' … '// i18n-on' 사이는 건너뜀 — 이미 언어별로 갈라 쓴 곳(util.js 시간 글 등)
  const off = [];
  for (const c of comments) {
    if (/\bi18n-off\b/.test(c.value)) off.push([c.end, src.length]);
    else if (/\bi18n-on\b/.test(c.value) && off.length) off[off.length - 1][1] = c.start;
  }
  const inOff = (n) => off.some(([a, b]) => n.start >= a && n.end <= b);
  const targets = [];
  const skipped = [];
  walk.ancestor(ast, {
    Literal(n, _s, anc) { visit(n, anc); },
    TemplateLiteral(n, _s, anc) { visit(n, anc); },
  });
  function visit(n, anc) {
    if (!hasHan(n)) return;
    const why = inOff(n) ? 'off' : structuralSkip(n, anc);
    const mt = matchText(src, n);
    if (why) { skipped.push({ line: n.loc.start.line, why, text: mt }); return; }
    // '은/는' 같은 조사 짝(조사 붙이기 함수에 넘기는 표시 — 글이 아님)
    if (/^[가-힣]{1,3}\/[가-힣]{1,3}$/.test(mt)) { skipped.push({ line: n.loc.start.line, why: 'josa', text: mt }); return; }
    // '[위젯] …' 처럼 대괄호 꼬리표로 시작하는 글은 기록(로그) 글
    if (/^\[[^\]]*[가-힣][^\]]*\]/.test(mt)) { skipped.push({ line: n.loc.start.line, why: 'logtag', text: mt }); return; }
    if (keepHas(keep, rel, mt)) { skipped.push({ line: n.loc.start.line, why: 'keep', text: mt }); return; }
    const top = !anc.some((a) => /Function/.test(a.type));
    targets.push({ n, top });
  }
  const isTarget = new Map(targets.map((x) => [x.n, x]));
  const items = [];
  // 범위 [s,e)를 다시 쓰되, 안의 대상 마디는 바꿔서
  function emit(s, e) {
    let out = '';
    let pos = s;
    const inner = targets.filter((x) => x.n.start >= s && x.n.end <= e)
      .filter((x) => !targets.some((y) => y !== x && y.n.start <= x.n.start && y.n.end >= x.n.end && y.n.start >= s && y.n.end <= e && !(y.n.start === s && y.n.end === e)))
      .sort((a, b) => a.n.start - b.n.start);
    for (const x of inner) {
      if (x.n.start === s && x.n.end === e) continue;
      out += src.slice(pos, x.n.start) + gen(x.n);
      pos = x.n.end;
    }
    return out + src.slice(pos, e);
  }
  function gen(n) {
    const x = isTarget.get(n);
    // main 쪽 함수 밖(파일을 읽을 때 한 번 정해지는 표)은 K('…') — 그 자리에선 바꾸지 않고, 쓰는 곳에서 T(값)으로 바꿈.
    //   main은 다시 읽히지 않아서, 언어를 바꿔도 표가 옛 말에 묶이지 않게(화면은 언어를 바꾸면 다시 읽으므로 T 그대로)
    const fn = x.top && !rel.startsWith('renderer/') ? 'K' : 'T';
    if (n.type === 'Literal') {
      items.push({ line: n.loc.start.line, key: n.value, match: n.value, top: x.top, fn });
      return `${fn}(${q(n.value)})`;
    }
    let key = '';
    n.quasis.forEach((qq, i) => { key += qq.value.cooked.replace(/\{(\d+)\}/g, '{{$1}}'); if (i < n.expressions.length) key += `{${i}}`; });
    if (fn === 'K' && n.expressions.length) throw new Error(`${rel}:${n.loc.start.line} main 함수 밖의 \`…\${}…\` 글은 손으로 고칠 것`);
    items.push({ line: n.loc.start.line, key, match: matchText(src, n), top: x.top, fn, exprs: n.expressions.map((e) => src.slice(e.start, e.end).replace(/\s+/g, ' ').slice(0, 60)) });
    if (!n.expressions.length) return `${fn}(${q(key)})`;
    const args = n.expressions.map((e) => emit(e.start, e.end));
    return `T(${q(key)}, [${args.join(', ')}])`;
  }
  const out = targets.length ? emit(0, src.length) : src;
  // 위의 emit(0, …)은 바깥 대상만 처리 — 그 안쪽은 gen 안의 emit이 처리. items는 gen을 부른 차례(바깥→안)
  return { src, out, items, skipped };
}

/** main 쪽 파일이면 맨 위에 T를 들임 */
function addRequire(rel, out) {
  if (rel.startsWith('renderer/')) {
    // 화면과 main(node)이 함께 읽는 파일(UMD 꼴 — factory 함수 안): 화면은 i18n.js가 먼저 실려 전역 T가 있고, node는 직접 읽음
    if (!/module\.exports/.test(out) || /const T = typeof globalThis\.T/.test(out)) return out;
    const m = out.match(/\}\)\(typeof globalThis !== 'undefined' \? globalThis : this, function \(\) \{\n/);
    if (!m) throw new Error(`${rel}: 화면 · node 함께 읽는 파일인데 factory 꼴이 아님 — T를 손으로 들일 것`);
    const at = m.index + m[0].length;
    return out.slice(0, at) + "  const T = typeof globalThis.T === 'function' ? globalThis.T : require('./i18n').T;   // 화면 글 언어 — 화면은 i18n.js가 먼저, node(main · 시험)는 직접 읽음\n" + out.slice(at);
  }
  if (/const \{ T(, K)? \} = require\(/.test(out)) return out;
  const names = /\bK\('/.test(out) ? 'T, K' : 'T';
  const relPath = path.posix.relative(path.posix.dirname(rel), 'renderer/i18n');
  const line = `const { ${names} } = require('${relPath.startsWith('.') ? relPath : './' + relPath}');   // 화면 글 언어(한국어 · 영어) — renderer/i18n.js\n`;
  // 'use strict' 와 머리 주석 뒤, 첫 require 앞에
  const m = out.match(/^(?:#!.*\n)?(?:(?:'use strict';|\/\*[\s\S]*?\*\/|\/\/.*)[ \t]*\n|[ \t]*\n)*/);
  const at = m ? m[0].length : 0;
  return out.slice(0, at) + line + out.slice(at);
}

function main() {
  const argv = process.argv.slice(2);
  const opt = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
  if (argv.includes('--seed')) {
    const merged = JSON.parse(fs.readFileSync(opt('--seed'), 'utf8'));
    const keep = loadKeep();
    for (const x of merged) {
      if (!['log', 'match', 'none'].includes(x.show)) continue;
      for (const t of new Set([x.text, x.ko, x.src].filter(Boolean))) {
        (keep[x.file] = keep[x.file] || []);
        if (!keep[x.file].includes(t)) keep[x.file].push(t);
      }
    }
    for (const f of Object.keys(keep)) keep[f].sort();
    fs.writeFileSync(KEEP_FILE, JSON.stringify(Object.fromEntries(Object.entries(keep).sort()), null, 1) + '\n');
    console.log('keep-ko.json:', Object.values(keep).reduce((a, b) => a + b.length, 0), '개');
    return;
  }
  const keep = loadKeep();
  const write = argv.includes('--write');
  const all = [];
  let n = 0;
  for (const rel of sourceFiles()) {
    const r = processFile(rel, keep);
    if (!r.items.length) continue;
    n += r.items.length;
    for (const it of r.items) all.push({ file: rel, ...it });
    if (write) fs.writeFileSync(path.join(ROOT, rel), addRequire(rel, r.out));
  }
  if (opt('--keys')) fs.writeFileSync(opt('--keys'), JSON.stringify(all, null, 1));
  const top = all.filter((x) => x.top && !x.file.startsWith('renderer/'));
  console.log(`${write ? '감쌈' : '감쌀 글'}: ${n}개 · 파일 ${new Set(all.map((x) => x.file)).size}개${top.length ? ` · main 쪽 함수 밖 ${top.length}개(언어를 바꾼 뒤 앱을 다시 켜야 바뀜)` : ''}`);
  if (!write && n && argv.includes('--list')) for (const x of all) console.log(`${x.file}:${x.line}  ${x.key.slice(0, 80)}`);
  process.exitCode = 0;
  return all;
}

if (require.main === module) main();
module.exports = { sourceFiles, processFile, processSource, loadKeep };
