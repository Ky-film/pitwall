'use strict';
/**
 * renderer/cards.js — 계정 칸 하나(.col)를 짓는다: column(a)이 머리 · 로그인/오류 띠 · 한도 그림 · 구독 줄 · 묶음들을 차례로 붙임.
 *   칸 너비에 따라 보이는 정보량은 CSS 컨테이너 쿼리가 고른다(좁음/보통/넓음 세 가지 글을 다 넣어 둠).
 *   세션 목록이 몇 줄 보일지는 layout.js(fitList)가 칸 높이를 재서 정한다.
 *   이 파일: 칸 공통 값(세션 줄 높이 · 줄 수 · 늘어난 양 글) · 칸마다 정하는 값(acctOpts — 최근 구간 · 세션 기간)과 그 메뉴 ·
 *            칸 짜기(column) · 칸 너비/높이 · 넓은 Higgsfield 두 단 · 자리 이름(tagSlots) · 접기(foldable) ·
 *            Higgsfield 기간 · 구간 계산(아래 '조심할 것') · 요금제 꼬리표 · 상태 글.
 *   같은 일의 나머지 파일(12-16 정리에서 나눔 — 함수 본문은 그대로 옮김):
 *     cards-meters.js 한도 그림(막대 · 동그라미 · 숫자 동그라미) · cards-setup.js 처음 준비 안내(안티그래비티 · OpenClaw) ·
 *     cards-higgs.js Higgsfield 묶음 · cards-api.js 이름·값 줄 · 듀엣 · 구독 줄 · API 묶음 · cards-sessions.js 세션 목록 · 열기 동작
 * 실리는 곳: index.html <script> 24개 가운데 2째(앞 util.js · 뒤 cards-meters.js)
 * 전역으로 내놓는 이름(함수): readRowH · saveAcctOpt · openRecentMenu · sessHoursPick · openSessHoursMenu · trendText · trendChip · togglePart · column · colSpanOf
 *   colRowsOf · splitWide · tagSlots · foldable · higgsSum · higgsRecentOf · planColorClass · planChip · showPlanMenu · shortOrg · statusText
 * 전역으로 내놓는 이름(값): PLAN_KO · SESS_ROW_H · SESS_MIN_ROWS · sessRows · TREND_SPAN · RECENT_CHOICES · SESS_HOURS · hoursText · acctOpt · spansFor
 *   sessHoursFor · pickVal · PART_NAMES · partOff · SERVICE_LABEL · SERVICE_METERS · colSpanDefault · colRowsDefault · HIGGS_DAYS · higgsDaysOf
 *   HIGGS_RECENT · HIGGS_RECENT_KEY · higgsSpanText · PLAN_CHOICES
 * 조심할 것:
 *   · test/widget-box.test.js가 이 파일의 글에서 HIGGS_DAYS · higgsDaysOf · higgsSum · HIGGS_RECENT · HIGGS_RECENT_KEY ·
 *     higgsSpanText · higgsRecentOf를 정규식으로 떼어 가 위젯 쪽(higgs-calc.js)과 견준다 — 이 일곱은 이 파일에, 지금 꼴
 *     (const는 한 줄 · 함수는 줄 첫머리의 `}`로 끝남) 그대로 둘 것. 그래서 higgsDaysOf 한 줄은 200자를 넘어도 펴지 않았다.
 *   · 칸이 state에서 새 값을 읽게 고치면 app.js boardSigBase · colSig에도 넣을 것(빠뜨리면 그 값이 바뀌어도 칸이 옛 모습 — test/perf.sh reuse).
 *   · 바깥에서 온 글자(계정 이름 · 오류 · 세션 제목)는 el()의 text로만 넣는다(util.js).
 */

const PLAN_KO = { Ultra: T('울트라'), Max: T('맥스'), Pro: T('프로'), Team: T('팀'), Enterprise: T('엔터프라이즈'), Free: T('무료') };
let SESS_ROW_H = 20;            // 세션 한 줄 높이(px) — CSS --row-h 를 따름(윈도우·맥 테마는 28·24px, themes.css). layout.js 가 이 값으로 줄 수를 셈
/** 지금 테마의 세션 줄 높이(--row-h)를 읽어 SESS_ROW_H 에 맞춘다. 바뀌었으면 true */
function readRowH() {
  const v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--row-h'));
  if (!(v > 0) || v === SESS_ROW_H) return false;
  SESS_ROW_H = v;
  return true;
}
// 테마(data-look)가 바뀌면 줄 높이를 다시 읽고, 보이는 줄 수를 다시 셈(layout.js fitList)
new MutationObserver(() => {
  if (readRowH() && typeof fitList === 'function') requestAnimationFrame(() => { for (const l of document.querySelectorAll('#board .sess-list')) fitList(l); });
}).observe(document.documentElement, { attributes: true, attributeFilter: ['data-look', 'data-mode'] });
const SESS_MIN_ROWS = 5;        // 세션 기본 개수의 기본값 — 설정 sessRows(1~10)가 있으면 그것 (12-11 21:31)
/** 세션 줄을 몇 개까지 보일지 (그 뒤는 '+n개 더보기') */
const sessRows = () => Math.max(1, Math.min(10, Number(state?.settings?.sessRows) || SESS_MIN_ROWS));

/**
 * 'N분 동안 늘어난 양' 글 — 1시간 +12% (앱을 켠 지 N분이 안 됐으면 실제 잰 시간: 20분 +5%) (12-12 06:20)
 *   g: src/usage-trend.js grow() 결과 · unit: '%' 또는 '$'
 */
const TREND_SPAN = (m) => (m >= 60 && m % 60 === 0 ? T('{0}시간', [m / 60]) : m >= 60 ? T('{0}시간 {1}분', [Math.floor(m / 60), m % 60]) : T('{0}분', [m]));

