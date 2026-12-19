'use strict';
/**
 * preview-preload.js — 실제 preload.js와 같은 모양의 window.board 를 가짜 숫자로 만든다(시험용).
 *   약속서 0.6.0의 기능을 모두 흉내 낸다: setOrder·resetAllSessionNames·roomOpen(가짜 id)·roomLayout(console.log)·
 *   roomBack(→ exit)·roomToWindow(→ closed)·setPanes·applyTheme·webCopyCode 등.
 *   환경 변수: PREVIEW_COUNT(계정 수 0~7) · PREVIEW_SETTINGS(JSON, 설정 덮어쓰기) · PREVIEW_PLATFORM
 */
const { contextBridge, ipcRenderer } = require('electron');

const H = 3600 * 1000;
const M = 60000;
// PREVIEW_NOW(밀리초)를 주면 그 때로 고정 — 같은 화면 시험(test/same-screen.sh)이 두 소스를 같은 때로 찍어 견주려고
const now = Number(process.env.PREVIEW_NOW) || Date.now();
const sess = (id, kind, title, st, agoMin, extra = {}) => ({ id, kind, title, state: st, at: now - agoMin * M, ...extra });

const all = [
  { id: 'a', name: '계정 1', plan: 'Ultra', planLabel: '울트라 20x', orgName: "someone.long.name@gmail.com's Organization", status: 'ok', fetchedAt: now,
    usage: { session: { state: 'none' }, weekly: { state: 'ok', percent: 31, resetsAt: now + 3.8 * 24 * H },
      fable: { state: 'ok', percent: 44, resetsAt: now + 3.8 * 24 * H },
      duet: { found: true, remaining: 497.68, used: 2.32, limit: 500, totalUsed: 2.32, totalLimit: 3500, state: 'available', resetsAt: now + 4.9 * 24 * H, endsAt: now + 29 * 24 * H } },
    subscription: { nextChargeAt: now + 3.6 * 24 * H, endsAt: null },
    api: { state: 'ok', refreshedAt: now - 20 * M, monthCents: 9568, balanceCents: -22, cycleCents: 20022, cycle: { start: now - 26 * 24 * H, end: now + 3.6 * 24 * H } },
    sessions: [
      sess('s1', 'chat', '계정별 사용량 대시보드', 'running', 0),
      sess('s2', 'pc', '하드지도 개발 인계', 'stopped', 100, { connected: true }),
      sess('s3', 'pc', 'MacDisk 하드지도 통합', 'stopped', 102, { connected: true }),
      sess('s4', 'chat', '내가 정한 방 이름', 'unread', 7, { customTitle: true, origTitle: '사용량 및 토큰 확인' }),
      sess('s5', 'chat', '외장하드 제품사진 수집', 'stopped', 22),
      sess('s6', 'chat', '하드지도 설계방 열기', 'stopped', 107),
      sess('s7', 'code', '번역 검수 규칙 정리', 'running', 1),
      sess('s8', 'chat', '영단어 카드 팩 검사', 'stopped', 130),
      sess('s9', 'pc', '카톡 MCP 서버판 구조', 'stopped', 150, { connected: true }),
      sess('s10', 'chat', '치앙마이 카페 목록', 'stopped', 170),
    ] },
  { id: 'b', name: '계정 2 이름이 꽤 길 때', plan: 'Pro', orgName: "film.example@gmail.com's Organization", status: 'ok', fetchedAt: now,
    usage: { session: { state: 'ok', percent: 72, resetsAt: now + 1.7 * H }, weekly: { state: 'ok', percent: 58, resetsAt: now + 5.2 * 24 * H },
      fable: { state: 'ok', percent: 12, resetsAt: now + 5.2 * 24 * H } },
    subscription: { nextChargeAt: now + 9 * 24 * H, endsAt: null },
    api: { state: 'login' },
    sessions: [sess('b1', 'code', '번역 시험 정리', 'stopped', 50), sess('b2', 'chat', '시나리오 3고 비교', 'running', 2)] },
  { id: 'c', name: '팀 C', plan: 'Team', customPlanLabel: '맥스 5x', orgName: '우리팀', status: 'ok', fetchedAt: now,
    usage: { session: { state: 'ok', percent: 93, resetsAt: now + 0.37 * H }, weekly: { state: 'ok', percent: 81, resetsAt: now + 1.1 * 24 * H },
      fable: { state: 'unknown' } },
    sessions: [] },
  { id: 'd', name: '예비 D', plan: 'Pro', orgName: '', status: 'auth', error: '로그인이 필요해요',
    usage: { session: { state: 'idle' }, weekly: { state: 'ok', percent: 4, resetsAt: now + 6 * 24 * H }, fable: { state: 'ok', percent: 0, resetsAt: null } } },
  { id: 'e', name: '작업용 E', plan: 'Max', planLabel: '맥스 5x', orgName: 'e.work@gmail.com', status: 'ok', fetchedAt: now,
    usage: { session: { state: 'ok', percent: 18, resetsAt: now + 3.2 * H }, weekly: { state: 'ok', percent: 47, resetsAt: now + 2.4 * 24 * H }, fable: { state: 'ok', percent: 63, resetsAt: now + 2.4 * 24 * H } },
    subscription: { nextChargeAt: null, endsAt: now + 12 * 24 * H },
    sessions: [sess('e1', 'chat', '가상피팅 편집샵 큐레이션 목록', 'stopped', 30), sess('e2', 'pc', '하드지도 맥 빌드', 'running', 0, { connected: true }), sess('e3', 'chat', 'K Ref 검색 구조', 'unread', 12)] },
  { id: 'f', name: '오류 F', plan: 'Pro', orgName: '', status: 'error', error: '응답 시간이 지났어요(15초)',
    usage: { session: { state: 'ok', percent: 51, resetsAt: now + 2 * H }, weekly: { state: 'ok', percent: 22, resetsAt: now + 4 * 24 * H }, fable: { state: 'ok', percent: 9, resetsAt: now + 4 * 24 * H } } },
  { id: 'g', name: '읽는 중 G', status: 'loading', usage: null },
];

