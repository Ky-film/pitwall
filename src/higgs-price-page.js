/**
 * src/higgs-price-page.js — Higgsfield '만들기' 화면 안에서 도는 글(허브의 숨은 창이 그대로 넣어 돌림 — src/higgs-prices.js)
 *
 * 하는 일: 모델을 하나씩 고르고, 화질마다 '생성하기 ✦ N'의 N(드는 크레딧)을 읽는다. 길이 막대가 있으면 한 칸(1초) 늘린 값도 읽어 초당 크레딧을 안다.
 *   생성 단추는 절대 누르지 않는다(크레딧을 쓰지 않음). 고르는 것은 화면의 단추·메뉴·막대를 사람처럼 누르는 것뿐.
 * 영상 만들기 · 이미지 만들기 두 화면에서 같은 글이 돎(12-15 20:58) — 이미지는 길이가 없고 값이 '생성하기 1.25 0.5'처럼 둘이면 뒤 숫자(지금 값).
 * 화면에서 믿는 것(12-15에 본 모양): 단추의 aria-label '모델'·'길이'·'품질', 모델 고르기 창의 줄 = <button>(첫 글 = 모델 이름, 화질 글 '1080p'·'4K'가 든 줄만),
 *   길이 = role=slider(화살표 키로 1초씩), 품질 = role=menu 안의 글, 비용 = '생성하기'가 든 단추의 숫자.
 * 결과: window.__aihubPrices = { running, done, err, at, models: [{ name, spec, q0, d0, base, q: [{ q, d, c, d1, c1 }], dur: {min,max}|null }], skipped: [이름…] }
 *   q[].c = 그 화질·길이 d(초)일 때 크레딧, c1 = 길이 d1일 때. 길이가 없는 모델(편집·이미지)은 d·d1·c1 없이 c만.
 * 인자: window.__aihubPricesOpt = { max: 읽을 모델 수(시험용), only: [이름…] }
 *
 * 조심할 것: 모듈이 아니다 — 파일 글을 통째로 화면 안에 넣어 돌린다(src/higgs-prices.js). require · module.exports를 쓰지 않는다.
 */
