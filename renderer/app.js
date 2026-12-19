'use strict';
/**
 * renderer/app.js — 화면의 중심: 상태 받기(render) · 판 그리기(바뀐 칸만 새로 짓기) · 위 줄 · 이름 고치기.
 *
 * 파일 나눔 (index.html 에서 이 차례로 읽음 — 앞 파일의 함수·값을 뒤 파일이 씀)
 *   util.js            DOM·글자·FLIP 도우미
 *   cards*.js          계정 칸 하나 그리기(cards.js 칸 짜기 · -meters 한도 그림 · -setup 준비 안내 · -higgs · -api · -sessions)
 *   sidelist.js        옆 칸(방)이 열려 있을 때의 계정 줄 목록
 *   layout.js          판 배열(한 줄 칸 수 N, 세션 목록 줄 수, 처음 창 크기)
 *   drag.js            칸 끌어서 자리 바꾸기
 *   panes*.js          창 나누기(panes.js 칸 짜기 · -rooms 방 열기·접기 · -sync main에 알리기 · 메뉴 가리기)
 *   settings*.js       설정 판 · 테마 · 처음 안내
 *   app.js             (이 파일) 상태 · 판 · 위 줄 · 이름 고치기
 *   app-menu.js        메뉴 · 칸 ⋯ 메뉴 · 계정 추가 · 서비스 · 테마 · 숨긴 계정 메뉴
 *   app-modal.js       작은 창 · 의견 보내기 · 업데이트 · 원본 보기 · 지우기 확인 · 위젯으로
 *   app-init.js        시작(init — 맨 끝 줄에서 부름) · 칸 크기 단계
 *
 * ▣ 데이터는 main이 'state'로 밀어 준다 → render(state)가 판을 다시 그린다.
 *   이름을 고치는 중·칸을 끄는 중에는 판 다시 그리기를 미뤄 입력·끌기가 끊기지 않게 한다.
 * ▣ 남은 시간 글자는 30초마다 화면에서 직접 다시 계산한다.
 * ▣ 바깥에서 온 글자(계정 이름·조직 이름·오류·원본·방 제목)는 모두 textContent로만 넣는다.
 * 실리는 곳: index.html <script> 24개 가운데 21째(앞 settings-tools.js · 뒤 app-menu.js)
 * 전역으로 내놓는 이름(함수): render · dropStaleEdit · flushPending · renderBoard · boardSigBase · colSig · forgetCol · patchBoard · renderBar · tickRelative
 *   startRename
 * 전역으로 내놓는 이름(값): state · editingId · pendingRender · colSigs · PER_COL_SETTINGS
 * 조심할 것: state는 여기서 let으로 선언된다 — 앞 파일(cards · panes · settings)은 함수 안에서만 읽고, 실릴 때 바로 읽지 않는다
 *   (panes.js hubSettings처럼 typeof로 막은 곳도 있음). 시험 도구(test/fuzz-probe.js · perf-probe.js · CU_WIDGET hjs:)가 state ·
 *   column · render 등 전역을 직접 부른다 — 이름을 바꾸면 시험도.
 */

let state = null;          // 마지막으로 받은 상태
let editingId = null;      // 이름 고치는 중인 것(계정 id·세션 id)
let pendingRender = false; // 미뤄 둔 다시 그리기가 있는지

