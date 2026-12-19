'use strict';
/**
 * claude-api.js — claude.ai에서 계정 하나의 사용량을 읽어 와 화면용 모양으로 바꾼다.
 *
 * ▣ 쓰는 주소 (공식 공개 API가 아니라 claude.ai 설정 → 사용량 화면이 쓰는 내부 주소)
 *   1) GET https://claude.ai/api/organizations
 *        → 이 로그인으로 들어갈 수 있는 조직(개인 계정도 조직 하나) 목록.
 *          capabilities에 'chat'이 있는 조직을 고른다. rate_limit_tier로 요금제 이름을 짐작한다.
 *   1-1) GET https://claude.ai/api/account  (있으면) → 계정 이름(display_name·full_name)·이메일.
 *        칸 이름을 따로 정하지 않았을 때 이 이름을 기본으로 보여 준다. 실패해도 사용량 읽기는 계속한다.
 *        (이 주소의 응답 모양은 직접 보지 못함 — 이름 칸 몇 가지를 차례로 찾아본다)
 *   2) GET https://claude.ai/api/organizations/{조직 uuid}/usage
 *        → 사용량. 2026-07쯤부터 `limits` 배열이 생겼고, 설정 화면은 이 배열을 그린다.
 *          limits 항목: { kind, percent, resets_at, scope, ... }
 *            kind = "session"       : 5시간 한도
 *                   "weekly_all"    : 주간 한도(모든 모델)
 *                   "weekly_scoped" : 모델별 주간 한도 — scope.model.display_name 으로 구분 ("Fable" 등)
 *          옛 모양(평평한 칸): five_hour / seven_day / seven_day_opus / seven_day_sonnet
 *            각 칸 = { utilization(0~100), resets_at(ISO 시각) }
 *          Fable 한도는 limits 배열에만 있고 평평한 칸은 없다.
 *   참고: 오픈소스 claude-monitor 브라우저 확장(MIT)의 해석 방식을 읽고 같은 규칙으로 맞췄다.
 *
 * ▣ 울트라 요금제에는 5시간 한도가 없다(사용자 확인 2026-12-11). 그때는 limits에 session 항목이
 *   빠져 있으므로 "5시간 한도 없음"으로 표시한다.
 *
 * ▣ 이 파일은 Electron에 기대지 않는 '해석' 부분(parse*)과, Electron session으로 '가져오는' 부분
 *   (fetchAccountUsage)으로 나뉜다. 해석 부분은 test/parse.test.js 에서 따로 시험한다.
 *
 * 누가 부르나: src/poller.js(fetchAccountUsage) · src/extras.js · src/services/chatgpt.js(fetchLimited) · 시험 test/parse.test.js.
 * 조심할 것: 안전: 쿠키 값은 꺼내지 않는다 — 계정 저장소(partition)의 session.fetch로만 부른다. 내부 주소라 모양이 바뀔 수 있음(옛 모양도 함께 읽음).
 */

const { T } = require('../renderer/i18n');   // 화면 글 언어(한국어 · 영어) — renderer/i18n.js
const API_BASE = 'https://claude.ai/api';

// ─────────────────────────────────────────────────────────────
// 해석 (순수 함수 — 입력 JSON → 화면용 객체)
// ─────────────────────────────────────────────────────────────

/** 숫자 퍼센트를 0~100 사이로. 값이 없으면 null(= 정보 없음, 0%와 다름). */
function toPercent(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.min(n, 100); // 초과 사용이 있으면 100을 넘을 수 있어 100으로 자른다
}

/** ISO 시각 문자열 → 밀리초. 못 읽으면 null. */
function toTime(value) {
  if (!value) return null;
  const t = Date.parse(value);
  return Number.isFinite(t) ? t : null;
}

/** /api/account 응답 → 칸에 보일 계정 이름. 없으면 null. */
function accountNameOf(acc) {
  if (!acc || typeof acc !== 'object') return null;
  const a = acc.account && typeof acc.account === 'object' ? acc.account : acc; // 한 겹 감싸진 경우도
  const name = a.display_name || a.full_name || a.name || a.email_address || a.email || null;
  return name ? String(name).trim().slice(0, 40) : null;
}

