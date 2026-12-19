'use strict';
/**
 * test/perf-main.js — 성능 재기용 시작점(12-16 w_성능). 실제 main.js를 그대로 불러 쓰고, 바깥에서 재기만 덧붙인다.
 *   ./node_modules/.bin/electron --no-sandbox test/perf-main.js   (CU_FEED · CU_SHOT · CU_WIDGET 등은 main.js와 같음)
 *
 *   ① 켜는 시간: main 시작 → 앱 준비 → 허브 창 만듦 → 창 보임 → (화면) 문서 읽음 → 첫 칸이 판에 붙음.
 *      화면 쪽 시각은 test/perf-preload.js가 기본 세션의 덧붙임 preload로 들어가 잰다(앱 코드는 손대지 않음).
 *   ② 화면이 console.log('__PERF__이름')을 찍으면(test/perf-probe.js의 __P.mark) 그때의
 *      Chromium 성능 수치(레이아웃 횟수·시간, 스타일 다시 계산, 스크립트 시간, 노드 수, JS 메모리 — DevTools Performance.getMetrics)와
 *      app.getAppMetrics()(프로세스 종류 · 메모리 · CPU)를 '[PERF] 이름 {…}' 한 줄로 찍는다. 값은 누적 — 둘의 차이로 본다.
 *   실제 사용에는 쓰이지 않는다(패키지 files에도 test/는 안 들어감).
 */
const { app, BrowserWindow, session } = require('electron');
const path = require('path');
const { performance } = require('perf_hooks');

const T0 = performance.timeOrigin;   // main 프로세스가 시작된 시각(epoch ms)
const rel = (t) => Math.round(t - T0);
const marks = { mainStart: 0, perfMainLoaded: rel(Date.now()) };
let hub = null, dbg = null;

app.whenReady().then(() => {
  marks.appReady = rel(Date.now());
  session.defaultSession.setPreloads([path.join(__dirname, 'perf-preload.js')]);   // 허브·위젯 창(기본 세션)에만 들어감 — 방(계정 칸)은 다른 저장소라 안 들어감
});

app.on('browser-window-created', (_e, w) => {
  if (hub) return;
  hub = w;   // 처음 만들어지는 창 = 허브(src/main/hub-window.js createWindow)
  marks.winCreated = rel(Date.now());
  w.once('ready-to-show', () => { marks.readyToShow = rel(Date.now()); });
  w.once('show', () => { marks.shown = rel(Date.now()); });
  const wc = w.webContents;
  wc.once('dom-ready', () => { marks.domReady = rel(Date.now()); });
  try { dbg = wc.debugger; dbg.attach('1.3'); dbg.sendCommand('Performance.enable', { timeDomain: 'timeTicks' }).catch(() => {}); } catch (e) { console.log('[PERF] 디버거 못 붙임', e.message); }
  wc.on('console-message', async (e) => {
    const msg = String(e.message || '');
    if (!msg.startsWith('__PERF__')) return;
    const label = msg.slice(8);
    if (label === 'boot') {   // 켜는 시간 — 화면 쪽 시각은 epoch로 받아 main 시작 기준으로 바꿈
      const r = JSON.parse(await wc.executeJavaScript('(() => { const d = document.documentElement.dataset; return JSON.stringify({ origin: +d.perfOrigin, dcl: +d.perfDcl, firstCol: +d.perfFirst, firstPaint: +d.perfPaint }); })()').catch(() => 'null')) || {};
      const out = { ...marks };
      for (const [k, v] of Object.entries(r)) out[`r_${k}`] = rel(v);
      console.log('[PERF] boot', JSON.stringify(out));
      return;
    }
    let m = {};
    try { const res = await dbg.sendCommand('Performance.getMetrics'); for (const x of res.metrics) m[x.name] = x.value; } catch {}
    const procs = app.getAppMetrics().map((p) => ({ type: p.type, name: p.name || '', pid: p.pid, cpu: Math.round(p.cpu.percentCPUUsage * 10) / 10, wakeups: p.cpu.idleWakeupsPerSecond, memMB: Math.round((p.memory.workingSetSize || 0) / 1024) }));
    const pick = ['LayoutCount', 'RecalcStyleCount', 'LayoutDuration', 'RecalcStyleDuration', 'ScriptDuration', 'TaskDuration', 'Nodes', 'JSHeapUsedSize', 'Documents', 'Frames', 'LayoutObjects'];
    const o = {}; for (const k of pick) if (k in m) o[k] = k.endsWith('Duration') ? Math.round(m[k] * 10000) / 10 : k === 'JSHeapUsedSize' ? Math.round(m[k] / 1024) : m[k];
    console.log('[PERF]', label, JSON.stringify({ m: o, procs, windows: BrowserWindow.getAllWindows().length }));
  });
});

require('../main.js');
