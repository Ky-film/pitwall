'use strict';
/**
 * src/services/hidden-page.js — 숨은 창에 사이트 화면을 띄워 글을 읽는 공통 길(창으로 읽는 서비스가 모두 씀) · 로그인 오류 꼴.
 *
 * 누가 부르나: gemini.js · higgsfield.js · openclaw.js · table.js(API 사용량 읽개) · chatgpt.js · antigravity.js(authError)
 *   · 밖에서는 src/services.js 입구의 readHiddenPage · __readHiddenPage.
 * 조심할 것: 창은 끝나면 반드시 없앤다(finally) · 새 창은 막는다 · 한 번에 둘까지만(아래 hiddenBusy).
 *   새로 숨은 창을 만드는 곳은 src/site-perms.js의 '숨은 읽기 창' 규칙을 지킬 것.
 */
const { T } = require('../../renderer/i18n');   // 화면 글 언어(한국어 · 영어) — renderer/i18n.js
const { applyUa } = require('./browser-ua');

/** 로그인 문제 — code 'AUTH'를 단 오류(poller가 칸을 '로그인 필요'로 바꿈) */
const authError = (why) => Object.assign(new Error(`로그인 필요 (${why})`), { code: 'AUTH' });

/** 화면 글 — innerText(보이는 글)가 비면 textContent(스크립트·스타일 뺀 글)로. 그려지지 않은 창에서도 글을 잡게 */
const READ_TEXT_JS = `(() => { const b = document.body; if (!b) return '';
  const t = b.innerText || ''; if (t.trim()) return t;
  const c = b.cloneNode(true); c.querySelectorAll('script,style,noscript,template').forEach((n) => n.remove());
  return (c.textContent || '').replace(/[ \\t]+/g, ' ').replace(/\\n\\s*\\n+/g, '\\n'); })()`;
// 숨은 창은 한 번에 둘까지만(12-15 22:59):
//   갱신 때 계정을 한꺼번에 읽어서, 창으로 읽는 서비스(Gemini · ChatGPT · Higgsfield · OpenClaw)가 여럿이면 창이 동시에 여러 개 떴음.
//   나머지는 앞 창이 닫힐 때까지 차례를 기다림 — 읽는 값은 같고 조금 늦게 뜰 뿐. Claude 계정은 창 없이 읽으므로 상관없음.
let hiddenBusy = 0;
const hiddenWait = [];
/**
 * 숨은 창에 주소를 띄워 화면 글을 읽음 — ready(text, url)가 참이 될 때까지 0.5초마다(최대 waitMs).
 *   창은 끝나면 반드시 없앰. 새 창은 막음. 인자는 readHiddenPageNow와 같음(차례만 기다림).
 * @returns {Promise<{ url, text, diag }>}
 */
async function readHiddenPage(...args) {
  if (hiddenBusy >= 2) await new Promise((r) => hiddenWait.push(r));
  hiddenBusy++;
  try { return await readHiddenPageNow(...args); }
  finally { hiddenBusy--; const next = hiddenWait.shift(); if (next) next(); }
}
/**
 * 사이트 화면을 숨은 창에 띄워 글을 읽음(readHiddenPage가 부름) — ready(글, 주소)가 true가 될 때까지 0.5초마다 다시 읽고(최대 waitMs), 돌려주는 값 { url, text, diag(진단 글) }. 창 종류는 기본(화면 밖
 *   그리기) · visible · hidden 중 하나. 끝나면 창은 반드시 없앰
 */
