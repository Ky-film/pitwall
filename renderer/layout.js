'use strict';
/**
 * renderer/layout.js — 허브 판의 배열.
 *   ▣ 줌 없음(1배 고정). #board 는 CSS grid, 한 줄 칸 수 N은 여기서 정한다:
 *       N = min(설정 perRow(기본 5), 계정 수, floor((허브 칸 너비 + 틈) / (최소 칸 너비 + 틈))), 최소 1
 *     칸 너비는 GRID.MIN~GRID.MAX 사이에서 창 너비 따라 연속으로 늘고 준다(repeat(N, 1fr) + 판 최대 너비).
 *     N이 바뀌는 순간에는 칸들이 FLIP으로 새 자리에 미끄러져 간다.
 *   ▣ 칸 너비(span): 계정 칸은 격자 1~3칸을 차지한다(cards.js colSpanOf — 기본 Higgsfield 2칸 · 나머지 1칸, ⋯ › 칸 너비).
 *       칸 높이(rows): 1~3줄(기본 Higgsfield 2줄) — 그 칸 아래 자리를 비워 둠. 자리는 boardPlace()가 정해 칸마다 직접 줌
 *       (규칙은 boardPlace 주석 ①~⑤ — 차례를 지키고, 빈 자리를 뒤 칸으로 메우지 않음). 자리 높이 맞춤 · 아래 칸 올리기 · 줄 수 세기가 모두 이것을 씀.
 *   ▣ 허브 칸 너비는 창 너비가 아니라 '허브가 들어간 칸(pane)'의 너비 — ResizeObserver로 잰다.
 *   ▣ 한 줄(N ≥ 계정 수)이면 판이 허브 칸 높이를 채우고, 세션 목록이 남는 높이만큼 더 보인다.
 *   ▣ 세션 목록(.sess-list)마다 다 보이는 줄 수를 세어 나머지는 '+n개 더보기'.
 *
 * 실리는 곳: index.html <script> 24개 가운데 9째(앞 sidelist.js · 뒤 drag.js)
 *   node에서도 require함: test/board-place.test.js(vm으로 읽음)
 * 전역으로 내놓는 이름(함수): boardUnits · boardPlace · boardFloatingPin · boardPlaceOnce · applyBoardPlace · boardRows · boardItems · updateGrid
 *   scheduleFitBoard · clearOpenCols · limitOpenCols · fitBoardHeight · fitBoardHeightCore · clearSlots · equalizeSlots · packBoard · fitZoomToHeight
 *   scheduleFitWindow · fitWindowHeight · naturalWidthPending · trimOpts · scheduleTrimOpts · fitList · watchLists · fitWindowToCols · colsFitWidth
 *   sendNaturalSize · growWindowForNewCols
 * 전역으로 내놓는 이름(값): GRID · gridN · TEXT_ZOOM_MIN · widthZoom · heightZoom · HEIGHT_ZOOM_MIN · spanOf · rowsOf · isPinned · fitBoardRaf · SLOT_NAMES
 *   fitMemo · fitWinRaf · lastRows · fitWinLater · naturalWaitSince · naturalLastW · hubRO · optRaf · optRO · pendingLists · listRaf · listRO
 *   NATURAL_MIN_W · lastNatural
 * 조심할 것: test/board-place.test.js가 이 파일을 화면 없이(vm) 통째로 읽어 boardPlace를 시험한다 — 최상위에서 바로 도는 코드는
 *   그 시험이 채워 둔 이름(document · $ · ResizeObserver · requestAnimationFrame …)만 쓸 것.
 */

const GRID = { MIN: 130, FULL: 210, MAX: 520, GAP: 10, MAX_PER_ROW: 10, ZOOM_MAX: 2.0 };   // MAX 400→520: 한 줄 칸 수를 줄이면 칸이 커지게(12-12 03:34)   // 한 줄 최대 10칸 (12-11 21:07, 기본 5는 설정 값)
//   → 칸은 130px까지 좁아지고, FULL(210px)보다 좁으면 칸 전체를 그 비율로 줄여 그린다(CSS zoom — 글자·단추·막대가 같이 작아져 줄바꿈이 깨지지 않음).
let gridN = 0;         // 지금 한 줄 칸 수 (0 = 아직 안 정함)
/** 칸 안 글자·그림 배율의 바닥 — 이보다 작은 칸은 내용을 줄이는 대신 좁은 너비에 다시 배치 */
const TEXT_ZOOM_MIN = 0.8;
const SMALL_ZOOM = 0.9;   // 이 배율 아래면 '작은 칸'(#board.small) — 굵기를 낮추는 기준. tiny(0.8 아래)보다 넓게 잡음(85%도 들어가게)
let widthZoom = 1;     // 칸 너비로 정한 배율
let heightZoom = 9;    // 창 높이에 맞춘 배율 상한 (9 = 제한 없음)
const HEIGHT_ZOOM_MIN = 0.8;    // 이보다 작으면 글씨를 읽기 어려움(0.55로 시험해 보니 6px대) — 그 아래는 창 안에서 내려 보기
//   → 한 줄일 때 칸 내용(세션 2줄까지)이 창 높이를 넘으면 칸 전체를 그 비율로 줄여 그린다(0.8배까지).

/** 그 칸이 차지하려는 격자 칸 수(1~3) — cards.js가 data-span으로 적어 둠. 끄는 중의 자리 표시(.slot)도 끄는 칸의 값을 가짐 */
const spanOf = (n) => Math.max(1, Math.min(3, Number(n?.dataset?.span) || 1));
/** 판의 칸들이 차지하는 격자 칸 수의 합 */
function boardUnits(items = boardItems()) { return items.reduce((s, n) => s + spanOf(n), 0); }
/** 그 칸이 차지하려는 줄 수(1~3) — cards.js가 data-rows로 적어 둠(기본 Higgsfield 2줄 · 나머지 1줄). 2줄이면 그 칸 아래 한 자리를 비워 둠 */
const rowsOf = (n) => Math.max(1, Math.min(3, Number(n?.dataset?.rows) || 1));
/** 자리를 따로 정하는 붙박이 칸인가(Higgsfield — cards.js가 data-pin으로 적어 둠. 자리는 data-pinr · data-pinc). 끄는 중의 자리 표시도 끄는 칸의 값을 가짐 */
const isPinned = (n) => n?.dataset?.pin === '1';
/**
 * 칸들이 놓일 자리를 정함 — 배열 규칙
 *   · 05:30 시안에서 고름 = Higgsfield 칸을 아무 줄 · 아무 칸에나 놓을 수 있게:
 *   ① 붙박이 칸(Higgsfield)은 계정 차례와 상관없이 '정한 자리'에 놓임. 기본 자리는 맨 윗줄 오른쪽 끝. 가로는 고른 칸 수(1~3), 세로는 R줄(기본 2).
 *      끌어다 놓으면 그 줄 · 그 칸을 기억함(data-pinr = 위에서 몇째 줄, 없으면 맨 윗줄 · data-pinc = 왼쪽에서 몇째 칸, 없으면 오른쪽 끝 —
 *      cards.js가 설정 acctOpts[id].pinRow · pinCol에서 옮겨 적음. 12-16 01:45).
 *      정한 칸이 판 밖이면(한 줄 칸 수가 줄었음) 가장 가까운 안쪽 칸으로. 붙박이가 여럿이라 자리가 겹치면 가까운 빈 칸, 없으면 그 아래 줄로.
 *   ② 나머지 계정은 자기들끼리 차례대로, 왼쪽 → 오른쪽, 위 → 아래로 남은 자리를 채움(붙박이가 차지한 자리는 건너뜀).
 *      그래서 계정을 끌어 옮겨도 붙박이 칸은 움직이지 않고, 나머지의 차례만 바뀜.
 *   ③ 나머지 칸도 가로 1~3칸 × 세로 1~3줄을 차지할 수 있음(⋯ › 칸 너비 · 칸 높이). 그 줄의 남은 자리에 안 들어가면 다음 줄로(남은 자리는 비움).
 *   ④ 모든 칸이 한 줄에 들어가면 줄 수는 1로 침(붙박이도 그 한 줄에서 가로 자리만 가짐). 붙박이 칸이 한 줄을 다 차지할 만큼 창이 좁으면 그 칸도 한 줄만.
 *   ⑤ 붙박이 칸 위를 비워 두지 않음: 놓인 자리의 바로 윗줄(그 칸이 걸친 칸들)이 모두 비어 있으면, 뭔가 닿을 때까지 한 줄씩 위로 당김.
 *      그래서 아무 칸도 없는 줄이 생기지 않고, 맨 아래에 따로 놓는 것은 그 위가 차 있을 때만 됨(위가 비면 마지막 계정 옆으로 올라붙음).
 *      계정을 숨기거나 한 줄 칸 수를 늘려 줄이 줄었을 때도 같음. 저장된 값은 그대로 둠 — 줄이 다시 늘면 그 자리로 돌아감.
 *   세로 틈은 packBoard가 메움(위 칸 바로 밑까지 올림).
 *   돌려주는 것: { cells: [{ it, r, c, s, R }](받은 차례대로), rows: 줄 수 }.  n = 한 줄 칸 수
 */
