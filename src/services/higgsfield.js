'use strict';
/**
 * src/services/higgsfield.js — Higgsfield 화면 읽기(숨은 창): 구독 화면(크레딧) · 사용 내역 · 생성물(만들기 · 에셋 화면).
 *
 * 누가 부르나: services/table.js(SERVICES.higgsfield.fetch = fetchHiggsfield) · src/poller.js(refreshHiggsGens — src/services.js 입구로).
 * 조심할 것: 화면을 읽기만 한다 — 생성 단추는 누르지 않는다(사용 내역 화면에서는 기간 단추만 누름).
 *   원본 보기에는 크레딧 줄만 남긴다(결제 수단 등 다른 글은 남기지 않음).
 *   화면 안에서 도는 글(higgs-gen-page.js · higgs-assets-page.js)은 한 칸 위(src/) 폴더에 있다.
 *   해석(정규식)은 higgsfield-parse.js, 읽어 둔 것 · 파일 · 세션 줄은 higgsfield-gens.js.
 *
 * ▣ 생성물 읽는 곳(12-15 크롬과 커넥터 시험 생성으로 확인):
 *     영상 만들기 화면 '내 생성' 탭 — 만드는 중(job 'in_progress')과 모델·프롬프트·조건. 3분마다, 만드는 중이면 부를 때마다
 *     에셋 화면 — 영상·이미지가 섞인 최근 차례 · 시작 시각 · 썸네일. 5분마다, 만드는 중이던 것이 끝났거나 못 읽은 상세가 남았으면 바로
 *     에셋 화면에서 카드를 눌러 뜨는 상세 창 — 프롬프트·모델·품질·크기(읽은 것은 파일에 남겨 다시 읽지 않음)
 *     모델 고르기 창(영상·이미지 화면) — '무료 생성 N회'. 1시간마다
 *   화면을 읽기만 함(생성 단추는 누르지 않음). 숨은 창을 여러 번 여는 일이라 사용량 읽기와 따로 돎(poller._pollHiggsGens).
 */
const { T } = require('../../renderer/i18n');   // 화면 글 언어(한국어 · 영어) — renderer/i18n.js
const { authError, readHiddenPage } = require('./hidden-page');
const { HIGGS_CREDITS_RE, parseHiggsfieldText, higgsRowOk, parseHiggsfieldUsage, higgsKindOf, higgsLedgerMerge, parseHiggsDetail } = require('./higgsfield-parse');
const { HIGGS_MAKING_RE, higgsGenOf, higgsDiskOf, higgsDiskSave, higgsNeedsDetail, higgsPending, higgsView } = require('./higgsfield-gens');

const HIGGSFIELD_SUB = 'https://higgsfield.ai/me/settings/subscription';
let higgsVisible = false;   // 투명한 보이는 창으로 읽혔으면 다음부터 그 길로
const HIGGSFIELD_USAGE = 'https://higgsfield.ai/me/settings/usage';
/**
 * 사용 내역 화면에서 뽑을 것(그 화면 안에서 돎) — 요약 칸 글과 표 줄(크레딧 · 기능 · 작업 · 날짜) · 지금 고른 기간 글(period)
 *   기간 고르기(12-15 23:52): 화면의 기간 단추(누르면 목록이 뜸 — 12-15 크롬에서 봄:
 *     오늘 · 최근 7일 · 지난달 · 최근 3개월 · 최근 6개월 · 최근 1년 · 전체 기간 · 커스텀)에서 window.__aihubPeriodIdx 번째를 누름.
 *     말이 달라도(영어 화면) 되게 글이 아니라 차례로 고름. 고르는 동안은 { wait: true }를 돌려줘 허브가 더 기다림.
 */