// ── 칸마다 정하는 '최근 사용량' 구간과 '세션 보일 시간'
//    값은 settings.acctOpts[계정id], 없으면 설정 창의 기본값.
//    고를 수 있는 값은 src/store.js RECENT_SPANS · SESSION_HOURS와 같아야 함.
const RECENT_CHOICES = [5, 15, 30, ...Array.from({ length: 24 }, (_, i) => (i + 1) * 60)];
const SESS_HOURS = [1, 3, 6, 12, 24, 72, 96, 120];
const hoursText = (h) => (h >= 48 && h % 24 === 0 ? T('{0}일', [h / 24]) : T('{0}시간', [h]));
const acctOpt = (id) => state?.settings?.acctOpts?.[id] || {};
/** 이 계정의 '최근 사용량' 구간(분) 목록 — 계정별 값(acctOpts.recentSpans) → 전체 설정 recentSpans → 기본 [60] 순으로, 최대 4개 */
const spansFor = (id) => {
  const ok = (v) => (Array.isArray(v) && v.length ? v.map(Number).slice(0, 4) : null);
  return ok(acctOpt(id).recentSpans) || ok(state?.settings?.recentSpans) || [60];
};
const sessHoursFor = (id) => Number(acctOpt(id).sessionWindowHours) || Number(state?.settings?.sessionWindowHours) || 24;
/** 이 칸만의 값 바꾸기 — patch의 값이 null이면 그 값을 지워 기본값을 따름 */
function saveAcctOpt(id, patch) {
  const all = { ...(state?.settings?.acctOpts || {}) };
  const cur = { ...(all[id] || {}) };
  for (const [k, v] of Object.entries(patch)) { if (v == null) delete cur[k]; else cur[k] = v; }
  if (Object.keys(cur).length) all[id] = cur; else delete all[id];
  return saveSettings({ acctOpts: all });   // 저장이 끝난 뒤 이어서 할 일이 있을 때 기다릴 수 있게
}
/**
 * 바꿀 수 있는 값 표시 — 칸의 글 가운데 '누르면 고를 수 있는 값'(숫자 + 단위)만 감싸, 평소에도 가는 점선 밑줄을 둔다(css/09-menu.css .pv).
 *   누르는 자리는 그대로 바깥 글 전체(.pick · .rg-pick)이고 밑줄만 값에 긋는다('1일 사용'에서 '1일'만).
 *   쓰는 곳: 세션 머리 'N시간 안' · API '최근 N' · Higgsfield 'N일 사용 · 생성' · 'N분 동안 …' · 옆 목록의 같은 값(sidelist.js).
 *   같은 값은 설정 창에서도 바꾼다(settings-svc.js '계정별 값').
 */
const pickVal = (text) => el('span', { class: 'pv', text });
/** '최근 N' 줄 이름을 누르면 — 그 줄의 구간 바꾸기 · 줄 더하기/빼기 · 기본값으로 */
function openRecentMenu(a, i, anchor) {
  const spans = spansFor(a.id), own = !!acctOpt(a.id).recentSpans;
  const set = (next) => { closeMenu(); saveAcctOpt(a.id, { recentSpans: next }); };
  showMenu(anchor, [
    el('div', { class: 'menu-head', text: T('{0} — 최근 사용량 {1}번째 줄', [a.name, i + 1]) }),
    el('div', { class: 'menu-grid' }, RECENT_CHOICES.map((m) => el('button', {
      class: m === spans[i] ? 'checked' : '', text: TREND_SPAN(m),
      onclick: () => { const next = [...spans]; next[i] = m; set(next); },
    }))),
    spans.length < 4 ? el('button', { text: T('줄 더하기'), onclick: () => set([...spans, RECENT_CHOICES.find((m) => !spans.includes(m)) || 60]) }) : null,
    spans.length > 1 ? el('button', { text: T('이 줄 빼기'), onclick: () => set(spans.filter((_, k) => k !== i)) }) : null,
    own ? el('button', { text: T('기본값 따르기'), onclick: () => set(null) }) : null,
    el('div', { class: 'menu-note', text: own ? T('이 칸에만 적용 중이에요. 기본값은 설정 › 플랫폼 › API 사용량에서 바꾸세요.') : T('고르면 이 칸에만 적용돼요. 기본값은 설정 › 플랫폼 › API 사용량에서 바꾸세요.') }),
  ]);
}
/**
 * 세션 머리의 'N시간 안' 글 — 누르면 고르기. 단추(button)가 아니라 글(span)로: 칸이 좁으면 머리 글이 '…'로 잘리는데
 *   단추는 통째로 사라져서(윈도우·맥 꼴에서 '세션 · …'만 남음). 머리를 누르면 접히는 것과 따로(toggle이 .pick은 건너뜀).
 */
function sessHoursPick(accountId, hours) {
  const go = (e) => { e.stopPropagation(); const ac = (state?.accounts || []).find((x) => x.id === accountId); if (ac) openSessHoursMenu(ac, e.currentTarget); };
  return el('span', { class: 'lg pick', role: 'button', tabindex: '0', title: T('이 칸의 세션 표시 기간 바꾸기'),
    onclick: go, onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(e); } } }, [pickVal(hoursText(hours)), T(' 안')]);
}
/** 세션 머리의 'N시간 안'을 누르면 — 이 칸의 세션 보일 시간 */
function openSessHoursMenu(a, anchor) {
  const cur = sessHoursFor(a.id), own = !!acctOpt(a.id).sessionWindowHours;
  const set = (h) => { closeMenu(); saveAcctOpt(a.id, { sessionWindowHours: h }); };
  showMenu(anchor, [
    el('div', { class: 'menu-head', text: T('{0} — 세션 표시 기간', [a.name]) }),
    ...SESS_HOURS.map((h) => el('button', { class: h === cur ? 'checked' : '', text: hoursText(h), onclick: () => set(h) })),
    own ? el('button', { text: T('기본값 따르기'), onclick: () => set(null) }) : null,
    el('div', { class: 'menu-note', text: own ? T('이 칸에만 적용 중이에요. 기본값은 설정 › 세션에서 바꾸세요.') : T('고르면 이 칸에만 적용돼요. 기본값은 설정 › 세션에서 바꾸세요.') }),
  ]);
}
/** 늘어난 양 글 '기간 +n%'(unit '$'이면 '기간 +금액') — 기간은 추이를 모은 만큼(g.full이 아니면 앱을 켠 뒤 지난 분 g.covered). 늘었는데 반올림이 0이면 1%로 보임 */
function trendText(g, unit = '%') {
  const span = TREND_SPAN(g.full ? (state?.trend?.mins || g.covered) : g.covered);
  if (unit === '$') return `${span} +${money(g.d)}`;
  const v = g.d > 0 ? Math.max(1, Math.round(g.d)) : 0;
  return `${span} +${v}%`;
}
/** 추이 꼬리표 — g.d > 0일 때만 만들고 아니면 null(+0%가 깔리지 않게). 늘어난 양이 15% 이상 warm · 30% 이상 hot 색, 풍선말에 어느 기간인지 설명 */
function trendChip(g) {
  if (!g || !(g.d > 0)) return null;   // 늘지 않았으면 안 보임(칸마다 '+0%'가 깔려 어수선했음 — 12-12 검수)
  const v = Math.round(g.d);
  const cls = v >= 30 ? 'hot' : v >= 15 ? 'warm' : g.d > 0 ? '' : 'zero';
  return el('span', { class: `trend ${cls}`, text: trendText(g), title: g.full ? T('이 기간에 늘어난 사용량(리셋으로 줄어든 양은 빼지 않음)') : T('앱을 켠 뒤 {0}분 동안 늘어난 사용량', [g.covered]) });
}

