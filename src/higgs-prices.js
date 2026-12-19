'use strict';
/**
 * src/higgs-prices.js — Higgsfield 모델별 '드는 크레딧' 표: 배우기(숨은 창) · 보관 · 셈
 *
 * 값이 나오는 곳: Higgsfield '영상 만들기' 화면의 '생성하기 ✦ N' 단추. 요금 안내 글에는 모델별 표가 없음(12-15 확인).
 *   → 숨은 창에 그 화면을 띄우고 src/higgs-price-page.js를 넣어, 모델·화질을 바꿔 가며 N을 읽음. 생성 단추는 누르지 않음(크레딧 안 씀).
 * 표 모양(파일 higgs-prices.json · state.higgsPrices):
 *   { readAt, source: 'hub'|'seed', models: [{ name, kind: 'video'|'image', spec, def: { q, d, c }, rows: [{ q, d, c, perSec }] }] }
 *   def = 대표 조건(영상 1080p·5초, 이미지 기본 화질)의 값. rows[].c = 화질 q · 길이 d초일 때 크레딧, perSec = 1초 늘릴 때 더 드는 크레딧(길이를 못 바꾸는 모델은 null).
 * 언제 다시 배우나: ① 표가 없거나 7일 넘음 ② 사용 내역의 실제 차감이 표로 설명되지 않음(값이 바뀐 것으로 봄 — mismatch()) ③ 설정에서 '지금 다시 읽기'.
 *   배우는 데 몇 분 걸리고 그동안 숨은 창 하나가 돎. 실패하면 옛 표(없으면 앱에 든 처음 표 assets/higgs-prices.json)를 그대로 씀.
 * 순수 함수(toTable · costOf · mismatch · pickModels)는 Electron 없이 시험함(test/higgs-prices.test.js).
 *
 * 누가 부르나: main.js(값 표를 만듦) · src/main/status.js(상태에 붙임 — pickModels · costOf) · src/main/higgs.js(때맞춰 다시 배우기) · 시험 test/higgs-prices.test.js.
 * 조심할 것: 생성 단추는 누르지 않는다(크레딧을 쓰지 않음). 숨은 창은 한 번에 하나 — 배우는 동안 다시 시작하지 않는다.
 */
const fs = require('fs');
const path = require('path');

