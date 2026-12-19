'use strict';
/**
 * extras.js — 사용량 말고 칸에 덧붙이는 정보 (2026-12-11)
 *   ① 세션 목록   : 대화(웹·앱·코워크) + Claude Code 세션(PC에서 원격으로 붙은 것·클라우드)
 *   ② 구독        : 다음 결제일 / 해지했으면 끝나는 날
 *   ③ API 사용량  : 콘솔(platform.claude.com) — 이번 달 쓴 금액, 이번 구독 주기 동안 쓴 금액, 크레딧 잔액
 *
 * ▣ 모두 claude.ai·콘솔 화면이 쓰는 내부 주소다(공개 API 아님). 2026-12-11 계정 1로 실제 응답을 보고 맞췄다.
 *   - 대화 목록   GET claude.ai/api/organizations/{org}/chat_conversations?limit=N
 *                 항목: name, updated_at, live_status('running'일 때만 값이 있음), platform
 *   - 코드 세션   GET claude.ai/v1/code/sessions?limit=N   (머리글 anthropic-version 필요)
 *                 항목: title, status(active|archived…), connection_status(connected|disconnected),
 *                       worker_status(idle|…), environment_kind('bridge' = PC에서 원격 연결), last_event_at
 *   - 구독        GET claude.ai/api/organizations/{org}/subscription_details
 *                 next_charge_at, plan_ending_at(해지 예약 때), status, billing_interval
 *                 (팀 계정의 일반 멤버는 볼 수 없을 수 있음 → 없으면 줄을 안 그림)
 *   - 콘솔        GET platform.claude.com/api/organizations → capabilities에 'api'가 있는 조직
 *                 /current_spend → { amount(센트), resets_at }   ← 이번 달(달력 기준)
 *                 /prepaid/credits → { amount(센트, 음수면 넘게 씀) }
 *                 /v1/organizations/analytics/cost?starting_at&ending_at → data[].cost.amount(센트, 문자열)
 *                   ↑ 이 주소만은 쿠키로 안 되고 콘솔 화면이 따로 붙이는 머리글이 필요하다.
 *                     그래서 숨은 창에 콘솔 비용 화면을 띄워, 그 화면이 보내는 요청의 머리글을
 *                     이 앱 메모리에만 잠깐 담아 같은 주소를 기간만 바꿔 다시 부른다(파일에 저장하지 않음).
 *                     30일치 값으로 단위가 센트인 것을 확인함(20021.68 → $200.22, 울트라 크레딧 $200 + 0.22 초과).
 *
 * 누가 부르나: src/poller.js(세션 · 구독 · 콘솔 읽기) · 시험 test/parse.test.js · api-usage.test.js · higgsfield.test.js.
 * 조심할 것: 안전: 콘솔 비용 머리글은 이 앱 메모리에만 잠깐 담는다(파일 · 로그에 남기지 않음). 그 머리글 고리는 services/browser-ua.js applyUa의 고리와 함께 쓰지 못한다(Claude 칸).
 */

const { T } = require('../renderer/i18n');   // 화면 글 언어(한국어 · 영어) — renderer/i18n.js
const { fetchLimited } = require('./claude-api');   // 20초 시간 제한이 있는 fetch

const CLAUDE = 'https://claude.ai';
const CONSOLE = 'https://platform.claude.com';

// ─────────────────────────────────────────────────────────────
// 해석 (순수 함수 — test/parse.test.js 에서 시험)
// ─────────────────────────────────────────────────────────────

const t = (v) => { const n = Date.parse(v || ''); return Number.isFinite(n) ? n : null; };

/**
 * 대화 목록 → 세션 항목
 * @param {Array} list chat_conversations 응답
 * @param {number} sinceMs 이 시각 뒤에 움직인 것만 (도는 중인 것은 늘 넣음)
 */
