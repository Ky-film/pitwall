'use strict';
/**
 * renderer/app-menu.js — 메뉴 하나를 돌려 쓰는 틀(showMenu · closeMenu · refitMenu)과 메뉴들: 계정 칸 ⋯ 메뉴(openMenu) ·
 *   API 프로젝트 고르기 · 보일 항목 · 계정 추가 · 서비스 고르기 · 로그인 안내 · OpenClaw 주소 · 테마 · 숨긴 계정.
 * 실리는 곳: index.html <script> 24개 가운데 22째(앞 app.js · 뒤 app-modal.js)
 * 전역으로 내놓는 이름(함수): showMenu · closeMenu · refitMenu · hasPinPlace · openMenu · openApiProjectsMenu · openPartsMenu · loginInfoBlock · openAddMenu
 *   openclawAddressModal · openServiceMenu · loginAccount · openThemeMenu · openHiddenMenu
 * 전역으로 내놓는 이름(값): menuAnchor · menuSkip · SERVICE_CHOICES · SERVICE_SOON · LOGIN_INFO_SHORT · LOGIN_INFO_DETAIL
 * 조심할 것: 메뉴는 방 화면에 가리지 않게 그 단추가 있는 칸(pane) 안에 놓는다 — 메뉴바에서 내려오는 메뉴가 방과 겹치면
 *   panes-sync.js가 그 방 화면을 잠깐 그림으로 바꾼다. 로그인 안내 글(LOGIN_INFO_*)은 코드로 확인한 사실만 — 코드가 바뀌면 글도.
 */

// ─────────────────────────────────────────────────────────────
// 메뉴 (한 개를 돌려 씀) — 방 화면에 가리지 않게 그 단추가 있는 칸(pane) 안에 놓는다
// ─────────────────────────────────────────────────────────────
let menuAnchor = null;   // 지금 열린 메뉴를 연 버튼
let menuSkip = null;     // 방금 그 버튼을 다시 눌러 메뉴를 닫았음 — 이어지는 click이 다시 열지 않게
function showMenu(anchor, items, align = 'left') {
  // 열려 있는 메뉴의 단추를 다시 누르면 닫히기만 함
  //   mousedown에서 닫히고 곧바로 click이 같은 메뉴를 다시 열었음
  if (menuSkip && menuSkip === anchor) { menuSkip = null; return; }
  menuAnchor = anchor;
  const menu = $('#menu');
  menu.replaceChildren(...items.filter(Boolean));
  menu.hidden = false;
  const r = anchor.getBoundingClientRect();
  const pane = anchor.closest('.pane')?.getBoundingClientRect() || { left: 0, right: window.innerWidth, bottom: window.innerHeight };
  const w = menu.offsetWidth, h = menu.offsetHeight;
  let left = align === 'right' ? r.right - w : r.left;
  left = Math.max(pane.left + 6, Math.min(left, pane.right - w - 6));
  let top = r.bottom + 4;
  if (top + h > window.innerHeight - 6) top = Math.max(40, r.top - h - 4);   // 아래가 모자라면 위로
  menu.style.left = `${Math.round(left)}px`;
  menu.style.top = `${Math.round(top)}px`;
  menu.animate([{ opacity: 0, transform: 'translateY(-3px) scale(.98)' }, { opacity: 1, transform: 'none' }], { duration: 120, easing: EASE_OUT });
}
/** 떠 있는 메뉴(#menu)를 숨김 — 길이 제한(maxHeight)과 기준 단추(menuAnchor)도 같이 지움. 메뉴 항목을 누를 때마다 먼저 부름 */
function closeMenu() { $('#menu').hidden = true; $('#menu').style.maxHeight = ''; menuAnchor = null; }
/**
 * 열린 메뉴가 펼쳐져 길어졌을 때(로그인 안내 '자세히' 등) 창 안으로 다시 맞춘다.
 *   아래가 넘치면 위로 올리고, 창보다 길면 메뉴 안에서 스크롤.
 */