const VIDEO_URL = 'https://higgsfield.ai/ai/video';
// 값을 읽는 화면들 — 영상 · 이미지 만들기(12-15 20:58). 오디오·업스케일·그 밖의 도구는 넣은 글·파일에 따라 값이 달라
//   미리 읽을 수 없음 → 그런 것은 사용 내역의 실제 차감으로 앎(pickModels의 hist)
const PAGES = [{ kind: 'video', url: VIDEO_URL }, { kind: 'image', url: 'https://higgsfield.ai/ai/image' }];
const WEEK_MS = 7 * 24 * 3600 * 1000;
const LEARN_MAX_MS = 20 * 60 * 1000;   // 화면 하나를 읽는 한계(12-15 크롬에서: 영상 26개 5분쯤 · 이미지 45개는 더 걸림)
const PAGE_JS = fs.readFileSync(path.join(__dirname, 'higgs-price-page.js'), 'utf8');   // 만들기 화면 안에서 돌 글
const TOL = 0.26;                        // 차감이 표 값과 같다고 볼 오차(크레딧)
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** 화면 글이 준 결과(window.__aihubPrices) → 표. 값이 하나도 없는 모델·줄은 뺌 */
function toTable(raw, now = Date.now(), source = 'hub', kind = 'video') {
  const models = [];
  for (const m of (raw && Array.isArray(raw.models) ? raw.models : [])) {
    const rows = [];
    for (const r of (Array.isArray(m.q) ? m.q : [])) {
      const c = num(r.c);
      if (c === null) continue;   // 화질 버튼이 없는 모델은 q가 빈 글(화면에는 '기본')
      const d = num(r.d), d1 = num(r.d1), c1 = num(r.c1);
      const perSec = d !== null && d1 !== null && c1 !== null && d1 !== d ? Math.round(((c1 - c) / (d1 - d)) * 1000) / 1000 : null;
      rows.push({ q: String(r.q || ''), d, c, perSec });
    }
    if (!rows.length || !m.name) continue;
    // 대표 조건(칸의 '만들 수 있는 횟수'에 씀) — 화면은 마지막에 고른 화질·길이를 기억해서 '고를 때 떠 있던 값'은 기준이 못 됨(12-15 크롬에서 봄)
    //   영상: 1080p(없으면 720p, 그것도 없으면 첫 줄) · 5초(그 모델의 길이 범위 안으로) — 읽은 길이와 다르면 초당 값으로 셈
    //   이미지: 고를 때의 화질(q0) 줄, 없으면 가장 싼 줄
    let def;
    if (kind === 'video') {
      const row = rows.find((r) => /^1080p$/i.test(r.q)) || rows.find((r) => /^720p$/i.test(r.q)) || rows[0];
      const lo = num(m.dur && m.dur.min), hi = num(m.dur && m.dur.max);
      const sec = row.d === null || row.perSec === null ? row.d : Math.max(lo === null ? 1 : lo, Math.min(hi === null ? 600 : hi, 5));
      def = { q: row.q, d: sec, c: sec === row.d ? row.c : Math.round((row.c + (sec - row.d) * row.perSec) * 100) / 100 };
    } else {
      const q0 = m.q0 ? String(m.q0) : '';
      const row = rows.find((r) => r.q === q0) || rows.slice().sort((a, b) => a.c - b.c)[0];
      def = { q: row.q, d: null, c: row.c };
    }
    const defRow = def;
    // slug = 만들기 화면 주소의 model 값(읽었을 때만)
    models.push({ name: String(m.name), kind, spec: String(m.spec || ''), def: { q: defRow.q, d: defRow.d, c: defRow.c }, rows, ...(m.slug ? { slug: String(m.slug).slice(0, 60) } : {}) });
  }
  return { readAt: now, source, models };
}

/** 그 모델·화질·길이(초)의 크레딧 — 길이를 안 주면 읽은 길이 그대로. 모르면 null */
function costOf(model, q, sec) {
  const row = model && model.rows.find((r) => r.q === q);
  if (!row) return null;
  if (sec == null || row.d == null || row.perSec == null) return row.c;
  return Math.round((row.c + (sec - row.d) * row.perSec) * 100) / 100;
}

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9가-힣.]+/g, ' ').trim();
/** 사용 내역의 기능 이름 → 표의 모델(이름이 같거나, 내역 이름이 모델 이름으로 시작) */
function findModel(table, feature) {
  const f = norm(feature);
  if (!f || !table) return null;
  const ms = table.models.slice().sort((a, b) => b.name.length - a.name.length);   // 긴 이름 먼저('Seedance 2.5 Flash'가 'Seedance 2.5'보다)
  return ms.find((m) => norm(m.name) === f) || ms.find((m) => f.startsWith(norm(m.name) + ' ')) || null;
}

/**
 * 값이 바뀌었나 — 사용 내역의 차감(음수 줄) 가운데 표에 있는 모델의 것이, 그 모델의 어느 화질·길이로도 설명되지 않으면 참.
 *   설명됨: 어떤 줄의 (c + k × perSec)(k = 정수 초) 또는 그 1~4배(한 번에 여러 개 만들기)와 TOL 안에서 같음.
 *   내역이 3줄 넘게 어긋날 때만 참(한두 줄은 할인·무료 생성일 수 있음).
 *   한계: 초당 값이 작은 화질이 있으면 웬만한 숫자가 설명돼 버려 놓칠 수 있음 — 그래서 7일마다 다시 읽는 것이 주된 길이고 이것은 덤.
 */
