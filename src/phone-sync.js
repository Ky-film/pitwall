'use strict';
/**
 * phone-sync.js — 읽은 사용량을 온라인 저장소(Supabase)에 올려, 폰·다른 PC의 웹앱과 아이폰 위젯이 읽게 한다.
 *
 * ▣ 설치마다 '자기 칸(space)' (12-11)
 *   PC 앱 ──push_usage_v3(쓰기 열쇠, 숫자들, PC 이름)──▶ Supabase 의 자기 칸 ◀──get_usage(짧은 코드)── 웹앱·위젯
 *   - 앱이 처음 보내기를 켤 때 열쇠 둘(쓰기·읽기)과 짧은 코드(알파벳 1 + 숫자 12)를 스스로 만들어 등록한다.
 *     저장소에는 셋 다 sha256만 들어간다(원문은 이 PC의 space.json에만).
 *   - 다른 사람의 앱은 다른 칸에 쓰므로, 서로의 숫자가 섞이거나 보이지 않는다.
 *   - 개발자 PC: 설치.cmd가 지금까지 쓰던 열쇠(my-space.json)를 space.json으로 넣어 주므로 예전 칸·연결 코드를 그대로 이어 씀.
 *   - 올라가는 것: 칸 이름, 요금제 꼬리표, 퍼센트, 리셋 시각, 구독 날짜, 추가 API 금액, 세션 제목. 로그인 쿠키·이메일은 올리지 않는다.
 *   (저장소 쪽 함수: docs/supabase.sql — register_space · set_short_code · push_usage_v3 · get_usage)
 *
 * ▣ 기본 저장소 주소·공개 키는 assets/cloud.json { url, key, webUrl } (공개 키라 앱에 같이 묶여도 됨).
 *   설정 '고급'에서 storeUrl·storeKey를 넣으면 그 사람 자기 저장소를 쓴다(같은 SQL을 넣어 둔 곳).
 *
 * ▣ 같은 내용이면 5분에 한 번만 올린다(무료 저장소를 아끼고, '마지막 갱신 시각'은 살아 있게).
 *
 * 누가 부르나: main.js(만듦) · src/main/status.js(상태마다 올리기) · settings-apply.js(보내기 켜기) · ipc/web.js(연결 코드)
 *   · background.js(다른 컴퓨터 대화) · ipc/feedback.js(defaultConfigPath) · 시험 test/guard.test.js · space.test.js(보내지 않는 부분만).
 * 조심할 것: 안전: 실제로 밖에 보내는 동작(_rpc · _push)은 시험에서 부르지 않는다. 로그인 쿠키 · 이메일은 올리지 않고, 열쇠 원문은 이 PC의 space.json에만.
 */

const { T } = require('../renderer/i18n');   // 화면 글 언어(한국어 · 영어) — renderer/i18n.js
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const RESEND_SAME_MS = 5 * 60 * 1000;
// 짧은 코드 (12-11 20:41): 알파벳 1 + 숫자 12 → 24 × 10^12 ≈ 2.4×10^13 가지
//   숫자를 더 줄이면 남이 아무 숫자나 대 봐서 맞힐 수 있어 12자리. 첫 글자에서 I·O는 뺌(1·0과 헷갈림)
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

/** 열쇠 하나: 32바이트 무작위 → base64url 43글자 */
const newKey = () => crypto.randomBytes(32).toString('base64url');
/** 짧은 코드: 'K382910475563' */
const newShortCode = () => CODE_LETTERS[crypto.randomInt(CODE_LETTERS.length)]
  + Array.from({ length: 12 }, () => String(crypto.randomInt(10))).join('');
/** 'K382910475563' → 'K-3829-1047-5563' (보여 줄 때만 줄표, 넣을 때는 줄표 없어도 됨) */
const prettyCode = (c) => (c ? `${c[0]}-${c.slice(1, 5)}-${c.slice(5, 9)}-${c.slice(9)}` : '');