/** 조직 객체에서 uuid 꺼내기 (필드 이름이 바뀐 적이 있어 여러 이름을 본다). */
function orgIdOf(org) {
  return (org && (org.uuid || org.organization_uuid || org.id)) || null;
}

/** 조직 목록 중 채팅(claude.ai)을 쓰는 조직 하나를 고른다. 없으면 첫 번째. */
function pickChatOrg(payload) {
  const list = Array.isArray(payload) ? payload
    : Array.isArray(payload?.organizations) ? payload.organizations : [];
  const orgs = list.filter(o => o && typeof o === 'object');
  const chat = orgs.filter(o => Array.isArray(o.capabilities) && o.capabilities.includes('chat'));
  return (chat[0] || orgs[0]) || null;
}

/**
 * 요금제 이름 짐작. rate_limit_tier 문자열과 capabilities로 판단한다.
 * Max 20x는 지금 '울트라', Max 5x는 '맥스'로 부른다.
 */
function planOf(org) {
  const tier = String(org?.rate_limit_tier || '').toLowerCase();
  const caps = Array.isArray(org?.capabilities) ? org.capabilities : [];
  if (tier.includes('max_20x') || tier.includes('ultra')) return 'Ultra';
  if (tier.includes('max')) return 'Max';
  if (tier.includes('team') || org?.raven_type) return 'Team';
  if (tier.includes('enterprise')) return 'Enterprise';
  if (tier.includes('pro') || caps.includes('claude_pro')) return 'Pro';
  if (caps.includes('claude_max')) return 'Max';
  if (tier.includes('free') || tier === 'default_claude_ai') return 'Free';
  return null; // 모르면 비워 둔다(틀린 이름을 보이는 것보다 낫다)
}

/**
 * 칸에 보일 요금제 글자 (12-11 사용자 요청: → 13:45)
 *  - rate_limit_tier에 배수(…_20x, …_5x)가 있으면 그 배수로: 20x 이상 → '울트라 20x', 그 밖 → '맥스 5x' 꼴
 *  - 배수가 없으면 기존 이름(울트라·맥스·프로·팀…)
 *  팀 계정의 tier 문자열은 직접 보지 못함 — 배수가 안 들어 있으면 '팀'으로 남는다.
 */
function planLabelOf(org, plan) {
  const tier = String(org?.rate_limit_tier || '').toLowerCase();
  const m = /(\d+)x/.exec(tier);
  if (m) {
    const n = Number(m[1]);
    return `${n >= 20 ? T('울트라') : T('맥스')} ${n}x`;
  }
  if (plan === 'Ultra') return T('울트라 20x');
  // 팀 계정은 tier에 배수가 없음 → 요청(12-11, 13:45 프로→맥스)으로 '맥스 5x'
  if (plan === 'Team') return T('맥스 5x');
  const KO = { Max: T('맥스'), Pro: T('프로'), Team: T('팀'), Enterprise: T('엔터프라이즈'), Free: T('무료') };
  return plan ? (KO[plan] || plan) : null;
}

/** limits 배열 → { session, weekly, fable, opus, sonnet } 각각 { percent, resetsAt } */
function readLimitsArray(limits) {
  const out = {};
  if (!Array.isArray(limits)) return out;
  for (const item of limits) {
    if (!item || typeof item !== 'object') continue;
    const entry = { percent: toPercent(item.percent), resetsAt: toTime(item.resets_at) };
    if (item.kind === 'session') out.session = entry;
    else if (item.kind === 'weekly_all') out.weekly = entry;
    else if (item.kind === 'weekly_scoped') {
      const model = String(item.scope?.model?.display_name || '').toLowerCase();
      if (model.includes('fable')) out.fable = entry;
      else if (model.includes('opus')) out.opus = entry;
      else if (model.includes('sonnet')) out.sonnet = entry;
    }
  }
  return out;
}

