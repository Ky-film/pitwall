'use strict';
/**
 * test/perf-preload.js — 성능 재기용(test/perf-main.js가 기본 세션에 덧붙임). 화면 스크립트보다 먼저 돌며 켜는 시각을 적는다.
 *   DOM은 화면과 같이 쓰므로, 첫 계정 칸(#board > .col)이 붙는 때를 MutationObserver로 잡아 <html data-perf-first>에 epoch ms로 남긴다.
 *   화면(주 세계)에서는 window.__perfBoot가 안 보이므로(격리) 값은 html의 data-perf-* 속성으로 넘긴다.
 */
const t0 = performance.timeOrigin;
const now = () => t0 + performance.now();
document.addEventListener('DOMContentLoaded', () => { document.documentElement.dataset.perfDcl = String(now()); });
const mo = new MutationObserver(() => {
  if (document.querySelector('#board > .col')) {
    document.documentElement.dataset.perfFirst = String(now());
    // 칸이 붙은 다음 그리기 틀 = 처음으로 화면에 칸이 그려진 때(가깝게)
    requestAnimationFrame(() => requestAnimationFrame(() => { document.documentElement.dataset.perfPaint = String(now()); }));
    mo.disconnect();
  }
});
mo.observe(document, { childList: true, subtree: true });
document.documentElement && (document.documentElement.dataset.perfOrigin = String(t0));
window.addEventListener('DOMContentLoaded', () => { document.documentElement.dataset.perfOrigin = String(t0); });
