'use strict';
/**
 * renderer/sidelist.js — 옆 칸(방)이 열려 있을 때의 허브: 계정을 가로로 긴 줄로 나열한다.
 *
 *   ▣ 언제: 펴져 있는 방이 하나라도 있고 허브 칸이 접혀 있지 않을 때(panes.js sideMode). 그때 #board(칸 격자)는 숨기고 #side-list를 보임.
 *       방을 다 닫거나 모두 접으면 다시 칸 격자.
 *   ▣ 줄 하나 = 계정 하나, 두 층:
 *       윗줄  [상태 점 · 이름 · 서비스 · 요금제] ……… [작업 중 n] [펼침 표시]
 *       아랫줄 값 — '이름 값'을 왼쪽부터 나란히(막대 없음). 색은 60%를 넘은 값에만, 0%는 흐리게, 한도가 없는 값은 뺌
 *         (12-16 02:07 — 전에는 칸마다 값 색 + 얇은 막대)
 *       Higgsfield는 남은 · 기간 사용 · 생성이고, 그 아래 한 줄로 최근 사용량(첫 구간), 그 아래 바로가기 버튼(누르면 바로 옆에 열림).
 *       기간('1일')과 최근 사용량의 구간('15분')은 밑줄이 있고 누르면 고른다 — 칸 화면 · 설정과 같은 값(12-16 09:40, cards.js pickVal).
 *   ▣ 차례: 가장 최근에 세션을 연 계정이 맨 위(noteOpened — panes-rooms.js openRoomFromHub가 부름), 나머지는 원래 차례.
 *   ▣ 펼침: 맨 위(가장 최근에 연) 계정만 세션 목록이 펴져 있고 나머지는 접힘. 줄을 누르면 그 계정을 펴고 접음(sideOpen).
 *   ▣ 세션 목록은 칸 격자와 같은 것(cards-sessions.js sessionsBlock · cards-higgs.js higgsGensBlock)이라 줄 누르기 · 이동 메뉴 · 더보기가 그대로 돎.
 *
 * 실리는 곳: index.html <script> 24개 가운데 8째(앞 cards-sessions.js · 뒤 layout.js)
 * 전역으로 내놓는 이름(함수): noteOpened · sideMeters · sideMeterEl · sidePick · openSideRecentMenu · sideHiggsRecent · sideHiggsLinks · sideRow · renderSideList
 * 전역으로 내놓는 이름(값): sideRecent · sideOpen
 * 조심할 것: 세션 목록 · Higgsfield 묶음은 칸 격자의 함수(cards-sessions.js · cards-higgs.js)를 그대로 쓴다 — 그쪽 인자를 바꾸면 여기도.
 */

let sideRecent = [];              // 최근에 세션을 연 계정 id(앞이 최신) — 앱을 켜 둔 동안만
const sideOpen = new Map();       // 계정 id → 사용자가 바꾼 펼침(true·false). 없으면 '맨 위 계정만 펼침'

/** 그 계정의 세션을 열었음 — 맨 위로 올리고, 손으로 바꾼 펼침은 처음으로 */
function noteOpened(accountId) {
  if (!accountId) return;
  sideRecent = [accountId, ...sideRecent.filter((x) => x !== accountId)].slice(0, 30);
  sideOpen.clear();
  if (document.body.classList.contains('side-list')) renderSideList();
}

/** 줄의 그래프 자리에 놓을 값들 — [{ label, text, p(0~100 · 막대 없으면 null), tip, pick? }]
 *    pick = { val, rest, open(anchor) }: 이름표 안의 바꿀 수 있는 값(val에만 밑줄) — 누르면 open으로 고르는 메뉴를 엶 */
