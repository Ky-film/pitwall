'use strict';
/**
 * src/services/openclaw-parse.js — OpenClaw 해석(순수): 웹 화면 JSON · 명령 JSON → 비용 · 세션 줄, 세션 키 ↔ 대화 주소, 게이트웨이 주소 다듬기.
 *
 * 누가 부르나: services/openclaw.js · table.js(normalizeGatewayUrl) · src/main/ipc/accounts.js · src/main/session-url.js(normalizeGatewayUrl — src/services.js 입구로)
 *   · 시험 test/openclaw.test.js.
 * 조심할 것: 세션 제목만 읽고 대화 내용은 읽지 않는다. 에이전트 이름은 허브에 보이지 않는다(12-14 22:08).
 *   키 ↔ 주소 규칙은 OpenClaw 문서 docs/web/urls.md(2026.12.1)를 따름 — 바꿀 때 시험을 같이.
 *
 * ▣ OpenClaw (12-14 · 21:37 · 22:08)
 *   읽는 길 둘 — 허브가 저절로 고름(쓰는 사람은 고르지 않음):
 *   ① 명령(본체): 이 컴퓨터의 `openclaw gateway usage-cost --json`·`openclaw sessions --json`. 게이트웨이가 이 컴퓨터에 있으면
 *      명령이 이미 열쇠를 가지고 있어 승인이 필요 없음. 실패하면(노드·다른 컴퓨터 — 'credentials required') ②로.
 *      ※ 이 두 명령의 JSON 모양은 직접 보지 못함(문서만) → 숫자를 못 찾으면 ①은 실패로 치고 ②로 넘어감. 받은 글은 원본 보기에.
 *   ② 웹 화면(노드·다른 컴퓨터): 계정 칸에 적은 게이트웨이 주소(Tailscale 주소)의 OpenClaw 웹 화면 '사용량'(/usage)을 숨은 창으로 읽음.
 *      처음 한 번 '이 브라우저 페어링' → 본체에서 `openclaw pair 코드` 승인(로그인 창). 그 뒤로는 칸 저장소의 기기 토큰으로 붙음.
 *      화면 구조는 12-14 22:1x 데스크톱 크롬의 화면(2026.12.1)에서 직접 봄: 기간별 비용(.cost-window__label/value/meta
 *      선택한 기간 · 오늘 · 최근 7일), 맨 위 요약(.usage-metric-badge), 세션 줄(.session-bar-row: title · meta · value).
 */

/** 'US$532.12' · '$1,234.5' → 532.12 / 못 읽으면 null */
const { T } = require('../../renderer/i18n');   // 화면 글 언어(한국어 · 영어) — renderer/i18n.js
function moneyOf(s) {
  const m = /(-?[\d,]+(?:\.\d+)?)/.exec(String(s || '').replace(/US\$|\$|USD/gi, ' '));
  return m ? Number(m[1].replace(/,/g, '')) : null;
}
/** '812.1M 토큰 · US$17.74 / 일' → '812.1M' */
const tokensOf = (s) => (/([\d.,]+\s*[KMBkmb]?)\s*(토큰|tokens?)/i.exec(String(s || '')) || [])[1]?.replace(/\s+/g, '') || null;
/**
 * 세션 키 → Control UI 대화 주소(게이트웨이 주소 뒤에 붙임). OpenClaw 문서 docs/web/urls.md(2026.12.1):
 *   agent:<id>:main → /chat/<id> · 키 끝이 UUID → /chat/<id>/<UUID 32자(빼기 없이)> · 그 밖 → 마디마다 /chat/<id>/a/b/c
 *   한 마디짜리는 짧은 id로 오해되지 않게 ~key/ 를 앞에. 익명(incognito) 세션은 열 수 없어 null.
 */
