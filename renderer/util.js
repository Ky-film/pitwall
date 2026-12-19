'use strict';
/**
 * renderer/util.js — 여러 화면 파일이 같이 쓰는 작은 도우미.
 *   (script 태그로 차례대로 읽으므로 여기 const·function은 뒤 파일들에서 그대로 보인다)
 *   · el(): DOM 만들기 — 바깥에서 온 글자는 늘 text(=textContent)로만 넣는다
 *   · 시각·금액 글자 만들기
 *   · FLIP 움직임(자리가 바뀐 칸을 옛 자리에서 새 자리로 미끄러지게)
 *
 * 실리는 곳: index.html <script> 24개 가운데 1째(맨 앞 · 뒤 cards.js)
 *            widget.html <script> 14개 가운데 1째(맨 앞 · 뒤 higgs-calc.js)
 *            widget-higgs.html <script> 3개 가운데 1째(맨 앞 · 뒤 higgs-calc.js)
 * 전역으로 내놓는 이름(함수): el · icon · fmtDate · fmtDay · fmtLeft · fmtLeftShort · level · ago · spinner · flipCapture · flipPlay · macKeyLabels · groupSessions
 *   nestChildren
 * 전역으로 내놓는 이름(값): $ · $$ · api · ICON · DAYS · pad · LEVELS · money · hhmm · shortDate · SPIN_MS · reduceMotion · EASE_OUT
 * 조심할 것: 화면 문서 셋(index · widget · widget-higgs)이 맨 먼저 싣는다 — 여기 이름($ · $$ · api · el · icon …)을 바꾸면
 *   모든 화면 파일과 시험이 깨진다. // 안전: el()은 바깥에서 온 글자를 text(textContent)로만 넣는다 — innerHTML을 쓰지 말 것.
 */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const api = window.board; // preload.js가 열어 준 기능 (이름 board는 전역에 이미 있어서 api로 받음)

/** 작은 DOM 도우미: el('div', {class:'x', text:'...'}, [자식...]) */
function el(tag, props = {}, children = []) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of [].concat(children)) if (c !== null && c !== undefined && c !== false) n.append(c);
  return n;
}

