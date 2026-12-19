'use strict';
/**
 * renderer/alerts.js — 윗줄 '알림' 단추와 온 알림 판(12-17)
 *
 * 맡은 일: main이 쌓아 둔 알림 기록(src/alert-log.js)을 새것부터 보여 준다. 안 읽은 것이 있으면 단추에 숫자.
 *   판을 열면 그때까지 온 것은 읽은 것으로 바뀐다(숫자가 사라짐). 줄을 누르면 그 계정 칸으로 가서 잠깐 테두리를 밝힌다.
 * 누가 부르나: app-init.js init() → initAlerts() 한 번. main이 기록이 바뀔 때마다 api.onAlerts로 알려 줌.
 * 기대는 것: util.js($ · el · ago · EASE_OUT) · app-menu.js(closeMenu) · preload.js(alertsList · alertsRead · alertsClear · onAlerts).
 * 조심할 것:
 *   - 판은 창 안에 그려진다(창 밖으로 못 나감) — 창이 낮으면 판 높이를 창에 맞추고 안에서 넘김.
 *   - 열고 닫기 · 자리 잡기는 보기 조절 판(#view-pop, app-init.js)과 같은 방식. 세션 화면을 가리는 처리는 panes-sync.js COVER_SEL.
 *   - 알림 글은 main이 준 그대로(제목 · 내용) — textContent로만 넣는다.
 */
let alertData = { items: [], unread: 0 };   // main이 준 마지막 목록(새것부터)
let alertUnseen = [];                       // 판을 연 순간 '안 읽음'이었던 id — 열려 있는 동안 새것 표시를 남기려고

/** 단추의 숫자(안 읽은 수) 맞추기 — 0이면 숨김, 99 넘으면 99+ */
function paintAlertBadge() {
  const b = $('#al-badge'), btn = $('#btn-alerts');
  if (!b || !btn) return;
  const n = Number(alertData.unread) || 0;
  b.hidden = n <= 0;
  b.textContent = n > 99 ? '99+' : String(n);
  const tip = n > 0 ? T('알림 · 새 알림 {0}개', [n]) : T('알림');
  btn.title = tip; btn.setAttribute('aria-label', tip);
}

/** 알림 한 줄 — 점(급한 정도 색) | 제목 / 내용 | 언제 */
function alertRow(x) {
  const fresh = alertUnseen.includes(x.id);
  const row = el('button', { type: 'button', class: `ap-row lv-${x.level || 'notice'}${fresh ? ' fresh' : ''}`, 'data-acc': x.acc || '',
    title: x.acc ? T('이 계정 칸으로 가기') : '' }, [
    el('span', { class: 'ap-dot', 'aria-hidden': 'true' }),
    el('span', { class: 'ap-main' }, [
      el('span', { class: 'ap-t', text: x.title || T('알림') }),
      x.body ? el('span', { class: 'ap-b', text: x.body }) : null,
    ]),
    el('span', { class: 'ap-w', text: ago(x.at) }),
  ]);
  row.addEventListener('click', () => { closeAlerts(); if (x.acc) showAlertAccount(x.acc); });
  return row;
}

/** 판 안 목록 다시 그리기 */
function paintAlertList() {
  const list = $('#ap-list'); if (!list) return;
  const items = alertData.items || [];
  list.replaceChildren(...(items.length ? items.map(alertRow) : [el('div', { class: 'ap-empty', text: T('아직 온 알림이 없어요') })]));
  $('#ap-sub').textContent = items.length ? T('{0}개', [items.length]) : '';
  $('#ap-clear').hidden = !items.length;
}

/** 그 계정 칸을 보이게 하고 잠깐 테두리를 밝힘. 숨긴 계정 · 지운 계정이면 아무 일 없음 */
function showAlertAccount(accId) {
  const col = [...document.querySelectorAll('#board .col')].find((c) => c.dataset.id === accId);
  if (!col) return;
  col.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  col.classList.remove('alert-hit'); void col.offsetWidth; col.classList.add('alert-hit');
  setTimeout(() => col.classList.remove('alert-hit'), 1600);
}

