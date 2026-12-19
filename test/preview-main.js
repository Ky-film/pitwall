'use strict';
/**
 * preview-main.js — 로그인 없이 가짜 숫자로 화면만 띄워 사진을 찍는 시험용 시작점.
 *   xvfb-run -a npx electron --no-sandbox test/preview-main.js   (환경 변수로 조절)
 *     PREVIEW_OUT=사진.png       저장할 곳
 *     PREVIEW_COUNT=3            계정 수(0~7)
 *     PREVIEW_SIZE=1280,800      창 안쪽 크기(없으면 화면이 알려 준 '처음 크기'에 맞춤)
 *     PREVIEW_SETTINGS='{"mode":"light"}'  설정 덮어쓰기(preview-preload.js)
 *     PREVIEW_JS='…'             찍기 전에 화면에서 돌릴 JS(Promise면 기다림)
 *     PREVIEW_WAIT=1200          JS 뒤 기다릴 ms
 *   화면 콘솔의 오류(level error) 수를 끝에 적는다.
 * 실제 앱(main.js)과 같은 renderer 파일을 쓰고, preload만 가짜(preview-preload.js)로 바꾼다.
 */
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

const out = process.env.PREVIEW_OUT || path.join(__dirname, '..', 'docs', 'shots', 'preview.png');
let errors = 0;

app.whenReady().then(async () => {
  const size = process.env.PREVIEW_SIZE ? process.env.PREVIEW_SIZE.split(',').map(Number) : null;
  const win = new BrowserWindow({
    width: size ? size[0] : 760, height: size ? size[1] : 420, useContentSize: true, show: true, backgroundColor: '#121212',   // xvfb 안에서 보이게 — 숨긴 창은 움직임(전환·rAF)이 멈춤
    webPreferences: { preload: path.join(__dirname, 'preview-preload.js'), contextIsolation: true, sandbox: false, backgroundThrottling: false },
  });
  win.webContents.on('console-message', (e) => {
    const lv = e.level;
    if (lv === 'error' || lv === 3) errors++;
    console.log('[화면]', lv, e.message);
  });
  // 실제 앱처럼: 사용자가 창 크기를 안 정했으면 내용 크기에 맞추기
  ipcMain.on('window:fit', (_e, w, h) => { if (!size) win.setContentSize(Math.ceil(w), Math.ceil(h)); });
  await win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'), { query: { lang: process.env.PREVIEW_LANG || 'ko' } });   // PREVIEW_LANG=en 이면 영어판
  if (size) win.setContentSize(size[0], size[1]);
  await new Promise(r => setTimeout(r, 600));
  if (process.env.PREVIEW_JS) {
    try { console.log('JS:', await win.webContents.executeJavaScript(process.env.PREVIEW_JS)); }
    catch (e) { errors++; console.log('JS 오류:', e.message); }
  }
  await new Promise(r => setTimeout(r, Number(process.env.PREVIEW_WAIT || 900)));
  const img = await win.webContents.capturePage();
  fs.writeFileSync(out, img.toPNG());
  console.log('saved', out, win.getContentSize(), '화면 오류', errors);
  app.exit(0);
});