function parseChats(list, sinceMs, unreadSinceMs = 0) {
  if (!Array.isArray(list)) return [];
  return list
    .filter(c => c && !c.is_archived)
    .map(c => ({
      id: c.uuid || null,                           // 방 이름을 따로 정할 때 쓰는 열쇠
      kind: 'chat',                                 // 웹·앱·코워크 대화
      title: String(c.name || T('(제목 없음)')).slice(0, 60),
      // live_status: 대답(작업)이 도는 동안만 값이 있음('running' 확인). 다른 값이 와도 '작업 중'으로 본다.
      // 안 읽음(12-11 요청 "답변완료되고 내가 확인안한방"): 작업이 끝난 시각(last_settled_at)이
      //   내가 마지막으로 읽은 시각(last_read_at)보다 뒤면 → 'unread'. (1초 여유)
      state: c.live_status ? 'running'
        : (t(c.last_settled_at) && (!t(c.last_read_at) || t(c.last_settled_at) > t(c.last_read_at) + 1000)) ? 'unread'
        : 'stopped',
      live: c.live_status || null,
      at: t(c.updated_at),
      // 프로젝트(12-13 10:12) — 이름은 대화에 붙어 오면 그것, 아니면 프로젝트 목록에서(fetchSessions)
      project: c.project_uuid || c.project?.uuid || null,
      projectName: c.project?.name ? String(c.project.name).slice(0, 40) : null,
    }))
    .map(s => expireUnread(s, unreadSinceMs))
    .filter(s => s.state !== 'stopped' || (s.at && s.at >= sinceMs));   // 작업 중·안 읽음은 기간과 상관없이
}

/**
 * 코드 세션 목록 → 세션 항목
 *  - 보관(archived)된 것은 뺀다
 *  - worker_status가 'idle'이 아니면 '도는 중', 아니면 '멈춤'
 *    (0.3판엔 '연결만 된 것'을 '대기'로 따로 보였는데, 사용자 확인 12-11: 실제로는 멈춘 방 → 멈춤으로 합침.
 *     연결 여부는 connected 칸에만 남겨 마우스 올림 설명에 씀)
 *  - 멈춘 것은 기간 안에 움직인 것만
 */
function parseCodeSessions(list, sinceMs, unreadSinceMs = 0) {
  if (!Array.isArray(list)) return [];
  return list
    .filter(s => s && s.status !== 'archived')
    .map(s => {
      const connected = s.connection_status === 'connected';
      const busy = s.worker_status && s.worker_status !== 'idle';
      return {
        id: s.id || null,
        kind: s.environment_kind === 'bridge' ? 'pc' : 'code',   // PC에서 원격 연결 / 클라우드
        title: String(s.title || T('(제목 없음)')).slice(0, 60),
        state: busy ? 'running' : s.unread ? 'unread' : 'stopped',   // unread: 코드 세션이 직접 주는 '안 읽음' 표시
        connected,
        at: t(s.last_event_at || s.updated_at),
      };
    })
    .map(s => expireUnread(s, unreadSinceMs))
    .filter(s => s.state !== 'stopped' || (s.at && s.at >= sinceMs));
}

/**
 * '새 답변' 기한 (12-11 요청: "몇일까지 안보면 새 답변 사라지는지" 설정)
 *   답변이 온 지 기한(unreadSinceMs 이전)이 지나도록 안 본 방은 '새 답변' 표시를 떼고 멈춘 방으로 본다.
 *   → 그다음엔 보통 멈춘 방처럼 '세션 목록에 보일 시간' 안에 들 때만 보인다.
 *   unreadSinceMs가 0이면 기한 없음(계속 새 답변).
 */
function expireUnread(s, unreadSinceMs) {
  if (s.state === 'unread' && unreadSinceMs && (!s.at || s.at < unreadSinceMs)) return { ...s, state: 'stopped' };
  return s;
}

/** 세션 합치기: 도는 중 → 대기 → 멈춤, 같은 상태면 최근 것 먼저 */
function mergeSessions(...lists) {
  const rank = { running: 0, unread: 1, stopped: 2 };   // 작업 중 → 새 답변(안 읽음) → 멈춤
  return [].concat(...lists).sort((a, b) => (rank[a.state] - rank[b.state]) || ((b.at || 0) - (a.at || 0)));
}

