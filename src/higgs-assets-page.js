/**
 * src/higgs-assets-page.js — Higgsfield '에셋' 화면(/asset/all) 안에서 도는 글(허브의 숨은 창이 넣어 돌림 — src/services/higgsfield.js refreshHiggsGens)
 *
 * 상세(12-15 22:46 화면: 이미지 줄이 '이미지 / 이미지'로만 뜸 — 주소로 상세를 따로 여는 길이 허브의 숨은 창에서는 안 읽혔음):
 *   window.__aihubNeed = [에셋 id…]에 든 카드를 이 화면에서 눌러 뜨는 창(role=dialog)의 글 줄을 읽고 Esc로 닫음. 크롬에서 카드 하나에 0.5~1.7초(22:46 확인).
 *   → details: { '<id>': [글 줄…] }. 처음 둘이 연달아 안 열리면 그만둠(detailErr) — 한없이 기다리지 않게.
 * 돌려주는 것(JSON 글): { done, cards: [{ id, kind('image'|'video'|…), status, job, at?(만든 시각, 밀리초), thumb?(data: 주소 — 56px 네모 JPEG) }] }
 *   카드는 화면에 뜬 차례(새것 먼저) 앞 24개. 카드가 아직 안 떴으면 { done: false }.
 * 화면에서 믿는 것(12-15에 본 모양): 카드 = [data-asset-id] · data-asset-status · data-job-status · data-tour-asset-kind, 카드 안 <img>.
 *   날짜 묶음 머리('4월 5, 2026')는 카드와 문서 차례가 맞지 않아(벽돌 쌓기 배치) 쓰지 않음.
 *   만든 시각: 그림 주소 안의 파일 이름 'hf_20261215_125312_…'(세계 표준시)에서 읽음 — 주소는 밖으로 내보내지 않고 시각만(12-15 21:5x 확인).
 *   만드는 중인 것은 이 화면에 안 보임(21:53 영상 하나로 두 번 확인) → 만드는 중은 만들기 화면에서(src/higgs-gen-page.js).
 * 썸네일: 그림을 이 화면 안에서 받아(fetch) 작게 줄여 data: 주소로 만듦 — 허브 화면은 바깥 그림을 못 띄우게 막아 둠(CSP 'self' data:).
 *   이미 가진 것은 다시 만들지 않게 window.__aihubSkip = [에셋 id…]를 미리 넣어 줌. 한 번에 화면의 24개 전부(12-15 22:44 — 12개씩 나눠 5분 뒤에 이어 읽던 것을 한 번에. 하나에 0.1초쯤).
 *
 * 조심할 것: 모듈이 아니다 — 파일 글을 통째로 화면 안에 넣어 돌리고, 마지막 식의 값(JSON 글)이 결과. require · module.exports를 쓰지 않는다.
 */
(async () => {
  const W = window;
  // 이 화면의 영상은 멈춰 둠 — 숨은 창에서 커뮤니티 영상 여러 개가 돌면 컴퓨터가 무거워짐(12-15 22:59). 읽는 값(주소 속 시각)은 그대로 남음
  for (const v of document.querySelectorAll('video')) { try { v.autoplay = false; v.pause(); } catch (e) { /* 그대로 */ } }
  if (W.__aihubAssets && W.__aihubAssets.done) return JSON.stringify(W.__aihubAssets);
  const cards = [...document.querySelectorAll('[data-asset-id]')];
  if (!cards.length || W.__aihubBusy) return JSON.stringify({ done: false });
  W.__aihubBusy = true;
  const skip = new Set(W.__aihubSkip || []);
  const SIZE = 56;
  const thumbOf = async (src) => {
    const bm = await createImageBitmap(await (await fetch(src)).blob());
    const side = Math.min(bm.width, bm.height), cv = document.createElement('canvas');
    cv.width = cv.height = SIZE;
    cv.getContext('2d').drawImage(bm, (bm.width - side) / 2, (bm.height - side) / 2, side, side, 0, 0, SIZE, SIZE);   // 가운데를 네모로 잘라 줄임
    return cv.toDataURL('image/jpeg', 0.72);
  };
  const out = [];
  let made = 0;
  for (const c of cards.slice(0, 24)) {
    const o = { id: c.dataset.assetId || '', kind: c.dataset.tourAssetKind || '', status: c.dataset.assetStatus || '', job: c.dataset.jobStatus || '' };
    const img = c.querySelector('img');
    const m = img && /hf_(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})/.exec(img.src || '');
    if (m) o.at = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
    if (o.id && img && img.src && !skip.has(o.id) && made < 24) {
      try { o.thumb = await thumbOf(img.src); made++; } catch (e) { o.thumbErr = String((e && e.message) || e).slice(0, 40); }
    }
    if (o.id) out.push(o);
  }
  // 상세 창 글 — 카드를 눌러 열고, 읽고, 닫음(이 화면 안에서만 — 다른 곳으로 가지 않음)
  const need = new Set(W.__aihubNeed || []);
  const details = {};
  let detailErr = '';
  const tried = [];
  if (need.size) {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    // 상세 창 = '세부 정보'(Details) 줄이 따로 있는 창. 12-16부터 Higgsfield가 '이제 날짜와 프롬프트로 검색할 수 있어요' 안내 창(role=dialog)을 띄우는데,
    //   전에는 '프롬프트'가 든 창을 찾아서 이 안내 창을 상세 창으로 알았고 → Esc로 안 닫혀 '상세 창이 닫히지 않음'으로 멈춤(12-19)
    const dlg = () => [...document.querySelectorAll('[role=dialog]')].find((x) => /^\s*(세부 정보|Details?)\s*$/im.test(x.innerText || '') && /^\s*(프롬프트|Prompt)\s*$/im.test(x.innerText || ''));
    const esc = () => { for (const t of [document, document.activeElement || document.body]) t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })); };
    let miss = 0, got = 0;
    for (const c of cards.slice(0, 24)) {
      const id = c.dataset.assetId;
      if (!need.has(id)) continue;
      (c.querySelector('img') || c).click();
      let d = null;
      for (let i = 0; i < 30 && !d; i++) { await sleep(150); d = dlg(); }
      tried.push(id);   // 눌러 본 것만 '해 봄'으로 셈 — 중간에 그만두면 못 눌러 본 것은 다음에 다시(전에는 한 번 멈추면 남은 것이 모두 실패로 셈)
      if (!d) { miss++; if (miss >= 2 && !got) { detailErr = '상세 창이 열리지 않음'; break; } continue; }
      details[id] = d.innerText.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 60).map((x) => x.slice(0, 2000));
      got++;
      esc();
      let gone = false;
      for (let i = 0; i < 14 && !gone; i++) { await sleep(150); gone = !dlg(); }
      if (!gone) { history.back(); for (let i = 0; i < 14 && !gone; i++) { await sleep(150); gone = !dlg(); } }
      if (!gone) { detailErr = '상세 창이 닫히지 않음'; break; }
    }
  }
  W.__aihubAssets = { done: true, cards: out, details, tried, ...(detailErr ? { detailErr } : {}) };
  W.__aihubBusy = false;
  return JSON.stringify(W.__aihubAssets);
})()
