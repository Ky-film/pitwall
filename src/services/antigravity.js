'use strict';
/**
 * src/services/antigravity.js — Antigravity 사용량 · 대화 목록: 이 컴퓨터의 명령줄 도구 `agy`를 돌려 그 글을 읽는다.
 *
 * 누가 부르나: services/table.js(SERVICES.antigravity.fetch) · src/main/ipc/agy.js(agyCandidates — src/services.js 입구로)
 *   · 시험 test/services.test.js(parseAntigravityText).
 * 조심할 것: 로그인 창이 없다 — 안티그래비티 앱 · agy가 가진 로그인을 그대로 씀. 기록 · 원본 보기에 남기는 글은 이메일을 가린다.
 *   agy 글 모양은 판마다 달라 세 꼴(표 · 묶음 제목 · 느슨하게)을 차례로 해 본다 — 정규식을 고칠 때 시험의 글 예를 같이.
 *
 * ▣ 안티그래비티: 이 PC의 `agy usage`를 실행해 글을 읽음(로그인은 안티그래비티 앱·agy가 가진 것을 그대로 씀 — 허브는 로그인 창이 없음).
 *   agy 자리: PATH → %LOCALAPPDATA%\agy\bin\agy.exe. 색 글자 끔(NO_COLOR). 20초 제한.
 */
const { T } = require('../../renderer/i18n');   // 화면 글 언어(한국어 · 영어) — renderer/i18n.js
const { authError } = require('./hidden-page');
const { cliEnv, findCli } = require('./cli-env');

/** 'Refreshes in 6d 11h 59m' 같은 남은 시간 글 → 밀리초(없으면 null) */
function antigravityDuration(s) {
  const m = /(?:Refreshes|Resets?|Renews?)\s+in\s+((?:\d+\s*[dhms]\s*)+)/i.exec(s);
  if (!m) return null;
  let ms = 0;
  for (const [, n, u] of m[1].matchAll(/(\d+)\s*([dhms])/gi)) ms += Number(n) * { d: 86400000, h: 3600000, m: 60000, s: 1000 }[u.toLowerCase()];
  return ms || null;
}
/**
 * `agy usage`(셸에서)의 표 꼴 — 2026-12-12 개발자 PC agy 1.5.30에서 확인:
 *   Quota:
 *   Gemini Models          Weekly Limit Remaining     63%   2026-12-19 10:54 KST
 *   Gemini Models          Five Hour Limit Remaining  7%    2026-12-13 00:13 KST
 *   Claude and GPT models  Weekly Limit Remaining     100%
 *   (다 남은 칸은 시각이 없음)
 */
const TZ_OFFSET = { KST: '+09:00', JST: '+09:00', UTC: 'Z', GMT: 'Z', PST: '-08:00', PDT: '-07:00', EST: '-05:00', EDT: '-04:00', CET: '+01:00', CEST: '+02:00' };
/** agy 표의 날짜(d) · 시각(t) · 시간대 약어(tz — TZ_OFFSET의 KST · PST 등)를 ms로 — 모르는 시간대면 이 PC 현지 시각으로 보고, 읽지 못하면 null */
function parseAgyTime(d, t, tz) {
  const off = TZ_OFFSET[String(tz || '').toUpperCase()];
  const ms = Date.parse(`${d}T${t}:00${off || ''}`);   // 모르는 시간대면 이 PC 현지 시각으로
  return Number.isFinite(ms) ? ms : null;
}
/**
 * agy 한도 표 글 → 모델 묶음별 { name, session, weekly } — 줄 꼴 '이름 Weekly|Five Hour Limit Remaining N% [날짜 시각 시간대]'. 표는 '남은 %'라 percent에는 100 − 남은 값(사용률)을
 *   저장
 */