function boardPlace(items = boardItems(), n = gridN) {
  const N = Math.max(1, n || 1);
  const oneRow = boardUnits(items) <= N;
  const pins = items.filter(isPinned);
  // 붙박이마다 바라는 자리 { r 줄, c 칸(null = 오른쪽 끝) }
  const num = (v) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Math.max(0, Math.floor(Number(v))) : null);
  const want = new Map(pins.map((it) => [it, { r: oneRow ? 0 : Math.min(num(it.dataset.pinr) || 0, items.length * 3), c: num(it.dataset.pinc) }]));
  let out = boardPlaceOnce(items, N, oneRow, want);
  if (!pins.length) return out;
  if (oneRow) {
    // ④ 한 줄 배치인데 붙박이가 가운데를 막아 넓은 칸이 다음 줄로 밀렸으면, 한 줄에 다 들어가는 가장 가까운 칸으로 옮김(오른쪽 끝에서는 늘 들어감)
    for (const it of pins) {
      if (out.rows <= 1) break;
      const s = Math.min(spanOf(it), N), w = want.get(it), base = Math.min(w.c == null ? N - s : w.c, N - s);
      const tries = []; for (let d = 1; d <= N; d++) { if (base + d <= N - s) tries.push(base + d); if (base - d >= 0) tries.push(base - d); }
      for (const c of tries) { w.c = c; out = boardPlaceOnce(items, N, oneRow, want); if (out.rows <= 1) break; }
    }
    return out;
  }
  // ⑤ 위가 빈 붙박이를 한 줄씩 위로(여럿이면 하나씩 — 하나를 올리면 나머지 칸의 자리가 달라지므로 다시 놓고 다시 봄)
  for (let guard = 0; guard < 400; guard++) {
    const float = boardFloatingPin(out, N);
    if (!float) break;
    want.get(float.it).r = float.r - 1;
    out = boardPlaceOnce(items, N, oneRow, want);
  }
  return out;
}
/** 바로 윗줄(걸친 칸들)이 모두 빈 붙박이 칸 하나(없으면 null) — 맨 윗줄의 것은 빼고 */
function boardFloatingPin(out, N) {
  const occ = new Set();
  for (const x of out.cells) for (let q = x.r; q < x.r + x.R; q++) for (let k = x.c; k < x.c + x.s; k++) occ.add(q * N + k);
  return out.cells.find((x) => isPinned(x.it) && x.r > 0 && !Array.from({ length: x.s }, (_, i) => occ.has((x.r - 1) * N + x.c + i)).includes(true)) || null;
}
/** 배치 한 번 — 붙박이를 바라는 자리(want: 칸 → { r, c })에 먼저 놓고 나머지를 차례대로 채움. 규칙은 boardPlace 주석 */
function boardPlaceOnce(items, N, oneRow, want) {
  const occ = [], at = new Map();
  const free = (r, c) => !(occ[r] && occ[r][c]);
  const fits = (r, k, s, R) => { for (let q = r; q < r + R; q++) for (let j = k; j < k + s; j++) if (!free(q, j)) return false; return true; };
  const take = (it, r, c, s, R) => {
    for (let q = r; q < r + R; q++) { const line = occ[q] || (occ[q] = new Array(N).fill(false)); for (let k = c; k < c + s; k++) line[k] = true; }
    at.set(it, { it, r, c, s, R });
  };
  // ① 붙박이: 바라는 줄부터 아래로, 바라는 가로 자리에서 가까운 순으로 들어갈 수 있는 첫 자리
  for (const [it, w] of want) {
    const s = Math.min(spanOf(it), N), R = oneRow || s >= N ? 1 : rowsOf(it);
    const wc = Math.max(0, Math.min(N - s, w.c == null ? N - s : w.c));
    const order = []; for (let d = 0; d <= N; d++) { if (wc + d <= N - s) order.push(wc + d); if (d && wc - d >= 0) order.push(wc - d); }
    let done = false;
    for (let r = w.r; !done && r < w.r + 500; r++) for (const k of order) if (fits(r, k, s, R)) { take(it, r, k, s, R); done = true; break; }
  }
  // ② 나머지: 차례대로(앞 칸보다 앞자리로 돌아가지 않음)
  let cr = 0, cc = 0;
  for (const it of items) {
    if (at.has(it)) continue;
    const s = Math.min(spanOf(it), N), R = oneRow ? 1 : rowsOf(it);
    let r = cr, c = -1;
    for (let guard = 0; c < 0 && guard < 500; guard++, r++) {
      for (let k = r === cr ? cc : 0; k + s <= N && c < 0; k++) if (fits(r, k, s, R)) c = k;
      if (c >= 0) break;
    }
    if (c < 0) { r = occ.length; c = 0; }
    take(it, r, c, s, R);
    cr = r; cc = c + s;
  }
  const cells = items.map((it) => at.get(it));
  return { cells, rows: cells.reduce((m, x) => Math.max(m, x.r + x.R), 0) };
}
/**
 * 정한 자리를 칸마다 줌(grid-column · grid-row). 칸 차례가 바뀔 때마다 다시 불러야 함 —
 *   updateGrid(창 폭 · 칸 수가 바뀔 때)와 drag.js(끄는 동안 자리 표시를 옮길 때마다)가 부름.
 */
function applyBoardPlace(items = boardItems(), n = gridN) {
  for (const x of boardPlace(items, n).cells) {
    const el = x.it, col = `${x.c + 1} / span ${x.s}`, row = String(x.r + 1);
    if (el.style.gridColumn !== col) el.style.gridColumn = col;
    if (el.style.gridRow !== row) el.style.gridRow = row;
    el.classList.toggle('wide', x.s > 1);
  }
}
/** 줄들의 배열 — 줄 = 그 줄에서 시작하는 칸들(왼쪽부터). 자리 높이 맞춤 · 아래 칸 올리기가 씀 */
function boardRows(items = boardItems(), n = gridN) {
  const rows = [];
  for (const x of boardPlace(items, n).cells) (rows[x.r] || (rows[x.r] = [])).push(x);
  return rows.filter(Boolean).map(row => row.sort((x, y) => x.c - y.c).map(x => x.it));
}
/** 허브 판에 들어 있는 칸 수(끄는 중이면 자리 표시까지 한 칸으로 셈) */
function boardItems() {
  return $$('#board > .col, #board > .slot').filter(n => !n.classList.contains('lifting'));
}

/**
 * 허브 칸 너비에 맞춰 N을 다시 정한다.
 *   animate: N이 바뀔 때 칸들을 미끄러지게 할지(처음 그릴 때·다시 그릴 때는 false)
 */
