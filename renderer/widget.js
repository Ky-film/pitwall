'use strict';
/**
 * renderer/widget.js — 위젯 창 화면의 첫 파일: 상태 → 위젯이 쓰는 모양(view) · 작은 조각(퍼센트 · 막대 · 단추) · 채널 화면 칸.
 *
 * 위젯 화면 전체(이 파일부터 widget-input.js까지 다섯 파일이 한 덩어리 — 12-16 정리에서 나눔, 함수 본문은 그대로):
 *   widget.js        상태 → 모양 · 작은 조각 · 채널 화면 칸(channelNodes)
 *   widget-draw.js   모양 셋 그리기(목록 · 작은 띠 · 가장 급한 하나) · 모양 표(WIDGET_STYLES) · 면(panel)
 *   widget-live.js   채널 · 캐릭터 · 돌아다니기 · 무대 · 보임/준비 알림 · 그리기(render) · 테마 · 면 상자 · 크기 알리기
 *   widget-resize.js 크기 · 투명도 막대 · 가장자리 손잡이 · 설정 단추 · 면 아래 막대 자리
 *   widget-input.js  누르기 · 끌기 · 넘기기 · 단축키 · 시작(상태 받기) · 시험 손잡이(window.__wtest)
 *
 * ▣ main이 허브와 똑같은 'state'를 보내 준다(+ feed: 가장 급한 계정·표정·바닥 시각·최근 활동)
 *   → 계정 모양(view)으로 바꾼 뒤 모양별 그리기 함수로 그린다.
 * ▣ 모양 표 WIDGET_STYLES: list(목록 280) · strip(작은 띠 40) · focus(가장 급한 하나 240) · character(캐릭터)
 *   새 모양은 표에 한 줄: draw(view, ch) → 면(#wg) 안에 넣을 자식 노드 배열 (character는 스스로 DOM을 붙잡고 다시 씀)
 *   그린 뒤 reportSize()가 실제 크기를 재서 main에 알린다(api.widgetSize).
 * ▣ 채널(12-12): 설정 '위젯 화면' 차례(목록·작업 현황·달력, 화면마다 머무는 시간)로 돌림, 사건(main 'feed:events')이 오면 끼어들어 보임.
 *   사용량 목록이 한 화면에 다 안 들어가면 목록 안에서 묶음(1/2…)이 몇 초마다 넘어감(widget-channel.js).
 *   넘기기(좌우 끌기·가로 휠·←→ / 축이 'y'인 캐릭터는 위아래): 0 = 돌리기 화면, 1..n = 계정별 세션 목록, 맨 끝 = 달력.
 *   누르기: 답 옴 사건 → 그 방을 허브에서 열기 · 다른 사건 → 그 계정 세션 페이지 · 세션 줄 → 그 방 열기.
 * ▣ 숨긴 계정은 안 보이고, 로그인 필요 계정은 '로그인'만.
 * ▣ 누르기·끌기 (12-12 22:28 다시 정함)
 *   끌기(4px 넘게) = 어디를 잡든 창 옮기기. (예전의 '가로로 끌면 넘기기'·'세로로 끌면 스크롤'은 뺌 — 옮기려다 화면이 넘어갔음)
 *   넘기기 = 화면에 뜨는 화살표 · 화면 좌우 끝 띠(축이 'y'면 위아래 끝) 누르기 · 가로 휠/Shift+휠 · ←→ 키.   스크롤 = 휠.
 *   누르기 = 세션 줄 → 그 방을 허브에서 열기 · 계정 줄 → 그 계정의 세션 화면 · 알림 화면 → 넘어감(단추는 그 방·계정 열기).
 *   두 번 누르기 · '크게 보기' 단추 · Ctrl+Shift+W = 허브로.
 * ▣ 크기는 메뉴의 크기 막대 하나로(확대 단추는 12-13 00:27 — 크기 막대와 하는 일이 겹침).
 *   캐릭터는 그림·화면 칸을 키우고 줄임, 목록·가장 급한 하나는 면을 통째로(CSS zoom).
 * ▣ 가로·세로 따로(12-16 00:33): 면(캐릭터는 보이는 몸) 가장자리 손잡이
 *   변을 끌면 그 축만, 모서리를 끌면 둘 다(비율 매이지 않음). 글자 크기는 그대로, 상자만 바뀜(좁으면 줄임표 · 낮으면 줄 수를 줄임).
 *   값은 설정 widgetBox(모양마다), 계산은 widget-box.js. 손잡이를 두 번 누르면 그 모양만 처음 크기로 — widget-resize.js.
 * ▣ 돌아다니기(캐릭터): widget-pet.js — 멈출 조건은 petCtx()(widget-live.js)가 모음.
 *
 * 실리는 곳: widget.html <script> 14개 가운데 10째(앞 widget-pet.js · 뒤 widget-draw.js)
 * 전역으로 내놓는 이름(함수): metersOf · accountView · feedOf · buildView · pctEl · moneyEl · barEl · dotEl · runEl · topBtn · toggleKeep · closeBtn · expandBtn · footEl · footToTop
 *   tipOf · channelNodes
 * 전역으로 내놓는 이름(값): PAD · wstate · pctOf · SVC_METERS · EXPAND_ICON · usd · starEl · PIN_ICON · homeH · lastEvKey · PANEL_PAD_Y
 * 조심할 것:
 *   · 다섯 파일은 모듈이 아니라 차례로 실리는 스크립트다 — 위 차례를 바꾸지 말 것. 최상위에서 바로 도는 코드(면 · 채널 · 캐릭터 만들기,
 *     사건 붙이기)는 그 파일보다 앞에 있는 이름만 바로 쓴다(예: widget-draw.js의 WIDGET_STYLES는 같은 파일의 drawList 등을 바로 읽음).
 *   · 시험(CU_WIDGET wjs: · test/preview-widget*.js)이 window.__wtest와 전역 함수를 부른다 — 이름을 바꾸면 시험도.
 */