function sideMeters(a) {
  const pct = (c) => (c && c.state === 'ok' ? Math.round(c.percent) : c && c.state === 'idle' ? 0 : null);
  const cell = (label, c, who) => {
    const p = pct(c);
    const left = c && c.state === 'ok' && c.resetsAt ? leftReset(c.resetsAt) : '';   // '곧 리셋 리셋'이 되지 않게(util.js leftReset)
    return { label, p, none: !!(c && c.state === 'none'), text: p == null ? '–' : `${p}%`, tip: `${who ? `${who} · ` : ''}${label} ${p == null ? T('정보 없음') : `${p}%`}${left ? ` · ${left}` : ''}` };
  };
  const u = a.usage || {};
  if (a.service === 'higgsfield') {
    const s0 = u.session || {};
    const sum = Array.isArray(u.ledger) ? higgsSum(u.ledger, higgsDaysOf(a.id) * 1440) : null;
    const dN = sum ? higgsDaysOf(a.id) : 7, pko = dN === 30 ? T('한 달') : T('{0}일', [dN]);
    const num = (v) => (Number.isFinite(v) ? String(v) : '–');
    return [
      { label: T('남음'), p: null, low: s0.total > 0 && s0.left / s0.total <= 0.1, text: num(s0.left), tip: T('남은 월간 크레딧 {0} / {1}', [num(s0.left), num(s0.total)]) },
      // 기간은 사용 내역이 있을 때만 바꿀 수 있음(칸 화면의 동그라미와 같은 조건 — cards.js column)
      { label: T('{0} 사용', [pko]), p: null, text: num(sum ? sum.credits : u.week?.credits), tip: T('최근 {0} 동안 쓴 크레딧{1}', [pko, sum ? T('\n기간을 누르면 바꿔요') : '']),
        pick: sum ? { val: pko, rest: T(' 사용'), open: (anchor) => openHiggsDaysMenu(a, anchor) } : null },
      { label: T('생성'), p: null, text: T('{0}개', [num(sum ? sum.gens : u.week?.gens)]), tip: T('최근 {0} 동안 만든 수', [pko]) },
    ];
  }
  if (a.service === 'openclaw') {
    const c = u.costs || {};
    const usd = (x) => (x && Number.isFinite(x.cost) ? `$${x.cost >= 10 ? Math.round(x.cost) : x.cost.toFixed(1)}` : '–');
    return [[T('오늘'), c.today], [T('7일'), c.week], [T('30일'), c.month]].map(([label, x]) => ({ label, p: null, text: usd(x), tip: T('{0} 비용 {1}', [label, x?.costText || T('정보 없음')]) }));
  }
  if (a.service === 'antigravity' && u.groups?.length) {
    const [g1, g2] = u.groups;
    const pick = g2 ? ((g2.session?.percent || 0) > (g2.weekly?.percent || 0) ? g2.session : g2.weekly) : null;
    return [cell(T('5시간'), g1.session, g1.name), cell(T('주간'), g1.weekly, g1.name), ...(g2 ? [cell(g2.name, pick)] : [])];
  }
  if (a.service && a.service !== 'claude') {
    return [cell(u.session?.label || SERVICE_METERS[a.service]?.session || T('5시간'), u.session), cell(u.weekly?.label || SERVICE_METERS[a.service]?.weekly || T('주간'), u.weekly)]
      .filter((m, i) => !(i === 0 && u.session?.state === 'none'));
  }
  return [partOff(a.id, 's5') ? null : cell(T('5시간'), u.session), partOff(a.id, 'wk') ? null : cell(T('주간'), u.weekly), partOff(a.id, 'fb') ? null : cell('Fable', u.fable)].filter(Boolean);
}

/** 값 하나: '이름 값'. 색은 많이 쓴 값(60% 넘음 — 단계 lv3 · lv4)과 얼마 안 남은 크레딧에만, 0%는 흐리게 */
function sideMeterEl(m) {
  const lv = m.p == null ? '' : level(m.p);
  const cls = m.low ? ' lv4' : lv === 'lv3' || lv === 'lv4' ? ` ${lv}` : m.p === 0 ? ' zero' : '';
  const label = m.pick ? sidePick([pickVal(m.pick.val), m.pick.rest], m.pick.open) : el('span', { class: 'sl-ml', text: m.label });
  return el('span', { class: 'sl-m', title: m.tip || '' }, [label, el('b', { class: `sl-mv${cls}`, text: m.text })]);
}
/** 이름표 꼴의 고르기 버튼(값에만 밑줄) — 줄 머리를 누르면 접히는 것과 따로(sideRow의 toggle이 button은 건너뜀) */
function sidePick(children, open) {
  const b = el('button', { class: 'sl-ml pick', type: 'button' }, children);
  b.addEventListener('click', (e) => { e.stopPropagation(); open(b); });
  return b;
}
/**
 * 최근 사용량의 첫 구간 바꾸기 — whats: ['g'] 생성 개수 줄 · ['c'] 사용 크레딧 줄 · ['g', 'c'] 둘이 같은 구간이라 한 글로 보일 때(함께 바꿈).
 *   줄 목록에는 가장 짧은 구간 하나만 보이므로, 그 줄의 다음 구간보다 짧은 값만 고를 수 있다(고른 값이 계속 첫 구간이게).
 *   줄 더하기 · 빼기는 칸 화면의 '최근 사용량'과 설정 › 서비스 › Higgsfield에서.
 */