function updateGrid(animate = true) {
  const scroll = $('#hub-scroll');
  const board = $('#board');
  if (!scroll || !board || !scroll.isConnected) return;
  if (document.body.classList.contains('side-list')) return;   // 옆 칸 모드: 칸 격자는 숨겨 둠(sidelist.js가 계정 줄 목록을 그림)
  // 허브 칸이 안 보이는 동안(닫아서 보관 자리에 있음 — panes.js hubPark · 좁은 띠로 접음)에는 너비가 0이라 잴 것이 없음.
  //   그대로 재면 한 줄 칸 수가 1 · 배율이 바닥으로 정해져, 다시 보일 때 칸들이 엉뚱한 배치에서 미끄러져 왔음
  if (!scroll.clientWidth) return;
  const cs = getComputedStyle(scroll);
  const W = scroll.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const items = boardItems();
  const count = items.length;
  const perRow = Math.max(1, Math.min(GRID.MAX_PER_ROW, Number(state?.settings?.perRow) || 5));
  const fit = Math.floor((W + GRID.GAP) / (GRID.MIN + GRID.GAP));
  const units = boardUnits(items);   // 넓은 칸은 그만큼 더 셈
  const N = Math.max(1, Math.min(perRow, units || 1, fit));
  // 칸마다 차지할 칸 수 — 한 줄 칸 수보다 넓을 수는 없음(좁은 창에서 N이 1이면 모두 한 칸)
  // 칸마다 자리를 직접 정해 줌(boardPlace — 차례대로, 여러 줄을 차지하는 칸의 아래는 건너뜀).
  //   격자의 '여러 줄 차지'(grid-row: span)는 쓰지 않음: 긴 칸의 높이가 걸친 줄들에 나뉘어 줄 높이가 늘고,
  //   아래 칸을 끌어올리는 음수 여백(packBoard)이 그 나눔을 다시 바꿔 칸 사이가 벌어졌음(12-16 01:11).
  //   그래서 긴 칸도 격자에서는 제 줄 하나만 쓰고, 그 아래 자리는 다른 칸을 놓지 않는 것으로 비워 둠.
  applyBoardPlace(items, N);
  // 칸 크기: 자동이면 칸이 창 폭을 채우며 커짐(세로 모니터·칸 수 줄이기에 좋음), 고정이면 그 배율 너비까지만 — 남는 자리는 여백
  const cs0 = state?.settings?.cardScale;
  const fixed = cs0 != null && cs0 !== 'auto' && Number(cs0) > 0 ? Number(cs0) : 0;
  // 자동일 때 칸 크기는 '한 줄 칸 수(perRow)'로 정함 — 계정이 perRow보다 적어도 칸이 그만큼 커지지 않게
  // (12-12 05:53: 계정 3개·한 줄 5칸에서 칸이 갑자기 너무 커짐 → 5칸 기준 크기로, 남는 자리는 여백)
  // (05:58) → 자동 크기는 창 폭이 아니라 '한 줄 칸 수'로만 정함:
  //   5칸 이상 = 100%, 4칸 110%, 3칸 125%, 2칸 145%, 1칸 170%. 창을 넓혀도 칸은 그 크기까지만, 남는 자리는 여백.
  const AUTO_SCALE = { 1: 1.7, 2: 1.45, 3: 1.25, 4: 1.1 };
  const autoScale = AUTO_SCALE[perRow] || 1;
  const colMax = GRID.FULL * (fixed || autoScale);
  const maxW = N * colMax + (N - 1) * GRID.GAP;
  scroll.style.setProperty('--board-max', `${count ? maxW : Math.max(maxW, 640)}px`);
  if (N !== gridN) {
    const snap = animate && gridN && count ? flipCapture(items) : null;
    board.style.setProperty('--n', String(N));
    gridN = N;
    if (snap) flipPlay(snap, 300);
  }
  { // 윗줄 폭(칸만 띄우기) — 윗줄 위에 마우스가 있으면 미뤄 둠(− / + · 칸 수 버튼이 누르는 동안 움직이지 않게)
    const bw = `${Math.round(Math.min(W, count ? maxW : Math.max(maxW, 640)))}px`;
    if ($('#bar')?.matches(':hover') && document.documentElement.style.getPropertyValue('--board-w')) window.__pendingBoardW = bw;
    else { document.documentElement.style.setProperty('--board-w', bw); window.__pendingBoardW = ''; }
  }   // 윗줄 폭(칸만 띄우기)
  board.classList.toggle('one-row', count > 0 && N >= units);
  board.classList.toggle('multi-row', N < units);
  // 칸 하나 너비가 FULL보다 좁으면 그 비율로 칸을 줄여 그림
  const colW = Math.min(colMax, (Math.min(W, maxW) - (N - 1) * GRID.GAP) / N);
  // 칸이 FULL보다 넓으면 그만큼 키워 그림 — 한 줄 칸 수를 줄이면 칸 안 글자·막대가 같이 커짐
  // 좁으면 전처럼 줄임.
  widthZoom = Math.min(GRID.ZOOM_MAX, Math.max(0.55, Math.round((colW / GRID.FULL) * 100) / 100));
  // 한 줄일 때 창 높이가 모자라면 더 줄여 그림(heightZoom — fitBoardHeight가 정함)
  const z = !fixed ? Math.min(widthZoom, heightZoom) : widthZoom;   // 칸 크기를 직접 고정했으면 그대로 · 한 줄·여러 줄 모두 창 높이에 맞춤
  if (board.style.getPropertyValue('--col-zoom') !== String(z)) board.style.setProperty('--col-zoom', String(z));
  // 작은 칸: 글자는 TEXT_ZOOM_MIN 아래로 줄이지 않는다 (12-13 17:16)
  //   전에는 칸 너비와 같은 비율로 글자까지 줄여서 60%면 10px 글자가 6px로 그려졌음(읽을 수 없고 획이 뭉개짐).
  //   → 칸 너비·여백은 z대로 줄이되, 칸 안 내용은 0.8배에서 멈추고 좁아진 너비에 다시 배치(덜 중요한 줄은 .tiny에서 뺌 — css/05-card.css).
  const tz = Math.max(z, TEXT_ZOOM_MIN);
  if (board.style.getPropertyValue('--txt-zoom') !== String(tz)) board.style.setProperty('--txt-zoom', String(tz));
  board.classList.toggle('tiny', z < TEXT_ZOOM_MIN - 0.001);
  // 작은 칸(배율 90% 아래 — 칸 크기 70 · 80 · 85%): 글자 굵기를 한 단계 낮추고 Higgsfield 생성물 줄을 줄여 그림(css/05-card.css · 06-card-higgs.css '#board.small').
  //   12-17 — 노트북 실물 70%에서 확인(글자는 또렷하나 굵고 빽빽함)
  board.classList.toggle('small', z < SMALL_ZOOM - 0.001);
  scheduleFitBoard();
}

/** 판 높이 맞추기는 다음 그리기 틀에서 한 번만 (ResizeObserver 안에서 크기를 바꾸면 '고리' 경고가 나서) */
let fitBoardRaf = 0;
/** 판 높이 맞추기(fitBoardHeight)를 다음 그리기 틀에 한 번만 하게 예약 — 한 틀 안에서 여러 번 불러도 합침 */
function scheduleFitBoard() {
  if (fitBoardRaf) return;
  fitBoardRaf = requestAnimationFrame(() => { fitBoardRaf = 0; fitBoardHeight(); });
}

/**
 * 더보기로 펼친 칸만 길어지게(12-15 22:47) — 격자는 한 줄의 칸 높이를 가장 긴 칸에 맞추므로,
 *   펼친 칸이 길어지면 옆 칸들도 빈 채로 따라 길어졌음. 펼친 줄을 잠깐 빼고(measuring-closed) 잰 '펼치기 전 높이'를
 *   펼치지 않은 칸들에 고정해 둠. 펼친 칸이 없으면 고정을 풂.
 */