function parseAgyTable(s) {
  const groups = new Map();
  for (const m of s.matchAll(/^\s*(.+?)\s{2,}(Weekly|Five Hour)\s+Limit\s+Remaining\s+(\d+(?:\.\d+)?)\s*%(?:\s+(\d{4}-\d{2}-\d{2})\s+(\d{1,2}:\d{2})(?:\s+([A-Za-z]{2,5}))?)?/gim)) {
    const raw = m[1].trim();
    const name = /gemini/i.test(raw) ? 'Gemini' : /claude|gpt/i.test(raw) ? 'Claude·GPT' : raw.replace(/\s*models?$/i, '');
    const g = groups.get(name) || { name, session: { state: 'unknown' }, weekly: { state: 'unknown' } };
    const left = Math.max(0, Math.min(100, Number(m[3])));
    g[/weekly/i.test(m[2]) ? 'weekly' : 'session'] = {
      state: 'ok', percent: Math.round((100 - left) * 100) / 100, resetsAt: m[4] ? parseAgyTime(m[4], m[5], m[6]) : null,
    };
    groups.set(name, g);
  }
  return [...groups.values()];
}

/**
 * 안티그래비티 — 명령줄 도구 `agy usage`(또는 대화 안 /usage)의 글 (2026-12-12 개발자 PC, agy 1.5.30 화면으로 확인)
 *   Models & Quota / Account: …
 *   GEMINI MODELS / Models within this group: …
 *     Weekly Limit Remaining  [████░░] 62.51%  Refreshes in 6d 11h 59m
 *     Five Hour Limit Remaining  [█░░░] 6.91%  Refreshes in 1h 18m
 *   CLAUDE AND GPT MODELS / … Weekly 100.00% Quota available · Five Hour 100.00% Quota available
 *   '남은 %'라서 다른 칸과 같게 '쓴 % = 100 − 남은 %'로 바꿈. 색 글자(ANSI)는 지우고 읽음.
 *   돌려주는 것: { plan, planLabel, accountName, usage: { session, weekly, groups } } — session · weekly = 첫 묶음(Gemini)
 */