/** 옛 평평한 칸 { utilization, resets_at } → { percent, resetsAt } */
function readFlat(bucket) {
  if (!bucket || typeof bucket !== 'object') return null;
  return { percent: toPercent(bucket.utilization), resetsAt: toTime(bucket.resets_at) };
}

/** limits 배열 값을 먼저 쓰고, 없으면 옛 칸으로. */
function prefer(fromLimits, fromFlat) {
  if (fromLimits && fromLimits.percent !== null) return fromLimits;
  if (fromFlat && fromFlat.percent !== null) return fromFlat;
  return fromLimits || fromFlat || null;
}

/**
 * /usage 응답 → 화면용 사용량.
 * 각 칸의 모양:
 *   { state: 'ok', percent, resetsAt }   — 숫자가 있음
 *   { state: 'none' }                    — 이 요금제에는 이 한도가 없음 (울트라의 5시간)
 *   { state: 'idle' }                    — 5시간 창이 아직 시작 안 됨 (0%로 봄)
 *   { state: 'unknown' }                 — 응답에 이 칸이 없음 (해당 없음이거나 형식이 바뀜)
 */
function parseUsage(usage, plan) {
  const L = readLimitsArray(usage?.limits);
  const hasLimitsArray = Array.isArray(usage?.limits) && usage.limits.length > 0;

  const toCell = (v) => (v && v.percent !== null)
    ? { state: 'ok', percent: v.percent, resetsAt: v.resetsAt }
    : { state: 'unknown' };

  // 5시간:
  //  - 울트라는 5시간 한도가 없다(사용자 확인) → session 항목이 없으면 '한도 없음'.
  //  - 다른 요금제에서 session 항목이 비어 있으면, 한도가 없는 게 아니라 아직 5시간 창이
  //    시작되지 않은 것일 수 있다(직접 보지 못함) → '쉬는 중'(0%)으로 표시한다.
  const flatSession = readFlat(usage?.five_hour);
  const sessionValue = prefer(L.session, flatSession);
  let session;
  if (plan === 'Ultra' && !L.session) session = { state: 'none' };
  else if (sessionValue && sessionValue.percent !== null) session = toCell(sessionValue);
  else if (hasLimitsArray || flatSession) session = { state: 'idle' };
  else session = { state: 'unknown' };

  return {
    session,
    weekly: toCell(prefer(L.weekly, readFlat(usage?.seven_day))),
    fable: toCell(L.fable),                 // Fable은 limits 배열에만 있다
    duet: parsePromo(usage),                // 듀엣 행사 크레딧(없으면 null) — 12-11
    // 화면에는 안 쓰지만 진단·내보내기용으로 같이 둔다
    opus: toCell(prefer(L.opus, readFlat(usage?.seven_day_opus))),
    sonnet: toCell(prefer(L.sonnet, readFlat(usage?.seven_day_sonnet))),
  };
}

/**
 * 듀엣(Claude Duet) 행사 크레딧 (12-11 요청 "클로드 듀엣 크레딧 잔액도 뜨게할수있나")
 *   12-11 확인(계정, claude.ai/duet 화면이 부르는 같은 usage 응답): 칸 이름은 암호명 `maple_sundial`.
 *     { limit_dollars:500, used_dollars, remaining_dollars, resets_at(주간 리셋), ends_at(행사 끝),
 *       total_used_dollars, total_limit_dollars:3500, state:'available', started, terms_url, … }
 *   행사가 없는 계정은 null. 암호명이 바뀔 때를 대비해 `promo_credits`·`omelette_promotional`도 보고,
 *   흔한 이름을 너그럽게 찾는다. 숫자를 하나도 못 찾으면 { found:true }만(화면엔 '있음 · 원본 보기').
 * @returns {null | {found, remaining, used, limit, totalUsed, totalLimit, state, resetsAt, endsAt}}  금액은 달러
 */
