'use strict';
/**
 * src/widget/geom.js — 위젯 모드가 같이 쓰는 값과 작은 도우미(상태 없음).
 *
 * 맡은 일: 시간 · 여백 값, 모션 곡선(ease · lerp), 네모 계산(inset · lerpRect), 화면 배율 눈금에 맞춰 창 놓기(gridOf · fitRect · moveTo).
 * 누가 부르나: src/widget-window.js와 src/widget/* 모두.
 * 조심할 것: '눈금 맞추기'(아래 주석)는 배율 125 · 150%에서 투명 창이 걸을 때 상자가 비치던 원인을 막는 것 — 창을 옮길 때는 moveTo/fitRect를 거친다.
 */
const { screen } = require('electron');
const Roam = require('../../renderer/widget-roam');

const MARGIN = 16;          // 기본 자리: 작업 영역 오른쪽 아래에서 면까지 여백
const MOVE_MS = 320;        // 유령 창이 미끄러지는 시간
const FADE_MS = 120;        // 위젯이 나타나는 시간
const TICK = 16;            // 트윈 간격(ms)
const DRAG_SLOP = 3;        // 이만큼 움직여야 끌기로 봄(두 번 누르기와 헷갈리지 않게)
const ROAM_RADIUS = Roam.RADIUS;   // 돌아다니기: 홈에서 이만큼 안
/**
 * ▣ 무대(12-13 04:40)
 *   캐릭터가 돌아다니면 창을 '무대' — 홈 자리 둘레를 반지름만큼 넓힌 투명 창 — 로 두고, 캐릭터는 그 안에서 화면이 움직임(CSS).
 *   창을 16ms마다 옮기면 배율 125%에서 4칸 눈금씩 뚝뚝 끊겼음(약 5px · 1초에 10번) → 창은 가만히, 걷기는 화면 안에서 매끄럽게.
 *   무대의 빈 곳은 마우스를 뒤로 흘려보냄(setIgnoreMouseEvents + forward) — 화면이 마우스 자리를 보고 캐릭터·메뉴 위에서만 받음(widget:mouse).
 *   여기의 '캐릭터 자리' 계산(boundsFor·homeBounds·anchorFromBounds …)은 예전 그대로 캐릭터 창 크기 기준이고, 창에 놓을 때만 무대로 바꿈(winOf).
 *   윈도우·맥만(마우스 흘려보내기가 되는 곳). 시험은 CU_STAGE=1(리눅스는 흘려보내기 없이 모양만).
 */
const STAGE_OK = process.platform === 'win32' || process.platform === 'darwin' || !!process.env.CU_STAGE;
const STAGE_MARGIN = 24;    // 반지름 + 흔들림·메뉴 자리

/** 천천히 시작해 천천히 끝나는 곡선 (ease-in-out cubic) */
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const lerp = (a, b, t) => a + (b - a) * t;
/** 창 자리 a · b 사이를 t(0~1)로 보간한 자리 — 값은 정수로 반올림하고 너비 · 높이는 최소 1 */
const lerpRect = (a, b, t) => ({
  x: Math.round(lerp(a.x, b.x, t)), y: Math.round(lerp(a.y, b.y, t)),
  width: Math.max(1, Math.round(lerp(a.width, b.width, t))), height: Math.max(1, Math.round(lerp(a.height, b.height, t))),
});
const inset = (r, p) => ({ x: r.x + p, y: r.y + p, width: Math.max(1, r.width - 2 * p), height: Math.max(1, r.height - 2 * p) });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const alive = (w) => !!w && !w.isDestroyed();
/**
 * 창 옮기기만(크기는 그대로) — 끌기·걷기처럼 자주 옮길 때.
 *   setBounds는 크기까지 다시 정해서 윈도우(배율 125·150%)에서 투명 창 둘레에 상자가 잠깐 비치거나 크기가 1px씩 흔들릴 수 있음
 *   (12-12 06:34 — 윈도우에서 직접 보지 못함, 가장 그럴듯한 원인)
 */
