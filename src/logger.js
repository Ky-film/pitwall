'use strict';
/**
 * src/logger.js — 쓰는 동안 생긴 오류·멈춤을 파일로 남김 (12-12 06:19)
 *
 * ▣ 어디에: <저장 폴더>/logs/허브_YYYY-MM-DD.log  (윈도우: %APPDATA%\ClaudeUsage\logs\)
 *    - 하루 한 파일, 14일 지난 파일은 켤 때 지움(이 폴더 안의 '허브_*.log'만), 하루 5MB를 넘으면 그날은 더 쓰지 않음
 *    - 설정 맨 아래 '기록(로그) 폴더 열기'로 바로 열림
 *
 * ▣ 무엇을:
 *    - main의 console.log/warn/error 전부(앱이 원래 남기던 진행 글)
 *    - 잡히지 않은 오류·약속 거절(uncaughtException·unhandledRejection)
 *    - 우리 창(허브·위젯·유령)의 화면 오류·경고, 화면이 응답 없음/다시 응답, 화면 프로세스가 죽음, 불러오기 실패
 *    - 위젯 전환 단계별 시간(src/widget/motion.js · switch.js가 log.event로)
 *    - claude.ai 로그인·방 창의 화면 글은 남기지 않음(남의 페이지 글·개인 정보가 섞일 수 있어서)
 *
 * ▣ 가림: 비밀 값이 글에 섞여도 파일에는 안 남게 — sk-ant-…, sessionKey=…, Bearer …, 긴 토큰 꼴(40자 넘는 영숫자 덩어리)은 [가림]
 *
 * 누가 부르나: main.js(createLogger — 켤 때 한 번, console을 이어받음) · src/widget/*(log.event — motion.js · switch.js · ipc.js).
 * 조심할 것: 안전: 가림 규칙을 줄이지 않는다. 남의 페이지(로그인 · 방 창)의 화면 글은 남기지 않는다.
 */
const fs = require('fs');
const path = require('path');

const KEEP_DAYS = 14;
const MAX_BYTES = 5 * 1024 * 1024;