function mismatch(table, history) {
  if (!table || !Array.isArray(history)) return false;
  let off = 0;
  for (const h of history) {
    const spent = -Number(h.credits);
    if (!(spent > 0)) continue;
    const m = findModel(table, h.feature);
    if (!m) continue;
    const ok = m.rows.some((r) => [1, 2, 3, 4].some((batch) => {
      if (r.perSec == null || !(r.perSec > 0) || r.d == null) return Math.abs(spent - batch * r.c) <= TOL;
      const k = Math.round((spent / batch - r.c) / r.perSec);   // 읽은 길이에서 몇 초 더/덜
      return r.d + k >= 1 && r.d + k <= 120 && Math.abs(spent - batch * (r.c + k * r.perSec)) <= TOL;
    }));
    if (!ok) off++;
  }
  return off >= 3;
}

/**
 * 칸에 보일 것 고르기 — 사용 내역에 자주 나온 기능부터(최대 n), 모자라면 표 앞쪽(추천 차례)에서 채움.
 *   표에 있는 모델이면 기본 조건의 값, 표에 없는 기능(오디오·업스케일·도구 등)이면 내역의 실제 차감 가운데 값(hist: true).
 * @returns [{ name, q, d, c, hist? }]
 */
function pickModels(table, history, n = 3) {
  const by = new Map();   // 이름 → { count, costs[], model }
  for (const h of (history || [])) {
    const spent = -Number(h.credits);
    if (!(spent > 0) || !h.feature) continue;
    const m = table ? findModel(table, h.feature) : null;
    const key = m ? m.name : String(h.feature);
    const e = by.get(key) || { count: 0, costs: [], model: m };
    e.count++; e.costs.push(spent); by.set(key, e);
  }
  const out = [];
  for (const [name, e] of [...by.entries()].sort((a, b) => b[1].count - a[1].count)) {
    if (out.length >= n) break;
    if (e.model) out.push({ name, ...e.model.def });
    else { const c = e.costs.slice().sort((a, b) => a - b)[Math.floor(e.costs.length / 2)]; out.push({ name, q: '', d: null, c, hist: true }); }
  }
  // 모자란 자리: 표 앞쪽(추천 차례)에서 — 영상만으로 차지 않게 마지막 자리는 이미지 모델 하나
  const all = table ? table.models : [];
  const vids = all.filter((m) => (m.kind || 'video') === 'video'), imgs = all.filter((m) => m.kind === 'image');
  const fill = imgs.length && n >= 2 ? [...vids.slice(0, n - 1), imgs[0], ...vids.slice(n - 1), ...imgs.slice(1)] : all;
  for (const m of fill) { if (out.length >= n) break; if (!out.some((x) => x.name === m.name)) out.push({ name: m.name, ...m.def }); }
  return out;
}