function clearOpenCols() {
  for (const c of $$('#board > .col')) if (c.dataset.fixedH) { c.style.height = ''; c.style.alignSelf = ''; delete c.dataset.fixedH; }
}
/** 더보기로 편 칸이 있으면, 펴지 않은 칸의 높이를 '펴기 전 높이'로 고정(style.height · dataset.fixedH) — 옆 칸이 따라 길어지지 않게. 편 칸이 없으면 아무것도 안 함(푸는 쪽은 clearOpenCols) */
function limitOpenCols() {
  const board = $('#board');
  if (!board) return;
  const cols = $$('#board > .col');
  if (!cols.some(c => c.classList.contains('is-open'))) return;
  // 펼치기 전 높이 = 더 편 줄을 빼고(measuring-closed), 창 높이를 채우지 않은 채(measuring-all — 세션을 설정 줄 수만큼 보였을 때) 잰 그 줄의 높이.
  //   창이 내용에 맞춰 커지는 배치에서는 펼친 칸만큼 창도 커져 옆 칸이 창 높이를 따라 늘어났음(12-15 22:47 화면)
  board.classList.add('measuring-closed', 'measuring-all');
  const hs = cols.map(c => c.offsetHeight);
  board.classList.remove('measuring-closed', 'measuring-all');
  cols.forEach((c, i) => {
    if (c.classList.contains('is-open')) return;
    c.style.alignSelf = 'start'; c.style.height = `${hs[i]}px`; c.dataset.fixedH = '1';
  });
}
/** 판 높이 맞추기 — 먼저 고정을 풀고 평소대로 맞춘 뒤, 펼친 칸이 있으면 옆 칸 높이를 고정 */
function fitBoardHeight() { clearOpenCols(); fitBoardHeightCore(); limitOpenCols(); }
/**
 * 한 줄일 때 판 높이 = min(허브 칸을 채우는 높이, 세션을 다 보였을 때의 높이)
 *   (12-11 21:05 사용자 "창을 밑으로 끌어도 더 나올게 없으면 거기서 현황판창은 끊기게 해줘 여백만 늘어나게")
 *   → 창을 더 키워도 칸이 빈 채로 늘어나지 않고, 아래는 여백이 된다. 여러 줄일 때는 원래 내용 높이라 손대지 않음.
 */
function fitBoardHeightCore() {
  const board = $('#board');
  if (!board) return;
  board.classList.remove('capped');
  board.style.height = '';
  if (board.classList.contains('is-empty')) {
    if (heightZoom !== 9) { heightZoom = 9; updateGrid(false); }
    scheduleFitWindow();   // 계정이 없는 화면도 창 높이를 내용에 맞춤(처음 안내 + '아직 계정이 없어요'가 잘렸음 — 12-17 검수: 474×260~307)
    return;
  }
  // 자리 높이 맞춤·아래 칸 올리기를 '재기 전에' 한 번에(풀고 → 재고 → 다시 주기를 같은 틀 안에서) —
  //   12-13 14:55: 전에는 먼저 풀어 놓고 배율을 재다가 중간에 돌아가면(배율이 바뀌면)
  //   높이가 풀린 채로 한 틀이 그려져 아래 줄이 한 번 튀었음.
  //   한 줄 배치에서도 세션 자리까지 맞춤(12-16: 빈 자리 표시를 뺀 뒤로는 세션 자리를 안 맞추면 칸 아래 끝이 들쭉날쭉) — 칸은 제 높이대로(align-self: start)라 판 높이 재기에 걸리지 않음
  equalizeSlots();
  packBoard();
  if (fitZoomToHeight(board)) return;   // 배율을 바꿨으면 다시 그린 뒤 다음 틀에서 이어 잼
  if (!board.classList.contains('one-row')) {   // 여러 줄: 줄 수 세기 · 창 높이 (줄 높이 = 그 줄에서 가장 긴 칸 — 접으면 그만큼 아래 줄이 올라옴)
    for (const l of $$('#board .sess-list')) fitList(l);
    trimOpts();
    scheduleFitWindow();
    return;
  }
  const filled = board.offsetHeight;                 // 허브 칸을 채운 높이
  board.classList.add('measuring-all');
  const natural = board.offsetHeight;                // 세션을 다 보였을 때 높이
  board.classList.remove('measuring-all');
  if (natural < filled) {
    board.classList.add('capped');
    board.style.height = `${natural}px`;
  }
  for (const l of $$('#board .sess-list')) fitList(l);
  trimOpts();
  scheduleFitWindow();
}

/**
 * 같은 줄에 놓인 칸끼리 자리(머리·한도·정보·크레딧·API·세션)마다 높이를 맞춘다 — cards.js tagSlots 가 붙인 data-slot 기준.
 *   ① 세션 앞 자리: 그 자리를 가진 칸끼리만, 그 줄에서 가장 큰 높이를 min-height로 준다.
 *      그 자리가 없는 칸은 비워 두지 않는다 — 다음 자리가 바로 올라옴(12-16 02:01).
 *   ② 세션 자리: 칸 아래 끝을 그 줄에서 가장 긴 칸에 맞춘다 — 모자란 만큼 세션 자리를 늘림.
 *      위 자리가 없어 세션이 일찍 시작한 칸은 그만큼 세션을 더 보인다(목록에 data-grow — fitList가 '세션 기본 개수'를 넘겨 들어가는 만큼 보임).
 *      세션이 적으면 늘어난 자리는 아래 여백으로 남는다.
 *   접은 덩어리 · 더보기로 편 세션은 맞추지 않는다(그 칸만 줄거나 길어짐). 끄는 중에는 하지 않는다.
 */
const SLOT_NAMES = ['head', 'gauges', 'info', 'duet', 'api'];   // 세션 앞 자리(세션은 아래에서 따로)
function clearSlots() {
  for (const n of $$('#board > .col > [data-slot]')) if (n.style.minHeight) n.style.minHeight = '';
  for (const l of $$('#board .sess-list[data-grow]')) delete l.dataset.grow;
}
/**
 * 같은 줄의 칸끼리 자리(SLOT_NAMES)별 높이를 맞춤 — 그 자리를 가진 칸끼리 가장 큰 높이를 min-height로, 세션 자리는 칸 아래 끝을 맞춤. 접은 덩어리 · Higgsfield 칸(.no-eq) · 끄는 중이면 제외. 먼저 풀고 읽고 쓰는
 *   차례를 한 번에 해 깜빡임을 막음
 */