/** 비밀처럼 보이는 것을 가림 */
function redact(s) {
  return String(s)
    .replace(/sk-ant-[\w-]+/g, 'sk-ant-[가림]')
    .replace(/(sessionKey|session_key|lastActiveOrg|cf_clearance|__cf_bm)=([^;\s"']+)/gi, '$1=[가림]')
    .replace(/(Bearer\s+)[\w.~+/=-]+/gi, '$1[가림]')
    .replace(/("?(?:token|key|secret|password|cookie)"?\s*[:=]\s*"?)[^"\s,}]{8,}/gi, '$1[가림]')
    .replace(/[A-Za-z0-9_\-+/=.]{40,}/g, '[가림]');
}

/** 무엇이든 한 줄 글로 */
function fmt(args) {
  return args.map((a) => {
    if (a instanceof Error) return `${a.name}: ${a.message}${a.stack ? `\n${a.stack.split('\n').slice(1, 6).join('\n')}` : ''}`;
    if (typeof a === 'string') return a;
    try { return JSON.stringify(a); } catch { return String(a); }
  }).join(' ');
}

const pad = (n, w = 2) => String(n).padStart(w, '0');
const day = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const time = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;

/**
 * 기록기를 만든다 — dir(로그 폴더) · version(첫 줄에 적을 판).
 *   돌려주는 log: { dir, hookConsole(), hookProcess(app), attachWindow(w, tag), event … } — 쓰기는 하루 한 파일에 덧붙임.
 */
function createLogger(dir, { version = '' } = {}) {
  try { fs.mkdirSync(dir, { recursive: true }); } catch {}
  let curDay = '', file = '', bytes = 0, full = false;

  // 오래된 기록 지우기(이 폴더의 '허브_날짜.log'만)
  try {
    const cut = Date.now() - KEEP_DAYS * 86400000;
    for (const f of fs.readdirSync(dir)) {
      if (!/^허브_\d{4}-\d{2}-\d{2}\.log$/.test(f)) continue;
      const p = path.join(dir, f);
      if (fs.statSync(p).mtimeMs < cut) fs.unlinkSync(p);
    }
  } catch {}

  function write(level, text) {
    const d = new Date();
    const today = day(d);
    if (today !== curDay) {
      curDay = today; file = path.join(dir, `허브_${today}.log`); full = false;
      try { bytes = fs.statSync(file).size; } catch { bytes = 0; }
    }
    if (full) return;
    let line = `${time(d)} ${level.padEnd(5)} ${redact(text)}\n`;
    if (bytes + line.length > MAX_BYTES) { full = true; line = `${time(d)} WARN  하루 기록 5MB를 넘어 오늘은 더 남기지 않음\n`; }
    try { fs.appendFileSync(file, line); bytes += Buffer.byteLength(line); } catch {}
  }

  const log = {
    dir,
    info: (...a) => write('INFO', fmt(a)),
    warn: (...a) => write('WARN', fmt(a)),
    error: (...a) => write('ERROR', fmt(a)),
    /** 이름 붙은 사건 + 값들 (예: 위젯 전환 단계별 시간) */
    event: (name, data) => write('EVENT', `${name} ${data === undefined ? '' : fmt([data])}`),

    /** main의 console을 파일로도 (원래 출력은 그대로) */
    hookConsole() {
      for (const [k, lv] of [['log', 'INFO'], ['info', 'INFO'], ['warn', 'WARN'], ['error', 'ERROR']]) {
        const orig = console[k].bind(console);
        console[k] = (...a) => { try { write(lv, fmt(a)); } catch {} orig(...a); };
      }
    },

    /** 잡히지 않은 오류 — 남기고, 앱은 계속(Electron 기본 오류 창 대신) */
    hookProcess(app) {
      process.on('uncaughtException', (e) => write('ERROR', `잡히지 않은 오류 ${fmt([e])}`));
      process.on('unhandledRejection', (e) => write('ERROR', `처리 안 된 약속 거절 ${fmt([e])}`));
      app.on('render-process-gone', (_e, wc, d) => write('ERROR', `화면 프로세스 멈춤 ${d?.reason} (코드 ${d?.exitCode}) ${safeUrl(wc)}`));
      // 이름도 남김 — Utility는 네트워크 · 소리 · 화면 찍기 같은 여러 보조 프로세스의 묶음 이름이라, 이름이 없으면 무엇이 멈췄는지 알 수 없었음
      //   (12-17 노트북 검수 기록: '보조 프로세스 멈춤 Utility crashed (코드 -1)' 한 줄, 화면은 정상)
      app.on('child-process-gone', (_e, d) => write('ERROR', `보조 프로세스 멈춤 ${d?.type}${d?.name || d?.serviceName ? ` [${d.name || d.serviceName}]` : ''} ${d?.reason} (코드 ${d?.exitCode})`));
    },

    /** 우리 창 하나를 지켜봄 — tag는 '허브'·'위젯'·'유령' */
    attachWindow(w, tag) {
      if (!w || w.isDestroyed()) return;
      const wc = w.webContents;
      wc.on('console-message', (e) => {
        // Electron 45: 값은 사건 객체에(e.level 'warning'·'error' …) — 옛 인자를 읽으면 경고가 남
        const level = e?.level;
        if (level !== 'error' && level !== 'warning') return;
        const where = e.sourceId ? ` (${path.basename(String(e.sourceId))}:${e.lineNumber})` : '';
        write(level === 'error' ? 'ERROR' : 'WARN', `[${tag} 화면] ${e.message}${where}`);
      });
      w.on('unresponsive', () => write('ERROR', `[${tag}] 화면이 응답하지 않음`));
      w.on('responsive', () => write('WARN', `[${tag}] 화면이 다시 응답함`));
      wc.on('did-fail-load', (_e, code, desc, url) => write('ERROR', `[${tag}] 불러오기 실패 ${code} ${desc} ${path.basename(String(url || ''))}`));
      wc.on('render-process-gone', (_e, d) => write('ERROR', `[${tag}] 화면 프로세스 멈춤 ${d?.reason} (코드 ${d?.exitCode})`));
    },
  };

  function safeUrl(wc) { try { const u = new URL(wc.getURL()); return u.protocol === 'file:' ? path.basename(u.pathname) : u.host; } catch { return ''; } }

  write('INFO', `──────── PitwAll ${version} 켬 · ${process.platform} ${process.getSystemVersion?.() || ''} · Electron ${process.versions.electron}`);
  return log;
}

module.exports = { createLogger, redact };