function refitMenu() {
  const menu = $('#menu');
  if (menu.hidden) return;
  const pad = 6;
  menu.style.maxHeight = `${Math.max(120, window.innerHeight - pad * 2)}px`;
  menu.style.overflowY = 'auto';
  // getBoundingClientRect는 여는 움직임(scale .98) 중이면 작게 잼 → 움직임과 무관한 offsetTop·offsetHeight로
  const h = menu.offsetHeight;
  if (menu.offsetTop + h > window.innerHeight - pad) menu.style.top = `${Math.round(Math.max(pad, window.innerHeight - pad - h))}px`;
}
// 창 높이가 내용에 맞춰 바뀌면(main의 높이 맞추기) 열린 메뉴도 다시 맞춤 — 펼친 안내가 창 아래로 잘리지 않게
window.addEventListener('resize', () => { if ($('#menu').style.maxHeight) refitMenu(); });
document.addEventListener('mousedown', (e) => {
  if (e.target.closest('#menu')) return;
  const a = menuAnchor;
  if (a && !$('#menu').hidden && a.contains(e.target)) { menuSkip = a; setTimeout(() => { if (menuSkip === a) menuSkip = null; }, 600); }
  closeMenu();
});

/**
 * 계정 칸 ⋯ 메뉴 — 네 묶음(12-16 01:34):
 *   새로고침 → 표시(이 칸이 어떻게 보일지) → 계정(이름 · 로그인 · 서비스) → API(있는 서비스만) → 진단 · 지우기.
 *   자주 쓰는 것이 위, 되돌리기 어려운 것(지우기)이 맨 아래.
 */
