'use strict';
/**
 * src/env-check.js — 환경 점검(설정 › 일반 › 고급 › '점검' 버튼). 12-16 w_표시3.
 *   12-16 09:29~09:36 → 작업자가 '환경 점검'을 권함
 *   이 컴퓨터에서 허브가 기대는 것들을 하나씩 확인해 표로 보여 준다 — 항목마다 정상 / 없음 / 실패 + 어디서 찾았는지 + 왜 안 되는지 한 줄.
 *   지인의 컴퓨터(홈브루가 없거나 · nvm을 쓰거나 · 윈도우가 본체이거나)에서 '왜 안 읽히는지'를 결과 글 하나로 받아 보려는 것.
 *
 * ▣ 짜임(위에서 아래로)
 *   ① 가리기(순수)   maskText · tidyPath · gatewayKind · versionOf — 결과에 비밀이 새지 않게 하는 함수들
 *   ② 표 만들기(순수) envRows(facts, ctx) → 줄 목록 · envText(rows, meta) → 복사할 글. 시험: test/env-check.test.js
 *   ③ 모으기(비순수) collectFacts(deps) — 명령을 돌리고 폴더 · 포트 · 주소를 봄. 항목마다 제한 시간이 있어 전체가 15초 안에 끝남
 *   ④ runEnvCheck(deps) = ③ → ② (src/main/ipc/logs-env.js의 'env:check'가 부름). 누를 때만 돈다(켤 때 자동으로 돌지 않음)
 *
 * ▣ 결과에 넣지 않는 것(②가 마지막에 한 번 더 가림 — 모으는 쪽이 실수해도 새지 않게)
 *   토큰 · 키 · 쿠키 · 이메일 · 세션 제목(애초에 읽지 않음) · 게이트웨이 주소의 호스트 이름(본인 기기 이름이 드러남 → 'localhost / 원격'만)
 *   · 사용자 이름이 든 경로(홈 폴더는 '~'로) · 이 컴퓨터 이름 · 저장소 주소('기본 저장소 / 내 저장소'만).
 *   폰·웹 저장소에는 값 없이 HEAD 한 번만 보낸다(키 · 연결 코드 · 사용량은 보내지 않음).
 *
 * ▣ 명령 환경은 src/services.js의 것을 그대로 쓴다: userPath() · commonBinDirs() · findCli() · cliEnv() · cliWhy() · localGatewayUp()
 *   (본문은 src/services/cli-env.js · openclaw.js — main이 입구를 deps.services로 넘김)
 *
 * 누가 부르나: src/main/ipc/logs-env.js('env:check') · 시험 test/env-check.test.js.
 */

const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const path = require('path');

// ─────────────────────────────────────────────────────────────
// ① 가리기(순수)
// ─────────────────────────────────────────────────────────────
/** 사용자 · 컴퓨터 이름이어도 낱말로는 가리지 않는 것 — 도구 · 폴더 이름과 겹치는 흔한 이름('~/.claude'가 '~/.(사용자)'가, 'localhost:18789'가 '(이 컴퓨터):18789'가 되지 않게).
 *    홈 폴더 경로는 이와 상관없이 '~'로 바뀐다 */
const NAME_SAFE = new Set(['claude', 'codex', 'node', 'openclaw', 'agy', 'npm', 'root', 'user', 'users', 'admin', 'home', 'local', 'localhost', 'bin', 'app']);
const escRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** 주소가 이 컴퓨터를 가리키나 — 호스트 이름 글 하나로 */
const isLocalHost = (h) => /^(localhost|127(?:\.\d{1,3}){3}|\[?::1\]?|0\.0\.0\.0)$/i.test(String(h || ''));

/**
 * 글에서 비밀이 될 만한 것을 가린다. ctx = { home, user, host } — 이 컴퓨터의 홈 폴더 · 사용자 이름 · 컴퓨터 이름.
 *   차례가 중요함: 홈 폴더(→ '~')를 먼저, 그다음 남의 홈 · 이메일 · 주소 · 토큰 꼴 · 컴퓨터 이름 · 사용자 이름.
 */
