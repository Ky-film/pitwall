'use strict';
/**
 * local-sessions.js — 이 컴퓨터에서 돌린 코드 대화(Claude Code · Codex — 터미널·데스크톱 앱·편집기 확장 모두 같은 폴더에 남음)를 세션 목록에 보탠다.
 *
 * ▣ 읽는 것 — 제목과 시각만. 대화 내용은 읽지도 남기지도 않는다.
 *   - Claude Code : ~/.claude/projects/<폴더>/<대화 id>.jsonl
 *       · 제목   = 파일 안의 제목 줄('ai-title'·'custom-title'·'summary')만 골라 읽음. 없으면 '(제목 없음)'
 *       · 폴더   = 줄에 적힌 "cwd" 값 하나(프로젝트 묶음 이름으로 씀)
 *       · 시각   = 파일을 마지막으로 고친 시각
 *     어느 계정의 대화인지는 ~/.claude.json 의 organizationUuid 하나만 읽어 맞춘다(이메일·토큰은 읽지 않음).
 *   - Codex       : ~/.codex/sessions/연/월/일/rollout-*.jsonl
 *       · 제목이 따로 없어 폴더 이름을 제목으로 씀. 시각 = 파일을 마지막으로 고친 시각
 *
 * ▣ 돌려주는 세션 한 줄: { id, kind:'local', title, state:'stopped', at, noGo:true, local:true, host, project, projectName }
 *   - state는 늘 'stopped' — 파일 시각만으로는 '작업 중'을 확실히 알 수 없어, 틀린 '끝났어요' 알림이 뜨지 않게.
 *
 * 누가 부르나: src/poller.js(세션 목록에 보탬) · src/main/background.js(pickRemoteLocal — 다른 컴퓨터 대화) · 시험 test/local.test.js.
 * 조심할 것: 안전: 대화 내용 · 이메일 · 토큰은 읽지 않는다(제목 줄과 organizationUuid 하나만).
 */

const { T } = require('../renderer/i18n');   // 화면 글 언어(한국어 · 영어) — renderer/i18n.js
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');

const MAX_PER_TOOL = 15;          // 도구마다 가장 새것 15개까지
const HEAD_BYTES = 64 * 1024;     // 폴더(cwd)를 찾을 앞부분
const TAIL_BYTES = 1024 * 1024;   // 제목 줄을 찾을 뒷부분(제목은 대화가 길어지면 뒤에 다시 적힘)
const TITLE_TYPES = [['ai-title', 'aiTitle'], ['custom-title', 'customTitle'], ['summary', 'summary']];

const cache = new Map();          // 파일 경로 → { key: '시각:크기', title, cwd }

/** 파일의 한 구간을 글로 읽기(없거나 못 읽으면 빈 글) */
async function readPart(file, start, length) {
  let fh;
  try {
    fh = await fsp.open(file, 'r');
    const buf = Buffer.alloc(length);
    const { bytesRead } = await fh.read(buf, 0, length, Math.max(0, start));
    return buf.toString('utf8', 0, bytesRead);
  } catch { return ''; } finally { try { await fh?.close(); } catch { /* 이미 닫힘 */ } }
}

/** 글에서 "cwd":"…" 값 하나만 꺼냄(JSON 문자열 풀기 포함) */
function pickCwd(text) {
  const m = /"cwd"\s*:\s*("(?:[^"\\]|\\.)*")/.exec(text);
  if (!m) return '';
  try { return String(JSON.parse(m[1]) || ''); } catch { return ''; }
}

/** 제목 줄만 골라 가장 뒤의 제목을 돌려줌 — 다른 줄(대화 내용)은 풀어 보지 않는다 */
function pickTitle(text) {
  let title = '';
  for (const line of text.split('\n')) {
    if (line.length > 4000 || line[0] !== '{') continue;          // 제목 줄은 짧다 — 긴 줄(내용)은 건너뜀
    const head = line.slice(0, 80);
    const hit = TITLE_TYPES.find(([t]) => head.includes(`"type":"${t}"`));
    if (!hit) continue;
    try { const v = JSON.parse(line)[hit[1]]; if (typeof v === 'string' && v.trim()) title = v.trim(); } catch { /* 잘린 줄 */ }
  }
  return title.replace(/\s+/g, ' ').slice(0, 120);
}

/** 글에서 "이름":"값" 하나만 꺼냄(짧은 값만) */
function pickField(text, name) {
  const m = new RegExp(`"${name}"\\s*:\\s*"([^"\\\\]{1,60})"`).exec(text);
  return m ? m[1] : '';
}

