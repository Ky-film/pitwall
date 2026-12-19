'use strict';
/**
 * renderer/settings-tools.js — 설정 판의 도구 묶음: 환경 점검(일반 › 고급) · AI 연결(MCP) 탭 · 잠깐 뜨는 안내 글(flashMsg) ·
 *   세션 이름 초기화 확인 · 처음 안내(renderOnboard · initOnboard).
 * 실리는 곳: index.html <script> 24개 가운데 20째(앞 settings-init.js · 뒤 app.js)
 * 전역으로 내놓는 이름(함수): renderEnvCheck · initEnvCheck · mcpPicked · renderMcp · renderMcpSteps · renderMcpReg · initMcp · flashMsg · confirmResetNames · renderOnboard
 *   initOnboard
 * 전역으로 내놓는 이름(값): envLast · ENV_STATUS · mcpInfoNow · onboardClosed
 * 조심할 것: // 안전: MCP 연결 글(토큰)은 화면으로 오지 않는다 — '연결 방법 복사'는 main이 바로 클립보드에 넣는다(api.mcpCopy).
 */

// ─────────────────────────────────────────────────────────────
// 환경 점검(설정 › 일반 › 고급) — 12-16 09:29~09:36
//   '점검'을 누를 때만 main이 이 컴퓨터의 명령 · 폴더 · 연결을 확인해(src/env-check.js, 15초 안) 줄 목록을 준다. 켤 때 자동으로 돌지 않는다.
//   결과의 비밀 값은 main이 가려서 준다(홈 폴더 → ~, 게이트웨이 주소 → localhost · 원격). 여기서는 표로 보이고, 글로 복사하고, 의견 창에 붙인다.
// ─────────────────────────────────────────────────────────────
let envLast = null;   // 마지막 점검 결과 — '의견에 붙이기'가 brief(짧은 글)를 씀
const ENV_STATUS = { ok: T('정상'), none: T('없음'), fail: T('실패'), info: T('정보') };
/** 결과 표 — 묶음 머리 줄 아래 [상태] [항목] [어디서 찾았는지 · 왜 안 되는지]. 덧줄(PATH 폴더 목록)은 줄의 풍선말과 복사한 글에 */
function renderEnvCheck(r) {
  envLast = r;
  const rows = r?.rows || [], kids = [];
  let group = '';
  for (const x of rows) {
    if (x.group !== group) { group = x.group; kids.push(el('div', { class: 'env-group', role: 'row' }, [el('span', { role: 'columnheader', text: group })])); }
    kids.push(el('div', { class: `env-row ${x.status}`, role: 'row', title: (x.detail || []).join('\n') || null }, [
      el('span', { class: 'env-st', role: 'cell', text: ENV_STATUS[x.status] || x.status }),
      el('span', { class: 'env-name', role: 'cell', text: x.name }),
      el('span', { class: 'env-what', role: 'cell' }, [x.where ? el('span', { class: 'env-where', text: x.where }) : null, x.why ? el('span', { class: 'env-why', text: x.why }) : null]),
    ]));
  }
  $('#env-table').replaceChildren(...kids);
  $('#env-result').hidden = !rows.length;
  const count = (k) => rows.filter((x) => x.status === k).length;
  $('#env-sum').textContent = r?.error || !rows.length ? (r?.error || T('점검을 끝내지 못했어요')) : T('정상 {0} · 없음 {1} · 실패 {2} · {3} 점검', [count('ok'), count('none'), count('fail'), hhmm(r.at)]);
  scheduleFitWindow?.();
}
/** 설정 › 환경 점검 단추 연결 — 누르면 api.envCheck()(main이 최대 15초)로 점검해 결과를 그림 · 복사(api.envCopy) · 의견에 붙이기 단추도 묶음. 옛 preload에 envCheck가 없으면 단추를 막음 */
function initEnvCheck() {
  const run = $('#env-run');
  if (!run) return;
  if (typeof api.envCheck !== 'function') { run.disabled = true; return; }   // 옛 preload · 미리보기(test/preview-preload.js)
  run.addEventListener('click', async () => {
    run.disabled = true;
    $('#env-sum').textContent = T('점검 중… 최대 15초');
    try { renderEnvCheck(await api.envCheck()); } catch { $('#env-sum').textContent = T('점검을 끝내지 못했어요'); }
    run.disabled = false;
    run.textContent = T('다시 점검');
  });
  // 복사: main이 가진 결과 글을 바로 클립보드에(api.envCopy)
  $('#env-copy').addEventListener('click', async () => flashMsg('#env-msg', (await api.envCopy?.().catch(() => false)) ? T('복사했어요') : T('복사하지 못했어요')));
  // 의견에 붙이기: 의견 창을 열고 결과 글을 본문 끝에 넣음(app-modal.js openFeedback) — 보내기는 사용자가 누름
  $('#env-feedback').addEventListener('click', () => { if (envLast?.brief) openFeedback(envLast.brief); });
}

