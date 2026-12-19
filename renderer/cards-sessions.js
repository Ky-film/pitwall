'use strict';
/**
 * renderer/cards-sessions.js — 계정 칸의 세션 목록과 열기 동작: 더보기 줄 수(moreN — 묶음마다) · 세션 묶음(sessionsBlock) · 세션 줄 ·
 *   이름 고치기 · 열기(bindGo — 짧게 = 옆에 나눠서 · 길게/오른쪽 = 열 곳 고르기) · '이동' 단추 · 열 곳 메뉴.
 *   옆 칸 목록(sidelist.js)과 Higgsfield 묶음(cards-higgs.js)도 이 함수들을 쓴다.
 * 실리는 곳: index.html <script> 24개 가운데 7째(앞 cards-api.js · 뒤 sidelist.js)
 * 전역으로 내놓는 이름(함수): moreButtons · sessionsBlock · sessionRow · sessionTitle · bindGo · goButton · showGoMenu
 * 전역으로 내놓는 이름(값): KIND_KO · VIA_KO · localTag · moreN · MORE_STEP · moreOf · colIsOpen · moreText
 * 조심할 것: moreN(더 펼친 줄 수)은 app.js colSig가 칸 서명에 넣는다 — 이름을 바꾸면 그쪽도.
 */

// ─────────────────────────────────────────────────────────────
// 세션 목록
//   작업 중 = 도는 원 · 새 답변(안 읽음) = 파란 점 · 멈춤 = 빈 원
//   목록 칸(.sess-list)은 남는 높이를 채우고, 다 보이는 줄 수는 layout.js 가 세어 '+n개 더보기'.
// ─────────────────────────────────────────────────────────────
//  - chat : claude.ai 웹·데스크톱 앱의 대화 = 코워크
//  - pc   : 이 PC 등에서 원격 연결로 붙은 Claude Code
//  - code : 클라우드에서 도는 Claude Code
const KIND_KO = { chat: T('코워크'), pc: T('코드·PC'), code: T('코드·클라우드'), gpt: 'ChatGPT', agy: 'Antigravity', higgsfield: T('Higgsfield 크레딧 내역'), gemini: T('Gemini 대화'), local: T('코드 대화') };
const VIA_KO = { cli: T('터미널'), app: T('앱'), ide: T('편집기') };
/** 터미널 대화의 꼬리표: 이 컴퓨터면 '로컬', 다른 컴퓨터면 그 컴퓨터 이름 */
const localTag = (x) => VIA_KO[x.via] || (x.remote ? String(x.host || T('다른 컴퓨터')) : T('로컬'));
// '더보기'로 더 펼친 줄 수 — 묶음마다 따로('<계정 id>:sess|ledger|hg|hfree|hmake'), 화면을 다시 그려도 유지.
//   12-15 22:47 — 한 번에 MORE_STEP줄, '접기'는 처음 줄 수로.
//   펼친 묶음이 있는 칸은 .is-open — 그 칸만 길어지고 옆 칸은 그대로(layout.js limitOpenCols)
const moreN = new Map();
const MORE_STEP = 5;
const moreOf = (key) => moreN.get(key) || 0;
const colIsOpen = (accountId) => [...moreN.keys()].some((k) => k.startsWith(`${accountId}:`) && moreN.get(k) > 0);
/** '더보기' 글 — 한 번에 5개, 남은 수가 더 많으면 함께 적음 */
const moreText = (left) => (left > MORE_STEP ? T('+{0}개 더보기 · {1}개 남음', [MORE_STEP, left]) : T('+{0}개 더보기', [left]));
/** 더보기 · 접기 단추 줄. total = 전체 줄 수, shown = 지금 보이는 수(펼쳤을 때) */
function moreButtons(key, total, shown) {
  const extra = moreOf(key), left = Math.max(0, total - shown);
  const more = el('button', { class: 'more-btn', text: moreText(left), onclick: () => { moreN.set(key, extra + MORE_STEP); render(state); } });
  more.hidden = left <= 0;
  const out = [more];
  if (extra > 0) out.push(el('button', { class: 'more-btn fold-btn', text: T('접기'), onclick: () => { moreN.delete(key); render(state); } }));
  return out;
}

/**
 * 칸의 세션 묶음(Higgsfield는 크레딧 내역) — list=세션 항목, accountId. 머리 글은 서비스마다 다름 · 설정 '세션 개수'는 세션 줄만 셈(프로젝트 머리 줄은 덤) · 더 있으면 더보기. 실제로 몇 줄 보일지는 layout.js
 *   fitList가 정함
 */
