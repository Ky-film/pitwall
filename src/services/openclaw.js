'use strict';
/**
 * src/services/openclaw.js — OpenClaw 비용 · 세션 읽기: ① 이 컴퓨터의 openclaw 명령 → ② 게이트웨이 웹 화면(숨은 창). 둘 다 안 되면 까닭을 칸에.
 *
 * 누가 부르나: services/table.js(SERVICES.openclaw.fetch = fetchOpenclaw) · src/env-check.js(localGatewayUp — src/main/ipc/logs-env.js가 src/services.js 입구째 넘김)
 *   · OPENCLAW_READ_JS는 입구로도 내보내지만 지금 밖에서 부르는 곳은 없다.
 * 조심할 것: 기록에 남기는 글은 이메일을 가리고 앞부분만. 세션 제목만 읽고 대화 내용은 읽지 않는다.
 *   읽는 창 종류(ocMode)는 이번 실행 동안 기억한다 — 된 길로 처음부터. 해석(키 ↔ 주소 · JSON)은 openclaw-parse.js.
 *   읽는 길 둘의 사정은 openclaw-parse.js 머리 주석.
 */
const { T } = require('../../renderer/i18n');   // 화면 글 언어(한국어 · 영어) — renderer/i18n.js
const { readHiddenPage } = require('./hidden-page');
const { applyFocusSpoof } = require('./browser-ua');
const { cliEnv, findCli, cliWhy } = require('./cli-env');
const { ocKeyPath, parseOpenclawWeb, jsonIn, costInCli, tokensInCli, sessionsInCli, normalizeGatewayUrl } = require('./openclaw-parse');

/** 웹 화면에서 뽑을 것(그 화면 안에서 돎) — JSON 글로 돌려줌. 세션은 '최근' 차례로 한 번 바꿔 봄 */
const OPENCLAW_READ_JS = `(() => {
  const q = (s) => [...document.querySelectorAll(s)];
  const t = (e) => (e ? e.textContent.trim() : '');
  const body = document.body ? document.body.innerText : '';
  const win = q('.cost-window__label').map((l) => { const p = l.parentElement;
    return { label: t(l), value: t(p.querySelector('.cost-window__value')), meta: t(p.querySelector('.cost-window__meta')) }; });
  const badges = q('.usage-metric-badge').map((b) => b.innerText.replace(/\\s*\\n\\s*/g, '|'));
  const sel = document.querySelector('.sessions-card select');
  // 세션 정렬은 '비용'(화면 기본값)으로 — 12-15 15:29: '최근'으로 바꿔 읽었더니 이름 없는(지워진) 세션 키만 위로 옴.
  //   이 저장소는 예전에 '최근'으로 바꿔 둔 적이 있어 화면이 그 값을 기억할 수 있음 → 비용이 아니면 딱 한 번만 되돌림
  //   (0.5초마다 바꾸면 화면이 그때마다 다시 불러와 값이 '—'로 남음 — 12-15 13:2x)
  let sorted = !sel || sel.value === 'cost' || !!window.__aihubSortTried;
  if (sel && !sorted && [...sel.options].some((o) => o.value === 'cost')) {
    window.__aihubSortTried = true;
    sel.value = 'cost'; sel.dispatchEvent(new Event('change', { bubbles: true }));
  }
  // key: 줄의 풍선말(title)이 세션 키 전체 — 이름 찾기·방 열기 주소에 씀(12-15 15:11)
  const rows = q('.session-bar-row').slice(0, 30).map((r) => ({ key: r.getAttribute('title') || '',
    title: t(r.querySelector('.session-bar-title')), meta: t(r.querySelector('.session-bar-meta')), value: t(r.querySelector('.session-bar-value')) }));
  const paired = !!document.querySelector('a[href$="/usage"], a[href$="/sessions"]');
  const pairing = !paired && /페어링|pair this browser|pairing|기기 승인|device approval/i.test(body);
  const costs = win.filter((w) => /[0-9]/.test(w.value)).length;   // 비용 칸에 숫자가 셋 다 들어와야 '연결됨'(메뉴 링크는 연결 전에도 보임)
  // 연결은 됐는데 비용이 '—'로 남는 경우(12-15 12:04 — 기록: 게이트웨이 '연결됨' · 사용량 화면 · 값 '—' 30초)
  //   → 이 브라우저가 비용을 읽을 권한이 없는 것으로 봄(제한된 접근). 화면의 알림 글을 몇 줄 모아 기록에 남김
  const connected = !!document.querySelector('.gateway-status--connected');
  const usagePage = !!document.querySelector('.usage-page');
  // 화면에 실제로 보이는 알림 글만(index.html에 늘 들어 있는 'didn’t start' 예비 화면은 숨겨져 있음 — 12-15 13:2x 그걸 잘못 읽었음)
  const shown = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  const note = q('.usage-summary-strip__status, .usage-partial-notice:not(.usage-partial-notice--off), [role=alert], .callout, #openclaw-mount-fallback-title')
    .filter(shown).map((e) => e.innerText.trim()).filter(Boolean).join(' | ').slice(0, 300);
  // 사용량 화면 본문(앞 900자) — 값이 '—'로 남을 때 화면이 무엇을 말하는지 기록에 남기려고(권한 안내 글 등)
  const upage = (document.querySelector('.usage-page') || {}).innerText || '';
  return JSON.stringify({ path: location.pathname, paired, pairing, connected, usagePage, note, costs, win, badges, rows, sorted,
    len: body.length, head: body.slice(0, 600), upage: upage.slice(0, 900) });
})()`;
// 세션 화면(/sessions)의 목록 — 이름 · 대화 주소 · '업데이트됨' 글만(에이전트 이름 등 다른 글은 읽지 않음). 화면 차례 = 최근 움직인 차례
const OPENCLAW_NAMES_JS = `(() => {
  const main = document.querySelector('main') || document.body;
  const a = [...main.querySelectorAll('a.session-link')];
  const REL = /^(방금|지금|어제|just now|now|yesterday|\\d+\\s*[a-z가-힣]+\\.?\\s*(전|ago))$/i;
  const when = (x) => { const tr = x.closest('tr'); if (!tr) return '';
    const tm = tr.querySelector('time[datetime]'); if (tm) return tm.getAttribute('datetime') || '';
    return [...tr.querySelectorAll('td')].map((td) => (td.innerText || '').trim()).find((s) => REL.test(s)) || ''; };
  const list = (a.length ? a : [...main.querySelectorAll('a[href*="/chat/"]')]).slice(0, 100)
    .map((x) => ({ h: x.getAttribute('href') || '', t: (x.innerText || '').split('\\n')[0].trim().slice(0, 80), w: when(x) }))
    .filter((x) => x.h.startsWith('/chat/') && x.t);
  return JSON.stringify({ list, connected: !!document.querySelector('.gateway-status--connected') });
})()`;

