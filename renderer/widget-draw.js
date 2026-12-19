'use strict';
/**
 * renderer/widget-draw.js — 위젯의 면 모양 셋 그리기: 목록(drawList · 목록 묶음 재기) · 작은 띠(drawStrip · fitStrip) ·
 *   가장 급한 하나(drawFocus). 끝에 면(panel = #wg)과 모양 표(WIDGET_STYLES)를 둔다. 그리는 때는 widget-live.js render.
 * 실리는 곳: widget.html <script> 14개 가운데 11째(앞 widget.js · 뒤 widget-live.js)
 * 전역으로 내놓는 이름(함수): listRow · drawList · measureList · stripSeg · drawStrip · fitStrip · drawFocus
 * 전역으로 내놓는 이름(값): listFit · listFitKey · listRowsH · listGroups · homeProg · listRowsSet · listKey · abbr · stripW · panel · WIDGET_STYLES
 * 조심할 것: WIDGET_STYLES는 실릴 때 drawList · drawStrip · drawFocus를 바로 읽으므로 이 셋은 이 파일(또는 앞 파일)에 둘 것.
 *   panel은 뒤 파일들이 모두 쓰는 면 — 여기서 한 번만 찾는다.
 */

// ─────────────────────────────────────────────────────────────
// 모양 1: list 목록
// ─────────────────────────────────────────────────────────────
function listRow(a, view) {
  const row = el('div', { class: `l-row${a.error ? ' dim' : ''}`, title: tipOf(a), 'data-acc': a.id });   // 누르면 그 계정의 세션 화면으로
  const r1 = el('div', { class: 'l-r1' }, [dotEl(a), el('span', { class: 'l-name w-ell', text: a.name }), a.id === view.urgentId && view.accounts.length > 1 ? starEl() : null]);
  row.append(r1);
  if (a.login) { r1.append(el('span', { class: 'l-login', text: T('로그인') })); return row; }
  // OpenClaw: 오늘 비용을 크게, 아래 줄에 7일·30일 (막대 없음 — 한도가 없음)
  if (a.costs) {
    r1.append(el('span', { class: 'l-which', text: T('오늘') }), moneyEl(a.costs.today));
    row.append(el('div', { class: 'l-r3' }, [el('span', { class: 'l-right w-ell', text: T('7일 {0} · 30일 {1}', [usd(a.costs.week), usd(a.costs.month)]) })]));
    return row;
  }
  if (!a.main) { r1.append(el('span', { class: 'l-which', text: a.loading ? T('읽는 중…') : T('정보 없음') })); return row; }

  if (a.main.key === 'wk') r1.append(el('span', { class: 'l-which', text: T('주간') }));   // 5시간 한도가 없어 주간을 크게
  r1.append(pctEl(a.main.p));
  row.append(el('div', { class: 'l-bars' }, [
    barEl(a.main.p, 'thick'),
    a.other ? barEl(a.other.p, 'thin') : null,
  ]));

  // "작업 중 n ◌ … 1시간 41분 뒤 · 주간 58%"
  let right;
  if (a.main.key === '5h') {
    const when = a.main.resetsAt ? fmtLeft(a.main.resetsAt) : a.main.idle ? T('5시간 한도 시작 전') : '';
    right = [when, a.other ? T('주간 {0}%', [a.other.p]) : ''].filter(Boolean).join(' · ');
  } else {
    right = a.main.resetsAt ? (soon(a.main.resetsAt) ? T('주간 곧 리셋') : T('주간 리셋 {0}', [fmtLeft(a.main.resetsAt)])) : T('5시간 한도 없음');
  }
  if (a.error) right = T('읽기 실패 · {0}', [right]);
  row.append(el('div', { class: 'l-r3' }, [
    a.running ? runEl(a.running) : null,
    el('span', { class: 'l-right w-ell', text: right }),
  ]));
  return row;
}

