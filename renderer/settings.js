'use strict';
/**
 * renderer/settings.js — 설정 판(허브 칸 위쪽에 접히는 판)의 첫 파일: 테마 · 맨 윗줄 자동 숨김 · 칸만 띄우기(틀 없는 창) ·
 *   설정 판 열기/닫기(toggleSettings) · 바꾼 값 저장(saveSettings) · 고르기 단추 표시(setSeg).
 *   설정 탭(12-16 05:30 시안에서 고른 구성, 마크업은 index.html #settings-wrap) — 쓰는 차례대로:
 *     계정(acct) → 화면(look) → 세션(read) → 서비스(svc) → 알림(alert) → 위젯(widget) → 폰·웹(phone) → AI 연결(mcp) → 일반(win)
 *     무엇을 볼지 → 어떻게 보일지 → 서비스별 세부 → 무엇을 알릴지 → 다른 데서 보기(위젯 · 폰·웹 · AI 앱) → 앱 자체.
 *     (AI 연결은 같은 날 06:3x에 더함)
 *     줄마다 id가 있고 renderSettings(값 채우기 — settings-render.js) · initSettings(바꾸면 saveSettings로 저장 — settings-init.js)가 그 id로 붙는다.
 *     한 줄 칸 수 · 칸 크기 · 투명도 · 세션 개수는 메뉴바 › 보기(app-init.js init)와 같은 값이다. 어느 쪽에서 바꿔도 saveSettings를 거쳐 양쪽이 같이 바뀐다.
 *   테마: <html data-look data-mode>를 달고, 색은 themes.css가 정한 CSS 변수에서 읽어 main(api.applyTheme)에 위 줄 색·윈도우 단추 기호 색을 알려 준다.
 *
 * 설정 판 전체(12-16 정리에서 나눔 — 함수 본문은 그대로):
 *   settings.js         테마 · 윗줄 숨김 · 칸만 띄우기 · 판 열기 · 저장
 *   settings-lists.js   위젯 화면 차례 · API 최근 사용량 줄 · 계정 목록 · 알림 종류
 *   settings-render.js  상태 → 판의 모든 값 채우기(renderSettings)
 *   settings-svc.js     서비스 탭(고르는 줄 · OpenClaw) · 계정별 값(ACCT_SCOPES)
 *   settings-init.js    폰·웹 결과 줄 · 탭(setTab) · 단추 · 입력칸 연결(initSettings)
 *   settings-tools.js   환경 점검 · AI 연결(MCP) · 잠깐 뜨는 글 · 세션 이름 초기화 · 처음 안내
 *
 * 실리는 곳: index.html <script> 24개 가운데 15째(앞 panes-fit.js · 뒤 settings-lists.js)
 * 전역으로 내놓는 이름(함수): resolvedMode · toHex · applyThemeFromSettings · setBarCollapsed · setAutoHideBar · barMaybeCollapse · barPopOpen · setFloat · toggleSettings
 *   saveSettings · setSeg
 * 전역으로 내놓는 이름(값): darkMQ · lastThemeKey · BAR_FULL · BAR_PEEK · BAR_PEEK_CAPS · barPeek · autoHide · barTimer · barHoverMain · floatOn
 * 조심할 것: renderSettings · initSettings는 판 전체를 한 함수로 다룬다(탭마다 나뉘지 않음) — 줄을 더하면 두 함수에 같이.
 *   새 저장 키는 src/store.js DEFAULT_SETTINGS · 정리(sanitize)에도(코드규칙 4절).
 */

// ─────────────────────────────────────────────────────────────
// 테마
// ─────────────────────────────────────────────────────────────
const darkMQ = matchMedia('(prefers-color-scheme: dark)');
let lastThemeKey = '';

/** 설정의 mode('system'|'light'|'dark')를 실제 'light'|'dark'로 */
function resolvedMode(s) {
  const m = s?.mode || 'dark';
  return m === 'system' ? (darkMQ.matches ? 'dark' : 'light') : m;
}

