'use strict';
/**
 * src/main/lang.js — 앱의 언어(한국어 · 영어)를 정하고, 바꾸면 모든 화면을 다시 그림(12-19 영어판).
 *   고른 것: · 바꾸면 바로(창을 1초쯤 다시 그림)
 *
 * ▣ 언어는 이 차례로 정함
 *   1) 설치 프로그램이 남긴 쪽지(설정 폴더의 install-lang.txt — 'ko' 또는 'en'): 처음 켤 때 설정(settings.lang)에 옮기고 쪽지는 지움.
 *      다시 설치하며 다른 언어를 고르면 그 언어로 바뀜(설치 때 고른 것이 가장 새 뜻이라서)
 *   2) 설정 settings.lang ('ko' · 'en') — 설정 › 일반 › 언어
 *   3) 둘 다 없으면 컴퓨터 언어(app.getLocale()가 ko로 시작하면 한국어, 아니면 영어)
 *
 * ▣ 화면에 언어 알리기: 창을 열 때 주소에 ?lang=en (pageOpts) — renderer/i18n.js가 읽음
 * ▣ 바꾸면(applyLang): main 글(트레이 메뉴 · 알림)은 바로, 화면은 모든 앱 창을 새 주소로 다시 불러옴.
 *   허브 창은 열어 둔 세션 칸을 먼저 닫음(화면이 새로 뜨면 칸 배치를 모르므로 — rooms.js reviveContents와 같은 까닭)
 *
 * 누가 부르나: main.js(처음 — initLang) · settings-apply.js(설정 lang이 바뀌면 applyLang) · 창을 여는 곳들(pageOpts)
 * 조심할 것: 세션 화면(서비스 웹 페이지)은 건드리지 않는다 — 그건 그 서비스의 언어.
 */
const fs = require('fs');
const path = require('path');
const I18N = require('../../renderer/i18n');

const LANGS = ['ko', 'en'];
const NOTE_FILE = 'install-lang.txt';

/** 설치 프로그램이 남긴 쪽지 읽고 지우기 — 없거나 이상하면 null */
function takeInstallNote(dir) {
  const f = path.join(dir, NOTE_FILE);
  let v = null;
  try { v = fs.readFileSync(f, 'utf8').trim().toLowerCase(); } catch { return null; }
  try { fs.unlinkSync(f); } catch { /* 지우지 못해도 다음에 또 읽을 뿐 */ }
  return LANGS.includes(v) ? v : null;
}

/** 처음 켤 때: 쪽지 → 설정 → 컴퓨터 언어 차례로 정해 main에 넣고 그 값을 돌려줌 */
function initLang(store, app) {
  const note = takeInstallNote(app.getPath('userData'));
  if (note && store.settings.lang !== note) store.setSettings({ lang: note });
  let l = store.settings.lang;
  if (!LANGS.includes(l)) {
    const loc = String(app.getLocale?.() || '').toLowerCase();
    l = loc.startsWith('ko') ? 'ko' : 'en';
  }
  I18N.setLang(l);
  return l;
}

/** loadFile의 둘째 인수 — 화면에 지금 언어를 알림 */
const pageOpts = () => ({ query: { lang: I18N.lang } });

/**
 * 언어를 바꿈: main 글 → 트레이 → 모든 앱 창(file:// 화면)을 새 언어 주소로 다시 불러옴.
 * deps: { S, BrowserWindow, buildTrayMenu, closeRooms }
 */
function applyLang(l, deps) {
  const { S, BrowserWindow, buildTrayMenu, closeRooms } = deps;
  I18N.setLang(l);
  try { buildTrayMenu(); } catch { /* 트레이가 아직 없음 */ }
  if (S.win && !S.win.isDestroyed()) closeRooms();
  for (const w of BrowserWindow.getAllWindows()) {
    if (w.isDestroyed()) continue;
    const wc = w.webContents;
    let u;
    try { u = new URL(wc.getURL()); } catch { continue; }
    if (u.protocol !== 'file:' || !/\/renderer\/[^/]+\.html$/.test(decodeURIComponent(u.pathname))) continue;   // 앱 화면만(로그인 창 · 서비스 화면은 그대로)
    u.searchParams.set('lang', I18N.lang);
    wc.loadURL(u.toString()).catch(() => {});
  }
}

module.exports = { initLang, applyLang, pageOpts, takeInstallNote, LANGS };