/**
 * 목록 묶음 (12-12 04:04) — 계정이 많아 면이 작업 영역 세로 60%(확대 85%)를 넘으면
 *   listFit 줄씩 묶어 채널이 몇 초마다 넘김(ch.sub). 묶음 칸 높이는 첫 묶음 높이로 고정(창이 흔들리지 않게).
 */
let listFit = Infinity, listFitKey = '', listRowsH = 0;
const listGroups = (n) => (Number.isFinite(listFit) ? Math.max(1, Math.ceil(n / listFit)) : 1);
/**
 * '목록' 모양 위젯의 한 화면 노드들 — home 화면이면 계정 사용량 줄(listFit줄씩 쪽을 나눠 ch.sub쪽) + 진행 막대 + 아래 줄, 다른 화면은 channelNodes. 보일 계정이 없으면 까닭(계정 없음 · 로그인 필요 · 화면에서 끔)을
 *   안내
 */
function drawList(view, ch) {
  if (ch.screen !== 'home') return [...channelNodes('list', view, ch), footEl(view)];
  const accs = Screens.listOf(view);   // 사용량 목록에 보일 계정
  if (!accs.length) return [el('div', {
    class: 'w-empty',
    text: view.accounts.length ? T('표시할 계정이 없어요. 설정 › 위젯 › 위젯 화면에서 계정을 켜세요.')
      : view.loginN ? T('로그인이 필요한 계정이 {0}개 있어요. 허브 창에서 로그인하세요.', [view.loginN])
      : T('표시할 계정이 없어요. 허브 창에서 계정을 추가하세요.'),
  }), footEl(view)];
  const n = accs.length, groups = listGroups(n), sub = Math.min(ch.sub || 0, groups - 1);
  const shown = groups > 1 ? accs.slice(sub * listFit, (sub + 1) * listFit) : accs;
  const rows = el('div', { class: 'l-rows' }, shown.map((a) => listRow(a, view)));
  if (groups > 1 && listRowsH) rows.style.minHeight = `${listRowsH}px`;
  return [rows, homeProg(ch), footEl(view, { running: false, group: groups > 1 ? `${sub + 1}/${groups}` : '' })];
}
/** 사용량(목록·한 계정) 화면 아래에도 진행 막대 — 다른 화면과 같은 꼴(12-13 10:14) */
const homeProg = (ch) => { const pr = Screens.progress(ch); if (pr) pr.classList.add('w-prog'); return pr; };
/** 목록 위젯 한 화면의 줄 수(설정 widgetListRows, 기본 4) — 0은 자동(화면 높이에 맞춤) */
const listRowsSet = () => { const v = Math.round(Number(wstate?.settings?.widgetListRows ?? 4)); return v >= 1 && v <= 12 ? v : 0; };
const listKey = (view, z) => `${Screens.listOf(view).length}|${wArea?.height || 0}|${z}|${listRowsSet()}|${curBox.w}|${curBox.h}`;
/** 목록 묶음 크기 재기 — 묶지 않고 다 그린 뒤 부름(계정 수·작업 영역·확대가 바뀔 때만). 묶어야 하면 true(다시 그림) */
function measureList(view, z) {
  listFitKey = listKey(view, z);
  listFit = Infinity; listRowsH = 0;
  const rows = panel.querySelector('.l-rows'), n = Screens.listOf(view).length;
  if (!rows || !rows.children.length) return false;
  // 줄 수를 정해 두었으면 그만큼씩(12-13 18:02), 아니면 화면 높이에 맞춰 저절로
  const want = listRowsSet();
  let fit = Infinity;
  if (want) fit = want;
  else if (n >= 3 && wArea?.height > 0) {
    const limit = (wArea.height * (z > 1 ? 0.85 : 0.6)) / z;   // 면(줌 전 px)이 넘지 말 높이
    const other = panel.offsetHeight - rows.offsetHeight, rowH = rows.offsetHeight / rows.children.length;
    fit = Math.max(2, Math.floor((limit - other) / rowH));
  }
  // 세로를 정해 둔 면(12-16): 줄 칸이 남은 높이로 줄어 있음 → 끝까지 보이는 줄 수까지만(나머지는 묶음으로 넘어감)
  if (curBox.h) fit = Math.min(fit, Math.max(1, Screens.countFit(rows)));
  if (fit >= n) return false;
  listFit = fit;
  // 가장 큰 줄 × 줄 수(묶음마다 같은 높이) — 세로를 정해 둔 면은 높이가 이미 고정이라 필요 없음
  listRowsH = curBox.h ? 0 : Math.ceil(Math.max(...[...rows.children].map((r) => r.offsetHeight)) * fit);
  return true;
}

