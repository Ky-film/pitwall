'use strict';
/**
 * focus-preload.js — OpenClaw 칸 저장소의 화면에 미리 넣는 짧은 스크립트(12-15 14:47).
 *
 * 왜: OpenClaw 웹 화면(Control UI)은 창이 보이고(visibilityState) 초점이 있을 때·쉬는 틈(requestIdleCallback)에 일을 미루는 곳이 많다.
 *   허브가 숨은 창으로 읽으면 게이트웨이는 '연결됨'인데 사용량 값이 30초 내내 '—'였고, 같은 저장소의 보이는 '연결하기' 창에서는
 *   바로 숫자가 떴다(기록 14:45:49 '연결하기 창 — 비용 숫자가 보임' · 그 뒤 숨은 창 읽기는 계속 '—').
 *   → 숨은 창에서도 '보이는 창·초점 있음'으로 알려 주고, 쉬는 틈 콜백은 바로 부른다.
 *
 * 무엇만: 창이 보이는지·초점이 있는지의 답과 requestIdleCallback만 바꾼다. 화면 글·쿠키·토큰은 읽지도 보내지도 않는다.
 * 어디에: src/services/browser-ua.js applyFocusSpoof()가 OpenClaw 칸 저장소에만 등록(다른 서비스 칸에는 넣지 않음).
 */
const { webFrame } = require('electron');

webFrame.executeJavaScript(`(() => {
  const def = (o, k, v) => { try { Object.defineProperty(o, k, { get: () => v, configurable: true }); } catch (e) {} };
  def(Document.prototype, 'visibilityState', 'visible');
  def(Document.prototype, 'hidden', false);
  try { Document.prototype.hasFocus = function () { return true; }; } catch (e) {}
  try { window.requestIdleCallback = (cb) => setTimeout(() => cb({ didTimeout: false, timeRemaining: () => 50 }), 1); window.cancelIdleCallback = (id) => clearTimeout(id); } catch (e) {}
})()`).catch(() => {});