/** 선 그림 아이콘(SVG) — 이모지 대신. d는 path 목록 */
function icon(paths, size = 14, extra = '') {
  const ns = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(ns, 'svg');
  s.setAttribute('width', size); s.setAttribute('height', size); s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '2');
  s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
  if (extra) s.setAttribute('class', extra);
  for (const d of [].concat(paths)) { const p = document.createElementNS(ns, 'path'); p.setAttribute('d', d); s.append(p); }
  return s;
}
const ICON = {
  undo: ['M4 9h11a5 5 0 0 1 0 10H9', 'M8 5 4 9l4 4'],
  close: ['M6 6l12 12', 'M18 6 6 18'],
  back: ['M15 6l-6 6 6 6'],
  foldRight: ['M9 6l6 6-6 6', 'M19 5v14'],   // 오른쪽으로 접기(방 → 오른쪽 목록)
  foldLeft: ['M15 6l-6 6 6 6', 'M5 5v14'],    // 왼쪽으로 접기(마지막 방 → 칸 격자로 돌아감)
  split: ['M4 5h16v14H4z', 'M12 5v14'],
  sessOne: ['M7 4h10v16H7z'],                 // Higgsfield 칸: 1칸(좁게 — 전부 위아래로)
  sessRight: ['M3 5h18v14H3z', 'M12 5v14'],   // Higgsfield 넓은 칸: 세션(생성물 · 크레딧 내역)을 오른쪽에
  sessBelow: ['M3 5h18v14H3z', 'M3 12h18'],   // Higgsfield 넓은 칸: 세션을 아래에
  win: ['M14 4h6v6', 'M20 4l-8 8', 'M18 14v5H5V6h5'],
  grid: ['M4 4h7v7H4z', 'M13 4h7v7h-7z', 'M4 13h7v7H4z', 'M13 13h7v7h-7z'],
  eyeOff: ['M3 3l18 18', 'M10.6 6.1A9.7 9.7 0 0 1 12 6c6 0 9.5 6 9.5 6a17 17 0 0 1-3.2 3.9', 'M6.6 6.6A17 17 0 0 0 2.5 12S6 18 12 18a9.6 9.6 0 0 0 4.4-1.1', 'M9.9 9.9a3 3 0 0 0 4.2 4.2'],
  eye: ['M2.5 12S6 6 12 6s9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z', 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z'],
  folder: ['M3.5 6.5h6l2 2h9v10h-17z'],
  copy: ['M9 9h10v10H9z', 'M15 9V5H5v10h4'],
  refresh: ['M20 11a8 8 0 1 0-2.3 5.7', 'M20 4v7h-7'],
};

// ─────────────────────────────────────────────────────────────
// 글자 만들기
// ─────────────────────────────────────────────────────────────
// i18n-off — 여기부터 시간 글은 한국어 · 영어를 함수 안에서 직접 가름(사전을 거치지 않음)
// 영어판(12-19): 고른 짧은 꼴 — "in 4d 3h · 50m ago · Updated 11:24 PM"(12시간제). 한국어는 그대로
const EN = () => typeof I18N !== 'undefined' && I18N.lang === 'en';
const DAYS_KO = ['일', '월', '화', '수', '목', '금', '토'];
const DAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const pad = (n) => String(n).padStart(2, '0');
/** 시:분 — 한국어 "03:00"(24시간) · 영어 "3:00 AM" */
function clock(d) {
  if (!EN()) return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const h = d.getHours();
  return `${h % 12 || 12}:${pad(d.getMinutes())} ${h < 12 ? 'AM' : 'PM'}`;
}

/** 리셋 시각 → "12/12(토) 03:00" · 영어 "Sat 12/12 3:00 AM" */
function fmtDate(ms) {
  const d = new Date(ms);
  return `${fmtDay(ms)} ${clock(d)}`;
}
/** 날짜만 → "12/12(토)" · 영어 "Sat 12/12" */
function fmtDay(ms) {
  const d = new Date(ms);
  return EN() ? `${DAYS_EN[d.getDay()]} ${d.getMonth() + 1}/${d.getDate()}` : `${d.getMonth() + 1}/${d.getDate()}(${DAYS_KO[d.getDay()]})`;
}

/** 남은 분 → 낱말 없는 길이: "2일 3시간" · "1시간 12분" · "8분" / 영어 "2d 3h" · "1h 12m" · "8m" */
function spanText(m) {
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  if (EN()) return d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${mm}m` : `${mm}m`;
  return d > 0 ? `${d}일 ${h}시간` : h > 0 ? `${h}시간 ${mm}분` : `${mm}분`;
}
/** 남은 분 → 큰 단위 하나: "3일" · "2시간" · "8분" / "3d" · "2h" · "8m" */
function spanShort(m) {
  if (EN()) return m >= 1440 ? `${Math.floor(m / 1440)}d` : m >= 60 ? `${Math.floor(m / 60)}h` : `${m}m`;
  return m >= 1440 ? `${Math.floor(m / 1440)}일` : m >= 60 ? `${Math.floor(m / 60)}시간` : `${m}분`;
}
const minsLeft = (ms) => Math.floor((ms - Date.now()) / 60000);
const soon = (ms) => ms - Date.now() <= 60 * 1000;   // 1분 안쪽이면 '곧 리셋'

/**
 * 남은 시간 글에 낱말을 붙이는 자리용 — 리셋이 1분 안쪽이면 '곧 리셋'만(12-17 문구 검수: '곧 리셋 리셋'이 되던 것).
 * soonReset(): 1분 안쪽일 때의 글(지금 언어) · soon(ms): 1분 안쪽인가
 */
const SOON_RESET_KO = '곧 리셋';
function soonReset() { return EN() ? 'Resets soon' : SOON_RESET_KO; }
/** 남은 시간 → "2일 3시간 뒤" / "8분 뒤" / "곧 리셋" · 영어 "in 2d 3h" / "in 8m" / "Resets soon" */
function fmtLeft(ms) {
  if (soon(ms)) return soonReset();
  const t = spanText(minsLeft(ms));
  return EN() ? `in ${t}` : `${t} 뒤`;
}
/** "1시간 12분 뒤 리셋" / "곧 리셋" · 영어 "Resets in 1h 12m" / "Resets soon" */
function leftReset(ms) {
  if (soon(ms)) return soonReset();
  const t = spanText(minsLeft(ms));
  return EN() ? `Resets in ${t}` : `${t} 뒤 리셋`;
}
/** "리셋까지 1시간 12분" / "곧 리셋" · 영어는 leftReset과 같음 */
function untilReset(ms) {
  if (soon(ms)) return soonReset();
  const t = spanText(minsLeft(ms));
  return EN() ? `Resets in ${t}` : `리셋까지 ${t}`;
}
/** 이름표('리셋까지') 옆에 값만 쓰는 자리: "1시간 12분" / "1분 안" · 영어 "1h 12m" / "<1m" */
function leftBare(ms) { return soon(ms) ? (EN() ? '<1m' : '1분 안') : spanText(minsLeft(ms)); }
/** 좁은 칸용 짧은 남은 시간 → "3일 뒤" / "2시간 뒤" / "곧 리셋" · 영어 "in 3d" / "in 2h" / "Resets soon" */
function fmtLeftShort(ms) {
  if (soon(ms)) return soonReset();
  const t = spanShort(minsLeft(ms));
  return EN() ? `in ${t}` : `${t} 뒤`;
}
/** 더 좁은 칸(동그라미 안): 낱말 없이 "3일" · "2시간" · "곧" / "3d" · "2h" · "soon" */
/** 시각 + 초: 한국어 "23:24:05" · 영어는 초 없이 "11:24 PM"(12-19 고른 꼴 'Updated 11:24 PM') */
function clockSec(ms) { const d = new Date(ms); return EN() ? clock(d) : `${clock(d)}:${pad(d.getSeconds())}`; }
/** 날짜 + 시각: 한국어 "12. 12. 14:03" · 영어 "Dec 12, 2:03 PM" */
function dateTime(ms) {
  return new Date(ms).toLocaleString(EN() ? 'en-US' : 'ko-KR', EN() ? { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true }
    : { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
}
function leftTiny(ms) { return soon(ms) ? (EN() ? 'soon' : '곧') : spanShort(minsLeft(ms)); }
// i18n-on

/**
 * 사용률 → 색 단계 (12-11 21:28)
 *   20%마다 한 단계: lv0 0–19 · lv1 20–39 · lv2 40–59 · lv3 60–79 · lv4 80–100
 *   옛 이름(low·mid·high)도 같이 붙여 테마 규칙이 그대로 걸리게: lv0·lv1=low, lv2·lv3=mid, lv4=high
 */
const LEVELS = [
  { cls: 'lv0 low', from: 0 }, { cls: 'lv1 low', from: 20 }, { cls: 'lv2 mid', from: 40 },
  { cls: 'lv3 mid', from: 60 }, { cls: 'lv4 high', from: 80 },
];
/** 퍼센트 p에 맞는 단계 클래스 — LEVELS 가운데 from이 p 이하인 마지막 것의 cls. 막대 · 숫자 색에 씀 */
function level(p) { let c = LEVELS[0].cls; for (const l of LEVELS) if (p >= l.from) c = l.cls; return c; }

// i18n-off
/** 시각(ms)에서 지금까지 — '방금' · 'N분 전' · 'N시간 전' · 'N일 전' / 영어 'Just now' · '50m ago' · '3h ago' · '2d ago'. 값이 비었으면 '' */
function ago(ms) {
  if (!ms) return '';
  const m = Math.max(0, Math.floor((Date.now() - ms) / 60000));
  if (m < 1) return EN() ? 'Just now' : '방금';
  const t = spanAgo(m);
  return EN() ? `${t} ago` : `${t} 전`;
}
/** 지나간 분 → 큰 단위 하나(낱말 없이): '3분' · '2시간' · '4일' / '3m' · '2h' · '4d' */
function spanAgo(m) {
  const h = Math.floor(m / 60);
  if (EN()) return m < 60 ? `${m}m` : h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`;
  return m < 60 ? `${m}분` : h < 24 ? `${h}시간` : `${Math.floor(h / 24)}일`;
}
/** 시작한 지 얼마나 — '3분' / '3m'(1분 안이면 '') */
function agoBare(ms) { const m = Math.floor((Date.now() - ms) / 60000); return m < 1 ? '' : spanAgo(m); }
// i18n-on

/** 센트 → '$1.23'(음수는 앞에 -) · null/undefined는 '–'. 입력은 달러가 아니라 센트 */
const money = (cents) => {
  if (cents === null || cents === undefined) return '–';
  const v = cents / 100;
  return `${v < 0 ? '-' : ''}$${Math.abs(v).toFixed(2)}`;
};
const hhmm = (ms) => clock(new Date(ms));   // "23:24" · 영어 "11:24 PM"
const shortDate = (ms) => { const d = new Date(ms); return `${d.getMonth() + 1}/${d.getDate()}`; };

// ─────────────────────────────────────────────────────────────
// 도는 원 ('작업 중' 표시)
//   화면을 다시 그려도 끊기지 않게: 모든 원이 '지금 시각' 기준으로 같은 자리에서 돌도록
//   animation-delay를 음수(이미 그만큼 돈 것처럼)로 준다.
// ─────────────────────────────────────────────────────────────
const SPIN_MS = 900;   // css/01-base.css 의 .spin 한 바퀴 시간과 같게
function spinner(title = T('작업 중')) {
  const s = el('span', { class: 'spin', role: 'img', 'aria-label': title });
  s.style.animationDelay = `-${Date.now() % SPIN_MS}ms`;
  return s;
}

// ─────────────────────────────────────────────────────────────
// FLIP — 자리가 바뀌는 칸을 미끄러지게
//   1) flipCapture: 바뀌기 전 화면 위치(움직이는 중이면 그 움직임까지 포함한 '보이는' 위치)
//   2) DOM·격자를 바꾼다
//   3) flipPlay: 새 자리에서 옛 자리만큼 거꾸로 옮겨 놓고 0으로 풀어 준다
// ─────────────────────────────────────────────────────────────
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const EASE_OUT = 'cubic-bezier(.22,.8,.24,1)';   // 부드러운 감속

/** FLIP 움직임의 '처음' 단계 — 노드들의 지금 자리(getBoundingClientRect)를 Map으로 찍어 둠. 배치를 바꾼 뒤 이 Map을 flipPlay에 넘김 */
function flipCapture(nodes) {
  const m = new Map();
  for (const n of nodes) m.set(n, n.getBoundingClientRect());
  return m;
}
/** FLIP의 '끝' 단계 — snap에 찍어 둔 옛 자리에서 지금 자리로 duration(ms) 동안 미끄러지게(WAAPI, id 'flip'). 앞의 같은 움직임은 취소 · 0.5px 미만 이동이나 동작 줄이기면 건너뜀 */
function flipPlay(snap, duration = 290) {
  for (const [n, old] of snap) {
    if (!n.isConnected) continue;
    for (const a of n.getAnimations()) if (a.id === 'flip') a.cancel();
    const now = n.getBoundingClientRect();
    const dx = old.left - now.left, dy = old.top - now.top;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
    if (reduceMotion.matches) continue;
    const a = n.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }],
      { duration, easing: EASE_OUT });
    a.id = 'flip';
  }
}

