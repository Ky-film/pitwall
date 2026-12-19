'use strict';
/**
 * api-usage.js — 구독과 따로 과금되는 'API 사용량'을 Claude 밖의 서비스에서도 읽는다.
 *
 * ▣ 읽는 곳 — 12-13 14:3x 크롬에서 화면을 직접 보고 맞춤(로그인된 화면의 표 구조):
 *   - ChatGPT 칸 → OpenAI 플랫폼
 *       · 지출 화면 https://platform.openai.com/analytics/spend 의 프로젝트 표(한 줄 = 프로젝트 | 추이 | 고른 기간 지출 | 이번 달 지출 | 한도)
 *       · 잔액    https://platform.openai.com/settings/organization/billing/overview 의 'Credit remaining' 아래 금액
 *   - Gemini 칸 → 구글 AI 스튜디오
 *       · 프로젝트 화면 https://aistudio.google.com/projects 의 표(한 줄 = 이름·id | 키 | 만든 날 | 이번 달 지출 | 결제 등급 | …)
 *   화면의 글자는 언어 설정에 따라 바뀌므로, 머리글 글자가 아니라 '표의 몇째 칸'으로 읽는다.
 *   주소를 부르는 길(api.openai.com/v1/dashboard/…)은 로그인 토큰이 따로 필요해 쓰지 않는다 — 숨은 창에 화면을 띄워 표를 읽음(제미나이 사용량과 같은 길).
 *
 * ▣ 돌려주는 꼴 (계정의 api 자리 — Claude 콘솔 것과 같은 자리에 들어감)
 *   { state:'ok', kind:'openai'|'google', source, totalText, projects:[{ id, name, monthText, limitText }], balanceText, refreshedAt }
 *   | { state:'login', kind }   로그인이 필요함(칸에 로그인 단추)
 *   | { state:'none', kind }    프로젝트가 없음(자리를 비움)
 *   | { state:'error', kind, error }
 *   금액은 화면에 적힌 글 그대로 둔다(통화가 달러·원으로 서비스·계정마다 다름). 합계만 같은 통화끼리 더해 다시 적는다.
 *
 * 누가 부르나: src/services/table.js(SVC_API — ChatGPT · Gemini 칸의 API 사용량, 읽개를 넘김) · 시험 test/api-usage.test.js.
 * 조심할 것: 숨은 창을 스스로 띄우지 않는다 — 받은 읽개(services/hidden-page.js의 길)로만 읽는다. 표는 '몇째 칸'으로 읽으므로 칸 차례를 바꾸면 시험을 같이.
 */

const { T } = require('../renderer/i18n');   // 화면 글 언어(한국어 · 영어) — renderer/i18n.js
const OPENAI_SPEND = 'https://platform.openai.com/analytics/spend';
const OPENAI_BILLING = 'https://platform.openai.com/settings/organization/billing/overview';
const GOOGLE_PROJECTS = 'https://aistudio.google.com/projects';

/** 화면 표를 줄×칸 글로 — 로그인 화면이면 'LOGIN', 아직 없으면 '' */
const TABLE_JS = (loginRe) => `(() => {
  if (${loginRe}.test(location.href)) return 'LOGIN';
  const t = document.querySelector('main table') || document.querySelector('table');
  if (!t) return '';
  const rows = [...t.querySelectorAll('tr')].map((r) => [...r.children].map((c) => (c.innerText || '').replace(/[ \\t]+/g, ' ').trim()));
  return JSON.stringify({ rows });
})()`;
const OPENAI_TABLE_JS = TABLE_JS('/platform\\.openai\\.com\\/(login|auth)|auth\\.openai\\.com|auth0/');
const GOOGLE_TABLE_JS = TABLE_JS('/accounts\\.google\\.com/');
/** 잔액 화면: 'Credit remaining'(또는 그 번역) 다음에 오는 첫 금액 */
const OPENAI_BALANCE_JS = `(() => {
  if (/platform\\.openai\\.com\\/(login|auth)|auth\\.openai\\.com/.test(location.href)) return 'LOGIN';
  const t = (document.querySelector('main') || document.body).innerText || '';
  const m = /(Credit remaining|Credit balance|크레딧 잔액|남은 크레딧)\\s*\\n?\\s*([^\\n]{1,24})/i.exec(t);
  return m ? JSON.stringify({ balance: m[2].trim() }) : '';
})()`;

/** 금액 글 → { cur, n } ('US$1,234.50' → {cur:'$', n:1234.5} · '₩1.01K' → {cur:'₩', n:1010}). 금액이 아니면 null */
function parseMoney(text) {
  const m = /(US\$|\$|₩|€|£|¥)\s?(-?[\d,]*\.?\d+)\s?([KkMm])?/.exec(String(text || ''));
  if (!m) return null;
  const mul = /k/i.test(m[3] || '') ? 1e3 : /m/i.test(m[3] || '') ? 1e6 : 1;
  const n = Number(m[2].replace(/,/g, '')) * mul;
  return Number.isFinite(n) ? { cur: m[1] === 'US$' ? '$' : m[1], n } : null;
}
/** { cur, n } → 글 (달러·유로·파운드는 소수 둘째 자리, 원·엔은 정수) */
function fmtMoney(v) {
  if (!v) return '–';
  const whole = v.cur === '₩' || v.cur === '¥';
  return `${v.cur}${v.n.toLocaleString('en-US', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 })}`;
}
/** 금액 글을 보기 좋게('US$0.00' → '$0.00'), 금액이 아니면 '' */
const tidyMoney = (text) => { const v = parseMoney(text); return v ? fmtMoney(v) : ''; };
/** 같은 통화끼리 합 — 통화가 섞였으면 null */
function sumMoney(list) {
  const vs = list.map(parseMoney).filter(Boolean);
  if (!vs.length || vs.some((v) => v.cur !== vs[0].cur)) return null;
  return { cur: vs[0].cur, n: vs.reduce((s, v) => s + v.n, 0) };
}