function openSideRecentMenu(a, whats, anchor) {
  const lists = whats.map((w) => higgsRecentOf(a.id, w));
  const cur = lists[0][0];
  const blocked = (m) => lists.some((l) => l.slice(1).some((x) => x <= m));
  const set = (m) => { closeMenu(); saveAcctOpt(a.id, Object.assign({}, ...whats.map((w, i) => higgsRecentPatch(w, [m, ...lists[i].slice(1)])))); };
  showMenu(anchor, [
    el('div', { class: 'menu-head', text: T('{0} — 최근 사용량 구간', [a.name]) }),
    el('div', { class: 'menu-grid three' }, HIGGS_RECENT.map((m) => el('button', {
      class: m === cur ? 'checked' : '', disabled: m !== cur && blocked(m), text: higgsSpanText(m), onclick: () => set(m),
    }))),
    el('div', { class: 'menu-note', text: T('줄 더하기 · 빼기는 설정 › 플랫폼 › Higgsfield에서 하세요.') }),
  ]);
}

/** Higgsfield 최근 사용량(첫 구간) 한 줄 — '최근 15분   생성 0개 · 사용 0 크레딧' */
function sideHiggsRecent(a) {
  if (!Array.isArray(a.usage?.ledger) || partOff(a.id, 'recent')) return null;
  const g = higgsRecentOf(a.id, 'g')[0], c = higgsRecentOf(a.id, 'c')[0];
  const rg = higgsSum(a.usage.ledger, g), rc = higgsSum(a.usage.ledger, c);
  const same = g === c;
  // 구간 글을 누르면 고르기 — 둘이 같으면 '최근 15분' 한 글로 둘을 함께, 다르면 줄마다 따로
  const name = (what, m, word) => (same ? el('span', { class: 'sl-ml', text: word }) : sidePick([pickVal(higgsSpanText(m)), ` ${word}`], (anchor) => openSideRecentMenu(a, [what], anchor)));
  return el('div', { class: 'sl-recent', title: T('최근 사용량 — {0} 동안 생성 {1}개 · {2} 동안 사용 {3} 크레딧\n구간을 누르면 바꿔요', [higgsSpanText(g), rg.gens, higgsSpanText(c), rc.credits]) }, [
    same ? sidePick([T('최근 '), pickVal(higgsSpanText(g))], (anchor) => openSideRecentMenu(a, ['g', 'c'], anchor)) : el('span', { class: 'sl-ml', text: T('최근') }),
    el('span', { class: 'sl-m' }, [name('g', g, T('생성')), el('b', { class: `sl-mv${rg.gens ? '' : ' zero'}`, text: T('{0}개', [rg.gens]) })]),
    el('span', { class: 'sl-m' }, [name('c', c, T('사용')), el('b', { class: `sl-mv${rc.credits ? '' : ' zero'}`, text: String(rc.credits) })]),
  ]);
}

/**
 * Higgsfield 바로가기(칸 격자의 '바로가기'와 같은 목록 — 설정 higgsLinks) — 줄 목록에서는 누르면 고르지 않고 바로 옆 칸에 엶
 *   이미 옆에 방이 열려 있는 화면이라 열 곳을 물을 까닭이 없음. 같은 화면이 이미 열려 있거나 접혀 있으면 그것을 보여 줌(panes-rooms.js openRoomFromHub).
 */
function sideHiggsLinks(a) {
  if (partOff(a.id, 'links')) return null;
  const items = higgsLinksOf().map(higgsLinkInfo).filter(Boolean);
  if (!items.length) return null;
  return el('div', { class: 'sl-links', role: 'group', 'aria-label': T('바로가기') }, items.map((info) => el('button', {
    class: 'hg-link', type: 'button', text: info.text, title: T('{0} — 옆에 나눠서 열기', [info.tip || info.text]),
    onclick: (e) => { e.stopPropagation(); openRoomFromHub(a.id, info.sess, 'side'); },
  })));
}

