/* test/perf-probe.js — 성능 재기용 화면 도구(12-16 w_성능). test/perf.sh가 한 줄로 이어 붙여 hjs로 허브 화면에 넣는다.
   한 줄로 이어지므로 줄 주석(//)을 쓰지 않는다. 앱 코드는 바꾸지 않고, 전역 함수(render · toggleSettings …)를 바깥에서 부른다.
   __P.mark(이름)      perf-main.js가 그때의 Chromium 성능 수치와 프로세스 표를 찍게 함
   __P.reads(true/false) 레이아웃을 읽는 속성(offsetHeight 등)·getBoundingClientRect·getComputedStyle 부르기를 세고, 오래 걸린(=그 자리에서 레이아웃을 다시 한) 것을 부른 곳별로 모음
   __P.bench(n, all)   상태가 한 번 올 때처럼 render(state)를 n번 — 매번 계정 하나의 % 를 바꾼 새 상태로(all = true면 % 가 있는 모든 계정을 바꿈). 동기 시간 · 다음 두 틀까지의 시간 · 새로 지은 노드 수
   __P.fps(일, ms)     일을 시작하고 ms 동안 rAF 간격을 잼 — 25ms 넘는 틀 수(떨어진 틀) · 가장 긴 틀 · 평균 */
(() => {
  if (window.__P) return 'probe ready';
  const P = window.__P = { on: false, n: 0, slow: 0, ms: 0, by: {} };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const raf = () => new Promise((r) => requestAnimationFrame(() => r(performance.now())));
  const where = () => { const l = (new Error().stack.split('\n')[4] || '').trim(); const m = /at (\S+) \(.*\/([^/]+):(\d+):\d+\)/.exec(l) || /at .*\/([^/]+):(\d+):\d+/.exec(l); return m ? (m.length === 4 ? `${m[1]} ${m[2]}:${m[3]}` : `${m[1]}:${m[2]}`) : l.slice(0, 60); };
  const count = (dt) => { P.n++; P.ms += dt; if (dt > 0.04) { P.slow++; const k = where(); P.by[k] = (P.by[k] || 0) + 1; } };
  const wrapGet = (proto, name) => { const d = Object.getOwnPropertyDescriptor(proto, name); if (!d || !d.get) return; Object.defineProperty(proto, name, { configurable: true, enumerable: d.enumerable, get() { if (!P.on) return d.get.call(this); const t = performance.now(); const r = d.get.call(this); count(performance.now() - t); return r; } }); };
  for (const k of ['offsetHeight', 'offsetWidth', 'offsetTop', 'offsetLeft']) wrapGet(HTMLElement.prototype, k);
  for (const k of ['clientHeight', 'clientWidth', 'scrollHeight', 'scrollWidth']) wrapGet(Element.prototype, k);
  const gbr = Element.prototype.getBoundingClientRect;
  Element.prototype.getBoundingClientRect = function () { if (!P.on) return gbr.call(this); const t = performance.now(); const r = gbr.call(this); count(performance.now() - t); return r; };
  const gcs = window.getComputedStyle;
  window.getComputedStyle = function (e, p) { const s = gcs.call(window, e, p); if (!P.on) return s; return new Proxy(s, { get(o, k) { const t = performance.now(); const v = o[k]; if (typeof v === 'function') return v.bind(o); count(performance.now() - t); return v; } }); };
  P.reads = (on) => { if (on) { P.n = 0; P.slow = 0; P.ms = 0; P.by = {}; } P.on = !!on; return { reads: P.n, forced: P.slow, ms: Math.round(P.ms * 10) / 10, top: Object.entries(P.by).sort((a, b) => b[1] - a[1]).slice(0, 8) }; };
  P.mark = async (label) => { console.log('__PERF__' + label); await sleep(150); return label; };
  const med = (a) => { const s = [...a].sort((x, y) => x - y); return Math.round(s[Math.floor(s.length / 2)] * 10) / 10; };
  const avg = (a) => Math.round(a.reduce((x, y) => x + y, 0) / a.length * 10) / 10;
  P.bench = async (n = 20, all = false) => {
    const board = document.querySelector('#board');
    let added = 0;
    const mo = new MutationObserver((list) => { for (const r of list) for (const x of r.addedNodes) if (x.nodeType === 1) added += 1 + x.querySelectorAll('*').length; });
    mo.observe(board, { childList: true, subtree: true });
    const sync = [], full = [], nodes = [];
    await raf(); await raf();
    for (let i = 0; i < n; i++) {
      const s = JSON.parse(JSON.stringify(state));
      const can = s.accounts.filter((x) => x.usage && x.usage.session && typeof x.usage.session.percent === 'number');
      for (const a of all ? can : [can[i % 3]]) if (a) a.usage.session.percent = (a.usage.session.percent + 1 + i) % 100;
      s.lastPollAt = Date.now();
      added = 0;
      const t = performance.now();
      render(s);
      const t1 = performance.now();
      await raf(); await raf();
      const t2 = performance.now();
      mo.takeRecords().forEach((r) => r.addedNodes.forEach((x) => { if (x.nodeType === 1) added += 1 + x.querySelectorAll('*').length; }));
      sync.push(t1 - t); full.push(t2 - t); nodes.push(added);
      await sleep(30);
    }
    mo.disconnect();
    return { n, syncMed: med(sync), syncAvg: avg(sync), toIdleMed: med(full), nodesMed: med(nodes), boardNodes: board.querySelectorAll('*').length, cols: board.querySelectorAll(':scope > .col').length };
  };
  P.fps = async (fn, ms = 1200) => {
    let added = 0;
    const mo = new MutationObserver((list) => { for (const r of list) for (const x of r.addedNodes) if (x.nodeType === 1) added += 1 + x.querySelectorAll('*').length; });
    mo.observe(document.querySelector('#board'), { childList: true, subtree: true });
    const gaps = []; let last = await raf(); let stop = false;
    const loop = (t) => { gaps.push(t - last); last = t; if (!stop) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    const t0 = performance.now();
    try { await fn(); } catch (e) { return 'err ' + e.message; }
    const tFn = performance.now() - t0;
    await sleep(ms); stop = true; await raf(); mo.disconnect();
    return { nodes: added, frames: gaps.length, long25: gaps.filter((g) => g > 25).length, long50: gaps.filter((g) => g > 50).length, maxMs: Math.round(Math.max(...gaps)), avgMs: avg(gaps), fnMs: Math.round(tFn * 10) / 10 };
  };
  /* __P.split(n): render(state)를 n번 돌리며 함수마다 걸린 시간(ms/번)과 부른 횟수(번/번)를 잼 — 다음 틀들(rAF)에서 도는 것까지.
     전역 함수(function 선언)를 잠깐 감싸서 재고, 끝나면 되돌린다. 감싼 함수 안에서 부른 함수의 시간은 바깥 함수에도 들어감(겹쳐 셈). */
  P.split = async (n = 10) => {
    const names = ['render', 'applyThemeFromSettings', 'renderBar', 'renderSettings', 'renderOnboard', 'renderBoard', 'column', 'updateGrid', 'equalizeSlots', 'packBoard', 'watchLists', 'fitList', 'fitBoardHeight', 'fitBoardHeightCore', 'fitZoomToHeight', 'limitOpenCols', 'trimOpts', 'sendNaturalSize', 'fitWindowHeight', 'renderSideList', 'refreshRoomRail'];
    const orig = {}, acc = {};
    for (const k of names) { if (typeof window[k] !== 'function') continue; orig[k] = window[k]; acc[k] = { ms: 0, n: 0 }; window[k] = function (...a) { const t = performance.now(); try { return orig[k].apply(this, a); } finally { acc[k].ms += performance.now() - t; acc[k].n++; } }; }
    await raf(); await raf();
    for (let i = 0; i < n; i++) {
      const s = JSON.parse(JSON.stringify(state));
      const a = s.accounts.filter((x) => x.usage && x.usage.session && typeof x.usage.session.percent === 'number')[i % 3];
      if (a) a.usage.session.percent = (a.usage.session.percent + 1 + i) % 100;
      s.lastPollAt = Date.now();
      window.render(s);
      await raf(); await raf(); await raf(); await sleep(40);
    }
    for (const k of Object.keys(orig)) window[k] = orig[k];
    const out = {};
    for (const [k, v] of Object.entries(acc)) if (v.n) out[k] = [Math.round(v.ms / n * 100) / 100, Math.round(v.n / n * 10) / 10];
    return out;
  };
  /* __P.geomFull(): 고치기 전·후 화면이 같은지 견줄 값 — 칸 자리·크기, 칸 안 자리(data-slot)마다 높이·min-height, 세션 목록마다 보이는 줄 수·더보기 글, 판 클래스·배율·높이 */
  P.geomFull = () => {
    const r4 = (e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left * 10) / 10, Math.round(r.top * 10) / 10, Math.round(r.width * 10) / 10, Math.round(r.height * 10) / 10]; };
    const b = document.querySelector('#board');
    return JSON.stringify({ win: [innerWidth, innerHeight], board: { cls: [...b.classList].sort().join(' '), h: b.style.height, zoom: b.style.getPropertyValue('--col-zoom'), tz: b.style.getPropertyValue('--txt-zoom'), n: b.style.getPropertyValue('--n'), rect: r4(b), bw: document.documentElement.style.getPropertyValue('--board-w'), bm: document.querySelector('#hub-scroll').style.getPropertyValue('--board-max') },
      cols: [...b.querySelectorAll(':scope > .col')].map((c) => ({ id: c.dataset.id, cls: [...c.classList].sort().join(' '), rect: r4(c), gc: c.style.gridColumn, gr: c.style.gridRow, mt: c.style.marginTop, h: c.style.height,
        slots: [...c.querySelectorAll('[data-slot]')].map((x) => [x.dataset.slot, x.offsetHeight, x.style.minHeight, x.classList.contains('folded') ? 'f' : '']),
        lists: [...c.querySelectorAll('.sess-list')].map((l) => [l.children.length, l.querySelectorAll(':scope > .cut').length, l.dataset.grow || '', l.clientHeight, l.nextElementSibling && l.nextElementSibling.classList.contains('more-btn') ? (l.nextElementSibling.hidden ? 'hidden' : l.nextElementSibling.textContent) : '-']),
        cut: c.querySelectorAll('.cut-opt').length, text: c.innerText.length })) });
  };
  /* __P.reuseCheck(): '바뀐 칸만 새로 짓기'(app.js patchBoard)가 낡은 칸을 남기지 않았는지 — 지금 상태로 칸을 처음부터 새로 지어(column) 판에 있는 칸과 견줌.
     배치가 그린 뒤에 붙이는 것(칸 자리 · 여백 · 자리 높이 · 잘린 줄 표시 · 더보기 글 · 도는 원의 시작 시각)은 빼고 견준다. 다른 칸의 id와 처음 다른 곳을 돌려줌(모두 같으면 빈 목록) */
  P.reuseCheck = () => {
    const norm = (col) => {
      const c = col.cloneNode(true);
      for (const k of ['grid-column', 'grid-row', 'margin-top', 'height', 'align-self']) c.style.removeProperty(k);
      c.classList.remove('wide', 'packed'); delete c.dataset.fixedH;
      for (const x of c.querySelectorAll('[data-slot]')) x.style.removeProperty('min-height');
      for (const x of c.querySelectorAll('.cut')) x.classList.remove('cut');
      for (const x of c.querySelectorAll('.cut-opt')) x.classList.remove('cut-opt');
      for (const x of c.querySelectorAll('.sess-list')) delete x.dataset.grow;
      for (const x of c.querySelectorAll('.more-btn:not(.fold-btn)')) { x.hidden = false; x.textContent = ''; }
      for (const x of c.querySelectorAll('.spin')) x.removeAttribute('style');
      for (const x of [c, ...c.querySelectorAll('[style=""], [class=""]')]) { if (x.getAttribute('style') === '') x.removeAttribute('style'); if (x.getAttribute('class') === '') x.removeAttribute('class'); }
      return c.outerHTML;
    };
    const bad = [];
    const cols = [...document.querySelectorAll('#board > .col')];
    const shown = state.accounts.filter((a) => !a.hidden);
    if (cols.length !== shown.length) return ['칸 수 다름 ' + cols.length + ' / ' + shown.length];
    shown.forEach((a, i) => {
      if (cols[i].dataset.id !== a.id) { bad.push(a.id + ': 차례 다름(' + cols[i].dataset.id + ')'); return; }
      const have = norm(cols[i]), want = norm(column(a));
      if (have !== want) { let k = 0; while (k < have.length && have[k] === want[k]) k++; bad.push(a.id + ' @' + k + ' 있는 것[' + have.slice(Math.max(0, k - 40), k + 60) + '] 새로 지은 것[' + want.slice(Math.max(0, k - 40), k + 60) + ']'); }
    });
    return bad;
  };
  /* __P.ipc(n): main에 상태를 n번 물어(api.getState) 한 번에 걸리는 시간(가운데 값 ms)과 상태의 크기(JSON 글자 수) — 상태를 만들어 화면으로 넘기는 값 */
  P.ipc = async (n = 20) => { const t = []; let size = 0; for (let i = 0; i < n; i++) { const a = performance.now(); const s = await api.getState(); t.push(performance.now() - a); size = JSON.stringify(s).length; } return { ipcMed: med(t), stateChars: size }; };
  P.geom = () => JSON.stringify([...document.querySelectorAll('#board > .col')].map((c) => { const r = c.getBoundingClientRect(); return [c.dataset.id, Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; }));
  return 'probe ready';
})()