function ocKeyPath(key) {
  const m = /^agent:([^:]+):(.+)$/.exec(String(key || ''));
  if (!m) return null;
  const [, agent, rest] = m;
  const enc = encodeURIComponent;
  if (rest === 'main') return `/chat/${enc(agent)}`;
  if (/incognito/i.test(rest)) return null;
  const u = /([0-9a-f]{8})-?([0-9a-f]{4})-?([0-9a-f]{4})-?([0-9a-f]{4})-?([0-9a-f]{12})$/i.exec(rest);
  if (u) return `/chat/${enc(agent)}/${u.slice(1).join('').toLowerCase()}`;
  const segs = rest.split(':').map((x) => (x === '.' ? '~dot' : x === '..' ? '~dotdot' : x.startsWith('~') ? `~${x}` : x)).map(enc);
  return `/chat/${enc(agent)}/${segs.length === 1 ? '~key/' : ''}${segs.join('/')}`;
}
/**
 * 세션 키·이름 → 묶음(12-15 16:08)
 *   텔레그램 그룹 키: agent:<id>:telegram:group:<그룹 id>[:topic:<주제 번호>] — 이름은 OpenClaw가 '그룹 이름 / 주제 이름'으로 붙임
 *   (12-15 크롬: '증류 / 증류진행' = …group:-1005746083439:topic:3 · '쇼핑몰' = …group:-5330422243)
 *   → 그룹은 묶음(project)으로, 주제는 그 묶음 안의 줄 이름으로. 그룹이 아닌 세션은 묶음 없음(화면에서 '일반').
 *   이어진 세션(parent): 그 세션을 띄운 세션의 키 — 명령(sessions --json)의 spawnedBy·parentSessionKey에만 있음
 */