/** 칸마다 뺀 항목 — settings.hideParts { '<계정id>:<s5|wk|fb|bill|duet|api|sess>': true } */
const PART_NAMES = { s5: T('5시간'), wk: T('주간'), fb: T('주간 · Fable'), bill: T('결제일'), duet: T('듀엣 크레딧'), api: 'API', sess: T('세션'), links: T('바로가기'), recent: T('최근 사용량') };
const partOff = (id, part) => !!state?.settings?.hideParts?.[`${id}:${part}`];
/** 칸마다 뺀 항목(설정 hideParts의 '<계정id>:<항목>')을 켜고 끔 — 저장 뒤 render(state)로 다시 그림. 항목 이름은 PART_NAMES */
function togglePart(id, part) {
  const hp = { ...(state?.settings?.hideParts || {}) }, k = `${id}:${part}`;
  if (hp[k]) delete hp[k]; else hp[k] = true;
  saveSettings({ hideParts: hp });
  render(state);
}
// ─────────────────────────────────────────────────────────────
// 계정 칸 하나
// ─────────────────────────────────────────────────────────────

/** 서비스 이름·막대 이름 (src/services/table.js 와 같게) */
const SERVICE_LABEL = { claude: 'Claude', gemini: 'Gemini', chatgpt: 'ChatGPT', higgsfield: 'Higgsfield', antigravity: 'Antigravity', openclaw: 'OpenClaw' };
const SERVICE_METERS = { gemini: { session: T('현재 · 5시간'), weekly: T('주간 한도') }, chatgpt: { session: T('5시간'), weekly: T('주간') } };