function sessionsBlock(list, accountId) {
  const hours = sessHoursFor(accountId);
  const running = list.filter(x => x.state === 'running').length;
  const box = el('section', { class: 'block sessions' }, [
    el('div', { class: 'block-head' }, [
      list.length && list.every((x) => x.kind === 'higgsfield')
        ? el('span', {}, [T('크레딧 내역')])   // 생성물이 아닌 줄(채움 · 차감 · 짝을 못 찾은 사용) — 생성물은 위 묶음(higgsGensBlock)
        : list.length && list.every((x) => x.kind === 'gemini')
        ? el('span', {}, [T('세션'), el('span', { class: 'lg', text: T(' · 최근 대화') })])   // Gemini는 화면에 시각이 없어 최근 10개(12-15 15:33)
        : list.length && list.every((x) => x.kind === 'openclaw')
        // 세션 화면 차례(최근 움직인 차례)로 읽혔으면 '최근순', 사용량 화면 줄뿐이면(시각 없음) '최근 30일'
        ? el('span', {}, [T('세션'), el('span', { class: 'lg', text: list.some((x) => x.at) ? T(' · 최근순') : T(' · 최근 30일') })])
        // 'N시간 안'을 누르면 이 칸만의 세션 보일 시간 고르기(12-15 12:07) — 머리를 누르면 접히는 것과 따로
        : el('span', {}, [T('세션'), el('span', { class: 'lg', text: ' · ' }), sessHoursPick(accountId, hours)]),
      running ? el('span', { class: 'badge' }, [spinner(), el('span', { text: T('{0} 작업 중', [running]) })]) : null,
    ]),
  ]);
  if (list.length === 0) {
    // 12-13 13:44 — 비어 있어도 같은 높이
    const empty = el('div', { class: 'sess-empty' }, [el('div', { class: 'block-note muted', text: T('이 기간에 활동한 세션 없음') })]);
    empty.style.setProperty('--rows', String(sessRows()));
    box.append(empty, el('div', { class: 'more-pad', 'aria-hidden': 'true' }));
    return box;
  }
  readRowH();
  const mkey = `${accountId}:${list.every((x) => x.kind === 'higgsfield') ? 'ledger' : 'sess'}`;
  const extra = moreOf(mkey), open = extra > 0;
  const ul = el('div', { class: `sess-list${open ? ' open' : ''}` });
  const groups = groupSessions(list);
  // 설정 '세션 개수'는 세션 줄만 센다 — 프로젝트 머리 줄은 그 위에 덤으로
  //   (12-13 17:33: 전에는 머리 줄도 한 줄로 쳐서 '프로젝트 없음' 머리 + 세션 4줄이 됐음)
  const want = sessRows();
  let heads = 0;
  if (groups) { let left = want; for (const g of groups) { if (left <= 0) break; heads++; left -= g.items.length; } }
  const cap = want + heads;                                              // 보일 줄 수(머리 줄 포함)
  // 줄 수가 적어도 그만큼 자리를 둔다(13:44) — 아래 칸이 그 자리로 올라오지 않게
  ul.style.setProperty('--rows', String(cap));
  ul.style.setProperty('--all', String(cap));   // 판이 이 줄 수보다 길어지지 않게(layout.js fitBoardHeight)
  ul.dataset.cap = String(cap);                                          // 이 줄 수까지만 보이고 나머지는 더보기(layout.js fitList)
  // 프로젝트가 있으면 묶음 머리 줄(세션 줄과 같은 높이 — 줄 수 세기가 그대로 맞게)
  // 펼쳤으면(open) 설정 개수 + 더 편 줄 수까지만 넣고, 아니면 전부 넣어 두고 layout.js가 들어가는 만큼만 보임
  const limit = want + extra;
  let nSess = 0;
  const put = (node) => { if (open && nSess >= limit) return false; nSess++; if (nSess > want) node.classList.add('x-more'); ul.append(node); return true; };
  if (groups) {
    outer: for (const g of groups) {
      if (open && nSess >= limit) break;
      ul.append(el('div', {
        class: `sess-proj${g.key ? '' : ' none'}${nSess >= want ? ' x-more' : ''}`,
        title: g.oc ? (g.key ? T('그룹: {0}', [g.name]) : T('그룹에 속하지 않은 세션')) : g.key ? T('프로젝트: {0}', [g.name]) : T('프로젝트에 넣지 않은 세션'),
      }, [
        icon(ICON.folder, 11), el('span', { class: 'sp-name', text: g.name }), el('span', { class: 'sp-n', text: String(g.items.length) }),
      ]));
      for (const x of g.items) if (!put(sessionRow(x, accountId))) break outer;
    }
  } else for (const x of nestChildren(list)) if (!put(sessionRow(x, accountId))) break;
  box.append(ul);
  if (list.length > want || open) {
    const btns = moreButtons(mkey, list.length, open ? Math.min(limit, list.length) : want);
    if (!open) btns[0].hidden = false;   // 접힌 상태의 글·숨김은 layout.js fitList가 보이는 줄 수로 다시 정함
    box.append(...btns);
  } else box.append(el('div', { class: 'more-pad', 'aria-hidden': 'true' }));   // '더보기' 줄 자리
  return box;
}