/** 맥이면 화면 글의 'Ctrl'을 '⌘'로 (단축키는 Ctrl·⌘ 둘 다 받음) — 12-13 맥 검수 */
function macKeyLabels(platform, root = document) {
  if (platform !== 'darwin') return;
  const fix = (t) => t.replace(/Ctrl\s*\+\s*/g, '⌘').replace(/Ctrl/g, '⌘');
  for (const n of root.querySelectorAll('[title*="Ctrl"]')) n.title = fix(n.title);
  for (const n of root.querySelectorAll('[data-mac-title]')) { n.title = n.dataset.macTitle; n.setAttribute('aria-label', n.dataset.macTitle); }
  for (const n of root.querySelectorAll('.set-note, .hint')) if (n.textContent.includes('Ctrl')) n.textContent = fix(n.textContent);
}

/**
 * 세션을 프로젝트로 묶기 (12-13 10:12) — 허브·위젯이 같이 씀
 *   list는 이미 차례대로(작업 중 → 답 옴 → 최근). 묶음 차례 = 그 묶음의 첫 세션이 나온 차례(급한 묶음이 위로).
 *   프로젝트가 하나도 없으면 null(묶지 않고 예전처럼). 프로젝트 밖 세션은 '프로젝트 없음' 묶음.
 * @returns {null | Array<{ key, name, items }>}
 */
