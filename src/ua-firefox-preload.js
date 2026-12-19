'use strict';
/**
 * ua-firefox-preload.js — '파이어폭스 이름'으로 여는 계정 저장소(구글·오픈AI 로그인이 막혔던 칸)의 화면에 미리 넣는 짧은 스크립트.
 *
 * 왜: 브라우저 이름(User-Agent)만 파이어폭스로 바꾸면, 크로미엄만 가진 표시(navigator.userAgentData · navigator.vendor
 *   'Google Inc.' · window.chrome)가 남아 구글이 '안전하지 않은 브라우저'로 다시 막는다(12-15 00:52 데스크톱
 *   제미나이 — 파이어폭스 이름으로 바꾼 뒤에도 막힘). 그 표시를 진짜 파이어폭스처럼 비운다.
 *
 * 무엇만: 화면 스크립트보다 먼저(페이지의 메인 세계에서) 위 세 가지를 지운다. 비밀번호·쿠키·화면 글은 읽지도 보내지도 않는다.
 * 어디에: src/services/browser-ua.js applyUa()가 그 계정 저장소에만 등록하고, 이 스크립트는 구글 주소의 화면에서만 돈다(12-15 13:21).
 */
const { webFrame } = require('electron');

// 구글 주소의 화면에서만(12-15 13:21 — 다른 사이트에서 꾸미면 Cloudflare 사람 확인이 실패함). 이름도 머리글과 같게 파이어폭스로.
webFrame.executeJavaScript(`(() => {
  if (!/(^|\\.)(google\\.com|google\\.co\\.kr)$/i.test(location.hostname)) return;
  const ua = /Mac/i.test(navigator.platform)
    ? 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:146.0) Gecko/20100101 Firefox/146.0'
    : 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:146.0) Gecko/20100101 Firefox/146.0';   // src/services/browser-ua.js UA_FIREFOX와 같아야 함
  const def = (k, v) => { try { Object.defineProperty(Navigator.prototype, k, { get: () => v, configurable: true }); } catch (e) {} };
  def('userAgent', ua); def('appVersion', ua.slice(8)); def('userAgentData', undefined); def('vendor', '');
  try { delete window.chrome; } catch (e) {}
})()`).catch(() => {});
