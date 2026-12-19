'use strict';
/**
 * renderer/widget-input.js — 위젯의 손짓과 시작: 누르기(사건 · 세션 줄 · 계정 줄) · 끌기(창 옮기기) · 넘기기(끝 띠 · 휠 · 화살표 키) ·
 *   두 번 누르기 · 단축키(Ctrl+Shift+W = 허브로) · 상태 받기(api.onState · getState — 여기서 처음 그림) · 시험 손잡이(window.__wtest · clipCount).
 * 실리는 곳: widget.html <script> 14개 가운데 14째(앞 widget-resize.js · 맨 끝)
 * 전역으로 내놓는 이름(함수): openSession · gotoAccount · clickAt · inSwipeZone · scrollerAt · markMore · flashBar · edgeDir · endPress · clipCount · clipCountIn
 * 전역으로 내놓는 이름(값): press · barTimers · EDGE · wheelAt
 * 조심할 것: 위젯 화면의 마지막 파일 — 상태를 받아 그리기 시작하는 줄(api.onState · getState)은 앞 파일이 다 실린 뒤인 여기에 둘 것.
 *   window.__wtest는 시험(CU_WIDGET wjs:)이 부르는 손잡이 — 화면을 바꾸지 않는 읽기 · 차례 조작만 둔다.
 */

// ─────────────────────────────────────────────────────────────
// 누르기 — 사건·세션 줄
// ─────────────────────────────────────────────────────────────
function openSession(accId, sid) {
  const a = lastView?.accounts.find((x) => x.id === accId);
  const s = a?.sessions.find((x) => String(x.id) === String(sid));
  if (a && s && !s.noGo) api.widgetOpenSession?.(a.id, { id: s.id, kind: s.kind, title: s.title });
}
/** 그 계정의 세션 화면으로 넘김 — 화면 쪽 목록(Screens.pagesOf)에 있으면 channel.goto(1 + 번호), 없으면('한도·세션'에서 껐음) 아무것도 안 함 */
function gotoAccount(accId) {
  const i = lastView ? Screens.pagesOf(lastView).findIndex((x) => x.id === accId) : -1;   // '한도·세션'에서 끈 계정은 넘겨 보는 쪽이 없음
  if (i >= 0) channel.goto(1 + i);
}
/** 위젯 면의 짧은 누름 처리 — 알림 화면이면 먼저 닫고(channel.dismiss) 알림의 [열기]를 눌렀을 때만 세션 · 계정을 엶, 그 밖은 누른 자리(세션 줄 등)에 따라 처리 */
function clickAt(target) {
  const ch = channel.current();
  if (ch.screen === 'event') {
    // 한 번 누르면 넘어감(다음 알림 또는 기본 화면) — 방·계정 열기는 아래 단추로만 (12-12 06:07)
    const ev = ch.event;
    const open = target.closest?.('[data-ev-open]');
    channel.dismiss();
    if (open) {
      if (ev.type === 'reply' && ev.session) api.widgetOpenSession?.(ev.acc, ev.session);
      else if (ev.acc) gotoAccount(ev.acc);
    }
    return;
  }
  const row = target.closest?.('[data-sid]');
  if (row) { openSession(row.dataset.acc, row.dataset.sid); return; }
  const r = target.closest?.('[data-acc]');   // 계정 줄(목록·작업 현황) → 그 계정의 세션 화면
  if (r) gotoAccount(r.dataset.acc);
}

