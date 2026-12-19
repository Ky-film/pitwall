'use strict';
/**
 * renderer/ghost.js — 유령 창. main(src/widget/windows.js)이 찍은 그림을 받아 보여 주고,
 *   그림이 다 풀리면 ghostReady로 알린다.
 *
 * 움직이는 법 (12-12 06:02 고침):
 *   예전: 창 크기를 16ms마다 바꿈 → 윈도우에서 투명 창 크기 바꾸기가 느려 장면이 빠짐.
 *   지금: 창은 시작·끝 자리를 다 덮는 크기로 한 번만 깔고, 그 안에서 그림만 transform으로 움직임(GPU 합성, 화면 주기에 맞춤).
 *   그림은 두 자리 중 큰 쪽(place)에 놓고 작은 쪽으로 줄이거나 작은 쪽에서 키움 → 큰 화면이 흐려지지 않음.
 *   d.place가 없으면(모니터가 달라 창째 옮기는 경우) 예전처럼 창을 꽉 채움.
 *
 * 실리는 곳: ghost.html <script> 1개 가운데 1째(맨 앞 · 맨 끝)
 * 전역으로 내놓는 이름(함수): setRect
 * 전역으로 내놓는 이름(값): img · root · anim · place · tf
 * 조심할 것: 다리는 window.board.onGhost 하나만 쓴다(util.js를 싣지 않는 문서).
 */
const img = document.getElementById('g');
const root = document.documentElement;
let anim = null;
let place = null;

/** 놓인 자리(place) 기준으로 rect r 자리·크기가 되는 transform */
const tf = (r) => `translate(${r.x - place.x}px, ${r.y - place.y}px) scale(${r.width / place.width}, ${r.height / place.height})`;

/** 요소 el을 창 안 절대 자리 r{x, y, width, height}(px)로 놓음 — 유령 그림(img)의 자리·크기 지정에 씀 */
function setRect(el, r) {
  el.style.setProperty('left', `${r.x}px`); el.style.setProperty('top', `${r.y}px`);
  el.style.setProperty('width', `${r.width}px`); el.style.setProperty('height', `${r.height}px`);
}

window.board.onGhost((kind, d) => {
  if (kind === 'img') {
    if (anim) { anim.cancel(); anim = null; }
    img.classList.remove('play', 'out');
    root.style.setProperty('--r0', `${Number(d?.radius) || 0}px`);
    place = d?.place || null;
    img.classList.toggle('placed', !!place);
    if (place) { setRect(img, place); img.style.setProperty('transform', tf(d.from)); }
    else img.style.removeProperty('transform');
    img.src = d.url;
    img.decode().then(() => window.board.ghostReady(), () => window.board.ghostReady());
  } else if (kind === 'play') {
    const ms = Number(d?.ms) || 320;
    const toO = Number(d?.opacity) || 0.85;
    if (place && d?.from && d?.to && img.animate) {
      // transform·opacity만 움직임 → 합성기에서만 돌아 매 장면 다시 그리지 않음
      anim = img.animate(
        [{ transform: tf(d.from), opacity: 1 }, { transform: tf(d.to), opacity: toO }],
        { duration: ms, easing: 'cubic-bezier(.65, 0, .35, 1)', fill: 'forwards' });
      anim.finished.then(() => window.board.ghostDone(), () => {});
    } else {
      root.style.setProperty('--ms', `${ms}ms`);
      root.style.setProperty('--r1', `${Number.isFinite(Number(d?.radius)) ? Number(d.radius) : 12}px`);   // 캐릭터는 0
      root.style.setProperty('--to-o', String(toO));
      void img.offsetWidth;   // 처음 값이 먼저 그려진 뒤 바뀌게
      img.classList.add('play');
    }
  } else if (kind === 'out') {
    // 끝 자리에서 흐려지며 사라짐 — 아래에서 위젯(또는 허브)이 함께 나타나 겹쳐 바뀜
    root.style.setProperty('--out-ms', `${Number(d?.ms) || 140}ms`);
    img.classList.add('out');
  } else if (kind === 'clear') {
    if (anim) { anim.cancel(); anim = null; }
    img.classList.remove('play', 'out', 'placed');
    img.removeAttribute('src');
  }
});