/** 구독 정보 → { nextChargeAt, endsAt, status } 또는 null */
function parseSubscription(sd) {
  if (!sd || typeof sd !== 'object') return null;
  const nextChargeAt = t(sd.next_charge_at) || t(sd.next_charge_date);
  const endsAt = t(sd.plan_ending_at) || t(sd.plan_ending_before);
  if (!nextChargeAt && !endsAt) return null;
  return { nextChargeAt, endsAt, status: sd.status || null, interval: sd.billing_interval || null };
}

/**
 * 지금 쓰는 크레딧 묶음 — 콘솔 결제 화면의 '청구서 내역'(invoices)에서 지금 유효한(시작 ≤ 지금 < 만료) 크레딧을 모으고,
 *   쓴 금액 = 받은 크레딧 합 − 남은 잔액(음수면 넘겨 쓴 것).
 *   12-15 13:37 — 콘솔 화면(크롬, 읽기만): 'API credit (Ultra)
 *   $200.00 · 2026-12-14T15:00Z ~ 2027-01-14T15:32Z' · 잔액 −$0.49 → 이번 크레딧에서 $200.49를 씀. 허브의 '이번 주기'는 구독 결제일로
 *   잡은 기간의 비용 집계라(집계가 늦고 기간도 크레딧과 어긋남) $153.53으로 적게 나왔음.
 * @returns {{ cents, usedCents, start, end, name } | null}
 */
function activeCreditGrant(inv, credits, now = Date.now()) {
  const list = Array.isArray(inv?.invoices) ? inv.invoices : Array.isArray(inv) ? inv : [];
  const live = list.filter((x) => x && Number.isFinite(Number(x.amount)) && Number(x.amount) > 0 && /credit/i.test(String(x.type || x.name || ''))
    && t(x.effective_at) && t(x.effective_at) <= now && (!t(x.expires_at) || t(x.expires_at) > now));
  if (!live.length) return null;
  const cents = live.reduce((s, x) => s + Number(x.amount), 0);
  const bal = Number(credits?.amount);
  return {
    cents, usedCents: Number.isFinite(bal) ? cents - bal : null,
    start: Math.min(...live.map((x) => t(x.effective_at))),
    end: Math.min(...live.map((x) => t(x.expires_at) || Infinity)),
    name: live.length === 1 ? String(live[0].name || '') : T('크레딧 {0}건', [live.length]),
  };
}

/** 다음 결제일 기준으로 지금 주기 [시작, 끝). 달마다 결제라고 보고 한 달 앞을 시작으로. */
function cycleRange(nextChargeAt, interval) {
  if (!nextChargeAt) return null;
  const end = new Date(nextChargeAt);
  const start = new Date(nextChargeAt);
  if (interval === 'yearly' || interval === 'annual' || interval === 'year') start.setUTCFullYear(start.getUTCFullYear() - 1);
  else start.setUTCMonth(start.getUTCMonth() - 1);
  return { start: start.getTime(), end: end.getTime() };
}

/** analytics/cost 응답 → 콘솔 집계가 어느 시각까지 반영됐는지 (없으면 null) */
function costRefreshedAt(resp) {
  return t(resp?.data_refreshed_at);
}

/** analytics/cost 응답 → 센트 합계 */
/** 비용 응답을 워크스페이스별로 — Map(workspace_id 또는 ''(기본) → 센트) */
function costByWorkspace(resp) {
  const out = new Map();
  for (const r of Array.isArray(resp?.data) ? resp.data : []) {
    const n = Number(r?.cost?.amount);
    if (!Number.isFinite(n)) continue;
    const k = r?.group?.workspace_id ? String(r.group.workspace_id) : '';
    out.set(k, (out.get(k) || 0) + n);
  }
  return out;
}

/** 비용 응답(data[].cost.amount — 센트)의 합(센트). 숫자가 아닌 줄은 건너뜀 */
function sumCostCents(resp) {
  const rows = Array.isArray(resp?.data) ? resp.data : [];
  let sum = 0;
  for (const r of rows) {
    const n = Number(r?.cost?.amount);
    if (Number.isFinite(n)) sum += n;
  }
  return sum;
}

