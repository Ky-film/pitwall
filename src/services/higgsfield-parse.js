'use strict';
/**
 * src/services/higgsfield-parse.js — Higgsfield 화면 글 해석(순수): 구독 화면(크레딧 · 요금제 · 무제한 모델) · 사용 내역 표 · 생성물 상세 · 기능 종류.
 *
 * 누가 부르나: services/higgsfield.js(읽은 글을 여기로) · 시험 test/higgsfield.test.js(src/services.js 입구로).
 * 조심할 것: 정규식은 12-15 크롬에서 본 한국어 화면에 맞춘 것(영어 글은 도움말 낱말로 짐작) — 고칠 때 시험의 글 예를 같이.
 *   Electron · 파일에 닿지 않는다(higgsKindOf만 assets/higgs-rank.json을 한 번 읽음, higgsLedgerMerge는 받은 객체를 고침).
 *
 * ▣ 구독 화면(higgsfield.ai/me/settings/subscription) — 12-15 12:3x 크롬에서 직접 봄(읽기만):
 *   'Lite 요금제' · '요금제 갱신일: 2027년 12월 11일' · '남은 월간 크레딧 100/ 100'. 화면 언어는 계정 설정을 따라
 *   한국어·영어 둘 다 봄(영어 글은 직접 보지 못함 — 도움말 글의 낱말로 짐작). 결제 수단 등 다른 글은 쓰지 않음.
 *   월간 크레딧은 연간 요금제면 30일마다, 월간 요금제면 결제마다 다시 채워짐(도움말) — 다음 채움 날짜는 화면에 없어 비움.
 */

