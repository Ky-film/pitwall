'use strict';
/**
 * src/main/status.js — 화면에 보낼 상태를 만들고(stateOut) 바뀔 때마다 나눠 준다(broadcast).
 *
 * 맡은 일:
 *   - 상태 만들기: 계정 상태(poller) + 이름 · 플랫폼 · 폰 보내기 · Higgsfield 값 · 늘어난 사용량 …
 *   - 나눠 주기: 허브 화면 · 위젯 · 트레이 글 · 폰/웹 보내기(켜져 있을 때).
 *   - 보일 이름(appName) · 계정의 보이는 이름(accountLabel) · 트레이 요약 글(trayText).
 * 누가 부르나: poller(onUpdate) · 설정 · 계정 IPC · 트레이 메뉴 · 위젯 · MCP · 시험 차례 — 상태를 다시 보내야 하는 곳은 모두 broadcast.
 * 조심할 것:
 *   - 덧붙이는 값(feed · higgs · trend) 계산이 실패해도 화면 상태는 나가야 한다(safe).
 *   - 시험용 가짜 상태(CU_FEED)는 밖(폰·웹)으로 보내지 않는다.
 *   - 다른 src/main 모듈을 require하지 않는다(맨 아래층 — 순환 require가 생기지 않게).
 */
const { T } = require('../../renderer/i18n');   // 화면 글 언어(한국어 · 영어) — renderer/i18n.js
const S = require('./state');
const { recentSpansOf, OLD_APP_NAME } = require('../store');
const { pickModels, costOf } = require('../higgs-prices');

/** 보일 이름: 설정 → 설치 때 넣어 준 이름(경일 PC) → 'PitwAll'(메뉴바에 글자 로고). 옛 기본 이름('경일 AI 허브' 등)은 건너뜀 — 12-19 이름 바꿈 */
const APP_NAME = 'PitwAll';
function appName() {
  const pre = S.phone?.presetAppName || '';
  return S.store?.settings?.appName || (OLD_APP_NAME.test(pre.trim()) ? '' : pre) || APP_NAME;
}

/** 덧붙이는 값 계산이 실패하면 null(그 값만 빠지고 화면 상태는 나감) */
function safe(fn) { try { return fn(); } catch (e) { console.error('[상태] 덧붙이는 값 계산 실패', e); return null; } }

/** 화면에 보낼 상태 = 계정 상태 + 이름·플랫폼·폰 보내기 상태 */
function stateOut() {
  const { store, poller, phone, feed, trend } = S;
  return {
    ...poller.state(),
    appName: appName(),
    platform: process.platform,
    phone: phone.lastResult,
    phoneAvailable: phone.available,
    webCode: S.lastWebCode,
    sessionNameCount: Object.keys(store.sessionNames || {}).length,   // '정한 방 이름 모두 되돌리기 (n개)'
    feed: safe(() => (feed ? feed.info() : null)),   // 위젯: 가장 급한 계정·표정·바닥 시각·최근 활동 (12-12)
    higgs: safe(() => higgsInfo()),   // Higgsfield 모델별 드는 크레딧 — 칸마다 보일 모델 셋과 표 상태(src/higgs-prices.js)
    // N분 동안 늘어난 사용량·API 금액 + 추가 API '최근 사용량' 줄들 (src/usage-trend.js)
    trend: safe(() => (trend ? trend.info(Number(store.settings.trendMin), allRecentSpans()) : null)),
  };
}