//   (12-12 20:33 제미나이 검수 8번: 반대로, setPosition만 16ms마다 부르면 배율 125·150%에서 DIP↔픽셀 반올림으로 창 크기가
//    한 걸음마다 1~2px씩 불어나 그림 버퍼를 다시 잡으며 깜박일 수 있음 — '상자'는 0.7.1에서 그림자 판을 지우며 사라졌고
//    깜박임은 setPosition을 쓴 뒤에도 남았으므로, 크기를 알 때는 그 크기를 함께 못 박아 옮김. 윈도우에서 직접 보지 못함)
//
// ▣ 눈금 맞추기 (12-12 22:18) — 재서 확인한 원인:
//   화면 배율이 125%·150%면 창 자리(DIP)를 실제 픽셀로 바꿀 때 '감싸는 네모'로 올림·내림을 해서,
//   창을 1칸 옮길 때마다 창 '크기'가 1픽셀씩 바뀜(배율 125%에서 12칸 옮기며 잰 폭: setPosition 392→404로 계속 커짐,
//   크기를 못 박은 setBounds도 392↔393을 오감 · 100%는 그대로 · 4칸 눈금에 맞추면 그대로).
//   투명 창은 크기가 바뀌는 순간 창 네모가 비침 → 걷는 내내 '상자'. 그래서 창 자리·크기를 '픽셀이 딱 떨어지는 눈금'에만 둠:
//   배율 125% → 4칸, 150% → 2칸, 100%·200% → 1칸(예전과 같음). 리눅스(같은 크로미움 변환)에서 잼 — 윈도우에서 직접 보지 못함.
const gridOf = (scale) => { for (const n of [1, 2, 4, 5, 10, 20]) if (Math.abs(n * scale - Math.round(n * scale)) < 1e-3) return n; return 1; };
/** 네모를 그 화면의 눈금에 맞춤: 자리는 가까운 눈금으로(화면 원점 기준), 크기는 눈금의 배수로 올림(늘어난 곳은 투명) */
function fitRect(b) {
  const d = screen.getDisplayMatching({
    x: Math.round(b.x), y: Math.round(b.y), width: Math.max(1, Math.round(b.width)), height: Math.max(1, Math.round(b.height)),
  });
  const g = gridOf(d.scaleFactor || 1);
  if (g === 1) return { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) };
  const snap = (v, o) => Math.round((v - o) / g) * g + o;
  return { x: snap(b.x, d.bounds.x), y: snap(b.y, d.bounds.y), width: Math.ceil(b.width / g) * g, height: Math.ceil(b.height / g) * g };
}
/** 창을 눈금에 맞춰 놓음 — 이미 그 자리·크기면 아무것도 안 함(쓸데없는 다시 그리기를 줄임) */
const moveTo = (w, x, y, wd, ht) => {
  if (!alive(w)) return;
  const cur = w.getBounds();
  const b = fitRect({ x, y, width: wd > 0 ? wd : cur.width, height: ht > 0 ? ht : cur.height });
  if (b.x !== cur.x || b.y !== cur.y || b.width !== cur.width || b.height !== cur.height) w.setBounds(b);
};
/** 시험(CU_SHOT) 때만: 위젯·유령 창의 화면 오류를 터미널에 */
const logConsole = (w, tag) => {
  if (!process.env.CU_SHOT) return;
  w.webContents.on('console-message', (e) => { if (e.level === 'error' || e.level === 'warning') console.log(`[${tag}]`, e.level, e.message); });
};

module.exports = {
  MARGIN, MOVE_MS, FADE_MS, TICK, DRAG_SLOP, ROAM_RADIUS, STAGE_OK, STAGE_MARGIN,
  ease, lerp, lerpRect, inset, wait, alive, gridOf, fitRect, moveTo, logConsole,
};