/** Higgsfield 칸을 끌어 옮긴 자리가 저장돼 있나(acctOpts[id].pinRow · pinCol — drag.js가 놓을 때 적음. 맨 윗줄 오른쪽 끝에 놓으면 지워짐) */
function hasPinPlace(a) {
  const o = state?.settings?.acctOpts?.[a.id];
  return a.service === 'higgsfield' && !!o && (Number.isInteger(o.pinRow) || Number.isInteger(o.pinCol));
}
/** 계정 칸 머리 ⋯ 메뉴 — a=계정, anchor=⋯ 단추. 새로고침 · 표시(칸 너비·높이 1~3) · 계정(이름·요금제·다시 로그인 등) · API · 지우기 줄이 서비스(a.service)에 따라 달라짐. 항목은 메뉴를 먼저 닫고 실행 */
function openMenu(a, anchor) {
  const idx = state.accounts.findIndex(x => x.id === a.id);
  const item = (text, fn, cls) => el('button', { text, class: cls, onclick: () => { closeMenu(); fn(); } });
  const head = (text) => el('div', { class: 'menu-head', text });
  /** 한 줄 고르기: [이름] [1][2][3] */
  const pick3 = (label, unit, cur, def, on) => el('div', { class: 'menu-row' }, [el('span', { class: 'mr-k', text: label }),
    el('div', { class: 'mr-seg' }, [1, 2, 3].map((n) => el('button', {
      class: n === cur ? 'checked' : '', text: `${n}${unit}`, title: n === def ? T('기본') : '',
      onclick: () => { closeMenu(); on(n); },
    })))]);
  const hasApi = !a.service || ['claude', 'gemini', 'chatgpt'].includes(a.service);
  showMenu(anchor, [
    // ── 새로고침(12-15 23:01·23:02) — 자동을 끄면 메뉴바 새로고침이나 여기서 누를 때만 읽음
    item(T('이 계정 새로고침'), () => api.refreshAccount(a.id)),
    item(state?.settings?.acctOpts?.[a.id]?.autoOff ? T('자동 새로고침 켜기 (이 칸만)') : T('자동 새로고침 끄기 (이 칸만)'), () => saveAcctOpt(a.id, { autoOff: state?.settings?.acctOpts?.[a.id]?.autoOff ? null : true })),
    // ── 표시
    head(T('표시')),
    item(T('표시할 항목 고르기…'), () => openPartsMenu(a, anchor)),
    // 칸 너비(12-15 23:07 · 12-16 00:00 · 12-17)
    pick3(T('칸 너비'), T('칸'), colSpanOf(a), colSpanDefault(a), (n) => saveAcctOpt(a.id, { span: n === colSpanDefault(a) ? null : n }).then(() => fitWindowToCols())),
    // 칸 높이(줄 수) — 2줄이면 그 칸 아래 한 자리를 비워 둠(Higgsfield 기본 2줄 — 12-16 01:09)
    pick3(T('칸 높이'), T('줄'), colRowsOf(a), colRowsDefault(a), (n) => saveAcctOpt(a.id, { rows: n === colRowsDefault(a) ? null : n })),
    idx > 0 || idx < state.accounts.length - 1 ? el('div', { class: 'menu-row' }, [el('span', { class: 'mr-k', text: T('순서') }), el('div', { class: 'mr-seg two' }, [
      el('button', { text: T('← 앞으로'), disabled: idx <= 0, onclick: () => { closeMenu(); api.move(a.id, -1); } }),
      el('button', { text: T('뒤로 →'), disabled: idx >= state.accounts.length - 1, onclick: () => { closeMenu(); api.move(a.id, +1); } })])]) : null,
    // 기본 자리로(12-16 10:55 시안 4 가) — Higgsfield 칸을 끌어 옮긴 적이 있을 때만(자리 값 pinRow · pinCol이 저장돼 있음). 누르면 그 값을 지워
    //   기본 자리(맨 윗줄 오른쪽 끝 — layout.js boardPlace)로. 칸이 어디에 놓일지의 일이라 '표시' 묶음의 순서 줄 아래에 둠
    hasPinPlace(a) ? item(T('기본 자리로'), () => saveAcctOpt(a.id, { pinRow: null, pinCol: null })) : null,
    item(T('이 계정 숨기기'), () => api.hideAccount(a.id, true)),
    // ── 계정
    head(T('계정')),
    item(T('이름 바꾸기'), () => startRename(a.id, $(`.col[data-id="${CSS.escape(a.id)}"] .col-name`))),
    a.customName ? item(T('계정 이름으로 되돌리기 ({0})', [a.autoName]), () => api.rename(a.id, '')) : null,
    a.plan ? item(T('요금제 라벨 바꾸기'), () => { const c = $(`.col[data-id="${CSS.escape(a.id)}"] .plan`); if (c) showPlanMenu(a, c); }) : null,
    a.service === 'antigravity' ? item(T('다시 읽기'), () => api.login(a.id, false)) : a.service === 'openclaw' ? item(T('다시 연결'), () => api.login(a.id, false)) : item(T('다시 로그인'), () => api.login(a.id, false)),
    a.service === 'antigravity' || a.service === 'openclaw' ? null : item(T('다른 계정으로 바꾸기'), () => api.login(a.id, true)),
    // 로그인 길 ②(12-12 23:20): 앱 안 로그인이 막혔을 때 — 다른 브라우저 이름으로 다시
    a.service === 'gemini' || a.service === 'chatgpt' ? item(T('다른 방법으로 로그인 (막혔을 때)'), () => api.login(a.id, false, true)) : null,
    a.service === 'openclaw' ? item(T('게이트웨이 주소 바꾸기…'), () => openclawAddressModal(a.gatewayUrl || '', (url) => api.openclawConnect(a.id, url))) : null,
    item(T('플랫폼 바꾸기…'), () => openServiceMenu(a, $(`.col[data-id="${CSS.escape(a.id)}"] .col-menu`) || anchor)),
    // ── API(콘솔 로그인이 따로 있는 서비스만)
    hasApi ? head('API') : null,
    !a.service || a.service === 'claude' ? item(a.api?.state === 'ok' ? T('콘솔(API) 다시 로그인') : T('콘솔(API) 로그인'), () => api.consoleLogin(a.id)) : null,
    a.service === 'gemini' || a.service === 'chatgpt'
      ? item(a.api?.state === 'ok' ? T('API 다시 로그인') : T('API 로그인 ({0})', [a.service === 'gemini' ? T('AI 스튜디오') : T('OpenAI 플랫폼')]), () => api.consoleLogin(a.id))
      : null,
    (a.api?.projects || []).length ? item(T('API 프로젝트 고르기…'), () => openApiProjectsMenu(a, anchor)) : null,
    el('hr'),
    item(T('원본 응답 보기 (진단용)'), () => showRaw(a)),
    item(T('이 계정 지우기'), () => confirmRemove(a), 'danger'),
  ], 'right');
}