function equalizeSlots() {
  const board = $('#board');
  clearSlots();   // 풀고 → 재고 → 다시 주기를 이 함수 안에서 한 번에(그 사이에 화면이 그려지지 않음)
  if (!board || board.classList.contains('is-empty')) return;
  const items = $$('#board > .col, #board > .slot');
  if (items.some(n => n.classList.contains('slot') || n.classList.contains('lifting'))) return;
  const slotOf = (c, name) => c.querySelector(`:scope > [data-slot="${name}"]`);
  for (const line of boardRows(items, gridN || items.length)) {
    // 읽힌 칸끼리만. Higgsfield 칸(.no-eq)은 맞춤에서 뺌 — 묶음 구성이 달라 서로 빈 자리만 만들었음(12-15 23:12·23:13)
    const row = line.filter(c => slotOf(c, 'gauges') && !c.classList.contains('no-eq'));
    if (row.length < 2) continue;
    // ① 세션 앞 자리 — 가진 칸끼리만
    for (const name of SLOT_NAMES) {
      // 접은 덩어리는 맞추지 않음 — 접으면 그 칸은 실제로 줄어든다(12-13 17:03 · 16:37)
      const els = row.map(c => slotOf(c, name)).filter(e => e && !e.classList.contains('folded'));
      if (els.length < 2) continue;
      // 먼저 다 재고(읽기) → 그 다음에 줌(쓰기). 전에는 하나 줄 때마다 다음 것을 다시 재서 그때마다 배치를 새로 계산했음(12-16 성능).
      //   같은 자리 이름은 칸마다 하나라, 옆 칸에 높이를 줘도 이 칸의 높이는 달라지지 않음 → 값은 전과 같음
      const hs = els.map(e => e.offsetHeight), max = Math.max(...hs);
      els.forEach((e, i) => { if (hs[i] < max) e.style.minHeight = `${max}px`; });
    }
    // 위 자리가 하나라도 없는 칸은 세션을 더 보임(한 줄 배치에서도 — 그때는 칸 높이를 판이 채워 줌)
    const full = SLOT_NAMES.filter(name => row.some(c => slotOf(c, name)));
    for (const c of row) {
      const list = c.querySelector(':scope > [data-slot="sess"] .sess-list');
      if (list && full.some(name => !slotOf(c, name))) list.dataset.grow = '1';
    }
    // 재기 전에 목록의 보이는 줄 수 · '더보기' 단추를 먼저 맞춤 — 단추가 생기고 없어지면 칸 높이가 한 줄쯤 달라져,
    //   맞춘 뒤에 바뀌면 칸 아래 끝이 서로 어긋났음
    const lists = row.map(c => c.querySelector(':scope > [data-slot="sess"] .sess-list')).filter(Boolean);
    for (const l of lists) fitList(l);
    // ② 세션 자리 — 칸 아래 끝을 가장 긴 칸에 맞춤. 더보기로 편 칸(.is-open)은 기준에서도, 늘리기에서도 뺌(12-15 22:47)
    const base = row.filter(c => !c.classList.contains('is-open'));
    if (base.length < 2) continue;
    const heights = new Map(base.map(c => [c, c.offsetHeight]));   // 먼저 다 재고(읽기) → 그 다음에 줌(쓰기)
    const tall = Math.max(...heights.values());
    // 세션 자리의 배율 · 높이도 먼저 다 잰 뒤에 줌(칸마다 재고 주기를 번갈아 하면 칸 수만큼 배치를 다시 계산 — 12-16 성능).
    //   늘려 주는 높이는 그 줄에서 가장 긴 칸까지만이라 줄 높이가 달라지지 않고, 그래서 옆 칸의 값도 전과 같음
    const todo = [];
    for (const c of base) {
      const sess = slotOf(c, 'sess');
      if (!sess || sess.classList.contains('folded')) continue;
      // 칸 높이는 화면 px, 칸 안 덩어리의 높이 · min-height는 글자 배율(#board > .col > * 의 zoom)이 곱해지기 전 값 → 모자란 만큼을 배율로 나눠 줌
      const z = Number(getComputedStyle(sess).zoom) || 1;
      const lack = (tall - heights.get(c)) / z;
      if (lack > 1) todo.push([sess, Math.round(sess.offsetHeight + lack)]);
    }
    for (const [sess, h] of todo) sess.style.minHeight = `${h}px`;
    for (const l of lists) fitList(l);   // 늘어난 자리에 들어가는 만큼 더 보임(data-grow)
  }
}

/**
 * 위 칸이 짧으면 아래 칸을 그만큼 올린다 (12-13 11:21 · 12:51)
 *   격자 줄 높이는 그 줄에서 가장 긴 칸이라, 짧은 칸 아래에 빈 자리가 남았음 → 아래 칸에 음수 margin-top을 줘서 바로 위 칸 밑(틈 하나)까지.
 *   끄는 중(자리 표시 .slot이 있을 때)·한 줄일 때는 하지 않는다.
 */
function packBoard() {
  const board = $('#board');
  if (!board) return;
  const items = $$('#board > .col, #board > .slot');
  const on = board.classList.contains('multi-row') && gridN > 0 && !items.some(n => n.classList.contains('slot') || n.classList.contains('lifting'));
  for (const it of items) { if (it.style.marginTop) it.style.marginTop = ''; it.classList.toggle('packed', on); }
  if (!on) return;
  const gap = parseFloat(getComputedStyle(board).rowGap) || GRID.GAP;
  // 칸마다: 위쪽 줄들에서 같은 세로 자리에 걸친 칸 가운데 가장 아래 끝난 곳 바로 밑까지 올림(넓은 칸은 걸친 칸 모두를 봄).
  //   바로 윗줄에 걸친 칸이 없으면(빈 자리) 그 위 줄의 칸 밑까지. 위에 아무것도 없으면 그대로.
  // 자리는 offsetTop · offsetLeft로 잼(격자가 놓은 자리 그대로) — getBoundingClientRect는 칸 수가 바뀔 때 도는 미끄러짐(FLIP 변형)이 섞여,
  //   움직이는 중에 잰 값으로 여백을 주면 다 움직인 뒤 칸이 겹쳤음(12-16: 옆 칸을 연 채 창을 줄일 때 아래 칸이 긴 칸 위로 올라감).
  const rows = boardRows(items, gridN);
  // 한 줄씩: 그 줄 칸들의 자리를 먼저 다 재고(읽기) → 그 줄의 여백을 한꺼번에 줌(쓰기). 전에는 칸 하나에 여백을 줄 때마다 다음 칸을 재며 배치를 다시 계산했음(12-16 성능).
  //   위 줄에 준 여백은 아래 줄의 자리를 바꾸므로 줄 사이는 전처럼 차례대로. 같은 줄 안에서는 한 칸의 여백이 옆 칸의 자리 · 위 줄의 끝을 바꾸지 않아 값이 전과 같음
  for (let r = 1; r < rows.length; r++) {
    const todo = [];
    for (const it of rows[r]) {
      const left = it.offsetLeft, right = left + it.offsetWidth, top = it.offsetTop;
      // 위쪽의 모든 줄을 봄 — 전에는 걸친 칸이 있는 가장 가까운 줄만 봐서, 넓은 칸이 '두 줄 높이 칸 + 그 옆의 짧은 칸 둘' 아래에 올 때
      //   짧은 쪽 밑까지 올라가 긴 칸과 겹쳤음(12-16 경우의 수 훑기: Higgsfield 칸이 둘 · 한 줄 2칸에서 66px 겹침)
      let bottom = null;
      for (let q = r - 1; q >= 0; q--) for (const up of rows[q]) {
        const l = up.offsetLeft, rt = l + up.offsetWidth;
        if (rt > left + 1 && l < right - 1) bottom = Math.max(bottom == null ? -Infinity : bottom, up.offsetTop + up.offsetHeight);
      }
      if (bottom == null) continue;
      const d = Math.round(top - (bottom + gap));
      if (d > 1) todo.push([it, d]);
    }
    for (const [it, d] of todo) it.style.marginTop = `${-d}px`;
  }
}

/**
 * 창 높이에 맞춘 배율 — 칸 안 내용(세션 목록은 2줄로 쳐서)이 보이는 높이를 넘으면 줄이고, 남으면 너비 배율까지 되돌린다.
 *   바꿨으면 true (updateGrid가 다음 틀에 다시 잰다)
 */
// 높이 맞춤이 큰 꼴 ↔ 작은 꼴을 오가지 않게: 같은 조건(보이는 높이 · 창 너비 · 계정 수 · 한 줄 칸 수)에서 '넘쳤던 배율'을 기억해 그 배율로는 다시 키우지 않는다.
//   칸 높이가 배율에 비례하지 않는 칸(Higgsfield — 배율에 따라 보이는 줄 수가 달라짐)에서는 아래 셈(지금 배율 × 보이는 높이 ÷ 판 높이)이
//   '줄이면 남고, 되돌리면 넘침'을 되풀이했음(12-16 경우의 수 훑기 1920x1080:4005 — 다시 그릴 때마다 배율 0.8 ↔ 1.3).
//   넘쳤던 배율과 지금 배율 사이는 반씩 좁혀 가며 찾는다(넘치면 tooBig이 내려오고, 안 넘치면 지금 배율이 올라가 몇 번 안에 멈춤).
let fitMemo = { key: '', tooBig: Infinity };

