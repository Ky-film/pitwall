'use strict';
/**
 * renderer/roomwin.js — 따로 연 계정 창의 윗줄 (12-15)
 *   하는 일: 세션 제목·계정 이름 보이기 · 뒤로 · '허브에 넣기'(허브 창의 옆 칸으로 되돌림) · '이 창만 항상 위' 버튼.
 *   '항상 위'의 기본은 허브 윗줄 단추(전체 설정)를 따르고, 여기서 누르면 이 계정 창만 따로 정한다(main이 저장).
 *
 * 실리는 곳: roomwin.html <script> 1개 가운데 1째(맨 앞 · 맨 끝)
 * 전역으로 내놓는 이름: 없음(모두 즉시 실행 함수 안)
 * 조심할 것: 다리는 preload-room.js가 연 window.roomWin 하나만 쓴다(허브 화면의 api와 다름).
 */
(() => {
  const api = window.roomWin;
  const $ = (id) => document.getElementById(id);
  const root = document.documentElement;
  const darkMQ = matchMedia('(prefers-color-scheme: dark)');
  let last = null;

  /** main이 준 정보대로 그림 */
  function show(v) {
    if (!v) return;
    last = v;
    root.dataset.look = ['basic', 'glass'].includes(v.look) ? v.look : 'basic';
    root.dataset.mode = v.mode === 'system' ? (darkMQ.matches ? 'dark' : 'light') : (v.mode === 'light' ? 'light' : 'dark');
    root.dataset.platform = v.platform || 'win32';
    $('rw-title').textContent = v.title || T('세션');
    $('rw-acc').textContent = v.account || '';
    const pin = $('rw-pin'), on = !!v.onTop;
    pin.classList.toggle('on', on);
    pin.setAttribute('aria-pressed', String(on));
    pin.title = on ? T('항상 위 끄기 (이 창만)') : T('이 창을 항상 위에');
    document.title = v.account ? `${v.title || T('세션')} — ${v.account}` : (v.title || T('세션'));
  }

  $('rw-back').addEventListener('click', () => api.back());
  $('rw-topane').addEventListener('click', () => api.toPane());
  $('rw-pin').addEventListener('click', () => api.togglePin());
  darkMQ.addEventListener('change', () => show(last));
  api.onInfo(show);
  api.info().then(show).catch(() => {});
})();