/** 폰 · 웹 보내기 — 자기 칸 만들기 · 연결 코드 · 사용량 올리기. 메서드마다 주석 */
class PhoneSync {
  /**
   * @param {string} configPath assets/cloud.json 경로 (기본 저장소)
   * @param {string} dataDir    설정 폴더(userData) — space.json 자리
   * @param {() => object} getSettings 지금 설정(storeUrl·storeKey·appName)
   */
  constructor(configPath, dataDir, getSettings) {
    this.base = null;
    try {
      const c = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      if (c.url && c.key) this.base = { url: c.url, key: c.key, webUrl: c.webUrl || '' };
    } catch { /* 연결 정보 없음 → 기본 저장소 없이 */ }
    this.spaceFile = path.join(dataDir, 'space.json');
    this.getSettings = getSettings || (() => ({}));
    this.space = this._readSpace();
    this.lastBody = null;
    this.lastSentAt = 0;
    this.lastResult = { ok: null, at: null, message: this.available ? '아직 안 보냄' : '저장소 정보 없음' };
    this._ensuring = null;
  }

  /** 지금 쓸 저장소: 설정의 '내 저장소'가 있으면 그것, 없으면 기본 */
  get store() {
    const s = this.getSettings() || {};
    if (s.storeUrl && s.storeKey) return { url: s.storeUrl.replace(/\/+$/, ''), key: s.storeKey, webUrl: this.base?.webUrl || '', custom: true };
    return this.base ? { ...this.base, custom: false } : null;
  }

  get available() { return !!this.store; }

  _readSpace() {
    try {
      const s = JSON.parse(fs.readFileSync(this.spaceFile, 'utf8'));
      // 열쇠 둘이 글자여야 함(길이는 따지지 않음 — 옛 열쇠를 이어 쓰는 PC가 있음). 짧은 코드가 글자가 아니면 비워 다시 정하게
      if (s && typeof s === 'object' && typeof s.writeKey === 'string' && s.writeKey && typeof s.readKey === 'string' && s.readKey) {
        if (s.shortCode != null && typeof s.shortCode !== 'string') { delete s.shortCode; s.shortFor = null; }
        return s;
      }
    } catch {}
    return null;
  }

  /** 열쇠 파일 쓰기 — 백신·동기화가 파일을 잠깐 잡아 이름 바꾸기가 실패하면 한 번 더, 그래도 안 되면 바로 덮어씀. 실패해도 던지지 않음 */
  _saveSpace() {
    const tmp = `${this.spaceFile}.tmp`;
    const text = JSON.stringify(this.space, null, 2);
    try {
      fs.writeFileSync(tmp, text, 'utf8');
      try { fs.renameSync(tmp, this.spaceFile); }
      catch { try { fs.renameSync(tmp, this.spaceFile); } catch { fs.writeFileSync(this.spaceFile, text, 'utf8'); try { fs.unlinkSync(tmp); } catch {} } }
      return true;
    } catch (e) { console.warn(`[폰·웹] 열쇠 파일 쓰기 실패: ${e.code || e.message}`); return false; }
  }

  /** 설치 때 넣어 준 이름(경일 PC의 '경일 AI 허브') — 설정에 이름이 없을 때만 쓰임 */
  get presetAppName() { return this.space?.appName || ''; }

