'use strict';
/**
 * renderer/settings-lists.js — 설정 판에서 줄을 지어 그리는 목록들: 위젯 화면 차례(renderWidgetScreens · wireWidgetScreens) ·
 *   API 최근 사용량 줄(renderRecent) · 설정 › 계정의 계정 목록(renderAcctList) · 받을 알림 종류(ALERT_TYPES).
 * 실리는 곳: index.html <script> 24개 가운데 16째(앞 settings.js · 뒤 settings-render.js)
 * 전역으로 내놓는 이름(함수): renderRecent · widgetScreensOf · renderWidgetScreens · wireWidgetScreens · renderAcctList
 * 전역으로 내놓는 이름(값): WSCREEN_NAMES · WSCREEN_DESC · wscreenShown · WSCREEN_SECS · UP_ICON · DOWN_ICON · RECENT_ADD · recentLabel · recentSpansOf
 *   wscreensKey · ACCT_SVC · acctKey · ALERT_TYPES
 * 조심할 것: 고를 수 있는 값(위젯 화면 이름 · 최근 구간)은 src/store.js · widget-channel.js와 같아야 한다(주석마다 짝을 적음).
 */

// ─────────────────────────────────────────────────────────────
// 위젯 화면 차례 (12-12 04:07)
//   줄마다 [켬/끔] 이름 … [머무는 시간] [위][아래]. 기본 화면 줄은 늘 켜짐(스위치 잠김).
// ─────────────────────────────────────────────────────────────
const WSCREEN_NAMES = { home: T('사용량 목록'), account: T('계정별 한도·세션'), calendar: T('달력'), status: T('작업 현황'), higgs: 'Higgsfield' };
/** 화면마다 무엇이 보이는지 한 줄(12-13 17:01) */
const WSCREEN_DESC = {
  home: T('계정마다 한도 사용량을 한 줄씩'),
  account: T('계정 하나씩 한도와 세션 목록'),
  calendar: T('이번 달 달력에 주간 리셋·결제일'),
  status: T('계정마다 작업 중 · 새 답변 · 대기 중을 한 줄씩'),
  higgs: T('남은 크레딧 · 최근 생성물(띄울 위젯이 \'위젯\'일 때만)'),
};
/** Higgsfield 화면 줄은 Higgsfield 계정이 있을 때만 보임(12-16 05:30) — 없을 때는 차례 끝에 그대로 두고 화면에서만 뺌 */
const wscreenShown = (x) => x.id !== 'higgs' || (state?.accounts || []).some((a) => a.service === 'higgsfield' && !a.hidden);
const WSCREEN_SECS = [5, 8, 10, 12, 15, 20, 30, 60];
const UP_ICON = ['M6 15l6-6 6 6'], DOWN_ICON = ['M6 9l6 6 6-6'];
// ── 추가 API 최근 사용량 줄(1~4줄) — 12-15 01:24. 고를 수 있는 값은 src/store.js RECENT_SPANS와 같아야 함
//   고를 수 있는 값 RECENT_CHOICES는 cards.js에 있음(칸 메뉴와 함께 씀)
const RECENT_ADD = [60, 360, 1440, 15];   // 줄을 늘릴 때 붙이는 차례
const recentLabel = (m) => (m < 60 ? T('{0}분', [m]) : T('{0}시간', [m / 60]));
const recentSpansOf = (st) => (Array.isArray(st.recentSpans) && st.recentSpans.length ? st.recentSpans.map(Number) : [60]).slice(0, 4);
/** 설정 '최근 사용량' 구간 고르기 줄을 st.recentSpans(없으면 [60], 최대 4개)로 다시 그림 — 고르는 중(초점이 안에 있음)이면 건드리지 않음 */
function renderRecent(st) {
  const spans = recentSpansOf(st), box = $('#set-recent-spans');
  $('#set-recent-n').value = String(spans.length);
  if (box.contains(document.activeElement)) return;   // 고르는 중이면 다시 그리지 않음
  box.replaceChildren(...spans.map((m, i) => {
    const sel = el('select', { 'aria-label': T('{0}번째 줄 구간', [i + 1]), 'data-i': String(i) },
      RECENT_CHOICES.map((v) => el('option', { value: String(v), text: recentLabel(v) })));
    sel.value = String(m);
    return el('span', { class: 'sel' }, [sel]);
  }));
}

let wscreensKey = '';
/** 지금 차례(설정값이 없으면 기본) */
function widgetScreensOf(st) {
  const list = Array.isArray(st.widgetScreens) && st.widgetScreens.length ? st.widgetScreens : Object.keys(WSCREEN_NAMES).map((id) => ({ id, on: id !== 'status', sec: 12 }));
  const all = list.filter((x) => WSCREEN_NAMES[x.id]).map((x) => ({ id: x.id, on: x.on !== false, sec: Number(x.sec) || 12 }));
  return [...all.filter(wscreenShown), ...all.filter((x) => !wscreenShown(x))];   // 보이는 줄 먼저(옮기기 · 위아래 끝 판정은 보이는 줄끼리)
}
/**
 * 설정 › 위젯의 화면 차례 목록 — 켜기 스위치 · 머무는 시간(초) · 순서 단추를 줄마다 그림. 기본 화면은 늘 켜짐(스위치 잠금) · 알림 머무는 시간과 추이 기간 고르기도 여기서 맞춤. 내용이 그대로(wscreensKey)거나 시간 고르는 중이면 다시
 *   안 그림
 */
