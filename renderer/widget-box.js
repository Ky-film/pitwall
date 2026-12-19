'use strict';
/**
 * renderer/widget-box.js — 위젯 가로·세로 크기 따로 정하기의 계산 (순수 함수 · 브라우저와 node 둘 다에서 돈다)
 *
 * ▣ 크기를 정하는 것 둘
 *   1) 크기 막대(widgetScale · 자동이면 화면에 맞춤) — 위젯 전체를 같은 비율로(글자도 함께). 예전 그대로.
 *   2) 가장자리 손잡이(이 파일) — 가로·세로를 따로. 변을 끌면 한쪽만, 모서리를 끌면 둘 다(비율 매이지 않음).
 *      글자 크기는 그대로 두고 상자만 바뀜 → 좁으면 줄임표, 낮으면 줄 수를 줄임(목록은 묶음으로 넘어감).
 *
 * ▣ 저장(설정 widgetBox — 모양마다 따로)
 *   list · focus · strip : { w, h } — 면 크기(px, 크기 막대 100% 기준). 없으면(null) 그 축은 예전처럼 내용에 맞춤.
 *                          크기 막대를 바꾸면 이 값 × 배율로 함께 커짐.
 *   character            : { x, y } — 그림을 가로·세로로 늘린 배율(1 = 원래 비율). 그림은 찌그러지지만 화면 칸의 글은
 *                          늘어난 칸의 실제 크기로 다시 짜서 찌그러지지 않음(widget-character.js layout).
 *   '위젯 자리·크기 처음으로'(src/widget/drag-roam.js resetPos)는 {}로 비움. 손잡이를 두 번 누르면 그 모양만 비움.
 *
 * ▣ 쓰는 곳: renderer/widget-resize.js(손잡이) · widget-live.js(면 크기) · renderer/widget-character.js(그림 늘리기) · src/store.js(normalize) · test/widget-box.test.js
 *
 * 실리는 곳: widget.html <script> 14개 가운데 6째(앞 widget-channel.js · 뒤 widget-character.js)
 *   node에서도 require함: src/store.js · src/widget/ipc.js · test/widget-box.test.js
 * 전역으로 내놓는 이름: WidgetBox(브라우저 — globalThis에) / node에서는 module.exports
 * 조심할 것: main(src/store.js · src/widget/ipc.js)과 화면이 같은 파일을 쓴다 — 브라우저 전용 이름(document · window)을 쓰지 말 것.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.WidgetBox = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  /**
   * 면 모양별 한계(px, 크기 막대 100% 기준)
   *   min: 글이 넘치거나 겹치지 않는 가장 작은 상자. 목록 · 하나의 세로는 채널 칸(알림 · 세션 · 달력 화면)이 150px 남는 높이
   *        — 원래 위젯의 채널 칸 최소 높이(widget.js channelNodes)와 같음. 이보다 낮으면 알림 화면의 여는 단추가 잘렸음(12-16 시험).
   *        작은 띠는 계정 한 칸 + '+n' + '크게 보기' 자리. 이 아래로는 끌어도 멈춤.
   *   max: 작업 영역의 90%(창이 화면을 넘지 않게) — 아래 panelBox가 영역으로 다시 줄임
   */
  const PANEL = {
    list: { minW: 200, minH: 210, maxW: 900, maxH: 1200 },
    focus: { minW: 180, minH: 205, maxW: 900, maxH: 1200 },
    strip: { minW: 140, minH: 32, maxW: 1600, maxH: 120 },
  };
  /** 캐릭터 늘리기 배율 한계 — 아래 끝은 그림 폭이 크기 막대 40% 때보다 작아지지 않게(charLimits) */
  const CHAR = { max: 2.2 };
  const DIRS = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'];
  const AREA_SHARE = 0.9;   // 작업 영역의 이만큼까지

  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  /** 설정 값 다듬기(src/store.js) — 모르는 모양·틀린 값은 버림 */
  function normalize(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    for (const style of Object.keys(PANEL)) {
      const b = raw[style];
      if (!b || typeof b !== 'object') continue;
      const L = PANEL[style], w = num(b.w), h = num(b.h);
      const o = {};
      if (w != null) o.w = Math.round(clamp(w, L.minW, L.maxW));
      if (h != null) o.h = Math.round(clamp(h, L.minH, L.maxH));
      if (o.w != null || o.h != null) out[style] = o;
    }
    const c = raw.character;
    if (c && typeof c === 'object') {
      const x = num(c.x), y = num(c.y);
      const o = { x: x == null ? 1 : Math.round(clamp(x, 0.2, CHAR.max) * 100) / 100, y: y == null ? 1 : Math.round(clamp(y, 0.2, CHAR.max) * 100) / 100 };
      if (o.x !== 1 || o.y !== 1) out.character = o;
    }
    return out;
  }

  /**
   * 면 모양의 지금 상자 { w, h } (없는 축은 null) — 한계·작업 영역 안으로
   *   zoom: 크기 막대 배율 · area: 작업 영역 { width, height } (없으면 영역 한계 없음)
   */
  function panelBox(raw, style, { zoom = 1, area = null } = {}) {
    const L = PANEL[style], b = raw && raw[style];
    if (!L || !b) return { w: null, h: null };
    const z = zoom > 0 ? zoom : 1;
    const aw = area && area.width > 0 ? (area.width * AREA_SHARE) / z : Infinity, ah = area && area.height > 0 ? (area.height * AREA_SHARE) / z : Infinity;
    const w = num(b.w), h = num(b.h);
    return {
      w: w == null ? null : Math.round(clamp(w, L.minW, Math.max(L.minW, Math.min(L.maxW, aw)))),
      h: h == null ? null : Math.round(clamp(h, L.minH, Math.max(L.minH, Math.min(L.maxH, ah)))),
    };
  }

  /**
   * 캐릭터 늘리기 한계 — W: 지금 그림 폭(px, 크기 막대·화면 한계를 거친 값) · Wmin: 크기 막대 40%의 그림 폭 · ratio: 그림 폭 ÷ 높이
   *   가로: 그림 폭이 Wmin 아래로 안 가고 작업 영역 가로 60%를 넘지 않게
   *   세로: 그림 높이가 Wmin/ratio 아래로 안 가고 작업 영역 세로 90%를 넘지 않게
   *   (아래 끝 = 크기 막대 40% 그림 — 화면 칸 글이 xs 단계로 다 들어가는 크기, widget-character.js 12-12 23:25)
   */
  function charLimits({ W, Wmin, ratio = 1, area = null }) {
    const lo = W > 0 && Wmin > 0 ? Math.min(1, (Wmin + 1) / W) : 0.5;   // +1px: 반올림으로 40% 그림보다 1px 작아져 글이 한 줄 더 꺾이지 않게
    const H = W / (ratio > 0 ? ratio : 1);
    const hiX = area && area.width > 0 ? Math.max(1, (area.width * 0.6) / W) : CHAR.max;
    const hiY = area && area.height > 0 ? Math.max(1, (area.height * AREA_SHARE) / H) : CHAR.max;
    return { minX: lo, minY: lo, maxX: Math.min(CHAR.max, hiX), maxY: Math.min(CHAR.max, hiY) };
  }
  /** 캐릭터의 지금 늘리기 { x, y } — 한계 안으로 */
  function charStretch(raw, lim) {
    const c = raw && raw.character;
    const x = num(c && c.x), y = num(c && c.y);
    const r = (v) => Math.round(v * 1000) / 1000;
    return { x: r(clamp(x == null ? 1 : x, lim.minX, lim.maxX)), y: r(clamp(y == null ? 1 : y, lim.minY, lim.maxY)) };
  }

  /** 손잡이 방향 → 가로·세로 부호(+1 = 끌면 커짐 쪽, 0 = 그 축은 안 바뀜) */
  function signs(dir) {
    const d = String(dir || '');
    return { sx: d.includes('e') ? 1 : d.includes('w') ? -1 : 0, sy: d.includes('s') ? 1 : d.includes('n') ? -1 : 0 };
  }
  /** 끄는 동안 붙들 모서리 — 끄는 쪽의 반대(왼쪽 변을 끌면 오른쪽이 제자리). main(src/widget/ipc.js widget:resize)이 이 점을 붙든 채 크기만 바꿈 */
  function pinOf(dir) {
    const d = String(dir || '');
    return { ax: d.includes('w') ? 'r' : 'l', ay: d.includes('n') ? 'b' : 't' };
  }

  /**
   * 면 모양 끌기 — start: 누를 때 면 크기 { w, h }(px, 100% 기준) · dx, dy: 화면에서 끈 거리(px) · zoom: 크기 막대 배율
   *   → 새 { w, h } (안 바뀌는 축은 그대로). 한계는 panelBox가 다시 씌움
   */
  function dragPanel(dir, start, dx, dy, zoom = 1) {
    const { sx, sy } = signs(dir), z = zoom > 0 ? zoom : 1;
    return { w: sx ? Math.round(start.w + (sx * dx) / z) : start.w, h: sy ? Math.round(start.h + (sy * dy) / z) : start.h };
  }
  /** 캐릭터 끌기 — start: { x, y, bw, bh }(누를 때 배율 · 보이는 몸 크기 px) → 새 { x, y }: 몸이 손가락을 따라 커지는 만큼 배율도 */
  function dragChar(dir, start, dx, dy) {
    const { sx, sy } = signs(dir);
    const r = (v) => Math.round(v * 1000) / 1000;
    return {
      x: sx && start.bw > 0 ? r(start.x * Math.max(0.05, (start.bw + sx * dx) / start.bw)) : start.x,
      y: sy && start.bh > 0 ? r(start.y * Math.max(0.05, (start.bh + sy * dy) / start.bh)) : start.y,
    };
  }

  return { PANEL, CHAR, DIRS, normalize, panelBox, charLimits, charStretch, signs, pinOf, dragPanel, dragChar };
});
