'use strict';
/**
 * src/services/chatgpt.js — ChatGPT(Codex) 사용량과 최근 대화 목록 읽기.
 *
 * 누가 부르나: services/table.js(SERVICES.chatgpt.fetch) · 시험 test/services.test.js(src/services.js 입구로 — parseChatgptUsage).
 * 조심할 것: 안전: 접근 토큰은 메모리에서만 쓰고 버린다(파일 · 로그 · 원본 보기에 남기지 않음). 원본 보기에서 이메일 · id는 뺀다.
 *   계정 이름은 이메일 앞부분만(폰 · 웹으로 올라가는 이름에 이메일이 섞이지 않게).
 *   src/store.js는 store가 이 쪽(SERVICE_IDS)을 부르므로 함수 안에서 늦게 부른다(순환 require를 피함).
 */
const { T } = require('../../renderer/i18n');   // 화면 글 언어(한국어 · 영어) — renderer/i18n.js
const { authError } = require('./hidden-page');
const { applyUa } = require('./browser-ua');

/** 창 길이(초) → 칸 이름: 5시간 · 주간 · 30일(무료 계정) 등 */
function windowLabel(sec) {
  const h = Number(sec) / 3600;
  if (!Number.isFinite(h) || h <= 0) return null;
  if (h <= 6) return T('{0}시간', [Math.round(h)]);
  if (h >= 24 * 6 && h <= 24 * 8) return T('주간');
  if (h >= 24 * 27) return T('{0}일', [Math.round(h / 24)]);
  return h % 24 === 0 ? T('{0}일', [h / 24]) : T('{0}시간', [Math.round(h)]);
}

/**
 * ChatGPT(Codex) 사용량 — chatgpt.com/backend-api/wham/usage 응답(2026-12-12 무료 계정으로 확인)
 *   { plan_type, email, rate_limit: { primary_window: { used_percent, limit_window_seconds, reset_at(초) }, secondary_window },
 *     credits: { balance(글자), unlimited } }
 *   유료(Plus·Pro)는 primary = 5시간 · secondary = 주간으로 보임(직접 보지 못함) · 무료는 primary 하나 = 30일.
 *   → 짧은 창(6시간 이하)은 session 칸, 긴 창은 weekly 칸에 넣고, 칸 이름(label)을 창 길이로 붙임.
 */
function parseChatgptUsage(j) {
  const rl = j?.rate_limit || {};
  const cells = [rl.primary_window, rl.secondary_window].filter((w) => w && typeof w === 'object').map((w) => ({
    state: 'ok', percent: Math.max(0, Math.min(100, Number(w.used_percent) || 0)),
    resetsAt: Number.isFinite(Number(w.reset_at)) ? Number(w.reset_at) * 1000 : null,
    windowSec: Number(w.limit_window_seconds) || null, label: windowLabel(w.limit_window_seconds),
  }));
  const short = cells.find((c) => c.windowSec && c.windowSec <= 6 * 3600);
  const long = cells.find((c) => c !== short);
  const plan = j?.plan_type ? String(j.plan_type) : null;
  const KO = { free: T('무료'), plus: T('플러스'), pro: T('프로'), team: T('팀'), business: T('비즈니스'), enterprise: T('엔터프라이즈'), go: 'Go' };
  const bal = Number(j?.credits?.balance);
  return {
    plan, planLabel: plan ? (KO[plan.toLowerCase()] || plan) : null,
    accountName: j?.email ? String(j.email).split('@')[0] : null,   // 이메일은 앞부분만(폰·웹으로 올라가는 이름에 이메일이 섞이지 않게)
    usage: {
      session: short || (long ? { state: 'none' } : { state: 'unknown' }),
      weekly: long || { state: 'unknown' },
      credits: j?.credits?.unlimited ? { unlimited: true } : Number.isFinite(bal) ? { balance: Math.round(bal * 100) / 100 } : null,
      limited: !!rl.limit_reached,
    },
  };
}