/** 세션 줄 하나 — x=세션 항목. 풍선말(새 답변 · 제목 · 종류 · 마지막 활동) · 상태 글(작업 중 / 시각 / 토큰) · 이동 단추. 열 수 있으면(canGo) bindGo로 짧게=옆에 열기 · 길게=열 곳 고르기 */
function sessionRow(x, accountId) {
  // 풍선말 — 한 글(템플릿)을 '${' 바로 뒤에서만 줄을 바꿔 폈다(글 내용은 그대로)
  const tip = `${x.state === 'unread' ? T('● 새 답변\n') : ''}${x.title}${
    x.detail ? `\n${x.detail}${x.tail ? ` · ${x.tail}${x.kind === 'higgsfield' ? T(' 크레딧') : T(' 토큰')}` : ''}` : ''}${
    x.customTitle ? T('\n(원래 제목: {0})', [x.origTitle]) : ''}\n${
    x.noGo ? T('이름 누르기: 이름 바꾸기(허브에서만 바뀜)') : T('누르기: 옆에 나눠서 열기 · 길게 누르기·우클릭: 열 곳 고르기 · 이름 바꾸기')}\n${
    KIND_KO[x.kind] || ''}${
    x.local ? `${VIA_KO[x.via] ? T(' · {0}에서', [VIA_KO[x.via]]) : ''}${x.remote ? T(' · {0} 컴퓨터', [x.host]) : T(' · 이 컴퓨터')}` : ''}${
    x.connected ? T(' · PC 원격 연결 켜짐') : ''}${
    x.at ? T(' · 마지막 활동 {0}', [x.atApprox ? ago(x.at) : hhmm(x.at)]) : ''}`;   // atApprox: 'N시간 전' 글에서 어림한 시각(OpenClaw)
  // '새 답변 · '은 파란 점·글색으로 이미 보임 → 줄에는 시각만(이름 자리를 넓힘, 12-12 06:29) — 마우스를 올리면 글로
  const status = x.state === 'running' ? T('작업 중') : x.kind === 'higgsfield' ? (x.tail || (x.at ? ago(x.at) : '')) : x.at ? ago(x.at) : (x.tail || '');   // OpenClaw: 시각 대신 토큰 · Higgsfield: 크레딧(시각은 풍선말)
  // depth 1 = 이어진 세션(그 세션을 띄운 세션 바로 밑, 들여씀)
  const canGo = !!(x.id && !x.noGo), sess = { id: x.id, kind: x.kind, title: x.title };
  // 열 수 있는 줄: 이름 바꾸기는 고르기 메뉴에(줄을 누르면 열리므로) — 열 수 없는 줄은 전처럼 이름을 눌러 바꿈
  const extra = () => [[T('이름 바꾸기'), () => { const t = row.querySelector('.st'); if (t) startRename(x.id, t, 'session', { canReset: !!x.customTitle }); }]];
  const row = el('div', {
    class: `sess ${x.state}${x.customTitle ? ' has-custom' : ''}${x.depth ? ' child' : ''}${canGo ? ' can-go' : ''}`,
    title: x.depth ? T('이어진 세션\n{0}', [tip]) : tip, 'data-sid': x.id || '',
  }, [
    x.state === 'running' ? spinner() : el('span', { class: 'sdot' }),
    sessionTitle(x, canGo),
    x.customTitle && x.id ? el('button', {
      class: 'sess-reset', title: T('원래 제목으로: {0}', [x.origTitle || '']), 'aria-label': T('원래 제목으로'),
      onclick: (e) => { e.stopPropagation(); api.renameSession(x.id, ''); },
    }, [icon(ICON.undo, 11)]) : null,
    x.local ? el('span', { class: 'kind local', text: localTag(x), title: T('{0}에서 실행한 코드 대화{1}', [x.remote ? T('{0} 컴퓨터', [x.host]) : T('이 컴퓨터'), VIA_KO[x.via] ? ` (${VIA_KO[x.via]})` : '']) })
      : x.noGo || x.kind === 'openclaw' || x.kind === 'gemini' ? null : el('span', { class: `kind ${x.kind}`, text: KIND_KO[x.kind] || '', title: KIND_KO[x.kind] || '' }),
    el('span', { class: 'sk', text: status }),
    // 이동: Claude 대화 · OpenClaw 세션(게이트웨이 대화 화면 — 12-15 15:11) · Gemini 대화(15:33) — 다른 서비스 대화는 아직 허브 안에서 열지 않음(noGo)
    canGo ? goButton(accountId, sess, { extra }) : null,
  ]);
  if (canGo) bindGo(row, accountId, sess, extra);
  return row;
}