/**
 * 어디서 돌린 대화인지: 'cli'(터미널) · 'app'(데스크톱 앱) · 'ide'(편집기 확장) · ''(모름)
 *   Claude Code는 줄의 "entrypoint", Codex는 첫 줄의 "originator" 값으로 가른다 — 값 이름은 판마다 달라 낱말로 어림한다.
 */
function viaOf(raw) {
  const v = String(raw || '').toLowerCase();
  if (!v) return '';
  if (/vscode|jetbrains|ide|cursor|zed|xcode/.test(v)) return 'ide';
  if (/desktop|cowork|app/.test(v)) return 'app';
  if (/cli|tui|exec|terminal/.test(v)) return 'cli';
  return '';
}

const baseName = (p) => String(p || '').replace(/[\\/]+$/, '').split(/[\\/]/).pop() || '';

/** 폴더 안의 *.jsonl 을 { file, mtimeMs, size }로 */
async function listJsonl(dir) {
  let names = [];
  try { names = await fsp.readdir(dir, { withFileTypes: true }); } catch { return []; }
  const out = [];
  await Promise.all(names.filter(d => d.isFile() && d.name.endsWith('.jsonl')).map(async (d) => {
    try { const st = await fsp.stat(path.join(dir, d.name)); out.push({ file: path.join(dir, d.name), mtimeMs: st.mtimeMs, size: st.size }); } catch { /* 사라진 파일 */ }
  }));
  return out;
}

/** Claude Code 대화들 */
async function readClaudeCode(home, sinceMs, host) {
  const root = path.join(home, '.claude', 'projects');
  let dirs = [];
  try { dirs = (await fsp.readdir(root, { withFileTypes: true })).filter(d => d.isDirectory()); } catch { return []; }
  let files = [];
  for (const d of dirs) files = files.concat(await listJsonl(path.join(root, d.name)));
  files = files.filter(f => f.mtimeMs >= sinceMs && f.size > 0).sort((a, b) => b.mtimeMs - a.mtimeMs).slice(0, MAX_PER_TOOL);
  const out = [];
  for (const f of files) {
    const key = `${Math.round(f.mtimeMs)}:${f.size}`;
    let c = cache.get(f.file);
    if (!c || c.key !== key) {
      const head = await readPart(f.file, 0, Math.min(HEAD_BYTES, f.size));
      const tail = f.size > HEAD_BYTES ? await readPart(f.file, f.size - TAIL_BYTES, Math.min(TAIL_BYTES, f.size)) : head;
      c = { key, title: pickTitle(tail) || pickTitle(head) || (c && c.title) || '', cwd: pickCwd(head) || (c && c.cwd) || '', via: viaOf(pickField(head, 'entrypoint')) || (c && c.via) || '' };
      cache.set(f.file, c);
    }
    const id = path.basename(f.file, '.jsonl');
    out.push({
      id: `lc:${host}:${id}`, kind: 'local', tool: 'claude-code', title: c.title || T('(제목 없음)'), state: 'stopped',
      at: Math.round(f.mtimeMs), noGo: true, local: true, host, via: c.via || '',
      project: c.cwd ? `dir:${host}:${c.cwd}` : `dir:${host}:${path.basename(path.dirname(f.file))}`,
      projectName: baseName(c.cwd) || 'Claude Code',
    });
  }
  return out;
}

/** Codex 대화들 — 연/월/일 폴더를 새것부터 훑는다 */
async function readCodex(home, sinceMs, host) {
  const root = path.join(home, '.codex', 'sessions');
  const desc = async (dir) => { try { return (await fsp.readdir(dir, { withFileTypes: true })).filter(d => d.isDirectory()).map(d => d.name).sort().reverse(); } catch { return []; } };
  let files = [];
  outer:
  for (const y of await desc(root)) for (const m of await desc(path.join(root, y))) for (const d of await desc(path.join(root, y, m))) {
    const got = await listJsonl(path.join(root, y, m, d));
    files = files.concat(got);
    // 날짜 폴더는 '시작한 날' 기준 — 넉넉히 30개를 모았거나 폴더 날짜가 기간보다 이틀 넘게 앞서면 그만
    const dayMs = Date.parse(`${y}-${m}-${d}T00:00:00`);
    if (files.length >= 30 || (Number.isFinite(dayMs) && dayMs < sinceMs - 2 * 86400000)) break outer;
  }
  files = files.filter(f => f.mtimeMs >= sinceMs && f.size > 0).sort((a, b) => b.mtimeMs - a.mtimeMs).slice(0, MAX_PER_TOOL);
  const out = [];
  for (const f of files) {
    let c = cache.get(f.file);
    if (!c) { const head = await readPart(f.file, 0, Math.min(HEAD_BYTES, f.size)); c = { key: '', title: '', cwd: pickCwd(head), via: viaOf(pickField(head, 'originator')) }; cache.set(f.file, c); }
    const name = baseName(c.cwd);
    out.push({
      id: `lx:${host}:${path.basename(f.file, '.jsonl').slice(-36)}`, kind: 'local', tool: 'codex',
      title: name ? `${name} (Codex)` : T('Codex 대화'), state: 'stopped',
      at: Math.round(f.mtimeMs), noGo: true, local: true, host, via: c.via || '',
      project: c.cwd ? `dir:${host}:${c.cwd}` : '', projectName: name || undefined,
    });
  }
  return out;
}