/** OpenClaw 명령 자리 — 윈도우: npm 전역(%APPDATA%\\npm\\openclaw.cmd) · 맥: Homebrew·npm 전역·~/.local/bin · 그다음 PATH */
function openclawCandidates() {
  const path = require('path'), fs = require('fs');
  const out = [];
  if (process.platform === 'win32') {
    if (process.env.APPDATA) { const p = path.join(process.env.APPDATA, 'npm', 'openclaw.cmd'); if (fs.existsSync(p)) out.push(p); }
    out.push('openclaw.cmd');
  } else {
    const home = process.env.HOME || require('os').homedir();
    for (const d of ['/opt/homebrew/bin', '/usr/local/bin', path.join(home, '.npm-global', 'bin'), path.join(home, '.local', 'bin')]) {
      const p = path.join(d, 'openclaw'); if (fs.existsSync(p)) out.push(p);
    }
    out.push('openclaw');
  }
  return [...new Set(out)];
}
/** 명령 하나 돌리기 → 글(실패해도 글이 있으면 글) */
async function runOpenclaw(bin, args, ms = 25000) {
  const { execFile } = require('child_process');
  const env = await cliEnv(bin);   // 사용자 PATH를 붙인 환경 — node를 어디에 깔았든 찾게
  return new Promise((resolve, reject) => {
    execFile(bin, args, { timeout: ms, windowsHide: true, maxBuffer: 4 << 20, env, shell: /\.cmd$/i.test(bin) },
      (err, stdout, stderr) => (err && !stdout && !stderr ? reject(err) : resolve(`${stdout || ''}\n${stderr || ''}`)));
  });
}
let ocLogged = false;
/** ① 명령으로 읽기 — 숫자를 못 찾으면 null(오류를 던지지 않음) */
async function fetchOpenclawCli() {
  const cands = [...new Set([...await findCli(process.platform === 'win32' ? ['openclaw.cmd', 'openclaw.exe'] : ['openclaw']), ...openclawCandidates()])];
  for (const bin of cands) {
    let out30;
    try { out30 = await runOpenclaw(bin, ['gateway', 'usage-cost', '--days', '30', '--json']); } catch (e) {
      if (e.code === 'ENOENT') continue;
      return { why: `명령 실행 오류: ${String(e.message || e).slice(0, 160)}` };
    }
    const j30 = jsonIn(out30);
    if (!ocLogged) { ocLogged = true; console.log('[OpenClaw] usage-cost 글(켤 때 한 번, 앞부분):', JSON.stringify(String(out30).replace(/\S+@\S+/g, '(이메일)').slice(0, 800))); }
    const c30 = costInCli(j30);
    // 명령은 찾았는데 돌리지 못한 것(node 없음 등)은 '본체가 아님'과 다른 일 — 칸에 그 까닭을 그대로 보임(ran: false)
    const failWhy = j30 ? '' : cliWhy(out30);
    if (c30 == null) {
      return {
        ran: !failWhy, bin,
        why: failWhy ? T('openclaw 명령을 실행하지 못했어요 — {0}', [failWhy])
          : j30?.error?.type === 'gateway_credentials_required' ? '이 컴퓨터에는 게이트웨이 인증 정보가 없어요(본체가 아님)' : '명령 결과에서 비용을 못 찾음',
        raw: String(out30).slice(0, 3000),
      };
    }
    const one = async (days) => {
      try {
        const j = jsonIn(await runOpenclaw(bin, ['gateway', 'usage-cost', '--days', String(days), '--json']));
        return { cost: costInCli(j), tokens: tokensInCli(j) };
      } catch { return { cost: null, tokens: null }; }
    };
    const [d1, d7] = [await one(1), await one(7)];
    const fmt = (v) => (v == null ? '' : `US$${v.toFixed(2)}`);
    let sessions = null;
    try { sessions = sessionsInCli(jsonIn(await runOpenclaw(bin, ['sessions', '--all-agents', '--json', '--limit', '30']))); } catch { /* 세션만 실패 */ }
    return {
      via: 'cli',
      costs: {
        today: { label: '오늘', cost: d1.cost, costText: fmt(d1.cost), tokens: d1.tokens },
        week: { label: '7일', cost: d7.cost, costText: fmt(d7.cost), tokens: d7.tokens },
        month: { label: '30일', cost: c30, costText: fmt(c30), tokens: tokensInCli(j30) },
      },
      sessions, raw: String(out30).slice(0, 3000),
    };
  }
  return { why: '이 컴퓨터에 OpenClaw 명령이 없어요' };
}
/** ② 웹 화면으로 읽기 */
let ocMode = 'offscreen';   // 이번 실행에서 OpenClaw가 읽힌 창 종류(fetchOpenclawWeb) — 다음부터 처음부터 그 길로
let ocPageLogged = false;   // 값이 안 보일 때 사용량 화면 글을 기록에 한 번만
const ocNamesAt = new Map();   // 계정 → { at, list } — 세션 이름은 10분마다만 다시 읽음(화면 하나 더 띄우는 일이라)
async function fetchOpenclawNames(deps, account, base, mode) {
  const c = ocNamesAt.get(account.id);
  if (c && Date.now() - c.at < 10 * 60000) return c.list;
  const ready = (tx) => { try { return JSON.parse(tx).list.length > 0; } catch { return false; } };
  const { text } = await readHiddenPage(deps.BrowserWindow, account.partition, `${base}/sessions`, ready, 15000, account, { readJs: OPENCLAW_NAMES_JS, ...mode });
  let list = null;
  try { list = JSON.parse(text).list; } catch { /* 못 읽음 — 사용량 화면의 이름 그대로 */ }
  if (list && list.length) ocNamesAt.set(account.id, { at: Date.now(), list });
  return list;
}
/**
 * OpenClaw 게이트웨이의 사용량 화면(/usage)을 숨은 창으로 읽어 사용량 결과를 돌려줌 — 숨은 창에서 값이 비는 일이 있어 읽는 창 종류를 차례로 시도하고 된 종류는 이번 실행 동안 기억(ocMode). 주소가 없으면 null · 비용이 안 보이면
 *   AUTH 또는 OC_READ 오류
 */
