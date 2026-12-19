'use strict';
/**
 * renderer/cards-api.js — 계정 칸의 한 줄 정보와 금액 묶음: 이름·값 줄(kvRow — 다른 묶음도 씀) · 듀엣 크레딧 · 구독 줄 ·
 *   API 사용량 묶음(apiBlock — Claude 콘솔 · OpenAI 플랫폼 · AI 스튜디오, Higgsfield는 무제한 모델 묶음으로 넘김).
 * 실리는 곳: index.html <script> 24개 가운데 6째(앞 cards-higgs.js · 뒤 cards-sessions.js)
 * 전역으로 내놓는 이름(함수): kvRow · duetBlock · subscriptionLine · toggleApiProject · apiBlock
 * 전역으로 내놓는 이름(값): apiPicked
 * 조심할 것: apiBlock 안에서 이름 'api'를 지역 변수로 쓰지 말 것 — 화면 전체의 api(window.board)를 가려 콘솔 로그인 단추가 안 됨(0.3판 버그).
 */

/** 이름·금액 한 줄. extra는 덧글, opt=true면 좁은 칸에서 숨김 */
function kvRow(k, v, extra, { cls = '', opt = false } = {}) {
  return el('div', { class: 'kv' }, [
    el('span', { class: 'k', text: k }), el('span', { class: `v${cls ? ' ' + cls : ''}`, text: v }),
    extra ? el('span', { class: `x${opt ? ' opt' : ''}`, text: extra }) : null,
  ]);
}

/**
 * 듀엣 크레딧 — '추가 API' 덩어리와 같은 크기·꼴. 크레딧이 없는 계정은 그리지 않는다.
 *   줄: 남음 $497.68 / $500 · 씀 $2.32 (리셋 날짜) · 전체 $2 / $3,500 (행사 끝 날짜)
 */
function duetBlock(d) {
  if (!d) return null;
  const usd = (v, cents = true) => `$${Number(v).toLocaleString('en-US', { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 })}`;
  const box = el('section', { class: 'block' }, [el('div', { class: 'block-head' }, [el('span', {}, [T('듀엣 크레딧'), el('span', { class: 'lg', text: T(' (이번 주)') })])])]);
  if (d.remaining === null || d.remaining === undefined) {   // 모양을 못 알아봄
    box.append(el('div', { class: 'block-note muted', text: T('형식을 읽지 못함 · ⋯ › 원본 응답 보기') }));
    return box;
  }
  box.append(kvRow(T('남음'), usd(d.remaining), d.limit ? `/ ${usd(d.limit, false)}` : null));
  if (d.used !== null && d.used !== undefined) box.append(kvRow(T('사용'), usd(d.used), d.resetsAt ? T('{0} 리셋', [fmtDay(d.resetsAt)]) : null, { opt: true }));
  if (d.totalLimit) box.append(kvRow(T('전체'), `${usd(d.totalUsed || 0, false)} / ${usd(d.totalLimit, false)}`, d.endsAt ? T('{0}까지', [fmtDay(d.endsAt)]) : null, { opt: true }));
  // 서버가 주는 상태 이름(used_up 등)을 그대로 띄우지 않고 우리말로 — 모르는 이름은 띄우지 않음(원본 보기에는 남음)
  const DUET_STATE = { used_up: T('이번 주 한도 소진'), exhausted: T('이번 주 한도 소진'), depleted: T('이번 주 한도 소진'),
    expired: T('행사 종료'), ended: T('행사 종료'), paused: T('일시 중지'), unavailable: T('사용 불가') };
  const st = d.state && d.state !== 'available' ? DUET_STATE[String(d.state).toLowerCase()] : null;
  if (st) box.append(el('div', { class: 'block-note muted', text: `${st}${/^(used_up|exhausted|depleted)$/i.test(String(d.state)) && d.resetsAt ? T(' · {0} 리셋', [fmtDay(d.resetsAt)]) : ''}` }));
  box.title = T('안 쓴 금액은 주간 리셋 때 사라져요. 듀엣 작업에만 쓰여요(코워크 · Claude Code 세션 · Fable 제외)');
  return box;
}

