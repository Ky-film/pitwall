'use strict';
/**
 * renderer/settings-svc.js — 설정 › 서비스 탭(고르는 줄 SVC_ITEMS · renderSvc · setSvc · OpenClaw 줄)과
 *   계정별 값 묶음(칸에서 눌러 바꾸는 값을 설정에서도 — ACCT_SCOPES · renderAcctScopes · Higgsfield 전체 기본).
 * 실리는 곳: index.html <script> 24개 가운데 18째(앞 settings-render.js · 뒤 settings-init.js)
 * 전역으로 내놓는 이름(함수): renderSvc · setSvc · renderSvcOpenclaw · scopeSelect · scopeSpans · higgsValueRows · higgsAllShown · renderHiggsAll
 *   rebuildKeepingFocus · renderAcctScopes · renderAcctScope
 * 전역으로 내놓는 이름(값): isClaudeAcct · SVC_ITEMS · svcPick · svcKey · scopeTag · scopeRow · SPAN_ROWS_MAX · hasSessHours · ACCT_SCOPES · scopePicked
 * 조심할 것: SVC_ITEMS · ACCT_SCOPES는 실릴 때 isClaudeAcct · hasSessHours를 바로 읽으므로 이 파일 안에서 그보다 아래로 옮기지 말 것.
 *   저장은 칸 메뉴와 같은 함수(cards.js saveAcctOpt · cards-higgs.js saveHiggsRecent) — 새 저장 키는 없다.
 */

// ─────────────────────────────────────────────────────────────
// 설정 › 서비스 (12-16 05:30 — 시안 S1 나 · S2 나)
//   "힉스필드를 따로뺄꺼면 부속 중메뉴 정도로 … 나중에 비슷한 세부설정이 필요한 다른 서비스들도 들어갈수있게" · "흩어져있는것보다 모아잇는게 낫지않아?"
//   탭 안 위쪽의 고르는 줄(#svc-pick)에서 하나를 고르면, index.html에서 data-svc가 그 열쇠인 묶음만 보인다.
//   서비스를 더하는 법: ① 아래 SVC_ITEMS에 한 줄 ② index.html에 <section class="set-group" data-tab="svc" data-svc="열쇠"> 묶음
//                      ③ 그 묶음의 줄은 다른 줄처럼 renderSettings(값 채우기) · initSettings(저장)에 연결
// ─────────────────────────────────────────────────────────────
const isClaudeAcct = (a) => !a.service || a.service === 'claude';   // 서비스 값이 없는 옛 계정은 Claude
/** 고르는 줄의 항목 — [열쇠(data-svc), 이름, 이 항목이 보이려면 있어야 하는 계정] 차례대로 놓임. 그런 계정이 하나도 없으면 항목이 빠짐(숨긴 계정도 셈) */
const SVC_ITEMS = [
  ['api', T('API 사용량'), isClaudeAcct],                                                    // 콘솔(API) 로그인은 Claude 칸에만 있음
  ['code', 'Claude Code · Codex', (a) => isClaudeAcct(a) || a.service === 'chatgpt'],     // Claude Code는 Claude 칸, Codex는 ChatGPT 칸에 붙음
  ['higgs', 'Higgsfield', (a) => a.service === 'higgsfield'],
  ['openclaw', 'OpenClaw', (a) => a.service === 'openclaw'],
];
/** 고른 서비스 — 이 컴퓨터에만 기억(탭 기억 setTab과 같은 자리). 고른 것이 지금 없는 항목이면 보이는 첫 항목 */
let svcPick = (() => { try { return localStorage.getItem('setSvc') || ''; } catch { return ''; } })();
let svcKey = null;
/** 고르는 줄과 묶음 보이기 — 계정이 바뀔 때마다(renderSettings) · 고를 때(setSvc) */
function renderSvc(s) {
  const accs = s?.accounts || [];
  const items = SVC_ITEMS.filter(([, , has]) => accs.some(has));
  const box = $('#svc-pick'), key = items.map(([id]) => id).join(',');
  if (key !== svcKey) {   // 항목이 달라졌을 때만 버튼을 다시 지음
    svcKey = key;
    box.replaceChildren(...items.map(([id, label]) => el('button', { type: 'button', role: 'radio', 'data-v': id, text: label })));
  }
  const cur = items.some(([id]) => id === svcPick) ? svcPick : (items[0]?.[0] || '');
  setSeg('svc-pick', cur);
  box.hidden = !items.length;
  $('#svc-empty').hidden = items.length > 0;
  for (const g of $$('.set-pane > [data-svc]')) g.classList.toggle('svc-on', g.dataset.svc === cur);
}
/** 서비스 고르기(고르는 줄의 버튼 · 옛 Higgsfield 탭으로 오던 길) */
function setSvc(id) {
  svcPick = id;
  try { localStorage.setItem('setSvc', id); } catch {}
  if (state) renderSvc(state);
  scheduleFitWindow?.();
}
/**
 * 서비스 › OpenClaw: 계정마다 한 줄 — 이름 · 지금 주소 · [게이트웨이 주소 바꾸기…] [다시 연결].
 *   두 버튼은 계정 칸 ⋯ 메뉴(app-menu.js openMenu)의 같은 이름 항목과 같은 함수를 부른다(openclawAddressModal → api.openclawConnect · api.login).
 */