/** 화면에 줄 Higgsfield 값 정보 — 표 전체가 아니라 칸마다 보일 모델(자주 쓴 것부터 셋)과 표 상태만 */
function higgsInfo() {
  const { higgsPrices, poller, store } = S;
  if (!higgsPrices || !poller) return null;
  const o = higgsPrices.out();
  const picks = {};
  // 모델마다 고른 조건(설정 › 보기 › Higgsfield 모델 — higgsModelCond)으로 값을 다시 셈. 없거나 표에 없는 조건이면 대표 조건 그대로
  const conds = store.settings.higgsModelCond || {}, tm = higgsPrices.table?.models || [];
  const durOf = (m) => { const r = /(\d+)s-(\d+)s/.exec(m.spec || ''); return r ? [Number(r[1]), Number(r[2])] : null; };
  const withCond = (x) => {
    const m = tm.find((y) => y.name === x.name), cd = conds[x.name];
    if (x.hist || !m) return { ...x, kind: x.hist ? '' : 'video' };
    if (!cd) return { ...x, kind: m.kind || 'video' };
    const q = cd.q && m.rows.some((r) => r.q === cd.q) ? cd.q : x.q;
    const dr = durOf(m), d = x.d == null ? null : cd.d ? Math.min(dr ? dr[1] : cd.d, Math.max(dr ? dr[0] : 1, cd.d)) : x.d;
    const c = costOf(m, q, d);
    return c > 0 ? { ...x, q, d, c, kind: m.kind || 'video', custom: true } : { ...x, kind: m.kind || 'video' };
  };
  // 차례 = 종합 순위(assets/higgs-rank.json — 인기 · 최신을 섞어 12-15에 정한 것, 23:34). 순위에 없는 새 모델은 그 뒤(표 차례)
  const RANK = require('../../assets/higgs-rank.json');
  const rankOf = (m) => { const i = (RANK[m.kind || 'video'] || []).indexOf(m.name); return i < 0 ? 900 + tm.indexOf(m) : i; };
  const famOf = (name) => (RANK.families.find(([, re]) => new RegExp(re, 'i').test(name)) || [T('기타')])[0];
  const ranked = tm.slice().sort((x, y) => rankOf(x) - rankOf(y));
  for (const a of poller.state().accounts) if (a.service === 'higgsfield') {
    // 표의 모든 모델(종합 순위 차례) + 표에 없는 기능(사용 내역의 실제 차감 — hist)
    const histOnly = pickModels(higgsPrices.table, a.usage?.hist || [], 500).filter((x) => x.hist);
    picks[a.id] = [...ranked.map((m) => ({ ...withCond({ name: m.name, ...m.def }), rank: rankOf(m) })), ...histOnly.map(withCond)];
  }
  // 설정 화면이 조건을 고르게 할 모델 정보(이름 · 종류 · 묶음 · 순위 · 고를 수 있는 화질 · 길이 범위 · 대표 조건)
  const models = ranked.map((m) => ({
    name: m.name, kind: m.kind || 'video', fam: famOf(m.name), rank: rankOf(m), qs: m.rows.map((r) => r.q),
    dur: m.def.d == null ? null : durOf(m), def: { q: m.def.q, d: m.def.d },
  }));
  return { readAt: o.readAt, source: o.source || '', count: o.models.length, learning: o.learning, lastError: o.lastError, picks, models };
}

/** 기본값과 칸마다 정한 최근 사용량 구간을 모두 모음(겹침 없이) — trend.info가 한 번에 셈 */
function allRecentSpans() {
  const { store } = S;
  const set = new Set(recentSpansOf(store.settings, null));
  for (const id of Object.keys(store.settings.acctOpts || {})) for (const m of recentSpansOf(store.settings, id)) set.add(m);
  return [...set];
}

/** 웹앱에 올릴 추가 API '최근 사용량' 줄: { 계정id: [{ mins, cents, covered, full }] } — 허브 화면과 같은 값 */
function recentForPhone() {
  const { store, trend } = S;
  const out = {};
  try {
    const rows = trend ? trend.info(0, allRecentSpans()).recent : [];
    for (const a of store.accounts) {   // 칸마다 정한 구간 차례대로(12-15 계정별 설정)
      const list = [];
      for (const m of recentSpansOf(store.settings, a.id)) {
        const g = rows.find((r) => r.mins === m)?.acc?.[a.id];
        if (g) list.push({ mins: m, cents: g.d, covered: g.covered, full: g.full });
      }
      if (list.length) out[a.id] = list;
    }
  } catch {}
  return out;
}

