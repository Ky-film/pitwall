'use strict';
/**
 * src/services/higgsfield-gens.js — Higgsfield 생성물의 '읽어 둔 것': 메모리 상태 · 파일(higgs-gens.json) · 세션 줄 만들기.
 *   (12-15 21:19~21:50 — 만드는 중 · 최근 생성물 · 썸네일 · 프롬프트 · 무료 생성 남은 횟수)
 *
 * 누가 부르나: services/higgsfield.js(읽은 것을 여기에 담고 화면 줄을 받음) · src/poller.js(higgsView · higgsMaking · higgsPending)
 *   · main.js(setHiggsDir) — 둘 다 src/services.js 입구로 · 시험 test/higgsfield.test.js(higgsSessionsOf).
 * 조심할 것: 파일에는 에셋마다 썸네일 · 프롬프트 · 모델만 남긴다(지금 목록에 없는 에셋은 버림, '_'로 시작하는 칸 — _rate · _ledger — 은 남김).
 *   쓰기는 임시 파일에 쓰고 이름 바꾸기. 화면을 읽는 일(숨은 창)은 여기 없다 — higgsfield.js가 한다.
 */

const { T } = require('../../renderer/i18n');   // 화면 글 언어(한국어 · 영어) — renderer/i18n.js
const HIGGS_MAKING_RE = /in_progress|queue|pending|processing|waiting|started|running/i;   // 직접 본 값은 'in_progress'뿐 — 나머지는 짐작