/** 이 칸에 보일 항목 고르기(12-13 11:36) — 누르면 바로 켜고 끔(메뉴는 열린 채), 바깥을 누르면 닫힘 */
/** 칸 메뉴 'API 프로젝트 고르기…' — 고른 프로젝트(워크스페이스)만 API 사용량 자리에 한 줄씩. 아무것도 안 고르면 전체 한 줄 */
function openApiProjectsMenu(a, anchor) {
  const list = a.api?.projects || [];
  const anc = () => $(`.col[data-id="${CSS.escape(a.id)}"] .col-menu`) || anchor;
  const draw = () => showMenu(anc(), [
    el('div', { class: 'menu-head', text: T('{0} — API에 표시할 프로젝트', [a.name]) }),
    ...list.map((p) => el('button', { class: 'menu-check', title: p.id, onclick: () => { toggleApiProject(a.id, p.id); draw(); } }, [
      el('span', { class: 'mc-box', text: apiPicked(a.id).includes(p.id) ? '✓' : '' }), `${p.name} · ${p.monthText || money(p.monthCents)}`,
    ])),
    el('div', { class: 'menu-note', text: T('고르지 않으면 이번 달 전체 합계 한 줄만 표시해요') }),
  ], 'right');
  draw();
}

/** 칸마다 뺄 항목 고르기 메뉴 — 서비스마다 고를 수 있는 항목(parts)이 다름(Claude는 s5·wk·fb·bill·duet·api·sess). 체크하면 togglePart 뒤 메뉴를 다시 그려 열어 둠 */
function openPartsMenu(a, anchor) {
  const claude = !a.service || a.service === 'claude';
  const parts = claude ? ['s5', 'wk', 'fb', 'bill', 'duet', 'api', 'sess']
    : a.service === 'antigravity' || a.service === 'openclaw' ? ['sess']
    : a.service === 'higgsfield' ? ['links', 'bill', 'recent', 'api', 'sess']
    : ['api', 'sess'];   // 다른 서비스: API 사용량·세션만
  if (!parts.length) { showMenu(anchor, [el('button', { text: T('이 플랫폼 칸은 고를 항목이 없어요'), disabled: true })], 'right'); return; }
  const anc = () => $(`.col[data-id="${CSS.escape(a.id)}"] .col-menu`) || anchor;   // 다시 그리면 버튼이 새로 생김
  const draw = () => showMenu(anc(), [
    el('div', { class: 'menu-head', text: T('{0} — 표시할 항목', [a.name]) }),
    ...parts.map((p) => el('button', { class: 'menu-check', onclick: () => { togglePart(a.id, p); draw(); } }, [
      // Higgsfield 칸의 'api' 자리 = 모델 묶음(무제한 모델 · 무료 생성 · 만들 수 있는 횟수), 'sess' = 생성물 · 크레딧 내역
      el('span', { class: 'mc-box', text: partOff(a.id, p) ? '' : '✓' }),
      a.service === 'higgsfield' && p === 'api' ? T('모델(무제한 · 무료 · 횟수)')
        : a.service === 'higgsfield' && p === 'sess' ? T('생성물 · 크레딧 내역')
        : PART_NAMES[p],
    ])),
  ], 'right');
  draw();
}

/**
 * 고를 수 있는 서비스 — '계정 추가'와 '서비스 바꾸기'가 같은 목록을 쓴다. [서비스 id, 이름, 풍선말]
 * (id는 src/services/table.js 의 SERVICES 열쇠와 같아야 한다)
 */