  async _rpc(fn, body) {
    const st = this.store;
    const res = await fetch(`${st.url}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: st.key, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),   // 저장소가 대답 없이 멈추면 15초에 끊음(칸 준비가 영영 안 끝나던 길 — 12-12 검수)
    });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      throw new Error(j.message || `HTTP ${res.status}`);
    }
    return res.json();
  }

  /**
   * 칸 준비: 열쇠가 없으면 만들고, 이 저장소에 등록이 안 됐으면 등록하고, 짧은 코드가 없으면 정한다.
   * 여러 번 불려도 한 번만 돈다.
   */
  ensureSpace() {
    if (!this.available) return Promise.resolve(false);
    if (!this._ensuring) {
      this._ensuring = (async () => {
        const st = this.store;
        if (!this.space) { this.space = { writeKey: newKey(), readKey: newKey(), createdAt: Date.now() }; this._saveSpace(); }
        if (this.space.registeredFor !== st.url) {
          await this._rpc('register_space', { p_write: this.space.writeKey, p_read: this.space.readKey });
          this.space.registeredFor = st.url;
          this.space.shortFor = null;   // 저장소가 바뀌면 짧은 코드도 그 저장소에 다시
          this._saveSpace();
        }
        if (this.space.shortFor !== st.url || !this.space.shortCode) {
          for (let i = 0; i < 6; i++) {
            const code = this.space.shortCode && i === 0 ? this.space.shortCode : newShortCode();
            if (await this._rpc('set_short_code', { p_write: this.space.writeKey, p_short: code })) {
              this.space.shortCode = code; this.space.shortFor = st.url; this._saveSpace();
              break;
            }
          }
        }
        return true;
      })().finally(() => { this._ensuring = null; });
    }
    return this._ensuring;
  }

  /**
   * 웹앱 연결 — 짧은 코드(기본 저장소) 또는 긴 코드(내 저장소: 주소·공개 키까지 담아야 해서).
   * 칸이 아직 준비 안 됐으면 준비부터 한다.
   * @returns {Promise<{code, link}|null>}
   */
  async webConnection() {
    if (!this.available) return null;
    await this.ensureSpace();
    const st = this.store;
    let code;
    if (!st.custom && this.space?.shortCode) code = prettyCode(this.space.shortCode);
    else code = Buffer.from(JSON.stringify({ u: st.url, k: st.key, t: this.space.readKey })).toString('base64');
    // 12-19: 웹앱 자리를 깃허브 조직 Ky-film으로 옮김 — 실제 값은 assets/cloud.json의 webUrl
    const base = st.webUrl || 'https://ky-film.github.io/pitwall/';
    // 12-15 01:11 — 주소에 코드를 붙이지 않음
    //   (12-11에는 '#c=코드'를 붙여 열었음 → 그 주소를 남에게 넘기면 코드가 함께 넘어감)
    return { code, link: base };
  }

  /**
   * 연결 코드 새로 만들기(12-15 01:11)
   *   저장소의 set_short_code가 이 칸의 짧은 코드를 새것으로 덮어씀 → 옛 코드는 get_usage에서 바로 'forbidden'.
   *   기본 저장소(짧은 코드)만. 내 저장소(긴 코드 = 읽기 열쇠)는 열쇠를 바꾸는 저장소 함수가 없어 지원 안 함.
   *   ※ 같은 칸을 쓰는 다른 컴퓨터의 허브에는 옛 코드가 그대로 보임(그 컴퓨터의 space.json) — 새 코드는 바꾼 컴퓨터에서 복사.
   * @returns {Promise<{ok:boolean, code?:string, why?:string}>}
   */
  async rotateCode() {
    if (!this.available) return { ok: false, why: T('연결 정보가 없어요') };
    if (this.store.custom) return { ok: false, why: T('내 저장소에서는 새 코드를 만들 수 없어요') };
    await this.ensureSpace();
    const st = this.store;
    for (let i = 0; i < 6; i++) {
      const code = newShortCode();
      if (code === this.space.shortCode) continue;
      if (await this._rpc('set_short_code', { p_write: this.space.writeKey, p_short: code })) {
        this.space.shortCode = code; this.space.shortFor = st.url; this._saveSpace();
        console.log('[폰·웹] 연결 코드를 새로 만듦 — 옛 코드로 연결된 웹앱·위젯은 풀림');
        return { ok: true, code: prettyCode(code) };
      }
    }
    return { ok: false, why: T('새 코드를 만들지 못했어요. 잠시 뒤 다시 시도하세요') };
  }

  /**
   * 화면 상태 → 위젯·웹앱이 쓰는 JSON
   *  v2 (12-11): 웹앱용으로 세션·구독·추가 API도 올린다. 위젯이 쓰던 칸(name, plan, session…)은 그대로.
   *  0.6.0: appName(웹앱 제목이 사람마다 자기 이름으로)
   */
  static buildPayload(accounts, appName, recent = {}) {
    return {
      v: 2,
      appName: appName || undefined,
      generatedAt: Date.now(),
      source: os.hostname(),
      accounts: accounts.map((a, i) => ({
        key: a.orgId || a.id,         // PC가 달라도 같은 계정을 하나로 묶는 열쇠(조직 id)
        service: a.service || 'claude',   // 서비스(12-12) — 웹앱은 아직 모름(Claude처럼 보임)
        // 이메일은 올리지 않음: 칸 이름을 따로 정하지 않은 계정의 자동 이름이 이메일 꼴이면 '계정 N'으로
        //   (표시 이름이 없으면 자동 이름이 이메일이 됨 — 12-12 제미나이 검수 3번). 사용자가 직접 정한 이름은 그대로.
        name: !a.customName && /\S+@\S+\.\S+/.test(String(a.name || '')) ? T('계정 {0}', [i + 1]) : a.name,
        plan: a.plan || null,
        planLabel: a.customPlanLabel || a.planLabel || null,   // 화면과 같은 글자 (예: '울트라 20x')
        status: a.status,             // ok | auth | error | loading
        session: a.usage?.session || null,
        weekly: a.usage?.weekly || null,
        fable: a.usage?.fable || null,
        duet: a.usage?.duet || null,  // 듀엣 행사 크레딧(있는 계정만, 12-11)
        fetchedAt: a.fetchedAt || null,
        subscription: a.subscription || null,
        api: a.api && a.api.state === 'ok' ? {
          monthCents: a.api.monthCents, cycleCents: a.api.cycleCents, cycle: a.api.cycle, grant: a.api.grant || null,
          recent: (recent || {})[a.id] || [],   // 최근 사용량 줄(허브가 잰 늘어난 금액) — src/main/status.js recentForPhone
          balanceCents: a.api.balanceCents, refreshedAt: a.api.refreshedAt,
        } : (a.api ? { state: a.api.state } : null),
        // 다른 컴퓨터에서 온 터미널 대화(remote)는 되올리지 않는다 — 올린 컴퓨터의 것만 그 컴퓨터 이름으로 남게
        sessions: (a.sessions || []).filter(x => !x.remote).slice(0, 30).map(x => (x.local ? {
          id: x.id, kind: x.kind, title: x.title, state: x.state, at: x.at,
          local: true, host: x.host, via: x.via || undefined, project: x.project || undefined, projectName: x.projectName || undefined,
        } : {
          id: x.id, kind: x.kind, title: x.title, state: x.state, at: x.at,
        })),
      })),
    };
  }

  /** 같은 온라인 칸에 올라온 컴퓨터별 묶음 읽기(다른 컴퓨터의 터미널 대화를 보이는 데 씀). 실패하면 null */
  async pullBoards() {
    if (!this.available || !this.space?.readKey) return null;
    try { const j = await this._rpc('get_usage', { p_token: this.space.readKey }); return Array.isArray(j?.boards) ? j.boards : []; }
    catch { return null; }
  }

  /**
   * 올리기. 실패해도 앱은 계속 돈다(웹앱·위젯만 조금 늦어질 뿐).
   * @param {object[]} accounts 화면 상태의 계정 목록
   */
  push(accounts, opts = {}) {
    // 한 번에 하나씩 차례로 — 먼저 떠난 보내기가 늦게 닿아 옛 상태가 남지 않게(검수 11번)
    const next = (this._queue || Promise.resolve()).then(() => this._push(accounts, opts));
    this._queue = next.catch(() => {});
    return next;
  }

  async _push(accounts, { force = false, appName = '', recent = {} } = {}) {
    if (!this.available) return this.lastResult;
    const payload = PhoneSync.buildPayload(accounts, appName, recent);
    // generatedAt만 다른 같은 내용은 건너뛰기 위해 그걸 뺀 문자열로 비교
    const sameKey = JSON.stringify({ ...payload, generatedAt: 0 });
    // 세션이 '작업 중'인 계정이 있으면 웹앱이 늦지 않게 같은 내용이라도 1분마다는 보낸다
    const busy = accounts.some(a => (a.sessions || []).some(x => x.state === 'running'));
    if (!force && sameKey === this.lastBody && Date.now() - this.lastSentAt < (busy ? 60000 : RESEND_SAME_MS)) {
      return this.lastResult;
    }
    try {
      await this.ensureSpace();
      // PC 이름(source)마다 따로 저장 → 데스크톱·노트북·맥북이 서로 덮어쓰지 않음
      await this._rpc('push_usage_v3', { p_write: this.space.writeKey, p_payload: payload, p_source: payload.source });
      this.lastBody = sameKey;
      this.lastSentAt = Date.now();
      this.lastResult = { ok: true, at: Date.now(), message: '보냄' };
    } catch (e) {
      this.lastResult = { ok: false, at: Date.now(), message: T('보내기 실패: {0}', [e.message]) };
    }
    return this.lastResult;
  }
}

/** 개발 중에는 프로젝트 폴더의 assets, 묶은 뒤에는 앱 안 assets */
function defaultConfigPath(appRoot) {
  return path.join(appRoot, 'assets', 'cloud.json');
}

module.exports = { PhoneSync, defaultConfigPath, newShortCode, prettyCode };