/** 계정 칸 하나(section.col) — a=계정. 칸 머리(상태 점 · 이름(두 번 누르면 이름 바꾸기) · 서비스·요금제·조직 꼬리표 · 새로고침 · ⋯) → 로그인 필요/오류 띠 → 서비스별 묶음. 로그인·오류면 흐리게(dim) */
function column(a) {
  const dim = a.status === 'auth' || a.status === 'error';
  const col = el('section', { class: `col${dim ? ' dim' : ''}`, 'data-id': a.id });

  // 머리: 상태 점 · 이름 · 요금제 · ⋯   (머리를 잡고 끌면 칸 자리 옮기기 — drag.js)
  const nameBox = el('div', {
    class: 'col-name', text: a.name,
    title: a.customName ? T('내가 정한 이름 (계정 이름: {0})\n두 번 눌러 바꾸기 · 제목 줄을 끌어 자리 옮기기', [a.autoName]) : T('계정 이름\n두 번 눌러 바꾸기 · 제목 줄을 끌어 자리 옮기기'),
  });
  nameBox.addEventListener('dblclick', () => startRename(a.id, nameBox));
  const apiG = state?.trend?.acc?.[a.id]?.api;
  const apiOn = apiG && apiG.d > 0 && a.api?.state === 'ok';   // N분 안에 콘솔 금액이 늘었음 = API 쓰는 중 (06:22)
  const sub = el('div', { class: 'col-sub' }, [
    // 서비스 꼬리표 — Claude 칸에도(12-16 00:59)
    el('span', { class: `svc svc-${a.service || 'claude'}`, text: SERVICE_LABEL[a.service || 'claude'] || a.service, title: T('{0} 계정', [SERVICE_LABEL[a.service || 'claude'] || a.service]) }),
    a.plan ? planChip(a) : null,
    // 글을 두 토막으로: 자리가 모자라면 뒤 토막('쓰는 중')부터 빠지고, 더 모자라면 점만 남음(layout.js trimOpts · 04-board.css .api-live.short/.mini).
    //   줄어도 뜻을 알 수 있게 풍선말 · 읽어 주는 이름에는 온전한 말을 둠
    apiOn ? el('span', { class: 'api-live', 'aria-label': T('API 쓰는 중'), title: T('API 쓰는 중 · {0} — 콘솔 금액은 몇 분 늦게 반영돼요', [trendText(apiG, '$')]) }, [
      el('span', { class: 'al-w' }, [el('span', { class: 'al-t', text: 'API' }), el('span', { class: 'al-x', text: T(' 쓰는 중') })]),
    ]) : null,
    a.orgName ? el('span', { class: 'org', text: shortOrg(a.orgName), title: a.orgName }) : null,
  ]);
  col.append(el('div', { class: 'col-head' }, [
    el('span', { class: `dot ${a.status}`, title: statusText(a) }),
    el('div', { class: 'col-title' }, [nameBox, sub]),
    // 이 칸만 새로고침 — ⋯ 옆(12-15 23:02). 누르면 읽는 동안 돎
    el('div', { class: 'col-btns' }, [
    // Higgsfield 칸 모양을 돌려 가며 고르는 단추 — 새로고침 왼쪽. 누를 때마다: 1칸 → 2칸 · 세션 오른쪽 → 2칸 · 세션 아래 → 1칸 …
    //   12-17 · 기본은 2칸 · 세션 오른쪽
    //   값은 둘: 칸 너비 acctOpts[id].span(⋯ › 칸 너비와 같은 값) · 세션 자리 acctOpts[id].sessBelow(true = 아래, 2칸 이상일 때만 뜻이 있음).
    //   3칸으로 넓힌 칸은 2칸과 같이 다룸(오른쪽 → 아래 → 1칸). 아이콘은 지금 모양, 글(title)은 지금 모양 + 누르면 될 모양
    a.service === 'higgsfield' ? (() => {
      const wide = colSpanOf(a) > 1, below = wide && !!state?.settings?.acctOpts?.[a.id]?.sessBelow;
      const mode = !wide ? 'one' : below ? 'below' : 'right';
      const tip = { one: T('1칸으로 보는 중 · 누르면 2칸(세션 오른쪽)으로'), right: T('2칸 · 세션 오른쪽 · 누르면 세션을 아래로'), below: T('2칸 · 세션 아래 · 누르면 1칸으로') }[mode];
      const spanVal = (n) => (n === colSpanDefault(a) ? null : n);   // 기본 너비는 적지 않음(⋯ › 칸 너비와 같은 규칙)
      const next = { one: { span: spanVal(2), sessBelow: null }, right: { sessBelow: true }, below: { span: spanVal(1), sessBelow: null } }[mode];
      return el('button', { class: 'icon-btn col-sides', type: 'button', title: tip, 'aria-label': tip, 'data-mode': mode,
        onclick: (e) => { e.stopPropagation(); saveAcctOpt(a.id, next).then(() => { if ('span' in next) fitWindowToCols(); }); } },
        [icon({ one: ICON.sessOne, right: ICON.sessRight, below: ICON.sessBelow }[mode], 13)]);
    })() : null,
    // 자동 새로고침을 끈 칸은 새로고침 단추 옆에 '수동' 표시(12-16 00:24)
    state?.settings?.acctOpts?.[a.id]?.autoOff ? el('span', { class: 'auto-chip', text: T('수동'), title: T('이 칸만 자동 새로고침이 꺼져 있어요. 새로고침을 누를 때만 읽어요') }) : null,
    (() => { const b = el('button', { class: 'icon-btn col-refresh', type: 'button', title: T('이 계정 새로고침'), 'aria-label': T('이 계정 새로고침') }, [icon(ICON.refresh, 13)]);
      b.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (b.classList.contains('busy')) return;
        b.classList.add('busy');
        try { await api.refreshAccount?.(a.id); } finally { b.classList.remove('busy'); }
      });
      return b; })(),
    el('button', { class: 'icon-btn col-menu', title: T('메뉴'), 'aria-label': T('메뉴'), text: '⋯', onclick: (e) => openMenu(a, e.currentTarget) }),
    ]),
  ]));

  // 로그인 필요 / 오류 띠
  if (a.service === 'antigravity' && (a.errorCode === 'AGY_MISSING' || a.errorCode === 'AGY_NOT_READY' || a.status === 'auth')) {
    col.append(agySetupBox(a));
  } else if (a.service === 'openclaw' && (a.status === 'auth' || a.errorCode === 'OC_NO_URL')) {
    col.append(openclawSetupBox(a));
  } else if (a.status === 'auth') {
    col.append(el('div', { class: 'notice' }, [
      el('span', { text: T('로그인이 필요해요') }),
      el('button', { text: T('로그인'), onclick: (e) => loginAccount(a, e.currentTarget) }),   // 빈 칸이면 서비스부터 고름(app-menu.js loginAccount)
      // ② 길: 구글·오픈AI가 앱 안 로그인을 막을 때(23:20)
      a.service === 'gemini' || a.service === 'chatgpt' || a.service === 'higgsfield' ? el('button', {
        class: 'ghost', text: T('다른 방법'),
        title: T('로그인 창이 \'안전하지 않은 브라우저\'라며 막히면 다른 브라우저 이름으로 다시 열어요. 막히는 화면이 뜨면 저절로 바뀌기도 해요'),
        onclick: () => api.login(a.id, false, true),
      }) : null,
    ]));
  } else if (a.status === 'error') {
    col.append(el('div', { class: 'notice err' }, [
      el('span', { text: T('읽기 실패: {0}', [a.error || '']).slice(0, 80) }),
      el('button', { text: T('다시 시도'), onclick: () => api.refresh() }),
    ]));
  }

  // 세 칸 (막대마다 N분 동안 늘어난 양 — state.trend)
  const tr = state?.trend?.acc?.[a.id] || null;
  if (a.usage || a.status === 'ok') {
    // 12-13 11:31 — 한도는 둥근 게이지를 한 줄에
    const nm = (x) => (x === 'Claude·GPT' ? 'C·G' : x);
    // 11:33 — 설정 › 화면 '한도 모양': 동그라미(기본) · 막대
    if (state?.settings?.meterStyle === 'bar' && a.service !== 'openclaw') col.append(el('div', { class: 'meters' }, [
      ...(a.service === 'antigravity' && a.usage?.groups?.length
        ? a.usage.groups.flatMap((g, gi) => [meter(T('{0} · 5시간', [g.name]), g.session, gi === 0 ? tr?.session : null), meter(T('{0} · 주간', [g.name]), g.weekly, gi === 0 ? tr?.weekly : null)])
        : a.service && a.service !== 'claude'
          ? [a.usage?.session?.state === 'none' ? null : meter(a.usage?.session?.label || SERVICE_METERS[a.service]?.session || T('5시간'), a.usage?.session, tr?.session),
            meter(a.usage?.weekly?.label || SERVICE_METERS[a.service]?.weekly || T('주간'), a.usage?.weekly, tr?.weekly)]
          : [partOff(a.id, 's5') ? null : meter(T('5시간'), a.usage?.session, tr?.session),
            partOff(a.id, 'wk') ? null : meter(T('주간 · 모든 모델'), a.usage?.weekly, tr?.weekly),
            partOff(a.id, 'fb') ? null : meter(T('주간 · Fable'), a.usage?.fable, tr?.fable)]),
    ]));
    else {
      //   → 어느 칸이든 게이지 셋(같은 크기). 한도가 없는 자리는 점선 동그라미에 '없음'.
      const NONE = { state: 'none' };
      let three;
      if (a.service === 'openclaw') {
        const c = a.usage?.costs || {};
        three = [costDial(T('오늘'), c.today), costDial(T('7일'), c.week), costDial(T('30일'), c.month)];
      } else if (a.service === 'antigravity' && a.usage?.groups?.length) {
        const [g1, g2] = a.usage.groups;
        // 둘째 묶음(Claude·GPT)은 5시간·주간 가운데 더 많이 쓴 쪽 하나를 보임(둘 다는 막대 모양·마우스 올림에서)
        const pick = g2 ? ((g2.session?.percent || 0) > (g2.weekly?.percent || 0) ? [T('5시간'), g2.session] : [T('주간'), g2.weekly]) : null;
        // 이름표는 다른 칸처럼 '5시간 · 주간'으로 짧게(12-13 17:39) — 어느 모델 묶음인지는 풍선말에
        three = [ringGauge(T('5시간'), g1.session, tr?.session, T('{0} 모델 한도', [g1.name])), ringGauge(T('주간'), g1.weekly, tr?.weekly, T('{0} 모델 한도', [g1.name])),
          pick
            ? ringGauge(g2.name, pick[1], null,
              T('{0}: 5시간 {1} · 주간 {2}', [g2.name, g2.session?.state === 'ok' ? Math.round(g2.session.percent) + '%' : '–', g2.weekly?.state === 'ok' ? Math.round(g2.weekly.percent) + '%' : '–']))
            : ringGauge(T('추가 한도'), NONE)];
      } else if (a.service === 'higgsfield') {
        // Higgsfield: 월간 크레딧 쓴 비율 하나 — 5시간·주간 한도는 없는 서비스라 '없음'(12-15)
        // 비율 말고 정확한 수(12-15 13:31) — 남은 월간 크레딧 · 최근 7일 쓴 크레딧 · 최근 7일 생성 수(사용 내역 화면)
        const s0 = a.usage?.session || {}, wk = a.usage?.week || {};
        // 남은 비율도 함께(12-15 22:53)
        const leftPct = s0.total > 0 ? Math.round((s0.left / s0.total) * 100) : null;
        // 가운데 · 오른쪽 동그라미 = 고른 기간(1·2·3·7·14일 · 한 달, 기본 1일 — 12-15 23:55) 동안 쓴 크레딧 · 생성 수.
        //   허브가 쌓아 둔 사용 내역 줄(usage.ledger)의 시각으로 셈. 줄이 아직 없으면(처음 읽기 전) 사이트 요약(최근 7일) 값으로.
        const sum = Array.isArray(a.usage?.ledger) ? higgsSum(a.usage.ledger, higgsDaysOf(a.id) * 1440) : null;
        const dN = sum ? higgsDaysOf(a.id) : 7, pko = dN === 30 ? T('한 달') : T('{0}일', [dN]);
        const used = sum ? sum.credits : wk.credits, made = sum ? sum.gens : wk.gens;
        // 동그라미 아래 달러 값(12-15 23:52): 크레딧 하나 값 = 최근 7일 비용 ÷ 쓴 크레딧(main이 구해 줌 — usage.creditUsd)
        const usd = a.usage?.creditUsd, money = (n) => `US$${n >= 100 ? Math.round(n) : n.toFixed(2)}`;
        const leftUsd = usd > 0 && Number.isFinite(s0.left) ? money(s0.left * usd) : '';
        const usedUsd = usd > 0 && Number.isFinite(used) ? money(used * usd) : '';
        // 이 속도면 며칠 뒤 바닥 — 풍선말에
        const days = used > 0 && s0.left > 0 ? s0.left / (used / dN) : null;
        const daysText = days == null ? '' : T('\n소진 예상: {0}(최근 {1} 속도)', [days >= 60 ? T('60일 넘게 남음') : days >= 1 ? T('약 {0}일 뒤', [Math.round(days)]) : T('하루 안'), pko]);
        const pickTip = sum ? T('\n누르면 기간을 바꿔요') : '';
        three = [numDial(T('남은 크레딧'), s0.left, Number.isFinite(s0.total) ? `/ ${s0.total}${leftPct != null ? ` · ${leftPct}%` : T(' 월간')}` : ' ',
            s0.state === 'ok' ? T('남은 월간 크레딧 {0} / {1}{2}{3}{4}', [s0.left, s0.total, leftUsd ? T('\n달러로 약 {0}(크레딧 하나 ≈ US${1})', [leftUsd, usd]) : '', daysText, s0.renew ? T('\n요금제 갱신 {0}', [s0.renew]) : '']) : '', leftUsd),
          numDial(sum ? [pickVal(pko), T(' 사용')] : T('{0} 사용', [pko]), used, T('크레딧'),
            T('최근 {0} 동안 쓴 크레딧{1}{2}{3}', [pko, usedUsd ? T(' · 약 {0}', [usedUsd]) : '', sum ? `\n${higgsKindLine(sum.by, 'c', '')}` : '', pickTip]), usedUsd),
          numDial(sum ? [pickVal(pko), T(' 생성')] : T('{0} 생성', [pko]), made, T('개'), T('최근 {0} 동안 만든 수(크레딧 · 무제한 · 무료 모두){1}{2}', [pko, sum ? `\n${higgsKindLine(sum.by, 'g', T('개'))}` : '', pickTip]))];
        // 가운데 · 오른쪽 동그라미를 누르면 기간 고르기(12-15 23:52)
        if (sum) for (const d of three.slice(1)) { d.classList.add('rg-pick'); d.setAttribute('role', 'button'); d.tabIndex = 0;
          const open = (e) => { e.stopPropagation(); openHiggsDaysMenu(a, d); };
          d.addEventListener('click', open); d.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(e); } }); }
      } else if (a.service && a.service !== 'claude') {
        three = [ringGauge(a.usage?.session?.label || SERVICE_METERS[a.service]?.session || T('5시간'), a.usage?.session || NONE, tr?.session),
          ringGauge(a.usage?.weekly?.label || SERVICE_METERS[a.service]?.weekly || T('주간'), a.usage?.weekly || NONE, tr?.weekly),
          ringGauge(T('추가 한도'), NONE)];
      } else {
        // Claude: 5시간 · 주간 · Fable — 5시간 한도가 없는 요금제도 자리는 두고 '없음'. '보일 항목'에서 뺀 것만 빠짐
        three = [partOff(a.id, 's5') ? null : ringGauge(T('5시간'), a.usage?.session, tr?.session),
          partOff(a.id, 'wk') ? null : ringGauge(T('주간'), a.usage?.weekly, tr?.weekly),
          partOff(a.id, 'fb') ? null : ringGauge('Fable', a.usage?.fable, tr?.fable)];
      }
      col.append(el('div', { class: 'rg-row' }, three));
    }
    if (a.service && a.service !== 'claude' && a.service !== 'higgsfield' && a.usage?.credits) col.append(el('div', {
      class: 'svc-credits muted',
      text: a.usage.credits.unlimited ? T('크레딧 무제한') : T('크레딧 {0}', [a.usage.credits.balance]),
      title: T('한도를 넘었을 때 쓰는 Codex 크레딧 잔액이에요') }));
  } else if (a.status === 'loading') {
    col.append(el('div', { class: 'muted loading-note', text: T('읽는 중…') }));
  }
  // 칸마다 뺀 항목(12-13 11:36) — ⋯ 메뉴 '보일 항목'
  const off = (part) => partOff(a.id, part);
  // Higgsfield: 요금제 갱신일을 같은 자리에(구독 화면에서 읽은 날짜 — 월간 크레딧은 이때 넘어가지 않음)
  const hgRenew = a.service === 'higgsfield' && a.usage?.session?.renewAt ? { nextChargeAt: a.usage.session.renewAt } : null;
  const subLine = off('bill') ? null : hgRenew ? higgsRenewLine(hgRenew.nextChargeAt) : subscriptionLine(a.subscription);
  if (subLine) col.append(subLine);
  // Higgsfield 바로가기 묶음(12-15 23:41 · 12-16 00:15) — ⋯ › 보일 항목에서 뺄 수 있음
  if (a.service === 'higgsfield' && a.status === 'ok' && !off('links')) { const lb = higgsLinksBlock(a); if (lb) col.append(foldable(lb, a.id, 'hlinks')); }
  const duetBox = off('duet') ? null : duetBlock(a.usage?.duet);   // 듀엣 크레딧 — 추가 API와 같은 크기, 바로 위
  if (duetBox) col.append(foldable(duetBox, a.id, 'duet'));
  if (a.service === 'higgsfield' && !off('recent')) { const rb = higgsRecentBlock(a); if (rb) col.append(foldable(rb, a.id, 'hrecent')); }   // 최근 사용량 — 없앤 '크레딧 사용량' 자리(12-15 23:55)
  const apiBox = off('api') ? null : apiBlock(a);
  if (apiBox) col.append(foldable(apiBox, a.id, 'api'));
  if (a.service === 'higgsfield' && !off('api')) {   // Higgsfield: 무료 생성 · 만들 수 있는 횟수를 따로 접고 펴는 묶음으로(12-15 22:48)
    const fb = higgsFreeBlock(a); if (fb) col.append(foldable(fb, a.id, 'hfree'));
    for (const [kind, slot] of [['video', 'hmakev'], ['image', 'hmakei'], ['', 'hmake']]) { const mb = higgsMakeBlock(a, kind); if (mb) col.append(foldable(mb, a.id, slot)); }
  }
  if (colIsOpen(a.id)) col.classList.add('is-open');
  col.dataset.span = String(colSpanOf(a));   // 격자에서 차지할 칸 수(layout.js updateGrid가 읽음)
  col.dataset.rows = String(colRowsOf(a));   // 차지할 줄 수 — 2줄이면 그 칸 아래 한 자리를 비워 둠(layout.js boardPlace)
  // Higgsfield 칸: 옆 칸과 항목 높이를 맞추지 않고(no-eq — layout.js equalizeSlots), 자리를 따로 정함(pin — layout.js boardPlace).
  //   기본 자리는 맨 윗줄 오른쪽 끝(12-16 01:39). 끌어다 놓은 자리가 있으면 그 줄(pinRow) · 그 칸(pinCol)
  //   05:30 시안에서 고름: 맨 윗줄에서 가로로만 → 아무 줄 · 아무 칸
  if (a.service === 'higgsfield') {
    col.classList.add('no-eq'); col.dataset.pin = '1';
    const o = state?.settings?.acctOpts?.[a.id];
    col.dataset.pinc = Number.isInteger(o?.pinCol) ? String(o.pinCol) : '';
    col.dataset.pinr = Number.isInteger(o?.pinRow) && o.pinRow > 0 ? String(o.pinRow) : '';
  }
  if (state?.settings?.acctOpts?.[a.id]?.autoOff) col.classList.add('auto-off');   // 자동 새로고침 끔 — 새로고침 버튼 옆에 '수동' 표시(위 col-btns)
  // Higgsfield는 이 서비스에 맞춘 꼴(12-15 22:06):
  //   생성물(썸네일·프롬프트 두 줄) 묶음 + 그 밖의 크레딧 내역(채움·차감) 묶음
  if (a.service === 'higgsfield' && a.sessions && !off('sess')) {
    col.append(foldable(higgsGensBlock(a), a.id, 'sess'));
    const ledger = a.sessions.filter((x) => !x.gen);
    if (ledger.length) col.append(foldable(sessionsBlock(ledger, a.id), a.id, 'ledger'));
  } else
  if (a.sessions && !off('sess')) col.append(foldable(sessionsBlock(a.sessions, a.id), a.id, 'sess'));
  // 세션을 읽지 못하는 서비스(Gemini)도 세션 자리는 두고 까닭을 적는다 — 12-13 17:32
  else if (!a.sessions && a.service === 'gemini' && a.usage && !off('sess')) {
    const none = el('section', { class: 'block sessions' }, [
      el('div', { class: 'block-head' }, [el('span', {}, [T('세션')])]),
      el('div', { class: 'sess-empty' }, [el('div', { class: 'block-note muted', text: T('최근 대화를 읽는 중…') })]),
      el('div', { class: 'more-pad', 'aria-hidden': 'true' }),
    ]);
    none.querySelector('.sess-empty').style.setProperty('--rows', String(sessRows()));
    col.append(foldable(none, a.id, 'sess'));
  }
  tagSlots(col);
  if (a.service === 'higgsfield' && colSpanOf(a) > 1 && !state?.settings?.acctOpts?.[a.id]?.sessBelow) splitWide(col);   // 세션을 아래에 두기로 한 칸은 나누지 않음
  return col;
}

