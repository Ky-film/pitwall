'use strict';
/**
 * test/perf-report.js — test/perf.sh가 남긴 로그(perf_*.log)를 표로 줄여 보여 준다(12-16 w_성능).
 *   node test/perf-report.js <폴더> [견줄 폴더]     — 폴더 둘이면 '전 → 후'로 나란히
 *   · 켜는 시간: 다섯 번의 가운데 값(ms)
 *   · 다시 그리기: 한 번에 드는 시간(동기 · 다음 두 틀까지) · 새로 지은 노드 수 · 레이아웃/스타일 다시 계산 횟수와 시간(Chromium 수치, bench 20번의 차이 ÷ 20)
 *   · 움직임: 25ms 넘는 틀 수 / 전체 틀 수 · 가장 긴 틀
 *   · 가만히: 20초 동안 프로세스별 CPU%(getAppMetrics는 '지난번 물은 뒤'의 평균) · 레이아웃 횟수
 */
const fs = require('fs'), path = require('path');
const dirs = process.argv.slice(2);
if (!dirs.length) { console.log('쓰는 법: node test/perf-report.js <폴더> [견줄 폴더]'); process.exit(1); }
const read = (d, f) => { try { return fs.readFileSync(path.join(d, f), 'utf8').split('\n'); } catch { return []; } };
const med = (a) => { const s = a.filter((x) => Number.isFinite(x)).sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : NaN; };
const js = (l) => { try { let v = JSON.parse(l.slice(l.indexOf(']') + 2)); if (typeof v === 'string') v = JSON.parse(v); return v; } catch { return null; } };
const perf = (l) => { const m = /^\[PERF\] (\S+) (.*)$/.exec(l); if (!m) return null; try { return [m[1], JSON.parse(m[2])]; } catch { return null; } };
/** '=== 이름' 줄로 로그를 나눔 */
function sections(lines) { const out = []; let cur = null; for (const l of lines) { if (l.startsWith('=== ')) out.push(cur = { name: l.slice(4), lines: [] }); else if (cur) cur.lines.push(l); } return out; }

function boot(d) {
  const rows = read(d, 'perf_boot.log').map(perf).filter(Boolean).map((x) => x[1]);
  if (!rows.length) return null;
  const k = (name) => med(rows.map((r) => r[name]));
  return { 번: rows.length, '앱 준비': k('appReady'), '창 만듦': k('winCreated'), '창 보임': k('shown'), '첫 칸 붙음': k('r_firstCol'), '첫 칸 그려짐': k('r_firstPaint') };
}
function render(d) {
  const out = {};
  for (const s of sections(read(d, 'perf_render.log'))) {
    const marks = {}; let bench = null, reads = null, split = null, ipc = null, all = null;
    for (const l of s.lines) {
      const p = perf(l); if (p) { marks[p[0]] = p[1].m; continue; }
      if (!l.startsWith('[허브 JS]')) continue;
      const v = js(l); if (!v) continue;
      if (v.syncMed !== undefined) bench = v; else if (v.reads !== undefined) reads = v; else if (Array.isArray(v) && v[0] === 'split') split = v[1]; else if (v.ipcMed !== undefined) ipc = v; else if (Array.isArray(v) && v[0] === 'all') all = v[1];
    }
    if (!bench) continue;
    const per = (k) => (marks.r0 && marks.r1 ? Math.round((marks.r1[k] - marks.r0[k]) / bench.n * 10) / 10 : NaN);
    out[s.name] = { '동기 ms': bench.syncMed, '두 틀 뒤까지 ms': bench.toIdleMed, '새로 지은 노드': bench.nodesMed, '판 노드': bench.boardNodes, '레이아웃 횟수': per('LayoutCount'), '스타일 계산 횟수': per('RecalcStyleCount'),
      '레이아웃 ms': per('LayoutDuration'), '스타일 ms': per('RecalcStyleDuration'), '스크립트 ms': per('ScriptDuration'), '읽기(5번)': reads ? reads.reads : NaN, '그중 강제 레이아웃(5번)': reads ? reads.forced : NaN, '모든 계정이 바뀔 때: 동기 ms · 두 틀 뒤까지 ms · 새 노드': all ? `${all.syncMed} · ${all.toIdleMed} · ${all.nodesMed}` : '-', '상태 받기 ms(main → 화면)': ipc ? ipc.ipcMed : NaN, '상태 크기(글자)': ipc ? ipc.stateChars : NaN, split };
  }
  return out;
}
function motion(d) {
  const out = {};
  for (const s of sections(read(d, 'perf_motion.log'))) {
    const o = {};
    for (const l of s.lines) { if (!l.startsWith('[허브 JS]')) continue; const v = js(l); if (Array.isArray(v) && v[2] && v[2].frames !== undefined) o[v[0]] = `${v[2].long25}/${v[2].frames} · 최대 ${v[2].maxMs}ms${v[2].nodes !== undefined ? ` · 새 노드 ${v[2].nodes}` : ''}`; }
    out[s.name] = o;
  }
  return out;
}
function idle(d) {
  const out = {};
  for (const s of sections(read(d, 'perf_idle.log'))) {
    const m = {}; for (const l of s.lines) { const p = perf(l); if (p) m[p[0]] = p[1]; }
    if (!m.i0 || !m.i1) continue;
    const o = { 프로세스: m.i1.procs.length, 창: m.i1.windows, '메모리 MB': m.i1.procs.reduce((a, p) => a + p.memMB, 0) };
    for (const p of m.i1.procs) o[`${p.type}${p.name ? `(${p.name})` : ''} CPU% · 깨어남/초`] = `${p.cpu} · ${p.wakeups}`;
    o['20초 동안 레이아웃'] = m.i1.m.LayoutCount - m.i0.m.LayoutCount; o['스타일 계산'] = m.i1.m.RecalcStyleCount - m.i0.m.RecalcStyleCount;
    if (m.i2) o['숨은 동안 상태 4번에 레이아웃 · 스타일 계산'] = `${m.i2.m.LayoutCount - m.i1.m.LayoutCount} · ${m.i2.m.RecalcStyleCount - m.i1.m.RecalcStyleCount}`;
    out[s.name] = o;
  }
  return out;
}
const runs = dirs.map((d) => ({ boot: boot(d), render: render(d), motion: motion(d), idle: idle(d) }));
const show = (title, pick) => {
  const vals = runs.map(pick).filter(Boolean); if (!vals.length || !vals[0]) return;
  console.log(`\n## ${title}`);
  const keys = Object.keys(vals[0]);
  for (const k of keys) {
    if (vals[0][k] && typeof vals[0][k] === 'object') {   // 한 단 더(구성 이름 → 값들)
      console.log(`- ${k}`);
      for (const kk of Object.keys(vals[0][k])) { if (kk === 'split') continue; console.log(`    ${kk}: ${vals.map((v) => (v[k] ? v[k][kk] : '-')).join('  →  ')}`); }
      if (vals[0][k].split) for (const fn of Object.keys(vals[0][k].split)) console.log(`    · ${fn}: ${vals.map((v) => (v[k] && v[k].split && v[k].split[fn] ? `${v[k].split[fn][0]}ms×${v[k].split[fn][1]}` : '-')).join('  →  ')}`);
    } else console.log(`- ${k}: ${vals.map((v) => v[k]).join('  →  ')}`);
  }
};
show('켜는 시간(ms, main 시작부터 · 가운데 값)', (a) => a.boot);
show('상태가 한 번 올 때 다시 그리기', (a) => a.render);
show('움직임 — 25ms 넘는 틀 / 전체 틀', (a) => a.motion);
show('가만히 20초', (a) => a.idle);