// ─────────────────────────────────────────────────────────────
// 모양 2: strip 작은 띠 — [점 + 이름 앞 두 글자 + %] | … | [크게 보기]  (사건이면 한 줄 알림)
// ─────────────────────────────────────────────────────────────
const abbr = (name) => Array.from(String(name).trim()).slice(0, 2).join('') || '?';

/** '띠' 모양 위젯의 계정 하나 조각 — 상태 점(일하는 중이면 도는 원) · 이름 약자 · 사용률(로그인 필요면 '로그인', 값이 없으면 '…'). 오류면 흐리게 */
function stripSeg(a) {
  const seg = el('div', { class: `s-seg${a.error ? ' dim' : ''}`, title: tipOf(a) }, [
    a.running ? spinner() : dotEl(a),
    el('span', { class: 's-abbr', text: abbr(a.name) }),
  ]);
  if (a.login) seg.append(el('span', { class: 's-login', text: T('로그인') }));
  else if (a.main) seg.append(pctEl(a.main.p));
  else seg.append(el('span', { class: 's-abbr w-muted', text: '…' }));
  return seg;
}

let stripW = 0;   // 평소 띠 폭(사건 한 줄도 같은 폭으로)
function drawStrip(view, ch) {
  if (ch.screen === 'event') {
    const line = Screens.stripEvent(ch.event);
    line.style.width = `${curBox.w ? Math.max(70, curBox.w - 50) : Math.max(220, stripW - 40)}px`;   // 가로를 정해 둔 띠는 그 폭 안에서
    return [line, el('div', { class: 's-seg tail', title: view.updated }, [expandBtn()])];
  }
  const segs = Screens.listOf(view).length ? Screens.listOf(view).map(stripSeg) : [el('div', { class: 's-seg w-muted', text: T('계정 없음') })];
  segs.push(el('div', { class: 's-seg tail', title: view.updated }, [expandBtn()]));
  return segs;
}
/**
 * 가로를 정해 둔 띠(12-16)가 계정 칸을 다 못 담으면: 뒤 칸부터 빼고 '+n'(빠진 수 — 마우스를 올리면 이름) 칸을 붙임.
 *   첫 칸은 늘 남김(최소 폭 widget-box.js PANEL.strip.minW가 한 칸 + '크게 보기' 자리).
 */
function fitStrip() {
  const over = () => panel.scrollWidth > panel.clientWidth + 1;
  if (!curBox.w || !over()) return;
  const segs = [...panel.querySelectorAll(':scope > .s-seg:not(.tail)')];
  const tail = panel.querySelector(':scope > .s-seg.tail');
  const cut = [];
  const more = el('div', { class: 's-seg s-more' });
  panel.insertBefore(more, tail);
  while (segs.length > 1 && over()) { const s = segs.pop(); cut.unshift(s.title.split('\n')[0]); s.remove(); more.textContent = `+${cut.length}`; }
  if (cut.length) more.title = cut.join('\n'); else more.remove();
}

