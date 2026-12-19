'use strict';
/**
 * src/services/gemini.js — Gemini 사용량 읽기(사용량 화면 글 → 현재 · 주간 칸)와 같은 화면의 최근 대화 목록.
 *
 * 누가 부르나: services/table.js(SERVICES.gemini.fetch) · 시험 test/services.test.js(src/services.js 입구로 — parseGeminiText · resetOf · splitGeminiRead).
 * 조심할 것: 읽는 정규식과 화면 글 차례는 아래 계정 화면에 맞춘 것 — 고칠 때 test/services.test.js를 같이 고친다.
 *   파이어폭스 이름으로 읽다 실패하면 기본 이름으로 한 번 더 읽고 되돌린다(uaPause → applyUa).
 *
 * ▣ 제미나이 (2026-12-12 계정 화면으로 확인)
 *   공식 사용량 API가 없음(구글 문서: 설정 > 사용량 한도) → 로그인한 저장소로 숨은 창에 gemini.google.com/usage 를 띄워
 *   화면 글을 읽음. 화면(한국어):
 *     "PRO" · "현재 사용량" · "0% 사용됨" · "오전 2:12에 초기화" · "주간 한도" · "12월 16일 오후 3:12에 초기화" · "1% 사용됨"
 *   → '현재 사용량'·'주간 한도' 제목 뒤의 "N% 사용됨"과 "…에 초기화"를 짝지어 읽음(글의 차례는 칸마다 달라서 제목 사이 구간으로 나눔).
 *   언어는 ?hl=ko 로 한국어에 고정. 요금제가 달라도 같은 틀(22:48 물음에 대한 판단 — Plus·Ultra·무료 화면은 직접 보지 못함).
 *   화면 구조가 바뀌면 '원본 보기'에 읽은 글이 그대로 남아 고치기 쉬움.
 *
 * ▣ 돌려주는 꼴(모든 서비스 같음): { plan, planLabel, accountName, usage: { session, weekly }, raw }
 *   session = 짧은 창(제미나이 '현재 사용량' 5시간), weekly = 주간 한도. 칸마다 { state:'ok', percent, resetsAt }.
 */
const { T } = require('../../renderer/i18n');   // 화면 글 언어(한국어 · 영어) — renderer/i18n.js
const { authError, READ_TEXT_JS, readHiddenPage } = require('./hidden-page');
const { applyUa, uaPause } = require('./browser-ua');

const HOUR = 3600 * 1000;

// ─────────────────────────────────────────────────────────────
// 해석 (순수 함수 — test/services.test.js)
// ─────────────────────────────────────────────────────────────

/** "오전 2:12" · "오후 3:12" · "14:05" → [시, 분] (24시간) */
function clockOf(s) {
  const m = /(오전|오후|AM|PM)?\s*(\d{1,2}):(\d{2})\s*(AM|PM)?/i.exec(s);
  if (!m) return null;
  let h = Number(m[2]);
  const mi = Number(m[3]);
  const ap = (m[1] || m[4] || '').toUpperCase();
  if (ap === '오후' || ap === 'PM') { if (h < 12) h += 12; } else if ((ap === '오전' || ap === 'AM') && h === 12) h = 0;
  return [h, mi];
}

/**
 * 초기화 글 → 시각(밀리초, 이 PC의 현지 시각 기준). 못 읽으면 null.
 *   "오전 2:12에 초기화"          → 지금 뒤로 가장 가까운 그 시각(오늘 또는 내일)
 *   "내일 오전 2:12에 초기화"     → 내일
 *   "12월 16일 오후 3:12에 초기화" → 그 날(이미 지났으면 다음 해)
 *   "3시간 20분 후 초기화"         → 지금 + 그만큼
 */
function resetOf(text, now = Date.now()) {
  if (!text) return null;
  const s = String(text);
  const rel = /(?:(\d+)\s*일\s*)?(?:(\d+)\s*시간\s*)?(?:(\d+)\s*분\s*)?(?:후|뒤)/.exec(s);
  if (rel && (rel[1] || rel[2] || rel[3])) return now + ((Number(rel[1]) || 0) * 24 + (Number(rel[2]) || 0)) * HOUR + (Number(rel[3]) || 0) * 60000;
  const hm = clockOf(s);
  if (!hm) return null;
  const d = new Date(now);
  const md = /(\d{1,2})\s*월\s*(\d{1,2})\s*일/.exec(s);
  if (md) {
    const t = new Date(d.getFullYear(), Number(md[1]) - 1, Number(md[2]), hm[0], hm[1]).getTime();
    return t < now - 12 * HOUR ? new Date(d.getFullYear() + 1, Number(md[1]) - 1, Number(md[2]), hm[0], hm[1]).getTime() : t;
  }
  let t = new Date(d.getFullYear(), d.getMonth(), d.getDate(), hm[0], hm[1]).getTime();
  if (/내일/.test(s)) t += 24 * HOUR;
  else if (t <= now) t += 24 * HOUR;   // 이미 지난 시각이면 내일
  return t;
}

