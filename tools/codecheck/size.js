#!/usr/bin/env node
'use strict';
/**
 * size.js — 파일 크기 점검(코드 규칙 2절). node tools/codecheck/size.js [--all]
 *   소스(main.js · preload*.js · src · renderer · test · tools)의 .js · .css · .html · .sh · .py를 줄 수 큰 차례로 적고,
 *   400줄(따져 볼 것) · 800줄(나눌 것) · 한 줄 160자 넘는 줄 수를 표시한다. --all이면 모든 파일, 아니면 400줄 넘는 것만.
 *   돌려주는 값: 800줄 넘는 파일이 있으면 1(CI에서 막을 수 있게), 없으면 0.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const DIRS = ['src', 'renderer', 'test', 'tools'];
const EXT = new Set(['.js', '.css', '.html', '.sh', '.py']);
const WARN = 400, SPLIT = 800, LONG = 160;   // [출발값] 하드지도와 같은 문턱

function walk(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else if (EXT.has(path.extname(e.name))) out.push(p);
  }
  return out;
}
const files = [...fs.readdirSync(ROOT).filter((n) => /^(main|preload.*)\.js$/.test(n)).map((n) => path.join(ROOT, n)),
  ...DIRS.filter((d) => fs.existsSync(path.join(ROOT, d))).flatMap((d) => walk(path.join(ROOT, d), []))];
const rows = files.map((f) => {
  const lines = fs.readFileSync(f, 'utf8').split('\n');
  return { f: path.relative(ROOT, f), n: lines.length, long: lines.filter((l) => [...l].length > LONG).length, max: Math.max(...lines.map((l) => [...l].length)) };
}).sort((a, b) => b.n - a.n);
const all = process.argv.includes('--all');
let split = 0;
for (const r of rows) {
  if (!all && r.n < WARN) continue;
  const mark = r.n >= SPLIT ? '나눌 것' : r.n >= WARN ? '따져 볼 것' : '';
  if (r.n >= SPLIT) split++;
  console.log(`${String(r.n).padStart(5)}줄  긴 줄 ${String(r.long).padStart(4)} (가장 긴 ${r.max}자)  ${r.f}${mark ? `  ← ${mark}` : ''}`);
}
console.log(`파일 ${rows.length} · ${SPLIT}줄 넘음 ${split} · ${WARN}줄 넘음 ${rows.filter((r) => r.n >= WARN).length}`);
process.exit(split ? 1 : 0);