function parseAntigravityText(text, now = Date.now()) {
  const s = String(text || '').replace(/\u001b\[[0-9;?]*[ -\/]*[@-~]/g, '').replace(/\r/g, '');
  const table = parseAgyTable(s);
  if (table.length) {
    const acct0 = /Account:\s*(\S+@\S+)/.exec(s);
    return {
      plan: null, planLabel: null, accountName: acct0 ? acct0[1].split('@')[0] : null,
      usage: { session: table[0].session, weekly: table[0].weekly, groups: table },
    };
  }
  const acct = /Account:\s*(\S+@\S+)/.exec(s);
  // 묶음: 대문자 제목 줄('GEMINI MODELS' · 'CLAUDE AND GPT MODELS') 사이 구간
  const heads = [...s.matchAll(/^\s*([A-Z][A-Za-z &]+MODELS)\s*:?\s*$/gim)];
  const groups = heads.map((h, i) => {
    const seg = s.slice(h.index, i + 1 < heads.length ? heads[i + 1].index : undefined);
    const cell = (title) => {
      const k = seg.search(new RegExp(title + '\\s+Limit\\s+Remaining', 'i'));
      if (k < 0) return { state: 'unknown' };
      const part = seg.slice(k, k + 400).split(/\n\s*\n/)[0] + '\n' + seg.slice(k, k + 400).split('\n').slice(0, 4).join('\n');
      const p = /(\d+(?:\.\d+)?)\s*%/.exec(part);
      if (!p) return { state: 'unknown' };
      const left = Math.max(0, Math.min(100, Number(p[1])));
      const d = antigravityDuration(part);
      return { state: 'ok', percent: Math.round((100 - left) * 100) / 100, resetsAt: d ? now + d : null };
    };
    const raw = h[1].trim();
    const name = /GEMINI/i.test(raw) ? 'Gemini' : /CLAUDE|GPT/i.test(raw) ? 'Claude·GPT' : raw.replace(/\s*MODELS:?$/i, '').toLowerCase();
    return { name, session: cell('Five\\s+Hour'), weekly: cell('Weekly') };
  });
  const found = groups.filter((g) => g.session.state === 'ok' || g.weekly.state === 'ok');
  const all = found.length ? groups : parseAgyLoose(s, now);   // 두 꼴 다 아니면 느슨하게(판이 바뀌어 글 모양이 달라도)
  const first = all[0] || { session: { state: 'unknown' }, weekly: { state: 'unknown' } };
  const plan = /\(Google AI (Ultra|Pro|Plus)\)/i.exec(s);
  return {
    plan: plan ? plan[1] : null, planLabel: plan ? ({ ultra: T('울트라'), pro: T('프로'), plus: T('플러스') })[plan[1].toLowerCase()] : null,
    accountName: acct ? acct[1].split('@')[0] : null,
    usage: { session: first.session, weekly: first.weekly, groups: all },
  };
}

/**
 * agy usage 글을 모양에 덜 기대어 읽기 (12-13 11:11 노트북 Antigravity CLI 1.5.30: 로그인 뒤 글이 알던 두 꼴과 달라 못 읽음)
 *   줄마다 '주간·5시간(Weekly · Five Hour · 5h · Daily)' 말이 있고 그 줄이나 아래 3줄 안에 %가 있으면 한 칸.
 *   '남은(Remaining·left·available)'이면 쓴 % = 100 - 남은 %, 아니면(used) 그대로. 묶음 = 그 위에서 가장 가까운 'model' 들어간 제목 줄.
 */
function parseAgyTabs(s) {
  const groups = new Map();
  for (const ln of s.split('\n')) {
    const c = ln.split('\t').map(x => x.trim());
    if (c.length < 3) continue;
    const kind = /weekly|week/i.test(c[1]) ? 'weekly' : /five[\s-]*hour|5[\s-]*h/i.test(c[1]) ? 'session' : null;
    const p = /^(\d+(?:\.\d+)?)\s*%$/.exec(c[2]);
    if (!kind || !p) continue;
    const name = /gemini/i.test(c[0]) ? 'Gemini' : /claude|gpt/i.test(c[0]) ? 'Claude·GPT' : c[0].replace(/\s*models?$/i, '') || 'Antigravity';
    const g = groups.get(name) || { name, session: { state: 'unknown' }, weekly: { state: 'unknown' } };
    const v = Math.max(0, Math.min(100, Number(p[1])));
    const left = /remain|left|available/i.test(c[1]) && !/used/i.test(c[1]);
    const at = c[3] ? Date.parse(c[3]) : NaN;
    g[kind] = { state: 'ok', percent: Math.round((left ? 100 - v : v) * 100) / 100, resetsAt: Number.isFinite(at) ? at : null };
    groups.set(name, g);
  }
  return [...groups.values()];
}
/**
 * agy 글이 표 꼴이 아닐 때의 느슨한 읽기 — 먼저 탭 구분 기록(parseAgyTabs), 없으면 줄마다 주간 / 5시간 낱말과 %를 찾아 묶음별로 모음('남은'이 든 글이면 100 − 값). 리셋 시각은 날짜가 있으면 그것, 아니면 '몇 시간 뒤' 글을
 *   now에 더함
 */
function parseAgyLoose(s, now) {
  const tabs = parseAgyTabs(s);   // 12-13 노트북 기록: 줄마다 '모델 묶음⇥한도 이름⇥남은 %⇥리셋 시각(ISO)'
  if (tabs.length) return tabs;
  const lines = s.split('\n');
  const groups = new Map();
  let head = 'Antigravity';
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    if (/models?\b/i.test(ln) && !/%/.test(ln) && !/within this group/i.test(ln) && ln.trim().length < 60) head = ln.trim();
    const kind = /weekly|week|주간/i.test(ln) ? 'weekly' : /five[\s-]*hour|5[\s-]*h(ou)?r?\b|5시간|daily|session/i.test(ln) ? 'session' : null;
    if (!kind) continue;
    const win = lines.slice(i, i + 4).join('\n');
    const p = /(\d+(?:\.\d+)?)\s*%/.exec(win);
    if (!p) continue;
    const left = /remain|left|available|남은/i.test(win) && !/used|사용/i.test(win);
    const v = Math.max(0, Math.min(100, Number(p[1])));
    const name = /gemini/i.test(head) ? 'Gemini' : /claude|gpt/i.test(head) ? 'Claude·GPT' : head.replace(/\s*models?\s*:?$/i, '') || 'Antigravity';
    const g = groups.get(name) || { name, session: { state: 'unknown' }, weekly: { state: 'unknown' } };
    if (g[kind].state === 'ok') continue;
    const d = antigravityDuration(win);
    const at = /(\d{4}-\d{2}-\d{2})\s+(\d{1,2}:\d{2})(?:\s+([A-Za-z]{2,5}))?/.exec(win);
    g[kind] = { state: 'ok', percent: Math.round((left ? 100 - v : v) * 100) / 100, resetsAt: at ? parseAgyTime(at[1], at[2], at[3]) : d ? now + d : null };
    groups.set(name, g);
  }
  return [...groups.values()];
}