/** 칸 너비(격자 칸 수) — 칸마다 고름(⋯ › 칸 너비 · Higgsfield는 칸 머리의 모양 단추로도, acctOpts[id].span). 기본: Higgsfield 2칸 · 나머지 1칸
 *   (12-17 — 같은 날 잠깐 1칸이 기본이었음) */
const colSpanDefault = (a) => (a.service === 'higgsfield' ? 2 : 1);
/** 칸 너비(격자 칸 수 1~3) — acctOpts[id].span, 없거나 범위 밖이면 기본값(Higgsfield 2 · 그 밖 1). 칸 ⋯ 메뉴 '칸 너비'에서 고름 */
function colSpanOf(a) { const n = Number(state?.settings?.acctOpts?.[a.id]?.span); return [1, 2, 3].includes(n) ? n : colSpanDefault(a); }
/** 칸 높이(격자 줄 수) — 칸마다 고름(⋯ › 칸 높이, acctOpts[id].rows). 기본: Higgsfield 2줄(아래 한 자리를 비움 — 12-16 01:09) · 나머지 1줄 */
const colRowsDefault = (a) => (a.service === 'higgsfield' ? 2 : 1);
/** 칸 높이(격자 줄 수 1~3) — acctOpts[id].rows, 없거나 범위 밖이면 기본값(Higgsfield 2 · 그 밖 1). 칸 ⋯ 메뉴 '칸 높이'에서 고름 */
function colRowsOf(a) { const n = Number(state?.settings?.acctOpts?.[a.id]?.rows); return [1, 2, 3].includes(n) ? n : colRowsDefault(a); }
/**
 * 넓은 Higgsfield 칸: 머리 아래를 두 단으로 — 왼쪽(크레딧 · 최근 사용량 · 모델 묶음) | 오른쪽(생성물 · 크레딧 내역).
 *   실제로 두 단이 되는 것은 그 칸이 격자에서 2칸 이상을 차지할 때(.col.wide — layout.js applyBoardPlace). 창이 좁아 격자가 한 칸뿐이면 위아래로 이어짐.
 *   칸의 px 폭으로는 따지지 않음(12-17: 창 크기에 따라 바뀌지 않게) — 오른쪽 · 아래는 칸 머리의 단추로 고름(acctOpts[id].sessBelow).
 */