function parsePromo(usage) {
  const p = usage?.maple_sundial ?? usage?.promo_credits ?? usage?.omelette_promotional ?? null;
  if (p === null || p === undefined || p === false) return null;
  const obj = Array.isArray(p) ? p[0] : p;            // 여러 개면 첫 번째
  if (!obj || typeof obj !== 'object') return { found: true };
  // 돈 값: 숫자(달러) 또는 {amount_minor, exponent} 또는 {amount} 또는 센트 이름
  const money = (v) => {
    if (v === null || v === undefined) return null;
    if (typeof v === 'number') return v;
    if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
    if (typeof v === 'object') {
      if (Number.isFinite(Number(v.amount_minor))) return Number(v.amount_minor) / 10 ** (Number(v.exponent) || 2);
      if (Number.isFinite(Number(v.amount))) return Number(v.amount);
    }
    return null;
  };
  const pick = (...keys) => { for (const k of keys) { const m = money(obj[k]); if (m !== null) return m; } return null; };
  const cents = (...keys) => { for (const k of keys) { const n = Number(obj[k]); if (obj[k] !== null && obj[k] !== undefined && Number.isFinite(n)) return n / 100; } return null; };
  const time = (...keys) => { for (const k of keys) { const v = toTime(obj[k]); if (v) return v; } return null; };
  let remaining = pick('remaining_dollars', 'remaining', 'balance', 'remaining_amount', 'available') ?? cents('remaining_cents', 'balance_cents');
  const used = pick('used_dollars', 'used', 'used_amount', 'spent') ?? cents('used_cents');
  const limit = pick('limit_dollars', 'limit', 'weekly_limit', 'weekly_amount', 'amount', 'granted') ?? cents('limit_cents');
  if (remaining === null && limit !== null && used !== null) remaining = Math.max(0, limit - used);
  return {
    found: true, remaining, used, limit,
    totalUsed: pick('total_used_dollars'), totalLimit: pick('total_limit_dollars'),
    state: typeof obj.state === 'string' ? obj.state : null,     // 'available' 말고는 화면에 그대로 적음
    resetsAt: time('resets_at', 'weekly_resets_at', 'next_reset_at'),
    endsAt: time('expires_at', 'ends_at', 'end_at', 'promotion_ends_at'),
  };
}

// ─────────────────────────────────────────────────────────────
// 가져오기 (Electron session 사용)
// ─────────────────────────────────────────────────────────────

/** 로그인이 풀렸거나 없을 때 던지는 오류. 화면에서 '다시 로그인'을 띄운다. */
class AuthError extends Error {
  constructor(status) { super(`로그인 필요 (HTTP ${status})`); this.code = 'AUTH'; }
}

const FETCH_LIMIT_MS = 20000;
/**
 * 시간 제한이 있는 fetch — 응답이 20초 넘게 없으면 끊고 '응답 없음' 오류.
 *   제한이 없으면 서버·네트워크가 대답 없이 멈췄을 때 '읽는 중'이 끝나지 않아 그 뒤의 새로 읽기가 모두 건너뛰어짐(12-12 검수)
 */
async function fetchLimited(ses, url, init = {}, ms = FETCH_LIMIT_MS) {
  try {
    return await ses.fetch(url, { ...init, signal: AbortSignal.timeout(ms) });
  } catch (e) {
    if (e && (e.name === 'TimeoutError' || e.name === 'AbortError')) {
      const err = new Error(T('응답 없음 ({0}초)', [Math.round(ms / 1000)]));
      err.code = 'TIMEOUT';
      throw err;
    }
    throw e;
  }
}

/**
 * 계정 칸(partition) 하나의 session으로 JSON을 가져온다.
 *  - credentials: 'include' 를 줘야 그 session의 쿠키(로그인)가 같이 간다.
 *  - 응답이 JSON이 아니면(Cloudflare 확인 화면 등) 'NOT_JSON' 오류 → 호출한 쪽이 창 방식으로 다시 시도.
 */