function ocGroupOf(key, title) {
  const m = /^agent:[^:]+:([a-z0-9_-]+):group:([^:]+)(?::topic:([^:]+))?/i.exec(String(key || ''));
  if (!m) return {};
  const [, channel, gid, topic] = m;
  const parts = String(title || '').split(' / ');
  const named = parts.length > 1 && !/^agent:/.test(title);
  const groupName = (named ? parts[0] : (!/^agent:|^[a-z]+:g-?\d/i.test(title || '') && title) || T('그룹 {0}', [String(gid).slice(-4)])).trim();
  const rowTitle = topic ? (named ? parts.slice(1).join(' / ').trim() : T('주제 {0}', [topic])) : T('그룹 대화');
  return { project: `oc-grp:${channel}:${gid}`, projectName: groupName, title: rowTitle, channel };
}
/** 같은 그룹의 줄들은 그룹 이름을 하나로 — 이름을 아는 줄('증류 / 증류진행')의 것을, 모르는 줄('그룹 3439')보다 먼저 */
function ocUnifyGroups(sessions) {
  const best = new Map();
  for (const x of sessions) if (x.project && (!best.has(x.project) || (/^그룹 /.test(best.get(x.project)) && !/^그룹 /.test(x.projectName)))) best.set(x.project, x.projectName);
  return sessions.map((x) => (x.project && best.get(x.project) !== x.projectName ? { ...x, projectName: best.get(x.project) } : x));
}
const OC_UUID_RE = /([0-9a-f]{8})-?([0-9a-f]{4})-?([0-9a-f]{4})-?([0-9a-f]{4})-?([0-9a-f]{12})$/i;
/** 키나 대화 주소 끝의 UUID(빼기 없이 32자) — 없으면 null */
const ocHex = (x) => { const u = OC_UUID_RE.exec(String(x || '').replace(/[?#].*$/, '')); return u ? u.slice(1).join('').toLowerCase() : null; };
/**
 * 대화 주소 → 세션 키(ocKeyPath의 거꾸로). 마디마다 적는 꼴(/chat/main/telegram/group/-533…)만 되돌릴 수 있음.
 *   UUID 꼴(/chat/main/이름-32자)은 키의 가운데 마디를 알 수 없어 null — 그런 세션은 UUID로 맞춤(ocHex).
 */
function ocPathKey(path) {
  const m = /^\/chat\/([^/?#]+)((?:\/[^/?#]+)*)/.exec(String(path || ''));
  if (!m) return null;
  const agent = decodeURIComponent(m[1]);
  let segs = m[2].split('/').filter(Boolean).map(decodeURIComponent);
  if (!segs.length) return `agent:${agent}:main`;
  if (segs[0] === '~key') segs = segs.slice(1);
  else if (segs.length === 1) return null;   // 한 마디 = 짧은 id(UUID) 꼴
  segs = segs.map((x) => (x === '~dot' ? '.' : x === '~dotdot' ? '..' : x.startsWith('~~') ? x.slice(1) : x));
  return segs.length ? `agent:${agent}:${segs.join(':')}` : null;
}
/** 세션 id — UUID가 있으면 그것으로(사용량 화면에 있든 없든 같은 id라 사용자가 정한 이름이 안 풀림), 없으면 키로 */
const ocIdOf = (key, path) => { const hex = ocHex(key) || ocHex(path); return hex ? `oc:u:${hex}` : `oc:${key || ocPathKey(path) || path}`; };
/**
 * 세션 화면의 '업데이트됨' 글 → 밀리초(어림). '2시간 전' · '21시간 전' · '방금' · '3d ago' · ISO 시각. 못 읽으면 null
 */
function ocWhen(s, now = Date.now()) {
  const t = String(s || '').trim();
  if (!t) return null;
  if (/^\d{4}-\d{2}-\d{2}T/.test(t)) { const d = Date.parse(t); return Number.isFinite(d) ? d : null; }
  if (/^(방금|지금|just now|now)$/i.test(t)) return now;
  if (/^(어제|yesterday)$/i.test(t)) return now - 86400000;
  const m = /^(\d+)\s*(초|분|시간|일|주|개월|달|년|s|sec|secs|seconds?|m|min|mins|minutes?|h|hr|hrs|hours?|d|days?|w|wk|weeks?|mo|months?|y|yr|years?)\.?\s*(전|ago)$/i.exec(t);
  if (!m) return null;
  const u = m[2].toLowerCase();
  const ms = /^(초|s)/.test(u) ? 1000
    : /^(분|m(?!o))/.test(u) ? 60000
      : /^(시간|h)/.test(u) ? 3600000
        : /^(일|d)/.test(u) ? 86400000
          : /^(주|w)/.test(u) ? 7 * 86400000
            : /^(개월|달|mo)/.test(u) ? 30 * 86400000
              : 365 * 86400000;
  return now - Number(m[1]) * ms;
}
/**
 * 웹 화면에서 읽은 JSON → 허브 사용량·세션 (함수만 — 시험 test/openclaw.test.js)
 *   세션 차례(12-15 16:11):
 *   names(세션 화면 목록 — 최근 움직인 차례)가 있으면 그 차례가 기준. 사용량 화면 줄(비용 차례, 10줄)은 토큰만 보탬.
 *   사용량 화면에만 있는 이름 있는 세션은 그 뒤에. 세션 화면에 없는 이름 없는 키(지워진 세션)는 뺌.
 *   names가 없으면(세션 화면을 못 읽음) 사용량 화면 줄을 그대로.
 */
function parseOpenclawWeb(j, names = null, base = '', now = Date.now()) {
  const win = Array.isArray(j?.win) ? j.win : [];
  // 차례가 정해져 있음: [선택한 기간(기본 30일) · 오늘 · 최근 7일] — 글이 다른 말(영어 화면)이어도 차례로 잡고, 이름이 맞으면 이름으로
  const by = (re, i) => win.find((w) => re.test(w.label)) || win[i] || null;
  const cell = (w, label) => (w && moneyOf(w.value) != null ? { label, cost: moneyOf(w.value), costText: w.value, tokens: tokensOf(w.meta) } : { label, cost: null, costText: '', tokens: null });
  const costs = {
    today: cell(by(/^(오늘|today)$/i, 1), '오늘'),
    week: cell(by(/7\s*일|7\s*d|7 days/i, 2), '7일'),
    month: cell(by(/선택|selected|range/i, 0), '30일'),
  };
  const rows = (Array.isArray(j?.rows) ? j.rows : []).filter((r) => r && (r.title || r.key));
  const hasNames = Array.isArray(names) && names.length > 0;
  const detailOf = (r) => {
    const meta = String(r?.meta || '').split('·').map((x) => x.trim()).filter(Boolean);
    const model = meta.find((x) => /claude|gpt|gemini|sonnet|opus|haiku|llama|qwen|mistral|fable/i.test(x)) || '';
    const channel = meta.find((x) => /^(telegram|slack|discord|whatsapp|imessage|signal|web|cli|line|kakao)/i.test(x)) || '';
    return [channel, model].filter(Boolean).join(' · ');
  };
  // 세션 한 줄 — key: 세션 키(모르면 ''), path: 대화 주소(없으면 열지 않음), row: 사용량 화면 줄(토큰), at: 마지막 움직임(어림)
  const make = ({ key, path, title, row, at }) => {
    const grp = ocGroupOf(key, title);
    return { id: key || path ? ocIdOf(key, path) : `oc:${title}`, kind: 'openclaw', title: String(grp.title || title).slice(0, 80), state: 'stopped', at: at || null, ...(at ? { atApprox: true } : {}),
      ...(grp.project ? { project: grp.project, projectName: grp.projectName } : {}),
      ...(base && path ? { url: `${base}${path}` } : { noGo: true }),
      tail: String(row?.value || '').slice(0, 10), detail: detailOf(row) };
  };
  if (!hasNames) {
    return { costs, sessions: ocUnifyGroups(rows.map((r) => { const key = String(r.key || ''); return make({ key, path: ocKeyPath(key), title: r.title || key, row: r }); })) };
  }
  const used = new Set();
  const sessions = names.map((n) => {
    const path = String(n.h).replace(/[?#].*$/, '');
    const hex = ocHex(path);
    const row = rows.find((r) => { const k = String(r.key || ''); return (hex && ocHex(k) === hex) || ocKeyPath(k) === path; });
    if (row) used.add(row);
    return make({ key: String(row?.key || '') || ocPathKey(path) || '', path, title: n.t, row, at: ocWhen(n.w, now) });
  });
  for (const r of rows) {
    if (used.has(r)) continue;
    const key = String(r.key || '');
    // 사용량 화면은 이름 없는 세션을 키 그대로 보임('agent:main:f4361c0…') — 세션 화면에도 없으면 지워진 세션(기록만 30일 남음, 열면 '세션을 찾을 수 없음')
    if (!r.title || r.title === key || /^agent:/.test(r.title)) continue;
    sessions.push(make({ key, path: ocKeyPath(key), title: r.title, row: r }));
  }
  return { costs, sessions: ocUnifyGroups(sessions) };
}

/** 글 안의 첫 JSON 덩어리 */
function jsonIn(text) {
  const s = String(text || ''); const a = s.indexOf('{'); const b = s.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(s.slice(a, b + 1)); } catch { return null; }
}
/**
 * 명령 JSON에서 비용 합계 찾기 — 모양을 직접 보지 못해 느슨하게: 맨 위 ok:false면 실패, 'total…cost…'·'cost' 꼴의 숫자 칸을 앞에서부터.
 *   못 찾으면 null(→ 웹 화면으로 넘어감)
 */
function costInCli(j) {
  if (!j || j.ok === false) return null;
  const seen = new Set();
  const walk = (o, depth) => {
    if (!o || typeof o !== 'object' || depth > 4 || seen.has(o)) return null; seen.add(o);
    for (const k of ['totalCost', 'totalCostUsd', 'costUsd', 'cost', 'usd']) if (typeof o[k] === 'number') return o[k];
    for (const k of ['totals', 'total', 'summary', 'result', 'data']) { const v = walk(o[k], depth + 1); if (v != null) return v; }
    return null;
  };
  return walk(j, 0);
}
/** 명령 JSON의 토큰 합계 → '812.1M' 꼴 글(없으면 null) */
function tokensInCli(j) {
  const t = j?.totals?.totalTokens ?? j?.total?.tokens ?? j?.totalTokens ?? j?.tokens?.total ?? null;
  if (typeof t !== 'number') return null;
  return t >= 1e9 ? `${(t / 1e9).toFixed(1)}B` : t >= 1e6 ? `${(t / 1e6).toFixed(1)}M` : t >= 1e3 ? `${(t / 1e3).toFixed(1)}K` : String(t);
}
/** 명령 세션 목록 JSON → 세션 항목(제목이 없으면 세션 키의 끝) */
function sessionsInCli(j) {
  const list = Array.isArray(j?.sessions) ? j.sessions : [];
  return ocUnifyGroups(list.slice(0, 30).map((s) => {
    const title = s.displayName || s.label || s.derivedTitle || s.title || String(s.key || '').split(':').slice(-1)[0] || T('(제목 없음)');
    const at = Number(s.updatedAt) || Date.parse(s.updatedAt || '') || null;
    const grp = ocGroupOf(s.key, title);
    const parent = s.spawnedBy || s.parentSessionKey || '';
    return {
      id: s.key ? ocIdOf(s.key, null) : `oc:${title}`, key: s.key || '', kind: 'openclaw', title: String(grp.title || title).slice(0, 80),
      state: s.hasActiveRun ? 'running' : 'stopped', at: Number.isFinite(at) ? at : null, noGo: true,
      ...(grp.project ? { project: grp.project, projectName: grp.projectName } : {}), ...(parent ? { parent: ocIdOf(parent, null) } : {}),
      detail: [s.modelDisplayName || s.model || ''].filter(Boolean).join(' · '),
    };
  }).sort((a, b) => ((a.state === 'running' ? 0 : 1) - (b.state === 'running' ? 0 : 1)) || ((b.at || 0) - (a.at || 0))));   // 도는 것 먼저 · 최근 움직인 차례(12-15 16:11)
}

// 웹 화면(Control UI)의 화면 길 이름 — 주소창에서 통째로 붙여 넣은 주소(…/chat/main 등)를 게이트웨이 뿌리로 되돌릴 때 씀.
//   12-15 01:46 — 기록: 주소가 …/chat/main/usage가 되어 비용 화면이 안 열림(paired는 true)
const OPENCLAW_UI_ROUTES = new Set(['chat', 'usage', 'sessions', 'overview', 'channels', 'instances', 'cron', 'skills', 'nodes',
  'config', 'logs', 'debug', 'agents', 'automation', 'automations', 'settings', 'inbox', 'customize', 'pair']);
/**
 * 게이트웨이 주소 다듬기: 'macbookair.tailxxxx.ts.net' → 'https://macbookair.tailxxxx.ts.net' (끝의 / 뺌). 틀리면 ''
 *   https:// 붙이기, 뒤 / 빼기, 화면 길(/chat/… 등)이 붙어 있으면 그 앞까지만(basePath는 남김)
 */
function normalizeGatewayUrl(s) {
  let u = String(s || '').trim();
  if (!u) return '';
  if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
  try {
    const x = new URL(u);
    const parts = x.pathname.split('/').filter(Boolean);
    const cut = parts.findIndex((p) => OPENCLAW_UI_ROUTES.has(p.toLowerCase()));
    const keep = cut >= 0 ? parts.slice(0, cut) : parts;
    return `${x.protocol}//${x.host}${keep.length ? '/' + keep.join('/') : ''}`;
  } catch { return ''; }
}

module.exports = {
  moneyOf, ocKeyPath, ocGroupOf, ocPathKey, ocWhen, parseOpenclawWeb,
  jsonIn, costInCli, tokensInCli, sessionsInCli, normalizeGatewayUrl,
};