const PAD = 14;   // 그림자 자리 — widget.css --w-pad 와 같게 (캐릭터는 0: 그림자가 그림 안에 있음)
let wstate = null;

// ─────────────────────────────────────────────────────────────
// 상태 → 위젯이 쓰는 모양
// ─────────────────────────────────────────────────────────────
/** 사용량 칸 하나 → 숫자(없으면 null). idle(5시간 창 시작 전)은 0 */
const pctOf = (c) => (c?.state === 'ok' ? Math.round(c.percent) : c?.state === 'idle' ? 0 : null);

/**
 * 계정 한도 칸들(위젯 '계정별 한도' 화면, 12-13) → [{ label, p, resetsAt }]
 *   Claude: 5시간 · 주간 · 주간 Fable / Gemini·ChatGPT: 그 서비스의 두 칸 / Antigravity: 모델 묶음마다 5시간·주간
 */
const SVC_METERS = { gemini: [T('현재'), T('주간')], chatgpt: [T('5시간'), T('주간')] };
/**
 * 계정의 한도 줄들(label · p 사용 % · resetsAt)을 서비스별로 뽑음 — Claude 5시간 · 주간 · 주간 Fable, Gemini · ChatGPT 두 줄(라벨은 읽은 값 우선), Antigravity는 모델 묶음별 5시간 · 주간. 값
 *   없는 한도는 뺌
 */
function metersOf(a) {
  const u = a.usage || {};
  const one = (label, c) => (c && c.state !== 'none' && c.state !== 'unknown' && pctOf(c) !== null ? { label, p: pctOf(c), resetsAt: c.state === 'ok' ? c.resetsAt || null : null } : null);
  const svc = a.service || 'claude';
  if (svc === 'antigravity' && Array.isArray(u.groups)) return u.groups.flatMap((g) => [one(T('{0} 5시간', [g.name]), g.session), one(T('{0} 주간', [g.name]), g.weekly)]).filter(Boolean);
  if (svc !== 'claude') { const [l1, l2] = SVC_METERS[svc] || [T('5시간'), T('주간')]; return [one(u.session?.label || l1, u.session), one(u.weekly?.label || l2, u.weekly)].filter(Boolean); }
  return [one(T('5시간'), u.session), one(T('주간'), u.weekly), one(T('주간 · Fable'), u.fable)].filter(Boolean);
}

/**
 * 계정 하나 → { id, name, status, login, loading, p5, pw, main, other, running, unread, limited, sessions, urgency, service, plan, meters, credits }
 *   main  = 큰 숫자로 보일 것: 5시간(한도 없으면 주간) { key:'5h'|'wk', label, p, resetsAt }
 *   other = 작은 글로 곁들일 다른 쪽(5시간이 main이면 주간)
 */