function groupSessions(list) {
  if (!Array.isArray(list) || !list.some((s) => s && s.project)) return null;
  const groups = new Map();
  for (const s of list) {
    const key = s.project || '';
    // OpenClaw는 묶음이 텔레그램 그룹이라 묶음 밖은 '일반'(12-15 16:08)
    if (!groups.has(key)) groups.set(key, { key, name: s.project ? (s.projectName || T('프로젝트')) : s.kind === 'openclaw' ? T('일반') : T('프로젝트 없음'), items: [], oc: s.kind === 'openclaw' });
    groups.get(key).items.push(s);
  }
  // 터미널 대화 묶음은 이름 뒤에 어디 것인지 붙인다: 이 컴퓨터 = '로컬', 다른 컴퓨터 = 그 컴퓨터 이름
  //   (칸이 좁으면 줄 끝 꼬리표가 숨어서, 묶음 머리에서 알 수 있게)
  for (const g of groups.values()) {
    const f = g.items[0];
    if (g.key && f && f.local) g.name = `${g.name} · ${f.remote ? (f.host || T('다른 컴퓨터')) : T('로컬')}`;
  }
  for (const g of groups.values()) g.items = nestChildren(g.items);
  return [...groups.values()];
}

/**
 * 이어진 세션(parent가 같은 목록에 있는 세션)을 그 세션 바로 밑으로 옮기고 depth 1을 붙인다(12-15 16:08).
 *   부모가 목록에 없으면 그대로(맨 위 줄로). 깊이는 한 단만 — 좁은 칸에서 들여쓰기가 쌓이지 않게.
 */
function nestChildren(list) {
  if (!Array.isArray(list) || !list.some((s) => s && s.parent)) return list;
  const ids = new Set(list.map((s) => s.id));
  const kids = new Map();
  for (const s of list) if (s.parent && ids.has(s.parent) && s.parent !== s.id) { if (!kids.has(s.parent)) kids.set(s.parent, []); kids.get(s.parent).push(s); }
  const out = [];
  for (const s of list) {
    if (s.parent && ids.has(s.parent) && s.parent !== s.id) continue;
    out.push(s);
    for (const c of kids.get(s.id) || []) out.push({ ...c, depth: 1 });
  }
  return out;
}