/** CSS 색 글자(변수 값)를 불투명 #rrggbb로 — main의 윈도우 단추 줄 색용 */
function toHex(color, fallback) {
  const probe = toHex.probe || (toHex.probe = document.body.appendChild(el('i', { class: 'color-probe' })));
  probe.style.color = '';
  probe.style.color = String(color || '').trim();
  if (!probe.style.color) return fallback;
  const m = getComputedStyle(probe).color.match(/[\d.]+/g);
  if (!m || m.length < 3) return fallback;
  return '#' + m.slice(0, 3).map(v => Math.round(Number(v)).toString(16).padStart(2, '0')).join('');
}

/**
 * 설정대로 테마를 건다. 바뀐 게 있을 때만 main에 알린다.
 *   바꾸는 순간(animate): 화면 전체를 한 장 그림으로 겹쳐 흐리게 넘김(View Transition — 합성기에서만 돌아 가벼움).
 *   예전엔 모든 요소에 색 전환을 걸어(html.theme-anim) 칸·줄이 많을수록 끊겼음 (12-12 06:18).
 */
function applyThemeFromSettings(s, { animate = false } = {}) {
  const root = document.documentElement;
  const look = ['basic', 'glass'].includes(s?.look) ? s.look : 'basic';
  const mode = resolvedMode(s);
  const mono = s?.mono ? '1' : '0';
  const changed = root.dataset.look !== look || root.dataset.mode !== mode || root.dataset.mono !== mono;
  const apply = () => {
    root.dataset.look = look;
    root.dataset.mode = mode;
    root.dataset.mono = mono;   // 흑백(css/11-mono.css html[data-mono="1"])
    root.dataset.sess = s?.sessStyle === 'plain' ? 'plain' : 'box';   // 세션 목록 모양 (0.6.2)
    // 칸 투명도 하나(06:41): 유리는 --glass-a = 1 − 투명도, 다른 테마는 --hub-t
    const ho = Number(s?.hubOpacity), t = Number.isFinite(ho) ? Math.max(0, Math.min(0.7, ho)) : 0.2;
    root.style.setProperty('--glass-a', String(1 - t));
    root.style.setProperty('--hub-t', String(t));
  };
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (animate && changed && document.startViewTransition && !reduce) {
    const t0 = performance.now();
    const vt = document.startViewTransition(apply);
    vt.finished.then(() => api.logEvent?.('[화면] 테마 바꾸기', { look, mode, ms: Math.round(performance.now() - t0) }), () => {});
    // 창이 안 보이는 동안(위젯 모드 · 트레이로 숨김 · 다른 창에 다 가려짐) 테마를 바꾸면 전환이 취소되며 ready가 거절됨 — 색은 그대로 바뀌므로 조용히 넘김
    //   (전에는 '처리 안 된 약속 거절' 오류가 기록에 남았음 — 12-16 경우의 수 훑기)
    vt.ready.catch(() => {});
  } else apply();
  const key = `${look}|${mode}`;
  if (key === lastThemeKey) return;
  lastThemeKey = key;
  const send = () => {
    const cs = getComputedStyle(root);
    const bar = toHex(cs.getPropertyValue('--bar-solid'), mode === 'light' ? '#f5f5f6' : '#121212');
    const symbol = toHex(cs.getPropertyValue('--bar-symbol') || cs.getPropertyValue('--text-2'), mode === 'light' ? '#3c3c3c' : '#bdbdbd');
    Promise.resolve(api.applyTheme({ look, mode, bar, symbol }))
      .then((r) => root.classList.toggle('glass-native', !!r?.glassNative))
      .catch(() => root.classList.remove('glass-native'));
  };
  // 넘기는 중이면 새 테마가 걸린 뒤(다음 장면)에 색을 읽음
  if (root.dataset.look === look) send(); else requestAnimationFrame(() => requestAnimationFrame(send));
}
darkMQ.addEventListener('change', () => { if (state?.settings?.mode === 'system') applyThemeFromSettings(state.settings, { animate: true }); });