// ─────────────────────────────────────────────────────────────
// 모양 3: focus 가장 급한 하나 — widget-feed.js pickUrgent 규칙(main이 계산해 view.urgentId로 줌)
// ─────────────────────────────────────────────────────────────
function drawFocus(view, ch) {
  if (ch.screen !== 'home') return [...channelNodes('focus', view, ch), footEl(view)];
  const a = view.accounts.find((x) => x.id === view.urgentId) || view.accounts.find((x) => x.main && !x.login) || view.accounts[0] || null;
  if (!a) return [el('div', { class: 'w-empty', text: T('표시할 계정이 없어요') }), footEl(view)];
  // 큰 숫자 = 5시간·주간 중 더 큰 쪽
  const big = a.five && a.week ? (a.week.p > a.five.p ? a.week : a.five) : (a.five || a.week);
  const small = big === a.five ? a.week : a.five;

  const head = el('div', { class: 'f-head', title: tipOf(a) }, [dotEl(a), el('span', { class: 'f-name w-ell', text: a.name })]);
  const nodes = [head];
  if (!a.login && a.costs) {   // OpenClaw: 오늘 비용 · 7일·30일
    head.append(el('span', { class: 'f-tag', text: T('오늘') }));
    nodes.push(el('div', { class: 'f-big' }, [moneyEl(a.costs.today)]));
    nodes.push(el('div', { class: 'f-sub w-ell' }, [T('7일 {0}', [usd(a.costs.week)]), el('span', { class: 'w-muted', text: T(' · 30일 {0}', [usd(a.costs.month)]) })]));
  } else if (a.login || !big) {
    nodes.push(el('div', { class: 'f-big' }, [el('span', { class: 'f-login', text: a.login ? T('로그인') : T('읽는 중…') })]));
  } else {
    head.append(el('span', { class: 'f-tag', text: big.label }));
    const bar = barEl(big.p, 'thick'); bar.dataset.wopt = '4';   // 세로가 모자라면 빼는 차례(fitBoxed): 4 = 막대
    nodes.push(el('div', { class: 'f-big' }, [pctEl(big.p)]), bar);
    const ex = view.exhaust[a.id];
    const when = ex ? T('이 속도면 {0} 뒤 소진', [WidgetFeed.dur(ex.at - Date.now())]) : big.resetsAt ? leftReset(big.resetsAt) : big.idle ? T('5시간 한도 시작 전') : T('리셋 시각 없음');
    const rest = small ? `${small.label} ${small.p}%` : big.key === 'wk' && a.noFive ? T('5시간 한도 없음') : '';
    nodes.push(el('div', { class: `f-sub w-ell${ex ? ' warn' : ''}`, 'data-wopt': '3' }, [when, rest ? el('span', { class: 'w-muted', text: ` · ${rest}` }) : null]));
  }
  // 나머지 계정: 이름 n% · …
  const others = view.accounts.filter((x) => x !== a);
  if (others.length) {
    const line = el('div', { class: 'f-others w-ell', title: others.map(tipOf).join('\n\n'), 'data-wopt': '1' });
    others.forEach((o, i) => {
      if (i) line.append(el('span', { class: 'f-sep', text: '·' }));
      line.append(`${o.name} `);
      if (o.login) line.append(el('b', { text: T('로그인') }));
      else if (o.costs) line.append(el('b', { text: usd(o.costs.today) }));
      else if (o.main) line.append(el('b', { class: level(o.main.p), text: `${o.main.p}%` }));
      else line.append('…');
    });
    nodes.push(line);
  }
  const pr = homeProg(ch); if (pr) pr.dataset.wopt = '2';
  nodes.push(pr, footEl(view));
  return nodes;
}

// ─────────────────────────────────────────────────────────────
// 모양 표 — 새 모양은 여기 한 줄
// ─────────────────────────────────────────────────────────────
const panel = document.getElementById('wg');
const WIDGET_STYLES = {
  list: { draw: drawList },
  strip: { draw: drawStrip, noPages: true },
  focus: { draw: drawFocus },
  character: { custom: true },   // widget-character.js
};
