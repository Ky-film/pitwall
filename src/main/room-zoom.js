'use strict';
/**
 * src/main/room-zoom.js — 세션 화면(방 · 따로 연 창의 서비스 화면) 확대 · 축소와 자리에 맞춘 줄여 그리기.
 *
 * 맡은 일:
 *   ① 칸마다 따로 하는 확대(사용자) — CSS(html { zoom })를 그 화면에만 넣음: userZoomOf · applyUserZoom · stepUserZoom · wireUserZoom
 *   ② 자리에 맞춘 확대율(setZoomFactor) — Higgsfield를 데스크톱 폭으로 · 아래로 쌓아 낮아진 방을 조금 줄여: fitRoomZoom
 *   둘은 곱해져 보인다.
 * 누가 부르나: rooms.js(방을 만들 때 · 자리 잡을 때) · room-windows.js(따로 연 창) · ipc/rooms.js(room:zoom — 칸 머리의 − % + 버튼).
 * 조심할 것: 화면 객체(view)에 붙여 두는 값 — __userZoom(사용자 배율) · __zoomCssKey(넣어 둔 CSS) · __fitZ(우리가 줄여 둔 방) · __stackFit.
 *   이름을 바꾸면 방을 창으로 옮길 때 배율을 넘겨주는 곳(room-windows.js)도 같이.
 */
const { IS_MAC } = require('./common');

// ─────────────────────────────────────────────────────────────
// 세션 화면 확대 · 축소 — 칸마다 따로(12-16 09:36)
//   크로미엄의 확대율(setZoomFactor)은 같은 로그인 저장소의 같은 사이트끼리 함께 바뀐다 — 같은 계정의 세션 둘을 나란히 열면 둘이 같이 커짐.
//   그래서 칸마다의 확대는 그 화면에만 넣는 CSS(html { zoom })로 한다. 주소가 바뀌면 사라지므로 화면이 뜰 때마다 다시 넣는다(dom-ready).
//   아래 fitRoomZoom(Higgsfield 폭 맞춤 · 낮은 방 줄여 그리기)은 setZoomFactor 그대로 — 둘은 곱해져 보인다.
//   길: Ctrl(맥 ⌘) + 휠 · Ctrl + '+' / '-' / '0' · 칸 머리의 − % + 버튼(화면 → room:zoom). 따로 연 창의 세션도 휠 · 단축키는 같다.
// ─────────────────────────────────────────────────────────────
const ROOM_ZOOMS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];   // 브라우저의 확대 단계와 같게
/** 그 화면의 지금 배율(정한 적 없으면 1) */
const userZoomOf = (view) => (view && view.__userZoom) || 1;
/** 배율을 그 화면에 넣음(이미 넣은 것은 걷고) */
async function applyUserZoom(view) {
  const wc = view && view.webContents;
  if (!wc || wc.isDestroyed()) return;
  const z = userZoomOf(view);
  const old = view.__zoomCssKey; view.__zoomCssKey = null;
  try { if (old) await wc.removeInsertedCSS(old); } catch { /* 주소가 바뀌어 이미 없음 */ }
  if (z === 1) return;
  try { view.__zoomCssKey = await wc.insertCSS(`html { zoom: ${z} !important; }`); } catch { /* 아직 안 뜬 화면 — dom-ready에서 다시 넣음 */ }
}
/** 한 단계 키우기('in') · 줄이기('out') · 처음으로('reset') → 새 배율 */
function stepUserZoom(view, dir) {
  if (!view) return 1;
  const cur = userZoomOf(view);
  let i = ROOM_ZOOMS.findIndex((v) => Math.abs(v - cur) < 0.01); if (i < 0) i = ROOM_ZOOMS.indexOf(1);
  const z = dir === 'reset' ? 1 : ROOM_ZOOMS[Math.max(0, Math.min(ROOM_ZOOMS.length - 1, i + (dir === 'in' ? 1 : -1)))];
  view.__userZoom = z;
  applyUserZoom(view);
  return z;
}
/** 화면에 확대 길을 닮: Ctrl+휠 · Ctrl +/-/0 · 주소가 바뀌면 다시 넣기. onZoom(z): 배율이 바뀔 때(칸 머리의 숫자를 고치라고) */
function wireUserZoom(view, onZoom) {
  const wc = view.webContents;
  const step = (dir) => { const z = stepUserZoom(view, dir); try { onZoom && onZoom(z); } catch { /* 창이 닫히는 중 */ } };
  wc.on('zoom-changed', (_e, dir) => step(dir === 'in' ? 'in' : 'out'));   // Ctrl(⌘) + 휠
  wc.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown' || !(IS_MAC ? input.meta : input.control) || input.alt) return;
    const k = input.key;
    if (k === '=' || k === '+') { e.preventDefault(); step('in'); }
    else if (k === '-' || k === '_') { e.preventDefault(); step('out'); }
    else if (k === '0') { e.preventDefault(); step('reset'); }
  });
  wc.on('dom-ready', () => { view.__zoomCssKey = null; if (userZoomOf(view) !== 1) applyUserZoom(view); });   // 새 주소: 넣어 둔 CSS가 사라졌음
}