/** 표 보관 — userData/higgs-prices.json, 없으면 앱에 든 처음 표 */
class HiggsPrices {
  /** @param {string} dir 저장 폴더 @param {string} seedFile 앱에 든 처음 표(없어도 됨) */
  constructor(dir, seedFile) {
    this.file = path.join(dir, 'higgs-prices.json');
    this.table = this._read(this.file) || this._read(seedFile) || null;
    this.learning = false;
    this.lastTry = 0;     // 마지막으로 배우기를 시작한 시각(실패해도 6시간 안에는 다시 하지 않음)
    this.lastError = '';
  }
  _read(f) {
    try { const t = JSON.parse(fs.readFileSync(f, 'utf8')); return t && Array.isArray(t.models) && t.models.length ? t : null; } catch { return null; }
  }
  /** 화면에 줄 작은 꼴 */
  out() {
    return this.table
      ? { readAt: this.table.readAt, source: this.table.source, models: this.table.models, learning: this.learning, lastError: this.lastError }
      : { readAt: 0, models: [], learning: this.learning, lastError: this.lastError };
  }
  /** 지금 다시 배워야 하나 */
  due(history, now = Date.now()) {
    if (this.learning || (this.lastTry && now - this.lastTry < 6 * 3600 * 1000)) return false;
    if (!this.table || this.table.source === 'seed' || now - (this.table.readAt || 0) > WEEK_MS) return true;
    return mismatch(this.table, history);
  }
  /**
   * 숨은 창으로 배우기. 로그인된 Higgsfield 계정의 partition을 씀(그 창의 선택은 허브 안에만 남고 사용자의 브라우저와는 별개).
   * @param deps { BrowserWindow, log } @returns {Promise<boolean>} 새 표를 얻었는가
   */
  async learn(deps, account, { force = false } = {}) {
    if (this.learning) return false;
    this.learning = true; this.lastTry = Date.now(); this.lastError = '';
    const log = deps.log || console;
    const win = new deps.BrowserWindow({ show: false, width: 1280, height: 900, paintWhenInitiallyHidden: true,
      webPreferences: { partition: account.partition, sandbox: true, contextIsolation: true, backgroundThrottling: false, offscreen: true } });
    try { win.webContents.setFrameRate(8); } catch {}
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    const js = (code) => win.webContents.executeJavaScript(code, true);
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    /** 화면 하나 읽기 → 화면 글이 준 결과(raw) */
    const readPage = async (url) => {
      await win.loadURL(url).catch(() => {});
      // 만들기 화면이 뜰 때까지(생성 단추와 옵션 단추가 보일 때까지) 40초
      let ready = false;
      for (let i = 0; i < 80 && !ready; i++) {
        await sleep(500);
        ready = await js(`!![...document.querySelectorAll('button')].find((b) => /생성하기|Generate/i.test(b.innerText))`
          + ` && !![...document.querySelectorAll('button')].find((b) => /^(모델|Model|품질|Quality|종횡비|Aspect ratio)$/.test(b.getAttribute('aria-label') || ''))`).catch(() => false);
      }
      if (!ready) throw new Error('만들기 화면이 뜨지 않음(로그인이 풀렸거나 화면이 바뀜)');
      await sleep(1500);
      await js(`window.__aihubPrices = undefined; window.__aihubPricesOpt = {}; ${PAGE_JS}`);
      const t0 = Date.now();
      while (Date.now() - t0 < LEARN_MAX_MS) {
        await sleep(3000);
        const st = await js(`(() => { const P = window.__aihubPrices || {}; return JSON.stringify(P.done ? P : { done: false }); })()`).catch(() => null);
        const p = st ? JSON.parse(st) : null;
        if (p && p.done) { if (p.err) throw new Error(p.err); return p; }
      }
      throw new Error('시간 안에 끝나지 않음');
    };
    try {
      const now = Date.now();
      const table = { readAt: now, source: 'hub', models: [] };
      for (const pg of PAGES) {
        try {
          const raw = await readPage(pg.url);
          const t = toTable(raw, now, 'hub', pg.kind);
          table.models.push(...t.models);
          log.info('[Higgsfield 값] 읽음', { kind: pg.kind, models: t.models.length, sec: Math.round((raw.ms || 0) / 1000), skipped: (raw.skipped || []).length });
        } catch (e) {
          // 한 화면이 안 돼도 다른 화면은 읽음. 못 읽은 쪽은 옛 표의 것을 그대로 둠
          this.lastError = `${pg.kind === 'image' ? '이미지' : '영상'}: ${String(e.message || e).slice(0, 100)}`;
          log.warn('[Higgsfield 값] 화면 읽기 실패', this.lastError);
          if (this.table) table.models.push(...this.table.models.filter((m) => (m.kind || 'video') === pg.kind));
        }
      }
      if (table.models.length < 3) throw new Error(this.lastError || `읽은 모델이 너무 적음(${table.models.length}개)`);
      this.table = table;
      try { fs.writeFileSync(this.file, JSON.stringify(table)); } catch (e) { log.warn('[Higgsfield 값] 저장 실패', e.message); }
      log.info('[Higgsfield 값] 배움', { models: table.models.length, force });
      return true;
    } catch (e) {
      this.lastError = String(e.message || e).slice(0, 120);
      log.warn('[Higgsfield 값] 배우기 실패', this.lastError);
      return false;
    } finally {
      this.learning = false;
      try { win.destroy(); } catch {}
    }
  }
}

module.exports = { HiggsPrices, toTable, costOf, findModel, mismatch, pickModels, PAGES };
