'use strict';
/**
 * renderer/app-init.js — 허브 화면의 시작: init()이 단추 · 메뉴바 · 단축키 · main 알림을 붙이고 첫 상태를 받아 그린다.
 *   칸 크기 한 단계(stepCardScale — Ctrl+휠). 맨 끝 줄의 init()이 화면 스크립트 전체에서 처음으로 '시작'하는 곳.
 * 실리는 곳: index.html <script> 24개 가운데 24째(앞 app-modal.js · 맨 끝)
 * 전역으로 내놓는 이름(함수): init · stepCardScale
 * 전역으로 내놓는 이름(값): CARD_STEPS · cardWheelAt
 * 조심할 것: index.html의 맨 마지막 스크립트여야 한다 — init()이 앞 파일 모두의 함수를 부름.
 */

// ─────────────────────────────────────────────────────────────
// 시작
// ─────────────────────────────────────────────────────────────
function init() {
  $('#modal-close').addEventListener('click', closeModal);
  $('#modal').addEventListener('mousedown', (e) => { if (e.target.id === 'modal') closeModal(); });
  $('#btn-add').addEventListener('click', (e) => openAddMenu(e.currentTarget));
  $('#btn-hidden').addEventListener('click', (e) => openHiddenMenu(e.currentTarget));
  $('#btn-refresh').addEventListener('click', async (e) => {
    const b = e.currentTarget;
    b.classList.add('turning');
    try { await api.refresh(); } finally { b.classList.remove('turning'); }
  });
  // 항상 위(윗줄) = 전체 설정 — 허브 창과 따로 연 계정 창 모두. 계정 창마다 따로 정한 값(roomOnTop)은 지움
  $('#btn-pin').addEventListener('click', () => saveSettings({ alwaysOnTop: !state?.settings?.alwaysOnTop, roomOnTop: {} }));
  // 칸 크기: 단추를 누르면 끌기 막대가 펼쳐짐(06:00). 막대를 끌면 바로 그 배율로 고정, '자동'을 누르면 자동.
  const csPop = $('#cs-pop'), csRange = $('#cs-range'), csVal = $('#cs-val');
  const syncCs = () => {
    const cur = state?.settings?.cardScale, fixed = cur != null && cur !== 'auto';
    const z = fixed ? Number(cur) : Number(getComputedStyle($('#board')).getPropertyValue('--col-zoom')) || 1;
    csRange.value = String(Math.round(z * 100)); csVal.textContent = `${Math.round(z * 100)}%`;   // 자동인지는 옆의 '자동' 버튼 색으로
    $('#cs-auto').classList.toggle('on', !fixed);
    $('#row-n-v').textContent = String(Math.max(1, Math.min(10, Number(state?.settings?.perRow) || 5)));
    $('#sess-n-v').textContent = String(Math.max(1, Math.min(10, Number(state?.settings?.sessRows) || 5)));
  };
  // 한 줄 칸 수: 보기 조절 판의 − / + (1~10칸)
  const stepRow = (d) => {
    const cur = Math.max(1, Math.min(10, Number(state?.settings?.perRow) || 5));
    const next = Math.max(1, Math.min(10, cur + d));   // 1~10칸 (판 안의 − / +)
    if (state) state.settings = { ...(state.settings || {}), perRow: next };
    $('#row-n-v').textContent = String(next);
    updateGrid(true); saveSettings({ perRow: next });
  };
  // 세션 개수: 보기 조절 판의 − / + (1~10개)
  const stepSess = (d) => {
    const cur = Math.max(1, Math.min(10, Number(state?.settings?.sessRows) || 5));
    const next = Math.max(1, Math.min(10, cur + d));
    if (next === cur) return;
    if (state) state.settings = { ...(state.settings || {}), sessRows: next };
    $('#sess-n-v').textContent = String(next);
    saveSettings({ sessRows: next }); render(state);
  };
  $('#sess-inc').addEventListener('click', () => stepSess(1));
  $('#sess-dec').addEventListener('click', () => stepSess(-1));
  $('#row-inc').addEventListener('click', () => stepRow(1));
  $('#row-dec').addEventListener('click', () => stepRow(-1));
  // 보기 조절 판 열고 닫기 — 자리는 열 때 한 번만 정한다(값을 바꿔 윗줄 폭이 달라져도 판은 손 밑에 그대로)
  const viewPop = $('#view-pop'), viewBtn = $('#btn-view');
  /** 보기 조절 판 자리 — 단추 아래, 윗줄 폭 안. 열 때와, 열린 채 창 크기가 바뀔 때(판의 '창 크기 › 칸에 맞춤'으로 창이 줄어듦 등) 다시 */
  const placeView = () => {
    const r = viewBtn.getBoundingClientRect(), w = viewPop.offsetWidth;
    // 단추가 윗줄 왼쪽에 있으면(윈도우 테마) 판의 왼쪽 끝을 단추에 맞추고, 아니면 오른쪽 끝을 맞춤
    const bar = $('#bar').getBoundingClientRect();   // 판이 윗줄 폭을 벗어나지 않게(칸만 띄우기에서는 윗줄 밖이 빈 화면)
    const left = r.right - w >= bar.left ? r.right - w : r.left;
    viewPop.style.left = `${Math.round(Math.max(Math.max(6, bar.left), Math.min(left, Math.min(window.innerWidth - 6, bar.right) - w)))}px`;
    viewPop.style.top = `${Math.round(r.bottom + 4)}px`;
  };
  window.addEventListener('resize', () => { if (!viewPop.hidden) placeView(); });
  const closeView = () => { if (!viewPop.hidden) { viewPop.hidden = true; viewBtn.setAttribute('aria-expanded', 'false'); viewBtn.classList.remove('on'); barMaybeCollapse(); } };   // 닫히면 윗줄 자동 숨김을 다시 따짐
  viewBtn.addEventListener('click', () => {
    if (!viewPop.hidden) return closeView();
    closeMenu(); syncCs();
    viewPop.hidden = false; viewBtn.setAttribute('aria-expanded', 'true'); viewBtn.classList.add('on');
    placeView();
    viewPop.animate([{ opacity: 0, transform: 'translateY(-3px) scale(.98)' }, { opacity: 1, transform: 'none' }], { duration: 120, easing: EASE_OUT });
  });
  document.addEventListener('mousedown', (e) => { if (!e.target.closest('#view-pop, #btn-view')) closeView(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeView(); });
  initAlerts();   // 윗줄 '알림' 단추 · 온 알림 판(alerts.js)
  // 보기 조절 판 '창 크기'(layout.js) — 칸에 맞춤 / 고정. main에서 바뀌면(가장자리를 끌어 고정이 됨 등) 단추도 따라감
  $('#win-fit')?.addEventListener('click', () => setWinSizeMode('fit'));
  $('#win-fix')?.addEventListener('click', () => setWinSizeMode('fixed'));
  api.onWinSizeMode?.((ws) => { if (!state) return; state.settings = { ...(state.settings || {}), windowSize: ws || null }; syncWinSizePick(); });
  syncCs(); window.__syncCs = syncCs;   // 막대는 늘 보임 — 처음 값 맞춤, 다른 길(Ctrl+휠)로 바뀌어도 맞춤
  let csSave = 0;
  csRange.addEventListener('input', () => {   // 끄는 동안 바로 보이게(저장은 잠깐 뒤 한 번)
    const v = Math.round(Number(csRange.value)) / 100;
    if (state) state.settings = { ...(state.settings || {}), cardScale: v };
    csVal.textContent = `${Math.round(v * 100)}%`; $('#cs-auto').classList.remove('on');
    updateGrid(false); renderBar(state);
    clearTimeout(csSave); csSave = setTimeout(() => saveSettings({ cardScale: v }), 250);
  });
  $('#cs-auto').addEventListener('click', () => { saveSettings({ cardScale: 'auto' }); setTimeout(syncCs, 60); });
  // − / + : 10%씩(60~200%). 자동이면 지금 보이는 배율에서 가까운 10% 칸으로
  const stepCs = (d) => {
    const cur = state?.settings?.cardScale, fixed = cur != null && cur !== 'auto';
    const z = fixed ? Number(cur) : Number(getComputedStyle($('#board')).getPropertyValue('--col-zoom')) || 1;
    const t = Math.round(z * 10 + (d > 0 ? 0.501 : -0.501));   // 10% 칸에 걸쳐 있지 않으면 그쪽 가까운 칸으로, 걸쳐 있으면 한 칸
    const v = Math.max(0.6, Math.min(2, (Math.abs(z * 10 - Math.round(z * 10)) < 0.01 ? Math.round(z * 10) + d : t) / 10));
    if (state) state.settings = { ...(state.settings || {}), cardScale: v };
    csVal.textContent = `${Math.round(v * 100)}%`; $('#cs-auto').classList.remove('on');
    updateGrid(false); renderBar(state); saveSettings({ cardScale: v });
  };
  $('#cs-dec').addEventListener('click', () => stepCs(-1));
  $('#cs-inc').addEventListener('click', () => stepCs(1));
  // 윗줄 위에 마우스가 있는 동안에는 윗줄 폭을 바꾸지 않음(단추가 손 밑에서 달아나지 않게) — 벗어나면 그때 맞춤
  $('#bar').addEventListener('mouseleave', () => { if (window.__pendingBoardW) { document.documentElement.style.setProperty('--board-w', window.__pendingBoardW); window.__pendingBoardW = ''; } });

  // 투명도 막대(06:40) — 모든 테마 하나의 값 hubOpacity(0~0.7, 06:41 유리 진하기를 합침). 끄는 동안 바로 보이고 잠깐 뒤 저장.
  const opRange = $('#op-range'), opVal = $('#op-val');
  const syncOp = () => {
    if (document.activeElement === opRange) return;
    const st = state?.settings || {};
    const t = Number.isFinite(Number(st.hubOpacity)) ? Number(st.hubOpacity) : 0.2;
    const v = Math.round(Math.max(0, Math.min(0.7, t)) * 100);
    opRange.value = String(v); opVal.textContent = `${v}%`;
  };
  syncOp(); window.__syncOp = syncOp;
  let opSave = 0;
  opRange.addEventListener('input', () => {
    const t = Math.round(Number(opRange.value)) / 100;
    opVal.textContent = `${Math.round(t * 100)}%`;
    const patch = { hubOpacity: t };
    if (state) state.settings = { ...(state.settings || {}), ...patch };
    const root = document.documentElement;
    root.style.setProperty('--glass-a', String(1 - t)); root.style.setProperty('--hub-t', String(t));
    clearTimeout(opSave); opSave = setTimeout(() => saveSettings(patch), 250);
  });
  // − / + : 10%씩(0~70%) — 값만 바꾸고 위 막대와 같은 길로 적용
  const stepOp = (d) => {
    const cur = Math.round(Number(opRange.value) || 0);
    const next = Math.max(0, Math.min(70, (cur % 10 === 0 ? cur + d * 10 : (d > 0 ? Math.ceil(cur / 10) : Math.floor(cur / 10)) * 10)));
    opRange.value = String(next); opRange.dispatchEvent(new Event('input'));
  };
  $('#op-dec').addEventListener('click', () => stepOp(-1));
  $('#op-inc').addEventListener('click', () => stepOp(1));

  $('#btn-widget').addEventListener('click', toWidget);
  $('#btn-feedback')?.addEventListener('click', openFeedback);
  $('#hub-close').addEventListener('click', () => closePane(null));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { closeMenu(); closeModal(); }
    if (e.key === 'F5') { e.preventDefault(); api.refresh(); }
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.code === 'KeyW') { e.preventDefault(); toWidget(); }   // 위젯으로
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {   // 칸 크기 바로 바꾸기
      if (e.key === '=' || e.key === '+') { e.preventDefault(); stepCardScale(+1); }
      else if (e.key === '-' || e.key === '_') { e.preventDefault(); stepCardScale(-1); }
      else if (e.key === '0') { e.preventDefault(); saveSettings({ cardScale: 'auto' }); }
    }
  });
  $('#hub-scroll').addEventListener('wheel', (e) => {   // Ctrl + 휠 = 칸 크기
    if (!(e.ctrlKey || e.metaKey)) return;
    e.preventDefault(); stepCardScale(e.deltaY < 0 ? +1 : -1);
  }, { passive: false });
  initSettings();
  initOnboard();
  initDrag();
  hubRO.observe($('#hub-scroll'));
  api.onState(render);
  // 업데이트(src/updater.js) — 윗줄 단추 · 업데이트 창 · 설정 › 정보
  api.onUpdate?.(renderUpdate);
  api.updateState?.().then(renderUpdate).catch(() => {});
  $('#btn-update').addEventListener('click', openUpdateModal);
  $('#btn-theme').addEventListener('click', (e) => openThemeMenu(e.currentTarget));
  // 트레이(메뉴 막대) 메뉴에서 테마·밝기를 바꾸면 화면도 바로(main이 이미 저장함 — 여기서는 보이는 것만 맞춤)
  //   __all: 설정 전체가 바뀜(설정 초기화·되돌리기) — 배열도 다시 맞추고, 창 크기를 잊었으면 처음 창 크기를 다시 청함
  api.onSettingsChanged?.((patch) => {
    if (!state) return;
    const { __all, ...rest } = patch || {};
    state.settings = __all ? rest : { ...(state.settings || {}), ...rest };
    applyThemeFromSettings(state.settings, { animate: true });
    renderSettings(state);
    if (__all) { renderBar(state); updateGrid(true); if (!state.settings.windowSize) { lastNatural = ''; requestAnimationFrame(sendNaturalSize); } }
  });
  api.onPhone((p) => { if (state) state.phone = p; renderPhone(p, state?.phoneAvailable); });
  // 위젯에서 세션(답 옴 알림·세션 페이지)을 누르면 허브로 돌아와 그 방을 칸에서 연다 (12-12)
  // 위젯의 '설정' 단추 → 설정 판을 그 갈래로 엶(위젯은 떠 있는 채)
  api.onHubOpenSettings?.((tab) => { closeMenu(); closeModal(); toggleSettings(true); setTab(tab || 'widget'); });
  api.onHubOpen?.((d) => { if (d?.accountId && d.session?.id) openRoomFromHub(d.accountId, d.session, 'side'); });   // 알림 · 위젯에서 열 때도 기본은 옆에 나눠서(12-16 00:06)
  api.getState().then((s) => { render(s); renderPanes(); });
  setInterval(tickRelative, 30 * 1000);
}
/** 칸 크기 한 단계(자동이면 지금 보이는 배율에서 시작) */
const CARD_STEPS = [0.6, 0.7, 0.8, 0.85, 0.9, 1, 1.15, 1.3, 1.5, 1.75, 2];   // 가장 작게 60%(12-13 11:25 — 기본값은 그대로 자동)
let cardWheelAt = 0;
/**
 * 칸 크기(설정 cardScale)를 CARD_STEPS 한 단계 키움(dir>0)·줄임(dir<0) — Ctrl +/- · Ctrl+휠이 부름. 120ms 안의 연속 입력은 버림 · '자동'이면 지금 배율(--col-zoom)에서 가까운 단계부터 잡아
 *   saveSettings로 저장
 */
function stepCardScale(dir) {
  const now = Date.now(); if (now - cardWheelAt < 120) return; cardWheelAt = now;   // 휠 한 번에 여러 단계 튀지 않게
  const cur = state?.settings?.cardScale;
  const z = cur == null || cur === 'auto' ? Number(getComputedStyle($('#board')).getPropertyValue('--col-zoom')) || 1 : Number(cur);
  let i = CARD_STEPS.findIndex((v) => v >= z - 0.001); if (i < 0) i = CARD_STEPS.length - 1;
  if (dir < 0 && CARD_STEPS[i] >= z - 0.001 && i > 0 && Math.abs(CARD_STEPS[i] - z) < 0.01) i -= 1;
  else if (dir > 0) i = Math.min(CARD_STEPS.length - 1, Math.abs(CARD_STEPS[i] - z) < 0.01 ? i + 1 : i);
  else if (dir < 0 && Math.abs(CARD_STEPS[i] - z) >= 0.01) i = Math.max(0, i - 1);
  saveSettings({ cardScale: CARD_STEPS[i] });
}
init();