// ─────────────────────────────────────────────────────────────
// 그리기
// ─────────────────────────────────────────────────────────────
/** 새 상태가 오면: 테마·위 줄·설정은 늘 바로, 판은 고치는 중·끄는 중이 아닐 때만 */
function render(s) {
  if (!s) return;
  state = s;
  dropStaleEdit();
  if (document.documentElement.dataset.platform !== (s.platform || 'win32')) { document.documentElement.dataset.platform = s.platform || 'win32'; macKeyLabels(s.platform); }
  applyThemeFromSettings(s.settings || {});
  renderBar(s);
  renderSettings(s);
  renderOnboard(s);
  if (editingId || drag.active || drag.settling) { pendingRender = true; return; }
  pendingRender = false;
  renderBoard(s);
  renderSideList();   // 옆 칸 모드일 때만 그림(sidelist.js)
  if (typeof refreshRoomRail === 'function') refreshRoomRail();   // 접은 세션 목록의 이름(세션 이름을 바꿨을 수 있음 — panes-rooms.js)
}
/**
 * 이름 고치는 입력 칸이 화면에서 사라졌으면 '고치는 중' 표시를 풂.
 *   입력 칸이 든 줄을 다른 그리기가 통째로 바꾸면(옆 목록 — 방 제목이 바뀔 때 등) blur가 오지 않아 editingId가 남고,
 *   그 뒤로는 새 상태가 와도 판을 영영 다시 그리지 않았음(이름 바꾸기 · 칸 끌기도 안 됨 — 12-16 검수). 상태가 올 때마다 · 이름 고치기를 시작할 때 봄.
 */
function dropStaleEdit() {
  if (editingId && !document.querySelector('.editing input')) editingId = null;
}
/** 미뤄 둔 다시 그리기가 있으면 지금 */
function flushPending() { if (pendingRender && state) render(state); }

/** 계정 칸들 다시 그리기 (스크롤 자리는 #hub-scroll이 그대로라 유지됨) */
function renderBoard(s) {
  const board = $('#board');
  // 숨긴 칸은 판에 그리지 않는다 (12-11 21:07)
  const shown = s.accounts.filter(a => !a.hidden);
  const hiddenN = s.accounts.length - shown.length;
  const empty = shown.length === 0;
  board.classList.toggle('is-empty', empty);
  if (empty && hiddenN) {
    board.replaceChildren(el('div', { class: 'empty' }, [
      el('div', { class: 'empty-mark' }, [icon(ICON.eyeOff, 22)]),
      el('div', { class: 'empty-title', text: T('모든 칸을 숨겼어요') }),
      el('div', { class: 'empty-text', text: T('숨긴 계정이 {0}개 있어요. 메뉴바의 \'숨긴 계정\'을 눌러 다시 표시하세요.', [hiddenN]) }),
      el('button', { class: 'btn primary big', onclick: (e) => openHiddenMenu(e.currentTarget) }, [T('숨긴 계정 보기')]),
    ]));
  } else if (empty) {
    board.replaceChildren(el('div', { class: 'empty' }, [
      el('div', { class: 'empty-mark' }, [icon(ICON.grid, 22)]),
      el('div', { class: 'empty-title', text: T('아직 계정이 없어요') }),
      el('div', { class: 'empty-text', text: T('계정 추가에서 플랫폼(Claude · Gemini · ChatGPT · Higgsfield · Antigravity · OpenClaw)을 고르면 로그인 창이 떠요. 로그인하면 사용량이 여기에 보여요.') }),
      el('button', { class: 'btn primary big', onclick: (e) => openAddMenu(e.currentTarget) }, [el('span', { class: 'plus', text: '+' }), T('계정 추가')]),
    ]));
  } else {
    patchBoard(board, shown);
  }
  updateGrid(false);
  // 자리 높이 맞춤·아래 칸 올리기를 다시 그린 그 자리에서 바로(12-15 12:09)
  //   전에는 다음 그리기 틀(fitBoardHeight)에서만 해서, 칸을 새로 짓고 맞추기 전 한 틀 동안 칸 높이·아래 줄 자리가 풀린 채 보였음.
  //   다음 틀의 fitBoardHeight가 한 번 더 하지만 같은 값이라 움직이지 않음.
  if (typeof equalizeSlots === 'function') { equalizeSlots(); packBoard(); }
  if (typeof scheduleTrimOpts === 'function') scheduleTrimOpts();   // 덧붙임 글이 너무 좁으면 뺌(layout.js)
  watchLists();
  requestAnimationFrame(sendNaturalSize);
  requestAnimationFrame(growWindowForNewCols);   // 칸 수가 늘어 창 너비를 넘으면 창을 넓힘(창 크기를 정해 둔 창 — layout.js)
}