/** 글 한 구간 → { state:'ok', percent, resetsAt } 또는 null */
function cellOf(seg, now) {
  const p = /(\d+(?:\.\d+)?)\s*%\s*사용/.exec(seg);
  if (!p) return null;
  const r = /([^\n]*?)에\s*초기화|([^\n]*?)\s*초기화/.exec(seg);
  return { state: 'ok', percent: Math.min(100, Number(p[1])), resetsAt: r ? resetOf(r[1] || r[2], now) : null };
}

/**
 * 제미나이 사용량 화면 글 → { plan, planLabel, accountName, usage:{ session, weekly } }
 *   못 읽으면 usage 칸이 { state:'unknown' } (화면이 바뀜 · 로그인 안 됨은 fetch가 따로 가림)
 */
function parseGeminiText(text, now = Date.now()) {
  const s = String(text || '');
  const iCur = s.indexOf('현재 사용량'), iWeek = s.indexOf('주간 한도');
  const segCur = iCur >= 0 ? s.slice(iCur, iWeek > iCur ? iWeek : undefined) : '';
  const segWeek = iWeek >= 0 ? s.slice(iWeek, iCur > iWeek ? iCur : undefined) : '';
  // 주간 구간은 끝을 '업그레이드'·'사용량 설정' 앞에서 자름(다음 글의 %를 잘못 잡지 않게)
  const cutWeek = segWeek.split(/업그레이드|사용량 설정|추가 사용량/)[0];
  const session = cellOf(segCur, now) || (iCur < 0 && iWeek >= 0 ? { state: 'none' } : { state: 'unknown' });
  const weekly = cellOf(cutWeek, now) || { state: 'unknown' };
  // 요금제: '사용량 한도' 바로 뒤 줄(PRO·ULTRA·PLUS·무료) — 없으면 그 앞 줄의 'Pro' 같은 글
  const pm = /사용량 한도\s*\n\s*([A-Za-z가-힣 ]{2,12})\s*\n/.exec(s) || /\n\s*(Pro|Ultra|Plus|Free|무료)\s*\n/i.exec(s);
  const rawPlan = pm ? pm[1].trim() : null;
  const PLAN = { pro: 'Pro', ultra: 'Ultra', plus: 'Plus', free: 'Free', '무료': 'Free' };
  const plan = rawPlan ? (PLAN[rawPlan.toLowerCase()] || rawPlan) : null;
  const KO = { Pro: T('프로'), Ultra: T('울트라'), Plus: T('플러스'), Free: T('무료') };
  const acct = /Google 계정:\s*([^\n(]+?)\s*\(/.exec(s);
  return { plan, planLabel: plan ? (KO[plan] || plan) : null, accountName: acct ? acct[1].trim() : null, usage: { session, weekly } };
}

// ─────────────────────────────────────────────────────────────
// 가져오기 (Electron)
// ─────────────────────────────────────────────────────────────

const GEMINI_USAGE = 'https://gemini.google.com/usage?hl=ko';
const geminiHeavyAt = new Map();   // 계정 → 마지막으로 '보이는 창' 읽기를 한 시각
// 사용량 화면 왼쪽 목록의 최근 대화(12-15 15:33)
//   같은 화면에 최근 대화 링크가 있음(크롬에서 봄: a[href^="/app/<id>"] · 글 = 대화 제목, 10개). 시각은 화면에 없음.
//   화면 글 뒤에 구분 표시와 함께 붙여 돌려받음 — 따로 창을 띄우지 않으려고
const GEMINI_LINKS_MARK = '\n@@AIHUB_GEMINI_LINKS@@';
const GEMINI_READ_JS = `(() => { const t = ${READ_TEXT_JS};
  const links = [...document.querySelectorAll('a[href^="/app/"]')].slice(0, 20)
    .map((a) => ({ id: (/^\\/app\\/([0-9a-f]{8,})/i.exec(a.getAttribute('href') || '') || [])[1], t: (a.getAttribute('aria-label') || a.innerText || '').split('\\n')[0].trim().slice(0, 80) }))
    .filter((x) => x.id && x.t);
  return t + ${JSON.stringify(GEMINI_LINKS_MARK)} + JSON.stringify(links); })()`;
/** 읽은 글 → [화면 글, 최근 대화 세션 줄] */
function splitGeminiRead(raw) {
  const s = String(raw || '');
  const i = s.lastIndexOf(GEMINI_LINKS_MARK);
  if (i < 0) return [s, null];
  let links = [];
  try { links = JSON.parse(s.slice(i + GEMINI_LINKS_MARK.length)); } catch { /* 못 읽음 */ }
  const seen = new Set();
  const sessions = (Array.isArray(links) ? links : []).filter((x) => x && /^[0-9a-f]{8,}$/i.test(x.id) && !seen.has(x.id) && seen.add(x.id)).slice(0, 10)
    .map((x) => ({ id: `gem:${x.id}`, kind: 'gemini', title: String(x.t).slice(0, 80), state: 'stopped', at: null, url: `https://gemini.google.com/app/${x.id}` }));
  return [s.slice(0, i), sessions];
}

/** 계정 하나의 Gemini 사용량 — 숨은 창 → (파이어폭스였으면 기본 이름으로) → 투명한 보이는 창 차례로 해 봄. 로그인 문제면 AUTH 오류 */
async function fetchGemini(deps, account) {
  applyUa(deps.session.fromPartition(account.partition), account);
  // 다 뜰 때까지(30초): 로그인 화면으로 갔거나 · 사용량 글(% 사용)이 보이거나 · 로그인 단추만 있는 화면
  //   (12-13 노트북: 20초 안에 화면 글이 비어 있는 채로 끝나 '읽지 못함' — 원본도 비어서 원인을 볼 수 없었음)
  // 읽은 글에는 최근 대화 목록이 붙어 옴 — 판단은 화면 글만으로(대화 제목에 '로그인'이 있어도 속지 않게)
  const ready = (raw, u) => {
    const t = splitGeminiRead(raw)[0];
    return /accounts\.google\.com/.test(u) || /%\s*사용/.test(t) || (/로그인/.test(t) && !/Google 계정/.test(t));
  };
  let gemSessions = null;
  let { url, text, diag } = await readHiddenPage(deps.BrowserWindow, account.partition, GEMINI_USAGE, ready, 20000, account, { readJs: GEMINI_READ_JS });
  [text, gemSessions] = splitGeminiRead(text);
  // 본문이 안 그려졌는데 '다른 방법'(파이어폭스 이름)으로 읽고 있었으면 기본 이름으로 한 번 더 — 파이어폭스용 화면 코드가 이 창에서 안 돌 수 있어서
  if (!/%\s*사용/.test(text) && account.ua === 'firefox') {
    const ses = deps.session.fromPartition(account.partition);
    try { ses.setUserAgent(require('electron').app.userAgentFallback); uaPause(ses); } catch {}
    ({ url, text, diag } = await readHiddenPage(deps.BrowserWindow, account.partition, GEMINI_USAGE, ready, 20000, null, { readJs: GEMINI_READ_JS }));
    [text, gemSessions] = splitGeminiRead(text);
    try { applyUa(ses, account); } catch {}
    diag.unshift('[다시] 기본 브라우저 이름으로 다시 읽음');
  }
  // 그래도 본문이 없으면 투명한 '보이는 창'으로 한 번 더(숨은 창에서 앱이 화면을 짓지 않을 때)
  //   무거워서 실패하면 15분 동안은 다시 안 함(11:28 — 3분마다 25초씩 창을 그리면 다른 화면이 버벅일 수 있음)
  const lastHeavy = geminiHeavyAt.get(account.id) || 0;
  if (!/%\s*사용/.test(text) && !/accounts\.google\.com/.test(url) && Date.now() - lastHeavy > 15 * 60000) {
    geminiHeavyAt.set(account.id, Date.now());
    const before = diag || [];
    ({ url, text, diag } = await readHiddenPage(deps.BrowserWindow, account.partition, GEMINI_USAGE, ready, 25000, account, { visible: true, readJs: GEMINI_READ_JS }));
    [text, gemSessions] = splitGeminiRead(text);
    diag = [...before, '[다시] 화면 밖 보이는 창으로 다시 읽음', ...(diag || [])];
  }
  if (/accounts\.google\.com/.test(url) || (!/Google 계정/.test(text) && /로그인/.test(text))) throw authError('제미나이');
  const r = parseGeminiText(text);
  if (r.usage.session.state !== 'unknown' || r.usage.weekly.state !== 'unknown') geminiHeavyAt.delete(account.id);
  if (r.usage.session.state === 'unknown' && r.usage.weekly.state === 'unknown') {
    const page = String(url || '').replace(/[?#].*$/, '');
    const why = !text.trim() ? T('사용량 화면이 30초 안에 뜨지 않음 ({0})', [page]) : T('사용량 화면을 읽지 못함 ({0} · 원본 보기)', [page]);
    throw Object.assign(new Error(why), { raw: `[주소] ${page}\n[글 길이] ${text.length}\n[브라우저 이름] ${account.ua === 'firefox' ? '파이어폭스' : '기본'}\n${(diag || []).join('\n')}\n\n${text.slice(0, 4000)}` });
  }
  return { ...r, orgName: '', ...(gemSessions ? { sessions: gemSessions } : {}), raw: { page: url, text: text.slice(0, 4000) } };
}

module.exports = { clockOf, resetOf, parseGeminiText, splitGeminiRead, fetchGemini };