// ─────────────────────────────────────────────────────────────
// 맨 윗줄 자동 숨김 (12-11 21:10)
//   켜면 윗줄이 얇은 띠(barPeek)로 접혀 있다가, 마우스를 맨 위에 대면 내려온다. 떠나면 0.7초 뒤 다시 접힌다.
//   설정 판이 열려 있거나 메뉴가 떠 있는 동안은 접지 않는다. 윗줄 높이가 바뀌면 main이 창 단추 줄도 맞춘다.
// ─────────────────────────────────────────────────────────────
const BAR_FULL = 36, BAR_PEEK = 6, BAR_PEEK_CAPS = 24;
/**
 * 윗줄을 접었을 때 남기는 높이(02-bar.css --bar-peek과 같게).
 *   윈도우 기본 틀에서는 창 버튼(— ☐ ✕)이 운영체제가 그리는 것이라 윗줄을 접어도 남아, 맨 오른쪽 계정의 새로고침 · 메뉴를 덮었음
 *   그 버튼이 들어갈 만큼 빈 줄을 남김(12-16 22:28 시안 2 가). 맥은 접을 때 창 버튼도 숨기고(main theme.js), 칸만 띄우기는 버튼이 윗줄 안에 있어 얇게.
 */
const barPeek = () => (document.documentElement.dataset.platform === 'darwin' || floatOn ? BAR_PEEK : BAR_PEEK_CAPS);
let autoHide = false, barTimer = 0;
/** 윗줄을 접거나(true) 폄 — 같은 상태면 무시. 펼 때는 바로 main에 윗줄 높이(BAR_FULL)를 알리고, 접을 때는 200ms 뒤에도 접혀 있으면 접은 높이(barPeek)를 알림 */
function setBarCollapsed(c) {
  if (document.body.classList.contains('bar-collapsed') === c) return;
  document.body.classList.toggle('bar-collapsed', c);
  if (!c) api.setBarHeight?.(BAR_FULL);                       // 내려올 때는 바로
  else setTimeout(() => { if (document.body.classList.contains('bar-collapsed')) api.setBarHeight?.(barPeek()); }, 200);
}
/** 윗줄 자동 숨김(설정 autoHideBar)을 켜고 끔 — 켜면 설정 판이 닫혀 있을 때 바로 접고, 끄면 펼침. 기다리던 접기 타이머는 취소 */
function setAutoHideBar(on) {
  if (on === autoHide) return;
  autoHide = on;
  document.body.classList.toggle('bar-autohide', on);
  clearTimeout(barTimer);
  setBarCollapsed(on && !$('#settings-wrap')?.classList.contains('open'));
}
/** 윗줄에서 열린 것(메뉴 · 보기 조절 판 · 알림 판)이 있나 — 있으면 윗줄을 접지 않고, 칸만 띄우기에서도 틀을 숨기지 않음.
 *   (전에는 #menu만 봐서, 자동 숨김을 켠 채 보기 조절 판 안으로 마우스를 옮기면 0.7초 뒤 윗줄과 함께 판이 사라졌음 — 자동 숨김이 기본이 되며 드러남: 12-17) */
