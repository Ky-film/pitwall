'use strict';
/**
 * poller.js — 정해진 간격마다 모든 계정의 사용량을 읽고, 화면 상태를 만든다.
 *
 * ▣ 화면 상태(state)의 계정 하나:
 *   { id, name, plan, orgName, status, usage, error, fetchedAt }
 *     status: 'loading'(처음 읽는 중) | 'ok' | 'auth'(로그인 필요) | 'error'(그 밖의 실패)
 *     usage:  claude-api.parseUsage 결과 — 실패해도 마지막으로 읽은 값은 남겨 둔다(흐리게 표시)
 *
 * ▣ 읽는 때:
 *   - 정해진 간격(설정, 기본 60초)
 *   - 리셋 시각이 지나면 바로 한 번 더(0%로 돌아간 걸 기다리지 않고 보이게)
 *   - 새로고침 단추, 로그인 직후
 * ▣ 계정들은 동시에(병렬로) 읽고, 한 계정이 실패해도 다른 계정은 그대로 보인다.
 *
 * 누가 부르나: main.js(new Poller — 켤 때 한 번, 상태를 화면 · 위젯 · 폰으로 넘김).
 * 조심할 것: 서비스마다 읽는 길은 src/services/table.js serviceOf(account).fetch로 고른다(src/services.js 입구로)(여기서 서비스별 읽기를 짓지 않음). 실패해도 마지막 값은 남겨 흐리게 보인다.
 */

const { T } = require('../renderer/i18n');   // 화면 글 언어(한국어 · 영어) — renderer/i18n.js
const { fetchAccountUsage } = require('./claude-api');
const { serviceOf, SVC_API, refreshHiggsGens, higgsView, higgsMaking, higgsPending } = require('./services');
const { fetchSessions, fetchSubscription, fetchConsole, cycleRange, mergeSessions } = require('./extras');
const { readLocalSessions, assignLocal } = require('./local-sessions');
const { sessionHoursOf } = require('./store');   // 칸마다 세션 보일 시간(12-15)

// 덧붙이는 정보는 사용량보다 덜 자주 읽는다(서버·화면 부담 줄이기)
const SUB_EVERY_MS = 30 * 60 * 1000;   // 구독 결제일: 30분마다
const SVC_API_EVERY_MS = 10 * 60 * 1000;   // 다른 서비스의 API 사용량(화면을 띄워 읽음): 10분마다
const API_EVERY_MS = 3 * 60 * 1000;    // 콘솔 API 사용량: 3분마다 ('최근 N분' 칸이 생겨 5→3분)
// 세션 목록은 '지금 도는지'가 중요해서 따로 15초마다 읽는다(대화 목록·코드 세션 두 번 부르기라 가벼움).
// 사용자 확인 12-11: 1분 간격이면 답이 막 시작된 방이 늦게 '도는 중'으로 바뀌었음.
// 0.6.0 (12-11 20:50): 창이 보일 때 20초, 트레이로 숨겼을 때 2분 — 서버에 덜 자주 묻게
const SESSIONS_VISIBLE_MS = 20 * 1000;
const SESSIONS_HIDDEN_MS = 2 * 60 * 1000;

/**
 * 약속에 시간 제한 — ms 안에 안 끝나면 오류로. 한 계정의 읽기가 영영 안 끝나도 '읽는 중' 표시가 풀려
 *   다음 새로 읽기·세션 읽기가 건너뛰어지지 않게 함(12-12 검수)
 */
const POLL_LIMIT_MS = 90 * 1000;
/** Promise p에 시간 제한(ms)을 검 — 넘으면 '<what> 응답 없음 (N초)' 오류(code 'TIMEOUT')로 실패. 끝나면 타이머를 지움. 계정 · 세션 · API 읽기에서 씀 */
function withLimit(p, ms, what) {
  let timer;
  const limit = new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error(T('{0} 응답 없음 ({1}초)', [what, Math.round(ms / 1000)])), { code: 'TIMEOUT' })), ms); });
  return Promise.race([p, limit]).finally(() => clearTimeout(timer));
}