function renderSvcOpenclaw(s) {
  const box = $('#svc-openclaw');
  const list = (s.accounts || []).filter((a) => a.service === 'openclaw');
  const key = JSON.stringify(list.map((a) => [a.id, a.name, a.gatewayUrl || '']));
  if (box.dataset.key === key) return;   // 내용이 같으면 다시 짓지 않음
  box.dataset.key = key;
  box.replaceChildren(...list.map((a) => el('div', { class: 'set-row svc-row' }, [
    el('span', { class: 'set-k', text: a.name || 'OpenClaw', title: a.name || '' }),
    el('span', { class: 'svc-val', text: a.gatewayUrl || T('이 컴퓨터(본체)'), title: a.gatewayUrl ? T('게이트웨이 주소 {0}', [a.gatewayUrl]) : T('주소가 비어 있어 이 컴퓨터의 OpenClaw 명령으로 읽어요') }),
    el('span', { class: 'svc-btns' }, [
      el('button', { class: 'btn small', type: 'button', text: T('게이트웨이 주소 바꾸기…'), onclick: () => openclawAddressModal(a.gatewayUrl || '', (url) => api.openclawConnect(a.id, url)) }),
      el('button', { class: 'btn small ghost', type: 'button', text: T('다시 연결'), onclick: () => api.login(a.id, false) }),
    ]),
  ])));
}