(() => {
  const P = (window.__aihubPrices = window.__aihubPrices || {});
  if (P.running) return 'running';
  Object.assign(P, { running: true, done: false, err: null, at: Date.now(), models: [], skipped: [], step: '' });
  const opt = window.__aihubPricesOpt || {};
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const txt = (e) => (e ? e.innerText.replace(/\s+/g, ' ').trim() : '');
  const btn = (label) => [...document.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') || '') === label);
  /** 모델 단추 후보 — 영상 화면은 이름표(aria-label) '모델' 하나. 이미지 화면은 이름표가 없고 모델마다 줄 모양이 달라(옵션 단추가 끼어듦),
   *   문서 차례로 '종횡비'(없으면 '품질') 단추 앞의 글 단추 몇 개를 후보로 두고, 눌러서 '검색' 칸이 든 창이 뜨는 것을 모델 단추로 봄(openPicker) */
  const modelBtns = () => {
    const b = btn('모델') || btn('Model');
    if (b) return [b];
    const all = [...document.querySelectorAll('button')];
    const at = all.indexOf(btn('종횡비') || btn('Aspect ratio') || btn('품질') || btn('Quality'));
    const out = [];
    for (let i = at - 1; i >= 0 && i >= at - 6; i--) if (!all[i].getAttribute('aria-label') && txt(all[i]).length > 3) out.push(all[i]);
    return out;
  };
  const IMAGE = /\/image/.test(location.pathname);   // 이미지 만들기 화면인가(모델 줄에 화질·길이 글이 없음)
  const genBtn = () => [...document.querySelectorAll('button')].find((b) => /생성하기|Generate/i.test(b.innerText));
  /** 지금 드는 크레딧(숫자). 숫자가 없으면(무료 생성 등) null */
  const cost = () => { const b = genBtn(); const m = b && /([\d][\d,.]*)\s*$/.exec(txt(b)); return m ? Number(m[1].replace(/,/g, '')) : null; };
  /** 값이 자리 잡을 때까지 기다린 크레딧 — 옵션을 바꾸면 숫자가 잠깐 비었다가 뜸(같은 값이 두 번 이어 읽히면 그 값, 2.5초까지) */
  const costW = async () => { let last; for (let i = 0; i < 16; i++) { const c = cost(); if (c !== null && c === last) return c; last = c; await sleep(160); } return cost(); };
  const press = (el) => { for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) el.dispatchEvent(
    new (t.startsWith('pointer') ? PointerEvent : MouseEvent)(t, { bubbles: true, cancelable: true, view: window, button: 0, pointerType: 'mouse' })); };
  const key = (el, k) => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key: k, code: k, bubbles: true, cancelable: true }));
    el.dispatchEvent(new KeyboardEvent('keyup', { key: k, code: k, bubbles: true }));
  };
  const esc = async () => {
    for (const t of [document.activeElement || document.body, document]) t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
    await sleep(250);
  };
  const leaves = (m) => [...m.querySelectorAll('*')].filter((e) => e.children.length === 0 && e.textContent.trim());
  const popup = () => [...document.querySelectorAll('[role=menu],[role=dialog],[role=listbox]')].pop() || null;
  const QRE = /^(\d{3,4}p|\dK)$/i;

  /** 모델 고르기 창을 열어 줄(단추)들을 돌려줌 — 후보를 차례로 눌러 '검색' 칸과 줄이 든 창이 뜨는 것 */
  async function openPicker() {
    for (const b of modelBtns()) {
      press(b); await sleep(800);
      const inp = document.querySelector('input[placeholder*="검색"], input[placeholder*="Search"]');
      let box = inp;
      for (let i = 0; i < 6 && box; i++) { box = box.parentElement; if (box && box.innerText.length > 300) break; }
      const rows = box ? [...box.querySelectorAll('button')].filter((e) => txt(e).length > 3) : [];
      if (rows.length > 3) return rows;
      await esc();
    }
    return null;
  }
  const rowName = (row) => { const l = leaves(row)[0]; return l ? l.textContent.trim() : ''; };
  const rowSpec = (row) => leaves(row).map((e) => e.textContent.trim()).filter((t) => /^\d{3,4}p(-\d{3,4}p)?$|^\dK$|^\d+s-\d+s$/.test(t)).join(' ');

  /** 화질 고르기 — 고른 뒤 단추 글이 그 화질이 될 때까지 기다려 확인(1.5초). 안 되면 한 번 더 */
  async function pickQuality(q) {
    const qb = () => btn('품질') || btn('Quality');
    if (!qb()) return false;
    for (let attempt = 0; attempt < 2; attempt++) {
      if (txt(qb()) === q) return true;
      press(qb()); await sleep(500);
      const m = popup(); const e = m && leaves(m).find((x) => x.textContent.trim() === q);
      if (!e) { await esc(); continue; }
      press(e);
      for (let i = 0; i < 10 && txt(qb()) !== q; i++) await sleep(150);
      await esc();
    }
    return txt(qb()) === q;
  }
  async function qualities() {
    const b = btn('품질') || btn('Quality');
    if (!b) return [];
    press(b); await sleep(450);
    const m = popup(); const out = m ? [...new Set(leaves(m).map((x) => x.textContent.trim()).filter((t) => QRE.test(t)))] : [];
    await esc();
    return out;
  }
  /** 길이 막대를 열어 fn(막대)을 돌림. 막대가 없으면 null */
  async function withSlider(fn) {
    const b = btn('길이') || btn('Duration');
    if (!b) return null;
    press(b); await sleep(450);
    const d = [...document.querySelectorAll('[role=dialog]')].pop(); const s = d && d.querySelector('[role=slider]');
    if (!s) { await esc(); return null; }
    s.focus();
    const r = await fn(s);
    await esc();
    return r;
  }
  const now = (s) => Number(s.getAttribute('aria-valuenow'));

  async function readModel(name, spec) {
    // q0·d0 = 이 모델을 골랐을 때의 기본 화질·길이, base = 그때 값
    const m = { name, spec, q0: txt(btn('품질') || btn('Quality')), d0: null, base: await costW(), q: [], dur: null };
    // 이 모델을 고른 때의 주소 속 model 값(예: ?model=happy-wan) — 허브의 '바로가기'가 이 모델의 만들기 화면을 여는 데 씀(12-16 00:19).
    //   이름의 낱말이 하나도 안 든 값은 버림(주소가 아직 앞 모델 것일 수 있음)
    try { const sl = new URLSearchParams(location.search).get('model') || ''; const ws = String(name).toLowerCase().match(/[a-z]{3,}|\d+/g) || [];
      if (sl && /^[a-z0-9._-]{2,60}$/i.test(sl) && ws.some((w) => sl.toLowerCase().includes(w))) m.slug = sl; } catch {}
    if (m.base === null) return m;   // 값이 안 뜨는 모델(무료 생성 횟수가 남은 모델 등)은 화질을 돌려 보지 않고 넘어감 — 시간 아낌
    const qs = await qualities();
    m.dur = await withSlider(async (s) => { m.d0 = now(s); return { min: Number(s.getAttribute('aria-valuemin')), max: Number(s.getAttribute('aria-valuemax')) }; });
    for (const q of (qs.length ? qs : [null])) {
      if (q && !(await pickQuality(q))) continue;
      const row = { q: q || txt(btn('품질') || btn('Quality')) || '' };
      const r = await withSlider(async (s) => {
        const d = now(s), c = await costW();
        const up = d < Number(s.getAttribute('aria-valuemax'));
        key(s, up ? 'ArrowRight' : 'ArrowLeft'); await sleep(250);
        const d1 = now(s), c1 = await costW();
        key(s, up ? 'ArrowLeft' : 'ArrowRight'); await sleep(300);   // 제자리로
        return { d, c, d1, c1 };
      });
      if (r) Object.assign(row, r); else row.c = await costW();
      m.q.push(row);
    }
    return m;
  }

  (async () => {
    try {
      let rows = await openPicker();
      if (!rows) throw new Error('모델 고르기 창을 못 찾음');
      const home = location.pathname;   // 줄을 눌렀더니 다른 화면으로 가면 돌아옴
      const list = [];
      for (const r of rows) {
        const n = rowName(r), sp = rowSpec(r);
        if (!n || list.some((x) => x.name === n)) continue;
        if ((sp || IMAGE) && !/콘테스트|contest|비디오 편집|video edit|^자동|^auto\b/i.test(txt(r))) list.push({ name: n, spec: sp }); else P.skipped.push(n);
      }
      await esc();
      const todo = list.filter((x) => !opt.only || opt.only.includes(x.name)).slice(0, opt.max || 999);
      P.total = todo.length;
      for (const it of todo) {
        P.step = it.name;
        rows = await openPicker();
        const row = rows && rows.find((r) => rowName(r) === it.name);
        if (!row) { await esc(); P.skipped.push(it.name); continue; }
        press(row); await sleep(1100); await esc();
        if (location.pathname !== home) { P.skipped.push(it.name); history.back(); await sleep(2500); continue; }   // 다른 화면으로 간 줄(편집 모델 등)
        if (!genBtn()) { P.skipped.push(it.name); continue; }
        const m = await readModel(it.name, it.spec);
        if (m.q.some((x) => x.c != null)) P.models.push(m); else P.skipped.push(it.name);   // 값이 하나도 안 뜬 모델(무료 생성 등)
      }
      P.kind = IMAGE ? 'image' : 'video';
    } catch (e) { P.err = String(e && e.message || e); }
    P.running = false; P.done = true; P.ms = Date.now() - P.at; P.step = '';
  })();
  return 'started';
})();
