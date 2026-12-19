/**
 * src/higgs-gen-page.js — Higgsfield 만들기 화면(/ai/video · /ai/image) 안에서 도는 글(허브의 숨은 창이 넣어 돌림 — src/services/higgsfield.js refreshHiggsGens)
 *
 * 돌려주는 것(JSON 글): { done, rows: [{ id, job, at?, model?, prompt?, meta? }], free?: [{ name, n }] }
 *   영상 화면: '내 생성' 탭을 눌러 뜬 줄 — 만드는 중인 것도 여기 보임(job 'in_progress', 끝나면 'completed'. 12-15 21:53 직접 봄).
 *     줄 옆 글: 모델 이름 · 프롬프트(여러 줄) · '480p' · '2.0s' · '16:9' · 날짜 · '다시 실행'.
 *   이미지 화면: 탭 없이 카드만(모델·프롬프트 글 없음). 만드는 중인 카드도 job 'in_progress'(12-15 22:10 직접 봄 — 10초쯤 뒤 'completed').
 *   free: window.__aihubOpt = { free: true }를 미리 넣었을 때만 — 모델 고르기 창을 열어 줄의 '무료 생성 N회'를 읽고 닫음(아무것도 고르지 않음).
 *     줄 글 예: 'Higgsfield Soul 2.0 무료 생성 2,797회 …' · 'Nano Banana 3 신규 무료 생성 5회 …' · 'Seedream 5.0 lite 무제한 무료 생성 20회 …'. 못 찾으면 free 칸 없음(모름).
 * 이 글은 화면을 읽기만 함 — 생성 단추는 누르지 않음.
 *
 * 조심할 것: 모듈이 아니다 — 파일 글을 통째로 화면 안에 넣어 돌리고, 마지막 식의 값(JSON 글)이 결과. require · module.exports를 쓰지 않는다.
 */