/**
 * agy conversations list 글 → 세션 항목. 표: ID · 크기 · 바뀐 시각 · 상태(active/idle) · 제목 (문서 antigravity.google/docs/cli/conversations)
 *   글 모양을 직접 보지 못해 느슨하게: 'active'나 'idle'이 든 줄에서 첫 낱말 = id, 상태 뒤 = 제목, 시각은 찾으면.
 */
function parseAgyConversations(text, now = Date.now()) {
  const out = [];
  for (const ln of String(text || '').replace(/\u001b\[[0-9;?]*[ -\/]*[@-~]/g, '').split(/\r?\n/)) {
    const m = /^\s*[│|]?\s*(\S+)\s+(.*?)\b(active|idle)\b\s*[│|]?\s*(.*?)\s*[│|]?\s*$/i.exec(ln);
    if (!m || /^id$/i.test(m[1])) continue;
    const mid = m[2];
    let at = null;
    const iso = /(\d{4}-\d{2}-\d{2})[ T](\d{1,2}:\d{2})/.exec(mid);
    const rel = /(\d+)\s*(s|sec|m|min|h|hr|hour|d|day|w|week)s?\b[^|│]*ago/i.exec(mid);
    if (iso) at = Date.parse(`${iso[1]}T${iso[2].padStart(5, '0')}:00`);
    else if (rel) at = now - Number(rel[1]) * ({ s: 1e3, m: 6e4, h: 36e5, d: 864e5, w: 6048e5 })[rel[2][0].toLowerCase()];
    else if (/just now|now/i.test(mid)) at = now;
    out.push({
      id: `agy:${m[1]}`, kind: 'agy', title: String(m[4] || T('(제목 없음)')).replace(/[│|]\s*$/, '').trim().slice(0, 60) || T('(제목 없음)'),
      state: /active/i.test(m[3]) ? 'running' : 'stopped', at, noGo: true,
    });
  }
  return out;
}

/** agy 실행 파일 자리 — 설치 스크립트가 넣는 %LOCALAPPDATA%\agy\bin 먼저(허브가 켜진 뒤 깔면 PATH에 아직 없음), 그다음 PATH */
function agyCandidates() {
  const path = require('path'), fs = require('fs');
  const out = [];
  if (process.env.LOCALAPPDATA) for (const f of ['agy.exe', 'agy.cmd']) { const p = path.join(process.env.LOCALAPPDATA, 'agy', 'bin', f); if (fs.existsSync(p)) out.push(p); }
  // 맥·리눅스: 공식 설치 스크립트(install.sh)는 ~/.local/bin 에 넣음. Finder로 켠 앱은 PATH가 짧아서(/usr/bin 등) 자리를 직접 봄
  const home = process.env.HOME || require('os').homedir();
  if (process.platform !== 'win32' && home) {
    for (const d of [path.join(home, '.local', 'bin'), '/opt/homebrew/bin', '/usr/local/bin', path.join(home, 'bin')]) {
      const p = path.join(d, 'agy'); if (fs.existsSync(p)) out.push(p);
    }
  }
  out.push('agy');
  return out;
}

let agyLogged = false, agyListLogged = false;
/** 이 컴퓨터의 agy를 자리마다 차례로 돌려 사용량 · 대화 목록을 읽음. 못 읽으면 code AGY_MISSING · AGY_NOT_READY · AUTH 오류 */
async function fetchAntigravity() {
  const { execFile } = require('child_process');
  const cands = [...new Set([...agyCandidates().filter((x) => require('path').isAbsolute(x)), ...await findCli(process.platform === 'win32' ? ['agy.exe', 'agy.cmd'] : ['agy']), 'agy'])];
  let lastErr = null;
  for (const bin of cands) {
    try {
      const env = await cliEnv(bin);   // 사용자 PATH를 붙인 환경(cli-env.js)
      const out = await new Promise((resolve, reject) => {
        execFile(bin, ['usage'], { timeout: 20000, windowsHide: true, maxBuffer: 1 << 20, env, shell: /\.cmd$/i.test(bin) },
          (err, stdout, stderr) => (err && !stdout ? reject(Object.assign(err, { stderr })) : resolve(`${stdout || ''}\n${stderr || ''}`)));
      });
      const r = parseAntigravityText(out);
      // 켤 때 한 번은 agy 글을 기록에 남김(이메일 가림) — 판마다 글 모양이 달라 리셋 시각 등을 맞춰 읽으려고 (12-13)
      if (!agyLogged) { agyLogged = true; console.log('[안티그래비티] agy usage 글(켤 때 한 번):', JSON.stringify(out.replace(/\S+@\S+/g, '(이메일)').slice(0, 1500))); }
      if (r.usage.groups.length) {
        // 대화 목록(12-13 11:51) — agy conversations list. 실패해도 사용량은 그대로
        let sessions = null;
        try {
          const lst = await new Promise((resolve) => execFile(bin, ['conversations', 'list', '--limit', '15'],
            { timeout: 15000, windowsHide: true, maxBuffer: 1 << 20, env, shell: /\.cmd$/i.test(bin) },
            (err, stdout, stderr) => resolve(`${stdout || ''}\n${err ? stderr || '' : ''}`)));
          sessions = parseAgyConversations(lst);
          if (!agyListLogged) {
            agyListLogged = true;
            console.log('[안티그래비티] conversations list 글(켤 때 한 번):', JSON.stringify(lst.replace(/\S+@\S+/g, '(이메일)').slice(0, 1500)), '→', sessions.length, '개');
          }
        } catch { /* 없음 */ }
        return { ...r, accountName: r.accountName || 'Antigravity', orgName: '', raw: { text: out.replace(/\S+@\S+/g, '(이메일)').slice(0, 4000) }, sessions };
      }
      if (/log ?in|sign ?in|auth|credential|token/i.test(out)) throw authError('안티그래비티');
      // 숫자 줄이 없음 — 로그인 전이거나 처음 설정을 안 한 것으로 봄(로그인 단계 안내) · 읽은 글은 원본 보기에
      lastErr = Object.assign(new Error(T('agy에서 사용량을 읽지 못했어요. 로그인이 필요할 수 있어요')), { code: 'AGY_NOT_READY', raw: out.slice(0, 4000) });
    } catch (e) {
      if (e.code === 'AUTH') throw e;
      // 없는 자리(ENOENT)는 '없음'으로 치되, 앞 자리에서 실제로 돌다 난 오류가 있으면 그것을 남김
      //   (12-13 11:06 노트북: %LOCALAPPDATA%\agy\bin\agy.exe는 깔렸는데 그 오류를 뒤의 PATH 'agy'(ENOENT)가 덮어 '아직 없어요'로 보였음)
      if (e.code === 'ENOENT') { if (!lastErr) lastErr = Object.assign(new Error(T('Antigravity 명령줄 도구(agy)가 없어요')), { code: 'AGY_MISSING' }); }
      else if (!lastErr || lastErr.code === 'AGY_MISSING') {
        const why = String(e.stderr || e.message || e).replace(/\S+@\S+/g, '(이메일)').trim().split('\n').slice(-3).join(' / ').slice(0, 300);
        lastErr = Object.assign(new Error(T('agy 실행 오류: {0}', [why])), { code: 'AGY_NOT_READY', raw: String(e.stdout || '') + '\n' + String(e.stderr || '') });
      }
    }
  }
  throw lastErr || new Error(T('agy 실행 실패'));
}

module.exports = { parseAntigravityText, parseAgyConversations, agyCandidates, fetchAntigravity };