// ─────────────────────────────────────────────────────────────
// 계정별 값 — 칸에서 눌러 바꾸는 값을 설정에서도 (12-16 09:40)
//   칸의 밑줄 친 값(cards.js pickVal)과 같은 저장 값(settings.acctOpts[계정 id])을 읽고 쓴다 — 새 저장 키는 없다.
//     세션 › 계정별 표시 기간(#acct-sess)                    acctOpts[id].sessionWindowHours — 없으면 전체 기본(sessionWindowHours, 같은 묶음의 '표시 기간')
//     서비스 › API 사용량 › 계정별 최근 사용량(#acct-api)    acctOpts[id].recentSpans — 없으면 전체 기본(recentSpans, 같은 묶음의 '줄 수 · 구간')
//     서비스 › Higgsfield › 사용량 표시(#acct-higgs)         acctOpts[id].higgsDays · higgsRecentG · higgsRecentC — 없으면 전체 기본(settings의 같은 이름), 그것도 없으면 1일 · 15분 한 줄씩
//       Higgsfield의 전체 기본 묶음(#higgs-all)은 계정이 둘 이상일 때만 보인다(12-16 10:55 시안 7 나) — 아래 higgsAllShown · renderHiggsAll
//   묶음 하나 = 계정 고르는 줄 → 값 줄(줄마다 '전체 기본'인지 '이 계정만'인지 표시) → 기본으로 되돌리기.
//   저장은 칸 메뉴와 같은 함수(cards.js saveAcctOpt · cards-higgs.js saveHiggsRecent) → saveSettings → 이 묶음(renderSettings)과 칸(app.js colSig의 acctOpts)이 함께 다시 그려진다.
//   칸에서 바꿔도 같은 길로 여기가 따라온다.
//   묶음을 더하는 법: 아래 ACCT_SCOPES에 한 항목 + index.html에 <div class="acct-scope" id="acct-열쇠-wrap"> 안의 <div id="acct-열쇠" class="acct-scope-box">.
// ─────────────────────────────────────────────────────────────
/** 줄의 표시: 이 계정만 따로 정했으면 '이 계정만'(강조), 아니면 무엇을 따르는지(base — '전체 기본' · '기본값') */
const scopeTag = (own, base) => el('span', { class: `scope-tag${own ? ' own' : ''}`, text: own ? T('이 계정만') : base });
/** 값 줄: 이름 [표시] ……… [조절 칸…] — 표시는 이름 바로 옆에(조절 칸이 여러 개여서 줄이 바뀌어도 이름과 함께 있게) */
const scopeRow = (label, own, base, controls, tip) => el('div', { class: 'set-row', title: tip || null },
  [el('span', { class: 'scope-k' }, [el('span', { class: 'set-k', text: label }), scopeTag(own, base)]), el('span', { class: 'scope-ctl' }, controls)]);
/** 고르는 칸 하나 — options: [값, 글, 못 고름?]. f = 다시 그린 뒤 초점을 되찾을 이름(data-f) */
function scopeSelect(f, options, value, onpick, label) {
  const sel = el('select', { 'data-f': f, id: `acct-${f}`, 'aria-label': label }, options.map(([v, t, off]) => {
    const o = el('option', { value: String(v), text: t });
    o.disabled = !!off;
    return o;
  }));
  sel.value = String(value);
  sel.addEventListener('change', () => onpick(sel.value));
  return el('span', { class: 'sel' }, [sel]);
}
const SPAN_ROWS_MAX = 4;   // 구간 줄 수 한도 — 칸 메뉴 · src/store.js 정규화와 같음
/**
 * 구간 줄 편집 — 줄마다 [구간 ▾][빼기], 끝에 [줄 더하기](4줄까지). 칸 메뉴의 '구간 바꾸기 · 줄 더하기 · 이 줄 빼기'와 같은 일.
 *   choices 고를 수 있는 값(분) · text 값 → 글 · unique 같은 구간을 두 줄에 못 씀(Higgsfield) · next(spans) 더할 구간 · save(구간 목록)
 */
