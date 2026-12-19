'use strict';
/**
 * renderer/cards-meters.js — 계정 칸의 한도 그림: 리셋 글(resetLine) · 막대(meter) · 둥근 게이지(ringGauge) ·
 *   비용 동그라미(costDial — OpenClaw) · 숫자 동그라미(numDial — Higgsfield). 칸 짜기(cards.js column)가 부른다.
 *   게이지 셋은 같은 크기 · 자리라 칸마다 아래 항목 높이가 같다(12-13 12:53).
 * 실리는 곳: index.html <script> 24개 가운데 3째(앞 cards.js · 뒤 cards-setup.js)
 * 전역으로 내놓는 이름(함수): resetLine · meter · ringGauge · costDial · numDial
 * 조심할 것: 퍼센트 색 이름은 util.js level() · 늘어난 양 꼬리표는 cards.js trendChip — 둘 다 이 파일보다 먼저 실린다.
 */

// ─────────────────────────────────────────────────────────────
// 사용량 한 칸 (5시간 / 주간 / Fable)
// ─────────────────────────────────────────────────────────────
/** 리셋 글: 좁음(“3일 뒤”) · 보통(날짜 줄 + 남은 시간 줄) · 넓음(한 줄)을 다 넣고 CSS가 고른다 */
function resetLine(ms) {
  return el('div', { class: 'reset', 'data-reset': String(ms) }, [
    el('span', { class: 'abs', text: T('{0} 리셋', [fmtDate(ms)]) }),
    el('span', { class: 'sep', text: ' · ' }),
    el('span', { class: 'rel', text: fmtLeft(ms) }),
    el('span', { class: 'rel-short', text: fmtLeftShort(ms) }),
  ]);
}

/**
 * 한도 막대 하나(라벨 · 퍼센트 · 막대 · 리셋 줄) — cell=한도 칸 값(state none '한도 없음' · idle '5시간 시작 전' · ok · 그 밖 '정보 없음'), g=늘어난 양(trendChip). 90% 이상이면 over90(윈도우
 *   테마가 붉게)
 */
function meter(label, cell, g) {
  const box = el('div', { class: 'meter' }, [el('div', { class: 'meter-label', text: label })]);
  const c = cell || { state: 'unknown' };
  const note = (t) => el('div', { class: 'reset note' }, [el('span', { class: 'rel-note', text: t })]);

  if (c.state === 'none') {               // 울트라의 5시간처럼 한도 자체가 없음
    box.append(el('div', { class: 'meter-num none' }, [el('span', { text: T('한도 없음') })]), el('div', { class: 'track dashed' }));
    return box;
  }
  if (c.state === 'idle') {               // 5시간 창이 아직 시작 전
    box.append(
      el('div', { class: 'meter-num' }, ['0', el('small', { text: '%' })]),
      el('div', { class: 'track' }),
      note(T('첫 사용 시 5시간 한도 시작')),
    );
    return box;
  }
  if (c.state !== 'ok') {                 // 응답에 이 칸이 없음
    box.append(el('div', { class: 'meter-num none' }, [el('span', { text: T('정보 없음') })]), el('div', { class: 'track' }));
    return box;
  }

  const p = Math.round(c.percent);
  const fill = el('div', { class: `fill ${level(p)}` });
  fill.style.width = `${Math.max(p, p > 0 ? 2 : 0)}%`;
  const reset = c.resetsAt ? resetLine(c.resetsAt) : note(T('리셋 시각 없음'));
  reset.dataset.p = String(p);              // 윈도우·맥 테마가 '28% 남음 · …' 같은 글을 CSS(attr)로 붙일 때 씀
  reset.dataset.left = String(Math.max(0, 100 - p));
  box.classList.add(p >= 90 ? 'over90' : 'under90');   // 윈도우 테마: 드라이브 막대처럼 90% 넘으면 빨강
  box.append(
    el('div', { class: 'meter-num' }, [String(p), el('small', { text: '%' }), trendChip(g)]),
    el('div', { class: 'track' }, [fill]),
    reset,
  );
  return box;
}

/**
 * 요약 칸 (12-13 11:23 · 11:24)
 *   미감 기록 2-13(정보 화면): 작은 회색 이름표 + 큰 숫자 + 진짜 그래프 · 납작한 칸 · 색은 뜻에만.
 *   → 한도마다 둥근 게이지 하나(가운데 %) + 아래 이름표·리셋까지. 세션은 맨 아래 한 줄.
 */