function maskText(text, ctx = {}) {
  let t = String(text ?? '');
  if (!t) return '';
  // 홈 폴더 → '~' (윈도우는 \ 와 / 둘 다 · 대소문자 무시)
  for (const h of [ctx.home, ctx.home && String(ctx.home).replace(/\\/g, '/')].filter(Boolean)) {
    if (String(h).length > 1) t = t.replace(new RegExp(escRe(h), 'gi'), '~');
  }
  // 남의 홈 폴더(다른 사용자 이름) → 이름만 '…'
  t = t.replace(/((?:\/Users\/|\/home\/|[A-Za-z]:[\\/]Users[\\/]))[^\\/\s:;"']+/g, '$1…');
  // 이메일
  t = t.replace(/[^\s@"'<>()]+@[^\s@"'<>()]+\.[^\s@"'<>()]+/g, '(이메일)');
  // 주소: 호스트 이름은 'localhost / 원격'만 남기고 경로 · 질의는 버림
  t = t.replace(/\b(https?|wss?):\/\/([^\s/"'<>]+)[^\s"'<>]*/gi, (_all, _scheme, hostPort) => {
    const host = String(hostPort).replace(/^[^@]*@/, '').replace(/:\d+$/, '');
    return isLocalHost(host) ? '(주소: localhost)' : '(주소: 원격)';
  });
  // 테일넷 · 사설망 이름(주소 꼴이 아니어도) — 기기 이름이 드러남
  t = t.replace(/\b[\w-]+(?:\.[\w-]+)*\.(?:ts\.net|local|lan|internal)\b/gi, '(원격)');
  // 열쇠 꼴: '이름=값' · Bearer · JWT · sk-… · 길고 숫자와 글자가 섞인 덩어리
  t = t.replace(/\b(authorization|cookie|token|secret|password|passwd|api[-_ ]?key|apikey|key)\b(\s*[=:]\s*)("[^"]*"|'[^']*'|[^\s,;]+)/gi, '$1$2(가림)');
  t = t.replace(/\bBearer\s+[\w.~+/=-]{8,}/gi, 'Bearer (가림)');
  t = t.replace(/\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{4,}/g, '(가림)');
  t = t.replace(/\b(?:sk|pk|rk|ghp|gho|xox[abp])[-_][\w-]{12,}/g, '(가림)');
  t = t.replace(/\b[A-Za-z0-9_-]{24,}\b/g, (m) => (/\d/.test(m) && /[A-Za-z]/.test(m) ? '(가림)' : m));
  // 이 컴퓨터 이름 · 사용자 이름(낱말로 떨어져 있을 때만)
  const word = (w, to) => { if (w && String(w).length >= 3 && !NAME_SAFE.has(String(w).toLowerCase())) t = t.replace(new RegExp(`(^|[^\\w가-힣])${escRe(w)}(?![\\w가-힣])`, 'gi'), `$1${to}`); };
  for (const h of new Set([ctx.host, String(ctx.host || '').split('.')[0]].filter(Boolean))) word(h, '(이 컴퓨터)');
  word(ctx.user, '(사용자)');
  return t;
}
/** 경로 하나를 보일 꼴로 — 홈 폴더는 '~', 그 밖의 가릴 것도 함께 */
const tidyPath = (p, ctx) => maskText(p, ctx);
/** 게이트웨이 주소 → 'localhost' | '원격' | '없음' (호스트 이름은 내보내지 않음) */
function gatewayKind(url) {
  const u = String(url || '').trim();
  if (!u) return '없음';
  try { return isLocalHost(new URL(/^[a-z]+:\/\//i.test(u) ? u : `https://${u}`).hostname) ? 'localhost' : '원격'; } catch { return '원격'; }
}
/** 명령이 낸 글에서 버전 번호만('v22.11.0' → '22.11.0'). 없으면 '' — 글을 그대로 옮기지 않으려고 번호만 뽑음 */
function versionOf(out) {
  const m = /\bv?(\d+\.\d+(?:\.\d+)?(?:[-+.][0-9A-Za-z]+){0,3})/.exec(String(out || ''));
  return m ? m[1].slice(0, 30) : '';
}

// ─────────────────────────────────────────────────────────────
// ② 표 만들기(순수) — facts(③이 모은 것) → 줄 목록
//   줄 하나: { group, name, status: 'ok' | 'none' | 'fail' | 'info', where, why, detail?: [글…] }
//   where = 어디서 찾았는지(자리 · 값), why = 왜 안 되는지(없음 · 실패일 때), detail = 결과 글에만 붙는 덧줄(폴더 목록)
// ─────────────────────────────────────────────────────────────
const STATUS_KO = { ok: '정상', none: '없음', fail: '실패', info: '정보' };
const LATE = '제한 시간 안에 확인하지 못했어요';

/** 명령 하나(openclaw · agy · node)의 줄 — fact = { found: [경로…], runs: [{ bin, ok, code, killed, out }], late } */
function cliRow(name, fact, ctx, { cliWhy, noneWhy }) {
  const f = fact || {};
  if (f.late) return { name, status: 'fail', where: '', why: LATE };
  const runs = f.runs || [], good = runs.find((r) => r.ok), last = runs[runs.length - 1];
  const byPath = (f.found || []).length > 0;
  const abs = (b) => path.posix.isAbsolute(b) || path.win32.isAbsolute(b);
  const at = (r) => (r && abs(String(r.bin)) ? tidyPath(r.bin, ctx) : 'PATH');
  if (good) {
    const ver = runs.map((r) => (r.ok ? versionOf(r.out) : '')).find(Boolean);
    return { name, status: 'ok', where: `${at(good)}${ver ? ` · ${ver}` : ' · 실행됨'}`, why: '' };
  }
  if (!last) return { name, status: 'none', where: '', why: noneWhy };
  const NOT_FOUND = '명령을 찾지 못했어요';
  const why = cliWhy(last.out) || (last.code === 'ENOENT' ? NOT_FOUND : last.code === 'EACCES' ? '실행 권한이 없어요' : '');
  // 파일로 찾지 못해 이름만으로 돌려 본 것(지금 PATH)이 안 되면 '실패'가 아니라 '없음' — 까닭이 뚜렷할 때(node 없음 · 권한)만 실패로.
  //   윈도우는 없는 명령도 종료 코드 1과 (한글 윈도우에서는 깨진) 안내 글로 끝나 글만으로는 가리기 어려움
  if (!byPath && !last.killed && (!why || why === NOT_FOUND)) return { name, status: 'none', where: '', why: noneWhy };
  if (last.killed) return { name, status: 'fail', where: at(last), why: '실행했지만 제한 시간 안에 끝나지 않았어요' };
  if (why) return { name, status: 'fail', where: at(last), why };
  // 돌긴 했는데 오류로 끝남 — 첫 줄만(가려서 · 100자까지) 붙여 까닭을 짐작하게
  const first = String(last.out || '').split('\n').map((x) => x.trim()).find(Boolean) || '';
  return { name, status: 'fail', where: at(last), why: `실행했지만 오류로 끝났어요(종료 코드 ${last.code ?? '?'})${first ? ` — ${first.slice(0, 100)}` : ''}` };
}

/**
 * 모은 것 → 줄 목록. ctx = { home, user, host }(가릴 것) · tools = { cliWhy }(services.js의 것을 받음 — 이 파일이 services.js를 직접 부르지 않게)
 *   모든 글은 마지막에 maskText를 한 번 더 거친다.
 */
function envRows(facts, ctx = {}, tools = {}) {
  const F = facts || {}, cliWhy = tools.cliWhy || (() => '');
  const win = F.platform === 'win32';
  const rows = [];
  const add = (group, row) => rows.push({ group, where: '', why: '', ...row });
  const n = (v) => (Number.isFinite(v) ? v : 0);

  // ── 명령 환경: 사용자 PATH · 흔한 설치 폴더
  {
    const up = F.userPath || {}, dirs = String(up.text || '').split(win ? ';' : ':').map((x) => x.trim()).filter(Boolean);
    const from = win ? '레지스트리' : '로그인 셸';
    if (up.late) add('명령 환경', { name: '사용자 PATH', status: 'fail', why: `${from}에서 제한 시간 안에 응답이 없었어요 — 기본 설치 폴더에서만 찾아요` });
    else if (dirs.length) add('명령 환경', { name: '사용자 PATH', status: 'ok', where: `${from} · ${dirs.length}곳`, detail: dirs.slice(0, 40) });
    else add('명령 환경', { name: '사용자 PATH', status: 'fail', why: `${from}에서 PATH를 얻지 못했어요 — 기본 설치 폴더에서만 찾아요` });
    const common = F.commonDirs || [];
    add('명령 환경', {
      name: '기본 설치 폴더', status: common.length ? 'ok' : 'none', where: common.length ? `${common.length}곳` : '',
      why: common.length ? '' : '이 컴퓨터에 하나도 없어요', detail: common.slice(0, 30),
    });
  }

  // ── 명령: node · openclaw(+ 게이트웨이) · agy
  {
    const cli = F.cli || {};
    add('명령', cliRow('node', cli.node, ctx, { cliWhy, noneWhy: '찾지 못했어요 — openclaw 명령은 Node.js가 있어야 실행돼요' }));
    add('명령', cliRow('openclaw', cli.openclaw, ctx, { cliWhy, noneWhy: '이 컴퓨터에 없어요 — 다른 컴퓨터가 본체면 정상이에요' }));
    if (F.gatewayUp == null) add('명령', { name: 'OpenClaw 게이트웨이', status: 'fail', why: LATE });
    else add('명령', F.gatewayUp
      ? { name: 'OpenClaw 게이트웨이', status: 'ok', where: '이 컴퓨터에서 실행 중 · localhost:18789' }
      : { name: 'OpenClaw 게이트웨이', status: 'none', why: '이 컴퓨터에서 실행 중이 아니에요 — 다른 컴퓨터가 본체면 정상이에요' });
    const gws = F.gateways || [];
    if (gws.length) {
      const kinds = gws.map(gatewayKind), count = (k) => kinds.filter((x) => x === k).length;
      add('명령', { name: 'OpenClaw 계정 주소', status: 'info', where: `계정 ${gws.length}개 — 원격 ${count('원격')} · localhost ${count('localhost')} · 주소 없음 ${count('없음')}` });
    }
    add('명령', cliRow('agy (Antigravity)', cli.agy, ctx, { cliWhy, noneWhy: '이 컴퓨터에 없어요 — Antigravity 계정을 쓰지 않으면 정상이에요' }));
  }

  // ── 로컬 세션 폴더(src/local-sessions.js가 읽는 자리) — 폴더가 있는지만 봄(제목 · 내용은 읽지 않음)
  for (const [name, d, tool] of [['Claude Code 세션 폴더', F.dirs?.claude, 'Claude Code'], ['Codex 세션 폴더', F.dirs?.codex, 'Codex']]) {
    if (!d) add('로컬 세션', { name, status: 'fail', why: LATE });
    else if (d.ok) add('로컬 세션', { name, status: 'ok', where: tidyPath(d.path, ctx) });
    else add('로컬 세션', { name, status: 'none', where: tidyPath(d.path, ctx), why: `폴더가 없어요 — 이 컴퓨터에서 ${tool}를 쓰지 않으면 정상이에요` });
  }

  // ── 저장 · 연결: 저장 폴더 쓰기 · 폰·웹 저장소 · MCP 포트
  {
    const st = F.storage;
    if (!st) add('저장 · 연결', { name: '저장 폴더', status: 'fail', why: LATE });
    else add('저장 · 연결', st.ok ? { name: '저장 폴더', status: 'ok', where: `${tidyPath(st.dir, ctx)} · 쓰기 가능` }
      : { name: '저장 폴더', status: 'fail', where: tidyPath(st.dir, ctx), why: `쓸 수 없어요(${st.error || '알 수 없는 오류'})` });
    const ph = F.phone;
    const which = ph?.custom ? '내 저장소' : '기본 저장소', sync = ph?.on ? '' : ' · 폰·웹으로 보내기 꺼짐';
    if (!ph) add('저장 · 연결', { name: '폰·웹 저장소', status: 'fail', why: LATE });
    else if (!ph.available) add('저장 · 연결', { name: '폰·웹 저장소', status: 'none', why: '저장소 정보가 없어요' });
    else if (ph.status) add('저장 · 연결', { name: '폰·웹 저장소', status: 'ok', where: `${which} · 응답 ${ph.status}${Number.isFinite(ph.ms) ? ` · ${ph.ms}ms` : ''}${sync}` });
    else add('저장 · 연결', { name: '폰·웹 저장소', status: 'fail', where: `${which}${sync}`, why: `연결하지 못했어요(${ph.error || '응답 없음'}) — 인터넷 연결 · 방화벽을 확인하세요` });
    const m = F.mcp;
    if (!m) add('저장 · 연결', { name: 'MCP 포트', status: 'fail', why: LATE });
    else if (!m.on) add('저장 · 연결', { name: 'MCP 포트', status: 'none', why: 'MCP 연결이 꺼져 있어요' });
    else if (m.running && m.portOpen) add('저장 · 연결', { name: 'MCP 포트', status: 'ok', where: `localhost:${n(m.port)} · 연결 대기 중` });
    else add('저장 · 연결', { name: 'MCP 포트', status: 'fail', where: m.port ? `localhost:${n(m.port)}` : '', why: m.error ? `열지 못했어요 — ${m.error}` : m.running ? '포트가 응답하지 않아요' : '아직 준비 중이에요' });
  }

  // ── 앱 · 기기(정보)
  {
    const a = F.app || {};
    const built = a.builtAt ? `${new Date(a.builtAt).toISOString().slice(0, 16).replace('T', ' ')} UTC` : '';
    add('앱 · 기기', { name: '앱 버전', status: 'info', where: [a.version || '?', built ? `만든 시각 ${built}` : '만든 시각 없음', a.packaged ? '설치본' : '개발 실행'].join(' · ') });
    add('앱 · 기기', { name: '운영체제', status: 'info', where: [`${F.platform || '?'} ${a.osRelease || ''}`.trim(), a.arch || ''].filter(Boolean).join(' · ') });
    add('앱 · 기기', { name: 'Electron', status: 'info', where: [a.electron || '?', a.chrome ? `Chromium ${a.chrome}` : '', a.node ? `Node ${a.node}` : ''].filter(Boolean).join(' · ') });
    const ds = F.displays || [];
    add('앱 · 기기', {
      name: '화면', status: 'info',
      where: ds.length ? `${ds.length}개 — ${ds.map((d) => `${n(d.w)}×${n(d.h)} 배율 ${Math.round(n(d.scale) * 100)}%${d.primary ? '(주)' : ''}`).join(' · ')}` : '화면 정보를 얻지 못했어요',
    });
  }

  // 마지막으로 한 번 더 가림(모으는 쪽 · 위 글에서 놓친 것까지)
  const m = (s) => maskText(s, ctx);
  return rows.map(({ detail, ...r }) => ({ ...r, name: m(r.name), where: m(r.where), why: m(r.why), ...(detail && detail.length ? { detail: detail.map(m) } : {}) }));
}

/**
 * 줄 목록 → 복사할 글(의견에도 붙임). meta = { at(ms) }, max = 글자 수 한도(넘으면 덧줄부터 줄임 — 의견 본문 4,000자에 들어가게).
 *   꼴: 묶음 머리 '■ 이름' 아래 '상태  항목 — 자리 · 까닭' 한 줄씩, 덧줄은 들여써서.
 */
function envText(rows, meta = {}, max = 6000) {
  const stamp = new Date(meta.at || Date.now()).toISOString().slice(0, 16).replace('T', ' ');
  const build = (withDetail) => {
    const out = [`[PitwAll 환경 점검] ${stamp} UTC`];
    let group = '';
    for (const r of rows || []) {
      if (r.group !== group) { group = r.group; out.push(`■ ${group}`); }
      out.push(`${STATUS_KO[r.status] || r.status}  ${r.name}${r.where ? ` — ${r.where}` : ''}${r.why ? `${r.where ? ' · ' : ' — '}${r.why}` : ''}`);
      if (withDetail) for (const d of r.detail || []) out.push(`      ${d}`);
    }
    return out.join('\n');
  };
  const full = build(true);
  if (full.length <= max) return full;
  const short = build(false);
  return short.length <= max ? short : `${short.slice(0, max - 1)}…`;
}

// ─────────────────────────────────────────────────────────────
// ③ 모으기(비순수) — 항목마다 제한 시간. 늦으면 그 항목만 '확인하지 못했어요'로 두고 나머지는 그대로
// ─────────────────────────────────────────────────────────────
/** 제한 시간(ms) — 항목들은 함께 돌고, 가장 긴 것이 명령 하나(PATH 기다림 포함 13초)라 전체가 15초 안에 끝남. 시험은 deps.limits로 줄여서 봄 */
const LIMIT = { path: 9000, cli: 13000, run: 4000, net: 5000, port: 800, fs: 3000 };
/** p가 ms 안에 끝나지 않으면 late 값으로(p는 버려둠 — 끝나도 결과를 쓰지 않음) */
const limit = (p, ms, late) => new Promise((resolve) => {
  const t = setTimeout(() => resolve(late), ms);
  Promise.resolve(p).then((v) => { clearTimeout(t); resolve(v); }, () => { clearTimeout(t); resolve(late); });
});

/** 명령을 한 번 돌려 봄 — { bin, ok, code, killed, out(앞 600자) }. 던지지 않음 */
async function runOnce(sv, bin, args, ms) {
  const { execFile } = require('child_process');
  let env = process.env;
  try { env = await sv.cliEnv(bin); } catch { /* 지금 환경으로 */ }
  return new Promise((resolve) => {
    try {
      execFile(bin, args, { timeout: ms, windowsHide: true, maxBuffer: 1 << 18, env, shell: /\.cmd$/i.test(bin) },
        (err, stdout, stderr) => resolve({ bin, ok: !err, code: err ? (err.code ?? null) : 0, killed: !!(err && err.killed), out: `${stdout || ''}\n${stderr || ''}`.slice(0, 600) }));
    } catch (e) { resolve({ bin, ok: false, code: e.code || null, killed: false, out: String(e.message || e).slice(0, 200) }); }
  });
}
/**
 * 명령 하나 찾고 돌려 보기 — 찾는 차례는 허브가 실제로 읽을 때와 같게: 사용자 PATH · 흔한 설치 폴더의 파일(findCli) + 더 볼 자리(extra) → 없으면 이름만으로(지금 PATH).
 *   가벼운 실행: '--version', 0으로 끝나지 않으면 '--help'도 한 번(버전 인자가 없는 명령 대비).
 */
async function probeCli(sv, L, names, bare, extra = []) {
  const found = [...new Set([...extra, ...await sv.findCli(names)])];
  const bin = found[0] || bare;
  const runs = [await runOnce(sv, bin, ['--version'], L.run)];
  if (!runs[0].ok && runs[0].code !== 'ENOENT' && !runs[0].killed) runs.push(await runOnce(sv, bin, ['--help'], L.run));
  return { found, runs };
}
/** 127.0.0.1의 포트에 붙는지만(값은 읽지 않음) */
function portOpen(port, ms) {
  return new Promise((resolve) => {
    const s = require('net').connect({ host: '127.0.0.1', port });
    const done = (v) => { s.destroy(); resolve(v); };
    s.setTimeout(ms, () => done(false)); s.once('connect', () => done(true)); s.once('error', () => done(false));
  });
}
/** 폴더가 있나 */
const dirFact = async (p) => { try { return { path: p, ok: (await fsp.stat(p)).isDirectory() }; } catch { return { path: p, ok: false }; } };
/** 저장 폴더에 작은 파일을 썼다 지워 봄 */
async function storageFact(dir) {
  const f = path.join(dir, `.env-check-${process.pid}.tmp`);
  try { await fsp.writeFile(f, 'ok'); await fsp.unlink(f); return { dir, ok: true }; }
  catch (e) { try { await fsp.unlink(f); } catch { /* 못 썼으면 없음 */ } return { dir, ok: false, error: e.code || 'ERR' }; }
}
/** 폰·웹 저장소에 닿는지 — 주소에 HEAD 한 번(머리 · 본문에 아무 값도 넣지 않음). 어떤 응답이든 오면 닿은 것 */
async function phoneFact(phone, settings, fetchFn, ms) {
  const st = phone?.store || null;
  if (!st || !st.url) return { available: false };
  const base = { available: true, custom: !!st.custom, on: !!settings?.phoneSync };
  const t0 = Date.now();
  try {
    const res = await fetchFn(st.url, { method: 'HEAD', signal: AbortSignal.timeout(ms) });
    return { ...base, status: res.status, ms: Date.now() - t0 };
  } catch (e) { return { ...base, error: String(e?.cause?.code || e?.code || e?.name || 'ERR').slice(0, 40) }; }
}

/**
 * 한 번에 모으기. deps:
 *   services(src/services.js) · userDataDir · phone(PhoneSync) · settings() · accounts() · mcpInfo() · app { version, builtAt, packaged } · displays()
 *   (시험용) fetch · home · limits — 없으면 실제 fetch · 홈 폴더 · LIMIT
 */
async function collectFacts(deps) {
  const sv = deps.services, win = process.platform === 'win32';
  const home = deps.home || os.homedir();
  const accounts = (deps.accounts ? deps.accounts() : []) || [];
  const mcp = deps.mcpInfo ? deps.mcpInfo() : null;
  const L = { ...LIMIT, ...(deps.limits || {}) };
  const lateCli = { late: true };
  const [userPath, node, openclaw, agy, gatewayUp, claude, codex, storage, phone, mcpPort] = await Promise.all([
    limit(sv.userPath().then((text) => ({ text })), L.path, { late: true }),
    limit(probeCli(sv, L, win ? ['node.exe'] : ['node'], 'node'), L.cli, lateCli),
    limit(probeCli(sv, L, win ? ['openclaw.cmd', 'openclaw.exe'] : ['openclaw'], win ? 'openclaw.cmd' : 'openclaw'), L.cli, lateCli),
    limit(probeCli(sv, L, win ? ['agy.exe', 'agy.cmd'] : ['agy'], 'agy', sv.agyCandidates().filter((x) => path.isAbsolute(x))), L.cli, lateCli),
    limit(sv.localGatewayUp(), L.port + 1200, null),
    limit(dirFact(path.join(home, '.claude', 'projects')), L.fs, null),
    limit(dirFact(path.join(home, '.codex', 'sessions')), L.fs, null),
    limit(storageFact(deps.userDataDir), L.fs, null),
    limit(phoneFact(deps.phone, deps.settings ? deps.settings() : {}, deps.fetch || fetch, L.net), L.net + 1000, null),
    mcp && mcp.on && mcp.running && mcp.port ? limit(portOpen(mcp.port, L.port), L.port + 1200, false) : Promise.resolve(false),
  ]);
  let commonDirs = [];
  try { commonDirs = sv.commonBinDirs(); } catch { /* 빈 목록 */ }
  return {
    platform: process.platform, userPath, commonDirs,
    cli: { node, openclaw, agy }, gatewayUp,
    gateways: accounts.filter((a) => a.service === 'openclaw').map((a) => a.gatewayUrl || ''),
    dirs: { claude, codex }, storage, phone,
    mcp: mcp ? { on: !!mcp.on, running: !!mcp.running, port: mcp.port || null, error: mcp.error || '', portOpen: !!mcpPort } : null,
    app: { ...(deps.app || {}), osRelease: os.release(), arch: process.arch, electron: process.versions.electron || '', chrome: process.versions.chrome || '', node: process.versions.node || '' },
    displays: deps.displays ? deps.displays() : [],
  };
}

// ─────────────────────────────────────────────────────────────
// ④ 점검 한 번 — { at, ms, rows, text(복사용), brief(의견에 붙일 짧은 글) }
// ─────────────────────────────────────────────────────────────
async function runEnvCheck(deps) {
  const t0 = Date.now();
  const facts = await collectFacts(deps);
  let user = '';
  try { user = os.userInfo().username || ''; } catch { /* 이름을 못 얻는 환경 */ }
  const ctx = { home: deps.home || os.homedir(), user, host: os.hostname() };
  const rows = envRows(facts, ctx, { cliWhy: deps.services.cliWhy });
  const at = Date.now();
  return { at, ms: at - t0, rows, text: envText(rows, { at }), brief: envText(rows, { at }, 2600) };
}

module.exports = { maskText, tidyPath, gatewayKind, versionOf, envRows, envText, runEnvCheck, collectFacts, STATUS_KO, LIMIT };
