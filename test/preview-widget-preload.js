'use strict';
/**
 * preview-widget-preload.js — 위젯 화면(renderer/widget.html)을 가짜 숫자로 띄우는 시험용 preload.
 *   PREVIEW_COUNT(0~10) · PREVIEW_SETTINGS(JSON: widgetStyle·look·mode·glassAlpha …) · PREVIEW_HIDE(숨길 id, 쉼표)
 *   위젯 크기 알림(widgetSize)은 preview-widget.js 가 받아 창 크기를 맞춘다.
 */
const { contextBridge, ipcRenderer } = require('electron');

const H = 3600 * 1000, M = 60000, now = Date.now();
const run = (n) => Array.from({ length: n }, (_, i) => ({ id: `r${i}`, kind: 'chat', title: '방', state: 'running', at: now }));
const ok = (p, h) => ({ state: 'ok', percent: p, resetsAt: now + h * H });
const all = [
  { id: 'a', name: '샘플 메인 울트라', status: 'ok', usage: { session: { state: 'none' }, weekly: ok(31, 91) }, sessions: run(2) },
  { id: 'b', name: '계정 2 이름이 꽤 길어서 넘칠 때', status: 'ok', usage: { session: ok(72, 1.69), weekly: ok(58, 125) }, sessions: run(1) },
  { id: 'c', name: '팀 C', status: 'ok', usage: { session: ok(93, 0.37), weekly: ok(81, 26) }, sessions: [] },
  { id: 'd', name: '예비 D', status: 'auth', usage: null },
  { id: 'e', name: '작업용 E', status: 'ok', usage: { session: ok(18, 3.2), weekly: ok(47, 58) }, sessions: run(3) },
  { id: 'f', name: '오류 F', status: 'error', error: '응답 시간이 지났어요', usage: { session: ok(51, 2), weekly: ok(22, 96) } },
  { id: 'g', name: '읽는 중 G', status: 'loading', usage: null },
  { id: 'h', name: 'Team B', status: 'ok', usage: { session: { state: 'idle' }, weekly: ok(4, 140) } },
  { id: 'i', name: '서브 I', status: 'ok', usage: { session: ok(39, 4.1), weekly: ok(64, 30) } },
  { id: 'j', name: '여분 J', status: 'ok', usage: { session: ok(100, 0.9), weekly: ok(99, 12) } },
];
const n = Number(process.env.PREVIEW_COUNT ?? 4);
let extra = {};
try { extra = JSON.parse(process.env.PREVIEW_SETTINGS || '{}'); } catch {}
const accounts = all.slice(0, n);
if (process.env.PREVIEW_HIDE) for (const id of process.env.PREVIEW_HIDE.split(',')) { const a = accounts.find(x => x.id === id); if (a) a.hidden = true; }
const state = {
  accounts, lastPollAt: now - 2 * M, appName: 'PitwAll', platform: 'win32',
  settings: { intervalSec: 180, look: 'basic', mode: 'dark', glassAlpha: 0.7, widgetStyle: 'list', ...extra },
};
let stateFn = () => {};
contextBridge.exposeInMainWorld('board', {
  getState: async () => JSON.parse(JSON.stringify(state)),
  onState: (fn) => { stateFn = fn; setTimeout(() => fn(JSON.parse(JSON.stringify(state))), 20); },
  widgetSize: (w, h, pad, radius) => ipcRenderer.send('widget:size', w, h, pad, radius),
  widgetDragStart: () => console.log('[가짜] dragStart'),
  widgetDragEnd: () => console.log('[가짜] dragEnd'),
  toHub: async (o) => console.log('[가짜] toHub', JSON.stringify(o)),
});