(async () => {
  const W = window;
  // 이 화면의 영상은 멈춰 둠 — 숨은 창에서 커뮤니티 영상 여러 개가 돌면 컴퓨터가 무거워짐(12-15 22:59). 읽는 값(주소 속 시각)은 그대로 남음
  for (const v of document.querySelectorAll('video')) { try { v.autoplay = false; v.pause(); } catch (e) { /* 그대로 */ } }
  if (W.__aihubGen && W.__aihubGen.done) return JSON.stringify(W.__aihubGen);
  if (W.__aihubGenBusy) return JSON.stringify({ done: false });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const txt = (e) => (e ? (e.innerText || '').replace(/\s+/g, ' ').trim() : '');
  const VIDEO = /\/video/.test(location.pathname);
  if (!W.__aihubGenT) W.__aihubGenT = Date.now();
  const waited = Date.now() - W.__aihubGenT;

  if (VIDEO) {
    // '내 생성' 탭: 이름으로 찾고, 못 찾으면 '커뮤니티' 탭 바로 앞의 탭
    const tabs = [...document.querySelectorAll('[role=tab]')];
    const com = tabs.findIndex((e) => /커뮤니티|Community/i.test(e.innerText || ''));
    const my = tabs.find((e) => /^(내 생성|My (generations|creations))/i.test((e.innerText || '').trim())) || (com > 0 ? tabs[com - 1] : null);
    if (!my) return JSON.stringify({ done: false });
    if (my.getAttribute('aria-selected') !== 'true') { my.click(); W.__aihubGenT = Date.now(); return JSON.stringify({ done: false }); }
  }
  // 카드가 뜰 때까지(만든 것이 하나도 없으면 5초 기다리고 빈 목록으로)
  const cards = [...document.querySelectorAll('[data-asset-id]')];
  if (!cards.length && waited < 5000) return JSON.stringify({ done: false });
  W.__aihubGenBusy = true;

  const META = /^(\d{3,4}p|\d+(?:\.\d+)?\s*(?:s|초)|\d+(?:\.\d+)?k|\d+:\d+|오디오|Audio)$/i;
  const END = /^(다시 실행|다시 만들기|Rerun|Retry|Recreate)$|^\d{1,2}월 \d{1,2}, \d{4}$|^[A-Z][a-z]{2,8}\.? \d{1,2}, \d{4}$/i;   // 버튼 글 · 날짜 줄('12월 15, 2026')
  const rows = new Map();
  for (const c of cards) {
    const id = c.dataset.assetId;
    if (!id) continue;
    const o = rows.get(id) || { id, job: c.dataset.jobStatus || c.dataset.assetStatus || '' };
    rows.set(id, o);
    const media = c.querySelector('video') || c.querySelector('img');
    const src = media ? (media.currentSrc || media.src || (media.querySelector && (media.querySelector('source') || {}).src) || '') : '';
    const m = /hf_(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})/.exec(src) || /hf_(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})/.exec((c.querySelector('img') || {}).src || '');
    if (m && !o.at) o.at = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
    if (!VIDEO || o.model) continue;
    // 줄(카드의 부모) 안에서 카드가 아닌 쪽 글 = 모델 · 프롬프트 · 조건
    const row = c.closest('[class*="group/card"]') || c.parentElement;
    if (!row || row.querySelectorAll('[data-asset-id]').length > 3) continue;
    const side = [...row.children].filter((ch) => !ch.hasAttribute('data-asset-id') && !ch.querySelector('[data-asset-id]'));
    const lines = side.map((e) => e.innerText || '').join('\n').split('\n').map((x) => x.trim()).filter(Boolean);
    if (lines.length < 2) continue;
    o.model = lines[0].slice(0, 40);
    let i = 1;
    const pr = [];
    for (; i < lines.length && !META.test(lines[i]) && !END.test(lines[i]); i++) pr.push(lines[i]);
    if (pr.length) o.prompt = pr.join('\n').slice(0, 2000);
    const meta = [];
    for (; i < lines.length && META.test(lines[i]); i++) meta.push(lines[i]);
    if (meta.length) o.meta = meta.slice(0, 4).join(' · ');
  }
  const out = { done: true, rows: [...rows.values()].slice(0, 30) };

  // 무료 생성 남은 횟수 — 모델 고르기 창의 줄 글에서(창을 열었다 닫기만 함)
  if (W.__aihubOpt && W.__aihubOpt.free) {
    try {
      const btn = (label) => [...document.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') || '') === label);
      const press = (el) => { for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) el.dispatchEvent(
        new (t.startsWith('pointer') ? PointerEvent : MouseEvent)(t, { bubbles: true, cancelable: true, view: window, button: 0, pointerType: 'mouse' })); };
      const esc = async () => {
        for (const t of [document.activeElement || document.body, document]) t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
        await sleep(250);
      };
      // 모델 단추: 영상 화면은 이름표 '모델', 이미지 화면은 '종횡비'(없으면 '품질') 앞의 글 단추 후보(src/higgs-price-page.js와 같은 방법)
      let cands = [btn('모델') || btn('Model')].filter(Boolean);
      if (!cands.length) {
        const all = [...document.querySelectorAll('button')];
        const at = all.indexOf(btn('종횡비') || btn('Aspect ratio') || btn('품질') || btn('Quality'));
        for (let i = at - 1; i >= 0 && i >= at - 6; i--) if (!all[i].getAttribute('aria-label') && txt(all[i]).length > 3) cands.push(all[i]);
      }
      const free = [];
      for (const b of cands) {
        press(b); await sleep(900);
        const inp = document.querySelector('input[placeholder*="검색"], input[placeholder*="Search"]');
        let box = inp;
        for (let i = 0; i < 6 && box; i++) { box = box.parentElement; if (box && box.innerText.length > 300) break; }
        const list = box ? [...box.querySelectorAll('button')].filter((e) => txt(e).length > 3) : [];
        // 모델 고르기 창인지: 줄이 여럿이고 '무료 생성'·'무제한' 글이 든 줄이 있을 때만(다른 고르기 창도 검색 칸이 있음 — 12-15 22:1x 이미지 화면에서 빈 목록으로 읽혔던 까닭)
        if (list.length > 3 && list.some((r) => /무료 생성|무제한|free gen|unlimited/i.test(txt(r)))) {
          for (const r of list) {
            const t = txt(r), m = /무료 생성\s*([\d,]+)\s*회|([\d,]+)\s*free gen/i.exec(t);
            const leaf = [...r.querySelectorAll('*')].find((e) => e.children.length === 0 && e.textContent.trim());
            const name = leaf ? leaf.textContent.trim().slice(0, 40) : '';
            if (m && name && !free.some((x) => x.name === name)) free.push({ name, n: Number((m[1] || m[2]).replace(/,/g, '')) });
          }
          out.free = free;
          await esc();
          break;
        }
        await esc();
      }
    } catch (e) { out.freeErr = String((e && e.message) || e).slice(0, 60); }
  }
  W.__aihubGen = out;
  W.__aihubGenBusy = false;
  return JSON.stringify(out);
})()