let chatLogged = false;
// 세션 보일 시간 — 칸마다 정한 값이 있으면 그것(12-15 12:07), 없으면 설정 창의 기본값
const sinceHours = (deps, account) => require('../store').sessionHoursOf(deps.settings?.() || {}, account?.id);
/** ChatGPT 대화 목록 응답({ items:[{ id, title, update_time, is_archived }] }) → 세션 항목(멈춤 상태, 최근 것만) */
function parseChatgptConversations(j, sinceMs) {
  const items = Array.isArray(j?.items) ? j.items : [];
  return items.filter((c) => c && !c.is_archived).map((c) => {
    const t = typeof c.update_time === 'number' ? c.update_time * (c.update_time < 1e12 ? 1000 : 1) : Date.parse(c.update_time || c.create_time || '');
    return { id: c.id ? `gpt:${c.id}` : null, kind: 'gpt', title: String(c.title || T('(제목 없음)')).slice(0, 60), state: 'stopped', at: Number.isFinite(t) ? t : null, noGo: true };
  }).filter((x) => x.at && x.at >= sinceMs).slice(0, 20);
}
/**
 * ChatGPT: 로그인 저장소(쿠키)로 /api/auth/session 에서 접근 토큰을 받아(메모리에서만 쓰고 버림) /backend-api/wham/usage 를 읽음.
 *   쿠키만으로는 401(직접 확인). 클라우드플레어 확인 화면이면(JSON 아님) 숨은 창에서 같은 두 번을 부름.
 */
async function fetchChatgpt(deps, account) {
  const { fetchLimited } = require('../claude-api');
  const ses = deps.session.fromPartition(account.partition);
  applyUa(ses, account);
  const getJson = async (url, headers = {}) => {
    const r = await fetchLimited(ses, url, { credentials: 'include', headers: { Accept: 'application/json', ...headers } });
    const type = r.headers.get('content-type') || '';
    if (!type.includes('json')) return { notJson: true, status: r.status };
    return { status: r.status, body: await r.json() };
  };
  let s = await getJson('https://chatgpt.com/api/auth/session');
  let usage, sessions = null;
  if (s.notJson) {
    // 대비책: 숨은 창의 페이지 안에서(진짜 브라우저와 같게)
    const win = new deps.BrowserWindow({ show: false, webPreferences: { partition: account.partition, sandbox: true, contextIsolation: true } });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    const guard = setTimeout(() => { if (!win.isDestroyed()) win.destroy(); }, 45000);
    try {
      await win.loadURL('https://chatgpt.com/');
      const out = await win.webContents.executeJavaScript(`(async () => {
        const s = await fetch('/api/auth/session').then((r) => r.json()).catch(() => null);
        if (!s || !s.accessToken) return { auth: false };
        const u = await fetch('/backend-api/wham/usage', { headers: { Authorization: 'Bearer ' + s.accessToken } });
        return { auth: true, status: u.status, body: u.ok ? await u.json() : null };
      })()`, true);
      if (!out.auth) throw authError('ChatGPT');
      if (!out.body) throw new Error(T('사용량을 받지 못함 (HTTP {0})', [out.status]));
      usage = out.body;
    } finally { clearTimeout(guard); if (!win.isDestroyed()) win.destroy(); }
  } else {
    const token = s.body && s.body.accessToken;
    if (!token) throw authError('ChatGPT');
    const u = await getJson('https://chatgpt.com/backend-api/wham/usage', { Authorization: `Bearer ${token}` });
    if (u.status === 401 || u.status === 403) throw authError('ChatGPT');
    if (u.notJson || !u.body) throw new Error(T('사용량을 받지 못함 (HTTP {0})', [u.status]));
    usage = u.body;
    // 최근 대화 목록(제목·시각) — 12-13 11:51. 작업 중 표시는 서비스가 주지 않음. 실패해도 사용량은 그대로
    try {
      const c = await getJson('https://chatgpt.com/backend-api/conversations?offset=0&limit=20&order=updated', { Authorization: `Bearer ${token}` });
      if (!c.notJson && c.body) sessions = parseChatgptConversations(c.body, Date.now() - sinceHours(deps, account) * 3600000);
      else if (!chatLogged) { chatLogged = true; console.warn('[읽기] chatgpt 대화 목록 못 읽음: HTTP', c.status); }
    } catch (e) { if (!chatLogged) { chatLogged = true; console.warn('[읽기] chatgpt 대화 목록 못 읽음:', String(e.message || e).slice(0, 120)); } }
  }
  const r = parseChatgptUsage(usage);
  const raw = { ...usage }; delete raw.email; delete raw.user_id; delete raw.account_id;   // 원본 보기에 이메일·id는 빼고
  return { ...r, orgName: '', raw, sessions };
}

module.exports = { windowLabel, parseChatgptUsage, parseChatgptConversations, fetchChatgpt };