function scopeSpans(f, spans, choices, text, { unique = false, next, save, name }) {
  const chips = spans.map((m, i) => el('span', { class: 'span-chip' }, [
    scopeSelect(`${f}-${i}`, choices.map((v) => [v, text(v), unique && v !== m && spans.includes(v)]), m, (v) => { const n = [...spans]; n[i] = Number(v); save(n); }, T('{0} {1}번째 줄', [name, i + 1])),
    spans.length > 1 ? el('button', {
      class: 'icon-btn span-x', type: 'button', 'data-f': `${f}-x${i}`, title: T('이 줄 빼기'), 'aria-label': T('{0} {1}번째 줄 빼기', [name, i + 1]),
      onclick: () => save(spans.filter((_, k) => k !== i)),
    }, [icon(ICON.close, 10)]) : null,
  ]));
  const full = spans.length >= SPAN_ROWS_MAX;
  const add = el('button', {
    class: 'btn small span-add', type: 'button', 'data-f': `${f}-add`, id: `acct-${f}-add`, text: T('줄 더하기'),
    title: full ? T('최대 {0}줄', [SPAN_ROWS_MAX]) : T('{0} 줄 더하기', [name]), onclick: () => save([...spans, next(spans)]),
  });
  add.disabled = full;
  return el('span', { class: 'recent-picks', id: `acct-${f}` }, [...chips, add]);
}
/** 세션 머리에 'N시간 안'이 있는 서비스 — 크레딧 내역(Higgsfield) · 최근 대화(Gemini) · 최근순(OpenClaw) 목록은 기간을 고르지 않음(cards-sessions.js sessionsBlock) */
const hasSessHours = (a) => !['higgsfield', 'gemini', 'openclaw'].includes(a.service);
/**
 * 묶음 정의 — has: 이 값이 있는 계정 · keys: acctOpts에서 이 묶음이 맡는 열쇠(되돌리기는 이 열쇠들을 지움) · base(st, s): 따르는 전체 기본값(바뀌면 다시 그림)
 *   resetTip: 되돌리기 버튼 풍선말(글 또는 s → 글) · rows(a, o, s): 그 계정의 값 줄들(o = acctOpts[a.id] — 따로 정한 값만 들어 있음, s = 지금 상태)
 */
const ACCT_SCOPES = {
  sess: {
    has: hasSessHours, keys: ['sessionWindowHours'], base: (st) => [st.sessionWindowHours],
    resetTip: T('이 계정만의 값을 지우고 전체 기본을 따라요'),
    rows: (a, o) => [scopeRow(T('표시 기간'), o.sessionWindowHours != null, T('전체 기본'), [
      scopeSelect('sess-hours', SESS_HOURS.map((h) => [h, h === 24 ? T('하루') : hoursText(h)]), sessHoursFor(a.id), (h) => saveAcctOpt(a.id, { sessionWindowHours: Number(h) }), T('{0} 세션 표시 기간', [a.name])),
    ], T('이 계정의 칸에만 적용돼요'))],
  },
  api: {
    has: isClaudeAcct, keys: ['recentSpans'], base: (st) => [st.recentSpans],
    resetTip: T('이 계정만의 구간을 지우고 전체 기본을 따라요'),
    rows: (a, o) => [scopeRow(T('구간'), !!o.recentSpans, T('전체 기본'), [
      scopeSpans('api-spans', spansFor(a.id), RECENT_CHOICES, recentLabel, {
        name: T('최근 사용량'), next: (sp) => RECENT_CHOICES.find((m) => !sp.includes(m)) || 60, save: (n) => saveAcctOpt(a.id, { recentSpans: n }),
      }),
    ], T('이 계정 칸에 표시할 API 최근 사용량 줄이에요. 줄마다 구간을 고르고 4줄까지 둘 수 있어요'))],
  },
  higgs: {
    // 따르는 값: 전체 기본 묶음이 보이면 '전체 기본', 아니면(계정 하나 · 저장된 전체 기본 없음) '기본값'(1일 · 15분 한 줄씩)
    has: (a) => a.service === 'higgsfield', keys: ['higgsDays', 'higgsRecentG', 'higgsRecentC'], base: (st, s) => [st.higgsDays, st.higgsRecentG, st.higgsRecentC, higgsAllShown(s)],
    resetTip: (s) => (higgsAllShown(s) ? T('이 계정만의 기간 · 구간을 지우고 전체 기본을 따라요') : T('이 계정의 기간 · 구간을 기본값(1일 · 15분 한 줄씩)으로 되돌려요')),
    rows: (a, o, s) => higgsValueRows(higgsAllShown(s) ? T('전체 기본') : T('기본값'), {
      f: 'higgs', who: a.name, own: (k) => o[k] != null, days: higgsDaysOf(a.id), spans: (what) => higgsRecentOf(a.id, what),
      // 고른 값은 전체 기본과 같아도 이 계정의 값으로 남김(세션 · API와 같은 규칙) — 지우는 것은 '기본으로 되돌리기'
      saveDays: (d) => saveAcctOpt(a.id, { higgsDays: d }), saveSpans: (what, n) => saveHiggsRecent(a, what, n),
    }),
  },
};
/**
 * Higgsfield 값 줄 셋(사용 · 생성 기간 / 생성 개수 구간 / 사용 크레딧 구간) — 계정 묶음과 전체 기본 묶음이 같이 씀.
 *   base = 표시 글('전체 기본' · '기본값') · v = { f(조절 칸 id 앞머리) · who(풍선말의 이름) · own(k) 따로 정했나 · days · spans(what) · saveDays · saveSpans }
 */