/** 구독: "다음 결제 12/14(월) · 3일 뒤" 또는 해지 예약이면 "구독 끝남 12/14(월)" */
function subscriptionLine(sub) {
  if (!sub) return null;
  const when = sub.endsAt || sub.nextChargeAt;
  if (!when) return null;
  const label = sub.endsAt ? T('구독 종료') : T('다음 결제');
  return el('div', { class: `sub-line${sub.endsAt ? ' ending' : ''}`, 'data-reset': String(when) }, [
    el('span', { class: 'k', text: label }), ` ${fmtDay(when)}`,
    el('span', { class: 'sep', text: ' · ' }), el('span', { class: 'rel', text: fmtLeft(when) }),
    el('span', { class: 'rel-short', text: fmtLeftShort(when) }),
  ]);
}
/** 추가 API: 콘솔에서 읽은 금액. 콘솔 로그인 전이면 로그인 단추. API 조직이 없으면 안 그림. */
/** 이 칸에서 줄로 보이게 고른 API 프로젝트 id들(설정 apiProjects) */
const apiPicked = (id) => (state?.settings?.apiProjects?.[id] || []);
/** API 프로젝트 하나를 이 계정의 보일 목록(설정 apiProjects[계정id])에 넣거나 뺌 — 마지막 하나를 빼면 그 계정 키를 지움. 저장 뒤 render(state)로 칸을 다시 그림 */
function toggleApiProject(id, pid) {
  const all = { ...(state?.settings?.apiProjects || {}) };
  const cur = new Set(all[id] || []);
  if (cur.has(pid)) cur.delete(pid); else cur.add(pid);
  if (cur.size) all[id] = [...cur]; else delete all[id];
  saveSettings({ apiProjects: all });
  render(state);
}
/**
 * API 사용량 자리 — 서비스 공통(12-13 13:54): 기본은 전체 한 줄(이번 달), 칸 메뉴 'API 프로젝트 고르기'에서 고른 프로젝트는 그 아래 한 줄씩.
 *   Claude = 콘솔(워크스페이스) · ChatGPT = OpenAI 플랫폼(프로젝트) · Gemini = 구글 AI 스튜디오(프로젝트). 읽는 쪽: extras.js · api-usage.js
 */