function renderWidgetScreens(st) {
  const list = widgetScreensOf(st).filter(wscreenShown), home = WSCREEN_NAMES[st.widgetHome] && st.widgetHome !== 'higgs' ? st.widgetHome : 'home';
  setSeg('set-walertsec', String(Number(st.widgetAlertSec) || 30));
  setSeg('set-trend', String(st.trendMin ?? 60));
  const key = JSON.stringify([list, home]);
  if (key === wscreensKey || $('#set-wscreens').contains(document.activeElement) && document.activeElement.tagName === 'SELECT') return;
  wscreensKey = key;
  const box = $('#set-wscreens');
  box.replaceChildren(...list.map((x, i) => {
    const isHome = x.id === home;
    const sw = el('input', { type: 'checkbox', class: 'switch', 'data-act': 'on', 'aria-label': T('{0} 화면 켜기', [WSCREEN_NAMES[x.id]]) });
    sw.checked = x.on || isHome; sw.disabled = isHome;
    const sec = el('select', { class: 'scr-sec', 'data-act': 'sec', 'aria-label': T('{0} 머무는 시간', [WSCREEN_NAMES[x.id]]) }, WSCREEN_SECS.map((v) => el('option', { value: String(v), text: T('{0}초', [v]) })));
    sec.value = String(WSCREEN_SECS.includes(x.sec) ? x.sec : 12);
    const mv = (d, ic, label, off) => {
      const b = el('button', {
        class: 'icon-btn scr-mv', type: 'button', 'data-act': 'mv', 'data-d': String(d), title: label, 'aria-label': `${WSCREEN_NAMES[x.id]} ${label}`,
      }, [icon(ic, 13)]);
      b.disabled = off;
      return b;
    };
    return el('div', { class: `set-row scr-row${x.on || isHome ? '' : ' off'}`, role: 'listitem', 'data-id': x.id, title: isHome ? T('기본 화면은 늘 켜져 있어요') : null }, [
      el('label', { class: 'scr-on' }, [sw, el('span', { class: 'scr-nm' }, [
        el('span', { class: 'set-k', text: WSCREEN_NAMES[x.id] }),
        isHome ? el('span', { class: 'scr-home', text: T('기본') }) : null,
        el('span', { class: 'scr-desc', text: WSCREEN_DESC[x.id] || '' }),
      ])]),
      el('span', { class: 'scr-ctl' }, [el('span', { class: 'sel' }, [sec]), mv(-1, UP_ICON, T('위로'), i === 0), mv(1, DOWN_ICON, T('아래로'), i === list.length - 1)]),
    ]);
  }));
  const hs = $('#set-whome');
  if (document.activeElement !== hs) {
    hs.replaceChildren(...list.filter((x) => x.id !== 'higgs').map((x) => el('option', { value: x.id, text: WSCREEN_NAMES[x.id] })));   // Higgsfield는 기본 화면이 될 수 없음
    hs.value = home;
  }
}
/** 화면 차례 목록의 변경(스위치 · 시간)과 위/아래 단추 눌림을 받아 설정 widgetScreens로 저장 — 한 번만 부름(이벤트는 목록 상자에 위임). 저장하면 wscreensKey를 비워 다시 그리게 함 */
function wireWidgetScreens() {
  const box = $('#set-wscreens');
  const current = () => widgetScreensOf(state?.settings || {});
  const save = (list) => { wscreensKey = ''; saveSettings({ widgetScreens: list }); };
  box.addEventListener('change', (e) => {
    const row = e.target.closest('.scr-row'); if (!row) return;
    const list = current(), x = list.find((s) => s.id === row.dataset.id); if (!x) return;
    if (e.target.dataset.act === 'on') x.on = e.target.checked;
    else if (e.target.dataset.act === 'sec') x.sec = Number(e.target.value);
    save(list);
  });
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-act="mv"]'); if (!b) return;
    const row = b.closest('.scr-row'), list = current(), i = list.findIndex((s) => s.id === row.dataset.id), j = i + Number(b.dataset.d);
    if (i < 0 || j < 0 || j >= list.filter(wscreenShown).length) return;   // 숨은 줄(Higgsfield 계정이 없을 때)과는 자리를 바꾸지 않음
    [list[i], list[j]] = [list[j], list[i]];
    save(list);
  });
}