function ringGauge(label, cell, g, extraTip) {
  const c = cell || { state: 'unknown' };
  const p = c.state === 'ok' ? Math.round(c.percent) : c.state === 'idle' ? 0 : null;
  const R = 19, L = 2 * Math.PI * R;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 48 48'); svg.setAttribute('class', 'rg-svg'); svg.setAttribute('aria-hidden', 'true');
  const circ = (cls) => {
    const e = document.createElementNS(ns, 'circle');
    e.setAttribute('cx', '24'); e.setAttribute('cy', '24'); e.setAttribute('r', String(R)); e.setAttribute('class', cls);
    svg.append(e);
    return e;
  };
  circ(`rg-track${c.state === 'none' ? ' none' : ''}`);
  if (p != null) {
    const arc = circ(`rg-arc ${level(p)}`);
    arc.setAttribute('stroke-dasharray', `${(L * Math.max(p, p > 0 ? 2 : 0)) / 100} ${L}`);
  }
  const when = c.state === 'ok' && c.resetsAt ? fmtLeft(c.resetsAt) : c.state === 'none' ? T('한도 없음') : c.state === 'idle' ? T('시작 전') : '';
  const whenShort = c.state === 'ok' && c.resetsAt ? leftTiny(c.resetsAt) : '';
  return el('div', {
    class: 'rg',
    title: `${label} ${p == null ? (c.state === 'none' ? T('한도 없음') : T('정보 없음')) : `${p}%`}${c.state === 'ok' && c.resetsAt ? ` · ${leftReset(c.resetsAt)}` : ''}${extraTip ? `\n${extraTip}` : ''}`,
  }, [
    el('div', { class: `rg-dial${p != null ? ` ${level(p)}` : ''}` }, [
      svg,
      el('span', { class: `rg-num${p == null ? ' none' : p >= 100 ? ' full' : ''}` }, p == null ? [c.state === 'none' ? T('없음') : '–'] : [String(p), el('small', { text: '%' })]),
    ]),
    el('div', { class: 'rg-l', text: label }),
    // 초기화까지 남은 시간 — 작은 칸(.tiny)에서는 짧은 꼴('3시간' · '2일')만 남김(전에는 통째로 빠졌음 — 12-16 00:02)
    el('div', { class: `rg-w${whenShort ? ' has-s' : ''}` }, [el('span', { class: 'rg-wf', text: when || ' ' }), whenShort ? el('span', { class: 'rg-ws', text: whenShort }) : null]),
    el('div', { class: 'rg-t' }, [g ? trendChip(g) : null]),   // 늘어난 양 자리는 늘 둠 — 칸마다 아래 항목 높이가 같게
  ]);
}
/**
 * 숫자 동그라미 — 한도가 없는 서비스(OpenClaw)의 기간별 비용(12-14). 게이지와 같은 크기·자리라 칸마다 아래 항목 높이가 같음.
 *   c = { cost, costText, tokens } — 큰 숫자는 달러 정수(1,000 넘으면 1.2K), 정확한 값은 풍선말에
 */
function costDial(label, c) {
  const v = c && Number.isFinite(c.cost) ? c.cost : null;
  const big = v == null ? '–' : v >= 1000 ? `${(v / 1000).toFixed(1)}K` : v >= 10 ? String(Math.round(v)) : v.toFixed(1);
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 48 48'); svg.setAttribute('class', 'rg-svg'); svg.setAttribute('aria-hidden', 'true');
  const t = document.createElementNS(ns, 'circle'); t.setAttribute('cx', '24'); t.setAttribute('cy', '24'); t.setAttribute('r', '19'); t.setAttribute('class', 'rg-track'); svg.append(t);
  return el('div', { class: 'rg rg-cost', title: T('{0} 비용 {1}{2}', [label, c?.costText || T('정보 없음'), c?.tokens ? T(' · {0} 토큰', [c.tokens]) : '']) }, [
    el('div', { class: 'rg-dial' }, [svg, el('span', { class: `rg-num${v == null ? ' none' : ''}` }, v == null ? ['–'] : [el('small', { class: 'cur', text: '$' }), big])]),
    el('div', { class: 'rg-l', text: label }),
    el('div', { class: 'rg-w', text: c?.tokens ? T('{0} 토큰', [c.tokens]) : ' ' }),
    el('div', { class: 'rg-t' }),
  ]);
}

/**
 * 숫자 동그라미 — 비율이 아니라 정확한 수(12-15 13:31)
 *   v: 큰 숫자 · sub: 아래 작은 글('/ 100' · '크레딧') · tip: 풍선말. 게이지와 같은 크기·자리
 */
function numDial(label, v, sub, tip, third = '') {
  const ok = Number.isFinite(v);
  // label: 글 또는 노드 목록 — 바꿀 수 있는 값이 든 이름표는 [pickVal('1일'), ' 사용']처럼 받는다
  const labelText = [].concat(label).map((n) => (typeof n === 'string' ? n : n.textContent)).join('');
  const big = !ok ? '–' : v >= 10000 ? `${(v / 1000).toFixed(1)}K` : Number(v).toLocaleString('en-US');
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 48 48'); svg.setAttribute('class', 'rg-svg'); svg.setAttribute('aria-hidden', 'true');
  const t = document.createElementNS(ns, 'circle'); t.setAttribute('cx', '24'); t.setAttribute('cy', '24'); t.setAttribute('r', '19'); t.setAttribute('class', 'rg-track'); svg.append(t);
  return el('div', { class: 'rg rg-cost', title: tip || `${labelText} ${ok ? big : T('정보 없음')}` }, [
    el('div', { class: 'rg-dial' }, [svg, el('span', { class: `rg-num${ok ? '' : ' none'}`, text: big })]),
    el('div', { class: 'rg-l' }, label),
    el('div', { class: 'rg-w', text: sub || ' ' }),
    el('div', { class: 'rg-t rg-usd', text: third || '' }),   // 셋째 줄(Higgsfield: 달러 값 — 한 줄로, 줄바꿈 없이)
  ]);
}