// ─────────────────────────────────────────────────────────────
// 가져오기
// ─────────────────────────────────────────────────────────────

/** JSON 가져오기. 로그인 문제면 code='AUTH', 그 밖은 일반 오류. */
async function getJson(ses, url, headers = {}) {
  const res = await fetchLimited(ses, url, {
    credentials: 'include',
    headers: { Accept: 'application/json', ...headers },
  });
  if (res.status === 401 || res.status === 403) { const e = new Error(`HTTP ${res.status}`); e.code = 'AUTH'; throw e; }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** ① 세션 목록 (claude.ai 로그인으로) */
async function fetchSessions(ses, orgId, windowHours, unreadDays = 0) {
  const since = Date.now() - windowHours * 3600 * 1000;
  const unreadSince = unreadDays ? Date.now() - unreadDays * 86400 * 1000 : 0;   // 0 = 기한 없음
  const [chats, code] = await Promise.all([
    getJson(ses, `${CLAUDE}/api/organizations/${orgId}/chat_conversations?limit=30`).catch(() => null),
    getJson(ses, `${CLAUDE}/v1/code/sessions?limit=50`, { 'anthropic-version': '2023-06-01' }).catch(() => null),
  ]);
  const list = parseChats(chats, since, unreadSince);
  // 이름 없는 프로젝트가 있으면 프로젝트 목록(10분마다)으로 이름을 채움
  if (list.some((x) => x.project && !x.projectName)) {
    const names = await projectNames(ses, orgId);
    for (const x of list) if (x.project && !x.projectName) x.projectName = names.get(x.project) || null;
  }
  return mergeSessions(list, parseCodeSessions(code?.data, since, unreadSince));
}

/** 조직의 프로젝트 이름표 { uuid → 이름 } — 10분 동안 기억(세션 목록은 20초마다라 매번 부르지 않게) */
const projCache = new Map();
/** Claude 조직(orgId)의 프로젝트 uuid → 이름(40자까지) Map — 콘솔 API로 최대 100개 읽고 조직별로 10분 캐시. 못 읽으면 빈 Map(세션 묶음 이름이 '프로젝트'로 남음) */
async function projectNames(ses, orgId) {
  const hit = projCache.get(orgId);
  if (hit && Date.now() - hit.at < 10 * 60000) return hit.map;
  const map = new Map();
  try {
    const r = await getJson(ses, `${CLAUDE}/api/organizations/${orgId}/projects?limit=100`);
    const arr = Array.isArray(r) ? r : Array.isArray(r?.data) ? r.data : [];
    for (const p of arr) if (p?.uuid && p?.name) map.set(p.uuid, String(p.name).slice(0, 40));
  } catch { /* 못 읽으면 이름 없이(묶음 이름 '프로젝트') */ }
  projCache.set(orgId, { at: Date.now(), map });
  return map;
}

/** ② 구독 (없거나 볼 권한이 없으면 null) */
async function fetchSubscription(ses, orgId) {
  try {
    return parseSubscription(await getJson(ses, `${CLAUDE}/api/organizations/${orgId}/subscription_details`));
  } catch {
    return null;
  }
}

/**
 * 숨은 창에 콘솔 비용 화면을 띄워, 그 화면이 비용 주소에 붙이는 머리글을 잡는다(메모리에만).
 * 못 잡으면 null.
 */
function captureCostHeaders(deps, partition, timeoutMs = 20000) {
  const { BrowserWindow, session } = deps;
  const ses = session.fromPartition(partition);
  return new Promise((resolve) => {
    let done = false;
    const filter = { urls: [`${CONSOLE}/v1/organizations/analytics/*`] };
    const win = new BrowserWindow({ show: false, webPreferences: { partition, sandbox: true } });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));   // 숨은 창이 새 창을 띄우지 못하게
    const finish = (h) => {
      if (done) return;
      done = true;
      ses.webRequest.onBeforeSendHeaders(filter, null); // 잡기 끝
      if (!win.isDestroyed()) win.destroy();
      resolve(h);
    };
    ses.webRequest.onBeforeSendHeaders(filter, (details, cb) => {
      const h = {};
      for (const [k, v] of Object.entries(details.requestHeaders || {})) {
        // 쿠키는 session이 알아서 붙이므로 빼고, 나머지 인증·버전 머리글만 담는다
        if (!/^(cookie|host|content-length|accept-encoding|connection)$/i.test(k)) h[k] = v;
      }
      cb({ requestHeaders: details.requestHeaders });
      finish(h);
    });
    setTimeout(() => finish(null), timeoutMs);
    win.loadURL(`${CONSOLE}/spending/cost`).catch(() => finish(null));
  });
}