// ─────────────────────────────────────────────────────────────
// 자리에 맞춘 확대율
// ─────────────────────────────────────────────────────────────
/**
 * 좁은 자리에서 Higgsfield가 모바일 화면으로 바뀌지 않게(12-15 23:38 화면: 옆으로 열었더니 '모바일 지원 곧 제공 예정 — 데스크톱에서만'):
 *   Higgsfield는 화면 폭이 좁으면 모바일 화면을 내는데 에셋·만들기가 거기서는 안 됨 → 자리가 DESKTOP_MIN_W보다 좁으면
 *   그 비율만큼 줄여 그려(확대율) 사이트에는 데스크톱 폭으로 보이게 함. 다른 사이트는 건드리지 않음.
 *   확대율은 같은 로그인 저장소의 같은 사이트 창끼리 함께 바뀜(크로미엄 동작) — 창마다 자리 잡을 때 다시 맞춤.
 */
const DESKTOP_MIN_W = 1280;
/**
 * 아래로 쌓아 낮아진 방(화면이 fit을 알려 줌 — 설정 roomStack 'v')은 조금 줄여 그려 한 번에 더 많이 보이게 한다
 *   높이가 ROOM_FIT_H보다 낮으면 그 비율만큼, 글씨가 너무 작아지지 않게 ROOM_FIT_MIN까지만. 그보다 높은 방 · 옆으로 쌓은 방은 그대로(100%).
 *   우리가 줄여 둔 방만 되돌림(view.__fitZ) — 그 밖의 방의 확대율은 건드리지 않음.
 */
const ROOM_FIT_H = 520, ROOM_FIT_MIN = 0.75;
/**
 * 방 화면(view)의 확대 배율을 칸 크기에 맞춤 — Higgsfield는 데스크톱 폭(DESKTOP_MIN_W)으로 보이게 줄이고, 낮은 방(stackFit)은 높이 / ROOM_FIT_H(최소 ROOM_FIT_MIN)로 줄임. 손댄 적 없는 일반 방은
 *   그대로 둠 · 실패해도 화면은 뜸
 */
function fitRoomZoom(view, width, height, stackFit) {
  try {
    const wc = view && view.webContents;
    if (!wc || wc.isDestroyed() || !(width > 0)) return;
    view.__stackFit = !!stackFit;
    let host = ''; try { host = new URL(wc.getURL()).hostname; } catch { /* 빈 화면 */ }
    const higgs = /(^|\.)higgsfield\.ai$/.test(host);
    const zw = higgs ? Math.max(0.5, Math.min(1, width / DESKTOP_MIN_W)) : 1;                     // Higgsfield: 데스크톱 폭으로 보이게
    const zh = stackFit && height > 0 ? Math.max(ROOM_FIT_MIN, Math.min(1, height / ROOM_FIT_H)) : 1;   // 낮은 방: 더 많이 보이게
    const z = Math.min(zw, zh);
    if (!higgs && zh >= 1 && !view.__fitZ) return;   // 손댄 적 없는 방은 그대로 둠
    view.__fitZ = !higgs && zh < 1;
    if (Math.abs(wc.getZoomFactor() - z) > 0.01) wc.setZoomFactor(z);
  } catch { /* 맞추지 못해도 화면은 그대로 뜸 */ }
}
/** 다른 주소로 옮겨 가도 지금 자리에 다시 맞춤 — 방 · 따로 연 창의 'did-navigate'에서 */
function refitOnNavigate(view) {
  try { const b = view.getBounds(); fitRoomZoom(view, b.width, b.height, !!view.__stackFit); } catch { /* 닫히는 중 */ }
}

module.exports = { userZoomOf, applyUserZoom, stepUserZoom, wireUserZoom, fitRoomZoom, refitOnNavigate };
