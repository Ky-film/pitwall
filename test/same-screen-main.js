'use strict';
/**
 * same-screen-main.js — '같은 화면 시험'의 찍는 쪽(Electron 시작점). 코드를 정리(나누기 · 옮기기 · 이름 바꾸기)한 뒤
 *   화면이 한 픽셀도 달라지지 않았는지 보려고, 정리 전 소스와 정리 뒤 소스를 똑같은 조건으로 찍는다.
 *   부르는 곳: test/same-screen.sh(직접 부르지 않음). 견주기는 test/same-screen-compare.py.
 *
 * 같은 조건을 만드는 법
 *   - 시각: 화면 쪽 Date를 SAME_NOW(밀리초)로 고정(CDP로 페이지 스크립트보다 먼저 넣음). 가짜 상태(preview-preload)도 PREVIEW_NOW로 같은 때.
 *   - 움직임: 애니메이션 · 전환 · 글자 커서를 끈 CSS를 넣음(찍는 때에 따라 픽셀이 달라지지 않게).
 *   - 화면 소스: SAME_APP(소스 폴더)의 renderer/index.html. preload는 늘 이 파일 옆의 preview-preload.js(두 소스가 같은 가짜 상태를 받게).
 *
 * 환경 변수: SAME_APP · SAME_OUT(사진 폴더) · SAME_LOOK · SAME_MODE · SAME_W · SAME_H · SAME_NOW · SAME_MONO(1이면 흑백)
 *   찍는 장면(한 번 켜서 차례로): 칸 판(none) → 설정 갈래마다(acct · look · read · svc-api · svc-code · svc-higgs · svc-openclaw · alert · widget · phone · mcp · win)
 *   → 보기 조절 판 → 칸 ⋯ 메뉴 → 테마 메뉴. 장면 이름은 사진 이름에 들어감.
 */
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

const APP = process.env.SAME_APP;
const OUT = process.env.SAME_OUT;
const W = Number(process.env.SAME_W || 1100), H = Number(process.env.SAME_H || 820);
const NOW = Number(process.env.SAME_NOW || 1797300000000);
const tag = `${process.env.SAME_LOOK}_${process.env.SAME_MODE}${process.env.SAME_MONO === '1' ? '_mono' : ''}_${W}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LOG = (...a) => { try { fs.appendFileSync(path.join(OUT, '_log.txt'), a.join(' ') + '\n'); } catch { /* 폴더 없음 */ } };

// 화면 쪽 시각 고정: 인자 없는 new Date() · Date.now()만 SAME_NOW로(다른 쓰임은 그대로)
const CLOCK = `(() => { const T = ${NOW}; const OD = Date;
  function FD(...a) { if (!new.target) return new OD(T).toString(); return a.length ? new OD(...a) : new OD(T); }
  FD.prototype = OD.prototype; FD.now = () => T; FD.parse = OD.parse; FD.UTC = OD.UTC; window.Date = FD; })();`;
const CALM = '*, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; scroll-behavior: auto !important; }';

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: W, height: H, useContentSize: true, show: true, backgroundColor: '#121212',
    webPreferences: { preload: path.join(__dirname, 'preview-preload.js'), contextIsolation: true, sandbox: false, backgroundThrottling: false },
  });
  let errors = 0;
  win.webContents.on('console-message', (e) => { if (e.level === 'error' || e.level === 3) { errors++; console.log('[화면 오류]', e.message); LOG('[화면 오류]', e.message); } });
  ipcMain.on('window:fit', () => {});   // 창 크기는 고정
  const dbg = win.webContents.debugger;
  await win.loadURL('about:blank');   // 빈 쪽을 먼저 — 쪽이 없을 때 CDP Page.enable이 답하지 않았음
  LOG('시작'); dbg.attach('1.3'); LOG('붙음');
  await dbg.sendCommand('Page.enable');
  await dbg.sendCommand('Page.addScriptToEvaluateOnNewDocument', { source: CLOCK });
  LOG('스크립트 넣음'); await win.loadFile(path.join(APP, 'renderer', 'index.html')); LOG('실림');
  await win.webContents.insertCSS(CALM);
  win.setContentSize(W, H);
  await sleep(900);
  const js = (s) => win.webContents.executeJavaScript(s).catch((e) => `JS 오류: ${e.message}`);
  // 찍기 직전에 웹 애니메이션(element.animate · 끝없이 도는 것 포함 — CSS로는 안 멈춤)을 모두 끝내거나 지움, 초점 테두리도 걷음
  const settle = `(() => { for (const a of document.getAnimations()) { try { if (a.effect?.getTiming?.().iterations === Infinity) a.cancel(); else a.finish(); } catch { try { a.cancel(); } catch {} } }
    document.activeElement?.blur?.(); return 1; })()`;
  const shot = async (name) => { await sleep(450); await js(settle); await sleep(120); const img = await win.webContents.capturePage(); fs.writeFileSync(path.join(OUT, `${tag}_${name}.png`), img.toPNG()); };

  // 1) 칸 판
  await shot('none');
  // 2) 설정 갈래마다(서비스 탭은 항목까지 — ui-check.sh와 같은 길)
  for (const tab of ['acct', 'look', 'read', 'svc-api', 'svc-code', 'svc-higgs', 'svc-openclaw', 'alert', 'widget', 'phone', 'mcp', 'win']) {
    const sv = tab.startsWith('svc-') ? tab.slice(4) : '';
    // ui-check.sh와 같은 길: 서비스 항목을 잴 때는 숨긴 시험 계정 셋(Higgsfield 둘 · OpenClaw 하나)을 상태에 끼워 넣고 setSvc로 고름
    const r = await js(`(() => { toggleSettings(true);
      const sv = '${sv}';
      if (sv) {
        if (!state.accounts.some((a) => a.id === 'zh')) state.accounts = state.accounts.concat([
          { id: 'zh', name: 'Higgsfield 시험', service: 'higgsfield', status: 'ok', hidden: true },
          { id: 'zh2', name: 'Higgsfield 시험 2', service: 'higgsfield', status: 'ok', hidden: true },
          { id: 'zo', name: 'OpenClaw 시험 계정', service: 'openclaw', status: 'ok', hidden: true, gatewayUrl: 'http://openclaw-main.tailnet-example.ts.net:18789' }]);
        renderSettings(state); setTab('svc'); setSvc(sv);
      } else setTab('${tab}');
      const on = document.querySelector('.set-nav .on')?.dataset.tab, sp = document.querySelector('#svc-pick .on')?.dataset.v;
      return (sv ? on === 'svc' && sp === sv : on === '${tab}') ? 'ok' : '탭이 열리지 않음 ' + on + ' ' + sp; })()`);
    if (r !== 'ok') { console.log('장면', tab, r); LOG('장면', tab, r); }
    await shot(`set-${tab}`);
    await js('toggleSettings(false)');
  }
  // 3) 보기 조절 판 · 칸 ⋯ 메뉴 · 테마 메뉴
  await js(`document.querySelector('#btn-view')?.click()`); await shot('viewpop'); await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`);
  await js(`document.querySelector('.col .col-menu')?.click()`); await shot('colmenu'); await js(`document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))`);
  await js(`document.querySelector('#btn-theme')?.click()`); await shot('thememenu'); await js(`document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))`);
  console.log('찍음', tag, '화면 오류', errors); LOG('찍음', tag, '화면 오류', errors);
  app.exit(0);
});