/** "someone@gmail.com's Organization" → "someone@gmail.com" */
function shortOrg(name) {
  return name ? String(name).replace(/['’]s Organization$/i, '') : '';
}

/** 계정 사용량 읽기 · 화면 상태 만들기 — start()로 돌고 stop()으로 멈춤 */
class Poller {
  /**
   * @param {object} opts
   *   deps       { session, BrowserWindow } (Electron)
   *   store      Store (계정 목록·설정)
   *   onUpdate   (state) => void   상태가 바뀔 때마다 부름 (화면·트레이·폰 보내기)
   */
  constructor({ deps, store, onUpdate }) {
    this.deps = deps;
    this.store = store;
    this.onUpdate = onUpdate;
    this.byId = new Map();    // id → 계정 화면 상태
    this.raw = new Map();     // id → 마지막 원본 응답 ('원본 보기'용)
    this.extra = new Map();   // id → { sessions, sub, subAt, api, apiAt, costHeaders } (덧붙이는 정보 · 메모리에만)
    this.timer = null;
    this.resetTimer = null;
    this.running = false;
    this.lastPollAt = null;
    this.visible = true;       // 창이 보이는지 — 세션 목록 읽는 간격을 정함
    this.lastSessionsAt = 0;
    this.local = null;         // 이 컴퓨터의 터미널 대화(Claude Code·Codex) — local-sessions.js
    this.remoteLocal = [];     // 다른 컴퓨터가 온라인 칸에 올린 터미널 대화(폰·웹 보내기를 켠 컴퓨터끼리)
  }

  /** 저장된 계정 순서대로 화면 상태 목록을 만든다. */
  state() {
    const accounts = this.store.accounts.map((a, i) => {
      const s = this.byId.get(a.id) || { status: 'loading', usage: null };
      // 칸 이름: 사용자가 정한 이름 → claude.ai 계정 이름 → 조직 이름(개인은 이메일) → '계정 N'
      const auto = s.accountName || shortOrg(s.orgName) || T('계정 {0}', [i + 1]);
      const x = this.extra.get(a.id) || {};
      return {
        ...s, id: a.id, name: a.name || auto, autoName: auto, customName: !!a.name,
        hidden: !!a.hidden,           // 숨긴 칸 (0.6.1) — 화면·폰/웹에 안 보이고 읽지도 않음
        service: a.service || 'claude',   // 서비스(12-12 22:46) — 칸 막대 이름·로그인 창이 따름
        gatewayUrl: a.service === 'openclaw' ? a.gatewayUrl || '' : undefined,   // OpenClaw 칸의 게이트웨이 주소(연결하기 창에 미리 채움)
        fresh: !a.everOk,                 // 이 컴퓨터에서 한 번도 읽힌 적 없는 칸(12-14) — '로그인'이 서비스부터 묻는다
        customPlanLabel: a.planLabel || null,
        // 방 이름: 사용자가 정한 이름이 있으면 그걸로 (원래 제목은 origTitle에 남김)
        orgId: x.orgId || null,
        sessions: x.sessions ? x.sessions.map(se => {
          const custom = se.id && this.store.sessionNames[se.id];
          return custom ? { ...se, title: custom, origTitle: se.title, customTitle: true } : se;
        }) : null,
        subscription: x.sub || null, api: x.api || null,
      };
    });
    // 터미널 대화(이 컴퓨터 + 다른 컴퓨터)를 맞는 칸의 세션 목록에 보탠다
    if (this.store.settings.localSessions !== false && (this.local || this.remoteLocal.length)) {
      const extra = assignLocal(accounts, this.local, this.remoteLocal);
      for (const a of accounts) {
        const add = extra.get(a.id);
        if (!add) continue;
        const named = add.map(se => { const c = this.store.sessionNames[se.id]; return c ? { ...se, title: c, origTitle: se.title, customTitle: true } : se; });
        a.sessions = mergeSessions(a.sessions || [], named);
      }
    }
    // 칸마다 세션 보일 시간으로 거름(12-15 12:07 계정별 설정) — 도는 중·새 답변은 늘 보임, OpenClaw 세션(최근 30일)은 그대로
    const now = Date.now();
    for (const a of accounts) {
      if (!Array.isArray(a.sessions)) continue;
      const since = now - sessionHoursOf(this.store.settings, a.id) * 3600000;
      a.sessions = a.sessions.filter((se) => se.kind === 'openclaw' || se.kind === 'higgsfield' || se.state === 'running' || se.state === 'unread' || !se.at || se.at >= since);
    }
    return { accounts, lastPollAt: this.lastPollAt, settings: this.store.settings };
  }

  /** 처음 한 번 모두 읽고 간격 타이머 · 세션 목록 타이머를 건다 */
  start() {
    this.pollAll();
    this._schedule();
    // 5초마다 보고, 창이 보이는지에 따라 정한 간격이 지났을 때만 세션 목록을 읽는다
    this.sessionTimer = setInterval(() => {
      const every = this.visible ? SESSIONS_VISIBLE_MS : SESSIONS_HIDDEN_MS;
      if (Date.now() - (this.lastSessionsAt || 0) >= every) this.pollSessions();
    }, 5000);
  }

  /** 창이 보이는지(src/main/hub-window.js updateVisibility가 알려 줌). 숨겼다가 다시 보이면 세션 목록을 바로 한 번 */
  setVisible(v) {
    const was = this.visible;
    this.visible = !!v;
    if (this.visible && !was) this.pollSessions();
  }

  /** 숨기지 않은 칸 가운데 가장 긴 세션 보일 시간 — 이 컴퓨터·다른 컴퓨터의 터미널 대화를 한 번에 읽을 때 씀 */
  maxSessionHours() {
    return Math.max(sessionHoursOf(this.store.settings, null), ...this.store.accounts.filter((a) => !a.hidden).map((a) => sessionHoursOf(this.store.settings, a.id)));
  }

  /** 이 컴퓨터의 터미널 대화 다시 읽기 — 바뀌었으면 true (제목·시각만 읽음) */
  async pollLocal() {
    if (this.store.settings.localSessions === false) { const had = !!this.local; this.local = null; return had; }
    try {
      // 칸마다 보일 시간이 다를 수 있어(12-15) 가장 긴 시간으로 읽고, 칸마다 state()에서 다시 거름
      const v = await readLocalSessions({ hours: this.maxSessionHours() });
      const same = JSON.stringify(v) === JSON.stringify(this.local);
      this.local = v;
      return !same;
    } catch { return false; }
  }

  /** 다른 컴퓨터의 터미널 대화(src/main/background.js가 온라인 칸에서 읽어 넣어 줌) — 바뀌었으면 true */
  setRemoteLocal(list) {
    const next = Array.isArray(list) ? list : [];
    if (JSON.stringify(next) === JSON.stringify(this.remoteLocal)) return false;
    this.remoteLocal = next;
    return true;
  }

  /** 세션 목록만 빠르게 다시 읽기 (사용량을 다 읽은 계정만 — orgId가 있어야 함) */
  async pollSessions() {
    if (this.running || this.sessionsRunning) return;
    this.sessionsRunning = true;
    this.lastSessionsAt = Date.now();
    try {
      let changed = await this.pollLocal();
      await Promise.all(this.store.accounts.filter(a => !a.hidden && this.store.settings.acctOpts?.[a.id]?.autoOff !== true).map(async (a) => {   // 자동 새로고침을 끈 칸은 세션도 건너뜀
        const x = this.extra.get(a.id);
        if (!x || !x.orgId) return;
        const ses = this.deps.session.fromPartition(a.partition);
        try {
          const list = await withLimit(fetchSessions(ses, x.orgId, sessionHoursOf(this.store.settings, a.id), this.store.settings.unreadKeepDays), 45000, '세션 목록');
          if (JSON.stringify(list) !== JSON.stringify(x.sessions)) { x.sessions = list; changed = true; }
        } catch { /* 다음 번에 다시 */ }
      }));
      if (changed) this.onUpdate(this.state());
    } finally {
      this.sessionsRunning = false;
    }
  }

  /** 간격이 바뀌면 다시 맞춘다. */
  _schedule() {
    clearInterval(this.timer);
    this.timer = setInterval(() => this.pollAll(), this.store.settings.intervalSec * 1000);
  }

  /** 읽는 간격 설정이 바뀌었을 때 타이머를 다시 건다 */
  restartSchedule() { this._schedule(); }

  /** 모든 계정 읽기. 이미 읽는 중이면 겹치지 않게 건너뛴다. */
  /**
   * manual: 사람이 '새로고침'을 누른 것 — 자동 새로고침을 끈 칸(설정 acctOpts[id].autoOff, 12-15 23:01)도 읽음.
   *   자동(때맞춰 도는 것)일 때는 끈 칸을 건너뜀. 다만 아직 한 번도 못 읽은 칸은 켤 때 한 번 읽음.
   */
  async pollAll({ manual = false } = {}) {
    if (this.running) return;
    this.running = true;
    try {
      // 처음 읽는 칸(아직 '읽는 중')은 끝나는 대로 바로 화면에 — 느린 칸(제미나이 숨은 창 30초)이 다른 칸까지 붙잡지 않게
      //   (12-13 10:17 — 모두 끝날 때까지 한꺼번에 기다렸음)
      const autoOff = (id) => this.store.settings.acctOpts?.[id]?.autoOff === true;
      const fresh = (id) => !this.byId.has(id) || this.byId.get(id).status === 'loading';
      await Promise.all(this.store.accounts.filter(a => !a.hidden && (manual || fresh(a.id) || !autoOff(a.id))).map(async (a) => {
        const first = !this.byId.has(a.id) || this.byId.get(a.id).status === 'loading';
        await this.pollOne(a.id, { silent: true });
        if (first) this.onUpdate(this.state());
      }));
      this.lastPollAt = Date.now();
      this._armResetTimer();
      this.onUpdate(this.state());
    } finally {
      this.running = false;
    }
  }

  /** 계정 하나 읽기. */
  async pollOne(id, { silent = false } = {}) {
    const account = this.store.accounts.find(a => a.id === id);
    if (!account) return;
    const prev = this.byId.get(id) || { usage: null };
    try {
      const svc = serviceOf(account);
      const r = await withLimit(svc.fetch ? svc.fetch(this.deps, account) : fetchAccountUsage(this.deps, account), POLL_LIMIT_MS, T('사용량'));
      if (!this.store.accounts.some(a => a.id === id)) return;   // 읽는 사이 계정을 지웠으면 결과를 버림(지운 계정의 상태가 되살아나지 않게)
      this.raw.set(id, r.raw);
      this.byId.set(id, {
        status: 'ok', plan: r.plan, planLabel: r.planLabel, tier: r.tier, orgName: r.orgName, accountName: r.accountName,
        usage: r.usage, error: null, errorCode: null, fetchedAt: Date.now(),
      });
      this.store.markEverOk?.(id);   // 한 번이라도 읽혔음 → 다음부터 '로그인'은 서비스를 묻지 않음(이미 표시돼 있으면 아무것도 안 함)
      // 다른 서비스(ChatGPT·안티그래비티)가 대화 목록을 주면 세션 칸에(없으면 세션 칸 없음)
      if (svc.fetch && Array.isArray(r.sessions)) { const x = this.extra.get(id) || {}; x.sessions = r.sessions; this.extra.set(id, x); }
      if (account.service === 'higgsfield') this._pollHiggsGens(id, account);   // 생성물(만드는 중·썸네일·프롬프트) — 숨은 창을 여러 번 여는 일이라 기다리지 않고 따로
      if (SVC_API[account.service]) this._pollSvcApi(id, account);   // API 사용량(OpenAI 플랫폼·AI 스튜디오) — 숨은 창이라 기다리지 않고 따로
      if (!svc.fetch) await withLimit(this._pollExtras(id, account, r.orgId), POLL_LIMIT_MS, '덧붙이는 정보').catch(() => {}); // 세션·구독·API는 Claude만 · 실패는 무시
    } catch (e) {
      if (!this.store.accounts.some(a => a.id === id)) return;
      // 기록에 남김 — 같은 실패가 이어지면 처음 한 번만 (12-13 노트북: 제미나이·안티그래비티가 왜 안 되는지 기록에 없었음)
      { const key = `${e.code || ''}|${String(e.message || e).slice(0, 160)}`;
        if (prev.lastErrKey !== key) {
          console.warn(`[읽기] ${account.service || 'claude'} 칸 실패:`, e.code || '-', String(e.message || e).replace(/\S+@\S+/g, '(이메일)').slice(0, 200));
          // 제미나이·안티그래비티는 읽은 글(사용량 화면·agy 출력)도 앞부분만 남김 — 글 모양이 바뀌었을 때 원인을 바로 보게(이메일 가림)
          //   (12-13 11:14: 캡처를 기다리며 하나씩 고치지 않도록) · Claude 칸·대화 글은 남기지 않음
          if (e.raw && (account.service === 'gemini' || account.service === 'antigravity' || account.service === 'openclaw')) {
            console.warn(`[읽기] ${account.service} 읽은 글(앞 1200자):`, JSON.stringify(String(e.raw).replace(/\S+@\S+/g, '(이메일)').slice(0, 1200)));
          }
        }
        prev.lastErrKey = key; }
      if (e.raw) this.raw.set(id, { 읽은글: String(e.raw).replace(/\S+@\S+/g, '(이메일)') });   // 화면을 못 읽었을 때 '원본 보기'로 볼 수 있게
      this.byId.set(id, {
        ...prev,
        lastErrKey: prev.lastErrKey,
        status: e.code === 'AUTH' ? 'auth' : 'error',
        errorCode: e.code || null,   // 화면이 고를 안내(AGY_MISSING → 설치 버튼)
        error: e.code === 'AUTH' ? T('로그인이 필요해요')
          : /ERR_(INTERNET|NAME|TUNNEL|CONNECTION|NETWORK|ADDRESS|PROXY)/.test(String(e.message)) ? T('인터넷 연결 실패. 다음 주기에 다시 읽어요') : String(e.message || e),
      });
    }
    if (!silent) this.onUpdate(this.state());
  }

  /**
   * Higgsfield 생성물을 다시 읽어(때가 된 것만 — services/higgsfield.js refreshHiggsGens) 바뀌었으면 세션 줄과 칸의 값을 갈아 끼움.
   *   만드는 중인 것이 있으면 30초 뒤 다시 봄 — 끝난 때를 빨리 알아 알림을 내고 걸린 시간을 재려고(12-15 22:06).
   *   읽은 것은 로그에 한 줄(무엇을 몇 개 — 느릴 때 어디서 걸리는지 보려고).
   */
  async _pollHiggsGens(id, account) {
    this.higgsT = this.higgsT || {};
    clearTimeout(this.higgsT[id]);
    try {
      const t0 = Date.now();
      const changed = await refreshHiggsGens(this.deps, account);
      {
        const v = higgsView(id); const g = v.sessions.filter((x) => x.gen && x.gen !== 'etc');
        console.log(`[Higgsfield 생성물] ${Math.round((Date.now() - t0) / 1000)}초 · 생성물 ${g.length} · 썸네일 ${g.filter((x) => x.thumb).length}`
          + ` · 프롬프트 ${g.filter((x) => x.prompt).length}${higgsPending(id) ? ' · 상세 이어 읽는 중' : ''}`);
      }
      if (!this.store.accounts.some(a => a.id === id)) return;
      const cur = this.byId.get(id);
      if (changed && cur && cur.status === 'ok') {
        const v = higgsView(id);
        this.byId.set(id, { ...cur, usage: { ...cur.usage, gen: v.gen } });
        const x = this.extra.get(id) || {}; x.sessions = v.sessions; this.extra.set(id, x);
        this.onUpdate(this.state());
      }
      // 읽을 상세가 남았으면 3초 뒤 이어서(처음 채울 때), 만드는 중이면 30초 뒤 다시
      if (higgsPending(id)) this.higgsT[id] = setTimeout(() => this._pollHiggsGens(id, account), 3000);
      else if (higgsMaking(id) > 0) this.higgsT[id] = setTimeout(() => this._pollHiggsGens(id, account), 30000);
    } catch (e) { console.warn('[Higgsfield 생성물] 읽기 실패:', String(e.message || e).slice(0, 120)); }
  }

  /** 세션·구독·API — 하나가 실패해도 사용량 표시는 그대로 둔다 */
  async _pollExtras(id, account, orgId) {
    const x = this.extra.get(id) || {};
    x.orgId = orgId;            // 빠른 세션 읽기(pollSessions)가 씀
    this.extra.set(id, x);
    const deps = this.deps;
    const ses = deps.session.fromPartition(account.partition);
    const now = Date.now();
    const jobs = [];
    jobs.push(fetchSessions(ses, orgId, sessionHoursOf(this.store.settings, id), this.store.settings.unreadKeepDays)
      .then(v => { x.sessions = v; }).catch(() => {}));
    if (!x.subAt || now - x.subAt > SUB_EVERY_MS) {
      jobs.push(fetchSubscription(ses, orgId).then(v => { x.sub = v; x.subAt = now; }).catch(() => {}));
    }
    await Promise.all(jobs);
    if (!x.apiAt || now - x.apiAt > API_EVERY_MS || x.forceApi) {
      x.forceApi = false;
      const cycle = x.sub ? cycleRange(x.sub.nextChargeAt, x.sub.interval) : null;
      try { x.api = await fetchConsole(deps, account.partition, cycle, x); } catch (e) { x.api = { state: 'error', error: String(e.message || e) }; }
      x.apiAt = now;
    }
    this.extra.set(id, x);
  }

  /**
   * 다른 서비스의 API 사용량(ChatGPT 칸 = OpenAI 플랫폼, Gemini 칸 = 구글 AI 스튜디오) — 10분마다, 숨은 창으로 화면의 표를 읽음.
   *   사용량 읽기를 붙잡지 않게 따로 돌고, 끝나면 화면을 다시 그린다. 읽기 실패가 이어지면 처음 한 번만 기록.
   */
  async _pollSvcApi(id, account) {
    const x = this.extra.get(id) || {};
    const now = Date.now();
    if (x.apiBusy || (x.apiAt && now - x.apiAt < SVC_API_EVERY_MS && !x.forceApi)) return;
    x.apiBusy = true; x.forceApi = false; this.extra.set(id, x);
    let res;
    try { res = await withLimit(SVC_API[account.service].fetch(this.deps, account), 70000, T('API 사용량')); }
    catch (e) { res = { state: 'error', kind: account.service, error: String(e.message || e).slice(0, 120) }; }
    const y = this.extra.get(id) || x;
    y.apiBusy = false; y.apiAt = Date.now();
    if (res.state === 'error' && y.api && y.api.state === 'ok') { /* 한 번 못 읽었다고 지난 값을 지우지 않음 */ }
    else y.api = res;
    if (res.state === 'error' && y.apiErrKey !== res.error) { y.apiErrKey = res.error; console.warn(`[읽기] ${account.service} API 사용량 실패:`, res.error); }
    this.extra.set(id, y);
    if (this.store.accounts.some(a => a.id === id)) this.onUpdate(this.state());
  }

  /** 콘솔 로그인 직후처럼 API 칸을 바로 다시 읽게 */
  refreshApiSoon(id) {
    const x = this.extra.get(id) || {};
    x.forceApi = true;
    x.costHeaders = null;
    this.extra.set(id, x);
  }

  /** 지운 계정의 읽은 값 · 원본 · 덧붙인 정보를 버린다 */
  forget(id) {
    this.byId.delete(id);
    this.raw.delete(id);
    this.extra.delete(id);
  }

  /** 가장 가까운 리셋 시각 + 5초 뒤에 한 번 더 읽는다. */
  _armResetTimer() {
    clearTimeout(this.resetTimer);
    const now = Date.now();
    let next = Infinity;
    for (const s of this.byId.values()) {
      for (const k of ['session', 'weekly', 'fable']) {
        const t = s.usage?.[k]?.resetsAt;
        if (t && t > now && t < next) next = t;
      }
    }
    // 간격보다 먼저 오는 리셋만 따로 잡는다 (setTimeout 최대치도 피함)
    const wait = next - now + 5000;
    if (Number.isFinite(wait) && wait < this.store.settings.intervalSec * 1000) {
      this.resetTimer = setTimeout(() => this.pollAll(), wait);
    }
  }

  /** 타이머를 모두 멈춘다(끝낼 때) */
  stop() {
    clearInterval(this.timer);
    clearInterval(this.sessionTimer);
    clearTimeout(this.resetTimer);
  }
}

module.exports = { Poller };
