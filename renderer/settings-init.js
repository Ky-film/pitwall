'use strict';
/**
 * renderer/settings-init.js — 설정 판의 탭 고르기(setTab)와 단추 · 입력칸 연결(initSettings — app-init.js init이 한 번 부름) ·
 *   폰·웹 보내기 결과 줄(renderPhone).
 * 실리는 곳: index.html <script> 24개 가운데 19째(앞 settings-svc.js · 뒤 settings-tools.js)
 * 전역으로 내놓는 이름(함수): renderPhone · setTab · initSettings
 * 조심할 것: // 안전: 폰·웹 보내기 · 업데이트처럼 밖으로 나가는 동작은 사용자가 누를 때만 main을 부른다(시험에서 부르지 않음).
 */

/** 폰·웹 보내기 결과 한 줄 */
function renderPhone(p, available) {
  const t = $('#phone-status');
  if (available === false) { t.textContent = T('연결 정보가 없어요'); return; }
  if (!state?.settings?.phoneSync) { t.textContent = ''; return; }
  if (!p || p.ok === null) { t.textContent = ''; return; }
  t.textContent = p.ok ? T('{0}에 보냄', [hhmm(p.at)]) : p.message;
  t.classList.toggle('bad', !p.ok);
}

/**
 * 설정 갈래(탭) — 왼쪽에서 하나를 고르면 그 갈래의 묶음만 보임 (12-12 06:25)
 *   고른 갈래는 이 PC 화면에만 기억(localStorage, 못 쓰면 첫 탭 '계정'부터)
 *   옛 열쇠(기억해 둔 값 · 다른 곳에서 부르던 이름)는 새 자리로: higgs(Higgsfield 탭) → 서비스 › Higgsfield, log(정보 탭) → 일반
 */
function setTab(tab) {
  if (tab === 'higgs') { tab = 'svc'; setSvc('higgs'); }
  if (tab === 'log') tab = 'win';
  const tabs = $$('.set-nav [data-tab]').map((b) => b.dataset.tab);
  if (!tabs.includes(tab)) tab = tabs[0];
  for (const b of $$('.set-nav [data-tab]')) { const on = b.dataset.tab === tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); }
  for (const g of $$('.set-pane > [data-tab]')) g.classList.toggle('on', g.dataset.tab === tab);
  try { localStorage.setItem('setTab', tab); } catch {}
  scheduleFitWindow?.();
}