// ─────────────────────────────────────────────────────────────
// AI 연결(MCP) 탭 — 12-16. 상태는 설정(state.settings)이 아니라 main의 mcp:info에서 받는다(포트 · 오류 · 앱 목록).
//   토큰이 든 연결 글은 화면으로 오지 않는다: '연결 방법 복사'는 main이 바로 클립보드에 넣고(api.mcpCopy),
//   화면에는 붙여 넣을 자리(where)와 차례(steps)만 온다(api.mcpConnect).
// ─────────────────────────────────────────────────────────────
let mcpInfoNow = null;

/** 고른 앱 — 이 컴퓨터에만 기억 */
function mcpPicked() {
  let v = null; try { v = localStorage.getItem('mcpClient'); } catch {}
  const list = mcpInfoNow?.clients || [];
  return list.some((c) => c.id === v) ? v : (list[0]?.id || '');
}

/** 상태 글 · 스위치 · 앱 목록을 info대로 */
function renderMcp(info) {
  if (!info) return;
  mcpInfoNow = info;
  const box = $('#mcp-box'); if (!box) return;
  $('#set-mcp-on').checked = !!info.on;
  $('#set-mcp-titles').checked = info.titles !== false;
  box.classList.toggle('mcp-live', !!info.on);
  const st = $('#mcp-status');
  st.classList.toggle('need', !!(info.on && info.error));
  st.textContent = !info.on ? T('꺼져 있어요')
    : info.error ? T('MCP 연결을 켜지 못했어요 — {0}', [info.error])
      : info.running ? T('연결 대기 중 · 127.0.0.1:{0}', [info.port]) : T('준비 중…');
  const sel = $('#mcp-client');
  const want = (info.clients || []).map((c) => c.id).join('|');
  if (sel.dataset.sig !== want) {   // 앱 목록이 바뀔 때만 다시 지음(고른 값이 풀리지 않게)
    sel.dataset.sig = want;
    sel.replaceChildren(...(info.clients || []).map((c) => el('option', { value: c.id, text: T(c.label) })));
  }
  sel.value = mcpPicked();
  renderMcpSteps();
}

/** 고른 앱의 붙여 넣을 자리 · 차례 */
async function renderMcpSteps() {
  const id = $('#mcp-client').value;
  const c = (mcpInfoNow?.clients || []).find((x) => x.id === id);
  const note = $('#mcp-note');
  note.hidden = !c?.note; note.textContent = c?.note || '';
  const can = !!(mcpInfoNow?.running && c && c.via !== 'none');
  $('#mcp-copy').disabled = !can;
  $('#mcp-reg').hidden = c?.via === 'none';   // 웹 · 폰 앱은 넣을 곳이 없음
  $('#mcp-reg').disabled = !can;
  const how = mcpInfoNow?.running ? await api.mcpConnect(id) : null;
  if ($('#mcp-client').value !== id) return;   // 기다리는 사이 다른 앱을 골랐으면 버림
  const wh = $('#mcp-where');
  wh.hidden = !how?.where; wh.textContent = how?.where ? T('붙여 넣을 곳 · {0}', [how.where]) : '';
  $('#mcp-steps').replaceChildren(...(how?.steps || []).map((t) => el('li', { text: t })));
  renderMcpReg(id);
}

