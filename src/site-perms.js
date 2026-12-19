'use strict';
/**
 * src/site-perms.js — 사이트 권한 요청 (12-16 05:30 시안 6 나:)
 *
 * ▣ 왜: Electron은 처리기가 없으면 사이트가 청하는 권한을 모두 허용함. 세션(방) · 계정 창 · 로그인 창은 남의 사이트를 띄우므로,
 *   마이크 · 카메라 같은 것은 사용자가 한 번은 보고 정하게 함(12-16 검수 M8).
 *
 * ▣ 규칙(요청 하나마다)
 *   ① 늘 거부(DENY): 기기 · 파일에 닿는 것 — hid · serial · usb · nfc · smart-card · fileSystem · midiSysex · captured-surface-control · unknown.
 *      고른 넷 밖이지만 묻지도 않고 열어 두기엔 위험해 막아 둠(쓰는 서비스가 생기면 ASK로 옮길 것).
 *   ② 묻는 것(ASK): media(마이크 mic · 카메라 cam — 요청의 mediaTypes로 가림) · display-capture(화면 공유 screen) · geolocation(위치 geo).
 *      - 사이트(호스트)마다 · 종류마다 처음 한 번만 물음 → 허용 · 거부를 설정 sitePerms에 기억({ 'claude.ai': { mic: true, cam: false } }).
 *        거부도 기억함 — 되돌리기는 설정의 '사이트 권한 초기화'(src/main/ipc/settings.js 'perms:reset').
 *      - 사용자가 보는 창에서 온 요청만 물음. 숨은 읽기 창(사용량을 읽으려 잠깐 띄우는 창)은 묻지 않고 늘 거부(userWindowOf).
 *      - https 사이트만(시험 실행에서는 이 컴퓨터 주소 http://127.0.0.1 · localhost도).
 *   ③ 나머지(알림 · 복사 · 전체 화면 · 포인터 잠금 …): 지금처럼 허용.
 *
 * ▣ 묻는 창: 그 창에 붙는 운영체제 확인 창(dialog.showMessageBox) — 방 화면은 허브 화면 위에 얹혀 있어 앱이 그린 창은 가려짐.
 *   제목 = 사이트 주소(호스트만), 본문 = '마이크를 사용하려고 해요.', 버튼 = 허용 · 거부(닫으면 거부).
 *
 * ▣ 화면 공유: Electron은 고르는 창이 없어(setDisplayMediaRequestHandler를 안 걸면 아예 안 됨) 허용하면 그 창이 놓인 모니터의 화면 전체를 넘김.
 *
 * main.js와는 createSitePerms(opts)로만 닿음. 판단(kindsOf · siteOf · decide · askText)은 Electron 없이 돌아 test/site-perms.test.js가 봄.
 */

/** 묻는 종류 → 화면 글 */
const { T, K } = require('../renderer/i18n');   // 화면 글 언어(한국어 · 영어) — renderer/i18n.js
const KIND_KO = { mic: K('마이크'), cam: K('카메라'), screen: K('화면 공유'), geo: K('위치') };
const KINDS = Object.keys(KIND_KO);
/** 늘 거부하는 권한(Electron 이름) */
const DENY = new Set(['hid', 'serial', 'usb', 'nfc', 'smart-card', 'fileSystem', 'midiSysex', 'captured-surface-control', 'unknown']);

/** 권한 요청 → 물을 종류들. 묻는 권한이 아니면 null */
function kindsOf(permission, details) {
  if (permission === 'media') {
    const t = Array.isArray(details?.mediaTypes) ? details.mediaTypes : [];
    const k = [...(t.includes('audio') ? ['mic'] : []), ...(t.includes('video') ? ['cam'] : [])];
    return k.length ? k : ['mic', 'cam'];   // 종류를 모르면 둘 다로 침
  }
  if (permission === 'display-capture') return ['screen'];
  if (permission === 'geolocation' || permission === 'geolocation-approximate') return ['geo'];
  return null;
}
/** 주소 → 사이트(호스트). 물을 수 없는 주소(https가 아님 · 파일 · 빈 값)는 null. loopback: 시험 실행에서 이 컴퓨터 주소(http)도 받음 */
function siteOf(url, { loopback = false } = {}) {
  let u; try { u = new URL(String(url || '')); } catch { return null; }
  const host = u.hostname.toLowerCase();
  if (!host || host.length > 100) return null;
  if (u.protocol === 'https:') return host;
  if (loopback && u.protocol === 'http:' && (host === '127.0.0.1' || host === 'localhost')) return host;
  return null;
}
/**
 * 기억한 값으로 정함 → { verdict: 'allow' | 'deny' | 'ask', need: 물을 종류들 }
 *   하나라도 거부해 둔 것이 있으면 거부 · 모두 허용해 뒀으면 허용 · 아니면 아직 안 정한 것만 물음
 */