/**
 * 계정의 보이는 이름 — 사용자가 정한 이름이 없으면 칸에 보이는 자동 이름(계정 이름 · 조직 이름 · '계정 N', poller.state())으로.
 *   (12-16 노트북 실물: 이름을 정하지 않은 계정의 세션을 새 창으로 옮기면 창 제목이 '… — 계정'이었음)
 */
function accountLabel(account, fallback = T('계정')) {
  const { poller } = S;
  if (account && account.name) return account.name;
  try {
    const a = poller && account ? poller.state().accounts.find((x) => x.id === account.id) : null;
    if (a && a.name) return a.name;
  } catch { /* 읽는 중 */ }
  return fallback;
}

/** 트레이에 마우스를 올리면 보이는 요약 (윈도우는 127자까지만 보여 줘서 짧게). */
function trayText(state) {
  const pct = (c) => (c?.state === 'ok' ? `${Math.round(c.percent)}` : c?.state === 'none' ? '-' : c?.state === 'idle' ? '0' : '?');
  const lines = state.accounts.filter(a => !a.hidden).map(a => {
    if (a.status === 'auth') return T('{0}: 로그인 필요', [a.name]);
    return T('{0}: 5h {1} · 주 {2} · F {3}', [a.name, pct(a.usage?.session), pct(a.usage?.weekly), pct(a.usage?.fable)]);
  });
  return (`${appName()}\n${lines.join('\n') || T('계정 없음')}`).slice(0, 127);
}

// ─────────────────────────────────────────────────────────────
// 상태가 바뀔 때마다: 화면·트레이·폰/웹
// ─────────────────────────────────────────────────────────────
async function broadcast(state, { feedNow } = {}) {
  const { feed, trend, win, widget, tray, store, phone } = S;
  if (process.env.CU_DEBUG) console.log('[상태]', JSON.stringify(state.accounts.map(a => [a.name, a.status, a.error])));
  // 사건 찾기(답 옴·문턱·리셋 …)·늘어난 양 기록 — 여기서 오류가 나도 화면 갱신은 이어 감(12-12 검수: 기록 파일이 깨지면 화면이 멈추던 길)
  try { feed?.update(state, { now: feedNow }); } catch (e) { console.error('[알림] 사건 찾기 실패', e); }
  try { trend?.update(state); } catch (e) { console.error('[늘어난 사용량] 기록 실패', e); }
  const out = stateOut();
  if (win && !win.isDestroyed()) win.webContents.send('state', out);
  widget?.send('state', out);
  if (tray) tray.setToolTip(trayText(out));
  if (store.settings.phoneSync && phone.available && !process.env.CU_FEED) {   // 시험용 가짜 상태(CU_FEED)는 밖으로 보내지 않음
    await phone.push(state.accounts.filter(a => !a.hidden), { appName: appName(), recent: recentForPhone() });
    await refreshWebCode();
    if (S.win && !S.win.isDestroyed()) S.win.webContents.send('phone', phone.lastResult);
  }
}

/** 연결 코드가 준비됐으면 화면에 보여 줄 값으로 기억 (바뀌면 상태를 다시 보냄) */
async function refreshWebCode() {
  const { store, phone } = S;
  let code = null;
  // 시험용 가짜 상태(CU_FEED)에서는 연결 코드도 만들지 않음 — webConnection이 저장소에 '칸'을 등록(register_space)하므로,
  //   시험을 한 번 띄울 때마다 진짜 저장소에 빈 칸이 하나씩 생겼음(12-16 소개 사진을 찍다가 찾음). 올리기(위 broadcast)와 같은 조건으로 막음
  if (store.settings.phoneSync && phone.available && !process.env.CU_FEED) {
    try { code = (await phone.webConnection())?.code || null; } catch { code = null; }
  }
  if (code !== S.lastWebCode) {
    S.lastWebCode = code;
    const out = stateOut();
    if (S.win && !S.win.isDestroyed()) S.win.webContents.send('state', out);
    S.widget?.send('state', out);
  }
  return code;
}

module.exports = { appName, safe, stateOut, higgsInfo, allRecentSpans, recentForPhone, accountLabel, trayText, broadcast, refreshWebCode };