const barPopOpen = () => ['#menu', '#view-pop', '#alert-pop'].some((s) => { const n = $(s); return n && !n.hidden; });
/** 0.7초 뒤 윗줄을 접도록 예약 — 그때 설정 판 · 메뉴가 열려 있거나 마우스가 윗줄 위(화면이 본 것 · main이 본 것 모두)면 접지 않음 */
function barMaybeCollapse() {
  clearTimeout(barTimer);
  barTimer = setTimeout(() => {
    const busy = $('#settings-wrap')?.classList.contains('open') || barPopOpen() || $('#bar')?.matches(':hover') || barHoverMain;
    if (autoHide && !busy) setBarCollapsed(true);
  }, 700);
}
document.addEventListener('DOMContentLoaded', () => {
  const bar = $('#bar');
  bar.addEventListener('mouseenter', () => { clearTimeout(barTimer); if (autoHide) setBarCollapsed(false); });
  bar.addEventListener('mouseleave', () => { if (autoHide) barMaybeCollapse(); });
  // 윗줄은 창 끌기 자리라 마우스를 못 받을 때가 많음 → main이 커서 자리를 보고 알려 줌(12-13 11:27)
  api.onBarHover?.((v) => {
    barHoverMain = v;
    if (!autoHide) return;
    if (v) { clearTimeout(barTimer); setBarCollapsed(false); } else barMaybeCollapse();
  });
});
let barHoverMain = false;