/** Claude Code가 로그인한 조직 id (어느 Claude 칸에 붙일지 맞추는 데만 씀) */
async function readClaudeOrg(home) {
  try {
    const st = await fsp.stat(path.join(home, '.claude.json'));
    if (st.size > 20 * 1024 * 1024) return '';
    const m = /"organizationUuid"\s*:\s*"([0-9a-fA-F-]{8,})"/.exec(await fsp.readFile(path.join(home, '.claude.json'), 'utf8'));
    return m ? m[1] : '';
  } catch { return ''; }
}

/**
 * 이 컴퓨터의 로컬 대화 모으기
 * @param {{home?:string, hours?:number, host?:string}} o
 * @returns {Promise<{host:string, claudeOrg:string, claude:object[], codex:object[]}>}
 */
async function readLocalSessions(o = {}) {
  const home = o.home || os.homedir();
  const host = o.host || os.hostname();
  const sinceMs = Date.now() - Math.max(1, Number(o.hours) || 24) * 3600000;
  const [claude, codex, claudeOrg] = await Promise.all([
    readClaudeCode(home, sinceMs, host).catch(() => []),
    readCodex(home, sinceMs, host).catch(() => []),
    readClaudeOrg(home),
  ]);
  return { host, claudeOrg, claude, codex };
}

/**
 * 다른 컴퓨터가 온라인 칸에 올린 로컬 대화 꺼내기 (get_usage 의 boards)
 *   — 그 컴퓨터가 직접 읽은 것(local·host가 그 컴퓨터)만. 내 컴퓨터 것과 되돌아온 것은 뺀다.
 * @returns {{service:string, key:string, sessions:object[]}[]}
 */
function pickRemoteLocal(boards, myHost, sinceMs) {
  const out = [];
  for (const b of Array.isArray(boards) ? boards : []) {
    const p = b && b.payload;
    if (!p || !Array.isArray(p.accounts) || !p.source || p.source === myHost) continue;
    for (const a of p.accounts) {
      const list = (a.sessions || []).filter(s => s && s.local && s.host === p.source && (s.at || 0) >= sinceMs && typeof s.title === 'string')
        .map(s => ({
          id: String(s.id || ''), kind: 'local', title: s.title.slice(0, 120), state: 'stopped', at: Number(s.at) || 0,
          noGo: true, local: true, remote: true, host: String(s.host).slice(0, 64), via: ['cli', 'app', 'ide'].includes(s.via) ? s.via : '',
          project: s.project ? String(s.project) : '', projectName: s.projectName ? String(s.projectName).slice(0, 80) : undefined,
        }));
      if (list.length) out.push({ service: a.service || 'claude', key: String(a.key || ''), sessions: list });
    }
  }
  return out;
}

/**
 * 계정 목록에 로컬 대화를 나눠 붙일 자리 정하기
 * @param {{id:string, service:string, orgId:string|null, hidden:boolean}[]} accounts
 * @param {object|null} mine   readLocalSessions 결과
 * @param {object[]} remote    pickRemoteLocal 결과
 * @returns {Map<string, object[]>} 계정 id → 붙일 세션들
 */
function assignLocal(accounts, mine, remote) {
  const map = new Map();
  const add = (id, list) => { if (id && list && list.length) map.set(id, (map.get(id) || []).concat(list)); };
  const shown = accounts.filter(a => !a.hidden);
  const first = (svc) => (shown.find(a => (a.service || 'claude') === svc) || {}).id;
  const byOrg = (org) => (org && (shown.find(a => (a.service || 'claude') === 'claude' && a.orgId === org) || {}).id) || '';
  if (mine) {
    add(byOrg(mine.claudeOrg) || first('claude'), mine.claude);
    add(first('chatgpt'), mine.codex);
  }
  for (const r of remote || []) {
    add(r.service === 'claude' ? (byOrg(r.key) || first('claude')) : first(r.service), r.sessions);
  }
  // 같은 대화가 두 번 붙지 않게
  for (const [id, list] of map) { const seen = new Set(); map.set(id, list.filter(s => !seen.has(s.id) && seen.add(s.id))); }
  return map;
}

module.exports = { readLocalSessions, pickRemoteLocal, assignLocal, pickTitle, pickCwd, viaOf };
