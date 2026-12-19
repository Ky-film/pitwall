'use strict';
/**
 * test/board-place.test.js — 계정 칸 배열 규칙(renderer/layout.js boardPlace)의 전수 검사. 화면 없이 node로: node test/board-place.test.js
 *   (12-16 05:30 — Higgsfield 칸을 아무 줄 · 아무 칸에 놓을 수 있게 하면서,
 *    01:23 · 01:25 가 다시 나오지 않게)
 *   돌리는 조합: 한 줄 칸 수 1~10 × Higgsfield 가로 1~3 × 세로 1~3 × 나머지 계정 0~12개(모두 한 칸 / 넓은 칸 · 긴 칸이 섞임)
 *               × 놓을 수 있는 모든 (줄, 칸)과 그 밖(판 밖 칸 · 너무 아래 줄) + Higgsfield 둘
 *   조합마다 보는 것:
 *     ① 모든 칸이 판 안(0 ≤ 칸, 칸 + 너비 ≤ 한 줄 칸 수)   ② 칸끼리 겹치지 않음   ③ 아무 칸도 없는 줄이 없음
 *     ④ 나머지 계정의 차례가 지켜짐(뒤 칸이 앞 칸보다 앞자리에 가지 않음)   ⑤ 한 줄에 다 들어가는 배치는 줄 수 1
 *     ⑥ 바란 자리가 놓을 수 있는 자리(맨 윗줄이거나 바로 위에 뭔가 있음)면 꼭 그 자리(줄 · 칸)에, 아니면 그보다 위에 놓임
 *     ⑦ 자리를 정한 적이 없으면 맨 윗줄 오른쪽 끝   ⑧ Higgsfield 칸의 바로 위가 통째로 비어 있지 않음
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

// layout.js를 화면 없이 불러옴 — 쓰는 것은 boardPlace 둘레의 셈뿐이라 화면 쪽 이름은 빈 것으로 채움
const ctx = { console, state: null, requestAnimationFrame: () => 0, window: {}, getComputedStyle: () => ({}),
  document: { addEventListener() {}, body: { classList: { contains: () => false } } }, ResizeObserver: class { observe() {} disconnect() {} },
  $: () => null, $$: () => [] };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'renderer', 'layout.js'), 'utf8'), ctx);
const { boardPlace } = ctx;

let cases = 0, fails = 0;
const fail = (msg, info) => { fails++; if (fails <= 12) console.log('✗', msg, JSON.stringify(info)); };
/** 가짜 칸 — boardPlace는 dataset만 읽음 */
const cell = (id, span = 1, rows = 1, pin = null) => ({ id, dataset: { span: String(span), rows: String(rows), ...(pin ? { pin: '1', pinr: pin.r == null ? '' : String(pin.r), pinc: pin.c == null ? '' : String(pin.c) } : {}) } });

function check(items, N, label) {
  cases++;
  const out = boardPlace(items, N), info = { label, N, items: items.map((it) => `${it.id}:${it.dataset.span}x${it.dataset.rows}${it.dataset.pin ? `@${it.dataset.pinr || '-'},${it.dataset.pinc || '-'}` : ''}`).join(' '), cells: out.cells.map((x) => [x.it.id, x.r, x.c, x.s, x.R]) };
  const occ = new Map(), used = new Set();
  for (const x of out.cells) {
    if (!(x.c >= 0 && x.c + x.s <= N && x.r >= 0)) return fail('① 판 밖', info);
    for (let r = x.r; r < x.r + x.R; r++) { used.add(r); for (let c = x.c; c < x.c + x.s; c++) { const k = `${r},${c}`; if (occ.has(k)) return fail('② 겹침', info); occ.set(k, x.it.id); } }
  }
  for (let r = 0; r < out.rows; r++) if (!used.has(r)) return fail('③ 빈 줄', info);
  const others = out.cells.filter((x) => !x.it.dataset.pin);
  for (let i = 1; i < others.length; i++) { const a = others[i - 1], b = others[i]; if (b.r < a.r || (b.r === a.r && b.c < a.c + a.s)) return fail('④ 차례', info); }
  const units = items.reduce((s, it) => s + Number(it.dataset.span), 0);
  if (units <= N && out.rows !== 1) return fail('⑤ 한 줄 배치인데 여러 줄', info);
  return out;
}