function accountView(a) {
  const ses = a.usage?.session, wk = a.usage?.weekly;
  const p5 = pctOf(ses), pw = pctOf(wk);
  const five = p5 !== null ? { key: '5h', label: T('5시간'), p: p5, resetsAt: ses.state === 'ok' ? ses.resetsAt : null, idle: ses.state === 'idle' } : null;
  const week = pw !== null ? { key: 'wk', label: T('주간'), p: pw, resetsAt: wk.resetsAt || null } : null;
  const sessions = a.sessions || [];
  return {
    id: a.id, name: String(a.name || T('계정')), status: a.status,
    login: a.status === 'auth',
    loading: !a.usage && a.status !== 'auth',
    error: a.status === 'error',
    p5, pw, five, week,
    main: five || week, other: five ? week : null,
    noFive: ses?.state === 'none',
    sessions, sessionsKnown: Array.isArray(a.sessions),
    running: sessions.filter((x) => x.state === 'running').length,
    unread: sessions.filter((x) => x.state === 'unread').length,
    limited: (p5 ?? 0) >= 100 || (pw ?? 0) >= 100,
    urgency: Math.max(p5 ?? -1, pw ?? -1),
    bill: a.subscription && (a.subscription.endsAt || a.subscription.nextChargeAt) ? { at: Number(a.subscription.endsAt || a.subscription.nextChargeAt), ends: !!a.subscription.endsAt } : null,   // 달력
    service: a.service || 'claude', plan: a.planLabel ? T(a.planLabel) : null,   // 요금제 라벨은 지금 언어로
    meters: metersOf(a), credits: a.usage?.credits || null,
    costs: a.usage?.costs || null,   // OpenClaw: 기간별 비용(한도 대신) — 12-14
  };
}

/** main이 붙여 준 feed가 없으면(시험 화면) 같은 규칙으로 여기서 계산 */
function feedOf(s) {
  if (s.feed) return s.feed;
  const snap = WidgetFeed.snapshot(s);
  const memo = WidgetFeed.newMemo();
  const urgent = WidgetFeed.pickUrgent(snap, memo, Date.now(), s.settings?.widgetPin || null);
  return { urgent, mood: WidgetFeed.moodOf(snap, urgent), exhaust: {}, recent: WidgetFeed.recentCounts(memo, Date.now()) };
}

/** main 상태 s를 위젯이 그릴 view로 바꿈 — 계정 줄(accountView) · 로그인이 풀린 계정은 빼고 수만 loginN으로 · Higgsfield 창이 따로 떠 있으면 본체 목록에서 뺌 · 갱신 주기 글 · 화면마다 뺄 계정 설정 반영 */
function buildView(s) {
  // 로그인이 풀린 계정은 위젯에서 뺌(12-13 04:10) — 풀렸다는 알림은 그대로 뜸
  // 띄울 위젯(widgetShow — 12-16 05:30): Higgsfield 창이 떠 있으면 본체의 목록 · 넘기는 계정 화면에서 Higgsfield를 뺌.
  //   급한 계정 · 표정 · 알림은 main(feed)이 모든 계정으로 정한 그대로. '위젯만'이면 Higgsfield는 넘기는 화면(higgs)으로 지나감
  const show = HiggsCalc.showOf(s.settings, s.accounts);
  const higgs = (s.accounts || []).filter((a) => a.service === 'higgsfield' && !a.hidden);
  const allShown = (s.accounts || []).filter((a) => !a.hidden && !(show.hideInBody && a.service === 'higgsfield')).map(accountView);
  const accounts = allShown.filter((a) => !a.login);
  const loginN = allShown.length - accounts.length;   // 로그인이 필요해 위젯에서 뺀 계정 수 — 다 빠졌을 때 '계정을 추가하세요' 대신 알맞은 안내를 하려고(12-16 검수)
  const iv = s.settings?.intervalSec || 180;
  const every = iv >= 60 ? T('{0}분마다 갱신', [iv / 60]) : T('{0}초마다 갱신', [iv]);
  const f = feedOf(s);
  // 화면마다 뺄 계정(설정 › 위젯 화면 › 화면별 계정, 12-15 19:36) — 급한 계정·표정·달력·작업 현황은 모든 계정 기준 그대로
  const hl = s.settings?.widgetHideList || {}, hp = s.settings?.widgetHidePages || {};
  return {
    accounts, loginN,
    listAccounts: accounts.filter((a) => !hl[a.id]),   // '사용량 목록'(목록·작은 띠 위젯 포함)
    pageAccounts: accounts.filter((a) => !hp[a.id]),   // '계정별 한도·세션'
    running: accounts.reduce((n, a) => n + a.running, 0),
    updated: s.lastPollAt ? T('w|{0} 갱신 · {1}', [hhmm(s.lastPollAt), iv >= 60 ? T('{0}분마다', [iv / 60]) : T('{0}초마다', [iv])]) : T('읽는 중…'),
    every,
    urgentId: f.urgent?.id || null, urgentReason: f.urgent?.reason || 'none',
    mood: f.mood || 'normal', exhaust: f.exhaust || {}, recent: f.recent,
    higgs: show.screen ? higgs : [], settings: s.settings || {},   // Higgsfield 화면(Screens.higgs) — '위젯만'일 때만
  };
}