// ── 바뀐 칸만 새로 짓기 (12-16 성능 — 12-15 22:59 · 12-16 03:27)
//   전에는 상태가 올 때마다(세션 20초 · 사용량 3분 · 계정 하나 읽힐 때마다 · 접기 · 더보기 · 설정을 바꿀 때마다) 모든 칸을 새로 지었음
//   — 잰 값: 계정 12개에서 노드 1,084개를 버리고 다시 지음 → 글꼴 · 스타일 · 배치를 처음부터 다시 계산.
//   이제 칸마다 '그 칸을 그리는 데 쓰인 값'을 글자 하나(colSig)로 줄여 두고, 같으면 있던 칸을 그대로 둔다(자리도 옮기지 않음).
//   같다고 보는 기준은 넉넉하게 잡음(조금이라도 다르면 새로 지음): 계정 값 전체 · 그 계정의 늘어난 사용량(state.trend의 acc · recent에서 그 계정 것) ·
//   더보기로 편 줄 수 · 그 계정의 칸 설정(acctOpts · foldBlocks · hideParts · apiProjects) · 나머지 설정 전체 · Higgsfield 값 표 · 운영체제 · 지금 시각의 '분'.
//   cards*.js가 state에서 새 값을 읽게 고치면 여기(boardSigBase · colSig)에도 넣을 것 — 빠뜨리면 그 값이 바뀌어도 칸이 옛 모습으로 남음(시험: test/perf.sh … reuse).
//   '분'을 넣는 까닭: 칸 안의 'n분 전' 같은 글은 지을 때의 시각으로 정해지므로, 분이 바뀌면 전처럼 모두 새로 지어 글이 낡지 않게 함.
//   칸 안을 직접 바꾼 곳(이름 고치는 입력칸 — startRename)은 forgetCol로 표시를 지워 다음에 꼭 새로 짓게 한다.
const colSigs = new WeakMap();   // 칸(.col) → 그 칸을 지을 때의 colSig
/** 칸마다 따로 저장되는 설정 — 열쇠가 계정 id(acctOpts · apiProjects)이거나 '<계정 id>:<무엇>'(foldBlocks · hideParts) */
const PER_COL_SETTINGS = ['acctOpts', 'apiProjects', 'foldBlocks', 'hideParts'];
/** 모든 칸이 함께 따르는 값(한 번 그릴 때 한 번만 만듦). windowSize는 칸 그리기에 쓰이지 않고 창을 끌 때마다 바뀌므로 뺌 */
function boardSigBase(s) {
  const st = { ...(s.settings || {}) };
  delete st.windowSize;
  for (const k of PER_COL_SETTINGS) delete st[k];
  // 늘어난 사용량(trend)은 계정마다 따로 든 값(acc)을 빼고 구간(분)만 — 계정 것은 colSig가 넣음(한 계정의 금액이 늘었다고 모든 칸을 새로 짓지 않게)
  const tr = s.trend || {};
  return JSON.stringify([st, s.higgs || null, s.platform || '', tr.mins || 0, (tr.recent || []).map((r) => r.mins), Math.floor(Date.now() / 60000)]);
}
/** 그 계정 칸을 그리는 데 쓰이는 값 전체를 글자 하나로 */
function colSig(a, s, base) {
  const st = s.settings || {}, own = (map) => Object.entries(map || {}).filter(([k]) => k.startsWith(`${a.id}:`));
  return JSON.stringify([a, s.trend?.acc?.[a.id] || null, (s.trend?.recent || []).map((r) => r.acc?.[a.id] || null), st.acctOpts?.[a.id] || null, st.apiProjects?.[a.id] || null,
    own(st.foldBlocks), own(st.hideParts), [...moreN].filter(([k]) => k.startsWith(`${a.id}:`))]) + base;
}
/** 그 칸(또는 칸 안의 것)을 다음에 꼭 새로 짓게 함 — 칸 안을 직접 바꿨을 때 */
function forgetCol(node) { const c = node?.closest?.('.col'); if (c) colSigs.delete(c); }
/** 판의 칸들을 새 상태에 맞춤: 값이 같은 칸은 그대로 두고, 달라진 칸만 그 자리에서 바꾸고, 없어진 칸은 뺌. 차례가 바뀐 칸만 옮김 */
function patchBoard(board, shown) {
  const old = new Map();
  for (const n of board.children) if (n.classList.contains('col') && n.dataset.id) old.set(n.dataset.id, n);
  const base = boardSigBase(state);
  const next = shown.map((a) => {
    const sig = colSig(a, state, base), had = old.get(a.id);
    if (had && colSigs.get(had) === sig) return had;
    const c = column(a);
    colSigs.set(c, sig);
    return c;
  });
  next.forEach((n, i) => {
    const cur = board.children[i];
    if (cur === n) return;
    if (cur && !next.includes(cur) && cur.dataset?.id === n.dataset.id) cur.replaceWith(n);   // 같은 계정의 옛 칸 → 그 자리에서 바꿈(옆 칸은 건드리지 않음)
    else board.insertBefore(n, cur || null);
  });
  while (board.children.length > next.length) board.lastElementChild.remove();   // 없어진 계정 · 빈 안내 · 차례가 밀려난 옛 칸
}