/** 허브 칸 높이에 판이 안 들어가면 칸 배율(heightZoom)을 줄이고 여유가 생기면 되돌림 — 바꿨으면 true(다시 그린 뒤 다음 틀에서 이어 잼), 그대로면 false. 칸 크기를 직접 정했거나 쓸 높이가 80px 미만이면 손대지 않음 */
function fitZoomToHeight(board) {
  const scroll = $('#hub-scroll');
  if (!scroll) return false;
  const cs = getComputedStyle(scroll);
  const above = board.getBoundingClientRect().top - scroll.getBoundingClientRect().top + scroll.scrollTop - parseFloat(cs.paddingTop);
  const avail = scroll.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - Math.max(0, above);
  const cs0 = state?.settings?.cardScale;
  if (cs0 != null && cs0 !== 'auto' && Number(cs0) > 0) return false;   // 칸 크기 고정이면 높이 맞춤 안 함
  if (avail < 80) return false;                      // 설정 판 등으로 판이 아래로 밀렸을 때는 손대지 않음
  // 한 줄: 세션 2줄로 쳐서 · 여러 줄(12-13 11:13 노트북 계정 6개 "창 아직도 잘려서뜨는데"): 판 그대로의 높이
  const one = board.classList.contains('one-row');
  if (one) board.classList.add('measuring', 'fitmin');
  const need = board.offsetHeight;
  if (one) board.classList.remove('measuring', 'fitmin');
  const cur = Number(board.style.getPropertyValue('--col-zoom')) || 1;
  if (!need) return false;
  const memoKey = [Math.round(avail / 4), window.innerWidth, state?.accounts?.length || 0, state?.settings?.perRow || 0].join('|');
  if (fitMemo.key !== memoKey) fitMemo = { key: memoKey, tooBig: Infinity };
  if (need > avail + 1) fitMemo.tooBig = Math.min(fitMemo.tooBig, cur);   // 이 배율에서는 넘침
  let want = Math.max(HEIGHT_ZOOM_MIN, Math.min(widthZoom, Math.floor((cur * avail / need) * 100) / 100));
  if (want > cur && want >= fitMemo.tooBig - 0.005) {   // 넘쳤던 배율까지 되돌리려 함 → 그 사이의 반까지만(차이가 작으면 그대로 둠)
    want = fitMemo.tooBig - cur > 0.06 ? Math.max(cur, Math.floor(((cur + fitMemo.tooBig) / 2) * 100) / 100) : cur;
  }
  const next = want >= widthZoom - 0.02 ? 9 : want;   // 1~2% 차이는 줄이지 않음(흔들림 막기)
  if (Math.abs(Math.min(next, widthZoom) - Math.min(heightZoom, widthZoom)) < 0.02) return false;
  heightZoom = next;
  updateGrid(false);
  return true;
}

/**
 * 창 높이를 내용에 딱 맞추기 (12-11 21:22 — 설정 '창 높이를 내용에 맞추기', 기본 켬)
 *   내용 높이 = 판 위(설정 판·안내) + 판(한 줄이면 세션을 다 보인 높이) + 아래 여백. 너비는 손대지 않음.
 *   방(대화 칸)이 열려 있으면 main이 무시한다.
 */
let fitWinRaf = 0;
/** 창 높이 맞추기(fitWindowHeight)를 다음 그리기 틀에 한 번만 하게 예약 */
function scheduleFitWindow() {
  if (fitWinRaf) return;
  fitWinRaf = requestAnimationFrame(() => { fitWinRaf = 0; fitWindowHeight(); });
}
/**
 * 창 높이를 내용(판 위 + 판 + 아래 여백)에 맞춰 달라고 main에 청함(api.fitHeight) — 설정 fitHeight가 꺼졌거나 방이 열려 있으면 안 함 · 설정 판이 열려 있으면 줄이기만 · 줄이 새로 생긴 틀이면 force로 키움 · 처음
 *   창이 곧 넓어질 참이면 미룸
 */
function fitWindowHeight() {
  if (!state?.settings || state.settings.fitHeight === false || typeof api.fitHeight !== 'function') return;
  if (document.body.classList.contains('split') || $$('.pane.room').length) return;
  const scroll = $('#hub-scroll'), board = $('#board');
  if (!scroll || !board) return;
  // 처음 창(크기를 정한 적 없음)이 곧 넓어질 참이면 그 뒤에 잼 — 아래 naturalWidthPending
  if (naturalWidthPending()) { clearTimeout(fitWinLater); fitWinLater = setTimeout(scheduleFitWindow, 150); return; }
  let boardH = board.offsetHeight;
  if (board.classList.contains('one-row') && !board.classList.contains('is-empty')) {
    board.classList.add('measuring-all'); boardH = board.offsetHeight; board.classList.remove('measuring-all');
  }
  // 창 높이에 맞춰 칸을 줄여 그리는 중이면, 줄이기 전 크기로 쳐서 창을 청한다 — 창이 다시 커질 수 있으면 칸도 제 크기로 돌아오게
  { const curZ = Number(board.style.getPropertyValue('--col-zoom')) || 1;
    if (!board.classList.contains('is-empty') && heightZoom < widthZoom && curZ < widthZoom) boardH = Math.ceil(boardH * (widthZoom / curZ)); }
  const sr = scroll.getBoundingClientRect(), br = board.getBoundingClientRect();
  const above = br.top - sr.top + scroll.scrollTop;
  const padB = parseFloat(getComputedStyle(scroll).paddingBottom) || 0;
  const want = Math.ceil(window.innerHeight - scroll.clientHeight + above + boardH + padB);
  // 설정 판이 열려 있을 때는 창을 키우지 않는다(줄이기만) — 설정은 창 안에서 내려 본다
  //   (12-13 09:01 노트북 첫 설치: 설정을 열면 창이 화면 끝까지 커졌음)
  if ($('#settings-wrap')?.classList.contains('open') && want > window.innerHeight) return;
  // 줄이 새로 생겼으면(계정을 더했거나 한 줄 칸 수를 줄여 아래 줄이 생김) 높이 상한을 넘겨서라도 그 줄이 보이게 키움 — 그때 한 번만.
  //   (12-15 17:41) 그 뒤 손으로 줄인 크기는 그대로 둠.
  const count = boardItems().length;
  const rows = count && gridN ? boardPlace(boardItems(), gridN).rows : 0;
  const grew = lastRows > 0 && rows > lastRows;
  lastRows = rows;
  if (Math.abs(want - window.innerHeight) > 2) api.fitHeight(want, grew && want > window.innerHeight);
}
let lastRows = 0;   // 지난번에 잰 줄 수(0 = 아직 안 잼 — 켤 때는 키우지 않음)
let fitWinLater = 0, naturalWaitSince = 0, naturalLastW = 0;
/**
 * 처음 창(설정 windowSize 없음)이 계정 수에 맞는 너비로 아직 넓어지지 않았나 — 그동안은 창 높이 맞추기를 미룬다(12-16 10:55 시안 3 가를 넣으며).
 *   계정을 더하면 칸이 먼저 그려지고 창은 그 뒤에 넓어진다(sendNaturalSize → main). 그 사이의 좁은 창에서는 새 칸이 아래 줄로 밀려
 *   '줄이 새로 생김'으로 보이고, 그때 높이를 키우면 main이 그 크기를 저장해(window:fitHeight force) '창 크기를 정한 적 있음'이 되어 너비 맞춤이 거기서 멈췄다.
 *   0.6초가 지나도 안 넓어지면 화면 폭 상한(80%) · 최대화에 걸린 것이라 그대로 잰다(그때 생긴 줄은 진짜 새 줄).
 *   창 너비가 막 바뀐 그 틀에도 한 번 미룬다 — 높이 맞추기(rAF)가 칸 배열 다시 잡기(ResizeObserver → updateGrid)보다 먼저 돌아,
 *   넓어진 창에서 옛 칸 수(gridN)로 줄을 세어 같은 일이 났음(Higgsfield 칸을 더할 때 — 잰 값: 474 → 914px로 넓어진 틀에서 줄 2로 셈).
 */