// ─────────────────────────────────────────────────────────────
// 작은 조각
// ─────────────────────────────────────────────────────────────
const EXPAND_ICON = ['M14 4h6v6', 'M20 4l-7 7', 'M10 20H4v-6', 'M4 20l7-7'];

/** 사용률 숫자(+ 작은 %)를 level(p) 색 클래스로 — extraCls는 덧붙일 클래스 */
function pctEl(p, extraCls = '') {
  return el('span', { class: `w-pct ${level(p)}${extraCls ? ' ' + extraCls : ''}` }, [String(p), el('small', { text: '%' })]);
}
/** 비용 숫자(OpenClaw — 한도가 없어 퍼센트 대신, 12-14): '$' 작게 + 정수(10 아래는 소수 한 자리) */
function moneyEl(c, extraCls = '') {
  const v = c && Number.isFinite(c.cost) ? c.cost : null;
  const t = v == null ? '–' : v >= 1000 ? `${(v / 1000).toFixed(1)}K` : v >= 10 ? String(Math.round(v)) : v.toFixed(1);
  return el('span', { class: `w-pct w-money${extraCls ? ' ' + extraCls : ''}`, title: c?.costText || '' }, [el('small', { text: '$' }), t]);
}
const usd = (c) => (c && Number.isFinite(c.cost) ? `$${c.cost >= 10 ? Math.round(c.cost) : c.cost.toFixed(1)}` : '–');
/** 사용률 막대 — p%만큼 채움(0보다 크면 최소 2%로 보이게), kind는 막대 모양 클래스. 폭은 CSP 때문에 style 속성 대신 CSSOM으로 줌 */
function barEl(p, kind) {
  const fill = el('div', { class: `w-fill ${level(p)}` });
  fill.style.width = `${Math.max(p, p > 0 ? 2 : 0)}%`;   // CSP: style 속성 대신 CSSOM
  return el('div', { class: `w-track ${kind}` }, [fill]);
}
/** 계정 상태 점(.w-dot + a.status, 없으면 loading) */
function dotEl(a) { return el('span', { class: `w-dot ${a.status || 'loading'}` }); }
/** '작업 중 n' 표시(도는 원 + 글) — n은 지금 작업 중인 세션 수 */
function runEl(n) { return el('span', { class: 'w-run' }, [spinner(), el('span', { text: T('작업 중 {0}', [n]) })]); }
const starEl = () => el('span', { class: 'w-star', text: '★', title: T('가장 급한 계정') });

const PIN_ICON = ['M9 4h6l-1 6 4 3H6l4-3z', 'M12 13v7'];
/**
 * 윗줄 핀 = 항상 위에 고정(12-18)
 *   설정 widgetOnTop(기본 켬)을 뒤집음 — main이 위젯 · Higgsfield 창 둘 다에 적용(src/widget-window.js applyOnTop).
 *   (전에는 이 핀이 '화면 고정'이었음 → 이제 '이 화면 유지'는 화면마다 아래 진행 줄의 단추 — keepBtn)
 *   cls로 크기를 구분(기본 w-hold 13px, 그 밖 11px)
 */