async function readHiddenPageNow(BrowserWindow, partition, url, ready, waitMs = 20000, account = null, { visible = false, hidden = false, frameRate = 4, readJs = null } = {}) {
  if (account) applyUa(require('electron').session.fromPartition(partition), account);
  // backgroundThrottling 끔: 숨은 창은 '안 보이는 쪽'으로 쳐서 그리기(rAF)가 멈추는데, 제미나이처럼 그리기 틀을 기다려 화면을 짓는 앱은
  //   글이 하나도 안 생김 (12-13 노트북: gemini.google.com/usage 가 30초 내내 빈 글 — '사용량 화면이 30초 안에 뜨지 않음')
  //   → 11:08 그래도 머리줄('Google 앱 · Google 계정')만 그려지고 본문은 안 뜸: 화면 밖 그리기(offscreen)로 바꿔 숨은 채로도
  //     실제 창처럼 그리게(보이는 영역·그리기 틀이 다 돎). 1초에 4번만 그려 CPU를 아낌.
  //   visible: 그래도 안 되면 '보이는 창'을 완전히 투명하게(opacity 0) 화면 위에 띄워 읽음 — 브라우저 입장에선 진짜 보이는 창.
  //     마우스는 통과·초점 안 뺏음·작업 표시줄에 안 뜸. 화면 밖(-32000)에 두면 가려진 창으로 쳐서 그리지 않음(시험에서 확인).
  //   hidden(12-15 14:47): 화면 밖 그리기 없이 그냥 숨은 보통 창 — OpenClaw처럼 보통 창에서만 도는 화면을 읽을 때(로그인 창과 같은 종류)
  const win = visible
    ? new BrowserWindow({ show: false, x: 0, y: 0, width: 1100, height: 900, frame: false, skipTaskbar: true, focusable: false, opacity: 0, hasShadow: false,
        webPreferences: { partition, sandbox: true, contextIsolation: true, backgroundThrottling: false } })
    : hidden
      ? new BrowserWindow({ show: false, width: 1100, height: 900, paintWhenInitiallyHidden: true, skipTaskbar: true,
          webPreferences: { partition, sandbox: true, contextIsolation: true, backgroundThrottling: false } })
      : new BrowserWindow({ show: false, width: 1100, height: 900, paintWhenInitiallyHidden: true,
          webPreferences: { partition, sandbox: true, contextIsolation: true, backgroundThrottling: false, offscreen: true } });
  if (visible) { try { win.setIgnoreMouseEvents(true); win.showInactive(); } catch {} }
  else if (!hidden) { try { win.webContents.setFrameRate(frameRate); } catch {} }
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.setAudioMuted(true);
  const guard = setTimeout(() => { if (!win.isDestroyed()) win.destroy(); }, waitMs + 15000);
  // 못 읽었을 때 원인을 보려고 — 화면 오류 글·불러오기 실패를 몇 개만 모아 둠(값·주소의 뒤쪽은 자름)
  const diag = [];
  win.webContents.on('console-message', (e) => {
    if ((e.level === 'error' || e.level === 3) && diag.length < 6) {
      const m = `[콘솔] ${String(e.message || '').replace(/https?:\/\/[^\s'"]+/g, (u) => u.replace(/[?#].*$/, '').slice(0, 70)).slice(0, 420)}`;
      if (!diag.includes(m)) diag.push(m);
    }
  });
  win.webContents.on('did-fail-load', (_e, code, desc, u) => {
    if (diag.length < 8) diag.push(`[불러오기 실패] ${code} ${desc} ${String(u).replace(/[?#].*$/, '').slice(0, 80)}`);
  });
  try {
    await win.loadURL(url);
    const t0 = Date.now();
    let text = '', cur = url;
    while (Date.now() - t0 < waitMs) {
      if (win.isDestroyed()) throw new Error(T('읽기 창이 중간에 닫힘'));
      cur = win.webContents.getURL();
      // readJs: 화면 글 대신 그 화면에서 뽑은 글(api-usage.js의 표 읽기)
      text = await win.webContents.executeJavaScript(readJs || READ_TEXT_JS, true).catch(() => '');
      if (ready(text, cur)) break;
      await new Promise((r) => setTimeout(r, 500));
    }
    if (!ready(text, cur)) {
      const info = await win.webContents.executeJavaScript(
        `JSON.stringify({ rs: document.readyState, scripts: document.scripts.length, els: document.querySelectorAll('*').length, `
        + `ua: navigator.userAgent.replace(/.*\\) /, '').slice(0, 60), vis: document.visibilityState })`, true).catch(() => '');
      diag.push(`[문서] ${info}`);
    }
    return { url: cur, text, diag };
  } finally {
    clearTimeout(guard);
    if (!win.isDestroyed()) win.destroy();
  }
}

module.exports = { authError, READ_TEXT_JS, readHiddenPage };