const SERVICE_CHOICES = [
  ['claude', 'Claude', T('claude.ai 로그인 — 5시간·주간 한도, 세션, 듀엣 크레딧, API')],
  ['gemini', 'Gemini', T('Google 계정 로그인 — Gemini 앱 사용량(5시간·주간 한도)')],
  ['chatgpt', 'ChatGPT', T('chatgpt.com 로그인 — Codex 사용량(5시간·주간, 무료는 30일)·크레딧')],
  ['higgsfield', 'Higgsfield', T('higgsfield.ai 로그인 — 월간 크레딧(남은 양)·요금제')],   // 12-15 12:35
  ['antigravity', 'Antigravity', T('이 컴퓨터의 Antigravity 명령줄 도구(agy)로 읽음 — 로그인 창 없음')],
  ['openclaw', 'OpenClaw', T('본체에서는 명령으로, 다른 컴퓨터에서는 웹 화면으로 읽음(처음 한 번 페어링) — 비용(오늘·7일·30일)·세션')],
];
/**
 * 아직 지원하지 않지만 넣을 서비스 — '계정 추가' 목록 끝에 고를 수 없는 줄로 보임('추가 예정').
 *   지원하게 되면 여기서 빼고 SERVICE_CHOICES · src/services/table.js에 넣을 것.
 */
const SERVICE_SOON = [['suno', 'Suno'], ['elevenlabs', 'ElevenLabs'], ['hermes', 'Hermes'], ['grok', 'Grok'], ['kakaotalk', T('카카오톡')], ['telegram', T('텔레그램')]];
/**
 * 로그인 안내 — 짧은 한 줄은 늘 보이고, 누르면 자세한 글이 펼쳐짐
 *   쓰는 곳: 계정 추가 메뉴 · 서비스 메뉴 · 설정 › 계정(settings-init.js가 #login-info 자리에 넣음) — 글은 여기 한 곳에서만 고친다.
 *   글은 코드로 확인한 사실만: src/login-window.js(서비스 사이트를 그대로 엶 · 미리 넣는 스크립트 없음) · 칸마다 따로 된
 *   저장소 persist:acct-…(%APPDATA%\ClaudeUsage 안) · 밖으로 보내는 곳은 src/phone-sync.js 하나(켰을 때만). 코드가 바뀌면 글도 맞출 것.
 */
const LOGIN_INFO_SHORT = T('공식 로그인 페이지가 열려요. 로그인 정보는 이 컴퓨터에만 저장돼요.');
const LOGIN_INFO_DETAIL = [
  [T('로그인 유지'), T('로그인하면 플랫폼이 로그인 상태(쿠키)를 발급해요. 허브는 이를 계정 칸마다 따로 이 컴퓨터에 저장하고, 다음에 켤 때 그대로 써요. 비밀번호는 저장하지 않아요.')],
  [T('다시 로그인'), T('로그인 상태는 플랫폼이 정한 기간이 지나면 끝나요. 그 플랫폼에서 로그아웃하거나 비밀번호를 바꿔도 끝나요. 이때 칸에 \'로그인이 필요해요\'가 떠요.')],
  //   — 로그인 창 아래 띠(src/login-window.js LOGIN_TIPS)와 같은 내용을 서비스별로 모아 둠
  [T('로그인이 막힐 때'),
    T('Google 등으로 계속하기가 \'안전하지 않은 브라우저\'로 막히면 그 버튼 대신 이메일 주소로 로그인하세요. ')
    + T('Claude·Higgsfield는 메일로 받은 링크·코드, ChatGPT는 비밀번호나 메일 코드, Gemini는 Google 이메일 주소를 직접 입력해요. ')
    + T('로그인 창 아래 \'처음부터\'로 다시 시작할 수 있어요.')],
  [T('사람 확인'), T('Cloudflare 등의 \'사람인지 확인\'은 창에서 직접 체크하세요. 계속 실패하면 창을 닫고 다시 여세요.')],
  [T('2단계 인증'), T('휴대폰 승인과 인증 코드 입력은 화면 안내대로 직접 하세요. 허브는 코드를 읽거나 넣지 않아요.')],
  [T('패스키(맥)'), T('맥에서는 로그인 창에서 패스키(Touch ID · iCloud 키체인)를 쓸 수 없어요. \'다른 방법으로 시도하기\'로 비밀번호나 메일 코드를 쓰세요.')],
  [T('창 닫힘'), T('로그인되면 창이 자동으로 닫혀요. OpenClaw 연결 창은 사용량이 보이면 직접 닫으세요.')],
  [T('외부 전송'), T('로그인 정보는 그 플랫폼에만 전달돼요. \'폰·웹으로 보내기\'를 켜면 사용량 수치·세션 제목 같은 표시용 정보만 올라가요.')],
  [T('공유 범위'), T('로그인 상태는 이 컴퓨터의 사용자 계정 안에 저장돼요. 같은 사용자 계정을 쓰는 사람과는 공유돼요.')],
];
/** 안내 덩어리 하나를 만든다. 메뉴 안에서 눌러도 메뉴가 닫히지 않음(메뉴는 #menu 밖을 누를 때만 닫힘) */
function loginInfoBlock(cls = '') {
  return el('details', { class: `login-info ${cls}`.trim(), ontoggle: (e) => { if (e.currentTarget.closest('#menu')) { refitMenu(); requestAnimationFrame(refitMenu); } } }, [
    el('summary', {}, [el('span', { class: 'li-short', text: LOGIN_INFO_SHORT }), el('span', { class: 'li-more', text: T('자세히') })]),
    el('dl', {}, LOGIN_INFO_DETAIL.flatMap(([k, v]) => [el('dt', { text: k }), el('dd', { text: v })])),
  ]);
}