function apiBlock(a) {
  if (a.service === 'higgsfield') return higgsCreditBlock(a);   // Higgsfield는 '추가 API' 자리에 '크레딧 사용량'(12-15 13:31)
  // 주의: 이름을 'api'로 하면 화면 전체의 api(window.board)를 가려서 콘솔 로그인 단추가 안 됨(0.3판 버그)
  const info = a.api;
  if (!info || info.state === 'none') return null;
  const other = info.kind === 'openai' || info.kind === 'google' || (a.service && a.service !== 'claude');
  const where = info.kind === 'google' || a.service === 'gemini' ? T('AI 스튜디오') : T('OpenAI 플랫폼');
  const box = el('section', { class: 'block' }, [el('div', { class: 'block-head' }, [el('span', {}, ['API'])])]);   // 이름은 서비스 구분 없이 'API'(12-15 23:56) — 어디 것인지는 풍선말에
  box.title = other ? T('API 사용량 ({0})', [where]) : T('구독과 따로 청구되는 API 금액(콘솔)');
  if (info.state === 'login') {
    box.append(el('div', { class: 'block-note' }, [
      el('span', { text: other ? T('{0}에 로그인하면 보여요', [where]) : T('콘솔에 로그인하면 보여요') }),
      el('button', { class: 'mini-btn', text: other ? T('API 로그인') : T('콘솔 로그인'), onclick: () => api.consoleLogin(a.id) }),
    ]));
    return box;
  }
  if (info.state !== 'ok') {
    box.append(el('div', { class: 'block-note muted', text: T('읽기 실패: {0}', [info.error || '']).slice(0, 60) }));
    return box;
  }
  const picked = apiPicked(a.id);
  const projRows = (fmt) => (info.projects || []).filter((p) => picked.includes(p.id)).map((p) => kvRow(p.name, fmt(p), p.limitText ? T('한도 {0}', [p.limitText]) : null, { cls: 'proj' }));
  if (other) {
    box.append(kvRow(T('이번 달'), info.totalText || '–', (info.projects || []).length > 1 ? T('프로젝트 {0}개', [info.projects.length]) : null, { opt: true }));
    for (const r of projRows((p) => p.monthText)) box.append(r);
    if (info.balanceText) box.append(kvRow(T('크레딧 잔액'), info.balanceText));
    box.title = T('{0} 화면에서 읽음(10분마다){1}', [where, (info.projects || []).length ? T(' · 프로젝트별로 보려면 ⋯ › API 프로젝트 고르기') : '']);
    return box;
  }
  box.append(kvRow(T('이번 달'), money(info.monthCents)));
  for (const r of projRows((p) => money(p.monthCents))) box.append(r);   // 고른 워크스페이스
  if (info.grant && Number.isFinite(info.grant.usedCents)) {
    // 지금 쓰는 크레딧(구독에 딸린 API 크레딧 등)에서 쓴 금액 — 받은 크레딧 − 잔액(12-15 13:37)
    const g = info.grant, over = g.usedCents > g.cents;
    const row = kvRow(T('이번 주기'), money(g.usedCents), `/ ${money(g.cents)}`, { cls: over ? 'neg' : '', opt: false });
    row.title = T('{0} {1} · {2}~{3}\n받은 크레딧 − 남은 잔액으로 계산{4}', [g.name || T('크레딧'), money(g.cents), shortDate(g.start), shortDate(g.end), over ? T(' · 크레딧을 넘겨 씀') : '']);
    box.append(row);
  } else if (info.cycle) {
    box.append(kvRow(T('이번 주기'), info.cycleCents === null ? '–' : money(info.cycleCents),
      `${shortDate(info.cycle.start)}~${shortDate(info.cycle.end)}`, { opt: true }));
  }
  // 최근 사용량 줄(1~4줄, 설정 › 화면) — 허브가 '이번 달' 금액을 3분마다 읽어 그 구간 동안 늘어난 만큼 (src/usage-trend.js)
  //   12-15 01:24 — 콘솔에 묻던 '최근 N' 줄은 늦게 반영돼 뺌
  spansFor(a.id).forEach((m, i) => {
    const r = (state?.trend?.recent || []).find((x) => x.mins === m);
    const g = r?.acc?.[a.id];
    const note = g && g.d > 0 ? T('쓰는 중') : g && !g.full ? T('측정 시간 {0}', [TREND_SPAN(g.covered)]) : null;
    const row = kvRow(T('최근 {0}', [TREND_SPAN(m)]), g ? `+${money(g.d)}` : '–', note, { cls: g && g.d > 0 ? 'live' : '', opt: !(g && g.d > 0) });
    row.title = g && !g.full ? T('허브를 켠 뒤 {0} 동안 늘어난 금액', [TREND_SPAN(g.covered)]) : T('이 기간에 늘어난 이번 달 금액');
    // 줄 이름을 누르면 이 칸만의 구간 고르기(12-15 12:07)
    const k = row.querySelector('.k');
    const pick = el('button', { class: 'k pick', title: T('이 칸의 구간 바꾸기'), onclick: (e) => openRecentMenu(a, i, e.currentTarget) }, [T('최근 '), pickVal(TREND_SPAN(m))]);
    k.replaceWith(pick);
    box.append(row);
  });
  box.append(kvRow(T('크레딧 잔액'), money(info.balanceCents), null, { cls: info.balanceCents < 0 ? 'neg' : '' }));
  box.title = info.costError ? T('이번 주기 금액을 못 읽음: {0}', [info.costError]) : T('콘솔 비용은 시간 단위로 늦게 반영돼요');
  return box;
}
