// 화면 검수 (12-12 06:36)
//   미리보기(test/preview-main.js) 또는 위젯 창에서 PREVIEW_JS / wjs로 돌림. 결과 JSON:
//   minFont   보이는 글 중 가장 작은 실제 글자 크기(px, CSS zoom까지 곱함) — 11 아래면 읽기 어려움
//   smallN    11px 아래인 글 수(어디인지 앞 몇 개)
//   bigFont   가장 큰 글자(px) — 숫자 외에 과하게 큰 것 찾기
//   cols      계정 칸 수·폭(px)·한 줄 수 · vw·vh
//   over      넘침 검사(test/ui-overflow.js와 같은 규칙) 걸린 수
(() => {
  const zoomOf = (e) => { let z = 1; for (let p = e; p; p = p.parentElement) { const v = parseFloat(getComputedStyle(p).zoom); if (v && v !== 1) z *= v; } return z; };
  const shown = (e) => {
    const r = e.getBoundingClientRect();
    if (r.width < 1 || r.height < 1 || r.bottom < 0 || r.top > innerHeight) return false;
    for (let p = e; p; p = p.parentElement) { const c = getComputedStyle(p); if (c.display === 'none' || c.visibility === 'hidden' || Number(c.opacity) === 0) return false; }
    return true;
  };
  const nm = (e) => e.id ? `#${e.id}` : `${e.tagName.toLowerCase()}${typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\s+/)[0] : ''}`;
  let min = 99, max = 0; const small = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = n.textContent.trim();
    if (!t || !n.parentElement || !shown(n.parentElement)) continue;
    const e = n.parentElement, px = parseFloat(getComputedStyle(e).fontSize) * zoomOf(e);
    if (px < 1) continue;   // 일부러 글을 숨긴 것(세션 종류 색 네모)
    if (px < min) min = px;
    if (px > max) max = px;
    if (px < 10.95) small.push(`${px.toFixed(1)} ${nm(e)} "${t.slice(0, 10)}"`);
  }
  const cols = [...document.querySelectorAll('#board > .col')].filter(shown).map((c) => Math.round(c.getBoundingClientRect().width));
  const rows = new Set([...document.querySelectorAll('#board > .col')].filter(shown).map((c) => Math.round(c.getBoundingClientRect().top))).size;
  return JSON.stringify({
    vw: innerWidth, vh: innerHeight, minFont: +min.toFixed(1), bigFont: +max.toFixed(1),
    smallN: small.length, small: [...new Set(small)].slice(0, 6),
    cols: cols.length, colW: cols.length ? [Math.min(...cols), Math.max(...cols)] : [], rows,
  });
})()