// ─────────────────────────────────────────────────────────────
// 밖에 있을 때 칸만 띄우기
//   켜면 main이 틀 없는 투명 창으로 다시 만든다. 화면은 창 바탕·위 줄·상태 줄·스크롤 막대를 그리고,
//   마우스가 창 밖으로 나가면 그것들을 0.25초에 걸쳐 숨겨 계정 칸만 떠 있게 한다. 들어오면 다시 보임.
//   방(대화 칸)이 열려 있거나 설정 판·메뉴가 떠 있으면 숨기지 않음.
// ─────────────────────────────────────────────────────────────
let floatOn = false;
/** 칸만 띄우기(틀 없는 투명 창) 상태를 화면에 반영 — html.float 클래스와 창 단추(#caps) 표시. 꺼지면 '마우스가 창 밖' 표시(body.away)도 지움 */
function setFloat(on) {
  floatOn = !!on;
  document.documentElement.classList.toggle('float', floatOn);
  $('#caps').hidden = !floatOn;
  if (!floatOn) document.body.classList.remove('away');
}
document.addEventListener('DOMContentLoaded', () => {
  const root = document.documentElement;
  // 마우스가 창 안인지는 main이 커서 자리로 봄(float:inside) — 위 줄은 창 끌기 자리라 화면이 그 위의 마우스를 못 봐서,
  //   화면의 mouseleave만 믿으면 위 줄에 올리는 순간 숨겨졌음 (12-12 06:40)
  const setAway = (out) => {
    if (!floatOn) return;
    const busy = $('#settings-wrap')?.classList.contains('open') || barPopOpen() || $$('.pane.room').length || !$('#modal')?.hidden;
    document.body.classList.toggle('away', out && !busy);
  };
  api.onFloatInside?.((inside) => setAway(!inside));
  root.addEventListener('mouseenter', () => document.body.classList.remove('away'));   // 들어올 때는 바로

  // ── 빈 곳 클릭 통과 (12-19) ──
  //   바탕이 숨어 있을 때(바탕 계속 숨기기 · 또는 마우스가 창 밖이라 숨은 때), 커서 자리에 그려진 것이 없으면(칸 사이 틈 · 칸 아래 빈 곳)
  //   main에 알려 마우스를 뒤의 창 · 바탕화면으로 흘려보내게 한다(src/main/cursor-watch.js setFloatPass). 칸 · 윗줄 · 세션 칸 · 메뉴 ·
  //   설정 판 · 창 가장자리 손잡이 위는 그대로 받는다. 누른 채 끄는 동안(칸 옮기기 · 창 크기 바꾸기)은 칸 밖으로 나가도 계속 받음.
  //   main은 커서가 창 안일 때 0.05초마다 이 자리를 묻고(float:probe — 세션 칸 위에서는 화면이 마우스를 못 받아서), 화면은 마우스가 움직일 때도 스스로 답함.
  const CLEAR_IDS = new Set(['panes', 'hub-pane', 'hub-scroll', 'board', 'side-list']);   // 바탕이 숨으면 아무것도 그리지 않는 틀
  let holding = false, lastSolid = null;
  const floatSolidAt = (x, y) => {
    if (!floatOn || holding) return true;
    if (!root.classList.contains('float-clear') && !document.body.classList.contains('away')) return true;   // 바탕이 보이는 동안은 창 전체가 받음
    const t = document.elementFromPoint(x, y);
    return !!t && t !== root && t !== document.body && !CLEAR_IDS.has(t.id);
  };
  window.floatSolidAt = floatSolidAt;   // 시험 도구가 부름
  const reportSolid = (x, y) => {
    const s = floatSolidAt(x, y);
    if (s !== lastSolid) { lastSolid = s; api.floatSolid?.(s); }
  };
  api.onFloatProbe?.((p) => reportSolid(Number(p.x) || 0, Number(p.y) || 0));
  document.addEventListener('mousemove', (e) => { if (floatOn) reportSolid(e.clientX, e.clientY); }, { passive: true });
  document.addEventListener('pointerdown', (e) => { if (floatOn) { holding = true; reportSolid(e.clientX, e.clientY); } }, true);
  const release = () => { holding = false; lastSolid = null; };   // 놓으면 다음 움직임에서 다시 판단
  document.addEventListener('pointerup', release, true);
  document.addEventListener('pointercancel', release, true);
  window.addEventListener('blur', release);
  $('#cap-min').addEventListener('click', () => api.winMin?.());
  $('#cap-max').addEventListener('click', () => api.winMax?.());
  $('#cap-close').addEventListener('click', () => api.winClose?.());
  for (const g of $$('.rz')) {
    g.addEventListener('pointerdown', (e) => {
      if (!floatOn || e.button !== 0) return;
      e.preventDefault();
      try { g.setPointerCapture(e.pointerId); } catch {}
      api.resizeStart?.(g.dataset.edge);
      const end = () => { api.resizeEnd?.(); g.removeEventListener('pointerup', end); g.removeEventListener('lostpointercapture', end); };
      g.addEventListener('pointerup', end); g.addEventListener('lostpointercapture', end);
    });
  }
  // 손잡이를 '보이는 테두리'에 붙이기(12-16 20:20):
  //   바탕을 늘 숨기는 꼴(float-clear)에서는 투명 창의 끝이 보이지 않으므로, 보이는 것(윗줄 · 칸 · 방 · 접은 목록 · 설정 판)을
  //   다 감싸는 네모를 재서 창 끝에서 그 네모까지의 거리를 --g-l · --g-r · --g-b로 넘긴다 → css/10-float.css가 손잡이를 그 변에 걸침.
  //   끄는 셈은 main(window-fit.js resizeStart)이 커서가 움직인 만큼만 창을 바꾸므로, 손잡이가 어디 있든 같은 방향으로 늘고 준다.
  let gripRaf = 0;
  const placeGrips = () => {
    cancelAnimationFrame(gripRaf);
    gripRaf = requestAnimationFrame(() => {
      if (!floatOn || !root.classList.contains('float-clear')) {
        for (const k of ['--g-l', '--g-r', '--g-b']) root.style.removeProperty(k);
        return;
      }
      let l = Infinity, r = -Infinity, b = -Infinity;
      for (const n of $$('#bar, #board > .col, #panes > .pane.room, #room-rail, #settings-wrap.open')) {
        const q = n.getBoundingClientRect();
        if (!q.width || !q.height) continue;
        l = Math.min(l, q.left); r = Math.max(r, q.right); b = Math.max(b, q.bottom);
      }
      if (!Number.isFinite(l)) return;
      root.style.setProperty('--g-l', `${Math.max(0, Math.round(l))}px`);
      root.style.setProperty('--g-r', `${Math.max(0, Math.round(innerWidth - r))}px`);
      root.style.setProperty('--g-b', `${Math.max(0, Math.round(innerHeight - b))}px`);
    });
  };
  // 크기 감시(ResizeObserver)는 #board 하나만 — #panes · #bar · 설정 판까지 걸면 창을 크게 바꿀 때 서로의 크기를 다시 바꿔
  //   'ResizeObserver loop' 오류가 났음(12-16 경우의 수 훑기 1920x1080:4001@22). 나머지는 그것이 바뀌는 때(방 · 접은 목록이 생김 · 설정 여닫기 · 창 크기)에 다시 잼
  const board = $('#board'), panesEl = $('#panes'), setWrap = $('#settings-wrap');
  if (board) new ResizeObserver(placeGrips).observe(board);
  addEventListener('resize', placeGrips);
  new MutationObserver(placeGrips).observe(root, { attributes: true, attributeFilter: ['class'] });
  new MutationObserver(placeGrips).observe(board || document.body, { childList: true });
  if (panesEl) new MutationObserver(placeGrips).observe(panesEl, { childList: true });
  if (setWrap) new MutationObserver(() => { placeGrips(); setTimeout(placeGrips, 400); }).observe(setWrap, { attributes: true, attributeFilter: ['class'] });   // 펼침 0.26초가 끝난 뒤 한 번 더
  placeGrips();
});