function higgsValueRows(base, v) {
  return [
    scopeRow(T('사용 · 생성 기간'), v.own('higgsDays'), base, [
      scopeSelect(`${v.f}-days`, HIGGS_DAYS.map((d) => [d, d === 30 ? T('한 달') : T('{0}일', [d])]), v.days, (d) => v.saveDays(Number(d)), T('{0} 사용 · 생성 기간', [v.who])),
    ], T('칸의 동그라미 \'N일 사용 · N일 생성\'을 계산하는 기간')),
    ...[['g', T('생성 개수 구간')], ['c', T('사용 크레딧 구간')]].map(([what, label]) => scopeRow(label, v.own(HIGGS_RECENT_KEY[what]), base, [
      scopeSpans(`${v.f}-${what}`, v.spans(what), HIGGS_RECENT, higgsSpanText, {
        unique: true, name: `${v.who} ${label}`, next: (sp) => higgsNextSpan(sp, sp[sp.length - 1]), save: (n) => v.saveSpans(what, n),
      }),
    ], T('\'15분 동안 {0}\'처럼 칸의 \'최근 사용량\'에 표시할 줄이에요. 짧은 구간부터 정렬돼요', [what === 'g' ? T('생성 개수') : T('사용 크레딧')]))),
  ];
}
/**
 * Higgsfield '전체 기본' 묶음을 보이나(12-16 10:55 시안 7 나) — Higgsfield 계정이 둘 이상일 때.
 *   계정이 하나로 줄어도 저장된 전체 기본은 지우지 않고 그대로 따르므로(cards.js higgsDaysOf · higgsRecentOf), 그 값이 1일 · 15분과 다르면
 *   묶음을 계속 보인다 — 칸의 값을 정하는 설정이 화면에서 사라져 바꿀 수 없게 되지 않도록. 기본과 같으면(= 아무 영향 없음) 숨김.
 */
function higgsAllShown(s) {
  const st = s?.settings || {};
  const isDefault = (st.higgsDays == null || Number(st.higgsDays) === 1)
    && ['higgsRecentG', 'higgsRecentC'].every((k) => st[k] == null || (Array.isArray(st[k]) && st[k].length === 1 && Number(st[k][0]) === 15));
  return (s?.accounts || []).filter((a) => a.service === 'higgsfield').length >= 2 || !isDefault;
}
/** Higgsfield '전체 기본' 묶음 그리기 — settings.higgsDays · higgsRecentG · higgsRecentC를 바로 저장(saveSettings). 계정 묶음과 같은 줄 꼴 */
function renderHiggsAll(s) {
  const box = $('#higgs-all'), wrap = $('#higgs-all-wrap'), head = $('#acct-higgs-h');
  if (!box || !wrap) return;
  const on = higgsAllShown(s), st = s.settings || {};
  wrap.hidden = !on;
  if (head) head.hidden = !on;
  if (!on) { box.replaceChildren(); box.dataset.sig = ''; return; }
  // 계정 id 없이 읽으면 전체 기본(없으면 1일 · 15분)이 나옴
  rebuildKeepingFocus(box, JSON.stringify([st.higgsDays, st.higgsRecentG, st.higgsRecentC]), () => higgsValueRows(T('전체 기본'), {
    f: 'higgs-all', who: T('전체 기본'), own: () => false, days: higgsDaysOf(null), spans: (what) => higgsRecentOf(null, what),
    saveDays: (d) => saveSettings({ higgsDays: d }),
    saveSpans: (what, n) => saveSettings({ [HIGGS_RECENT_KEY[what]]: [...new Set(n)].sort((x, y) => x - y).slice(0, SPAN_ROWS_MAX) }),
  }));
}
/**
 * 묶음 안을 다시 짓기 — 보이는 것(sig)이 달라졌을 때만(고르는 칸이 열려 있는 동안 상태가 와도 닫히지 않게), 다시 지으면 초점을 같은 칸(data-f)으로 되돌림.
 *   다시 지었으면 true
 */