function splitWide(col) {
  const left = el('div', { class: 'col-side a' }), right = el('div', { class: 'col-side b' });
  for (const k of [...col.children]) {
    if (k.classList.contains('col-head') || k.classList.contains('notice')) continue;
    (k.classList.contains('sessions') ? right : left).append(k);
  }
  if (!left.children.length && !right.children.length) return;
  col.append(el('div', { class: 'col-wide' }, [left, right]));
}

/**
 * 칸 안 덩어리에 '자리 이름'을 붙인다 — 머리 → 한도(동그라미) → 한 줄 정보(결제일·크레딧) → 크레딧(듀엣) → API 사용량 → 세션.
 *   같은 줄에 놓인 칸끼리, 같은 이름의 자리끼리 높이를 맞추는 일은 layout.js equalizeSlots 가 한다
 *   없는 자리는 비워 두지 않는다 — 전에는 빈 자리 표시(.slot-pad)를 끼워 옆 칸의 듀엣·API 높이만큼 비웠는데,
 *   서비스가 섞이면 동그라미 아래가 크게 비어 보였음(12-16 02:01).
 *   → 세션이 바로 올라오고, 남는 높이는 세션 목록이 씀(equalizeSlots).
 */
function tagSlots(col) {
  for (const k of col.children) {
    if (k.dataset.slot) continue;
    if (k.classList.contains('col-head')) k.dataset.slot = 'head';
    else if (k.classList.contains('rg-row') || k.classList.contains('meters')) k.dataset.slot = 'gauges';
    else if (k.classList.contains('sub-line') || k.classList.contains('svc-credits')) k.dataset.slot = 'info';
  }
}