// ─────────────────────────────────────────────────────────────
// 끌기(창 옮기기) · 넘기기 · 스크롤 · 두 번 누르기 · 단축키  (규칙은 맨 위 주석)
// ─────────────────────────────────────────────────────────────
let press = null;
/** 눌린 자리가 '넘기기' 자리인가 — 쪽이 없는 모양(noPages)이나 접은 캐릭터는 false · 캐릭터는 화면 칸 안만 · 목록·하나는 어디나 true */
function inSwipeZone(target) {
  const style = currentStyle();
  if (WIDGET_STYLES[style].noPages || wstate?.settings?.widgetCharMini && style === 'character') return false;
  return style === 'character' && panel.dataset.style === 'character' ? character.swipeZone(target) : true;
}
/** 이 자리에서 스크롤할 수 있는 칸(내용이 넘칠 때만) */
function scrollerAt(target) {
  const s = target.closest?.('.sc-scroll');
  return s && panel.contains(s) && s.scrollHeight > s.clientHeight + 1 ? s : null;
}
/** 스크롤 칸 아래·위에 더 있으면 끝을 흐리게(잘린 줄이 '더 있음'으로 읽히게) */
function markMore(s) {
  s.classList.toggle('more-below', s.scrollTop + s.clientHeight < s.scrollHeight - 1);
  s.classList.toggle('more-above', s.scrollTop > 1);
}
panel.addEventListener('scroll', (e) => { if (e.target.classList?.contains('sc-scroll')) markMore(e.target); }, true);
/** 얇은 스크롤 막대를 잠깐 보임 */
const barTimers = new WeakMap();
/** 스크롤 칸 s의 스크롤바를 0.9초 보이게(show-bar) — 다시 부르면 시간을 새로 셈 */
function flashBar(s) {
  s.classList.add('show-bar');
  clearTimeout(barTimers.get(s));
  barTimers.set(s, setTimeout(() => s.classList.remove('show-bar'), 900));
}
/** 넘기기 끝 띠: 화면(목록·하나는 면, 캐릭터는 화면 칸)의 좌우 끝 — 축이 'y'면 위아래 끝. 그 안을 눌렀으면 -1(이전)·+1(다음), 아니면 0 */
const EDGE = 22;
/** 넘기기 끝 띠 판정 — 누른 자리가 화면 가장자리 EDGE(22px) 안이면 -1(이전) · +1(다음), 아니면 0. 가로 방향은 좌우 끝, 세로(axis 'y')면 위아래 끝. 아래 줄 · 메뉴 위나 넘기기 자리 밖이면 0 */
function edgeDir(e) {
  if (!inSwipeZone(e.target) || e.target.closest?.('.w-foot, .w-under, .ch-menu')) return 0;
  const box = (currentStyle() === 'character' ? panel.querySelector('.ch-scr') : panel)?.getBoundingClientRect();
  if (!box) return 0;
  const y = currentAxis() === 'y';
  const pos = y ? e.clientY - box.top : e.clientX - box.left, len = y ? box.height : box.width;
  if (pos < 0 || pos > len) return 0;
  return pos <= EDGE ? -1 : pos >= len - EDGE ? 1 : 0;
}
panel.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || e.target.closest('button')) return;
  try { panel.setPointerCapture(e.pointerId); } catch {}
  press = { x: e.clientX, y: e.clientY, mode: null, target: e.target, edge: edgeDir(e) };
  pet.poke();
});
panel.addEventListener('pointermove', (e) => {
  if (!press || press.mode) return;
  if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > 4) {   // 어디를 잡든 끌면 창 옮기기
    press.mode = 'drag';
    panel.classList.add('dragging');
    if (stage.on) stageStop();
    api.widgetDragStart?.(stage.on ? stage.walk : null);   // 무대면 지금 걸어 간 거리(놓을 때 그 자리가 새 홈)
  }
});
/** 눌렀다 뗌(pointerup · lostpointercapture) 처리 — 끌었으면 끌기 끝 알림(widgetDragEnd)과 새 홈 정하기 · 끝 띠를 눌렀으면 화면 넘기기(알림 화면 제외) · 그 밖은 clickAt. press가 없으면 무시 */
function endPress(e) {
  if (!press) return;
  const p = press; press = null;
  if (p.mode === 'drag') {
    panel.classList.remove('dragging'); api.widgetDragEnd?.(); pet.newHome();
    setTimeout(() => { character.placeMenu?.(); placeUnder(); }, 120);   // 화면 아래 끝에 놓았으면 메뉴 줄을 몸 위쪽으로(마우스가 올라간 채라도 — 검수 16번)
    return;
  }
  if (e.type !== 'pointerup') return;
  if (p.edge && channel.current().screen !== 'event') { channel.flip(p.edge); return; }   // 끝 띠 = 넘기기(알림 화면은 눌러 넘어가는 것이 먼저)
  clickAt(p.target);
}
panel.addEventListener('pointerup', endPress);
// 알림 화면의 단추([세션 열기 · 계정 보기] · [확인]) — 위 pointerdown은 단추를 건너뛰므로(끌기 · 넘기기와 섞이지 않게) 누름은 여기서 받음
//   (12-18: 전에는 이 길이 없어 알림의 '세션 열기'를 눌러도 아무 일이 없었음 — '확인'을 넣다가 찾음)
panel.addEventListener('click', (e) => {
  const b = e.target.closest?.('[data-ev-open], [data-ev-ok]');
  if (!b || !panel.contains(b)) return;
  e.stopPropagation();
  clickAt(b);
});
panel.addEventListener('lostpointercapture', endPress);
panel.addEventListener('dblclick', (e) => { if (!e.target.closest('button, .rz') && !edgeDir(e)) toHub(); });