function decide(saved, kinds) {
  const s = saved && typeof saved === 'object' ? saved : {};
  if (kinds.some((k) => s[k] === false)) return { verdict: 'deny', need: [] };
  const need = kinds.filter((k) => s[k] !== true);
  return need.length ? { verdict: 'ask', need } : { verdict: 'allow', need: [] };
}
/** 확인 창 본문 */
function askText(kinds) {
  if (kinds.includes('screen')) return T('화면 전체를 공유하려고 해요.');
  if (kinds.includes('geo')) return T('위치를 확인하려고 해요.');
  const names = kinds.map((k) => T(KIND_KO[k]));   // 표는 K(열쇠) — 지금 언어로
  return T('{0}를 사용하려고 해요.', [names.length > 1 ? T('{0}와 {1}', [names.slice(0, -1).join(' · '), names[names.length - 1]]) : `${names[0]}`]);
}

/**
 * @param {object} o
 * @param {object} o.store                 src/store.js — settings.sitePerms를 읽고 setSettings로 씀
 * @param {Electron.Dialog} o.dialog
 * @param {typeof Electron.BrowserWindow} o.BrowserWindow
 * @param {Electron.WebContents} o.webContents      electron.webContents(화면 공유 요청의 프레임에서 창을 찾음)
 * @param {Electron.DesktopCapturer} o.desktopCapturer
 * @param {Electron.Screen} o.screen
 * @param {(wc) => BrowserWindow|null} o.hostWindowOf  방 · 계정 창처럼 창 안에 얹은 화면(WebContentsView)이 놓인 창. 아니면 null
 * @param {() => void} [o.onChange]         기억이 바뀜(화면의 설정 값이 따라오게)
 * @param {(...a) => void} [o.log]
 * @param {'allow'|'deny'|'ask'|''} [o.testAnswer] 시험(CU_PERM_ANSWER — main이 시험 실행에서만 넘김): allow · deny = 확인 창 없이 그 답 ·
 *   ask = 확인 창을 실제로 띄움. 셋 다 이 컴퓨터 주소(http://127.0.0.1)를 사이트로 받음
 */