const higgsGen = new Map();   // 계정 id → 읽어 둔 것(메모리)
/** 계정의 생성물 상태(없으면 빈 것을 만들어 둠) — 읽는 쪽이 그 자리에서 고침 */
function higgsGenOf(id) {
  if (!higgsGen.has(id)) {
    higgsGen.set(id, {
      cards: [], rows: new Map(), seen: new Map(), making: 0, makingBy: null, feedAt: 0, assetsAt: 0, freeAt: 0, free: null,
      hist: [], limits: null, busy: false,
    });
  }
  return higgsGen.get(id);
}
// 파일에 남기는 것: 에셋마다 썸네일·프롬프트·모델(다시 켜도 또 읽지 않게). { '<계정 id>': { '<에셋 id>': { thumb, prompt, model, q, size, tries } } }
let higgsDir = null, higgsDisk = null;
/** 생성물 파일(higgs-gens.json)을 둘 폴더 — main.js가 켤 때 userData로 정함. 바꾸면 다음에 다시 읽음 */
function setHiggsDir(dir) { higgsDir = dir; higgsDisk = null; }
/** 계정의 파일 칸(처음 부를 때 파일을 읽음). 그 자리에서 고치고 higgsDiskSave로 씀 */
function higgsDiskOf(accountId) {
  if (!higgsDisk) {
    higgsDisk = {};
    try { if (higgsDir) higgsDisk = JSON.parse(require('fs').readFileSync(require('path').join(higgsDir, 'higgs-gens.json'), 'utf8')) || {}; } catch { /* 처음 */ }
  }
  return higgsDisk[accountId] || (higgsDisk[accountId] = {});
}
/** 파일에 씀 — keep에 없는 에셋 칸은 버림. 실패는 조용히(다음에) */
function higgsDiskSave(accountId, keep) {
  if (!higgsDir || !higgsDisk) return;
  const d = higgsDisk[accountId] || {};
  // 지금 목록에 없는 에셋의 것은 버림(파일이 불어나지 않게). '_'로 시작하는 칸(_rate)은 남김
  for (const k of Object.keys(d)) if (!keep.has(k) && !k.startsWith('_')) delete d[k];
  try {
    const fs = require('fs'), file = require('path').join(higgsDir, 'higgs-gens.json');
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(higgsDisk), 'utf8'); fs.renameSync(`${file}.tmp`, file);
  } catch { /* 다음에 */ }
}
/** 지금 만드는 중인 생성물 수(poller가 다음 읽기 간격을 정함) */
const higgsMaking = (accountId) => higgsGenOf(accountId).making;
/** 상세를 읽어야 하나 — 프롬프트나 모델을 아직 모르고, 두 번 해 보지 않은 것 */
//   tries: 실패 횟수. 옛 이름 tried는 보지 않음 — 12-16 안내 창 탓에 잘못 '두 번 실패'로 적힌 것들을 한 번 더 읽게(12-19)
const higgsNeedsDetail = (d) => { const x = d || {}; return (x.prompt == null || !x.model) && (x.tries || 0) < 2; };
/** 아직 상세(프롬프트·모델)를 읽지 못한 이미지가 남았나 — 남았으면 poller가 쉬지 않고 이어 읽음 */
function higgsPending(accountId) {
  const st = higgsGenOf(accountId), disk = higgsDiskOf(accountId);
  return st.cards.some((c) => higgsNeedsDetail(disk[c.id]));
}
/** 읽어 둔 것 → 생성물 줄(새것 먼저 · 만드는 중이 맨 위). [{ id, kind, at, making, model, prompt, meta, thumb }] */
function higgsGensOf(accountId) {
  const st = higgsGenOf(accountId), disk = higgsDiskOf(accountId);
  const out = [], have = new Set();
  const one = (id, kind, at) => {
    const r = st.rows.get(id), d = disk[id] || {};
    const making = !!(r && HIGGS_MAKING_RE.test(r.job || ''));
    have.add(id);
    return { id, kind, at: at || (r && r.at) || st.seen.get(id) || null, making, model: (r && r.model) || d.model || '', prompt: (r && r.prompt) || d.prompt || '',
      meta: (r && r.meta) || [d.q, d.size].filter(Boolean).join(' · '), thumb: making ? null : d.thumb || null, took: making ? null : d.took || null };
  };
  for (const c of st.cards) out.push(one(c.id, c.kind, c.at));
  for (const r of st.rows.values()) if (!have.has(r.id)) out.push(one(r.id, r.kind || 'video', r.at));   // 만드는 중이거나 방금 끝나 에셋 화면을 아직 다시 안 읽은 것
  return out.sort((a, b) => (b.making - a.making) || ((b.at || 0) - (a.at || 0))).slice(0, 24);
}
/** 크레딧 글: -2 → '−2' · 270 → '+270' · 무제한 · 무료 */
const higgsTail = (h) => (h.how === 'unlim' ? T('무제한') : h.how === 'free' ? T('무료') : h.credits == null ? '' : `${h.credits > 0 ? '+' : h.credits < 0 ? '−' : ''}${Math.abs(h.credits)}`);
const higgsNameKey = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9가-힣]/g, '');
/** 모델 이름이 같은가 — 내역은 'Happy Wan Video', 만들기 화면은 'Happy Wan'처럼 한쪽이 더 길 수 있음 */
const higgsSameName = (a, b) => { const x = higgsNameKey(a), y = higgsNameKey(b); return !!x && !!y && (x.startsWith(y) || y.startsWith(x)); };
/**
 * 생성물 + 사용 내역 줄 → 세션 줄.
 *   생성물마다 그것을 만들 때 찍힌 내역 줄(쓴 크레딧 · 무제한 · 무료)을 찾아 그 값을 붙이고 내역 줄은 뺌(같은 일이 두 줄로 뜨지 않게).
 *     짝: 내역 시각(분 단위)과 시작 시각이 가깝고(앞 1분 반 ~ 뒤 2분 반) 모델 이름이 같은 것. 모델을 아직 모르면 이름으로 짝지은 뒤 그 시간대에 남은 줄이 하나뿐일 때만.
 *   짝이 없는 내역 줄(채움 · 차감 · 다른 도구)은 그대로 남음 — gen 칸이 없는 줄(화면의 '크레딧 내역').
 */