const { T } = require('../../renderer/i18n');   // 화면 글 언어(한국어 · 영어) — renderer/i18n.js
const HIGGS_CREDITS_RE = /(?:남은\s*월간\s*크레딧|Monthly\s+credits(?:\s+(?:left|remaining))?)\s*([\d,]+)\s*\/\s*([\d,]+)/i;
/** 구독 화면 글 → { plan, planLabel, accountName, usage: { session(월간 크레딧 쓴 비율), weekly: none, credits } } */
function parseHiggsfieldText(text) {
  const t = String(text || '');
  const num = (v) => Number(String(v).replace(/,/g, ''));
  const m = HIGGS_CREDITS_RE.exec(t);
  const plan = (/([A-Za-z][A-Za-z0-9+]*(?: [A-Za-z0-9+]+)?)\s*(?:요금제|plan)(?![가-힣])/i.exec(t) || [])[1] || null;
  const renew = (/(?:요금제\s*갱신일|Renews\s+on|Renewal\s+date)\s*[:：]?\s*([^\n|]+)/i.exec(t) || [])[1]?.trim() || null;
  const acct = (/([^\n|]+?)님의\s*워크스페이스/.exec(t) || /([^\n|]+?)['’]s\s+workspace/i.exec(t) || [])[1]?.trim() || null;
  if (!m) return { plan, planLabel: plan, accountName: acct, usage: { session: { state: 'unknown' }, weekly: { state: 'none' } } };
  const left = num(m[1]), total = num(m[2]);
  // 활성 무제한 모델(12-15 21:18 캡처: '모델 2개 · 현재 무제한 / 0 · 총 무료 생성 수 / + US$0 · 총 절약 금액' + 모델 줄 '… Unlimited')
  //   무제한으로 만든 것은 크레딧이 안 나가 사용 내역에 안 보임 → 여기 숫자로 보임. 글이 없으면 null
  const SEP = '[\\s|]*';
  const uCount = new RegExp(`(?:모델\\s*(\\d+)\\s*개|(\\d+)\\s*models?)${SEP}(?:현재 무제한|Currently unlimited)`, 'i').exec(t);
  const uFree = new RegExp(`([\\d,]+)${SEP}(?:총 무료 생성 수|Total free generations)`, 'i').exec(t);
  const uSaved = new RegExp(`\\+?\\s*([A-Z]{0,3}\\$\\s?[\\d.,]+)${SEP}(?:총 절약 금액|Total saved)`, 'i').exec(t);
  const uModels = [...new Set(t.split(/[\n|]/).map((l) => l.trim()).filter((l) => /\S\s+Unlimited$/i.test(l) && l.length < 60).map((l) => l.replace(/\s+Unlimited$/i, '')))];
  const unlimited = uCount || uModels.length
    ? { count: uCount ? num(uCount[1] || uCount[2]) : uModels.length, free: uFree ? num(uFree[1]) : null,
      saved: uSaved ? uSaved[1].replace(/\s/g, '') : null, models: uModels.slice(0, 12) }
    : null;
  const used = total > 0 ? Math.min(100, Math.max(0, ((total - left) / total) * 100)) : 0;
  // 동시 생성 한도(12-15 21:18 캡처: '동시 생성: 최대 동영상 2개, 이미지 4개') — 영어 글은 직접 보지 못함(낱말로 짐작)
  const cc = /동시\s*생성\s*[:：]?[\s|]*최대\s*(?:동영상|영상)\s*(\d+)\s*개[\s,·|]*이미지\s*(\d+)\s*개/.exec(t)
    || /Concurrent[^\n|]{0,40}?(\d+)\s*videos?[^\n|]{0,20}?(\d+)\s*images?/i.exec(t);
  const limits = cc ? { video: num(cc[1]), image: num(cc[2]) } : null;
  const renewAt = higgsDay(renew);   // 요금제 갱신일(그날 0시) — '갱신 며칠 전' 알림에 씀
  return {
    plan, planLabel: plan, accountName: acct,
    usage: {
      session: { state: 'ok', percent: used, resetsAt: null, label: T('월간 크레딧'), left, total, renew, renewAt },
      weekly: { state: 'none' },
      credits: { balance: `${left.toLocaleString('en-US')} / ${total.toLocaleString('en-US')}`, renew },
      ...(unlimited ? { unlimited } : {}),
      ...(limits ? { limits } : {}),
    },
  };
}
/** '2027년 12월 11일' · 'Dec 11, 2027' → 그날 0시(밀리초). 못 읽으면 null */
function higgsDay(s) {
  const t = String(s || '').trim();
  const k = /(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일/.exec(t);
  if (k) return new Date(Number(k[1]), Number(k[2]) - 1, Number(k[3])).getTime();
  const e = /^[A-Za-z]{3,9}\.?\s+\d{1,2},?\s+\d{4}/.exec(t);
  const d = e ? new Date(e[0]) : null;
  return d && Number.isFinite(d.getTime()) ? new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() : null;
}
/** '2026년 12월 11일오후 8:59' · 'Dec 11, 2026, 8:59 PM' → 밀리초(못 읽으면 null) */
function higgsDate(s) {
  const t = String(s || '').trim();
  const k = /(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일\s*(오전|오후)?\s*(\d{1,2}):(\d{2})/.exec(t);
  if (k) { let h = Number(k[5]); if (k[4] === '오후' && h < 12) h += 12; if (k[4] === '오전' && h === 12) h = 0; return new Date(Number(k[1]), Number(k[2]) - 1, Number(k[3]), h, Number(k[6])).getTime(); }
  const d = Date.parse(t.replace(/(\d)(오전|오후)/, '$1 $2'));
  return Number.isFinite(d) ? d : null;
}
const HIGGS_ROW_RE = /([+\-−]?\s*[\d][\d,.]*)\s*(크레딧|credits?)/i;
// 크레딧 칸에 숫자 대신 글이 오는 줄(12-15 22:1x 만들어 보고 함께 봄): '무제한'(요금제의 무제한 모델) · '무료 생성'(무료 횟수)
const HIGGS_UNLIM_RE = /^(무제한|Unlimited)$/i, HIGGS_FREE_RE = /^(무료 생성|Free( generation)?)$/i;
/** 사용 내역 표의 첫 칸이 '읽을 줄'인가 — '±N 크레딧' · '무제한' · '무료 생성' */
const higgsRowOk = (c) => HIGGS_ROW_RE.test(c || '') || HIGGS_UNLIM_RE.test((c || '').trim()) || HIGGS_FREE_RE.test((c || '').trim());
/**
 * 사용 내역 화면 → { week: { cost, credits, features, gens }, history: [{ credits, feature, action, at }] }
 *   요약 칸은 '값 다음 줄이 이름'(US$0 / 총 비용 · 0 / 사용한 크레딧 · 0 / 사용한 기능 · 0 / 총 생성 수) — 12-15 크롬에서 봄
 */
function parseHiggsfieldUsage(j) {
  const lines = String(j?.text || '').split('\n').map((x) => x.trim()).filter(Boolean);
  const after = (re) => { const i = lines.findIndex((x) => re.test(x)); return i > 0 ? lines[i - 1] : null; };
  const n = (v) => (v == null ? null : Number(String(v).replace(/[^\d.\-]/g, '')) || 0);
  const week = {
    costText: after(/^(총 비용|Total cost)$/i), credits: n(after(/^(사용한 크레딧|Credits used)$/i)),
    features: n(after(/^(사용한 기능|Features used)$/i)), gens: n(after(/^(총 생성 수|Total generations)$/i)),
  };
  // 첫 칸에 '±N 크레딧'(또는 '무제한' · '무료 생성')이 있는 줄만 — 표가 덜 뜬 채(빈 칸·자리표시 줄)로 읽힌 줄은 버림(12-15 14:47: 줄마다 '크레딧'만 뜸)
  // 부호(12-15 22:07): 화면은 받은 것만 '+270 크레딧'으로 적고 쓴 것·차감은 부호 없이 '2 크레딧'으로 적음
  //   → '+'가 붙은 것만 더하기, 나머지는 빼기. how: 'unlim'(무제한) · 'free'(무료 생성) — 크레딧은 0
  const history = (Array.isArray(j?.rows) ? j.rows : []).filter((r) => r.length >= 4 && higgsRowOk(r[0])).map((r) => {
    const cell = String(r[0]).trim();
    const how = HIGGS_UNLIM_RE.test(cell) ? 'unlim' : HIGGS_FREE_RE.test(cell) ? 'free' : null;
    if (how) return { credits: 0, how, feature: r[1], action: r[2], at: higgsDate(r[3]) };
    const raw = HIGGS_ROW_RE.exec(cell)[1].replace(/[\s,]/g, '');
    const n = Math.abs(Number(raw.replace(/^[+\-−]/, '')));
    return { credits: raw.startsWith('+') ? n : -n, feature: r[1], action: r[2], at: higgsDate(r[3]) };
  });
  return { week, history };
}
const HIGGS_LEDGER_DAYS = 35;
let higgsKindNames = null;   // 순위 표의 모델 이름 → 종류(긴 이름 먼저) — 처음 부를 때 한 번 만듦
/**
 * 사용 내역 줄의 '기능' 이름으로 종류를 가름 — 'v' 영상 · 'i' 이미지 · 'a' 사운드 · 'e' 그 밖(캐릭터 만들기 등).
 *   칸의 풍선말이 생성 수 · 쓴 크레딧을 종류별로 나눠 보이는 데 씀(12-15 23:57).
 *   차례: 소리 낱말 → 종합 순위 표(assets/higgs-rank.json)의 모델 이름 → 이름에 든 낱말. 표에 없는 새 모델은 낱말로만 가르므로 틀릴 수 있음(그러면 '그 밖').
 */
function higgsKindOf(feature) {
  const t = String(feature || '');
  if (!t) return 'e';
  if (/soul\s*id|character|캐릭터|training|학습/i.test(t)) return 'e';   // 캐릭터 만들기(Soul ID)는 생성물이 아님
  if (/audio|voice|sound|music|speech|tts|sfx|song|오디오|음성|사운드|음악|더빙/i.test(t)) return 'a';
  const key = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9가-힣]/g, '');
  if (!higgsKindNames) {
    try {
      const R = require('../../assets/higgs-rank.json');
      higgsKindNames = [...(R.video || []).map((n) => [key(n), 'v']), ...(R.image || []).map((n) => [key(n), 'i'])].sort((x, y) => y[0].length - x[0].length);
    } catch { higgsKindNames = []; }
  }
  const k = key(t);
  const hit = higgsKindNames.find(([n]) => n && (k.startsWith(n) || n.startsWith(k)));
  if (hit) return hit[1];
  if (/image|이미지|soul|flux|banana|seedream|photo|upscale|inpaint|face/i.test(t)) return 'i';
  if (/video|영상|kling|seedance|wan\b|veo|sora|hailuo|minimax|cinema|motion|animate/i.test(t)) return 'v';
  return 'e';
}
/**
 * 이번에 읽은 사용 내역 줄을 쌓아 둔 줄(disk._ledger)에 보탬 — 같은 줄은 개수(n)로, 35일 지난 줄 · 3000줄 넘는 것은 버림.
 *   disk를 그 자리에서 고치고, 바뀌었으면 true(부르는 쪽이 파일에 씀).
 */
function higgsLedgerMerge(disk, history) {
  const key = (h) => `${h.at}|${h.feature}|${h.credits}|${h.how || ''}|${h.action || ''}`;
  const seen = new Map();   // 이번에 읽은 줄: 같은 줄(같은 분 · 같은 기능 · 같은 값)이 여럿이면 개수로
  for (const h of history) if (h.at) seen.set(key(h), { h, n: (seen.get(key(h))?.n || 0) + 1 });
  const old = new Map((Array.isArray(disk._ledger) ? disk._ledger : []).map((r) => [key(r), r]));
  let changed = false;
  for (const [k, { h, n }] of seen) {
    const o = old.get(k);
    if (!o) { old.set(k, { at: h.at, feature: h.feature, credits: h.credits, ...(h.how ? { how: h.how } : {}), action: h.action || '', n }); changed = true; }
    else if ((o.n || 1) < n) { o.n = n; changed = true; }
  }
  const cut = Date.now() - HIGGS_LEDGER_DAYS * 86400000;
  const out = [...old.values()].filter((r) => r.at >= cut).sort((x, y) => y.at - x.at).slice(0, 3000);
  if (out.length !== old.size) changed = true;
  disk._ledger = out;
  return changed;
}
/** 상세 창 글 줄 → { prompt, model, q, size } (12-15 본 차례: 프롬프트 · 복사 · 글 · 세부 정보 · 모델 · 값 · 품질 · 값 · 크기 · 값 · 생성됨 · 날짜) */
function parseHiggsDetail(lines) {
  const L = Array.isArray(lines) ? lines : [];
  const at = (re) => L.findIndex((l) => re.test(l));
  const iP = at(/^(프롬프트|Prompt)$/i), iD = at(/^(세부 정보|Details?)$/i);
  if (iP < 0) return null;
  let pr = L.slice(iP + 1, iD > iP ? iD : iP + 2);
  if (/^(복사|Copy)$/i.test(pr[0] || '')) pr = pr.slice(1);
  pr = pr.filter((l) => !/^(모두 보기|더 보기|See all|Show all|Show more|View all)$/i.test(l));   // 12-19 화면: 프롬프트 아래 '모두 보기' 단추 글
  const after = (re) => { const i = at(re); return i >= 0 && L[i + 1] ? L[i + 1].slice(0, 40) : null; };
  return { prompt: pr.join('\n').slice(0, 2000), model: after(/^(모델|Model)$/i), q: after(/^(품질|Quality)$/i), size: after(/^(크기|Size)$/i) };
}

module.exports = {
  HIGGS_CREDITS_RE, parseHiggsfieldText, higgsDay, higgsDate, higgsRowOk, parseHiggsfieldUsage,
  higgsKindOf, higgsLedgerMerge, parseHiggsDetail,
};
