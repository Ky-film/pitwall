// 넘침 검사 (12-12 06:25)
//   미리보기 화면(test/preview-main.js)에 PREVIEW_JS로 넣어 돌림 — test/ui-check.sh가 테마·밝기·창 폭·설정 갈래마다 돌림.
//   찾는 것: ① 칸(잘리는 조상) 밖으로 가로로 나간 것 ② 글이 잘렸는데 말줄임표(…)가 없는 것 ③ 창 밖으로 나간 것
//           ④ 말줄임표로 줄었는데 40px도 안 남은 것(이름이 두세 글자만)
//   빼는 것: 안 보이는 것 · 스크롤 칸 안 · 말줄임표로 줄이는 조상 안 · 세로로만 잘린 줄(세션 '더보기')
(() => {
  const vw = document.documentElement.clientWidth;
  const out = [];
  const nm = (e) => e.id ? `#${e.id}` : `${e.tagName.toLowerCase()}${typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : ''}`;
  const shown = (e) => {
    const r = e.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    for (let p = e; p; p = p.parentElement) {
      const c = getComputedStyle(p);
      if (c.display === 'none' || c.visibility === 'hidden' || Number(c.opacity) === 0) return false;
    }
    return true;
  };
  for (const root of document.querySelectorAll('#bar, #board, #settings-wrap.open #settings')) {
    for (const e of root.querySelectorAll('*')) {
      if (e.closest('.sess.cut, .cut')) continue;
      if (!shown(e)) continue;
      const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
      let clip = null, inEll = false, inScroll = false;
      for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
        const c = getComputedStyle(p);
        if (c.textOverflow === 'ellipsis') inEll = true;
        if (/(auto|scroll)/.test(c.overflowX)) { inScroll = true; break; }
        if (!clip && /(hidden|clip)/.test(c.overflowX)) clip = p;
      }
      if (inScroll) continue;
      // ② 글이 잘렸는데 …가 없음(글만 든 것)
      if (!e.children.length && e.textContent.trim() && cs.overflowX !== 'visible' && cs.textOverflow !== 'ellipsis' && e.scrollWidth > e.clientWidth + 1 && !inEll)
        out.push(`잘림(… 없음) ${nm(e)} "${e.textContent.trim().slice(0, 16)}"`);
      // ④ 말줄임표로 줄었는데 너무 좁음(이름이 두세 글자만 보임 — 06:29 세션 이름)
      if (cs.textOverflow === 'ellipsis' && e.textContent.trim().length > 3 && e.scrollWidth > e.clientWidth + 1 && e.clientWidth < 40)
        out.push(`너무 좁음 ${Math.round(e.clientWidth)}px ${nm(e)} "${e.textContent.trim().slice(0, 12)}"`);
      // ① 잘리는 조상 밖으로
      if (clip && !inEll) {
        const a = clip.getBoundingClientRect();
        const over = Math.max(r.right - a.right, a.left - r.left);
        if (over > 1.5) out.push(`칸 밖 ${Math.round(over)}px ${nm(e)} ⊂ ${nm(clip)}${e.textContent.trim() ? ` "${e.textContent.trim().slice(0, 12)}"` : ''}`);
      }
      // ③ 창 밖
      if (r.right > vw + 1.5) out.push(`창 밖 ${Math.round(r.right - vw)}px ${nm(e)}`);
    }
  }
  const uniq = [...new Set(out)];
  return JSON.stringify({ n: uniq.length, items: uniq.slice(0, 30) });
})()