let wheelAt = 0;
panel.addEventListener('wheel', (e) => {
  if (!inSwipeZone(e.target)) return;
  const s = scrollerAt(e.target);
  if (s && !e.shiftKey && Math.abs(e.deltaY) >= Math.abs(e.deltaX)) {   // 세로 휠 = 스크롤(브라우저 기본)
    const canDown = s.scrollTop + s.clientHeight < s.scrollHeight - 1, canUp = s.scrollTop > 0;
    if ((e.deltaY > 0 && canDown) || (e.deltaY < 0 && canUp)) { flashBar(s); channel.touch(); return; }
    // 끝에 닿음 → 아래에서 넘기기로
  }
  // 휠 = 넘기기(스크롤할 것이 없거나 끝에 닿았을 때). 12-16 00:32
  //   배터리를 좌우 넘기기로 바꾼 뒤(12-15 19:31) 세로 휠이 아무 일도 하지 않았음(가로 휠 · Shift+휠만 넘겼음). 이제 어느 축이든 세로 휠로도 넘김.
  const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
  if (Math.abs(d) < 4) return;
  e.preventDefault();
  const now = Date.now();
  if (now - wheelAt < 350) return;
  wheelAt = now;
  channel.flip(d > 0 ? 1 : -1);
}, { passive: false });

document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.code === 'KeyW') { e.preventDefault(); toHub(); return; }
  if (e.key === 'Enter' && document.activeElement === document.body) { toHub(); return; }
  const axis = currentAxis();
  const prev = axis === 'y' ? 'ArrowUp' : 'ArrowLeft', next = axis === 'y' ? 'ArrowDown' : 'ArrowRight';
  if ((e.key === prev || e.key === next) && !WIDGET_STYLES[currentStyle()].noPages) { e.preventDefault(); channel.flip(e.key === next ? 1 : -1); }
  if (e.key === 'Escape') channel.clear();
});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', render);

api.onState((s) => { wstate = s; render(); pet.poke(); });
api.getState?.().then((s) => { if (!wstate) { wstate = s; render(); } });
api.onFeed?.((events) => channel.push(events));
api.onFeedGoto?.((accId) => gotoAccount(accId));
document.fonts?.ready.then(() => { lastSize = ''; render(); });   // 글꼴이 늦게 오면 폭이 바뀜(작은 띠)
setInterval(render, 30 * 1000);   // 남은 시간 글자

/** 시험(CU_WIDGET wjs:)에서 부르는 손잡이 — 화면을 바꾸지 않는 읽기·차례 조작만 */
window.__wtest = {
  clear: () => channel.clear(),
  page: (n) => channel.goto(n),
  acc: (i) => channel.goto(1 + i),   // i번째 계정(0부터) 세션 페이지
  status: () => channel.showStatus(),
  screen: (id) => channel.showScreen(id),   // 차례 안의 화면으로(12-16 Higgsfield 화면 시험)
  flip: (d) => channel.flip(d),
  current: () => JSON.stringify({ ...channel.current(), event: channel.current().event?.type || null }),
  char: () => JSON.stringify(character.debug()),
  overflow: () => [...document.querySelectorAll('#wg *')].filter((n) => n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).overflow === 'visible' && n.children.length === 0).length,
  // 돌아다니기·확대·스크롤 (12-12)
  view: (v) => { character.setView(v); return JSON.stringify(character.debug()); },
  blink: () => character.blink(1500),
  walk: (dx, speed) => pet.walkNow(dx, speed).then((o) => JSON.stringify({ off: o, x: window.screenX })),
  pet: () => JSON.stringify({ ...pet.state(), ctx: petCtx(), x: window.screenX, y: window.screenY }),
  listFlip: () => { listFlip = true; render(); },
  scroll: (y) => { const s = document.querySelector('#wg .sc-scroll'); if (!s) return 'none'; s.scrollTop = y; flashBar(s); return `${s.scrollTop}/${s.scrollHeight - s.clientHeight}`; },
  groups: () => JSON.stringify({ listFit, groups: channel.current().groups, sub: channel.current().sub }),
  // 가로·세로(12-16): 지금 상자 · 면 크기 · 넘친 글 수(잘린 채 줄임표 없이 넘친 것과 면 밖으로 나간 것)
  box: () => JSON.stringify({
    style: panel.dataset.style, box: curBox, w: panel.offsetWidth, h: panel.offsetHeight, zoom: curZoom,
    stretch: character.stretch?.(), win: [window.innerWidth, window.innerHeight],
  }),
  clip: (detail) => clipCount(detail),
};
/**
 * 넘침 세기(시험) — 0이어야 함:
 *   ① 글이 든 잎 요소가 자기 칸을 넘었는데 잘라 내는 규칙(overflow hidden · 줄임표)이 없음
 *   ② 보이는 글 요소가 면(목록·띠·하나) 또는 화면 칸(캐릭터 .ch-scr) 밖으로 나감(조금이라도 잘림)
 *   ③ 글 요소끼리 겹침(같은 줄 안의 형제끼리만 봄 — 막대·점은 빼고)
 */
