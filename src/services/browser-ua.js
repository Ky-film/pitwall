'use strict';
/**
 * src/services/browser-ua.js — 계정 저장소에 입히는 브라우저 이름(파이어폭스 이름 · 구글 주소에만)과 OpenClaw 칸의 '보이는 창' 미리 넣기.
 *
 * 누가 부르나: services/hidden-page.js(숨은 창마다 applyUa) · gemini.js · chatgpt.js · openclaw.js(applyFocusSpoof)
 *   · src/login-window.js(applyUa · UA_FIREFOX · BLOCKED_RE — src/services.js 입구로).
 * 조심할 것: Claude 칸은 머리글 고리를 쓰지 않는다(extras.js captureCostHeaders와 같은 고리라 함께 못 씀).
 *   UA_FIREFOX는 src/ua-firefox-preload.js의 것과 같아야 한다. 미리 넣기 파일은 한 칸 위(src/) 폴더에 있다.
 *
 * ▣ 로그인 길 둘 (12-12 23:20)
 *   ① 기본 — 앱 안 창(크롬과 같은 브라우저 이름).
 *   ② 막히면 — 같은 창을 '파이어폭스' 브라우저 이름으로 다시. 구글은 앱 안 로그인 창을 '안전하지 않은 브라우저'로 막을 때가 있는데
 *      파이어폭스 이름이면 통과되는 일이 많음(널리 쓰이는 우회 — 개발자 PC에서 직접 보지 못함).
 *   고른 길은 계정에 남기고(account.ua) 그 계정 저장소의 모든 창(로그인·숨은 읽기 창)에 같은 이름을 씀 — 로그인 때와 읽을 때 브라우저가 달라 보이면 다시 로그인을 요구할 수 있어서.
 */

// 맥이면 맥 파이어폭스 이름으로 — 운영체제가 다르게 보이면 구글이 의심할 수 있어서 (12-13 맥 검수)
const UA_FIREFOX = process.platform === 'darwin'
  ? 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:146.0) Gecko/20100101 Firefox/146.0'
  : 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:146.0) Gecko/20100101 Firefox/146.0';
const uaReady = new WeakSet();
// 파이어폭스 이름은 구글 로그인 화면에만(12-15 13:21 캡처 — Higgsfield 로그인 창에서 Cloudflare '사람 확인'을 해도
//   '보안 확인이 완료되지 않았어요'). 저장소 전체를 파이어폭스로 꾸미면 크로미엄인 실제 모습과 이름이 어긋나 Cloudflare 같은
//   사람 확인이 실패함 → 구글 주소로 가는 요청의 이름·크로미엄 표시만 바꾸고, 다른 사이트(higgsfield.ai · chatgpt.com 등)는 그대로.
const GOOGLE_URL_RE = /^https?:\/\/([^/]*\.)?(google\.com|google\.co\.kr|gstatic\.com|googleusercontent\.com)(:\d+)?(\/|$)/i;
const ffOn = new WeakSet();   // 지금 파이어폭스 이름을 쓰는 저장소(머리글 고리가 보고 판단)
/**
 * 계정 저장소에 브라우저 이름을 입힌다. 파이어폭스 이름이면 (12-15 00:52)
 *   이름만 바꾸면 크로미엄 표시가 남아 구글이 다시 막으므로 — 그 저장소에 한해 —
 *   ① 크로미엄만 보내는 머리글(sec-ch-ua…)을 뺀다(파이어폭스는 보내지 않음)
 *   ② 화면 스크립트보다 먼저 크로미엄 표시(userAgentData·vendor·window.chrome)를 지운다(src/ua-firefox-preload.js)
 *   Claude 칸은 하지 않는다: 콘솔 비용 머리글을 잡는 곳(extras.js captureCostHeaders)과 같은 머리글 고리를 쓰기 때문.
 * @param ses Electron session · @param account 계정(ua · service). 돌려주는 값 없음, 실패는 기록만.
 */
function applyUa(ses, account) {
  try {
    if (account?.ua !== 'firefox') { ffOn.delete(ses); return; }
    // Claude 칸: 머리글 고리를 extras.js(captureCostHeaders)가 잠깐 썼다 풀어서 함께 못 씀 → 예전처럼 저장소 전체 이름만
    if (!account.service || account.service === 'claude') { ses.setUserAgent(UA_FIREFOX); return; }
    ffOn.add(ses);
    if (uaReady.has(ses)) return;
    uaReady.add(ses);
    ses.webRequest.onBeforeSendHeaders((d, cb) => {
      const h = d.requestHeaders || {};
      if (ffOn.has(ses) && GOOGLE_URL_RE.test(d.url || '')) {
        for (const k of Object.keys(h)) if (/^sec-ch-ua/i.test(k) || /^user-agent$/i.test(k)) delete h[k];
        h['User-Agent'] = UA_FIREFOX;
      }
      cb({ requestHeaders: h });
    });
    // 구글 화면에서만 크로미엄 표시를 지움(그 파일 안에서 주소를 봄). 파일은 src/ 에 있음(이 폴더의 한 칸 위)
    const file = require('path').join(__dirname, '..', 'ua-firefox-preload.js');
    if (typeof ses.registerPreloadScript === 'function') ses.registerPreloadScript({ type: 'frame', filePath: file });
    else ses.setPreloads([...(ses.getPreloads?.() || []), file]);
  } catch (e) { console.warn('[로그인] 파이어폭스 이름 준비 실패:', String(e.message || e).slice(0, 160)); }
}
const focusReady = new WeakSet();
/** OpenClaw 칸 저장소에 '보이는 창·초점 있음' 미리 넣기를 한 번만 등록(src/focus-preload.js 설명) */
function applyFocusSpoof(ses) {
  try {
    if (focusReady.has(ses)) return;
    focusReady.add(ses);
    const file = require('path').join(__dirname, '..', 'focus-preload.js');   // 파일은 src/ 에 있음
    if (typeof ses.registerPreloadScript === 'function') ses.registerPreloadScript({ type: 'frame', filePath: file });
    else ses.setPreloads([...(ses.getPreloads?.() || []), file]);
  } catch (e) { console.warn('[OpenClaw] 미리 넣기 등록 실패:', String(e.message || e).slice(0, 160)); }
}
/** 잠깐 기본 이름으로(제미나이 읽기 재시도) — 다시 applyUa(ses, account)를 부르면 돌아옴 */
const uaPause = (ses) => { ffOn.delete(ses); };
/** 구글·오픈AI가 '이 브라우저로는 로그인할 수 없음'을 보일 때의 글 */
const BLOCKED_RE = /안전하지 않을 수 있|로그인할 수 없|may not be secure|couldn.t sign you in|browser or app may not|unsupported browser|지원되지 않는 브라우저/i;

module.exports = { UA_FIREFOX, GOOGLE_URL_RE, applyUa, applyFocusSpoof, uaPause, BLOCKED_RE };
