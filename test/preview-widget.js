'use strict';
/**
 * preview-widget.js — 위젯 화면만 가짜 숫자로 띄워 찍는 시험용 시작점 (로그인 없음).
 *   xvfb-run -a npx electron --no-sandbox test/preview-widget.js
 *     PREVIEW_OUT=사진.png · PREVIEW_COUNT=4 · PREVIEW_SETTINGS='{"widgetStyle":"strip","look":"glass","mode":"light"}'
 *     PREVIEW_BG=dark|light  위젯 뒤에 깔 '바탕 화면'(그러데이션) — 투명 창 대신 실제 바탕처럼 보이게
 *     PREVIEW_JS='…'         찍기 전에 위젯 화면에서 돌릴 JS
 *   위젯이 알린 크기로 창을 맞추고 찍는다. 끝에 화면 오류 수와 위젯 크기를 적는다.
 */
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

const out = process.env.PREVIEW_OUT || path.join(__dirname, '..', 'docs', 'shots', 'widget.png');
let errors = 0, size = null;

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 320, height: 240, useContentSize: true, show: true, frame: false, backgroundColor: '#808080',
    webPreferences: { preload: path.join(__dirname, 'preview-widget-preload.js'), contextIsolation: true, sandbox: false, backgroundThrottling: false },
  });
  win.webContents.on('console-message', (e) => {
    if (e.level === 'error' || e.level === 3) errors++;
    console.log('[화면]', e.level, e.message);
  });
  ipcMain.on('widget:size', (_e, w, h, pad, radius) => { size = { w, h, pad, radius }; win.setContentSize(Math.ceil(w), Math.ceil(h)); });
  await win.loadFile(path.join(__dirname, '..', 'renderer', 'widget.html'), { query: { lang: process.env.PREVIEW_LANG || 'ko' } });   // PREVIEW_LANG=en 이면 영어판
  // 바탕 화면 흉내: 창 바탕(투명 대신)에 그러데이션 — CSSOM으로(CSP 지킴)
  const bg = process.env.PREVIEW_BG || 'dark';
  const grad = bg === 'light'
    ? 'linear-gradient(135deg, #c9d6e3 0%, #e9e2d6 55%, #b8c9b4 100%)'
    : 'linear-gradient(135deg, #1d2b3a 0%, #3a2d3f 50%, #24392f 100%)';
  await win.webContents.executeJavaScript(`document.documentElement.style.setProperty('background', ${JSON.stringify(grad)}, 'important'); document.body.style.setProperty('background', 'transparent', 'important'); 1`);
  await new Promise(r => setTimeout(r, 700));
  if (process.env.PREVIEW_JS) {
    try { console.log('JS:', await win.webContents.executeJavaScript(process.env.PREVIEW_JS)); }
    catch (e) { errors++; console.log('JS 오류:', e.message); }
  }
  await new Promise(r => setTimeout(r, Number(process.env.PREVIEW_WAIT || 400)));
  const img = await win.webContents.capturePage();
  fs.writeFileSync(out, img.toPNG());
  console.log('saved', out, '위젯 크기', JSON.stringify(size), '화면 오류', errors);
  app.exit(0);
});
