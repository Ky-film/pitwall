'use strict';
/**
 * feed-watch.js — 위젯 '채널과 알림'의 main 쪽 (12-12)
 *
 * 하는 일:
 *   1) 상태가 바뀔 때마다(broadcast) renderer/widget-feed.js detect()로 사건을 찾는다.
 *      30초마다 시간만 흐른 확인도 한다(리셋 시각 지남·오래 작업 중·지금 쓰면 이득·갱신 실패).
 *   2) 사건을 위젯 창으로(emit) · 임박·한도·리셋·로그인 풀림은 바탕 화면 알림으로도(notify). 같은 사건은 한 번만.
 *   3) '가장 급한 계정'·표정·바닥 시각·최근 활동을 info()로 — main이 화면 상태에 feed로 붙인다.
 *   4) 기록(memo: 이미 낸 문턱·작업 중 세션·최근 30분 사용률)은 userData/widget-feed.json 에 남겨
 *      앱을 다시 켜도 같은 리셋 창의 문턱을 또 내지 않는다.
 *
 * 설정(store.settings):
 *   widgetAlerts   알림 켜기(끄면 화면·바탕 화면 알림 모두 안 냄, 기록은 계속)
 *   widgetOsNotify 바탕 화면 알림 · widgetSound 소리 · widgetSuggest 제안 알림(stuck·idle-waste·stale)
 *   widgetPin      급한 계정 고정(계정 id, 빈 글자 = 없음)
 *
 * 누가 부르나: main.js(createFeedWatch — 켤 때 한 번).
 * 조심할 것: 사건 판단은 renderer/widget-feed.js의 규칙을 그대로 쓴다(여기서 따로 만들지 않음 — 화면과 어긋나지 않게).
 */
const fs = require('fs');
const path = require('path');
const F = require('../renderer/widget-feed');

const TICK_MS = 30 * 1000;
const SAVE_DELAY = 2000;

/**
 * 위젯 알림 지킴이를 만든다. store · dir(기록 폴더) · emit(위젯 창에 사건) · notify(바탕 화면 알림) · record(알림 기록에 쌓기) · widgetShown · clock(시험용).
 *   돌려주는 것: { update(state, opts), … } — 아래 return의 메서드마다 주석.
 */