async function fetchOpenclawWeb(deps, account) {
  const base = normalizeGatewayUrl(account.gatewayUrl);
  if (!base) return null;
  let parsed = null;
  const ready = (text) => { try { const j = JSON.parse(text); parsed = j; return j.pairing || (j.costs >= 3 && (j.rows?.length || j.len > 400) && j.sorted !== false); } catch { return false; } };
  // 숨은 창에서 사용량 값이 '—'로 남는 일(12-15 12:31~14:47 기록) — 같은 저장소의 보이는 '연결하기' 창에서는 숫자가 바로 뜸.
  //   → 화면에 '보이는 창·초점 있음'을 알려 주는 미리 넣기(focus-preload.js)를 걸고, 읽는 창 종류를 차례로 해 봄:
  //     ① 화면 밖 그리기(1초 30번) ② 그냥 숨은 보통 창 ③ 투명한 보이는 창. 된 길은 이번 실행 동안 기억해 처음부터 그 길로.
  applyFocusSpoof(deps.session.fromPartition(account.partition));
  const MODES = { offscreen: { frameRate: 30 }, hidden: { hidden: true }, visible: { visible: true } };
  const order = [ocMode, ...Object.keys(MODES).filter((m) => m !== ocMode)];
  let url = '', text = '', diag = [];
  const tried = [];
  for (const m of order) {
    parsed = null;
    try {
      ({ url, text, diag } = await readHiddenPage(deps.BrowserWindow, account.partition, `${base}/usage`, ready, 20000, account, { readJs: OPENCLAW_READ_JS, ...MODES[m] }));
    } catch (e) { text = ''; tried.push(`${m}:오류(${String(e.message || e).slice(0, 40)})`); continue; }   // 창 하나가 실패해도 다음 종류로
    try { parsed = JSON.parse(text); } catch { /* 위 ready에서 받은 것 */ }
    tried.push(`${m}:${parsed?.costs ?? '?'}`);
    if (parsed?.costs >= 3 || parsed?.pairing || !parsed?.connected) break;   // 읽혔거나 · 페어링 화면이거나 · 연결 안 됨이면 다른 창으로 해도 같음
  }
  if (parsed?.costs >= 3) {
    const m = order[tried.length - 1];   // tried는 창 종류마다 한 줄 — 마지막 줄이 된 길
    if (m !== ocMode) console.log(`[OpenClaw] 읽는 창 종류: ${m}(앞서 시도: ${tried.join(' ')})`);
    ocMode = m;
  } else console.log(`[OpenClaw] 창 종류마다 시도: ${tried.join(' ')}`);
  // 12-15 00:54 캡처(칸이 '연결됨'인데 숫자가 모두 '–'): 메뉴 링크만 보고 연결됐다고 본 것이 틀림 — 비용 칸 셋에 숫자가 있어야 연결됨
  if (!parsed || !(parsed.costs >= 3)) {
    const head = String(parsed?.head || '').replace(/\S+@\S+/g, '(이메일)').slice(0, 600);
    console.log('[OpenClaw] 웹 화면에 비용이 안 보임(연결 전?):', JSON.stringify({
      path: parsed?.path, paired: parsed?.paired, pairing: parsed?.pairing, connected: parsed?.connected, usagePage: parsed?.usagePage,
      note: parsed?.note, costs: parsed?.costs, head: head.slice(0, 300),
    }));
    if (!ocPageLogged && parsed?.upage) { ocPageLogged = true; console.log('[OpenClaw] 사용량 화면 글(켤 때 한 번, 앞부분):', JSON.stringify(String(parsed.upage).replace(/\S+@\S+/g, '(이메일)').slice(0, 900))); }
    // 연결됨 + 사용량 화면인데 값이 비었음 — 앱이 안 떴다는 글이 있으면 그건 권한 문제가 아님(12-15 12:31 기록)
    if (/didn.t start|시작하지 못/i.test(parsed?.note || '')) {
      throw Object.assign(new Error(T('OpenClaw 화면을 읽지 못했어요. 잠시 뒤 다시 읽어요')), { code: 'OC_READ', raw: `[주소] ${String(url || '').replace(/[?#].*$/, '')}\n${parsed.note || ''}\n${head}` });
    }
    // 연결됨 + 사용량 화면인데 값이 비었음 — 권한 문제가 아니었음(12-15 14:45 같은 저장소의 '연결하기' 창은 숫자가 뜸) → 읽기 실패로
    if (parsed?.connected && parsed?.usagePage) {
      throw Object.assign(new Error(T('OpenClaw 사용량을 읽지 못했어요. 잠시 뒤 다시 읽어요')), { code: 'OC_READ', raw: `[주소] ${String(url || '').replace(/[?#].*$/, '')}\n${parsed.note || ''}\n${head}` });
    }
    throw Object.assign(new Error('OpenClaw 연결 필요 — 칸의 \'연결하기\'에서 이 컴퓨터를 한 번 페어링하세요'), { code: 'AUTH', raw: `[주소] ${String(url || '').replace(/[?#].*$/, '')}\n${(diag || []).join('\n')}\n${head}` });
  }
  const names = await fetchOpenclawNames(deps, account, base, MODES[ocMode]).catch(() => null);
  const r = parseOpenclawWeb(parsed, names, base);
  return { via: 'web', ...r, raw: JSON.stringify({ path: parsed.path, win: parsed.win, badges: parsed.badges, rows: (parsed.rows || []).length }) };
}
const LOCAL_GATEWAY = 'http://127.0.0.1:18789';   // OpenClaw 게이트웨이의 기본 주소(이 컴퓨터가 본체일 때)
/** 이 컴퓨터에서 게이트웨이가 듣고 있나 — 기본 포트에 0.6초 안에 붙는지만 봄(값은 읽지 않음) */
function localGatewayUp() {
  return new Promise((resolve) => {
    const s = require('net').connect({ host: '127.0.0.1', port: 18789 });
    const done = (v) => { s.destroy(); resolve(v); };
    s.setTimeout(600, () => done(false)); s.once('connect', () => done(true)); s.once('error', () => done(false));
  });
}
/** 읽기 — ① 명령 → ② 웹 화면. 둘 다 안 되면 까닭을 칸에(code OC_NO_URL · OC_READ · AUTH 오류) */
async function fetchOpenclaw(deps, account) {
  const cli = await fetchOpenclawCli().catch((e) => ({ why: String(e.message || e) }));
  const r = cli && cli.costs ? cli : await fetchOpenclawWeb(deps, account);
  if (!r) {
    // 주소가 없고 명령으로도 못 읽음 — 까닭을 가려 말함(09:29)
    //   ① 명령은 있는데 못 돌림 → 그 까닭 ② 이 컴퓨터에서 게이트웨이가 듣고 있음(본체인데 명령으로 못 읽음) → 주소를 알려 줌 ③ 그 밖 → 주소를 물음
    const local = await localGatewayUp();
    const msg = cli && cli.ran === false ? T('{0}. 터미널에서 openclaw가 실행되는지 확인하거나 칸의 \'연결하기\'에서 게이트웨이 주소를 입력하세요', [cli.why])
      : local ? T('이 컴퓨터에서 게이트웨이를 찾았어요. 칸의 \'연결하기\'에서 주소에 {0}를 입력하세요', [LOCAL_GATEWAY])
        : T('게이트웨이 주소가 필요해요. 칸의 \'연결하기\'에서 입력하세요');
    throw Object.assign(new Error(msg), {
      code: 'OC_NO_URL',
      raw: [cli?.why, cli?.bin ? `[명령] ${cli.bin}` : '', local ? `[이 컴퓨터] ${LOCAL_GATEWAY} 듣는 중` : '', cli?.raw || ''].filter(Boolean).join('\n'),
    });
  }
  // 칸 이름 = 게이트웨이 컴퓨터 이름(주소의 첫 마디 · 명령이면 이 컴퓨터 이름) — 서비스 이름은 칸의 꼬리표가 따로 보임
  const host = r.via === 'cli' ? require('os').hostname().split('.')[0] : (() => { try { return new URL(normalizeGatewayUrl(account.gatewayUrl)).hostname.split('.')[0]; } catch { return ''; } })();
  return {
    plan: null, planLabel: null, orgName: '', accountName: host || 'OpenClaw',
    usage: { costs: r.costs, via: r.via },
    // 명령으로 읽은 세션도 게이트웨이 주소가 있으면 방으로 열 수 있게
    sessions: (r.sessions || []).map((x) => {
      if (x.url || !x.key) return x;
      const base = normalizeGatewayUrl(account.gatewayUrl), path = ocKeyPath(x.key);
      const { key, noGo, ...rest } = x;
      return base && path ? { ...rest, url: `${base}${path}` } : { ...rest, noGo: true };
    }),
    raw: { via: r.via, cli: cli?.why || null, text: String(r.raw || '').slice(0, 4000) },
  };
}

module.exports = { OPENCLAW_READ_JS, localGatewayUp, fetchOpenclaw };