/** 설정 판의 단추·입력칸 연결 (한 번만) */
function initSettings() {
  { let saved = null; try { saved = localStorage.getItem('setTab'); } catch {}
    setTab(saved);
    $('.set-nav').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) setTab(b.dataset.tab); }); }
  $('#acct-add')?.addEventListener('click', (e) => openAddMenu(e.currentTarget));
  $('#login-info')?.replaceChildren(loginInfoBlock('in-settings'));   // 로그인 안내(글은 app-menu.js 한 곳)
  $('#btn-settings').addEventListener('click', () => toggleSettings());
  $('#settings-close').addEventListener('click', () => toggleSettings(false));
  const seg = (id, key, conv = (v) => v) => $(`#${id}`).addEventListener('click', (e) => {
    const b = e.target.closest('button[data-v]');
    if (b) saveSettings({ [key]: conv(b.dataset.v) });
  });
  seg('set-mode', 'mode');
  seg('set-look', 'look');
  seg('set-meterstyle', 'meterStyle');
  // 서비스 탭의 고르는 줄
  $('#svc-pick').addEventListener('click', (e) => { const b = e.target.closest('button[data-v]'); if (b) setSvc(b.dataset.v); });
  // 한 줄 칸 수 · 칸 크기 · 투명도 · 세션 개수 — 메뉴바 › 보기와 같은 값(12-16 05:30 시안 C 나 "설정에도 조절 칸").
  //   저장하면 saveSettings가 칸 배열 · 창 너비까지 맞추고, 보기 판의 글자는 syncViewPop으로 바로 따라가게 한다
  const syncViewPop = () => { window.__syncCs?.(); window.__syncOp?.(); };   // 보기 판의 값 다시 쓰기(app-init.js init이 window에 걺)
  $('#set-perrow').addEventListener('change', (e) => { saveSettings({ perRow: Number(e.target.value) }); syncViewPop(); });
  $('#set-cardscale').addEventListener('change', (e) => { saveSettings({ cardScale: e.target.value === 'auto' ? 'auto' : Number(e.target.value) }); syncViewPop(); });
  $('#set-glass').addEventListener('input', (e) => {   // 투명도: 끄는 동안 바로 보이고, 놓을 때 저장
    const v = Number(e.target.value);
    document.documentElement.style.setProperty('--glass-a', String(1 - v));
    document.documentElement.style.setProperty('--hub-t', String(v));
    $('#glass-v').textContent = `${Math.round(v * 100)}%`;
  });
  $('#set-glass').addEventListener('change', (e) => { saveSettings({ hubOpacity: Number(e.target.value) }); syncViewPop(); });
  // 위젯 투명도: 끄는 동안 위젯에 바로 보이게(0.15초마다 한 번 저장 → 위젯이 상태로 받음)
  { let t = 0;
    $('#set-wop').addEventListener('input', (e) => {
      const v = Number(e.target.value);
      $('#wop-v').textContent = `${Math.round(v * 100)}%`;
      clearTimeout(t); t = setTimeout(() => saveSettings({ widgetOpacity: v }), 150);
    }); }
  // 앱 이름: Enter·칸 벗어날 때 저장
  // 언어 — 바꾸면 main이 모든 창을 새 언어로 다시 불러옴(그래서 이 화면도 곧 새로 뜸)
  $('#set-lang').addEventListener('change', (e) => { if (e.target.value !== I18N.lang) saveSettings({ lang: e.target.value }); });
  const nameIn = $('#set-appname');
  const saveName = () => { const v = nameIn.value.trim(); if (v !== (state?.settings?.appName || '')) saveSettings({ appName: v }); };
  nameIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') nameIn.blur(); if (e.key === 'Escape') { nameIn.value = state?.settings?.appName || ''; nameIn.blur(); } });
  nameIn.addEventListener('blur', saveName);

  $('#set-interval').addEventListener('change', (e) => saveSettings({ intervalSec: Number(e.target.value) }));
  $('#set-window').addEventListener('change', (e) => saveSettings({ sessionWindowHours: Number(e.target.value) }));
  $('#set-unread').addEventListener('change', (e) => saveSettings({ unreadKeepDays: Number(e.target.value) }));
  // 최근 사용량: 줄 수를 늘리면 아직 안 쓴 구간을 차례로 붙이고, 줄이면 뒤에서부터 뺌
  $('#set-recent-n').addEventListener('change', (e) => {
    const n = Number(e.target.value), cur = recentSpansOf(state?.settings || {});
    const next = cur.slice(0, n);
    for (const m of RECENT_ADD) if (next.length < n && !next.includes(m)) next.push(m);
    saveSettings({ recentSpans: next });
  });
  $('#set-recent-spans').addEventListener('change', (e) => {
    const i = Number(e.target.dataset.i);
    if (!Number.isInteger(i)) return;
    const next = recentSpansOf(state?.settings || {});
    next[i] = Number(e.target.value);
    saveSettings({ recentSpans: next });
  });
  $('#set-login').addEventListener('change', (e) => saveSettings({ openAtLogin: e.target.checked }));
  $('#set-autohide').addEventListener('change', (e) => saveSettings({ autoHideBar: e.target.checked }));
  seg('set-sess', 'sessStyle', String);
  $('#set-sessrows').addEventListener('change', (e) => { saveSettings({ sessRows: Number(e.target.value) }); render(state); syncViewPop(); });
  // 세션 쌓기(옆으로 · 아래로 — settings.roomStack): 방 칸의 비율 · 접힘까지 맞추는 일은 panes-sync.js setRoomStack이 하고 저장도 거기서 함
  //   (메뉴바 › 보기의 '세션 쌓기' 버튼이 부르는 같은 함수)
  $('#set-room-stack').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-v]');
    if (b) setRoomStack(b.dataset.v);
  });
  $('#set-fit').addEventListener('change', (e) => { saveSettings({ fitHeight: e.target.checked }); scheduleFitWindow(); });
  $('#set-float').addEventListener('change', (e) => saveSettings({ floatFrame: e.target.checked }));
  $('#set-mono').addEventListener('change', (e) => saveSettings({ mono: e.target.checked }));
  $('#set-floatclear').addEventListener('change', (e) => saveSettings({ floatClear: e.target.checked }));
  $('#set-localsess').addEventListener('change', (e) => saveSettings({ localSessions: e.target.checked }));
  $('#reset-names').addEventListener('click', confirmResetNames);

  $('#set-wstyle').addEventListener('change', (e) => saveSettings({ widgetStyle: e.target.value }));
  $('#set-wlistrows').addEventListener('change', (e) => saveSettings({ widgetListRows: Number(e.target.value) }));
  seg('set-wcsize', 'widgetCharSize', String);
  $('#set-walerts').addEventListener('change', (e) => saveSettings({ widgetAlerts: e.target.checked }));
  $('#set-wroam').addEventListener('change', (e) => saveSettings({ widgetRoam: e.target.checked }));
  $('#set-wkeep').addEventListener('change', (e) => saveSettings({ widgetKeepHub: e.target.checked }));
  seg('set-widget-higgs', 'widgetShow', String);   // 띄울 위젯: 위젯 · Higgsfield 창 · 둘 다
  seg('set-wroamfreq', 'widgetRoamFreq', String);
  seg('set-walertsec', 'widgetAlertSec', Number);
  seg('set-trend', 'trendMin', Number);
  // 설정 초기화(설정 › 일반 › 고급) — 확인 창을 거쳐 기본값으로. 이전 설정은 main이 남겨 두어 되돌릴 수 있음
  const resetMsg = (t) => { const m = $('#set-reset-msg'); if (m) { m.textContent = t; m.classList.add('show'); setTimeout(() => m.classList.remove('show'), 2500); } };
  const syncResetUndo = () => api.hasResetBackup?.().then((has) => { const b = $('#set-reset-undo'); if (b) b.hidden = !has; }).catch(() => {});
  syncResetUndo();
  $('#set-reset')?.addEventListener('click', () => {
    const cancel = el('button', { class: 'btn ghost small', type: 'button', text: T('취소'), onclick: closeModal });
    const go = el('button', {
      class: 'btn primary small', type: 'button', text: T('초기화'),
      onclick: async () => { closeModal(); await api.resetSettings(); await syncResetUndo(); resetMsg(T('기본값으로 바꿨어요')); },
    });
    openModal(T('설정 초기화'), T('화면·창·세션·위젯·알림 설정을 기본값으로 되돌려요.\n계정과 로그인, 세션 이름, 폰·웹 연결은 유지돼요.\n\n초기화한 뒤 \'이전 설정으로 되돌리기\'로 지금 설정을 되찾을 수 있어요.'), [cancel, go]);
  });
  // 사이트 권한 초기화(일반 › 고급) — main이 기억을 지우고 지운 사이트 수를 돌려줌(preload api.resetSitePerms). 그 함수가 없는 판에서는 버튼이 꺼져 있음
  $('#set-perms-reset').addEventListener('click', async () => {
    if (typeof api.resetSitePerms !== 'function') return;
    const n = await api.resetSitePerms();
    permsFlash = n ? T('{0}곳의 권한을 초기화했어요', [n]) : T('기억한 사이트가 없어요');
    if (state) renderSettings(state);
    setTimeout(() => { permsFlash = ''; if (state) renderSettings(state); }, 2500);
  });
  $('#set-reset-undo')?.addEventListener('click', async () => { const ok = await api.undoResetSettings(); await syncResetUndo(); resetMsg(ok ? T('이전 설정으로 되돌렸어요') : T('되돌릴 설정이 없어요')); });
  // 업데이트(설정 › 일반) — 확인 · 지금 업데이트 · 자동 확인. 결과 글은 app-modal.js renderUpdate가 채움
  $('#upd-check')?.addEventListener('click', () => api.updateCheck?.().then(renderUpdate).catch(() => {}));
  $('#upd-go')?.addEventListener('click', openUpdateModal);
  $('#set-updauto')?.addEventListener('change', (e) => saveSettings({ autoUpdateCheck: e.target.checked }));
  // 기록(로그) 폴더 열기 — src/logger.js
  $('#log-open')?.addEventListener('click', async () => {
    const ok = await api.openLogs?.();
    const m = $('#log-msg');
    if (m) { m.textContent = ok ? T('열었어요') : T('폴더를 열지 못했어요'); m.classList.add('show'); setTimeout(() => m.classList.remove('show'), 2000); }
  });
  $('#set-whome').addEventListener('change', (e) => saveSettings({ widgetHome: e.target.value }));
  wireWidgetScreens();
  $('#set-wos').addEventListener('change', (e) => saveSettings({ widgetOsNotify: e.target.checked }));
  $('#set-wsound').addEventListener('change', (e) => saveSettings({ widgetSound: e.target.checked }));
  $('#set-wsuggest').addEventListener('change', (e) => saveSettings({ widgetSuggest: e.target.checked }));
  $('#set-wpin').addEventListener('change', (e) => saveSettings({ widgetPin: e.target.value }));
  $('#hmodels-reset').addEventListener('click', () => saveSettings({ higgsShowModels: {}, higgsModelCond: {} }));
  $('#hlinks-pick').addEventListener('click', (e) => openHiggsLinksMenu(e.currentTarget));   // 바로가기 고르기(cards-higgs.js)
  $('#hmodels-sort').addEventListener('change', (e) => {
    hmodelsSort = e.target.value === 'rank' ? 'rank' : 'family';
    try { localStorage.setItem('hmodelsSort', hmodelsSort); } catch { /* 그대로 */ }
    renderSettings(state);
  });
  $('#set-lowcred').addEventListener('change', (e) => saveSettings({ higgsLowCredits: Number(e.target.value) }));
  $('#set-renewdays').addEventListener('change', (e) => saveSettings({ higgsRenewDays: Number(e.target.value) }));
  $('#set-feedback')?.addEventListener('click', openFeedback);
  $('#w-show').addEventListener('click', toWidget);
  $('#w-reset').addEventListener('click', async () => {
    await api.widgetResetPos?.();
    flashMsg('#w-msg', T('다음에 위젯을 켜면 화면 오른쪽 아래에 나타나요'));
  });

  $('#set-phone').addEventListener('change', (e) => saveSettings({ phoneSync: e.target.checked }));
  $('#web-copy').addEventListener('click', async () => {
    const r = await api.webCopyCode();
    if (r && r.ok) {
      if (r.code) { $('#web-code').textContent = r.code; $('#web-code').classList.remove('pending'); }
      flashMsg('#web-msg', T('복사했어요. 다른 기기의 웹앱에 붙여 넣으세요'));
    } else flashMsg('#web-msg', r?.reason === 'off' ? T('먼저 \'폰·웹으로 보내기\'를 켜세요') : T('연결 정보가 없어요'));
  });
  $('#web-open').addEventListener('click', async () => {
    flashMsg('#web-msg', (await api.webOpen()) ? T('브라우저에서 열었어요. 처음이면 \'코드 복사\'를 눌러 연결 코드를 붙여 넣으세요') : T('연결 정보가 없어요'));
  });
  // 코드 새로 만들기 — 확인 창에서 '모든 웹앱이 풀린다'를 알리고 나서
  $('#web-rotate').addEventListener('click', () => {
    openModal(T('연결 코드 새로 만들기'),
      T('지금 코드로 연결한 폰·웹앱·아이폰 위젯이 모두 끊겨요. 기기마다 새 코드를 다시 입력해야 해요.\n다른 컴퓨터의 허브에는 옛 코드가 보일 수 있어요. 새 코드는 이 컴퓨터에서 복사하세요.'),
      [el('button', { text: T('취소'), onclick: closeModal }),
        el('button', { text: T('새로 만들기'), class: 'danger', onclick: async () => {
          closeModal();
          const r = await api.webRotate();
          if (r?.ok) { $('#web-code').textContent = r.code; $('#web-code').classList.remove('pending'); flashMsg('#web-msg', T('새 코드를 만들었어요. 기기마다 다시 입력하세요')); }
          else flashMsg('#web-msg', r?.why || T('새 코드를 만들지 못했어요'));
        } })]);
  });
  const saveStore = () => {
    const url = $('#set-store-url').value.trim(), key = $('#set-store-key').value.trim();
    const st = state?.settings || {};
    if (url !== (st.storeUrl || '') || key !== (st.storeKey || '')) saveSettings({ storeUrl: url, storeKey: key });
  };
  $('#set-store-url').addEventListener('change', saveStore);
  $('#set-store-key').addEventListener('change', saveStore);
  initMcp();
  initEnvCheck();
}