function topBtn(cls = 'w-hold') {
  const on = lastSt?.widgetOnTop !== false;
  const b = el('button', {
    class: `${cls}${on ? ' on' : ''}`, type: 'button', title: on ? T('항상 위에 고정됨 — 누르면 다른 창 뒤로 갈 수 있게') : T('항상 위에 고정하기'),
    'aria-label': T('항상 위에 고정'), 'aria-pressed': String(on),
  }, [icon(PIN_ICON, cls === 'w-hold' ? 13 : 11)]);
  b.addEventListener('click', (e) => { e.stopPropagation(); api.setSettings?.({ widgetOnTop: !on }); if (lastSt) lastSt.widgetOnTop = !on; render(); });
  return b;
}
/** '이 화면 유지'를 뒤집음(설정 widgetHold — 켜면 돌리기·30초 뒤 돌아가기 없음, 12-12 03:55) — 화면마다 아래 진행 줄의 단추(Screens.progress)가 부름 */
function toggleKeep() { const on = !lastSt?.widgetHold; api.setSettings?.({ widgetHold: on }); if (lastSt) lastSt.widgetHold = on; render(); }
document.addEventListener('w-keep', toggleKeep);


/** '허브 창으로' 단추 — 누르면 toHub. 풍선말에 두 번 누르기와 단축키(맥 ⌘⇧W · 그 밖 Ctrl+Shift+W)를 안내 */
function expandBtn() {
  const b = el('button', {
    class: 'w-expand', type: 'button',
    title: T('허브 창으로 (두 번 누르기 · {0})', [document.documentElement.dataset.platform === 'darwin' ? '⌘⇧W' : 'Ctrl+Shift+W']), 'aria-label': T('허브 창으로'),
  }, [icon(EXPAND_ICON, 13)]);
  b.addEventListener('click', toHub);
  return b;
}

/** ✕ 단추(12-18) — Higgsfield 창이 있으면 위젯만 닫히고, 없으면 모두 닫혀 트레이에만 남음(main closeBody) */
function closeBtn() {
  const b = el('button', { class: 'w-expand w-close', type: 'button', title: T('위젯 닫기 (트레이에서 다시 띄울 수 있어요)'), 'aria-label': T('위젯 닫기') }, [icon(CLOSE_ICON, 12)]);
  b.addEventListener('click', (e) => { e.stopPropagation(); api.widgetClose?.(); });
  b.addEventListener('pointerdown', (e) => e.stopPropagation());   // 누름이 끌기 · 넘기기로 번지지 않게
  b.addEventListener('dblclick', (e) => e.stopPropagation());     // 두 번 누르기(허브로)로 번지지 않게
  return b;
}
const CLOSE_ICON = ['M6 6l12 12', 'M18 6L6 18'];

/**
 * 위 줄 맨 왼쪽 글자 로고(12-19 — 고른 것: 글자 로고).
 *   위젯은 자주 다시 그려서, 넣을 때마다 움직임이 처음부터 돌지 않게 logoSync로 시계에 맞춤. 좁은 띠 모양(strip)에서는 widget.css가 숨김
 */
function logoEl() {
  if (typeof LOGO_ART === 'undefined') return null;
  const s = el('span', { class: 'w-logo', 'aria-hidden': 'true' });
  s.innerHTML = LOGO_ART.word;
  return logoSync(s);
}

/** 갱신 시각이 자리가 모자라 '1:…'처럼 잘리면 통째로 숨김(자리는 그대로 — 단추가 움직이지 않게). 영어 '5 running · 1:08 AM'에서 잘렸음(12-19) */
function cutHide(t) {
  requestAnimationFrame(() => { if (t.isConnected && t.scrollWidth > t.clientWidth + 1) t.classList.add('cut'); });
  return t;
}

/** 맨 아래 줄: [작업 중 n] [목록 묶음 1/2] 갱신 시각 … [항상 위][설정][크게 보기][✕] */
function footEl(view, { running = true, group = '' } = {}) {
  return el('div', { class: 'w-foot' }, [
    logoEl(),
    running && view.running ? runEl(view.running) : null,
    group ? el('span', { class: 'w-grp', text: group }) : null,
    cutHide(el('span', { class: 'w-time w-ell', text: view.updated, title: view.every })),   // 풍선말: 'N분마다 갱신'(영어는 칸이 좁아 간격을 '3m'로만 씀)
    topBtn(),
    settingsBtn(),
    expandBtn(),
    closeBtn(),
  ]);
}