function createSitePerms({ store, dialog, BrowserWindow, webContents, desktopCapturer, screen, hostWindowOf, onChange, log, testAnswer }) {
  const say = log || (() => {});
  const loopback = !!testAnswer;   // 시험 실행에서만 이 컴퓨터 주소를 사이트로 받음
  const pending = new Map();       // '사이트|종류들' → 묻는 중인 약속(같은 것을 두 번 띄우지 않게)
  const savedOf = (site) => (store.settings.sitePerms || {})[site] || {};

  /**
   * 사용자가 보는 창인가 → 그 창. 아니면 null.
   *   방 · 계정 창의 화면은 main이 알려 줌(hostWindowOf). 그 밖은 창 자체의 화면일 때만(로그인 창과 그 창이 연 창).
   *   숨은 읽기 창은 show:false · 투명(opacity 0) · 초점 못 받음(focusable:false) · 화면 밖 그리기(offscreen) 가운데 하나라 여기서 걸러짐
   *   — 새로 숨은 창을 만들 때도 이 넷 중 하나를 지킬 것(src/services/hidden-page.js readHiddenPage · claude-api.js · extras.js · higgs-prices.js).
   */
  function userWindowOf(wc) {
    try {
      if (!wc || wc.isDestroyed()) return null;
      if (typeof wc.isOffscreen === 'function' && wc.isOffscreen()) return null;
      const w = (hostWindowOf && hostWindowOf(wc)) || BrowserWindow.fromWebContents(wc);
      if (!w || w.isDestroyed() || !w.isVisible() || w.isMinimized() || !w.isFocusable()) return null;
      if (typeof w.getOpacity === 'function' && w.getOpacity() < 0.05) return null;
      return w;
    } catch { return null; }
  }

  /** 기억하기 */
  function remember(site, kinds, ok) {
    const all = { ...(store.settings.sitePerms || {}) };
    all[site] = { ...(all[site] || {}), ...Object.fromEntries(kinds.map((k) => [k, !!ok])) };
    store.setSettings({ sitePerms: all });
    try { onChange?.(); } catch { /* 화면 없음 */ }
  }

  /** 이 사이트의 이 종류들을 허용할지 — 기억한 값이 있으면 그것, 없으면 물어서 기억함 */
  function resolve(site, kinds, hostWin) {
    const d = decide(savedOf(site), kinds);
    if (d.verdict !== 'ask') return Promise.resolve(d.verdict === 'allow');
    const key = `${site}|${d.need.join('+')}`;
    if (pending.has(key)) return pending.get(key);
    const p = (async () => {
      let ok = false;
      if (testAnswer === 'allow' || testAnswer === 'deny') { ok = testAnswer === 'allow'; console.log(`[권한] 물음 ${site} · ${d.need.join('+')} · "${askText(d.need)}" → ${ok ? '허용' : '거부'}`); }
      else {
        say(`[권한] 확인 창: ${site} ${d.need.join('+')}`);
        const r = await dialog.showMessageBox(hostWin, {
          type: 'question', title: site, message: site,
          detail: T('{0}\n선택은 이 사이트에 기억돼요.', [askText(d.need)]),
          buttons: ['허용', '거부'], defaultId: 1, cancelId: 1, noLink: true,
        });
        ok = r.response === 0;
      }
      remember(site, d.need, ok);
      say(`[권한] ${site} ${d.need.join('+')} ${ok ? '허용' : '거부'}`);
      return ok;
    })().catch((e) => { say(`[권한] 묻기 실패 ${e && e.message}`); return false; }).finally(() => pending.delete(key));
    pending.set(key, p);
    return p;
  }

  /** 세션 하나에 처리기를 검 — main이 세션이 만들어질 때마다 부름(app 'session-created') */
  function guard(ses) {
    if (!ses || ses.__sitePermsGuarded) return;
    ses.__sitePermsGuarded = true;
    // 요청(getUserMedia · getCurrentPosition …): 허용 · 거부를 돌려줌
    ses.setPermissionRequestHandler((wc, permission, cb, details) => {
      if (DENY.has(permission)) return cb(false);
      const kinds = kindsOf(permission, details);
      if (!kinds) return cb(true);   // 나머지는 지금처럼 허용
      const site = siteOf(details?.requestingUrl || details?.securityOrigin || (wc && !wc.isDestroyed() ? wc.getURL() : ''), { loopback });
      const hostWin = userWindowOf(wc);
      if (!site || !hostWin) return cb(false);   // 숨은 창 · 물을 수 없는 주소
      resolve(site, kinds, hostWin).then((ok) => cb(!!ok));
    });
    // 미리 묻기(navigator.permissions.query · 기기 목록): 거부해 둔 것만 '안 됨'. 아직 안 정한 것은 '될 수 있음'으로 —
    //   여기서 '안 됨'이라 하면 사이트가 요청조차 보내지 않아 물을 기회가 없음
    ses.setPermissionCheckHandler((wc, permission, origin, details) => {
      if (DENY.has(permission)) return false;
      const kinds = permission === 'media'
        ? (details?.mediaType === 'audio' ? ['mic'] : details?.mediaType === 'video' ? ['cam'] : ['mic', 'cam'])
        : kindsOf(permission, null);
      if (!kinds) return true;
      const site = siteOf(details?.requestingUrl || origin, { loopback });
      if (!site || (wc && !userWindowOf(wc))) return false;
      const s = savedOf(site);
      return !kinds.every((k) => s[k] === false);
    });
    // 기기 고르기(hid · serial · usb)는 열지 않음
    try { ses.setDevicePermissionHandler(() => false); } catch { /* 옛 Electron */ }
    // 화면 공유(getDisplayMedia): 허용하면 그 창이 놓인 모니터의 화면 전체
    try {
      ses.setDisplayMediaRequestHandler((request, callback) => {
        const refuse = () => { try { callback(null); } catch { try { callback({}); } catch { /* 이미 끝남 */ } } };
        let wc = null; try { wc = request.frame ? webContents.fromFrame(request.frame) : null; } catch { /* 프레임이 사라짐 */ }
        const site = siteOf(request.securityOrigin || (wc && !wc.isDestroyed() ? wc.getURL() : ''), { loopback });
        const hostWin = userWindowOf(wc);
        if (!site || !hostWin || !request.videoRequested) return refuse();
        resolve(site, ['screen'], hostWin).then(async (ok) => {
          if (!ok) return refuse();
          const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } });
          const at = String(screen.getDisplayMatching(hostWin.getBounds()).id);
          const src = sources.find((x) => String(x.display_id) === at) || sources[0];
          if (!src) return refuse();
          callback({ video: src });
        }).catch(() => refuse());
      });
    } catch { /* 옛 Electron */ }
  }

  /** 기억한 것을 모두 지움 → 지운 사이트 수 */
  function reset() {
    const n = Object.keys(store.settings.sitePerms || {}).length;
    store.setSettings({ sitePerms: {} });
    try { onChange?.(); } catch { /* 화면 없음 */ }
    say(`[권한] 사이트 권한 초기화(${n}곳)`);
    return n;
  }

  return { guard, reset, userWindowOf };
}

module.exports = { createSitePerms, kindsOf, siteOf, decide, askText, DENY, KINDS, KIND_KO };