/** 계정 추가 — 어느 서비스인지 고르면 그 서비스 로그인 창이 뜸 (12-12 22:46) */
function openAddMenu(anchor) {
  showMenu(anchor, [
    ...SERVICE_CHOICES.map(([svc, text, note]) => el('button', { onclick: () => {
      closeMenu();
      if (svc === 'openclaw') openclawAddressModal('', (url) => api.addAccount('openclaw', { gatewayUrl: url }));   // 주소부터(본체면 비움)
      else api.addAccount(svc);
    }, title: note }, [text])),
    ...SERVICE_SOON.map(([, text]) => el('button', { class: 'menu-soon', disabled: true, title: T('{0} — 추가 예정', [text]) }, [el('span', { text }), el('span', { class: 'ms-tag', text: T('추가 예정') })])),
    loginInfoBlock('in-menu'),
  ], 'right');
}

/**
 * OpenClaw 연결 창 — 게이트웨이 주소를 받는다(12-14 22:08)
 *   본체(게이트웨이가 도는 컴퓨터)면 비워 둠 → 명령으로 읽음. 다른 컴퓨터면 Tailscale 주소 → 웹 화면 페어링.
 *   onOk(url) — url은 빈 글자일 수 있음
 */
function openclawAddressModal(current, onOk) {
  const input = el('input', { type: 'text', class: 'text-in oc-url', placeholder: T('https://기기이름.tailnet.ts.net'), spellcheck: 'false', value: current || '' });
  const ok = () => { closeModal(); onOk(input.value.trim()); };
  openModal(T('OpenClaw 연결'), '', [el('button', { text: T('취소'), onclick: closeModal }), el('button', { text: T('연결'), class: 'primary', onclick: ok })]);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') ok(); });
  $('#modal-body').replaceChildren(
    el('dl', { class: 'oc-how' }, [
      el('dt', { text: T('본체') }), el('dd', { text: T('게이트웨이가 실행 중인 컴퓨터예요. 주소를 비워 두면 이 컴퓨터의 OpenClaw 명령으로 바로 읽어요. 승인은 필요 없어요.') }),
      el('dt', { text: T('다른 컴퓨터') }), el('dd', { text: T('게이트웨이 주소(Tailscale 주소)를 입력하세요. 처음 한 번 열리는 창에서 \'이 브라우저 페어링\'을 누르고, 본체 터미널에서 openclaw pair 코드로 승인하세요.') }),
      el('dt', { text: T('읽는 순서') }), el('dd', { text: T('명령으로 먼저 읽고, 안 되면 주소의 웹 화면으로 읽어요.') }),
    ]),
    el('label', { class: 'oc-url-row' }, [el('span', { class: 'set-k', text: T('게이트웨이 주소') }), input]),
  );
  input.focus();
}