/**
 * OpenAI 지출 표 → 프로젝트들. 줄: [이름, 추이, 고른 기간 지출, 이번 달 지출, 한도]
 * @returns {{id,name,monthText,limitText}[]|null} 아직 다 안 뜬 표(금액 칸이 빔)면 null
 */
function parseOpenaiRows(rows) {
  const body = (rows || []).slice(1).filter((r) => r.length >= 4 && r[0]);
  if (!body.length) return null;
  const out = [];
  for (const r of body) {
    const month = tidyMoney(r[3]);
    if (!month) return null;   // '불러오는 중' — 다음에 다시
    out.push({ id: r[0], name: r[0].slice(0, 60), monthText: month, limitText: tidyMoney(r[4]) });
  }
  return out;
}

/**
 * AI 스튜디오 프로젝트 표 → 프로젝트들. 줄: [이름\nid, 키, 만든 날, 이번 달 지출, 결제 등급, …]
 * @returns {{id,name,monthText,limitText}[]|null}
 */
function parseGoogleRows(rows) {
  const body = (rows || []).slice(1).filter((r) => r.length >= 4 && r[0]);
  if (!body.length) return null;
  const out = [];
  for (const r of body) {
    const [name, id] = r[0].split('\n').map((s) => s.trim()).filter(Boolean);
    const month = tidyMoney(r[3]);
    if (!month) continue;   // 결제가 안 붙은 프로젝트는 금액 칸이 비어 있을 수 있음 — 건너뜀
    out.push({ id: id || name, name: String(name || id).slice(0, 60), monthText: month, limitText: '' });
  }
  return out.length ? out : null;
}

/** 표 글(JSON)을 받아 결과로 — parse가 null이면 아직 */
function tableResult(kind, source, text, parse) {
  if (text === 'LOGIN') return { state: 'login', kind };
  let rows = null;
  try { rows = JSON.parse(text).rows; } catch { return null; }
  const projects = parse(rows);
  if (!projects) return null;
  const total = sumMoney(projects.map((p) => p.monthText));
  return { state: 'ok', kind, source, totalText: total ? fmtMoney(total) : (projects.length === 1 ? projects[0].monthText : '–'), projects, balanceText: '', refreshedAt: Date.now() };
}

/**
 * 숨은 창으로 화면을 띄워 js가 돌려주는 글을 기다림(readHiddenPage의 readJs 길)
 * @param read (url, js, ready, waitMs) => Promise<{url,text}>
 */
async function fetchOpenaiApi(read) {
  const kind = 'openai';
  let res = null;
  const ready = (t) => { if (!t) return false; res = tableResult(kind, T('OpenAI 플랫폼'), t, parseOpenaiRows); return !!res; };
  const page = await read(OPENAI_SPEND, OPENAI_TABLE_JS, ready, 25000);
  if (!res) return /login|auth/.test(String(page.url || '')) ? { state: 'login', kind } : { state: 'error', kind, error: T('지출 화면의 표를 못 읽음') };
  if (res.state !== 'ok') return res;
  // 잔액은 다른 화면 — 못 읽어도 지출은 그대로 보임
  try {
    let bal = '';
    await read(OPENAI_BILLING, OPENAI_BALANCE_JS, (t) => { if (!t || t === 'LOGIN') return !!t; try { bal = JSON.parse(t).balance; } catch {} return !!bal; }, 15000);
    res.balanceText = tidyMoney(bal);
  } catch { /* 잔액 없이 */ }
  return res;
}

/** 구글 AI 스튜디오 프로젝트 표 읽기 — read는 fetchOpenaiApi와 같은 읽개. 돌려주는 꼴은 머리 주석('돌려주는 꼴') */
async function fetchGoogleApi(read) {
  const kind = 'google';
  let res = null;
  const ready = (t, u) => { if (/accounts\.google\.com/.test(String(u || ''))) { res = { state: 'login', kind }; return true; }
    if (!t) return false; res = tableResult(kind, T('AI 스튜디오'), t, parseGoogleRows); return !!res; };
  await read(GOOGLE_PROJECTS, GOOGLE_TABLE_JS, ready, 25000);
  return res || { state: 'none', kind };   // 표가 없거나 금액이 하나도 없음 = API 프로젝트를 안 씀
}

module.exports = { fetchOpenaiApi, fetchGoogleApi, parseOpenaiRows, parseGoogleRows, parseMoney, fmtMoney, sumMoney, tidyMoney, tableResult, OPENAI_SPEND, GOOGLE_PROJECTS };