function naturalWidthPending() {
  if (state?.settings?.windowSize) { naturalWaitSince = 0; naturalLastW = 0; return false; }
  const w = window.innerWidth;
  if (naturalLastW && w !== naturalLastW) { naturalLastW = w; return true; }
  naturalLastW = w;
  const fit = colsFitWidth(2);
  if (!fit || Math.max(NATURAL_MIN_W, fit) <= window.innerWidth + 2) { naturalWaitSince = 0; return false; }
  const now = performance.now();
  if (!naturalWaitSince) naturalWaitSince = now;
  return now - naturalWaitSince < 600;
}

// 허브 칸 크기가 바뀌면(창 크기·분할·나눔선) 다시 배열
const hubRO = new ResizeObserver(() => updateGrid(true));

// ─────────────────────────────────────────────────────────────
// 세션 목록: 다 보이는 줄 수 세기
// ─────────────────────────────────────────────────────────────
/**
 * 덧붙임 글(.kv .x.opt — '1/10(일)까지'·'집계 05:03까지' 같은 것)이 자리가 모자라 40px도 안 남으면 아예 뺌
 *   (두세 글자 + '…'만 남아 읽을 수 없었음 — 12-12 검수). 칸 크기가 바뀌면 다시 잼.
 */
function trimOpts() {
  // 칸 머리의 조직 이름도 같은 식: 서비스 · 요금제 꼬리표는 줄이지 않고(잘리면 뜻을 모름 — 12-16 00:59),
  //   남은 자리가 40px도 안 되면 조직 이름을 뺌(이름은 계정 이름 풍선말 · 원본 보기에 있음)
  // 모두 풀고(쓰기) → 모두 재고(읽기) → 뺄 것만 표시(쓰기). 전에는 하나씩 풀고 재고 표시해서, 뺀 글이 있을 때마다 배치를 다시 계산했음(12-16 성능).
  //   덧붙임 글은 줄마다 하나 · 조직 이름은 칸 머리마다 하나라 서로의 너비에 걸리지 않음 → 값은 전과 같음
  const all = [...$$('#board .kv .x.opt'), ...$$('#board .col-sub .org')];
  const lives = $$('#board .col-sub .api-live');
  for (const x of all) x.classList.remove('cut-opt');
  for (const x of lives) x.classList.remove('short', 'mini');
  // 'API 쓰는 중'은 요금제 꼬리표보다 먼저 줄어듦: 온전한 글 → 'API' → 점만(12-17 검수 — 기본 너비 칸에서 요금제가 '울…'로 잘렸음).
  //   모자람 = 꼬리표 줄이 넘치거나, 요금제 꼬리표가 말줄임에 들어감. 'API 쓰는 중'이 뜬 칸에서만 한두 번 더 잼(없으면 전과 같은 횟수)
  const tight = (x) => {
    const sub = x.parentElement, plan = sub.querySelector('.plan');
    return sub.scrollWidth > sub.clientWidth + 1 || (!!plan && plan.scrollWidth > plan.clientWidth + 1);
  };
  const shorter = lives.filter(tight);
  for (const x of shorter) x.classList.add('short');
  for (const x of shorter.filter(tight)) { x.classList.remove('short'); x.classList.add('mini'); }
  // 조직 이름 · 덧붙임 글은 위에서 줄인 뒤의 자리로 잼
  const cut = all.filter((x) => x.scrollWidth > x.clientWidth + 1 && x.clientWidth < 40);
  for (const x of cut) x.classList.add('cut-opt');
}

// 칸 폭이 바뀔 때마다(창·배율·칸 수) 다시 잼
let optRaf = 0;
const optRO = new ResizeObserver(() => { if (!optRaf) optRaf = requestAnimationFrame(() => { optRaf = 0; trimOpts(); }); });
document.addEventListener('DOMContentLoaded', () => { const b = $('#board'); if (b) optRO.observe(b); });
/** 칸을 다시 그린 뒤 부름(app.js renderBoard) */
function scheduleTrimOpts() { if (!optRaf) optRaf = requestAnimationFrame(() => { optRaf = 0; trimOpts(); }); }

/** 세션 목록 하나에서 들어가는 줄만 보이고 나머지는 숨김(.cut) — 보일 수 = min(설정 개수(data-cap), 목록 높이 / SESS_ROW_H), 이어서 '더보기' 단추의 숨김과 '+n개' 글도 정함. 펼친(.open) 목록은 건드리지 않음 */
function fitList(list) {
  if (!list.isConnected || list.classList.contains('open')) return;
  const rows = list.children;
  const total = rows.length;
  // 들어가는 줄 수와 설정 '세션 기본 개수' 중 작은 쪽까지만 보임
  // 위 자리가 없어 세션이 일찍 시작한 칸(data-grow — equalizeSlots)은 설정 개수를 넘겨, 들어가는 만큼 보임
  const capMax = list.dataset.grow === '1' ? 99 : Number(list.dataset.cap) || 99;
  const cap = Math.max(1, Math.min(capMax, Math.floor((list.clientHeight + 1) / SESS_ROW_H)));
  const shown = total > cap ? cap : total;
  for (let i = 0; i < total; i++) rows[i].classList.toggle('cut', i >= shown);
  // 마지막에 보이는 줄이 프로젝트 머리면(그 아래 세션이 잘림) 머리도 숨김
  if (shown < total && shown > 1 && rows[shown - 1].classList.contains('sess-proj')) rows[shown - 1].classList.add('cut');
  const more = list.nextElementSibling;
  if (more && more.classList.contains('more-btn')) {
    const hide = total <= cap;
    if (more.hidden !== hide) more.hidden = hide;
    // '+n개'는 세션 줄만 셈(프로젝트 머리 줄 빼고)
    // 글이 같으면 다시 쓰지 않음 — 같은 글이라도 쓰면 배치가 '바뀐 것'이 돼서, 바로 다음 목록의 높이를 잴 때마다 배치를 다시 계산했음(12-16 성능)
    if (!hide) {   // 한 번에 5개(cards-sessions.js moreText)
      const left = list.querySelectorAll('.sess.cut').length, t = typeof moreText === 'function' ? moreText(left) : T('+{0}개 더보기', [left]);
      if (more.textContent !== t) more.textContent = t;
    }
  }
}
// 목록 크기가 바뀌면 다음 그리기 틀에서 줄 수를 다시 셈(같은 틀에서 바꾸면 ResizeObserver '고리' 경고)
const pendingLists = new Set();
let listRaf = 0;
const listRO = new ResizeObserver((entries) => {
  for (const e of entries) pendingLists.add(e.target);
  if (!listRaf) listRaf = requestAnimationFrame(() => { listRaf = 0; for (const l of pendingLists) fitList(l); pendingLists.clear(); });
});

/** 다시 그린 뒤: 새 목록들을 지켜보기 시작 */
function watchLists() {
  listRO.disconnect();
  for (const l of $$('#board .sess-list')) { listRO.observe(l); fitList(l); }
  scheduleFitBoard();
}

// ─────────────────────────────────────────────────────────────
// '한 줄 칸 수'를 바꿨을 때 창 너비를 그 칸 수에 맞춤
//   칸 수 = min(설정, 계정 수), 칸 하나는 그 설정의 보통 크기(자동이면 칸 수에 따른 배율 · 고정이면 그 배율).
//   설정을 바꾼 그때만 부름(settings.js saveSettings) — 평소 창 크기에는 끼어들지 않음. 방을 연 때는 하지 않음(main도 막음).
// ─────────────────────────────────────────────────────────────
function fitWindowToCols() {
  if (typeof api.fitCols !== 'function') return;
  const w = colsFitWidth();
  if (w) api.fitCols(w);
}
/**
 * '한 줄 칸 수'만큼(계정이 그보다 적으면 계정 수만큼 — 넓은 칸은 그만큼 더 셈: Higgsfield 가로 2칸) 칸이 들어가는 창 너비(px).
 *   펴진 방이 있거나 허브 칸이 화면에 없으면 0(맞추지 않음 — 접은 방만 있으면 칸 격자라 잼). minUnits = 계정이 없을 때 칠 칸 수.
 *   쓰는 곳: fitWindowToCols('한 줄 칸 수'를 바꿨을 때) · sendNaturalSize(창 크기를 정한 적 없는 동안의 처음 창 — 12-16 10:55 시안 3 가)
 */
