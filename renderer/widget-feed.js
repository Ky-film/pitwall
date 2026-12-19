'use strict';
/**
 * renderer/widget-feed.js — 위젯 '채널과 알림'의 판단 (순수 함수 · 브라우저와 node 둘 다에서 돈다)
 *
 * ▣ 쓰는 곳
 *   - main(src/feed-watch.js): 상태가 올 때마다 detect()로 사건을 찾아 위젯·바탕 화면 알림으로 보냄,
 *                              pickUrgent()·moodOf()로 '가장 급한 계정'과 캐릭터 표정을 정해 상태에 붙임
 *   - 위젯 화면(widget.js): main이 붙여 준 값이 없을 때(시험 화면) 같은 함수로 계산
 *   - test/feed.test.js
 *   시각은 늘 인자(now)로 받는다 — Date.now()를 직접 부르지 않아서 시험에서 시간을 마음대로 돌릴 수 있다.
 *
 * ▣ 기록(memo) — detect()가 고쳐 쓰는 JSON 한 덩이(main이 파일로 남김):
 *   win   { '계정:5h' : { resetsAt, fired:[50,60…], limited } }  리셋 창마다 이미 낸 문턱 · 한도였는지
 *   hist  { '계정:5h' : [[시각, %], …] }                         최근 30분 사용률(바닥 시각 추정용)
 *   run   { 세션id : { since, acc, title, kind, stuck } }        작업 중인 세션과 처음 본 시각
 *   auth  { 계정 : 시각 }  로그인 풀림을 이미 알렸는지 · err { 계정 : 첫 실패 시각 } · stale { 계정 : 시각 }
 *   waste { 계정 : 그 5시간 창의 resetsAt }                      '지금 쓰면 이득'을 이 창에 이미 냈는지
 *   recent [[시각, 'reply'|'start'], …]                           최근 60분 답·새 작업(작업 현황 화면)
 *
 * ▣ 사건 규칙은 아래 STEPS·LEVELS·상수와 detect() 안 주석에 — 표로는 보고서에.
 *
 * 실리는 곳: widget.html <script> 14개 가운데 3째(앞 higgs-calc.js · 뒤 widget-screens.js)
 *   node에서도 require함: src/feed-watch.js · src/mcp-tools.js · test/feed.test.js · test/guard.test.js
 * 전역으로 내놓는 이름: WidgetFeed(브라우저 — globalThis에) / node에서는 module.exports
 * 조심할 것: 시각은 늘 인자(now)로 — Date.now()를 직접 부르지 말 것(시험이 시간을 돌림). main과 화면이 같은 파일을 쓴다.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.WidgetFeed = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const T = typeof globalThis.T === 'function' ? globalThis.T : require('./i18n').T;   // 화면 글 언어 — 화면은 i18n.js가 먼저, node(main · 시험)는 직접 읽음
  const MIN = 60 * 1000;
  const INFO_STEPS = [50, 60, 70];          // 조용한 알림
  const WARN_STEPS = [80, 90, 95];          // 임박
  const ALL_STEPS = [...INFO_STEPS, ...WARN_STEPS, 100];
  const HIST_MS = 30 * MIN;                 // 바닥 시각 추정에 쓰는 기록 길이
  const MIN_SPAN = 3 * MIN;                 // 기록이 이만큼은 쌓여야 추정
  const SAME_WINDOW_MS = 2 * 60 * MIN;      // 리셋 시각이 이만큼 안에서 흔들리면 같은 창
  const STUCK_MS = 25 * MIN;                // 한 세션이 이만큼 넘게 작업 중이면 stuck
  const WASTE_LEFT = 60 * MIN;              // 5시간 창이 이만큼 안 남았는데
  const WASTE_EARLY = 120 * MIN;            //   그 전에 한 번 더: 이만큼 남았을 때도(12-16 03:55)
  const WASTE_BELOW = 40;                   //   이만큼 못 썼으면 idle-waste
  const RECENT_KEEP = 60 * MIN;

  /** 우선순위 — 숫자가 클수록 먼저. ms = 위젯 화면에 보여 줄 시간 */
  const LEVELS = {
    urgent: { prio: 3, ms: 9000, label: T('긴급') },
    caution: { prio: 2, ms: 9000, label: T('주의') },
    notice: { prio: 1, ms: 6000, label: T('알림') },
    info: { prio: 0, ms: 5000, label: T('정보') },
  };
  /** 바탕 화면(OS) 알림으로도 보낼 사건 */
  const OS_TYPES = ['usage-warn', 'limit', 'reset', 'login-lost', 'credits-low', 'renew-soon'];
  /** 설정 '제안 알림'으로 끌 수 있는 사건 */
  const SUGGEST_TYPES = ['stuck', 'idle-waste', 'stale'];

  // ─────────────────────────────────────────────────────────────
  // 상태 → 판단에 쓰는 가벼운 모양(snapshot). 숨긴 계정은 뺀다.
  // ─────────────────────────────────────────────────────────────
  const clampP = (v) => Math.max(0, Math.min(100, Math.round(Number(v) || 0)));
  function winOf(c) {
    if (!c) return null;
    if (c.state === 'ok') return { p: clampP(c.percent), resetsAt: Number(c.resetsAt) || null, idle: false };
    if (c.state === 'idle') return { p: 0, resetsAt: null, idle: true };   // 5시간 창 시작 전
    return null;
  }
  function snapshot(state) {
    const s = state || {};
    const accounts = (s.accounts || []).filter((a) => a && !a.hidden).map((a) => ({
      id: String(a.id),
      name: String(a.name || T('계정')),
      status: a.status || 'loading',
      fetchedAt: Number(a.fetchedAt) || null,
      five: winOf(a.usage && a.usage.session),
      week: winOf(a.usage && a.usage.weekly),
      // Higgsfield: 남은 월간 크레딧(숫자) — '크레딧 적음' 알림에 씀(12-15 20:33)
      credits: a.service === 'higgsfield' && a.usage && a.usage.session && Number.isFinite(a.usage.session.left)
        ? { left: a.usage.session.left, total: Number(a.usage.session.total) || 0, renewAt: Number(a.usage.session.renewAt) || null }
        : null,
      sessions: Array.isArray(a.sessions)
        ? a.sessions.filter((x) => x && x.id).map((x) => ({ id: String(x.id), kind: x.kind || 'chat', title: String(x.title || T('(제목 없음)')), state: x.state || 'stopped', at: Number(x.at) || null }))
        : null,   // null = 아직 못 읽음(답 감지를 건너뜀)
    }));
    return { accounts, intervalSec: Number(s.settings && s.settings.intervalSec) || 180, lastPollAt: Number(s.lastPollAt) || null,
      lowCredits: Number(s.settings && s.settings.higgsLowCredits) || 200,   // '크레딧 적음' 기준(설정 › 알림)
      renewDays: s.settings && s.settings.higgsRenewDays != null ? Number(s.settings.higgsRenewDays) : 3 };   // '갱신 며칠 전' 알림(0 = 끔)
  }

  const KINDS = [['5h', 'five', T('5시간')], ['wk', 'week', T('주간')]];
  const maxP = (a) => Math.max(a.five ? a.five.p : -1, a.week ? a.week.p : -1);
  const isLimited = (a) => !!((a.five && a.five.p >= 100) || (a.week && a.week.p >= 100));
  const hasUsage = (a) => !!(a.five || a.week);
  /** 쓸 수 있는 계정: 로그인돼 있고 · 숫자가 있고 · 한도가 아님 */
  const usable = (a) => a.status !== 'auth' && hasUsage(a) && !isLimited(a);
  const runningOf = (a) => (a.sessions || []).filter((x) => x.state === 'running').length;
  const unreadOf = (a) => (a.sessions || []).filter((x) => x.state === 'unread').length;

  function newMemo() {
    return { v: 1, win: {}, hist: {}, run: {}, auth: {}, err: {}, stale: {}, waste: {}, wasteEarly: {}, low: {}, renew: {}, recent: [] };   // low: 크레딧 적음을 알린 시각(계정마다) · renew: 갱신 알림을 낸 갱신일(계정마다)
  }
  /** 파일에서 읽은 기록이 깨졌어도 쓸 수 있게 */
  function fixMemo(m) {
    const n = newMemo();
    if (!m || typeof m !== 'object') return n;
    for (const k of Object.keys(n)) if (m[k] && typeof m[k] === typeof n[k] && Array.isArray(m[k]) === Array.isArray(n[k])) n[k] = m[k];
    // 안쪽 모양도 봄 — 틀린 원소는 버림(detect가 [t, k]·{ fired: [] } 꼴을 믿고 풀어 쓰므로) — 12-12 제미나이 검수 4번
    const num = (v) => typeof v === 'number' && Number.isFinite(v);
    const obj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
    n.recent = n.recent.filter((x) => Array.isArray(x) && num(x[0]) && typeof x[1] === 'string');
    for (const [k, v] of Object.entries(n.win)) {
      if (!obj(v) || !Array.isArray(v.fired) || !(v.resetsAt === null || num(v.resetsAt))) delete n.win[k];
    }
    for (const [k, v] of Object.entries(n.hist)) {
      if (!Array.isArray(v)) { delete n.hist[k]; continue; }
      n.hist[k] = v.filter((x) => Array.isArray(x) && num(x[0]) && num(x[1]));
    }
    for (const [k, v] of Object.entries(n.run)) if (!obj(v) || !num(v.since)) delete n.run[k];
    for (const key of ['auth', 'err', 'stale', 'waste', 'wasteEarly', 'low']) {
      if (!obj(n[key])) n[key] = {};   // 옛 판이 남긴 기억에는 없는 칸(wasteEarly)
      for (const [k, v] of Object.entries(n[key])) if (v !== null && typeof v === 'object') delete n[key][k];
    }
    return n;
  }

  // ─────────────────────────────────────────────────────────────
  // 바닥 시각 추정 — 최근 30분 기록의 처음과 끝으로 속도를 재서 100%에 닿는 시각
  // ─────────────────────────────────────────────────────────────
  function estimate(points, resetsAt) {
    if (!points || points.length < 2) return null;
    const [t0, p0] = points[0];
    const [t1, p1] = points[points.length - 1];
    const span = t1 - t0;
    if (span < MIN_SPAN || p1 >= 100) return null;
    const rate = (p1 - p0) / span;                 // %/ms
    if (!(rate > 0)) return null;
    const at = Math.round(t1 + (100 - p1) / rate);
    return { at, perHour: Math.round(rate * 60 * MIN * 10) / 10, beforeReset: !resetsAt || at < resetsAt };
  }

  /** 계정마다 '리셋 전에 바닥날' 것만 { 계정: { kind, at } } (둘 다면 이른 쪽) */
  function exhaustMap(snap, memo) {
    const out = {};
    for (const a of snap.accounts) {
      if (a.status === 'auth') continue;
      for (const [kind, field] of KINDS) {
        const w = a[field];
        if (!w || w.p >= 100) continue;
        const e = estimate(memo.hist[`${a.id}:${kind}`], w.resetsAt);
        if (e && e.beforeReset && (!out[a.id] || e.at < out[a.id].at)) out[a.id] = { kind, at: e.at, perHour: e.perHour };
      }
    }
    return out;
  }

  // ─────────────────────────────────────────────────────────────
  // 가장 급한 계정 (표정·★)
  //   ① 지금 속도면 리셋 전에 바닥날 계정(바닥 시각 빠른 순)
  //   ② 없으면 5시간·주간 중 큰 값이 높은 순(같으면 작업 중 먼저)
  //   ③ 이미 한도인 계정은 뺌(모두 한도면 reason 'limit')  ④ 로그인 필요 계정 뺌
  //   pinId(설정 '늘 이 계정 기준')가 있으면 그 계정
  // ─────────────────────────────────────────────────────────────
  function pickUrgent(snap, memo, now, pinId) {
    const accs = snap.accounts;
    if (pinId) {
      const a = accs.find((x) => x.id === String(pinId));
      if (a) return { id: a.id, reason: 'pinned' };
    }
    const cands = accs.filter(usable);
    if (!cands.length) {
      if (accs.length && accs.every((a) => a.status === 'auth')) return { id: null, reason: 'login' };
      if (accs.some(isLimited)) return { id: null, reason: 'limit' };
      return { id: null, reason: 'none' };
    }
    const ex = exhaustMap(snap, memo || newMemo());
    const soon = cands.filter((a) => ex[a.id]).sort((a, b) => ex[a.id].at - ex[b.id].at);
    if (soon.length) return { id: soon[0].id, reason: 'exhaust', exhaustAt: ex[soon[0].id].at, kind: ex[soon[0].id].kind };
    const order = cands.map((a, i) => ({ a, i }))
      .sort((x, y) => (maxP(y.a) - maxP(x.a)) || (runningOf(y.a) - runningOf(x.a)) || (x.i - y.i));
    return { id: order[0].a.id, reason: 'usage' };
  }

  /**
   * 캐릭터 기본 표정(상황) — 12-12 07:2x 고른 표:
   *   모두 로그인 필요 → login(무표정) · 쓸 수 있는 계정이 없음 → limit(지침)
   *   일하는 중(작업 중인 세션이 있음): 그 계정이 80% 넘거나 30분 안에 바닥 → warn(땀), 아니면 focus(집중)
   *   쉬는 중: 10분 넘게 답·새 작업이 없으면 sleepy(졸림), 아니면 normal(웃음)
   *   (답이 옴·50~70%·충전·임박 같은 '사건' 표정은 화면 쪽이 몇 초 덮어씀 — widget-character.js)
   * @param memo  최근 활동(memo.recent: [시각, 'reply'|'start'])과 켠 시각(memo.since) — 없으면 졸림을 따지지 않음
   */
  function moodOf(snap, urgent, now = Date.now(), memo = null) {
    const accs = snap.accounts;
    if (!accs.length) return 'normal';
    if (accs.every((a) => a.status === 'auth')) return 'login';
    const withNumbers = accs.filter(hasUsage);
    if (withNumbers.length && !accs.some(usable)) return 'limit';
    const working = accs.filter((a) => usable(a) && runningOf(a) > 0);
    if (working.length) {
      const hot = working.some((a) => maxP(a) >= 80);
      const soon = urgent && urgent.reason === 'exhaust' && urgent.exhaustAt && urgent.exhaustAt - now <= 30 * MIN && working.some((a) => a.id === urgent.id);
      return hot || soon ? 'warn' : 'focus';
    }
    if (memo) {
      const last = Math.max(Number(memo.since) || 0, ...((memo.recent || []).map(([t]) => t)));
      if (last && now - last >= 10 * MIN) return 'sleepy';
    }
    return 'normal';
  }

  /** 옮겨 쓸 계정 추천 = 이 계정 말고 쓸 수 있는 계정 중 사용률 가장 낮은 것 */
  function suggestFor(snap, exceptId) {
    let best = null;
    for (const a of snap.accounts) {
      if (a.id === exceptId || !usable(a)) continue;
      if (!best || maxP(a) < maxP(best)) best = a;
    }
    return best ? { id: best.id, name: best.name, p: Math.max(0, maxP(best)) } : null;
  }

  /** 최근 n분 동안의 답·새 작업 수 */
  function recentCounts(memo, now, ms = 10 * MIN) {
    let replies = 0, starts = 0;
    for (const [t, k] of (memo && memo.recent) || []) {
      if (now - t > ms) continue;
      if (k === 'reply') replies++; else if (k === 'start') starts++;
    }
    return { replies, starts, minutes: Math.round(ms / MIN) };
  }

  /** 같은 리셋 창인가: 옛 창이 이미 지났으면 아님, 리셋 시각이 2시간 안에서 흔들리면 같음 */
  function sameWindow(old, w, now) {
    if (!old) return false;
    if (old.resetsAt && now >= old.resetsAt) return false;
    if (old.resetsAt && w.resetsAt) return Math.abs(old.resetsAt - w.resetsAt) < SAME_WINDOW_MS;
    return true;
  }

  function makeEvent(type, level, now, fields) {
    const L = LEVELS[level];
    return { type, level, prio: L.prio, ms: L.ms, at: now, ...fields };
  }

  // ─────────────────────────────────────────────────────────────
  // 사건 찾기
  //   prev: 지난 snapshot(없으면 첫 판 = 기준만 잡고 사건은 내지 않음)
  //   next: 이번 snapshot (시간만 흐른 확인이면 prev와 같은 것)
  //   opts.suggest === false 이면 stuck·idle-waste·stale 은 기록만 하고 내지 않음
  //   돌려줌: { events: [...], memo } — memo는 고쳐 쓴 같은 덩이
  // ─────────────────────────────────────────────────────────────
  function detect(prev, next, now, memoIn, opts = {}) {
    const memo = fixMemo(memoIn);
    const events = [];
    const baseline = !prev;
    const suggest = opts.suggest !== false;
    const prevById = new Map((prev ? prev.accounts : []).map((a) => [a.id, a]));
    const iv = (next.intervalSec || 180) * 1000;
    const push = (e) => { if (!baseline) events.push(e); };
    const pushSuggest = (e) => { if (suggest) push(e); };
    const othersRunning = (exceptSid) => next.accounts.reduce((n, a) => n + (a.sessions || []).filter((x) => x.state === 'running' && x.id !== exceptSid).length, 0);

    // 기록 정리(오래된 것 버리기)
    memo.recent = memo.recent.filter(([t]) => now - t <= RECENT_KEEP);

    for (const a of next.accounts) {
      const pa = prevById.get(a.id);
      const base = { acc: a.id, name: a.name };

      // ── 로그인 풀림: 잘 읽히던(ok·error) 계정이 로그인 필요로 ──
      if (a.status === 'auth') {
        if (!memo.auth[a.id]) {
          memo.auth[a.id] = now;
          if (pa && (pa.status === 'ok' || pa.status === 'error')) push(makeEvent('login-lost', 'caution', now, { ...base, id: `login:${a.id}:${now}` }));
        }
      } else if (a.status === 'ok') delete memo.auth[a.id];

      // ── 갱신 실패가 오래감: 마지막 성공(없으면 첫 실패)부터 주기×2 넘게 ──
      if (a.status === 'error') {
        if (!memo.err[a.id]) memo.err[a.id] = now;
        const since = a.fetchedAt || memo.err[a.id];
        if (now - since > 2 * iv && !memo.stale[a.id]) {
          memo.stale[a.id] = now;
          pushSuggest(makeEvent('stale', 'caution', now, { ...base, id: `stale:${a.id}:${now}`, since }));
        }
      } else if (a.status === 'ok') { delete memo.err[a.id]; delete memo.stale[a.id]; }

      // ── 크레딧 적음(Higgsfield, 12-15 20:33) ──
      //   남은 크레딧이 기준 이하로 내려가면 한 번. 기준 위로 다시 채워지면 풀려서 다음에 또 알림. 켤 때 이미 적으면 알리지 않음(첫 판은 기준만 잡음)
      if (a.credits) {
        const lim = Number(next.lowCredits) || 200;
        if (a.credits.left <= lim) {
          if (!memo.low[a.id]) {
            memo.low[a.id] = now;
            push(makeEvent('credits-low', 'caution', now, { ...base, id: `low:${a.id}:${now}`, left: a.credits.left, total: a.credits.total, limit: lim }));
          }
        } else delete memo.low[a.id];
        // ── 요금제 갱신 며칠 전(12-15 21:44) ──
        //   갱신일까지 설정한 날 수 안으로 들어오면 그 갱신일에 한 번. 켠 직후 첫 판은 조용히 넘기고 다음 판에 알림(다른 알림과 같게)
        const days = Number(next.renewDays);
        if (!memo.renew) memo.renew = {};
        if (days > 0 && a.credits.renewAt && a.credits.renewAt > now && a.credits.renewAt - now <= days * 86400000 && memo.renew[a.id] !== a.credits.renewAt && !baseline) {
          memo.renew[a.id] = a.credits.renewAt;
          push(makeEvent('renew-soon', 'notice', now, { ...base, id: `renew:${a.id}:${a.credits.renewAt}`, renewAt: a.credits.renewAt, left: a.credits.left, total: a.credits.total }));
        }
      }

      // ── 사용률: 5시간·주간 따로 ──
      for (const [kind, field, label] of KINDS) {
        const w = a[field];
        const key = `${a.id}:${kind}`;
        if (!w) continue;
        const old = memo.win[key];
        const same = sameWindow(old, w, now);

        // 리셋: 한도였던 창이 지났거나(시각) 숫자가 100 밑으로 내려옴
        if (old && old.limited && (!same || w.p < 100)) {
          push(makeEvent('reset', 'notice', now, {
            ...base, id: `reset:${key}:${old.resetsAt || now}`, kind, label,
            p: w.resetsAt && w.resetsAt <= now ? 0 : w.p, nextResetsAt: w.resetsAt && w.resetsAt > now ? w.resetsAt : null,
          }));
          old.limited = false;
        }

        // 리셋 시각이 이미 지난 숫자는 낡은 값 → 문턱을 보지 않고 새 창을 기다림
        if (w.resetsAt && w.resetsAt <= now) {
          memo.win[key] = { resetsAt: null, fired: [], limited: false };
          delete memo.hist[key];
          continue;
        }
        const m = same ? old : (memo.win[key] = { resetsAt: w.resetsAt, fired: [], limited: false });
        if (w.resetsAt) m.resetsAt = w.resetsAt;

        // 바닥 시각 추정용 기록(읽은 시각 기준 · 같은 읽기는 한 번만 · 내려가면 새로)
        const t = a.fetchedAt || now;
        let h = (memo.hist[key] || []).filter(([ht]) => now - ht <= HIST_MS);
        if (!same || (h.length && w.p < h[h.length - 1][1])) h = [];
        if (!h.length || h[h.length - 1][0] !== t) h.push([t, w.p]);
        memo.hist[key] = h;

        // 문턱: 이 창에서 아직 안 낸 것 중 넘은 것 → 가장 높은 하나만 사건으로(나머지는 낸 것으로 침)
        const crossed = ALL_STEPS.filter((s) => w.p >= s && !m.fired.includes(s));
        if (w.p >= 100) m.limited = true;
        if (!crossed.length) continue;
        m.fired.push(...crossed);
        const step = Math.max(...crossed);
        const f = { ...base, id: `usage:${key}:${m.resetsAt || 0}:${step}`, kind, label, p: w.p, step, resetsAt: w.resetsAt };
        if (step >= 100) {
          push(makeEvent('limit', 'urgent', now, { ...f, suggest: suggestFor(next, a.id) }));
        } else if (step >= 80) {
          const e = estimate(memo.hist[key], w.resetsAt);
          push(makeEvent('usage-warn', step >= 90 ? 'urgent' : 'caution', now, {
            ...f, exhaustAt: e ? e.at : null, beforeReset: e ? e.beforeReset : null,
            nextStep: WARN_STEPS.find((s) => s > step) || 100, suggest: suggestFor(next, a.id),
          }));
        } else {
          push(makeEvent('usage-info', 'info', now, { ...f, nextStep: ALL_STEPS.find((s) => s > step) }));
        }
      }

      // ── 지금 쓰면 이득: 5시간 창이 얼마 안 남았는데 40% 미만 — 창마다 두 번까지: 120분 남았을 때 한 번, 60분 남았을 때 한 번 ──
      //   60분 안쪽에서 처음 본 창(허브를 늦게 켬)은 60분 것 하나만 냄(120분 것을 뒤늦게 겹쳐 내지 않음)
      const five = a.five;
      if (a.status === 'ok' && five && !five.idle && five.resetsAt && five.p < WASTE_BELOW) {
        const left = five.resetsAt - now;
        if (!memo.wasteEarly) memo.wasteEarly = {};
        const told = (m) => m[a.id] && Math.abs(m[a.id] - five.resetsAt) < SAME_WINDOW_MS;   // 이 창에 이미 냈나
        const fire = (stage) => pushSuggest(makeEvent('idle-waste', 'info', now, {
          ...base, id: `waste:${a.id}:${five.resetsAt}${stage === 60 ? '' : `:${stage}`}`, kind: '5h', label: T('5시간'), p: five.p, resetsAt: five.resetsAt,
        }));
        if (left > 0 && left <= WASTE_LEFT) {
          if (!told(memo.waste)) { memo.waste[a.id] = five.resetsAt; memo.wasteEarly[a.id] = five.resetsAt; fire(60); }
        } else if (left > 0 && left <= WASTE_EARLY) {
          if (!told(memo.wasteEarly)) { memo.wasteEarly[a.id] = five.resetsAt; fire(120); }
        }
      }

      // ── 세션: 작업 중 → 끝 = 답변 도착 · 오래 작업 중 = stuck ──
      if (!a.sessions) continue;
      const seen = new Set();
      for (const s of a.sessions) {
        seen.add(s.id);
        const r = memo.run[s.id];
        if (s.state === 'running') {
          if (!r) {
            memo.run[s.id] = { since: now, acc: a.id, title: s.title, kind: s.kind, stuck: false };
            if (!baseline) memo.recent.push([now, 'start']);
          } else {
            r.title = s.title;
            if (!r.stuck && now - r.since > STUCK_MS) {
              r.stuck = true;
              pushSuggest(makeEvent('stuck', 'info', now, { ...base, id: `stuck:${s.id}:${r.since}`, session: { id: s.id, title: s.title, kind: s.kind }, took: now - r.since }));
            }
          }
        } else if (r) {
          delete memo.run[s.id];
          if (!baseline) memo.recent.push([now, 'reply']);
          push(makeEvent('reply', 'notice', now, {
            ...base, id: `reply:${s.id}:${now}`, session: { id: s.id, title: s.title, kind: s.kind },
            took: now - r.since, others: othersRunning(s.id), unread: s.state === 'unread',
          }));
        }
      }
      // 목록에서 사라진 작업 중 세션(보관 등)은 조용히 잊음
      for (const [sid, r] of Object.entries(memo.run)) if (r.acc === a.id && !seen.has(sid)) delete memo.run[sid];
    }

    // 없어진 계정의 기록 정리
    const ids = new Set(next.accounts.map((a) => a.id));
    for (const key of Object.keys(memo.win)) if (!ids.has(key.split(':')[0])) { delete memo.win[key]; delete memo.hist[key]; }
    for (const [sid, r] of Object.entries(memo.run)) if (!ids.has(r.acc)) delete memo.run[sid];

    events.sort((x, y) => y.prio - x.prio);
    return { events, memo };
  }

  // ─────────────────────────────────────────────────────────────
  // 글자 (바탕 화면 알림·화면 둘 다)
  // ─────────────────────────────────────────────────────────────
  /** 걸린·남은 시간 → "2분 40초" / "38분" / "1시간 41분" / "2일 3시간" */
  function dur(ms) {
    const s = Math.max(0, Math.round(ms / 1000));
    if (s < 60) return T('{0}초', [s]);
    const m = Math.floor(s / 60);
    if (m < 10 && s % 60) return T('{0}분 {1}초', [m, s % 60]);
    if (m < 60) return T('{0}분', [m]);
    const h = Math.floor(m / 60);
    if (h < 24) return m % 60 ? T('{0}시간 {1}분', [h, m % 60]) : T('{0}시간', [h]);
    return T('{0}일 {1}시간', [Math.floor(h / 24), h % 24]);
  }

  /** 사건 → { title, body } (바탕 화면 알림용 짧은 글) */
  function eventText(ev, now) {
    const left = (t) => (t ? dur(t - now) : '');
    switch (ev.type) {
      case 'reply': if (ev.session && ev.session.kind === 'higgsfield') return { title: T('{0} · 생성 끝', [ev.name]), body: T('\'{0}\' · {1} 걸림', [ev.session.title, dur(ev.took)]) };   // Higgsfield 생성물(만드는 중 → 끝)
        return { title: T('{0} · 새 답변', [ev.name]), body: T('\'{0}\' · {1} 걸림', [ev.session && ev.session.title, dur(ev.took)]) };
      case 'usage-info': return { title: T('{0} · {1} {2}% 넘음', [ev.name, ev.label, ev.step]), body: ev.resetsAt ? T('리셋까지 {0}', [left(ev.resetsAt)]) : '' };
      case 'usage-warn': return {
        title: T('{0} · {1} 한도 임박 · {2}%', [ev.name, ev.label, ev.p]),
        body: [
          ev.exhaustAt && ev.beforeReset ? T('이 속도면 {0} 뒤 소진', [left(ev.exhaustAt)]) : '',
          ev.resetsAt ? T('리셋까지 {0}', [left(ev.resetsAt)]) : '',
          ev.suggest ? T('다른 계정 추천: {0} ({1}% 사용)', [ev.suggest.name, ev.suggest.p]) : '',
        ].filter(Boolean).join(' · '),
      };
      case 'limit': return {
        title: T('{0} · {1} 한도 소진', [ev.name, ev.label]),
        body: [ev.resetsAt ? T('{0} 뒤 다시 쓸 수 있어요', [left(ev.resetsAt)]) : '', ev.suggest ? T('지금 쓸 수 있는 계정: {0} ({1}% 사용)', [ev.suggest.name, ev.suggest.p]) : T('쓸 수 있는 다른 계정이 없어요')].filter(Boolean).join(' · '),
      };
      case 'reset': return { title: T('{0} · 다시 쓸 수 있어요', [ev.name]), body: T('{0} 한도가 리셋됐어요', [ev.label]) };
      case 'login-lost': return { title: T('{0} · 로그인 필요', [ev.name]), body: T('허브에서 다시 로그인하세요') };
      case 'renew-soon': return {
        title: T('{0} · 요금제 갱신 임박', [ev.name]),
        body: T('{0}일 뒤 갱신 · 남은 크레딧 {1} (이월 안 됨)', [Math.max(1, Math.ceil((ev.renewAt - now) / 86400000)), Number(ev.left).toLocaleString('en-US')]),
      };
      case 'credits-low': return { title: T('{0} · 크레딧 적음', [ev.name]), body: T('남은 크레딧 {0} · 기준 {1} 이하', [Number(ev.left).toLocaleString('en-US'), Number(ev.limit).toLocaleString('en-US')]) };
      case 'stale': return { title: T('{0} · 읽기 지연', [ev.name]), body: T('{0}째 사용량을 읽지 못했어요', [dur(now - ev.since)]) };
      case 'stuck': return { title: T('{0} · 오래 작업 중', [ev.name]), body: T('\'{0}\' {1}째', [ev.session && ev.session.title, dur(ev.took)]) };
      case 'idle-waste': return { title: T('{0} · 사용 권장', [ev.name]), body: T('5시간 한도 리셋까지 {0} 남았는데 {1}%만 썼어요', [left(ev.resetsAt), ev.p]) };
      default: return { title: ev.name || T('알림'), body: '' };
    }
  }

  return {
    LEVELS, OS_TYPES, SUGGEST_TYPES, INFO_STEPS, WARN_STEPS, STUCK_MS, HIST_MS,
    snapshot, newMemo, fixMemo, detect, estimate, exhaustMap, pickUrgent, moodOf, suggestFor, recentCounts,
    isLimited, usable, maxP, runningOf, unreadOf, dur, eventText,
  };
});