/** 위 줄: 보일 이름 · 갱신 시각 · 단추 상태 */
function renderBar(s) {
  const name = s.appName || s.settings?.appName || 'PitwAll';
  // 기본 이름(PitwAll)이면 글자 로고(12-19), 직접 지은 이름이면 그 글씨.
  //   같은 것일 때 다시 넣지 않음 — 넣을 때마다 원 · 불빛 움직임이 처음부터 다시 돌기 때문
  const brand = $('#brand'), want = name === 'PitwAll' && typeof LOGO_ART !== 'undefined' ? 'logo' : `t:${name}`;
  if (brand.dataset.show !== want) {
    brand.dataset.show = want;
    if (want === 'logo') { brand.innerHTML = LOGO_ART.word; logoSync(brand); brand.classList.add('is-logo'); brand.title = 'PitwAll'; }
    else { brand.textContent = name; brand.classList.remove('is-logo'); brand.removeAttribute('title'); }
  }
  if (document.title !== name) document.title = name;
  $('#hub-name').textContent = T('허브');
  const iv = s.settings?.intervalSec || 180;
  // 윗줄은 자리가 좁아 영어는 시각만('11:59 PM · every 3m') — 'Updated …'는 풍선말에(12-19 영어판 ⑦ 영어를 짧게)
  $('#updated-t').textContent = s.lastPollAt
    ? T('bar|{0} 갱신', [clockSec(s.lastPollAt)])
    : T('읽는 중…');
  $('#updated').title = s.lastPollAt ? T('{0} 갱신', [clockSec(s.lastPollAt)]) : '';
  $('#updated-iv').textContent = s.lastPollAt ? (iv >= 60 ? T(' · {0}분마다', [iv / 60]) : T(' · {0}초마다', [iv])) : '';   // 위젯의 '{0}분마다'와 열쇠를 나눔 — 영어는 위젯이 좁아 '3m', 여기는 'every 3m'
  $('#btn-pin').classList.toggle('on', !!s.settings?.alwaysOnTop);
  { const cs = s.settings?.cardScale; const fixed = cs != null && cs !== 'auto';   // 칸 크기 토글: 고정이면 배율을 글자로
    $('#btn-cardlock')?.classList.toggle('on', fixed);
    const lb = $('#cardlock-label'); if (lb) lb.textContent = fixed ? T('칸 {0}%', [Math.round(Number(cs) * 100)]) : T('칸 자동');
    if (typeof window.__syncCs === 'function' && document.activeElement !== $('#cs-range')) window.__syncCs();
    if (typeof window.__syncOp === 'function') window.__syncOp();
    syncWinSizePick(); }   // 보기 조절 판 '창 크기' 두 단추(layout.js)
  const running = s.accounts.filter(a => !a.hidden).reduce((n, a) => n + (a.sessions || []).filter(x => x.state === 'running').length, 0);
  // 숨긴 칸이 있으면 위 줄에 눈 단추 + 개수
  const hiddenN = s.accounts.filter(a => a.hidden).length;
  const hb = $('#btn-hidden');
  hb.hidden = hiddenN === 0;
  $('#hidden-n').textContent = hiddenN ? String(hiddenN) : '';
  hb.title = T('숨긴 계정 {0}개 — 눌러서 다시 표시', [hiddenN]);
  const tag = $('#bar-running');
  if (running) {
    if (!tag.firstChild || tag.dataset.n !== String(running)) {
      tag.replaceChildren(spinner(), el('span', { text: T('{0} 작업 중', [running]) }));
      tag.dataset.n = String(running);
    }
    tag.hidden = false;
  } else { tag.hidden = true; tag.dataset.n = ''; }
}