/** 설정 › 계정: 계정마다 한 줄(이름 · 서비스 · 상태) + 로그인 단추 (12-13) */
const ACCT_SVC = { claude: 'Claude', gemini: 'Gemini', chatgpt: 'ChatGPT', higgsfield: 'Higgsfield', antigravity: 'Antigravity', openclaw: 'OpenClaw' };
let acctKey = '';
/**
 * 알림 종류(설정 › 알림 '받을 알림') — [사건 type(widget-feed.js), 라벨, 풍선말, 'higgs'면 Higgsfield 계정이 있을 때만 보이는 줄]
 *   라벨은 명사형으로 짧게, 조건은 풍선말로(12-16 정리 — 괄호 설명을 라벨에서 뺌)
 */
const ALERT_TYPES = [
  ['reply', T('새 답변'), T('세션에 새 답변이 왔을 때')],
  ['usage-info', T('사용량 단계'), T('한도 사용량이 50%부터 10%마다 넘을 때')],
  ['usage-warn', T('한도 임박'), T('한도 사용량이 80%를 넘을 때')],
  ['limit', T('한도 소진'), T('한도를 모두 썼을 때')],
  ['reset', T('한도 리셋'), T('소진된 한도가 리셋됐을 때')],
  ['login-lost', T('로그인 필요'), T('로그인이 필요해 사용량을 읽지 못할 때')],
  ['credits-low', T('Higgsfield 크레딧 적음'), T('남은 크레딧이 기준 이하로 내려갈 때(기준: 설정 › 플랫폼 › Higgsfield)'), 'higgs'],
  ['renew-soon', T('Higgsfield 갱신 임박'), T('요금제 갱신일이 가까워졌을 때(알림 시점: 설정 › 플랫폼 › Higgsfield)'), 'higgs'],
  ['stale', T('읽기 지연'), T('사용량을 오래 읽지 못할 때(제안 알림)')],
  ['stuck', T('오래 작업 중'), T('한 세션이 25분 넘게 작업 중일 때(제안 알림)')],
  ['idle-waste', T('사용 권장'), T('5시간 한도 리셋 120분 · 60분 전인데 사용량이 40% 미만일 때(제안 알림)')],
];
/** 설정 › 계정 목록 — 계정마다 상태 점 · 이름 · 서비스 · 상태 글(로그인 필요 · 읽기 실패 · 정상 …) 한 줄. 계정 id·이름·서비스·상태·숨김·게이트웨이 주소가 그대로(acctKey)면 다시 안 그림 */
function renderAcctList(s) {
  const box = $('#acct-list');
  if (!box) return;
  const list = s.accounts || [];
  const key = JSON.stringify(list.map((a) => [a.id, a.name, a.service, a.status, !!a.hidden, a.gatewayUrl || '']));
  if (key === acctKey) return;
  acctKey = key;
  if (!list.length) { box.replaceChildren(el('p', { class: 'set-note', text: T('아직 계정이 없어요. 아래 \'계정 추가\'를 누르세요.') })); return; }
  const stText = (a) => a.errorCode === 'AGY_MISSING' ? T('명령줄 도구 설치 필요') : a.errorCode === 'AGY_NOT_READY' ? T('로그인 필요')
    : a.status === 'auth' ? T('로그인 필요') : a.status === 'error' ? T('읽기 실패') : a.status === 'loading' ? T('읽는 중') : T('정상');
  box.replaceChildren(...list.map((a) => {
    const agy = a.service === 'antigravity';
    return el('div', { class: `acct-row ${a.status || ''}` }, [
      el('span', { class: `dot ${a.status || ''}` }),
      el('span', { class: 'acct-name', text: a.name || T('이름 없음'), title: a.name || '' }),
      el('span', { class: 'acct-svc', text: `${ACCT_SVC[a.service] || a.service || 'Claude'} · ${stText(a)}${a.hidden ? T(' · 숨김') : ''}` }),
      el('span', { class: 'acct-btns' }, [
        a.hidden ? el('button', { class: 'btn ghost small', type: 'button', text: T('표시'), onclick: () => api.hideAccount(a.id, false) }) : null,
        agy && a.errorCode === 'AGY_MISSING'
          ? el('button', { class: 'btn small primary', type: 'button', text: T('설치하기'), onclick: () => agyInstallAsk(a) })
          : agy && a.errorCode === 'AGY_NOT_READY'
            ? el('button', { class: 'btn small primary', type: 'button', text: T('로그인하기'), onclick: () => api.agyLogin(a.id) })
            : el('button', { class: `btn small ${a.status === 'auth' ? 'primary' : 'ghost'}`, type: 'button',
              text: agy ? T('다시 읽기') : a.service === 'openclaw' ? (a.status === 'ok' ? T('다시 연결') : T('연결하기')) : a.status === 'auth' ? T('로그인') : T('다시 로그인'),
              onclick: (e) => (a.service === 'openclaw' && a.status !== 'ok' && !a.fresh ? openclawAddressModal(a.gatewayUrl || '', (url) => api.openclawConnect(a.id, url))
                : a.status === 'auth' ? loginAccount(a, e.currentTarget) : api.login(a.id, false)) }),   // 빈 칸이면 서비스부터(app-menu.js loginAccount)
      ]),
    ]);
  }));
}