/**
 * 이미 있는 칸의 서비스 고르기 (12-14 21:38)
 *   부르는 곳 둘: ① 한 번도 로그인한 적 없는 칸(a.fresh)의 '로그인' 단추 → loginAccount()  ② 칸 메뉴 '서비스 바꾸기…'
 *   고르면 그 서비스로 바꾸고 바로 로그인 창을 연다(안티그래비티는 로그인 창 없이 읽기만) — 계정 추가와 같은 흐름.
 *   지금 서비스에는 ✓. 같은 서비스를 다시 고르면 바꾸지 않고 로그인만.
 */
function openServiceMenu(a, anchor) {
  const cur = a.service || 'claude';
  showMenu(anchor, [
    el('div', { class: 'menu-head', text: T('{0} — 플랫폼', [a.name]) }),
    ...SERVICE_CHOICES.map(([svc, text, note]) => el('button', {
      class: svc === cur ? 'pick checked' : 'pick', title: note,
      onclick: () => {
        closeMenu();
        if (svc === 'openclaw') openclawAddressModal(a.gatewayUrl || '', async (url) => { await api.setService(a.id, 'openclaw', false); api.openclawConnect(a.id, url); });
        else api.setService(a.id, svc, true);
      },
    }, [text])),
    loginInfoBlock('in-menu'),
  ], 'right');
}

/** '로그인' 단추(계정 칸·설정 › 계정) — 빈 칸이면 서비스부터 고르고, 로그인한 적 있는 칸이면 그 서비스로 바로 */
function loginAccount(a, anchor) {
  if (a.fresh && anchor) openServiceMenu(a, anchor);
  else api.login(a.id, false);
}

/** 숨긴 칸 메뉴: 하나씩 다시 보이기 · 모두 다시 보이기 */
/** 윗줄 '테마' 단추 메뉴 — 밝기(밝게·어둡게·시스템 설정) · 테마(기본·유리) · 흑백. 설정 › 화면과 같은 값이고 고르면 바로 바뀜 */
function openThemeMenu(anchor) {
  const st = state?.settings || {};
  const mode = st.mode || 'dark', look = st.look || 'basic';
  const pick = (text, key, value, cur) => el('button', { class: cur === value ? 'pick checked' : 'pick', text, onclick: () => { closeMenu(); saveSettings({ [key]: value }); } });
  showMenu(anchor, [
    el('div', { class: 'menu-head', text: T('밝기') }),
    pick(T('밝게'), 'mode', 'light', mode), pick(T('어둡게'), 'mode', 'dark', mode), pick(T('시스템 설정'), 'mode', 'system', mode),
    el('hr'),
    el('div', { class: 'menu-head', text: T('테마') }),
    pick(T('기본'), 'look', 'basic', look), pick(T('유리'), 'look', 'glass', look),
    el('hr'),
    el('button', { class: 'menu-check', onclick: () => { closeMenu(); saveSettings({ mono: !st.mono }); } }, [el('span', { class: 'mc-box', text: st.mono ? '✓' : '' }), T('흑백')]),
  ], 'right');
}
/** 숨긴 계정 다시 보이기 메뉴 — 숨긴 계정마다 한 줄, 둘 이상이면 '모두 다시 보이기'도(api.hideAccount(id, false)). 윗줄 숨긴 계정 단추(#btn-hidden)가 엶 */
function openHiddenMenu(anchor) {
  const hidden = (state?.accounts || []).filter(a => a.hidden);
  const item = (text, fn) => el('button', { text, onclick: () => { closeMenu(); fn(); } });
  showMenu(anchor, [
    ...hidden.map(a => item(T('{0} 다시 표시', [a.name]), () => api.hideAccount(a.id, false))),
    hidden.length > 1 ? el('hr') : null,
    hidden.length > 1 ? item(T('모두 다시 표시 ({0}개)', [hidden.length]), () => hidden.forEach(a => api.hideAccount(a.id, false))) : null,
  ], 'right');
}