function rebuildKeepingFocus(box, sig, build) {
  if (box.dataset.sig === sig) return false;
  box.dataset.sig = sig;
  const keep = box.contains(document.activeElement) ? document.activeElement.dataset.f : null;
  box.replaceChildren(...build());
  if (keep) box.querySelector(`[data-f="${keep}"]:not(:disabled)`)?.focus();
  scheduleFitWindow?.();
  return true;
}
const scopePicked = {};   // 묶음 열쇠 → 고른 계정 id(앱을 켜 둔 동안만 — 없거나 그 계정이 사라졌으면 첫 계정)
function renderAcctScopes(s) { for (const key of Object.keys(ACCT_SCOPES)) renderAcctScope(key, s); renderHiggsAll(s); }
/** 묶음 하나 그리기 — 계정 고르는 줄 → 값 줄 → 기본으로 되돌리기. 보이는 것이 달라졌을 때만 다시 짓는다(rebuildKeepingFocus) */
function renderAcctScope(key, s) {
  const def = ACCT_SCOPES[key], box = $(`#acct-${key}`), wrap = $(`#acct-${key}-wrap`);
  if (!box || !wrap) return;
  const st = s.settings || {}, opts = st.acctOpts || {};
  const accs = (s.accounts || []).filter(def.has);
  wrap.hidden = !accs.length;
  if (!accs.length) { box.replaceChildren(); box.dataset.sig = ''; return; }
  const a = accs.find((x) => x.id === scopePicked[key]) || accs[0];
  const own = (x) => def.keys.some((k) => opts[x.id]?.[k] != null);
  const sig = JSON.stringify([accs.map((x) => [x.id, x.name, def.keys.map((k) => opts[x.id]?.[k] ?? null)]), a.id, def.base(st, s)]);
  rebuildKeepingFocus(box, sig, () => {
    const reset = el('button', {
      class: 'btn small', type: 'button', 'data-f': 'reset', id: `acct-${key}-reset`, text: T('기본으로 되돌리기'),
      title: typeof def.resetTip === 'function' ? def.resetTip(s) : def.resetTip,
      onclick: () => saveAcctOpt(a.id, Object.fromEntries(def.keys.map((k) => [k, null]))) });
    reset.disabled = !own(a);
    return [
      el('div', { class: 'set-row' }, [el('label', { class: 'set-k', for: `acct-${key}-pick`, text: T('계정') }),
        // 따로 정한 계정은 목록에서도 알아보게
        scopeSelect(`${key}-pick`, accs.map((x) => [x.id, `${x.name}${own(x) ? T(' · 이 계정만') : ''}`]), a.id, (id) => { scopePicked[key] = id; if (state) renderAcctScope(key, state); }, T('값을 볼 계정'))]),
      ...def.rows(a, opts[a.id] || {}, s),
      el('div', { class: 'set-row btn-row' }, [reset]),
    ];
  });
}