function colsFitWidth(minUnits = 1) {
  const scroll = $('#hub-scroll');
  if (!scroll || !scroll.isConnected || (typeof panes !== 'undefined' && panes.some((p) => p.kind === 'room' && !p.folded))) return 0;
  const cs = getComputedStyle(scroll);
  const inner = scroll.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const extra = Math.max(0, window.innerWidth - inner);   // 판 바깥(안쪽 여백 · 칸 틀 · 접은 세션 목록)
  const perRow = Math.max(1, Math.min(GRID.MAX_PER_ROW, Number(state?.settings?.perRow) || 5));
  const n = Math.max(1, Math.min(perRow, boardUnits() || minUnits));
  const cs0 = state?.settings?.cardScale;
  const fixed = cs0 != null && cs0 !== 'auto' && Number(cs0) > 0 ? Number(cs0) : 0;
  const colMax = GRID.FULL * (fixed || ({ 1: 1.7, 2: 1.45, 3: 1.25, 4: 1.1 })[perRow] || 1);
  return Math.ceil(n * colMax + (n - 1) * GRID.GAP + extra);
}

/**
 * 보기 조절 판 '창 크기' 두 단추에 지금 값 표시 — 저장한 창 크기(windowSize)가 없으면 '칸에 맞춤', 있으면 '고정'.
 *   부르는 곳: app.js renderBar(상태가 올 때마다) · setWinSizeMode · main이 알려 올 때(app-init.js onWinSizeMode)
 */
function syncWinSizePick() {
  const fixed = !!state?.settings?.windowSize;
  $('#win-fit')?.classList.toggle('on', !fixed);
  $('#win-fix')?.classList.toggle('on', fixed);
}
/**
 * '창 크기'를 바꿈(12-18 — 칸 크기는 정한 %로 고정, 창은 따로 맞춤).
 *   'fit' 칸에 맞춤: main이 저장한 크기를 잊으면 여기서 칸 크기를 다시 재서 보냄 → 창이 지금 칸에 딱 맞음(main onNaturalSize).
 *   'fixed' 고정: main이 지금 크기를 저장. 이미 같은 쪽이면 '칸에 맞춤'은 다시 맞추기만 함(그사이 손으로 벌린 높이 등은 없으니 같은 결과).
 */
async function setWinSizeMode(mode) {
  if (typeof api.setWinSizeMode !== 'function' || !state) return;
  let ws;
  try { ws = await api.setWinSizeMode(mode); } catch { return; }
  state.settings = { ...(state.settings || {}), windowSize: ws || null };
  syncWinSizePick();
  if (!ws) { lastNatural = ''; requestAnimationFrame(sendNaturalSize); }
}

/**
 * 창 크기를 정해 둔 창에서 칸 수가 늘었을 때(계정 추가 · 숨긴 칸 다시 보기 · 칸 너비 넓힘): 칸이 창 너비를 넘으면 창을 그 칸 수에 맞게 넓힌다.
 *   창 크기를 정한 적이 없는 창은 sendNaturalSize가 늘 맞추므로 여기서는 하지 않음. 높이는 '창 높이 자동 맞춤'(fitWindowHeight)이 맡음.
 *   켤 때 처음 그린 것은 '늘어난 것'으로 치지 않음(정해 둔 창 크기를 켤 때마다 바꾸지 않게). 넓히기만 하고 줄이지는 않음.
 *   부르는 곳: app.js renderBoard(칸을 그린 뒤).
 */
let unitsSeen = -1;
function growWindowForNewCols() {
  const u = boardUnits();
  const grew = unitsSeen >= 0 && u > unitsSeen;
  unitsSeen = u;
  if (!grew || !state?.settings?.windowSize || typeof api.fitCols !== 'function') return;
  const w = colsFitWidth();
  if (w && w > window.innerWidth + 2) api.fitCols(w);
}

// ─────────────────────────────────────────────────────────────
// 처음 창 크기 (사용자가 창 크기를 정한 적 없을 때만 main이 씀)
// ─────────────────────────────────────────────────────────────
const NATURAL_MIN_W = 460;   // 처음 창의 바닥 너비 — 계정이 없을 때의 안내 · 계정 하나일 때도 메뉴바 버튼이 다 보이게(전부터 쓰던 값)
let lastNatural = '';
/**
 * 계정 수에 맞는 창 크기를 재서 main에 알린다 — 창 크기를 정한 적이 없는 동안만(설정 windowSize가 없음), 계정이 늘고 줄 때마다 다시.
 *   너비(12-16 10:55 시안 3 가): '한 줄 칸 수'만큼(계정이 그보다 적으면 계정 수만큼) 칸이 들어가는 폭 — '한 줄 칸 수'를 바꿨을 때 맞추는 폭과
 *     같은 셈(colsFitWidth). main이 화면 폭의 80%까지만 씀(src/main/window-fit.js onNaturalSize). 전에는 칸마다 250px로 셈하고 main이 화면의 1/5로 잘라, 계정이 몇이든 좁은 창이었음.
 *   사용자가 창을 끌어 크기를 정하거나 '한 줄 칸 수'를 바꾸면(둘 다 windowSize를 저장) 그 뒤로는 재지 않음.
 */
function sendNaturalSize() {
  if (typeof api.fit !== 'function') return;
  // 창 크기를 이미 정했으면(끌어서 정한 크기가 저장돼 있음) main이 이 값을 쓰지 않으므로(src/main/window-fit.js onNaturalSize) 재지 않음 —
  //   재려면 판을 '채우지 않은 꼴'로 바꿨다 되돌려야 해서 그릴 때마다 배치를 두 번 더 계산했음(12-16 성능).
  //   크기를 잊으면(설정 초기화) 다음에 꼭 다시 보내도록 지난 값도 비움
  if (state?.settings?.windowSize) { lastNatural = ''; return; }
  const board = $('#board');
  const fit = colsFitWidth(2);   // 숨긴 칸은 판에 없으니 자연히 빠짐. 계정이 없으면 두 칸 몫(처음 안내가 들어가는 폭)
  if (!fit) return;              // 펴진 방이 있음 — main도 그동안은 맞추지 않음
  const w = Math.max(NATURAL_MIN_W, fit);
  // 높이: 판을 채우기 없이 쟀을 때의 높이(가장 긴 칸)
  board.classList.add('measuring');
  // 위 줄·상태 줄은 테마마다 높이가 다르다(탐색기 76px, 파인더 42px …) → 실제 높이를 잰다
  const barH = $('#bar')?.offsetHeight || 36;
  const sbH = 0;   // 아래 상태 줄은 윈도우 · 맥 테마와 함께 없앰(12-16)
  // 판 위에 놓인 것(판 위 틈 6px + 처음 안내 '시작하기')까지 — 전에는 6px로만 쳐서, 안내가 떠 있는 처음 창이 안내 높이만큼 모자랐음(12-17 검수)
  const scrollEl = $('#hub-scroll');
  const lead = scrollEl ? Math.max(6, Math.round(board.getBoundingClientRect().top - scrollEl.getBoundingClientRect().top + scrollEl.scrollTop)) : 6;
  const h = Math.ceil(barH + sbH + lead + 2 + board.offsetHeight + 14);
  board.classList.remove('measuring');
  const key = `${w}x${h}`;
  if (key === lastNatural) return;
  lastNatural = key;
  api.fit(w, Math.min(h, 1000));
}