/**
 * 듀엣 크레딧·추가 API·세션 덩어리를 접고 펴기 (12-12 03:37).
 * 머리를 누르면 접힘 — 접히면 머리 줄만 남음(작업 중 표시는 머리에 있어 그대로 보임).
 * 접힘은 계정·덩어리마다 따로(설정 foldBlocks['<계정id>:duet|api|sess']).
 *   12-13 16:37 → 한때 모든 칸이 함께 접히게 했다가,
 *   17:03 → 다시 칸마다 따로.
 *   대신 접은 덩어리는 높이 맞춤(layout.js equalizeSlots)에서 빼서 실제로 줄어든다 — 그 칸의 아래 항목은 옆 칸보다 위로 올라감.
 */
function foldable(box, accountId, kind) {
  const key = `${accountId}:${kind}`;
  // 기본: 듀엣·추가 API는 접힘, 세션은 펼침 (12-13 11:35)
  //   사용자가 바꾸면 foldBlocks[key] = true(접음)·false(폄)로 남김
  const saved = state?.settings?.foldBlocks?.[key];
  //   Higgsfield의 무제한 모델 · 무료 생성 · 만들 수 있는 횟수는 접어 둠(12-16 00:00)
  //   ledger = Higgsfield '크레딧 내역'(생성물이 아닌 차감이 묻히지 않게 펼쳐 둠 — 12-15 22:26)
  const folded = typeof saved === 'boolean' ? saved : !['sess', 'ledger', 'hrecent', 'hlinks'].includes(kind);
  box.classList.add('foldable'); box.classList.toggle('folded', folded);
  box.dataset.slot = kind;
  const head = box.querySelector(':scope > .block-head');
  if (head) {
    head.setAttribute('role', 'button'); head.tabIndex = 0;
    head.setAttribute('aria-expanded', String(!folded));
    head.title = folded ? T('펴기') : T('접기');
    const toggle = (e) => {
      if (e.target.closest('button, a, .pick')) return;   // 머리 안의 다른 버튼·고르기 글은 그대로
      const fb = { ...(state?.settings?.foldBlocks || {}) };
      fb[key] = !folded;
      saveSettings({ foldBlocks: fb });
      render(state);
    };
    head.addEventListener('click', toggle);
    head.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(e); } });
  }
  return box;
}
/** Higgsfield 동그라미의 기간(일) — 칸마다(acctOpts[id].higgsDays), 없으면 전체 기본(settings.higgsDays — 12-16 10:55 시안 7 나), 그것도 없으면 1일.
 *    전체 기본은 설정 › 서비스 › Higgsfield › 사용량 표시에서(Higgsfield 계정이 둘 이상일 때 보임). 같은 규칙: higgs-calc.js daysOf(위젯) */
const HIGGS_DAYS = [1, 2, 3, 7, 14, 30];
const higgsDaysOf = (id) => { const own = Number(state?.settings?.acctOpts?.[id]?.higgsDays), all = Number(state?.settings?.higgsDays); return HIGGS_DAYS.includes(own) ? own : HIGGS_DAYS.includes(all) ? all : 1; };
/**
 * 쌓아 둔 사용 내역 줄에서 지난 min분 동안 쓴 크레딧 합과 만든 수 — 전체와 종류별(by.v 영상 · by.i 이미지 · by.a 사운드 · by.e 그 밖, 각각 { c, g }).
 *   만든 수 = 크레딧 · 무제한 · 무료로 '사용'한 줄 수. 내역 시각은 분 단위라 짧은 구간은 1분쯤 어긋날 수 있음.
 */
