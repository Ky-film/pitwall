'use strict';
/**
 * renderer/higgs-calc.js — Higgsfield 값 계산(순수 함수 · 브라우저와 node 둘 다에서 돈다)
 *   허브 칸(renderer/cards.js higgsSum · higgsDaysOf · higgsRecentOf · higgsSpanText)과 같은 규칙을
 *   다른 문서(위젯 Higgsfield 창 renderer/widget-higgs.js)에서도 쓰려고 뺀 것.
 *
 * ▣ 지금(12-16) cards.js에는 같은 함수가 그대로 남아 있다 — 허브 화면(index.html)이 이 파일을 아직 읽지 않기 때문.
 *   허브도 이 파일을 쓰게 바꿀 때: index.html에서 cards.js 앞에 <script src="higgs-calc.js"> 를 넣고
 *   cards.js의 HIGGS_DAYS · higgsSum · HIGGS_RECENT · higgsSpanText를 지운 뒤 higgsDaysOf · higgsRecentOf를
 *   HiggsCalc.daysOf(state?.settings, id) · HiggsCalc.recentOf(state?.settings, id, what)로 바꾸면 된다.
 *   그때까지 두 곳이 어긋나지 않는지는 test/widget-box.test.js가 cards.js의 함수와 결과를 맞춰 본다.
 *
 * ▣ 말
 *   ledger: 허브가 쌓아 둔 사용 내역 줄 [{ at, c(+채움 · −사용), use, n, k(v 영상 · i 이미지 · a 사운드 · e 그 밖) }]
 *   기간(일): 칸마다 acctOpts[id].higgsDays — 1·2·3·7·14·30(한 달). 없으면 전체 기본 settings.higgsDays, 그것도 없으면 1일
 *   최근 사용량 구간(분): 칸마다 acctOpts[id].higgsRecentG(생성 수) · higgsRecentC(쓴 크레딧) — 넷까지. 없으면 전체 기본 settings.higgsRecentG · C, 그것도 없으면 15분
 *     (전체 기본은 12-16 10:55 시안 7 나 — 설정 › 서비스 › Higgsfield › 사용량 표시, Higgsfield 계정이 둘 이상일 때 보임)
 *
 * 실리는 곳: widget.html <script> 14개 가운데 2째(앞 util.js · 뒤 widget-feed.js)
 *            widget-higgs.html <script> 3개 가운데 2째(앞 util.js · 뒤 widget-higgs.js)
 *   node에서도 require함: src/widget-window.js · src/widget-higgs-window.js · test/widget-box.test.js
 * 전역으로 내놓는 이름: HiggsCalc(브라우저 — globalThis에) / node에서는 module.exports
 * 조심할 것: 허브 칸(cards.js)의 같은 함수와 결과가 같아야 한다 — test/widget-box.test.js가 견줌.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.HiggsCalc = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const T = typeof globalThis.T === 'function' ? globalThis.T : require('./i18n').T;   // 화면 글 언어 — 화면은 i18n.js가 먼저, node(main · 시험)는 직접 읽음
  const DAYS = [1, 2, 3, 7, 14, 30];
  const RECENT = [3, 5, 10, 15, 30, 60, 180, 360, 720];
  const RECENT_KEY = { g: 'higgsRecentG', c: 'higgsRecentC' };

  /** 칸의 기간(일) — cards.js higgsDaysOf와 같음 */
  function daysOf(settings, id) {
    const own = Number(settings?.acctOpts?.[id]?.higgsDays), all = Number(settings?.higgsDays);
    return DAYS.includes(own) ? own : DAYS.includes(all) ? all : 1;
  }
  /** 기간 이름 — 30일은 '한 달' */
  const daysText = (d) => (d === 30 ? T('한 달') : T('{0}일', [d]));

  /** 지난 min분 동안 쓴 크레딧 합과 만든 수(전체 · 종류별) — cards.js higgsSum과 같음 */
  function sum(ledger, min, now = Date.now()) {
    const by = { v: { c: 0, g: 0 }, i: { c: 0, g: 0 }, a: { c: 0, g: 0 }, e: { c: 0, g: 0 } };
    let credits = 0, gens = 0;
    for (const r of ledger || []) {
      if (!r.at || now - r.at > min * 60000 || r.at > now + 60000) continue;
      const b = by[r.k] || by.e, n = r.n || 1;
      if (r.c < 0) { credits += -r.c * n; b.c += -r.c * n; }
      if (r.use) { gens += n; b.g += n; }
    }
    const round = (x) => Math.round(x * 100) / 100;
    for (const b of Object.values(by)) b.c = round(b.c);
    return { credits: round(credits), gens, by };
  }

  /** 구간 이름 — cards.js higgsSpanText와 같음 */
  const spanText = (m) => (m >= 60 ? T('{0}시간', [m / 60]) : T('{0}분', [m]));
  /** 칸의 최근 사용량 구간들(짧은 것부터) — cards.js higgsRecentOf와 같음 */
  function recentOf(settings, id, what) {
    const clean = (v) => (Array.isArray(v) ? [...new Set(v.map(Number).filter((m) => RECENT.includes(m)).slice(0, 4))].sort((x, y) => x - y) : []);
    const own = clean(settings?.acctOpts?.[id]?.[RECENT_KEY[what]]), all = clean(settings?.[RECENT_KEY[what]]);
    return own.length ? own : all.length ? all : [15];
  }

  /**
   * 위젯 Higgsfield 창에 보일 값 한 묶음 — 허브 칸 · 줄 목록(sidelist.js sideMeters · sideHiggsRecent)과 같은 계산
   *   { left, total, leftPct, low, days, dayText, used, made, recent:{ g, c, rg, rc }, making, limits }
   */
  function summary(a, settings, now = Date.now()) {
    const u = (a && a.usage) || {}, s0 = u.session || {};
    const ledger = Array.isArray(u.ledger) ? u.ledger : null;
    const days = ledger ? daysOf(settings, a.id) : 7;   // 내역이 아직 없으면 사이트 요약(최근 7일)
    const s = ledger ? sum(ledger, days * 1440, now) : null;
    const left = Number.isFinite(s0.left) ? s0.left : null, total = Number.isFinite(s0.total) ? s0.total : null;
    let recent = null;
    if (ledger) {
      const g = recentOf(settings, a.id, 'g')[0], c = recentOf(settings, a.id, 'c')[0];
      recent = { g, c, rg: sum(ledger, g, now).gens, rc: sum(ledger, c, now).credits };
    }
    return {
      left, total, leftPct: left != null && total > 0 ? Math.round((left / total) * 100) : null,
      low: left != null && total > 0 && left / total <= 0.1,
      days, dayText: daysText(days),
      used: s ? s.credits : Number.isFinite(u.week?.credits) ? u.week.credits : null,
      made: s ? s.gens : Number.isFinite(u.week?.gens) ? u.week.gens : null,
      recent,
      making: u.gen?.making || null, limits: u.gen?.limits || null,
    };
  }

  /**
   * 위젯 모드에서 무엇을 띄울지(설정 widgetShow — 12-16 05:30)
   *   accounts: 상태의 계정들(숨긴 계정은 없는 셈) → {
   *     mode    'both' | 'widget' | 'higgs'
   *     has     보일 Higgsfield 계정이 있음
   *     body    위젯(본체)을 띄움 — 'Higgsfield 창만'이어도 계정이 없으면 본체
   *     win     Higgsfield 창을 띄움
   *     screen  본체의 넘기는 화면에 Higgsfield 화면이 지나감('위젯만'일 때)
   *     hideInBody  본체의 목록 · 넘기는 계정 화면에서 Higgsfield 계정을 뺌(창 쪽에만 — 알림은 그대로)
   *   }  쓰는 곳: src/widget-window.js · src/widget-higgs-window.js · renderer/widget.js
   */
  function showOf(settings, accounts) {
    const m = settings && settings.widgetShow;
    const mode = m === 'widget' || m === 'higgs' ? m : 'both';
    const has = (accounts || []).some((a) => a && a.service === 'higgsfield' && !a.hidden);
    return { mode, has, body: mode !== 'higgs' || !has, win: mode !== 'widget' && has, screen: mode === 'widget' && has, hideInBody: mode !== 'widget' && has };
  }

  return { DAYS, RECENT, RECENT_KEY, daysOf, daysText, sum, spanText, recentOf, summary, showOf };
});
