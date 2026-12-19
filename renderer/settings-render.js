'use strict';
/**
 * renderer/settings-render.js — 상태 → 설정 판의 모든 값(renderSettings). app.js render가 상태가 올 때마다, saveSettings가 바꾼 뒤마다 부른다.
 *   고르는 중인 칸(초점이 있는 입력)은 덮어쓰지 않는다.
 * 실리는 곳: index.html <script> 24개 가운데 17째(앞 settings-lists.js · 뒤 settings-svc.js)
 * 전역으로 내놓는 이름(함수): renderSettings
 * 전역으로 내놓는 이름(값): hmodelsSort · permsFlash
 * 조심할 것: 판 전체를 한 함수로 채우므로 길다(탭마다 나누지 않음 — 이번 정리는 옮기기만). 줄을 더하면 settings-init.js initSettings에도.
 */

/** 상태 → 설정 판 값 */
// 설정 › 서비스 › Higgsfield › 모델의 정렬 — 'family'(모델별 묶음, 묶음도 순위 차례) | 'rank'(순위순). 이 컴퓨터에만 기억
let hmodelsSort = (() => { try { return localStorage.getItem('hmodelsSort') === 'rank' ? 'rank' : 'family'; } catch { return 'family'; } })();
/** 설정 판 전체를 상태 s로 다시 채움 — 계정 목록과 각 갈래의 입력칸·스위치에 설정값을 반영. 상태가 올 때마다 부르므로 사용자가 만지는 중인 칸(초점이 있는 입력)은 덮어쓰지 않게 조심 */
function renderSettings(s) {
  const st = s.settings || {};
  renderAcctList(s);
  setSeg('set-mode', st.mode || 'dark');
  setSeg('set-look', st.look || 'basic');
  setSeg('set-meterstyle', st.meterStyle === 'bar' ? 'bar' : 'ring');
  // 한 줄 칸 수 · 칸 크기 · 투명도(· 아래 세션 개수) — 메뉴바 › 보기와 같은 값(그쪽에서 바꿔도 saveSettings → 여기로 와서 따라감)
  $('#set-perrow').value = String(Math.max(1, Math.min(10, Number(st.perRow) || 5)));
  { const cs = st.cardScale == null || st.cardScale === 'auto' ? 'auto' : String(Number(st.cardScale)), sel = $('#set-cardscale');
    // 보기 판의 − / + · Ctrl + 휠로 정한 값(예: 105%)이 목록에 없으면 그 값도 고를 수 있게 한 줄 더함
    if (![...sel.options].some((o) => o.value === cs)) sel.add(new Option(`${Math.round(Number(cs) * 100)}%`, cs));
    if (document.activeElement !== sel) sel.value = cs; }
  { const ho = Number.isFinite(Number(st.hubOpacity)) ? Number(st.hubOpacity) : 0.2, range = $('#set-glass');
    if (document.activeElement !== range) range.value = String(ho);
    $('#glass-v').textContent = `${Math.round(ho * 100)}%`; }
  { const wo = Number(st.widgetOpacity) || 0, r = $('#set-wop');   // 위젯 투명도
    if (r && document.activeElement !== r) r.value = String(wo);
    const v = $('#wop-v'); if (v) v.textContent = `${Math.round(wo * 100)}%`; }
  { const lg = $('#set-logo');   // 일반 탭 맨 위 로고 — 한 번만 넣음(넣을 때마다 불빛 움직임이 처음부터 다시 돌아서)
    if (lg && !lg.firstChild && typeof LOGO_ART !== 'undefined') { lg.innerHTML = LOGO_ART.settings; logoSync(lg); } }
  $('#set-lang').value = I18N.lang;   // 지금 화면의 언어(설정이 비어 있으면 컴퓨터 언어로 정해진 것)
  const nameIn = $('#set-appname');
  if (document.activeElement !== nameIn) nameIn.value = st.appName || '';
  nameIn.placeholder = s.appName && !st.appName ? s.appName : 'PitwAll';

  $('#set-interval').value = String(st.intervalSec || 180);
  $('#set-window').value = String(st.sessionWindowHours || 3);
  $('#set-unread').value = String(st.unreadKeepDays ?? 7);
  renderRecent(st);
  $('#set-login').checked = !!st.openAtLogin;
  $('#set-autohide').checked = !!st.autoHideBar;
  setSeg('set-sess', st.sessStyle === 'plain' ? 'plain' : 'box');
  $('#set-sessrows').value = String(Math.max(1, Math.min(10, Number(st.sessRows) || 5)));
  setSeg('set-room-stack', st.roomStack === 'v' ? 'v' : 'h');   // 세션 쌓기 — 기본 옆으로(값이 없으면 'h')
  $('#set-fit').checked = st.fitHeight !== false;
  $('#set-float').checked = !!st.floatFrame;
  $('#set-mono').checked = !!st.mono;
  setFloat(!!st.floatFrame);
  $('#set-floatclear').checked = st.floatClear !== false;
  $('#set-localsess').checked = st.localSessions !== false;
  $('#row-floatclear').hidden = !st.floatFrame;
  document.documentElement.classList.toggle('float-clear', !!st.floatFrame && st.floatClear !== false);
  setAutoHideBar(!!st.autoHideBar);

  // 정한 방 이름 개수 (main이 전체 개수를 주면 그걸, 아니면 지금 목록에 보이는 것)
  const visible = (s.accounts || []).reduce((n, a) => n + (a.sessions || []).filter(x => x.customTitle).length, 0);
  const cnt = Number.isFinite(s.sessionNameCount) ? s.sessionNameCount : visible;
  $('#reset-names').textContent = cnt ? T('세션 이름 초기화 ({0}개)', [cnt]) : T('세션 이름 초기화');

  // 폰·웹
  const phoneOn = !!st.phoneSync;
  const ph = $('#set-phone');
  ph.checked = phoneOn;
  ph.disabled = s.phoneAvailable === false;
  // 'on'은 설정 탭이 보일 갈래에 쓰는 이름이라 겹치면 다른 탭에도 폰·웹이 보였음(12-15 12:09 캡처 — 보기 탭에 폰·웹이 뜸)
  $('#phone-box').classList.toggle('sync-on', phoneOn);
  const code = s.webCode || null;
  $('#web-code').textContent = code || (phoneOn ? T('준비 중…') : '');
  $('#web-code').classList.toggle('pending', !code);
  $('#web-copy').disabled = !phoneOn;
  $('#web-open').disabled = !phoneOn;
  $('#web-rotate').disabled = !phoneOn;
  renderPhone(s.phone, s.phoneAvailable);

  // 위젯 (12-12: 캐릭터 · 위젯 알림)
  const wstyle = st.widgetStyle === 'tv' ? 'character' : (['list', 'strip', 'focus', 'character'].includes(st.widgetStyle) ? st.widgetStyle : 'list');
  $('#set-wstyle').value = wstyle;
  $('#set-wlistrows').value = String([0, 2, 3, 4, 5, 6, 8, 10].includes(Number(st.widgetListRows ?? 4)) ? Number(st.widgetListRows ?? 4) : 4);
  for (const n of $$('.list-only')) n.hidden = wstyle !== 'list';
  for (const r of $$('#widget-box .char-only')) r.hidden = wstyle !== 'character';
  setSeg('set-wcsize', st.widgetCharSize || 'm');
  $('#set-walerts').checked = st.widgetAlerts !== false;
  $('#set-wroam').checked = st.widgetRoam !== false;
  $('#set-wkeep').checked = !!st.widgetKeepHub;
  setSeg('set-widget-higgs', ['widget', 'higgs'].includes(st.widgetShow) ? st.widgetShow : 'both');   // 띄울 위젯 — 기본 둘 다(12-16 05:30)
  // 화면별 계정(12-15 19:36): 계정 줄마다 [사용량 목록] [한도·세션] 스위치 — 끈 것만 widgetHideList·widgetHidePages에 남음
  {
    const accs = (s.accounts || []).filter((a) => !a.hidden);
    const hl = st.widgetHideList || {}, hp = st.widgetHidePages || {};
    const key = JSON.stringify([accs.map((a) => [a.id, a.name]), hl, hp]);
    const box = $('#set-waccs');
    if (box.dataset.key !== key) {   // 내용이 같으면 다시 짓지 않음(누르는 중에 스위치가 바뀌지 않게)
      box.dataset.key = key;
      const flip = (k, id, on) => { const o = { ...(state?.settings?.[k] || {}) }; if (on) delete o[id]; else o[id] = true; saveSettings({ [k]: o }); };
      const cell = (a, k, off, label) => {
        const cb = el('input', { type: 'checkbox', class: 'switch', 'aria-label': `${a.name} — ${label}` }); cb.checked = !off[a.id];
        cb.addEventListener('change', () => flip(k, a.id, cb.checked));
        return el('label', { class: 'wacc-c', role: 'cell', title: T('{0} 화면에 {1} 표시', [label, a.name]) }, [cb]);
      };
      const head = el('div', { class: 'wacc-row wacc-head', role: 'row' }, [
        el('span', { class: 'wacc-n', role: 'columnheader', text: T('계정') }),
        el('span', { class: 'wacc-c', role: 'columnheader', text: T('사용량 목록') }),
        el('span', { class: 'wacc-c', role: 'columnheader', text: T('한도·세션') }),
      ]);
      box.replaceChildren(...(accs.length
        ? [head, ...accs.map((a) => el('div', { class: 'wacc-row', role: 'row' }, [
          el('span', { class: 'wacc-n', role: 'cell', text: a.name, title: a.name }),
          cell(a, 'widgetHideList', hl, T('사용량 목록')),
          cell(a, 'widgetHidePages', hp, T('한도·세션')),
        ]))]
        : [el('p', { class: 'set-note', text: T('계정이 없어요.') })]));
    }
  }
  for (const r of $$('#widget-box .roam-only')) r.hidden = wstyle !== 'character' || st.widgetRoam === false;
  setSeg('set-wroamfreq', st.widgetRoamFreq || 'mid');
  renderWidgetScreens(st);
  $('#set-wos').checked = st.widgetOsNotify !== false;
  { const u = $('#set-updauto'); if (u) u.checked = st.autoUpdateCheck !== false; }
  $('#set-wsound').checked = !!st.widgetSound;
  $('#set-wsuggest').checked = st.widgetSuggest !== false;
  for (const id of ['#set-wos', '#set-wsound', '#set-wsuggest']) $(id).disabled = st.widgetAlerts === false;
  for (const b of document.querySelectorAll('#set-walertsec button')) b.disabled = st.widgetAlerts === false;
  $('#set-wsound').disabled ||= st.widgetOsNotify === false;
  // 받을 알림 종류 · 알림 받을 계정 (13:47) — 스위치 줄을 여기서 만든다(끈 것만 alertOff·alertMuteAcc에 남음)
  {
    const dis = st.widgetAlerts === false;
    // Higgsfield 계정이 있나 — 없으면 위젯의 'Higgsfield 창' 줄 · Higgsfield 알림 두 줄을 숨김(쓰지 않는 사람에게는 뜻이 없는 줄)
    const hasHiggs = (s.accounts || []).some((a) => a.service === 'higgsfield');
    const row = (label, on, tip, onchange) => {
      const cb = el('input', { type: 'checkbox', class: 'switch' }); cb.checked = on; cb.disabled = dis;
      cb.addEventListener('change', () => onchange(cb.checked));
      return el('label', { class: 'set-row switch-row', title: tip || '' }, [el('span', { class: 'set-k', text: label }), cb]);
    };
    const flip = (key, id, on) => { const o = { ...(state?.settings?.[key] || {}) }; if (on) delete o[id]; else o[id] = true; saveSettings({ [key]: o }); };
    // Higgsfield 모델(12-15 22:51 · 23:34): 칸에 보일 모델과 '만들 수 있는 횟수'를 셀 조건.
    //   차례 = 종합 순위(main이 준 rank — assets/higgs-rank.json). 보기: 영상 · 이미지로 나누고, 그 안에서 '모델별 묶음'(묶음도 순위 차례) 또는 '순위순'.
    //   보이기 기본 = 순위 위 8개(영상 · 이미지 따로). 바꾼 것만 higgsShowModels에 남음. 조건은 higgsModelCond.
    {
      const show = st.higgsShowModels || {}, conds = st.higgsModelCond || {};
      const models = s.higgs?.models || [], known = new Set(models.map((m) => m.name));
      const DEF_ON = 8;
      const isOn = (name, rank) => (typeof show[name] === 'boolean' ? show[name] : rank == null || rank < DEF_ON);
      const setOn = (name, on, rank) => {
        const all = { ...(state?.settings?.higgsShowModels || {}) };
        if (on === (rank == null || rank < DEF_ON)) delete all[name]; else all[name] = on;
        saveSettings({ higgsShowModels: all });
      };
      const setCond = (name, patch) => {
        const all = { ...(state?.settings?.higgsModelCond || {}) }, cur = { ...(all[name] || {}), ...patch };
        for (const k of Object.keys(cur)) if (!cur[k]) delete cur[k];
        if (Object.keys(cur).length) all[name] = cur; else delete all[name];
        saveSettings({ higgsModelCond: all });
      };
      const pick = (label, opts, value, onpick) => {
        const sel = el('select', { 'aria-label': label, title: label }, [el('option', { value: '', text: T('기본') }), ...opts.map(([v, t]) => el('option', { value: String(v), text: t }))]);
        sel.value = value == null ? '' : String(value);
        sel.addEventListener('change', () => onpick(sel.value));
        return el('span', { class: 'sel hm-sel' }, [sel]);
      };
      const hrow = (n, m, no) => {
        const cd = conds[n] || {}, rank = m ? m.rank : null;
        const cb = el('input', { type: 'checkbox', class: 'switch', 'aria-label': T('{0} 표시', [n]) }); cb.checked = isOn(n, rank);
        cb.addEventListener('change', () => setOn(n, cb.checked, rank));
        const durs = m && m.dur ? Array.from({ length: Math.min(60, m.dur[1] - m.dur[0] + 1) }, (_, i) => m.dur[0] + i) : [];
        return el('div', { class: 'set-row hm-row', title: m ? T('{0} — 종합 {1}위 · 대표 조건 {2}{3}', [n, no, m.def.q, m.def.d != null ? T(' · {0}초', [m.def.d]) : '']) : T('{0} — 무료 생성 줄에만 뜨는 모델', [n]) }, [
          el('span', { class: 'hm-no', text: no ? String(no) : '' }),
          el('span', { class: 'set-k hm-name', text: n }),
          m && m.qs.length > 1 ? pick(T('{0} 화질', [n]), m.qs.map((q) => [q, q]), cd.q, (v) => setCond(n, { q: v })) : null,
          durs.length > 1 ? pick(T('{0} 길이', [n]), durs.map((d) => [d, T('{0}초', [d])]), cd.d, (v) => setCond(n, { d: v ? Number(v) : null })) : null,
          cb,
        ]);
      };
      const byFam = hmodelsSort === 'family';
      const kids = [];
      for (const [kind, label] of [['video', T('영상')], ['image', T('이미지')]]) {
        const list = models.filter((m) => m.kind === kind);   // 이미 순위 차례
        if (!list.length) continue;
        const nOn = list.filter((m) => isOn(m.name, m.rank)).length;
        kids.push(el('h4', { class: 'hm-kind', text: T('{0} · {1} / {2}개 표시', [label, nOn, list.length]) }));
        const noOf = new Map(list.map((m, i) => [m.name, i + 1]));
        if (byFam) {
          const fams = [...new Set(list.map((m) => m.fam))];   // 묶음 차례 = 그 묶음에서 가장 높은 순위의 차례
          for (const f of fams) { kids.push(el('div', { class: 'hm-fam', text: f })); for (const m of list.filter((x) => x.fam === f)) kids.push(hrow(m.name, m, noOf.get(m.name))); }
        } else for (const m of list) kids.push(hrow(m.name, m, noOf.get(m.name)));
      }
      // 값 표에 없는 모델(무료 생성 줄에만 뜸) · 뺀 채 남은 이름
      const extra = [];
      for (const a of s.accounts || []) if (a.service === 'higgsfield') for (const f of a.usage?.gen?.free?.items || []) if (!known.has(f.name) && !extra.includes(f.name)) extra.push(f.name);
      for (const n of Object.keys(show)) if (!known.has(n) && !extra.includes(n)) extra.push(n);
      if (extra.length) { kids.push(el('h4', { class: 'hm-kind', text: T('기타(무료 생성 줄)') })); for (const n of extra) kids.push(hrow(n, null, 0)); }
      const box = $('#set-hmodels');
      if (box && !box.contains(document.activeElement)) box.replaceChildren(...(kids.length ? kids : [el('p', { class: 'set-note', text: T('Higgsfield 계정을 읽으면 모델이 여기에 표시돼요.') })]));
      const nShow = Object.keys(show).length, nCond = Object.keys(conds).length;
      $('#hmodels-count').textContent = [nShow ? T('표시 {0}개 바꿈', [nShow]) : T('기본(상위 8개씩)'), nCond ? T('조건 {0}개 바꿈', [nCond]) : ''].filter(Boolean).join(' · ');
      $('#hmodels-reset').disabled = !nShow && !nCond;
      { const hc = $('#hlinks-count'); if (hc) hc.textContent = `${higgsLinksOf().map((id) => higgsLinkInfo(id)?.text).filter(Boolean).join(' · ') || T('없음')}`; }
      const so = $('#hmodels-sort'); if (so && document.activeElement !== so) so.value = hmodelsSort;
      $('#row-widget-higgs').hidden = !hasHiggs;   // (서비스 탭의 Higgsfield 항목은 renderSvc가 같은 조건으로 숨김)
    }
    const tOff = st.alertOff || {}, aOff = st.alertMuteAcc || {};
    $('#alert-types').replaceChildren(...ALERT_TYPES.filter(([, , , only]) => only !== 'higgs' || hasHiggs).map(([id, label, tip]) => row(label, !tOff[id], tip, (on) => flip('alertOff', id, on))));
    const accs = (s.accounts || []).filter((a) => !a.hidden);
    $('#alert-accs').replaceChildren(...(accs.length ? accs.map((a) => row(a.name, !aOff[a.id], T('{0} 계정의 알림', [a.name]), (on) => flip('alertMuteAcc', a.id, on)))
      : [el('p', { class: 'set-note', text: T('계정이 없어요.') })]));
  }
  // 급한 계정 고정: 없음 + 보이는 계정들 (고른 계정이 숨겨졌으면 그 이름도 남겨 둠)
  { const lc = $('#set-lowcred'); if (lc && document.activeElement !== lc) lc.value = String(st.higgsLowCredits || 200); }
  { const rd = $('#set-renewdays'); if (rd && document.activeElement !== rd) rd.value = String(st.higgsRenewDays ?? 3); }
  const pin = $('#set-wpin');
  if (document.activeElement !== pin) {
    const opts = [['', T('없음 (자동)')], ...(s.accounts || []).filter((a) => !a.hidden || a.id === st.widgetPin).map((a) => [a.id, a.name])];
    pin.replaceChildren(...opts.map(([v, t]) => el('option', { value: v, text: t })));
    pin.value = opts.some(([v]) => v === st.widgetPin) ? st.widgetPin : '';
  }

  const urlIn = $('#set-store-url'), keyIn = $('#set-store-key');
  if (document.activeElement !== urlIn) urlIn.value = st.storeUrl || '';
  if (document.activeElement !== keyIn) keyIn.value = st.storeKey || '';
  renderSvc(s);
  renderSvcOpenclaw(s);
  renderAcctScopes(s);   // 계정별 값(세션 표시 기간 · API 최근 사용량 · Higgsfield 기간 · 구간) — 아래 '계정별 값' 묶음
  // 일반 › 고급 › 사이트 권한: 기억한 사이트 수(settings.sitePerms의 사이트 이름 수). 방금 초기화했으면 그 결과 글을 잠깐 보임
  { const n = Object.keys(st.sitePerms || {}).length;
    $('#set-perms-n').textContent = permsFlash || (n ? T('기억한 사이트 {0}곳', [n]) : T('기억한 사이트 없음'));
    $('#set-perms-reset').disabled = !n || typeof api.resetSitePerms !== 'function'; }
}
/** 사이트 권한을 초기화한 직후 옆 글에 잠깐 보일 결과('2곳의 권한을 초기화했어요') — 비면 기억한 사이트 수를 보임 */
let permsFlash = '';