const n = Number(process.env.PREVIEW_COUNT ?? 3);
let extraSettings = {};
try { extraSettings = JSON.parse(process.env.PREVIEW_SETTINGS || '{}'); } catch {}
if (process.env.PREVIEW_HIDE) for (const id of process.env.PREVIEW_HIDE.split(',')) { const a = all.find(x => x.id === id); if (a) a.hidden = true; }
const state = {
  accounts: all.slice(0, n),
  lastPollAt: now,
  appName: extraSettings.appName || 'PitwAll',
  platform: process.env.PREVIEW_PLATFORM || 'win32',
  settings: { intervalSec: 180, alwaysOnTop: true, openAtLogin: false, phoneSync: true, sessionWindowHours: 3, unreadKeepDays: 7, recentSpans: [60],
    look: 'basic', mode: 'dark', perRow: 5, glassAlpha: 0.7, appName: '', onboarded: true, storeUrl: '', storeKey: '', ...extraSettings },
  phone: { ok: true, at: now, message: '보냄' },
  phoneAvailable: true,
  webCode: 'K-3829-1047-5563',
};

let stateFn = () => {};
let roomFn = () => {};
const push = () => setTimeout(() => stateFn(JSON.parse(JSON.stringify(state))), 30);
let roomSeq = 0;
const log = (...a) => console.log('[가짜]', ...a);

contextBridge.exposeInMainWorld('board', {
  getState: async () => JSON.parse(JSON.stringify(state)),
  refresh: async () => { state.lastPollAt = Number(process.env.PREVIEW_NOW) || Date.now(); push(); },
  addAccount: async () => log('addAccount'),
  login: async (id, clear) => log('login', id, clear),
  consoleLogin: async (id) => log('consoleLogin', id),
  rename: async (id, name) => { const a = state.accounts.find(x => x.id === id); if (a) { a.name = name || a.id; a.customName = !!name; } push(); },
  setPlanLabel: async (id, label) => { const a = state.accounts.find(x => x.id === id); if (a) a.customPlanLabel = label || null; push(); },
  move: async (id, d) => { const i = state.accounts.findIndex(x => x.id === id); const [a] = state.accounts.splice(i, 1); state.accounts.splice(i + d, 0, a); push(); },
  fitHeight: (h) => log('fitHeight', h), winMin: () => log('winMin'), winMax: () => log('winMax'), winClose: () => log('winClose'), resizeStart: (e) => log('resizeStart', e), resizeEnd: () => log('resizeEnd'), setBarHeight: (h) => log('barHeight', h), hideAccount: async (id, h) => { const a = state.accounts.find(x => x.id === id); if (a) a.hidden = !!h; log('hide', id, h); push(); }, setOrder: async (ids) => { log('setOrder', ids.join(',')); state.accounts.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)); push(); },
  remove: async (id) => { state.accounts = state.accounts.filter(x => x.id !== id); push(); },
  raw: async () => '{\n  "가짜": true\n}',
  renameSession: async (sid, name) => {
    log('renameSession', sid, JSON.stringify(name));
    for (const a of state.accounts) for (const x of a.sessions || []) if (x.id === sid) {
      if (name) { if (!x.customTitle) x.origTitle = x.title; x.title = name; x.customTitle = true; }
      else if (x.customTitle) { x.title = x.origTitle; x.customTitle = false; }
    }
    push();
  },
  resetAllSessionNames: async () => {
    let c = 0;
    for (const a of state.accounts) for (const x of a.sessions || []) if (x.customTitle) { x.title = x.origTitle; x.customTitle = false; c++; }
    log('resetAllSessionNames', c); push(); return c;
  },
  openSession: async (accountId, s) => log('openSession', accountId, s.id),
  roomOpen: async (accountId, s) => { const id = `r${++roomSeq}`; log('roomOpen', accountId, s.id, '→', id); return { id, title: s.title, account: (state.accounts.find(a => a.id === accountId) || {}).name || '' }; },
  roomLayout: (list) => log('roomLayout', JSON.stringify(list)),
  roomBack: async (id) => { log('roomBack', id); setTimeout(() => roomFn({ type: 'exit', id }), 20); },
  roomClose: async (id) => log('roomClose', id),
  roomToWindow: async (id) => { log('roomToWindow', id); setTimeout(() => roomFn({ type: 'closed', id }), 20); },
  onRoomEvent: (fn) => { roomFn = fn; },
  setPanes: async (count, hasRoom) => log('setPanes', count, hasRoom),
  applyTheme: async (t) => { log('applyTheme', JSON.stringify(t)); return { glassNative: false }; },
  setSettings: async (patch) => { Object.assign(state.settings, patch); if ('appName' in patch) state.appName = patch.appName || 'PitwAll'; push(); return { ...state.settings }; },
  fit: (w, h) => ipcRenderer.send('window:fit', w, h),
  webOpen: async () => true,
  webCopyCode: async () => (state.settings.phoneSync ? { ok: true, code: state.webCode } : { ok: false, reason: 'off' }),
  onState: (fn) => { stateFn = fn; },
  onPhone: () => {},
  // 시험용: 상태 다시 보내기 / 방 소식 흉내
  __push: () => push(),
  __roomEvent: (ev) => roomFn(ev),
});