/** 방 이름 — 누르면 그 자리에서 이름 바꾸기 (비우고 Enter = 원래 제목으로) */
function sessionTitle(x, canGo = false) {
  const t = el('span', { class: `st${x.customTitle ? ' custom' : ''}`, text: x.title });
  if (x.id && !canGo) t.addEventListener('click', () => startRename(x.id, t, 'session', { canReset: !!x.customTitle }));
  return t;
}

/**
 * 열기 동작(12-15 23:49):
 *   줄(세션 · 생성물) 짧게 누르기 = 옆에 나눠서 열기(12-16 00:06) · 길게(0.45초)·오른쪽 클릭 = 열 곳 고르기
 *   '이동' 단추          누르면 열 곳 고르기(옆에 나눠서 / 이 칸에서 / 새 창에서 / 내 브라우저에서)
 * bindGo: 어떤 요소든 '짧게 = 바로 열기 · 길게 = 고르기'로 만듦. 안쪽의 단추·입력 칸을 누른 것은 건드리지 않음.
 *   extra() = 고르기 메뉴에 덧붙일 줄(이름 바꾸기 등)
 */
function bindGo(node, accountId, sess, extra = null) {
  let timer = null, longDone = false;
  const inner = (e) => e.target !== node && e.target.closest('button, input, textarea, select, a, .editing') && e.target.closest('button, input, textarea, select, a, .editing') !== node;
  const menu = () => showGoMenu(node.querySelector('.go-btn, .hg-act') || node, accountId, sess, extra ? extra() : []);
  const cancel = () => { clearTimeout(timer); timer = null; };
  node.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || inner(e)) return;
    longDone = false;
    timer = setTimeout(() => { longDone = true; timer = null; menu(); }, 450);
  });
  node.addEventListener('pointerup', (e) => {
    if (e.button !== 0 || inner(e)) return cancel();
    if (timer && !longDone) { cancel(); openRoomFromHub(accountId, sess, 'side'); } else cancel();
  });
  node.addEventListener('pointerleave', cancel);
  node.addEventListener('contextmenu', (e) => { if (inner(e)) return; e.preventDefault(); cancel(); menu(); });
}
/** '이동' 단추 — 누르면 열 곳 고르기. direct = 바로가기 단추처럼 '짧게 = 바로 열기 · 길게 = 고르기' */
function goButton(accountId, sess, { direct = false, extra = null } = {}) {
  const b = el('button', { class: 'go-btn', type: 'button', title: direct ? T('짧게: 옆에 나눠서 열기 · 길게: 열 곳 고르기') : T('열 곳 고르기'), text: T('열기') });
  if (direct) bindGo(b, accountId, sess, extra);
  else {
    b.addEventListener('click', (e) => { e.stopPropagation(); showGoMenu(b, accountId, sess, extra ? extra() : []); });
    b.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); showGoMenu(b, accountId, sess, extra ? extra() : []); });
  }
  return b;
}

/** 열 곳 고르기 메뉴 — 옆에 나눠서 · 이 칸에서 · 새 창 · 내 브라우저(openSessionExternal). extra=[[글, 함수]…]면 구분선 뒤에 덧붙임(이름 바꾸기 등). 항목을 누르면 메뉴를 먼저 닫음 */
function showGoMenu(anchor, accountId, sess, extra = []) {
  const item = (text, fn, disabled) => el('button', { text, disabled, onclick: () => { closeMenu(); fn(); } });
  showMenu(anchor, [
    item(T('옆에 나눠서 열기'), () => openRoomFromHub(accountId, sess, 'side')),   // 기본 동작(줄을 누를 때와 같음). 칸이 다 찼으면 맨 오른쪽 방을 바꿈
    item(T('이 화면에서 열기'), () => openRoomFromHub(accountId, sess, 'replace')),
    item(T('새 창에서 열기'), () => api.openSession(accountId, sess)),
    // 평소 쓰는 브라우저로(12-15 23:46) — 허브의 로그인과는 따로라, 그 브라우저에 로그인돼 있어야 열림
    item(T('내 브라우저에서 열기'), () => api.openSessionExternal?.(accountId, sess)),
    ...(extra.length ? [el('hr'), ...extra.map(([text, fn]) => item(text, fn))] : []),
  ], 'right');
}