async function getJson(ses, url) {
  const res = await fetchLimited(ses, url, {
    method: 'GET',
    credentials: 'include',
    headers: { Accept: 'application/json, text/plain, */*' },
  });
  const type = res.headers.get('content-type') || '';
  if (res.status === 401 || (res.status === 403 && type.includes('json'))) throw new AuthError(res.status);
  if (!type.includes('json')) {
    const err = new Error(`JSON이 아닌 응답 (HTTP ${res.status})`);
    err.code = 'NOT_JSON';
    throw err;
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/**
 * 숨은 창을 claude.ai에 띄워, 그 페이지 안에서 fetch 한다(진짜 브라우저와 똑같이 보이게).
 * session.fetch 가 Cloudflare 확인 화면에 막혔을 때만 쓰는 대비책.
 */
async function getJsonViaHiddenWindow(BrowserWindow, partition, urls) {
  const win = new BrowserWindow({ show: false, webPreferences: { partition, sandbox: true } });
  // 30초 안에 못 끝내면 창을 없앰 → 아래 기다림이 오류로 끝남(숨은 창이 남거나 읽기가 묶이지 않게)
  const guard = setTimeout(() => { if (!win.isDestroyed()) win.destroy(); }, 30000);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));   // 숨은 창이 새 창을 띄우지 못하게
  try {
    await win.loadURL('https://claude.ai/settings/usage');
    const code = `(async () => {
      const out = [];
      for (const u of ${JSON.stringify(urls)}) {
        const r = await fetch(u, { credentials: 'include', headers: { Accept: 'application/json' } });
        out.push({ status: r.status, body: r.headers.get('content-type')?.includes('json') ? await r.json() : null });
      }
      return out;
    })()`;
    return await win.webContents.executeJavaScript(code, true);
  } finally {
    clearTimeout(guard);
    if (!win.isDestroyed()) win.destroy();
  }
}

/**
 * 계정 하나 사용량 읽기.
 * @param {object} deps        { session, BrowserWindow } — Electron 모듈 (시험 때 바꿔 끼우기 쉽게 주입)
 * @param {object} account     { partition, orgId? }
 * @returns {Promise<{orgId, orgName, plan, usage, raw}>}
 */
async function fetchAccountUsage(deps, account) {
  const ses = deps.session.fromPartition(account.partition);
  let orgs, usage, accountInfo = null;
  try {
    orgs = await getJson(ses, `${API_BASE}/organizations`);
    const org = pickChatOrg(orgs);
    if (!org) throw new AuthError(0);
    usage = await getJson(ses, `${API_BASE}/organizations/${orgIdOf(org)}/usage`);
    try { accountInfo = await getJson(ses, `${API_BASE}/account`); } catch { accountInfo = null; } // 이름은 덤
  } catch (e) {
    if (e.code !== 'NOT_JSON') throw e;
    // 대비책: 숨은 창으로 두 번 읽기
    const first = await getJsonViaHiddenWindow(deps.BrowserWindow, account.partition, [`${API_BASE}/organizations`]);
    if (first[0].status === 401 || first[0].status === 403 || !first[0].body) throw new AuthError(first[0].status);
    orgs = first[0].body;
    const org = pickChatOrg(orgs);
    const second = await getJsonViaHiddenWindow(deps.BrowserWindow, account.partition,
      [`${API_BASE}/organizations/${orgIdOf(org)}/usage`]);
    if (!second[0].body) throw new Error(T('사용량을 받지 못함 (HTTP {0})', [second[0].status]));
    usage = second[0].body;
  }
  const org = pickChatOrg(orgs);
  const plan = planOf(org);
  return {
    orgId: orgIdOf(org),
    orgName: String(org?.name || '').slice(0, 60),
    accountName: accountNameOf(accountInfo),
    plan,
    planLabel: planLabelOf(org, plan),
    tier: org?.rate_limit_tier || null,
    usage: parseUsage(usage, plan),
    raw: usage, // '원본 보기'용 (화면에 글자로만 보여 줌)
  };
}

module.exports = {
  // 해석
  toPercent, toTime, orgIdOf, pickChatOrg, planOf, planLabelOf, readLimitsArray, parseUsage, parsePromo, accountNameOf,
  // 가져오기
  fetchAccountUsage, AuthError, fetchLimited,
};