function higgsSum(ledger, min, now = Date.now()) {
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
/**
 * Higgsfield '최근 사용량' — 'N 동안 생성 개수' 줄과 'N 동안 사용 크레딧' 줄을 따로, 줄마다 구간을 고르고 각각 넷까지 더함(12-15 23:55 · 23:57).
 *   구간은 칸마다(acctOpts[id].higgsRecentG · higgsRecentC, 분), 없으면 전체 기본(settings.higgsRecentG · C — 12-16 10:55 시안 7 나), 그것도 없으면 15분 한 줄씩.
 */
const HIGGS_RECENT = [3, 5, 10, 15, 30, 60, 180, 360, 720];
const HIGGS_RECENT_KEY = { g: 'higgsRecentG', c: 'higgsRecentC' };
const higgsSpanText = (m) => (m >= 60 ? T('{0}시간', [m / 60]) : T('{0}분', [m]));
/** Higgsfield 최근 사용량 구간(분) — what 'g'|'c'. 이 칸의 값 → 전체 설정 → 기본 [15] 순, 쓸 수 있는 구간(HIGGS_RECENT)만 · 겹침 없이 짧은 순 · 최대 4개 */
function higgsRecentOf(id, what) {
  const clean = (v) => (Array.isArray(v) ? [...new Set(v.map(Number).filter((m) => HIGGS_RECENT.includes(m)).slice(0, 4))].sort((x, y) => x - y) : []);
  const own = clean(state?.settings?.acctOpts?.[id]?.[HIGGS_RECENT_KEY[what]]), all = clean(state?.settings?.[HIGGS_RECENT_KEY[what]]);
  return own.length ? own : all.length ? all : [15];
}

/**
 * 요금제 꼬리표 — 누르면 고르기 메뉴: 울트라 20x · 맥스 5x · 프로 · 팀 · 직접 쓰기… · 자동으로.
 *   색은 보이는 글자를 따름 → 팀 계정을 '맥스 5x'로 바꾸면 색도 맥스 5x와 같아짐.
 */
// i18n-off — 고르는 라벨은 한국어 그대로 저장(언어를 바꿔도 같은 값), 보일 때만 T()로(영어판은 Ultra 20x · Max 5x · Pro · Team)
const PLAN_CHOICES = ['울트라 20x', '맥스 5x', '프로', '팀'];
// i18n-on
/** 요금제 글(label)에서 색 클래스 — 울트라→Ultra · '20x' 같은 배수나 맥스→Max · 프로→Pro · 팀→Team, 어디에도 안 맞으면 원래 plan 값. 글을 따르므로 직접 정한 라벨도 색이 따라감 */
function planColorClass(label, plan) {
  const t = String(label || '');
  // 한글 · 영어 라벨 둘 다(영어판 12-19 — 직접 정해 둔 라벨은 언어를 바꿔도 그 글 그대로 남음)
  if (/울트라|ultra/i.test(t)) return 'Ultra';
  if (/\d+x/.test(t) || /맥스|\bmax\b/i.test(t)) return 'Max';
  if (/프로|\bpro\b/i.test(t)) return 'Pro';
  if (/팀|\bteam\b/i.test(t)) return 'Team';
  return plan || '';
}
/** 칸 머리의 요금제 꼬리표 — 보일 글은 직접 정한 라벨 → 자동 라벨 → 한글 요금제 이름 → plan 값 순. 이름 고치는 중이 아닐 때 누르면 showPlanMenu */
function planChip(a) {
  // 라벨은 지금 언어로 — 자동 라벨(main이 한국어로 만듦)과 메뉴에서 고른 라벨('맥스 5x' 등)은 사전에 있어 바뀌고, 직접 쓴 글은 그대로(12-19 영어판)
  const text = T(a.customPlanLabel || a.planLabel || '') || PLAN_KO[a.plan] || a.plan;
  const chip = el('span', {
    class: `plan clickable ${planColorClass(text, a.plan)}`, text,
    title: T('{0}\n{1}눌러서 라벨 바꾸기{2}', [text, a.tier ? T('요금제 등급: {0}\n', [a.tier]) : '', a.customPlanLabel ? T(' (직접 정함)') : T(' (자동)')]),
  });
  chip.addEventListener('click', (e) => { e.stopPropagation(); if (!editingId) showPlanMenu(a, chip); });
  return chip;
}
/** 요금제 라벨 고르기 메뉴 — PLAN_CHOICES · '직접 입력…'(꼬리표 자리에서 바로 고침) · '자동으로'(api.setPlanLabel(id, '')로 직접 정한 값을 지움). 지금 보이는 글에 체크 */
function showPlanMenu(a, anchor) {
  const now = a.customPlanLabel || a.planLabel || PLAN_KO[a.plan] || a.plan;
  const auto = T(a.planLabel || '') || PLAN_KO[a.plan] || a.plan || T('없음');
  const pick = (label) => el('button', {
    class: label === now ? 'checked' : null, text: T(label),
    onclick: () => { closeMenu(); api.setPlanLabel(a.id, label); },
  });
  showMenu(anchor, [
    ...PLAN_CHOICES.map(pick),
    el('hr'),
    el('button', { text: T('직접 입력…'), onclick: () => { closeMenu(); startRename(a.id, anchor, 'plan'); } }),
    el('button', { class: a.customPlanLabel ? null : 'checked', text: T('자동 ({0})', [auto]), onclick: () => { closeMenu(); api.setPlanLabel(a.id, ''); } }),
  ]);
}

/** "someone@gmail.com's Organization" → "someone@gmail.com" */
function shortOrg(name) { return String(name).replace(/['’]s Organization$/i, ''); }

/** 칸 머리 상태 점의 풍선말 — ok '정상 · 읽은 시각' · auth '로그인 필요' · error '오류: 까닭' · 그 밖 '읽는 중' */
function statusText(a) {
  if (a.status === 'ok') return T('정상 · {0} 읽음', [a.fetchedAt ? clockSec(a.fetchedAt) : '']);
  if (a.status === 'auth') return T('로그인 필요');
  if (a.status === 'error') return T('오류: {0}', [a.error || '']);
  return T('읽는 중');
}