/**
 * 상태 줄(작업 중 · 갱신 · 확대·고정·크게 보기)을 맨 아래 → 맨 위로 (12-12 06:22)
 *   위젯 기본 자리가 오른쪽 아래라 윈도우 바탕 화면 알림이 그 줄을 덮었음. 그리는 함수는 그대로 두고 그린 뒤 옮김.
 */
function footToTop() {
  const f = panel.querySelector(':scope > .w-foot');
  if (f && panel.firstElementChild !== f) panel.prepend(f);
  f?.classList.add('top');
}

/** 마우스를 올리면 보일 자세한 글 */
function tipOf(a) {
  if (a.login) return T('{0}\n허브 창에서 로그인하세요', [a.name]);
  const parts = [a.name];
  if (a.five) parts.push(T('5시간 {0}%{1}', [a.five.p, a.five.resetsAt ? ` · ${leftReset(a.five.resetsAt)}` : a.five.idle ? T(' · 시작 전') : '']));
  else if (a.noFive) parts.push(T('5시간 한도 없음'));
  if (a.week) parts.push(T('주간 {0}%{1}', [a.week.p, a.week.resetsAt ? ` · ${leftReset(a.week.resetsAt)}` : '']));
  if (a.running) parts.push(T('작업 중 {0}', [a.running]));
  if (a.error) parts.push(T('읽기 실패 · 이전 값 표시 중'));
  return parts.join('\n');
}

/**
 * 목록·가장 급한 하나에서 평소 화면이 아닐 때: 채널 화면(.sc)을 평소 높이에 맞춘 칸에 + 아래 줄
 *   (창 크기가 화면마다 흔들리지 않게 평소 화면 높이를 기억해 둠)
 */
const homeH = {};
let lastEvKey = '';   // 지금 그린 알림(같은 알림을 다시 그리는지 가림)
function channelNodes(style, view, ch) {
  const box = el('div', { class: 'w-chan' });
  // 세로를 정해 둔 면(boxed-h)이면 칸이 남은 높이를 채움(CSS) — 아니면 평소 화면 높이에 맞춤
  if (!curBox.h) box.style.height = `${Math.max(150, (homeH[style] || 180) - 2 * PANEL_PAD_Y[style])}px`;
  // 넘겨 보는 계정 쪽(1..n)도 '한도·세션'에서 켠 계정만 — 전에는 저절로 도는 화면만 걸러져, 손으로 넘기면 끈 계정이 그대로 나왔음(12-16 00:21)
  const n = Screens.pagesOf(view).length;
  // 알림·경고는 위 줄에 붙이지 않고 가운데 무대(사건 색 테두리·빛)에 — 캐릭터 화면처럼 (12-12 06:06)
  if (ch.screen === 'event') {
    box.classList.add('ev-stage');
    // 같은 알림을 다시 그릴 때(세션·사용량을 새로 읽을 때마다)는 나타나는 움직임을 다시 돌리지 않음
    //   (12-13 10:12 — 20초마다 등장 움직임이 다시 돌았음)
    const key = `${ch.event?.type}|${ch.event?.shownAt}`;
    if (key === lastEvKey) box.classList.add('ev-same');
    lastEvKey = key;
  }
  const sc = ch.screen === 'event' ? Screens.event(ch.event, view)
    : ch.screen === 'calendar' || (ch.screen === 'page' && ch.page > n) ? Screens.calendar(view)
    : ch.screen === 'page' ? Screens.page(view, ch.page, 'x', ch.page, n + 2)
    : ch.screen === 'account' ? Screens.account(view, ch.sub || 0)
    : ch.screen === 'higgs' ? Screens.higgs(view, ch.sub || 0)
    : ch.screen === 'home' ? Screens.home(view)
    : Screens.status(view);
  if (ch.screen !== 'event') { const pr = Screens.progress(ch); if (pr) sc.append(pr); }   // 지금 어디·다음이 무엇(12-13) · 세션 화면은 돌아가기까지
  box.append(sc);
  return [box];
}
const PANEL_PAD_Y = { list: 6, focus: 9 };