function closeAlerts() {
  const pop = $('#alert-pop'), btn = $('#btn-alerts');
  if (!pop || pop.hidden) return;
  pop.hidden = true; btn.setAttribute('aria-expanded', 'false'); btn.classList.remove('on');
  alertUnseen = [];
  barMaybeCollapse();   // 윗줄 자동 숨김: 판이 열린 동안 미뤄 둔 접기를 이제 다시 따짐(마우스가 윗줄 위면 안 접힘 — settings.js)
}

/** 판 열기 — 자리는 열 때 한 번 정함(단추 아래, 윗줄 폭 안). 열면서 모두 읽음으로 */
function openAlerts() {
  const pop = $('#alert-pop'), btn = $('#btn-alerts');
  closeMenu();
  setBarCollapsed(false);   // 윗줄이 접혀 있을 때 연 경우(자판으로 단추에 들어옴): 윗줄부터 폄 — 접힌 동안은 판이 안 보임(css body.bar-collapsed)
  alertUnseen = (alertData.items || []).filter((x) => !x.read).map((x) => x.id);
  paintAlertList();
  pop.hidden = false; btn.setAttribute('aria-expanded', 'true'); btn.classList.add('on');
  placeAlerts();
  pop.animate([{ opacity: 0, transform: 'translateY(-3px) scale(.98)' }, { opacity: 1, transform: 'none' }], { duration: 120, easing: EASE_OUT });
  if (alertData.unread > 0 && typeof api.alertsRead === 'function') api.alertsRead().then(setAlerts).catch(() => {});
}

/** 판 자리 — 단추 아래, 윗줄 폭 안. 열 때와, 열린 채 창 크기가 바뀔 때 다시(창이 줄면 판이 창 밖으로 잘렸음) */
function placeAlerts() {
  const pop = $('#alert-pop'), btn = $('#btn-alerts');
  const r = btn.getBoundingClientRect(), bar = $('#bar').getBoundingClientRect();
  const w = pop.offsetWidth;
  const left = r.right - w >= bar.left ? r.right - w : r.left;
  const top = Math.round(r.bottom + 4);
  pop.style.left = `${Math.round(Math.max(Math.max(6, bar.left), Math.min(left, Math.min(window.innerWidth - 6, bar.right) - w)))}px`;
  pop.style.top = `${top}px`;
  pop.style.maxHeight = `${Math.max(120, window.innerHeight - top - 8)}px`;   // 창이 낮으면 판을 창에 맞춤(안에서 넘김)
}

/** main이 준 목록을 받아 숫자 · (열려 있으면) 목록을 맞춤 */
function setAlerts(a) {
  if (!a || !Array.isArray(a.items)) return;
  alertData = a;
  paintAlertBadge();
  const pop = $('#alert-pop');
  if (pop && !pop.hidden) {
    // 열려 있는 동안 새로 온 것: 바로 보이게 하고 읽음으로
    for (const x of a.items) if (!x.read && !alertUnseen.includes(x.id)) alertUnseen.push(x.id);
    paintAlertList();
    if (a.unread > 0 && typeof api.alertsRead === 'function') api.alertsRead().then(setAlerts).catch(() => {});
  }
}

/** 시작: 단추 · 판 연결, 첫 목록 받기. app-init.js init()이 한 번 부름 */
function initAlerts() {
  const pop = $('#alert-pop'), btn = $('#btn-alerts');
  if (!pop || !btn) return;
  btn.addEventListener('click', () => (pop.hidden ? openAlerts() : closeAlerts()));
  $('#ap-clear').addEventListener('click', () => { if (typeof api.alertsClear === 'function') api.alertsClear().then(setAlerts).catch(() => {}); });
  document.addEventListener('mousedown', (e) => { if (!e.target.closest('#alert-pop, #btn-alerts')) closeAlerts(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeAlerts(); });
  window.addEventListener('resize', () => { if (!pop.hidden) placeAlerts(); });
  if (typeof api.onAlerts === 'function') api.onAlerts(setAlerts);
  if (typeof api.alertsList === 'function') api.alertsList().then(setAlerts).catch(() => {});
}