// ─────────────────────────────────────────────────────────────
// 설정 판 열기·닫기 (높이를 부드럽게)
// ─────────────────────────────────────────────────────────────
function toggleSettings(open) {
  const s = $('#settings-wrap');
  const was = s.classList.contains('open');
  const want = open ?? !was;
  // 설정 판과 펴진 세션은 함께 두지 않음(12-16 10:55 시안 1 가): 열 때 펴 둔 세션을 잠깐 접고, 닫을 때 그대로 다시 폄 — panes-rooms.js '설정을 여는 동안 세션 접어 두기'.
  //   설정을 여닫는 길(메뉴바 버튼 · 닫기 · 처음 안내 · 위젯의 설정 열기)이 모두 이 함수를 거치므로 여기 한 곳에서
  if (want && !was) stashRoomsForSettings();
  s.classList.toggle('open', want);
  s.inert = !want;
  $('#btn-settings').classList.toggle('on', want);
  if (autoHide) { if (want) setBarCollapsed(false); else barMaybeCollapse(); }
  if (want) $('#hub-scroll').scrollTo({ top: 0, behavior: 'smooth' });
  scheduleFitWindow(); setTimeout(scheduleFitWindow, 380);   // 설정 판을 열고 닫으면(펼침 0.3초 뒤까지) 창 높이도 맞춤
  if (!want && was) restoreRoomsAfterSettings();
}

/** 바꾼 값을 저장 — 화면은 먼저 바꿔 두고(빠르게 보이게) main이 돌려준 값으로 맞춘다 */
async function saveSettings(patch, opts = {}) {
  if (state) {
    state.settings = { ...(state.settings || {}), ...patch };
    renderSettings(state);
    if ('look' in patch || 'mode' in patch || 'glassAlpha' in patch || 'hubOpacity' in patch || 'sessStyle' in patch) applyThemeFromSettings(state.settings, { animate: true });
    if ('perRow' in patch || 'cardScale' in patch) { updateGrid(true); if ('cardScale' in patch) renderBar(state); }
    if ('perRow' in patch) fitWindowToCols();   // 한 줄 칸 수를 바꾸면 창 너비를 그 칸 수에 맞춤(그때만)
    if ('appName' in patch) renderBar(state);
  }
  try {
    const s = await api.setSettings(patch);
    if (s && state && !opts.noEcho) { state.settings = { ...state.settings, ...s }; renderSettings(state); }
  } catch (e) { console.warn('설정 저장 실패', e); }
}

/** 고르기 단추 묶음(.seg)의 선택 표시 */
function setSeg(id, value) {
  for (const b of $$(`#${id} button`)) {
    const on = b.dataset.v === String(value);
    b.classList.toggle('on', on);
    b.setAttribute('aria-checked', on ? 'true' : 'false');
  }
}