/** 화면에서 잡은 머리글 중 비용 주소에 필요한 것만 (origin·sec-*·user-agent 등은 빼고) */
function pickCostHeaders(h, orgId) {
  const out = {};
  for (const [k, v] of Object.entries(h || {})) if (/^(anthropic-|x-organization-uuid$)/i.test(k)) out[k.toLowerCase()] = v;
  out['x-organization-uuid'] = orgId;
  if (!out['anthropic-version']) out['anthropic-version'] = '2023-06-01';
  return out;
}

/**
 * ③ 콘솔 API 사용량.
 * @returns {{state:'ok', monthCents, monthResetsAt, balanceCents, cycleCents, cycle}} | {state:'login'} | {state:'none'}
 */
async function fetchConsole(deps, partition, cycle, cache) {
  const ses = deps.session.fromPartition(partition);
  let orgs;
  try {
    orgs = await getJson(ses, `${CONSOLE}/api/organizations`);
  } catch (e) {
    return e.code === 'AUTH' ? { state: 'login' } : { state: 'error', error: e.message };
  }
  const apiOrg = (Array.isArray(orgs) ? orgs : []).find(o => Array.isArray(o.capabilities) && o.capabilities.includes('api'));
  if (!apiOrg) return { state: 'none' }; // 이 계정엔 API 조직이 없음
  const id = apiOrg.uuid;

  const [spend, credits, invoices] = await Promise.all([
    getJson(ses, `${CONSOLE}/api/organizations/${id}/current_spend`).catch(() => null),
    getJson(ses, `${CONSOLE}/api/organizations/${id}/prepaid/credits`).catch(() => null),
    getJson(ses, `${CONSOLE}/api/organizations/${id}/invoices`).catch(() => null),
  ]);
  const grant = activeCreditGrant(invoices, credits);

  // 기간별 비용(analytics/cost)
  //   12-11 확인(콘솔 화면에서 직접 시험): 로그인 쿠키 + 머리글 세 개면 된다 —
  //     x-organization-uuid(API 조직 id) · anthropic-version · anthropic-beta(analytics-usage-cost-…)
  //     (셋 중 하나라도 빠지면 400·401). 시각은 아무 때나 넣어도 되고, 콘솔이 '시' 단위로 잘라 셈.
  //   0.5.1까지는 숨은 창에서 화면의 머리글을 통째로 잡아 썼는데, 사용자 화면에서 '이번 주기'·'최근'이 계속 비어
  //   (잡은 머리글을 그대로 붙이면 실패한 것으로 봄 — 앱 안에서 직접 보지는 못함) → 정해진 머리글로 먼저 부르고,
  //   콘솔이 머리글을 바꿔 실패할 때만 화면에서 잡은 값 중 anthropic-*·x-organization-uuid만 골라 다시 부른다.
  const FIXED = { 'x-organization-uuid': id, 'anthropic-version': '2023-06-01', 'anthropic-beta': 'analytics-usage-cost-2026-08-24' };
  let costError = null;
  const costBetween = async (startMs, endMs, groupWs = false) => {
    const url = `${CONSOLE}/v1/organizations/analytics/cost?starting_at=${encodeURIComponent(new Date(startMs).toISOString())}`
      + `&ending_at=${encodeURIComponent(new Date(endMs).toISOString())}&limit=5000`;
    const tryWith = async (h) => {
      try {
        const resp = await getJson(ses, url + (groupWs ? '&group_by%5B%5D=workspace_id' : ''), h);
        return { cents: sumCostCents(resp), byWs: groupWs ? costByWorkspace(resp) : null, refreshedAt: costRefreshedAt(resp) };
      }
      catch (e) { costError = String(e.message || e); return null; }
    };
    if (!cache.costHeaders) {
      const r = await tryWith(FIXED);
      if (r) return r;
      const caught = await captureCostHeaders(deps, partition);
      if (!caught) { costError = costError || T('콘솔 비용 표를 읽지 못함'); return null; }
      cache.costHeaders = pickCostHeaders(caught, id);
    }
    const r = await tryWith(cache.costHeaders);
    if (!r) cache.costHeaders = null;   // 다음 번엔 정해진 머리글부터 다시
    return r;
  };

  // 이번 구독 주기
  let cycleCents = null;
  let refreshedAt = null;
  if (cycle) {
    const r = await costBetween(cycle.start, Math.min(cycle.end, Date.now() + 86400000));
    if (r) { cycleCents = r.cents; refreshedAt = r.refreshedAt; }
  }
  // 콘솔에 '최근 N분 비용'을 묻던 것은 뺌 — 집계가 시 단위로 늦어 늘 $0이었음(12-15 01:24).
  //   최근 사용량은 허브가 '이번 달' 금액을 3분마다 읽어 늘어난 만큼으로 보임(src/usage-trend.js).
  const now = Date.now();

  // 워크스페이스별 이번 달(UTC 1일부터) — 12-13 14:3x 콘솔 비용 화면에서 확인: 같은 주소에 group_by[]=workspace_id,
  //   줄마다 group.workspace_id(기본 워크스페이스는 null). 이름은 /api/console/organizations/{id}/workspaces (기본 것은 목록에 없음)
  //   워크스페이스가 기본 하나뿐이면 나눌 것이 없어 projects는 빈 목록.
  let projects = [];
  try {
    const d = new Date(now);
    const byMonth = await costBetween(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1), now + 60000, true);
    if (byMonth && byMonth.byWs && byMonth.byWs.size) {
      const list = await getJson(ses, `${CONSOLE}/api/console/organizations/${id}/workspaces`).catch(() => []);
      const names = new Map((Array.isArray(list) ? list : []).map((w) => [String(w.id || w.uuid || ''), String(w.name || w.display_name || '')]));
      projects = [...byMonth.byWs.entries()].map(([ws, cents]) => ({
        id: ws || 'default', name: ws ? (names.get(ws) || T('워크스페이스 {0}', [String(ws).slice(-6)])) : 'Default', monthCents: Math.round(cents),
      })).sort((a, b) => b.monthCents - a.monthCents);
      if (projects.length === 1 && projects[0].id === 'default') projects = [];
    }
  } catch { /* 나눠 보기 없이 */ }

  return {
    state: 'ok',
    kind: 'claude',
    projects,        // 워크스페이스별 이번 달 [{ id, name, monthCents }] — 칸 메뉴 'API 프로젝트 고르기'에서 고른 것만 줄로 보임
    monthCents: Number.isFinite(Number(spend?.amount)) ? Number(spend.amount) : null,
    monthResetsAt: t(spend?.resets_at),
    balanceCents: Number.isFinite(Number(credits?.amount)) ? Number(credits.amount) : null,
    cycleCents,
    cycle,
    grant,           // 지금 쓰는 크레딧(구독에 딸린 API 크레딧 등) { cents, usedCents, start, end, name } — 없으면 null (12-15 13:37)
    refreshedAt,     // 콘솔 비용 집계가 반영된 시각
    costError: cycleCents == null ? costError : null,   // 못 읽었을 때 까닭(마우스 올림 설명용)
  };
}

module.exports = {
  costByWorkspace,
  parseChats, parseCodeSessions, mergeSessions, parseSubscription, cycleRange, activeCreditGrant, sumCostCents, costRefreshedAt, pickCostHeaders,
  fetchSessions, fetchSubscription, fetchConsole,
};