/** 고른 앱에 지금 등록돼 있나 — '바로 등록' 아래 한 줄(12-18). 모르면(명령으로 넣는 앱 일부) 줄을 숨김 */
async function renderMcpReg(id, res) {
  const line = $('#mcp-reg-st');
  if (!api.mcpRegStatus) { line.hidden = true; $('#mcp-reg').hidden = true; return; }   // 옛 preload
  const st = await api.mcpRegStatus(id).catch(() => null);
  if ($('#mcp-client').value !== id) return;
  $('#mcp-pick').hidden = !(st?.can && (st.found === false || st.custom || res?.found === false));
  if (!st?.can) { line.hidden = true; return; }
  const where = (res?.files?.length ? res.files : st.where || []);
  const txt = res && !res.ok ? res.msg
    : st.registered === true ? T('등록돼 있어요{0}{1}', [where.length ? ` · ${where.join(' · ')}` : '', res?.next ? ` — ${res.next}` : ''])
      : res?.ok ? T('등록했어요 — {0}', [res.next])
        : st.registered === false ? (st.found === false ? T('이 컴퓨터에서 찾지 못했어요 — 다른 곳에 설치했으면 직접 골라 주세요') : T('아직 등록되지 않았어요')) : '';
  const extra = st.custom ? T(' (직접 고른 자리 · {0})', [st.custom]) : '';
  line.hidden = !txt; line.textContent = txt + (txt ? extra : '');
  line.classList.toggle('need', !!(res && !res.ok));
}

/**
 * 설정 › AI 연결(MCP) 갈래 연결 — 켜기 · 제목 내보내기 스위치(api.mcpSet) · 앱 고르기 · 연결 방법 복사(mcpCopy) · 토큰 새로 만들기(확인 창 뒤 mcpRotate). main이 알려 주는 상태(onMcp)로 다시 그림 · 옛
 *   preload면 아무것도 안 함
 */
function initMcp() {
  if (!api.mcpInfo) return;   // 옛 preload
  api.mcpInfo().then(renderMcp).catch(() => {});
  api.onMcp?.(renderMcp);
  $('#set-mcp-on').addEventListener('change', async (e) => renderMcp(await api.mcpSet({ on: e.target.checked })));
  $('#set-mcp-titles').addEventListener('change', async (e) => renderMcp(await api.mcpSet({ titles: e.target.checked })));
  $('#mcp-client').addEventListener('change', (e) => { try { localStorage.setItem('mcpClient', e.target.value); } catch {} renderMcpSteps(); });
  $('#mcp-reg').addEventListener('click', async (e) => {
    const id = $('#mcp-client').value, b = e.currentTarget;
    b.disabled = true;
    const r = await api.mcpRegister(id).catch(() => ({ ok: false, msg: T('등록하지 못했어요') }));
    b.disabled = false;
    flashMsg('#mcp-msg', r.ok ? T('등록했어요') : T('등록하지 못했어요'));
    renderMcpReg(id, r);
  });
  $('#mcp-pick').addEventListener('click', async (e) => {
    const id = $('#mcp-client').value, b = e.currentTarget;
    b.disabled = true;
    const r = await api.mcpPick(id).catch(() => ({ ok: false, msg: T('고르지 못했어요') }));
    b.disabled = false;
    if (r.canceled) return;
    flashMsg('#mcp-msg', r.ok ? T('등록했어요') : T('등록하지 못했어요'));
    renderMcpReg(id, r);
  });
  $('#mcp-copy').addEventListener('click', async () => {
    const ok = await api.mcpCopy($('#mcp-client').value);
    flashMsg('#mcp-msg', ok ? T('복사했어요. 아래 순서대로 붙여 넣으세요') : T('복사하지 못했어요'));
  });
  $('#mcp-rotate').addEventListener('click', () => {
    openModal(T('연결 토큰 새로 만들기'),
      T('\'바로 등록\'한 앱은 새 토큰으로 다시 넣어요. 손으로 붙여 넣은 앱은 연결 방법을 다시 복사해 붙여 넣어야 해요.\nClaude 데스크톱은 그대로 연결돼요.'),
      [el('button', { text: T('취소'), onclick: closeModal }),
        el('button', { text: T('새로 만들기'), class: 'danger', onclick: async () => {
          closeModal();
          const i = await api.mcpRotate();
          renderMcp(i);
          flashMsg('#mcp-msg', i?.redone?.length ? T('새 토큰을 만들고 다시 넣었어요 — {0}', [i.redone.join(' · ')]) : T('새 토큰을 만들었어요. 손으로 붙인 앱은 다시 붙여 넣으세요'));
        } })]);
  });
}