function clipCount(detail) {
  const host = panel.dataset.style === 'character' ? panel.querySelector('.ch-scr') : panel;
  if (!host) return -1;
  // 캐릭터 화면 판은 원근(matrix3d)이 걸려 있어 상자가 기울어 보임 → 재는 동안만 원근을 끄고 판의 실제 배치로 잼
  const ov = panel.querySelector('.ch-ov'), tf = ov?.style.transform || '';
  if (ov) { ov.classList.remove('turning'); ov.style.setProperty('transform', 'none'); }
  try { return clipCountIn(host, detail); } finally { if (ov) ov.style.setProperty('transform', tf); }
}
/** 시험 · 검수용 — host 안의 보이는 글이 잘리거나(넘침 · 칸밖 · 반줄 · 화면넘침) 서로 겹치는 것을 세어 돌려줌(detail=true면 어떤 요소인지 적은 JSON 글). 위젯 화면 깨짐 검사가 부름 */
function clipCountIn(host, detail) {
  const hb = host.getBoundingClientRect();
  const shown = (n) => {
    const cs = getComputedStyle(n);
    return cs.display !== 'none' && cs.visibility !== 'hidden' && n.getClientRects().length > 0 && !n.closest('.scr-arrow, .rz, .sc-ghost, .w-under');
  };
  const texty = [...host.querySelectorAll('*')].filter((n) => shown(n) && [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim()));
  let bad = 0;
  const why = [];
  const hit = (n, k) => { bad++; if (detail) why.push(`${k}:${n.className || n.tagName}:${n.textContent.trim().slice(0, 14)}`); };
  const box = (n) => { const r = n.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
  const inScroll = (n) => !!n.closest('.sc-scroll');
  const inEll = (n) => { for (let p = n.parentElement; p && p !== host; p = p.parentElement) if (getComputedStyle(p).textOverflow === 'ellipsis') return true; return false; };
  for (const n of texty) {
    const cs = getComputedStyle(n);
    const clipped = cs.overflow !== 'visible' || cs.textOverflow === 'ellipsis' || !!n.closest('.w-ell, .sc-ell');
    if (!clipped && n.scrollWidth > n.clientWidth + 1 && n.children.length === 0) hit(n, '넘침');
    if (inScroll(n)) continue;   // 스크롤 칸 안은 아래 ④에서 따로 봄
    if (inEll(n)) continue;      // 줄임표 칸 안의 조각(이름 뒤 ★ 등)은 줄임표로 가려진 것 — 정상
    const r = box(n);
    if (r.l < hb.left - 1 || r.r > hb.right + 1 || r.t < hb.top - 1 || r.b > hb.bottom + 1) hit(n, '칸밖');
    // 조상의 overflow 칸 밖으로 잘린 글(줄 칸이 낮아 아래가 잘림)
    for (let p = n.parentElement; p && p !== host; p = p.parentElement) {
      const pc = getComputedStyle(p);
      if (pc.overflowY !== 'visible' && !p.classList.contains('sc-scroll')) { const pr = p.getBoundingClientRect(); if (r.b > pr.bottom + 1 || r.t < pr.top - 1) { hit(n, '잘림'); break; } }
    }
  }
  const sibs = new Set(texty.map((n) => n.parentElement));
  for (const par of sibs) {
    // 글줄 안의 조각(inline)은 줄이 꺾이면 상자가 겹쳐 보이므로 빼고, 칸끼리만 봄
    const kids = [...par.children].filter((k) => shown(k) && k.textContent.trim() && getComputedStyle(k).position !== 'absolute' && getComputedStyle(k).display !== 'inline');
    for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++) {
      const a = box(kids[i]), b = box(kids[j]);
      if (Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 1) hit(kids[i], '겹침');
    }
  }
  // ④ 스크롤 칸(세션 목록): 맨 위에서 볼 때 반만 보이는 줄이 없어야 함(온 줄 단위로 끊음 — widget-screens.js fit)
  for (const sc of host.querySelectorAll('.sc-scroll')) {
    if (!shown(sc)) continue;
    const lim = sc.scrollTop + sc.clientHeight;
    for (const r of sc.children) { const t = r.offsetTop, b = t + r.offsetHeight; if (t < lim - 1 && b > lim + 1) hit(r, '반줄'); }
  }
  // ⑤ 화면째 스크롤이 된 것(알림 글 등이 칸을 넘음 — widget-screens.js fit의 마지막 수단)도 넘침으로 셈
  for (const sc of host.querySelectorAll('.sc.sc-scroll')) if (shown(sc)) hit(sc, '화면넘침');
  return detail ? JSON.stringify(why) : bad;
}