function higgsSessionsOf(gens, history) {
  const hist = (Array.isArray(history) ? history : []).map((h, i) => ({ ...h, i, used: false }));
  const spend = (h) => !h.used && h.at && (h.credits < 0 || h.how);
  const near = (h, g) => { const d = g.at - h.at; return d >= -90000 && d <= 150000; };
  const list = Array.isArray(gens) ? gens : [];
  // 짝짓기는 두 번에 나눠 — 모델을 아는 것부터(이름으로), 그다음 모르는 것(그 시간대에 남은 줄이 하나뿐일 때만 그 줄)
  const hits = new Map();
  for (const pass of [true, false]) for (const g of list) {
    if (!!g.model !== pass || !g.at || g.making) continue;
    const cand = hist.filter((h) => spend(h) && near(h, g));
    const hit = pass ? cand.filter((h) => higgsSameName(h.feature, g.model)).sort((a, b) => Math.abs(g.at - a.at) - Math.abs(g.at - b.at))[0] : (cand.length === 1 ? cand[0] : null);
    if (hit) { hit.used = true; hits.set(g.id, hit); }
  }
  const out = [];
  for (const g of list) {
    const hit = hits.get(g.id) || null;
    const model = g.model || (hit && hit.feature) || '';
    const first = String(g.prompt || '').split('\n')[0].trim();
    out.push({
      id: `hfg:${g.id}`, kind: 'higgsfield', gen: g.kind === 'video' ? 'video' : 'image', title: (first || model || (g.kind === 'video' ? T('영상') : T('이미지'))).slice(0, 60),
      state: g.making ? 'running' : 'stopped', at: g.at || null,   // 열기: 에셋 상세 주소(src/main/session-url.js sessionUrl)
      tail: hit ? higgsTail(hit) : '', detail: [model, g.meta].filter(Boolean).join(' · '),
      ...(g.took ? { took: g.took } : {}), ...(g.thumb ? { thumb: g.thumb } : {}), ...(g.prompt ? { prompt: g.prompt } : {}),
    });
  }
  // 0 크레딧이고 무제한·무료도 아닌 줄은 뺌 — 슈퍼컴퓨터의 'Free Auto mode'(AI 호출, 생성물 아님)가 한 번에 여러 줄 찍힘(12-15 22:17 확인)
  //   에셋이 안 생기는 사용(캐릭터 만들기 'Soul ID' 등 — 12-15 22:26 확인, 22:28)도 생성물 목록에 한 줄로: gen 'etc'(썸네일 없음).
  //   채움('지급됨')·차감('차감됨')만 크레딧 내역에 남음
  for (const h of hist) if (!h.used && !(h.credits === 0 && !h.how)) {
    const used = !!h.how || (h.credits < 0 && /사용|^use/i.test(h.action || ''));
    out.push({
      id: `hf:${h.at || 0}:${h.i}`, kind: 'higgsfield', ...(used ? { gen: 'etc' } : {}), title: h.feature || T('크레딧'), state: 'stopped', at: h.at, noGo: true,
      tail: higgsTail(h), detail: used ? '' : h.action || '',
    });
  }
  const run = out.filter((x) => x.state === 'running'), rest = out.filter((x) => x.state !== 'running');
  return [...run, ...rest.sort((a, b) => (b.at || 0) - (a.at || 0))].slice(0, 40);
}
/** 화면에 줄 것: 세션 줄과 칸에 보일 값({ making, limits, free }) */
function higgsView(accountId) {
  const st = higgsGenOf(accountId);
  const read = !!(st.feedAt || st.assetsAt);
  const free = st.free
    ? { at: st.free.at, items: [...(st.free.video || []).map((x) => ({ ...x, kind: 'video' })), ...(st.free.image || []).map((x) => ({ ...x, kind: 'image' }))].filter((x) => x.n > 0) }
    : null;
  return {
    sessions: higgsSessionsOf(higgsGensOf(accountId), st.hist),
    gen: read || st.limits || free ? { making: st.feedAt ? st.makingBy : null, limits: st.limits, free } : null,
  };
}

module.exports = {
  HIGGS_MAKING_RE, higgsGenOf, setHiggsDir, higgsDiskOf, higgsDiskSave, higgsMaking, higgsNeedsDetail, higgsPending,
  higgsSessionsOf, higgsView,
};