/** 잠깐 보였다 사라지는 안내 글 */
function flashMsg(sel, text) {
  const n = $(sel);
  n.textContent = text;
  n.classList.add('show');
  clearTimeout(n._t);
  n._t = setTimeout(() => n.classList.remove('show'), 4000);
}

/** '세션 이름 초기화' — 확인 창을 거쳐서 */
function confirmResetNames() {
  openModal(T('세션 이름을 모두 초기화할까요?'),
    T('이 허브에서 바꾼 세션 이름이 모두 원래 제목으로 돌아가요. 플랫폼의 대화 제목과 내용은 바뀌지 않아요.'),
    [
      el('button', { text: T('취소'), onclick: closeModal }),
      el('button', {
        text: T('초기화'), class: 'primary', onclick: async () => {
          closeModal();
          const n = await api.resetAllSessionNames();
          flashMsg('#reset-msg', n ? T('{0}개를 초기화했어요', [n]) : T('초기화할 이름이 없어요'));
        },
      }),
    ]);
}

// ─────────────────────────────────────────────────────────────
// 처음 안내 (settings.onboarded 가 아니면) — 판 위에 가볍게 한 장
// ─────────────────────────────────────────────────────────────
let onboardClosed = false;
/** 처음 안내(#onboard)를 보일지 정함 — 설정 onboarded가 없고 이번 실행에서 닫지 않았을 때만 보임. 제목에 앱 이름을 넣음 */
function renderOnboard(s) {
  const show = !onboardClosed && s.settings && !s.settings.onboarded;
  $('#onboard').hidden = !show;
  const name = s.appName || 'PitwAll';
  $('#onboard-title').textContent = T('{0} 시작하기', [name]);
}
/** 처음 안내의 닫기 · 확인(→ 닫으며 onboarded 저장) · 계정 추가 · 설정 열기 단추 연결 — 닫을 때 160ms 서서히 사라짐(동작 줄이기면 바로), 끝나면 updateGrid */
function initOnboard() {
  const close = () => {
    onboardClosed = true;
    const box = $('#onboard');
    const done = () => { box.hidden = true; updateGrid(false); };
    if (reduceMotion.matches) done();
    else box.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-4px)' }], { duration: 160, easing: 'ease-in' }).onfinish = done;
    saveSettings({ onboarded: true });
  };
  $('#onboard-close').addEventListener('click', close);
  $('#onboard-ok').addEventListener('click', close);
  $('#onboard-add').addEventListener('click', (e) => (typeof openAddMenu === 'function' ? openAddMenu(e.currentTarget) : api.addAccount()));
  $('#onboard-settings').addEventListener('click', () => toggleSettings(true));
}