const HIGGS_USAGE_JS = `(async () => {
  const W = window, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const main = document.querySelector('main') || document.body;
  const pbtn = () => [...main.querySelectorAll('button[aria-haspopup="dialog"]')].find((b) => { const t = (b.innerText || '').trim(); return t && t.length < 16; });
  const want = W.__aihubPeriodIdx;
  if (Number.isInteger(want) && W.__aihubPeriodDone !== want) {
    if (!W.__aihubPeriodBusy && pbtn()) {
      W.__aihubPeriodBusy = true;
      (async () => {
        try {
          const b = pbtn();
          const press = (el) => { for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) el.dispatchEvent(
            new (t.startsWith('pointer') ? PointerEvent : MouseEvent)(t, { bubbles: true, cancelable: true, view: window, button: 0, pointerType: 'mouse' })); };
          press(b); await sleep(700);
          const pop = [...document.querySelectorAll('[role=dialog],[role=listbox],[role=menu]')].pop();
          const opts = pop ? [...pop.querySelectorAll('button')].filter((e) => (e.innerText || '').trim()) : [];
          const o = opts[want];
          if (o && (o.innerText || '').trim() !== (b.innerText || '').trim()) { press(o); await sleep(1800); }
          else {
            for (const t of [document, document.activeElement || document.body]) t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
            await sleep(300);
          }
        } catch (e) { /* 못 골라도 지금 기간으로 읽음 */ }
        W.__aihubPeriodDone = want; W.__aihubPeriodBusy = false;
      })();
    }
    return JSON.stringify({ wait: true, text: '', rows: [], ths: [] });
  }
  const rows = [...main.querySelectorAll('tbody tr')].slice(0, 60).map((tr) => [...tr.querySelectorAll('td')].map((td) => td.innerText.trim()));
  const pb = pbtn();
  return JSON.stringify({ text: (main.innerText || '').slice(0, 2000), rows, ths: [...main.querySelectorAll('th')].map((t) => t.innerText.trim()), period: pb ? (pb.innerText || '').trim() : '' });
})()`;
const higgsUsageAt = new Map();   // 계정 → { at, v } — 사용 내역은 10분마다만 다시 읽음(화면 하나 더 띄우는 일이라)
/**
 * 사용 내역 읽기 — 화면의 기간은 늘 '최근 3개월'(목록의 넷째)로 두고 표의 줄을 읽어, 읽은 줄을 파일에 쌓아 둠(_ledger).
 *   허브가 고르게 하는 기간(1·2·3·7·14일 · 한 달, 12-15 23:55)과 '최근 사용량'(몇 분~몇 시간)은 화면의 기간 목록에 없어서
 *   허브가 쌓아 둔 줄의 시각으로 직접 셈(renderer/cards.js). 표의 첫 쪽만 읽으므로, 많이 쓴 달은 허브가 켜져 있던 동안의 줄이 쌓여야 정확해짐.
 *   매 갱신마다 읽음(2분 반 안에 다시 부르면 앞 값) — '최근 3분' 같은 짧은 구간을 보려고.
 */