const SHAPES = {   // 나머지 계정의 꼴: i번째 칸의 [가로, 세로]
  plain: () => [1, 1],
  wide: (i) => (i % 3 === 1 ? [2, 1] : [1, 1]),
  tall: (i) => (i % 4 === 2 ? [1, 2] : [1, 1]),
  mixed: (i) => (i % 5 === 0 ? [2, 2] : i % 5 === 3 ? [3, 1] : [1, 1]),
};
for (let N = 1; N <= 10; N++) for (let span = 1; span <= 3; span++) for (let prow = 1; prow <= 3; prow++) for (let n = 0; n <= 12; n++) for (const [shape, f] of Object.entries(SHAPES)) {
  if (shape !== 'plain' && n < 2) continue;
  const others = Array.from({ length: n }, (_, i) => cell(`a${i}`, ...f(i)));
  // ⑦ 자리를 정한 적 없음 — Higgsfield가 계정 차례의 어디에 있든 맨 윗줄 오른쪽 끝
  for (const at of [0, Math.floor(n / 2), n]) {
    const h = cell('H', span, prow, {}), items = [...others.slice(0, at), h, ...others.slice(at)];
    const out = check(items, N, `기본 자리 ${shape}`);
    if (out) { const x = out.cells.find((c) => c.it === h), s = Math.min(span, N); if (x.r !== 0 || x.c !== N - s) fail('⑦ 기본 자리가 맨 윗줄 오른쪽 끝이 아님', { N, span, n, shape, at: [x.r, x.c] }); }
  }
  // 모든 (줄, 칸) — 판 밖 칸(N, N + 2) · 너무 아래 줄까지
  const maxRow = Math.ceil((n * 3 + 3) / N) + 3;
  for (let r = 0; r <= maxRow; r++) for (const c of [null, ...Array.from({ length: N + 3 }, (_, i) => i)]) {
    const h = cell('H', span, prow, { r, c }), items = [h, ...others];
    const out = check(items, N, `(${r},${c}) ${shape}`);
    if (!out) continue;
    // ⑥ 바란 자리에 그대로 놓았을 때 빈 줄이 없고(= 놓을 수 있는 자리) 여러 줄 배치면, 꼭 그 자리
    const units = items.reduce((s, it) => s + Number(it.dataset.span), 0), s = Math.min(span, N), wc = Math.max(0, Math.min(N - s, c == null ? N - s : c));
    if (units > N) {
      const direct = ctx.boardPlaceOnce(items, N, false, new Map([[h, { r, c }]]));
      const x = out.cells.find((q) => q.it === h);
      if (!ctx.boardFloatingPin(direct, N) && (x.r !== r || x.c !== wc)) fail('⑥ 놓을 수 있는 자리인데 다른 데 놓임', { N, span, prow, n, shape, want: [r, c], got: [x.r, x.c] });
      if (ctx.boardFloatingPin(out, N)) fail('⑧ 붙박이 칸 위가 비어 있음', { N, span, prow, n, shape, want: [r, c], got: [x.r, x.c] });
      if (x.r > r) fail('⑥ 바란 줄보다 아래에 놓임', { N, span, n, shape, want: [r, c], got: [x.r, x.c] });
    }
  }
}
// Higgsfield 둘 — 같은 자리를 바라도 겹치지 않음
for (let N = 1; N <= 8; N++) for (let n = 0; n <= 8; n++) for (let r1 = 0; r1 <= 3; r1++) for (let r2 = 0; r2 <= 3; r2++) for (const c1 of [null, 0, 1, 3]) for (const c2 of [null, 0, 2]) for (const [s1, s2] of [[2, 2], [1, 3], [3, 1], [2, 1]]) {
  const others = Array.from({ length: n }, (_, i) => cell(`a${i}`, ...SHAPES.wide(i)));
  const out = check([cell('H1', s1, 2, { r: r1, c: c1 }), ...others, cell('H2', s2, 2, { r: r2, c: c2 })], N, `Higgsfield 둘 (${r1},${c1}) (${r2},${c2})`);
  if (out && ctx.boardFloatingPin(out, N)) fail('⑧ 붙박이 칸 위가 비어 있음(Higgsfield 둘)', { N, n, r1, c1, r2, c2, s1, s2 });
}
console.log(`board-place: 조합 ${cases}개 · 어긴 것 ${fails}개`);
process.exit(fails ? 1 : 0);