function createFeedWatch({ store, dir, emit, notify, record = () => {}, widgetShown = () => true, clock = Date.now }) {
  const file = path.join(dir, 'widget-feed.json');
  let memo = F.fixMemo(readJson(file));
  const startedAt = clock();   // 졸림(10분 넘게 조용) 판단의 시작점 — 켠 직후엔 졸지 않게
  let prev = null;          // 지난 snapshot
  let timer = null, saveTimer = null;
  const sent = [];          // 이미 보낸 사건 id(중복 막기, 최근 300개)

  function readJson(f) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } }
  function save() {
    clearTimeout(saveTimer); saveTimer = null;
    try { const tmp = `${file}.tmp`; fs.writeFileSync(tmp, JSON.stringify(memo), 'utf8'); fs.renameSync(tmp, file); } catch { /* 다음에 */ }
  }
  function scheduleSave() { if (!saveTimer) saveTimer = setTimeout(save, SAVE_DELAY); }

  /** 사건 나눠 주기 — 설정을 보고 위젯·바탕 화면으로 */
  function dispatch(events, now) {
    const s = store.settings;
    if (!events.length || s.widgetAlerts === false) return;
    const fresh = events.filter((e) => !sent.includes(e.id));
    if (!fresh.length) return;
    sent.push(...fresh.map((e) => e.id));
    if (sent.length > 300) sent.splice(0, sent.length - 300);
    // 받을 종류·받을 계정(설정 › 알림, 12-13 13:47) — 끈 것은 위젯·바탕 화면 어디에도 안 냄
    const off = s.alertOff || {}, mute = s.alertMuteAcc || {};
    const pass = fresh.filter((e) => !off[e.type] && !(e.acc && mute[e.acc]));
    if (!pass.length) return;
    emit(pass);
    // 나간 알림을 기록에 쌓음(윗줄 '알림' 판 — src/alert-log.js). 위젯 화면이든 바탕 화면이든 '나간 것'은 모두
    for (const e of pass) { try { record(e, F.eventText(e, now)); } catch { /* 기록 실패가 알림을 막지 않게 */ } }
    if (s.widgetOsNotify !== false) {
      // 위젯이 떠 있으면 급한 것(임박·한도·리셋·로그인 풀림)만 바탕 화면에도, 위젯을 안 쓰는 동안에는 전부 바탕 화면 알림으로
      const all = !widgetShown();
      for (const e of pass) if (all || F.OS_TYPES.includes(e.type)) notify(e, F.eventText(e, now), { silent: !s.widgetSound });
    }
  }

  // 절전에서 깨어남(또는 시계가 크게 뜀): 마지막 확인에서 5분 넘게 비었으면 그 사이를 '쉰 시간'으로 봄
  //   → 작업 중이던 세션의 시작 시각을 그만큼 뒤로 밀고(안 밀면 깨자마자 '오래 작업 중 N시간째'·'새 답변 · N시간 걸림'),
  //     90초 동안은 제안 알림(오래 작업 중·갱신 실패)을 내지 않음(네트워크가 다시 붙고 첫 읽기가 끝날 틈) — 제미나이 검수 14번
  const GAP_MS = 5 * 60 * 1000, HOLD_MS = 90 * 1000;
  let lastRealAt = clock(), holdUntil = 0;
  function noteRealTime(now) {
    const gap = now - lastRealAt;
    lastRealAt = now;
    if (gap > GAP_MS) woke(gap, now);
  }
  function woke(gap, now) {
    holdUntil = now + HOLD_MS;
    for (const r of Object.values(memo.run || {})) if (r && Number.isFinite(r.since)) r.since += gap;
    for (const k of Object.keys(memo.err || {})) if (Number.isFinite(memo.err[k])) memo.err[k] += gap;
  }

  function run(next, now, silent) {
    let r;
    const opts = { suggest: store.settings.widgetSuggest !== false && now >= holdUntil };
    try { r = F.detect(prev, next, now, memo, opts); }
    catch (e) {
      // 기록(widget-feed.json)의 안쪽 모양이 깨졌을 때: 기록을 비우고 한 번 더(예전엔 매번 오류가 나 알림·표정이 영영 멈춤 — 검수 4번)
      console.error('[알림] 사건 찾기 오류 — 기록을 비우고 다시', e);
      memo = F.newMemo(); prev = null;
      r = F.detect(prev, next, now, memo, opts);
    }
    memo = r.memo; prev = next;
    scheduleSave();
    if (!silent) dispatch(r.events, now);
    return r.events;
  }

  return {
    /** 새 상태(poller.state()) — opts.now: 시험에서 시각 지정 · opts.silent: 기록만(시험 준비) */
    update(state, opts = {}) {
      if (opts.now == null) noteRealTime(clock());   // 시험에서 시각을 정해 줄 때는 건너뜀
      return run(F.snapshot(state), opts.now ?? clock(), !!opts.silent);
    },
    /** 시간만 흐른 확인 — 오류가 나도 타이머는 계속 */
    tick() {
      const now = clock();
      noteRealTime(now);
      if (!prev || now < holdUntil) return;
      try { run(prev, now, false); } catch (e) { console.error('[알림] 확인 실패', e); }
    },
    /** 절전에서 깨어났다고 main이 알려 줄 때(쉰 시간은 다음 확인에서 잼) */
    resumed() { holdUntil = clock() + HOLD_MS; },
    /** 화면 상태에 붙일 값 */
    info() {
      if (!prev) return null;
      const now = clock();
      const urgent = F.pickUrgent(prev, memo, now, store.settings.widgetPin || null);
      return { urgent, mood: F.moodOf(prev, urgent, now, { since: startedAt, recent: memo.recent }), exhaust: F.exhaustMap(prev, memo), recent: F.recentCounts(memo, now), at: now };
    },
    /** 처음부터(시험: 기준 다시 잡기) */
    reset() { prev = null; memo = F.newMemo(); sent.length = 0; },
    start() { clearInterval(timer); timer = setInterval(() => this.tick(), TICK_MS); },
    stop() { clearInterval(timer); timer = null; if (saveTimer) save(); },
  };
}

module.exports = { createFeedWatch };