async function fetchHiggsfieldUsage(deps, account) {
  const c = higgsUsageAt.get(account.id);
  if (c && Date.now() - c.at < 150000) return c.v;
  // 다 뜬 것: 기간 고르기가 끝났고 · 요약이 보이고 · 숫자가 든 줄이 하나라도 있거나 '내역 없음' 글이 보일 때(빈 줄만 있으면 더 기다림)
  const ready = (tx) => {
    try {
      const j = JSON.parse(tx);
      return !j.wait && /사용한 크레딧|Credits used/i.test(j.text) && (j.rows.some((r) => higgsRowOk(r[0])) || /아직|No /i.test(j.text));
    } catch { return false; }
  };
  const { text } = await readHiddenPage(deps.BrowserWindow, account.partition, HIGGSFIELD_USAGE, ready, 25000, account,
    { readJs: `window.__aihubPeriodIdx = 3;\n${HIGGS_USAGE_JS}`, visible: higgsVisible });
  let v = null;
  try { const j = JSON.parse(text); if (!j.wait) v = parseHiggsfieldUsage(j); } catch { /* 못 읽음 — 크레딧은 그대로 보임 */ }
  if (v) {
    higgsUsageAt.set(account.id, { at: Date.now(), v });
    const disk = higgsDiskOf(account.id);
    if (higgsLedgerMerge(disk, v.history)) higgsDiskSave(account.id, new Set(Object.keys(disk)));
  }
  return v;
}
/** 계정 하나의 Higgsfield 크레딧 · 사용 내역 · 생성물 세션 줄. 로그인 화면으로 가면 AUTH 오류, 크레딧을 못 읽으면 원본을 단 오류 */
async function fetchHiggsfield(deps, account) {
  // 다 뜰 때까지(25초): 크레딧 글이 보이거나 · 로그인 화면으로 갔으면 끝
  //   무제한 모델 표는 크레딧 글보다 몇 초 늦게 뜸(12-15 22:10: 먼저 '모델 0개'로 읽혔다가 '모델 2개') → 0개로 보이면 6초까지 더 기다림
  let seenAt = 0;
  const ready = (tx, u) => {
    if (/\/(?:auth|sign-?in|login)/i.test(u || '')) return true;
    if (!HIGGS_CREDITS_RE.test(tx)) return false;
    if (!seenAt) seenAt = Date.now();
    return !/모델\s*0\s*개|\b0\s*models?\b/i.test(tx) || Date.now() - seenAt > 6000;
  };
  let { url, text, diag } = await readHiddenPage(deps.BrowserWindow, account.partition, HIGGSFIELD_SUB, ready, 25000, account, { visible: higgsVisible });
  // 화면 밖 창에서 글이 안 그려지면(OpenClaw에서 본 일) 투명한 보이는 창으로 한 번 더 — 되면 이번 실행 동안 그 길로
  if (!higgsVisible && !HIGGS_CREDITS_RE.test(text) && !ready(text, url)) {
    ({ url, text, diag } = await readHiddenPage(deps.BrowserWindow, account.partition, HIGGSFIELD_SUB, ready, 25000, account, { visible: true }));
    if (HIGGS_CREDITS_RE.test(text)) higgsVisible = true;
  }
  const page = String(url || '').replace(/[?#].*$/, '');
  if (/\/(?:auth|sign-?in|login)/i.test(page) || !/\/me\/settings/.test(page)) throw authError('Higgsfield');
  const r = parseHiggsfieldText(text);
  if (r.usage.session.state !== 'ok') {
    throw Object.assign(new Error(T('크레딧을 읽지 못함 ({0} · 원본 보기)', [page])), { raw: `[주소] ${page}\n[글 길이] ${text.length}\n${(diag || []).join('\n')}` });
  }
  // 사용 내역(최근 7일 요약 + 크레딧이 오간 줄) — 실패해도 크레딧은 보임. 줄은 세션 자리에(12-15 13:31)
  const u = await fetchHiggsfieldUsage(deps, account).catch(() => null);
  if (u) r.usage.week = u.week;
  // 크레딧 하나의 달러 값(12-15 23:52) = 사용 내역의 최근 7일 '총 비용' ÷ '사용한 크레딧'.
  //   최근 7일에 쓴 것이 없으면 못 구하므로, 마지막으로 구한 값을 파일에 남겨 씀(higgs-gens.json의 _rate)
  {
    const disk = higgsDiskOf(account.id);
    const cost = u && u.week.costText ? Number(String(u.week.costText).replace(/[^\d.]/g, '')) : NaN;
    if (u && u.week.credits > 0 && cost > 0) {
      const v = Math.round((cost / u.week.credits) * 10000) / 10000;
      if (!disk._rate || disk._rate.v !== v) { disk._rate = { v, at: Date.now() }; higgsDiskSave(account.id, new Set(Object.keys(disk))); }
    }
    if (disk._rate && disk._rate.v > 0) r.usage.creditUsd = disk._rate.v;
    // 쌓아 둔 내역 줄(시각 · 크레딧 · 무제한/무료 · 개수)을 화면에 — 기간별 사용 · 생성 수와 '최근 사용량'을 화면이 셈. 0 크레딧 줄(AI 호출)은 뺌
    r.usage.ledger = (disk._ledger || []).filter((x) => x.credits !== 0 || x.how).map((x) => ({
      at: x.at, c: x.credits, ...(x.how ? { how: x.how } : {}), use: !!x.how || (x.credits < 0 && /사용|^use/i.test(x.action || '')),
      n: x.n || 1, k: higgsKindOf(x.feature),
    }));
  }
  // 사용 내역 줄(모델 이름·크레딧·시각)도 함께 — 칸의 '만들 수 있는 횟수'와 값이 바뀌었는지 판단에 씀(src/higgs-prices.js)
  if (u) r.usage.hist = u.history.slice(0, 40).map((h) => ({ credits: h.credits, feature: h.feature, at: h.at, ...(h.how ? { how: h.how } : {}) }));
  // 무제한으로 만든 횟수: 구독 화면의 '총 무료 생성 수'는 두 장 만든 뒤에도 0이었음(12-15 22:11) → 사용 내역의 '무제한' 줄을 셈(최근 25줄 안)
  if (u && r.usage.unlimited) r.usage.unlimited.used = u.history.filter((h) => h.how === 'unlim').length;
  // 세션 자리 = 최근 생성물(만드는 중 포함 · 썸네일 · 프롬프트) + 그 밖의 크레딧 줄. 생성물은 따로 읽어 둔 것(refreshHiggsGens)을 씀
  const st = higgsGenOf(account.id);
  if (u) st.hist = u.history.slice(0, 20);
  st.limits = r.usage.limits || null;
  const v = higgsView(account.id);
  const sessions = u || v.sessions.length ? v.sessions : null;
  if (v.gen) r.usage.gen = v.gen;
  // 원본 보기에는 크레딧 줄만 남김(결제 수단 등 다른 글은 남기지 않음)
  return {
    ...r, orgName: '', sessions,
    raw: { page, credits: (HIGGS_CREDITS_RE.exec(text) || [''])[0], plan: r.plan, renew: r.usage.session.renew, week: u?.week || null, rows: u?.history?.length ?? null },
  };
}

// ── Higgsfield 생성물 읽기 — 읽은 것은 higgsfield-gens.js에 담음 ──
const HIGGS_ASSETS = 'https://higgsfield.ai/asset/all';
const HIGGS_VIDEO = 'https://higgsfield.ai/ai/video';
const HIGGS_IMAGE = 'https://higgsfield.ai/ai/image';
const HIGGS_FEED_MS = 3 * 60000, HIGGS_ASSETS_MS = 5 * 60000, HIGGS_FREE_MS = 60 * 60000;
const HIGGS_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const higgsPageJs = {};
/** 화면 안에서 돌릴 글 파일(src/higgs-*-page.js)을 한 번 읽어 둠 — 파일은 이 폴더의 한 칸 위 */
function higgsJs(name) { return higgsPageJs[name] || (higgsPageJs[name] = require('fs').readFileSync(require('path').join(__dirname, '..', name), 'utf8')); }
/** 숨은 창에서 화면 글(JSON을 돌려주는 것)을 돌려 읽음 — 로그인 화면으로 가면 바로 끝(null) */
async function readHiggsJson(deps, account, url, js, waitMs) {
  const done = (tx, u) => { if (/\/(?:auth|sign-?in|login)/i.test(u || '')) return true; try { const j = JSON.parse(tx); return j.done === true || Array.isArray(j.lines); } catch { return false; } };
  const { text } = await readHiddenPage(deps.BrowserWindow, account.partition, url, done, waitMs, account, { readJs: js, visible: higgsVisible });
  try { const j = JSON.parse(text); return j.done === true || Array.isArray(j.lines) ? j : null; } catch { return null; }
}
/**
 * 생성물을 다시 읽음(때가 된 것만). 바뀐 것이 있으면 true. 겹쳐 돌지 않음.
 *   실패는 조용히 넘어감 — 크레딧 표시는 이것과 상관없이 그대로.
 */
async function refreshHiggsGens(deps, account) {
  const st = higgsGenOf(account.id);
  if (st.busy) return false;
  st.busy = true;
  const before = JSON.stringify(higgsView(account.id));
  const disk = higgsDiskOf(account.id);
  let dirty = false;
  try {
    const wasMaking = st.making;
    const wantFree = Date.now() - st.freeAt >= HIGGS_FREE_MS;
    // 1) 만들기 화면 둘(영상 · 이미지) — 만드는 중 · 영상의 모델·프롬프트 (· 1시간마다 무료 생성 남은 횟수)
    if (Date.now() - st.feedAt >= (st.making ? 0 : HIGGS_FEED_MS)) {
      const was = new Set([...st.rows.values()].filter((x) => HIGGS_MAKING_RE.test(x.job || '')).map((x) => x.id));
      const js = `window.__aihubOpt = ${JSON.stringify({ free: wantFree })};\n${higgsJs('higgs-gen-page.js')}`;
      const v = await readHiggsJson(deps, account, HIGGS_VIDEO, js, 30000).catch(() => null);
      const im = await readHiggsJson(deps, account, HIGGS_IMAGE, js, 30000).catch(() => null);
      if ((v && Array.isArray(v.rows)) || (im && Array.isArray(im.rows))) {
        st.feedAt = Date.now();
        const rows = new Map();
        for (const [j, kind] of [[v, 'video'], [im, 'image']]) for (const x of (j && j.rows) || []) if (x && HIGGS_ID_RE.test(x.id)) rows.set(x.id, { ...x, kind });
        st.rows = rows;
        for (const x of rows.values()) {
          const making = HIGGS_MAKING_RE.test(x.job || '');
          if (!st.seen.has(x.id)) st.seen.set(x.id, Date.now());   // 처음 본 때(만드는 중인 것은 시작 시각이 아직 화면에 없음)
          const c = disk[x.id] || (disk[x.id] = {});
          // 걸린 시간(12-15 22:06): 화면에는 시작 시각만 있고 끝난 시각이 없음
          //   만드는 중이던 것이 끝난 것으로 바뀐 걸 본 때 − 시작 시각. 30초마다 보므로 그만큼 어림. 만드는 중을 못 본 것은 비움
          if (!making && was.has(x.id) && !c.took) { c.took = Math.max(1000, Date.now() - (x.at || st.seen.get(x.id))); dirty = true; }
          if ((x.prompt && c.prompt !== x.prompt) || (x.model && c.model !== x.model)) {
            Object.assign(c, { prompt: x.prompt || c.prompt, model: x.model || c.model, q: x.meta || c.q }); dirty = true;
          }
        }
        const mk = (kind) => [...rows.values()].filter((x) => x.kind === kind && HIGGS_MAKING_RE.test(x.job || '')).length;
        st.makingBy = { video: v ? mk('video') : null, image: im ? mk('image') : null };
        st.making = (st.makingBy.video || 0) + (st.makingBy.image || 0);
      }
      if (wantFree) {
        const fv = v && Array.isArray(v.free) ? v.free : null, fi = im && Array.isArray(im.free) ? im.free : null;
        if (fv || fi) st.free = { video: fv ? fv.slice(0, 12) : (st.free && st.free.video) || [], image: fi ? fi.slice(0, 12) : (st.free && st.free.image) || [], at: Date.now() };
        if (v || im) st.freeAt = Date.now();
      }
    }
    // 3) 에셋 화면 — 최근 차례 · 시작 시각 · 썸네일 · 상세(프롬프트·모델·품질·크기). 가진 것은 건너뜀.
    //    5분마다. 만드는 중이던 것이 끝났거나 · 아직 상세를 못 읽은 것이 남았으면(higgsPending) 바로.
    //    상세는 그 화면에서 카드를 눌러 뜨는 창에서 읽음(12-15 22:46 — 주소로 하나씩 여는 길은 허브의 숨은 창에서 안 읽혔음: 두 장 모두 실패 표시)
    if (!st.assetsAt || Date.now() - st.assetsAt >= HIGGS_ASSETS_MS || st.making < wasMaking || higgsPending(account.id)) {
      const skip = Object.keys(disk).filter((k) => disk[k].thumb);
      // 처음(목록을 아직 모름)에는 다음 번에
      const needIds = st.cards.length ? st.cards.filter((c) => higgsNeedsDetail(disk[c.id])).map((c) => c.id) : null;
      const pre = `window.__aihubSkip = ${JSON.stringify(skip)};\nwindow.__aihubNeed = ${JSON.stringify(needIds || [])};\n`;
      const j = await readHiggsJson(deps, account, HIGGS_ASSETS, pre + higgsJs('higgs-assets-page.js'), 70000).catch(() => null);
      if (j && Array.isArray(j.cards)) {
        st.assetsAt = Date.now();
        st.cards = j.cards.filter((c) => c && HIGGS_ID_RE.test(c.id)).slice(0, 24).map((c) => ({ id: c.id, kind: c.kind === 'video' ? 'video' : 'image', at: Number(c.at) || null }));
        for (const c of j.cards) if (c && c.thumb && /^data:image\/jpeg;base64,/.test(c.thumb) && c.thumb.length < 12000) { (disk[c.id] || (disk[c.id] = {})).thumb = c.thumb; dirty = true; }
        const det = j.details && typeof j.details === 'object' ? j.details : {};
        // 실패 횟수(tries)는 화면이 실제로 눌러 본 것(j.tried)에만 더함 — 옛 화면 코드(tried 목록 없음)면 전처럼 다
        const triedNow = Array.isArray(j.tried) ? new Set(j.tried) : null;
        for (const id of needIds || []) {
          const d = disk[id] || (disk[id] = {});
          const v = parseHiggsDetail(det[id]);
          if (v) { Object.assign(d, { prompt: v.prompt || d.prompt || '', model: v.model || d.model, q: d.q && /·/.test(d.q) ? d.q : v.q || d.q, size: v.size }); dirty = true; }
          // 읽었어도 모델이 없는 창(Soul 같은 기능 생성물 — 상세 창에 '모델' 줄이 없음)은 실패로 셈 — 안 그러면 '상세를 덜 읽음'으로 남아
          //   10초마다 끝없이 다시 읽었음(12-19 설치 뒤 기록: '상세 이어 읽는 중'이 7초 간격으로 계속)
          if ((!v || !d.model || d.prompt == null) && (!triedNow || triedNow.has(id))) { d.tries = (d.tries || 0) + 1; dirty = true; }
        }
        if (j.detailErr) console.warn('[Higgsfield 생성물] 상세:', j.detailErr);
      }
    }
    if (dirty) higgsDiskSave(account.id, new Set([...st.cards.map((c) => c.id), ...st.rows.keys()]));
    // 만든 것이 없던 에셋에 빈 칸만 남지 않게(위에서 자리만 잡아 둔 것)
    for (const k of Object.keys(disk)) if (!Object.keys(disk[k]).length) delete disk[k];
  } finally { st.busy = false; }
  return JSON.stringify(higgsView(account.id)) !== before;
}

module.exports = { fetchHiggsfield, refreshHiggsGens };