/** 30초마다 남은 시간 글자만 다시 계산 */
function tickRelative() {
  for (const n of $$('[data-reset]')) {
    const ms = Number(n.dataset.reset);
    const rel = n.querySelector('.rel'), short = n.querySelector('.rel-short');
    // 글이 달라졌을 때만 씀 — 같은 글이라도 쓰면 그 줄의 배치를 다시 계산함(12-16 성능: 30초마다 모든 리셋 글을 다시 썼음)
    const t = fmtLeft(ms), ts = fmtLeftShort(ms);
    if (rel && rel.textContent !== t) rel.textContent = t;
    if (short && short.textContent !== ts) short.textContent = ts;
  }
}

// ─────────────────────────────────────────────────────────────
// 이름 고치기 — 칸 이름(name) · 요금제 꼬리표(plan) · 방 이름(session)
//   비우고 저장하면 자동 값(계정 이름 / 요금제 자동 / 원래 제목)으로 돌아간다.
// ─────────────────────────────────────────────────────────────
function startRename(id, nameBox, field = 'name', { canReset = false } = {}) {
  dropStaleEdit();
  if (editingId || !nameBox) return;
  editingId = id;
  const old = nameBox.textContent;
  const input = el('input', {
    value: old, maxlength: field === 'plan' ? '12' : field === 'session' ? '40' : '24',
    placeholder: field === 'plan' ? T('비우면 자동') : field === 'session' ? T('이 허브에서만 바뀌어요 · 비우면 원래 제목') : T('비우면 계정 이름으로'),
    class: field === 'plan' ? 'plan-input' : field === 'session' ? 'sess-input' : 'name-input',
    'aria-label': field === 'session' ? T('세션 이름') : field === 'plan' ? T('요금제 라벨') : T('칸 이름'),
  });
  input.value = old;
  const parts = [input];
  let resetBtn = null;
  if (field === 'session' && canReset) {
    resetBtn = el('button', { class: 'btn tiny', text: T('원래 제목'), title: T('원래 제목으로 되돌리기 — 플랫폼의 대화 제목은 그대로예요.') });
    resetBtn.addEventListener('pointerdown', (e) => e.preventDefault());   // 입력칸 포커스 유지(먼저 저장되지 않게)
    resetBtn.addEventListener('click', () => done(true, ''));
    parts.push(resetBtn);
  }
  forgetCol(nameBox);   // 칸 안을 직접 바꿈 → 끝나면 값이 같아도 이 칸을 새로 지음(patchBoard)
  nameBox.replaceChildren(...parts);
  nameBox.classList.add('editing');
  nameBox.closest('.sess')?.classList.add('editing');
  input.focus(); input.select();
  let finished = false;
  const done = async (save, forced) => {
    if (finished) return;
    finished = true;
    const v = forced !== undefined ? forced : input.value.trim();
    editingId = null;
    try {
      if (save && (forced !== undefined || v !== old)) {
        if (field === 'plan') await api.setPlanLabel(id, v);
        else if (field === 'session') await api.renameSession(id, v);
        else await api.rename(id, v);
      }
    } catch (e) { console.error('[이름 바꾸기] 저장 실패', e); }
    finally {   // 저장이 실패해도 입력칸은 닫고 판을 다시 그림(입력칸이 남아 판이 얼어붙지 않게)
      pendingRender = true;
      flushPending();
    }
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') done(true);
    if (e.key === 'Escape') { e.stopPropagation(); done(false); }
  });
  input.addEventListener('blur', () => done(true));
}