/** 계정 한 줄(+ 펼쳤으면 세션 목록) */
function sideRow(a, open) {
  const sessions = a.sessions || [];
  const running = sessions.filter((x) => x.state === 'running').length, unread = sessions.filter((x) => x.state === 'unread').length;
  const svc = a.service || 'claude';
  const meters = a.status === 'auth' || a.status === 'error' || !a.usage ? [] : sideMeters(a).filter((m) => !m.none && m.text !== '–');   // 한도가 없거나('없음') 아직 못 읽은 값('–')은 줄에서 뺌
  const note = a.status === 'auth' ? T('로그인 필요') : a.status === 'error' ? T('읽기 실패') : !a.usage ? T('읽는 중') : '';
  const mrow = meters.length ? el('div', { class: 'sl-meters' }, meters.map(sideMeterEl)) : null;
  const head = el('div', { class: 'sl-head', role: 'button', tabindex: '0', 'aria-expanded': String(open), title: open ? T('세션 목록 접기') : T('세션 목록 펴기') }, [
    el('div', { class: 'sl-top' }, [
      el('span', { class: `dot ${a.status}`, title: statusText(a) }),
      el('span', { class: 'sl-name', text: a.name, title: a.name }),
      el('span', { class: `svc svc-${svc}`, text: SERVICE_LABEL[svc] || svc }),
      a.plan ? el('span', { class: 'sl-plan', text: T(a.planLabel || '') || a.plan, title: T('요금제 {0}', [T(a.planLabel || '') || a.plan]) }) : null,
      note ? el('span', { class: 'sl-note', text: note }) : null,
      running ? el('span', { class: 'badge sl-run', title: T('작업 중 {0}', [running]) }, [spinner(T('작업 중')), el('span', { text: String(running) })])
        : unread ? el('span', { class: 'badge unread sl-run', text: T('답 {0}', [unread]), title: T('새 답변 {0}', [unread]) })
        : null,
      el('span', { class: 'sl-chev', 'aria-hidden': 'true' }),
    ]),
    mrow,
    a.service === 'higgsfield' && meters.length ? sideHiggsRecent(a) : null,
    a.service === 'higgsfield' && a.status !== 'auth' ? sideHiggsLinks(a) : null,
  ]);
  const toggle = (e) => { if (e.target.closest('button, a, input')) return; sideOpen.set(a.id, !open); renderSideList(); };
  head.addEventListener('click', toggle);
  head.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(e); } });
  const row = el('section', { class: `sl-row${open ? ' open' : ''}`, 'data-id': a.id }, [head]);
  if (open) {
    let body = null;
    if (a.status === 'auth') body = el('div', { class: 'sl-empty' }, [
      el('span', { text: T('로그인이 필요해요') }),
      el('button', { class: 'btn small', text: T('로그인'), onclick: (e) => loginAccount(a, e.currentTarget) }),
    ]);
    else if (a.service === 'higgsfield' && a.sessions) body = higgsGensBlock(a);
    else if (a.sessions) body = sessionsBlock(a.sessions, a.id);
    else body = el('div', { class: 'sl-empty', text: a.usage ? T('이 플랫폼은 세션 목록이 없어요.') : T('읽는 중') });
    row.append(el('div', { class: 'sl-body' }, [body]));
  }
  return row;
}

/** 다시 그리기 — 옆 칸 모드일 때만(panes.js가 body.side-list를 켬) */
function renderSideList() {
  const host = $('#side-list');
  if (!host) return;
  const on = document.body.classList.contains('side-list');
  host.hidden = !on;
  if (!on || !state) { if (!on) host.replaceChildren(); return; }
  // 이 목록 안에서 세션 이름을 고치는 중이면 다시 그리지 않음(입력 칸이 지워져 쓰던 글이 사라짐) — 다 고치면 app.js flushPending이 다시 그림
  //   상태가 새로 올 때는 app.js render가 이미 미루지만, 여기는 방 제목이 바뀔 때 · 세션을 열 때(panes.js · noteOpened)도 바로 불림
  if (editingId && host.querySelector('.editing input')) { pendingRender = true; return; }
  const accs = (state.accounts || []).filter((a) => !a.hidden);
  // 최근에 연 계정이 위로, 나머지는 원래 차례
  const rank = (a) => { const i = sideRecent.indexOf(a.id); return i < 0 ? 1000 : i; };
  const sorted = accs.map((a, i) => [a, i]).sort((x, y) => rank(x[0]) - rank(y[0]) || x[1] - y[1]).map((x) => x[0]);
  const topId = sideRecent.find((id) => sorted.some((a) => a.id === id)) || null;
  const scroll = $('#hub-scroll'), keep = scroll ? scroll.scrollTop : 0;
  host.replaceChildren(...(sorted.length ? sorted.map((a) => sideRow(a, sideOpen.has(a.id) ? sideOpen.get(a.id) : a.id === topId)) : [el('div', { class: 'sl-empty', text: T('표시할 계정이 없어요') })]));
  // 세션 목록: 설정한 줄 수까지만 보이고 나머지는 더보기(layout.js fitList — 칸 격자와 같은 규칙)
  for (const l of host.querySelectorAll('.sess-list')) fitList(l);
  if (scroll) scroll.scrollTop = keep;
}
