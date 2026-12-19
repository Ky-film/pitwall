'use strict';
/**
 * renderer/widget-higgs.js — 위젯 모드의 Higgsfield 작은 창 화면 (12-16 00:27)
 *   util.js · higgs-calc.js 다음에 읽는다. 창 쪽(자리 · 보이기 · 끌기)은 src/widget-higgs-window.js.
 *
 * ▣ 보이는 것(계정마다 한 묶음 — 숨긴 계정은 뺌, 보통 하나)
 *   머리:   ● 계정 이름  요금제                    (첫 묶음 위에 '갱신 시각 · 창으로' 줄)
 *   크레딧: 남은 크레딧 840  / 1,200 · 70%   + 남은 비율 막대(적게 남을수록 붉게)
 *   기간:   1일 사용 3.5 · 생성 4개              ← 허브 칸의 동그라미와 같은 기간(칸마다 고른 1·2·3·7·14일 · 한 달)
 *   최근:   최근 15분 생성 3개 · 사용 5.5         ← 허브 칸 '최근 사용량'의 첫 구간
 *   동시:   ◌ 만드는 중 영상 1/2 · 이미지 0/4     ← 지금 만드는 수 / 요금제 동시 한도
 *   생성물: 최근 3개(계정이 둘 이상이면 2개) — [썸네일] 제목 / 모델 · 언제   크레딧
 *   계산은 renderer/higgs-calc.js(허브 칸과 같은 규칙).
 * ▣ 누르기: 끌기(4px 넘게) = 창 옮기기 · 두 번 누르기 · '창으로' = 허브로 · ✕ = 이 창 닫기(12-18) · 생성물 줄은 마우스를 올리면 프롬프트.
 * ▣ 테마(기본 · 유리 × 어둡게 · 밝게 · 흑백) · 위젯 투명도는 위젯과 같게 따름.
 * ▣ 크기(12-18):
 *   위젯 목록·하나처럼 면 가장자리 · 모서리를 끌어 가로 · 세로를 따로 — 설정 widgetHiggsBox { w, h }(줌 전 px, 정한 축만).
 *   세로를 늘리면 최근 생성물 줄이 더 들어가고, 줄이면 들어가는 만큼만(생성물 줄부터 뺌). 두 번 누르면 처음 크기(내용에 맞춤).
 *   글자 크기(전체 배율)는 위젯 크기(widgetScale)를 따름. 끄는 동안 main이 반대쪽 모서리를 붙듦(higgswin:resize start + 방향).
 * ▣ 마우스를 올리면 면 아래(화면 아래 끝이면 위)에 위젯과 같은 '크기 · 투명도' 막대
 *   값은 위젯과 같은 설정(widgetScale · widgetOpacity)
 *   어느 창에서 바꿔도 둘 다 바뀜. 위젯 막대와 같은 범위 · 같은 두 번 누르기(크기 = 화면에 맞춤, 투명도 = 0%).
 *   막대 자리(면 위 · 아래 UNDER_H)는 창에 투명하게 비워 두고 main에 ins로 알림.
 *
 * 실리는 곳: widget-higgs.html <script> 3개 가운데 3째(앞 higgs-calc.js · 맨 끝)
 * 전역으로 내놓는 이름(함수): applyTheme · genRow · accBlock · render · reportSize · zoomNow · boxNow · applyBox · rzMove · rzEnd · bar · showBar · sbMove · sbEnd · placeUnder
 * 전역으로 내놓는 이름(값): PAD · BOX · BARS · UNDER_H · UNDER_GAP · RZ_DIRS · RZ_CURSOR · panel · st · num · EXPAND_ICON · GEAR_ICON · CLOSE_ICON · PIN_ICON · rzDrag · sbDrag · lastKey · toHub · press · endPress
 * 조심할 것: widget-higgs.html의 마지막 스크립트 — 계산은 higgs-calc.js(허브 칸 cards.js와 같은 규칙). window.__htest는 시험 손잡이.
 */

const PAD = 14;   // 그림자 자리 — widget.css --w-pad 와 같게
const BOX = { minW: 220, maxW: 640, minH: 150, maxH: 1100 };   // 끌어서 정하는 면 크기의 한계(줌 전 px)
const UNDER_GAP = 6, UNDER_H = 62;   // 혼자일 때 막대 자리 — 위젯(widget-resize.js)과 같은 값(면과 막대 사이 · 막대 둘 56)
// 막대 둘 — 위젯(widget-resize.js BARS)과 같은 설정 · 범위
const BARS = {
  size: { label: T('크기'), key: 'widgetScale', min: 0.6, max: 1.8, step: 0.01, def: 1, aria: T('위젯 크기'), tip: T('끌어서 전체 크기 바꾸기 (두 번 누르면 화면에 맞춤). 가로·세로만 바꾸려면 가장자리를 끌어 조절하세요') },
  op: { label: T('투명도'), key: 'widgetOpacity', min: 0, max: 0.7, step: 0.05, def: 0, aria: T('위젯 투명도'), tip: T('끌어서 투명도 바꾸기 (0%면 안 비침 · 두 번 누르면 0%)') },
};
const panel = document.getElementById('hw');
let st = null;    // main이 보낸 상태(위젯과 같은 것)

/** 테마 — widget-live.js applyWidgetTheme과 같은 규칙 */
function applyTheme(s) {
  const root = document.documentElement;
  root.dataset.look = ['basic', 'glass'].includes(s?.look) ? s.look : 'basic';
  root.dataset.mono = s?.mono ? '1' : '0';
  root.dataset.sess = s?.sessStyle === 'plain' ? 'plain' : 'box';   // 허브 '세션 목록 모양'(widget.css 세션 줄과 같게)
  const m = s?.mode || 'dark';
  root.dataset.mode = m === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : m;
  root.style.setProperty('--glass-a', '1');
  const wt = Number(s?.widgetOpacity);
  root.style.setProperty('--w-t', String(Number.isFinite(wt) ? Math.max(0, Math.min(0.7, wt)) : 0));
  root.classList.toggle('w-clear', Number.isFinite(wt) && wt > 0);
  if (root.dataset.platform !== (st?.platform || 'win32')) { root.dataset.platform = st?.platform || 'win32'; macKeyLabels(st?.platform); }
}

const num = (v) => (v == null || !Number.isFinite(Number(v)) ? '–' : Number(v).toLocaleString('en-US'));
const EXPAND_ICON = ['M14 4h6v6', 'M20 4l-7 7', 'M10 20H4v-6', 'M4 20l7-7'];
const CLOSE_ICON = ['M6 6l12 12', 'M18 6L6 18'];   // widget.js 와 같은 ✕
const PIN_ICON = ['M9 4h6l-1 6 4 3H6l4-3z', 'M12 13v7'];   // widget.js 와 같은 핀(항상 위)
// widget-resize.js와 같은 톱니 — 긴 그림 경로 글은 + 로 이어 붙여 폈다(이어진 글은 그대로)
const GEAR_ICON = ['M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  'M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8'
  + 'l.1-.1a1.7 1.7 0 0 0-1.2-2.9H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 2.9-1.2V3a2 2 0 1 1 4 0v.1'
  + 'a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0 1.2 2.9h.1a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z'];

/** 생성물 한 줄 — 허브 칸(cards-higgs.js higgsGenRow)을 줄인 꼴: 썸네일 · 제목 · 모델 · 언제 · 크레딧 */
function genRow(x) {
  const making = x.state === 'running', kindKo = x.gen === 'video' ? T('영상') : x.gen === 'etc' ? T('기능') : T('이미지');
  const thumb = making ? el('span', { class: 'hw-thumb making' }, [spinner(T('만드는 중'))])
    : x.thumb ? el('img', { class: 'hw-thumb', src: x.thumb, alt: '', draggable: 'false' }) : el('span', { class: 'hw-thumb none', text: kindKo });
  const model = String(x.detail || '').split(' · ')[0] || kindKo;
  const sub = making ? [T('만드는 중'), model].join(' · ') : [model, x.at ? ago(x.at) : ''].filter(Boolean).join(' · ');
  return el('div', { class: `hw-gen${making ? ' making' : ''}`, title: [x.prompt ? x.prompt.slice(0, 400) : x.title, x.detail].filter(Boolean).join('\n') }, [
    thumb,
    el('div', { class: 'hw-gm' }, [el('span', { class: 'hw-gt w-ell', text: x.title || kindKo }), el('span', { class: 'hw-gs w-ell', text: sub })]),
    el('span', { class: `hw-gc${/^[−+\d]/.test(x.tail || '') ? '' : ' word'}`, text: making ? '' : x.tail || '' }),
  ]);
}

/** 계정 한 묶음 */
function accBlock(a, rows) {
  const box = el('section', { class: 'hw-acc', 'data-acc': a.id });
  box.append(el('div', { class: 'hw-head' }, [
    el('span', { class: `w-dot ${a.status || 'loading'}` }),
    el('span', { class: 'hw-name w-ell', text: a.name || 'Higgsfield' }),
    a.planLabel ? el('span', { class: 'hw-plan', text: T(a.planLabel) }) : null,
  ]));
  if (a.status === 'auth') { box.append(el('div', { class: 'hw-note', text: T('로그인이 필요해요. 허브 창에서 로그인하세요.') })); return box; }
  if (!a.usage) { box.append(el('div', { class: 'hw-note', text: T('읽는 중…') })); return box; }
  const v = HiggsCalc.summary(a, st?.settings || {});
  // 크레딧: 남은 수를 크게, 전체 대비를 작게. 막대는 남은 비율(적게 남을수록 붉게 — 쓴 비율의 단계 색)
  const usedPct = v.leftPct == null ? null : 100 - v.leftPct;
  box.append(el('div', { class: 'hw-credit' }, [
    el('span', { class: 'hw-k', text: T('남은 크레딧') }),
    el('span', { class: `w-pct hw-left${v.low ? ' lv4' : ''}` }, [num(v.left)]),
    el('span', { class: 'hw-total w-ell', text: v.total != null ? `/ ${num(v.total)}${v.leftPct != null ? ` · ${v.leftPct}%` : ''}` : '' }),
  ]));
  if (usedPct != null) {
    const fill = el('div', { class: `w-fill ${level(usedPct)}` });
    fill.style.width = `${Math.max(0, Math.min(100, v.leftPct))}%`;   // CSP: style 속성 대신 CSSOM
    box.append(el('div', { class: 'w-track thick hw-bar' }, [fill]));
  }
  const line = (k, parts, cls = '') => el('div', { class: `hw-line w-ell${cls}` }, [el('span', { class: 'hw-k', text: k }), ...parts]);
  const b = (t, zero) => el('b', { class: zero ? 'zero' : '', text: t });
  box.append(line(T('{0} 사용', [v.dayText]), [b(num(v.used), !v.used), el('span', { class: 'hw-sep', text: '·' }), T('생성 '), b(T('{0}개', [num(v.made)]), !v.made)]));
  if (v.recent) {
    const { g, c, rg, rc } = v.recent, same = g === c;
    box.append(line(same ? T('최근 {0}', [HiggsCalc.spanText(g)]) : T('최근'), [
      same ? T('생성 ') : T('{0} 생성 ', [HiggsCalc.spanText(g)]), b(T('{0}개', [rg]), !rg), el('span', { class: 'hw-sep', text: '·' }),
      same ? T('사용 ') : T('{0} 사용 ', [HiggsCalc.spanText(c)]), b(num(rc), !rc)]));
  }
  if (v.making || v.limits) {
    const mk = v.making || {}, lim = v.limits || {}, busy = (mk.video || 0) + (mk.image || 0);
    const part = (ko, n, max) => [`${ko} `, b(n == null ? '–' : String(n), !n), max ? `/${max}` : ''];
    box.append(line(T('동시 생성'), [
      busy ? spinner(T('만드는 중')) : null,
      ...part(T('영상'), mk.video, lim.video),
      el('span', { class: 'hw-sep', text: '·' }),
      ...part(T('이미지'), mk.image, lim.image),
    ], busy ? ' busy' : ''));
  }
  // 최근 생성물 — 허브 칸에서 뺀 줄(higgsHideGens)은 여기서도 뺌
  const off = st?.settings?.higgsHideGens || {};
  const gens = (a.sessions || []).filter((x) => x.gen && !off[x.id]);
  const list = el('div', { class: 'hw-gens' }, [el('div', { class: 'hw-gh' }, [T('최근 생성물')])]);
  if (!a.sessions) list.append(el('div', { class: 'hw-note', text: T('생성물을 읽는 중…') }));
  else if (!gens.length) list.append(el('div', { class: 'hw-note', text: T('생성물이 없어요') }));
  else list.append(...gens.slice(0, rows).map(genRow));
  box.append(list);
  return box;
}

/**
 * Higgsfield 작은 창 전체를 st(main이 보낸 상태)로 다시 그림 — 테마 · 위젯 크기(body zoom 0.6~1.8) 적용 뒤 숨기지 않은 Higgsfield 계정마다 한 묶음, 계정이 둘 이상이면 생성물 줄을 2개(하나면 3개). 끝에 창
 *   크기를 main에 알림(reportSize)
 */
function render() {
  if (!st) return;
  const s = st.settings || {};
  applyTheme(s);
  document.body.style.zoom = String(zoomNow());   // 이 창의 크기(없으면 위젯 크기 — 자동이면 화면에 맞춘 값)
  const accs = (st.accounts || []).filter((a) => a.service === 'higgsfield' && !a.hidden);
  const box = boxNow();
  const rows = box.h ? 12 : accs.length > 1 ? 2 : 3;   // 세로를 정했으면 넉넉히 넣고 들어가는 만큼만 남김(applyBox)
  const expand = el('button', {
    class: 'w-expand', type: 'button',
    title: T('허브 창으로 (두 번 누르기 · {0})', [document.documentElement.dataset.platform === 'darwin' ? '⌘⇧W' : 'Ctrl+Shift+W']), 'aria-label': T('허브 창으로'),
  }, [icon(EXPAND_ICON, 13)]);
  expand.addEventListener('click', (e) => { e.stopPropagation(); toHub(); });
  // 설정 — 위젯의 톱니와 같음(허브 창을 띄워 설정 '위젯' 탭을 엶). 'Higgsfield 창만'이면 위젯 모드에서 설정으로 가는 길이 이것뿐(12-16 05:30)
  const gear = el('button', { class: 'w-gear', type: 'button', title: T('위젯 설정 열기'), 'aria-label': T('위젯 설정') }, [icon(GEAR_ICON, 13)]);
  gear.addEventListener('click', (e) => { e.stopPropagation(); api.openWidgetSettings?.(); });
  // ✕ — 이 창 닫기(이번 위젯 모드 동안). 위젯도 없으면 모두 닫혀 트레이에만 남음(main widget-window.js)
  const close = el('button', { class: 'w-expand w-close', type: 'button', title: T('Higgsfield 창 닫기 (트레이에서 다시 띄울 수 있어요)'), 'aria-label': T('Higgsfield 창 닫기') }, [icon(CLOSE_ICON, 12)]);
  close.addEventListener('click', (e) => { e.stopPropagation(); api.higgsClose?.(); });
  close.addEventListener('dblclick', (e) => e.stopPropagation());
  // 항상 위 핀 — 위젯과 같은 설정(widgetOnTop, 12-18). 'Higgsfield 창만'일 때도 끌 수 있게 이 창에도
  const onTop = s.widgetOnTop !== false;
  const pin = el('button', {
    class: `w-hold${onTop ? ' on' : ''}`, type: 'button', title: onTop ? T('항상 위에 고정됨 — 누르면 다른 창 뒤로 갈 수 있게') : T('항상 위에 고정하기'),
    'aria-label': T('항상 위에 고정'), 'aria-pressed': String(onTop),
  }, [icon(PIN_ICON, 13)]);
  pin.addEventListener('click', (e) => { e.stopPropagation(); if (st?.settings) st.settings.widgetOnTop = !onTop; api.setSettings?.({ widgetOnTop: !onTop }); render(); });
  const top = el('div', { class: 'w-foot top hw-top' }, [
    el('span', { class: 'hw-brand', text: 'Higgsfield' }),
    el('span', { class: 'w-time w-ell', title: st.lastPollAt ? T('{0} 갱신', [hhmm(st.lastPollAt)]) : '', text: st.lastPollAt ? T('w|{0} 갱신', [hhmm(st.lastPollAt)]) : T('읽는 중…') }),   // 영어는 시각만(머리 줄이 좁아 'Updated'가 잘림) — 전체는 풍선말
    pin,
    gear,
    expand,
    close,
  ]);
  panel.replaceChildren(top, ...(accs.length ? accs.map((a) => accBlock(a, rows)) : [el('div', { class: 'hw-note', text: T('Higgsfield 계정이 없어요') })]));
  panel.append(el('div', { class: 'w-rz', 'aria-hidden': 'true' }, RZ_DIRS.map((d) => el('i', { class: `rz rz-${d}`, 'data-dir': d, title: T('끌어서 가로·세로 크기 바꾸기 (두 번 누르면 처음 크기로)') }))));
  applyBox(box);
  // 크기 · 투명도 막대(한 번만 지음)
  if (!document.querySelector('.w-under')) document.body.append(el('div', { class: 'w-under' }, [bar('size'), bar('op')]));
  for (const k of Object.keys(BARS)) showBar(k, barNow(k));
  reportSize();
}

const barNow = (k) => { const B = BARS[k], n = Number(st?.settings?.[B.key]); return Number.isFinite(n) ? Math.max(B.min, Math.min(B.max, n)) : B.def; };
/** 막대에 값 그리기 */
function showBar(k, v) {
  const b = document.querySelector(`.w-under .w-sizebar[data-kind="${k}"]`);
  if (!b) return;
  const B = BARS[k], t = (v - B.min) / (B.max - B.min);
  b.querySelector('.sb-fill')?.style.setProperty('width', `${t * 100}%`);
  b.querySelector('.sb-knob')?.style.setProperty('left', `${t * 100}%`);
  const val = b.querySelector('.sb-val'); if (val) val.textContent = `${Math.round(v * 100)}%`;
  b.querySelector('.sb-track')?.setAttribute('aria-valuenow', String(Math.round(v * 100)));
}
/** 값 넣기(화면에만) — 크기는 다시 그리고, 투명도는 테마만 다시 */
function setLocal(k, v) {
  const B = BARS[k];
  v = Math.round(Math.max(B.min, Math.min(B.max, Math.round(v / B.step) * B.step)) * 100) / 100;
  if (st?.settings) st.settings[B.key] = v;
  showBar(k, v);
  if (k === 'op') applyTheme(st?.settings || {});
  return v;
}
/** 저장 — 크기를 손으로 정하면 '화면에 맞춰 자동'을 끔(위젯 막대와 같음) */
const commit = (k, v) => api.setSettings?.(k === 'size' ? { widgetScale: v, widgetScaleAuto: false } : { widgetOpacity: v });
let sbDrag = null;   // 끄는 중 { k, id, x, v0, per, v, raf }
/** 막대 하나(위젯 widget-resize.js miniBar와 같은 모양 · 같은 끌기 방법) */
function bar(k) {
  const B = BARS[k];
  const track = el('span', { class: 'sb-track', role: 'slider', tabindex: '0', 'aria-label': B.aria, 'aria-valuemin': String(B.min * 100), 'aria-valuemax': String(B.max * 100) },
    [el('i', { class: 'sb-fill' }), el('i', { class: 'sb-knob' })]);
  const b = el('div', { class: 'w-sizebar', 'data-kind': k, title: B.tip }, [el('span', { class: 'sb-k', text: B.label }), track, el('span', { class: 'sb-val' })]);
  track.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || sbDrag) return;
    e.preventDefault(); e.stopPropagation();
    const root = document.documentElement;
    sbDrag = { k, id: e.pointerId, x: e.screenX, v0: barNow(k), per: (B.max - B.min) / Math.max(60, track.getBoundingClientRect().width), v: null, raf: 0 };
    try { root.setPointerCapture(e.pointerId); } catch {}
    for (const [t, f] of [['pointermove', sbMove], ['pointerup', sbEnd], ['pointercancel', sbEnd], ['lostpointercapture', sbEnd]]) root.addEventListener(t, f);
    if (k === 'size') { root.classList.add('resizing'); api.higgsResize?.('start', 'bottom'); }   // main: 면 아래 가운데를 붙듦 → 막대가 손 밑에
    else root.classList.add('op-preview');
  });
  track.addEventListener('keydown', (e) => {   // 키보드: ← → 한 칸(크기 5% · 투명도 5%)
    const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 0.05 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -0.05 : 0;
    if (!d) return;
    e.preventDefault();
    commit(k, setLocal(k, barNow(k) + d));
    if (k === 'size') render();
  });
  b.addEventListener('dblclick', (e) => {
    e.stopPropagation();
    if (k === 'size') api.setSettings?.({ widgetScaleAuto: true }); else commit(k, setLocal(k, B.def));
  });
  b.addEventListener('pointerdown', (e) => e.stopPropagation());   // 막대 둘레를 눌러도 창이 끌리지 않게
  return b;
}
function sbMove(e) {
  if (!sbDrag || e.pointerId !== sbDrag.id) return;
  const v = setLocal(sbDrag.k, sbDrag.v0 + (e.screenX - sbDrag.x) * sbDrag.per);
  if (v === sbDrag.v) return;
  sbDrag.v = v;
  if (sbDrag.k === 'size' && !sbDrag.raf) sbDrag.raf = requestAnimationFrame(() => { if (sbDrag) sbDrag.raf = 0; render(); });
}
function sbEnd(e) {
  if (!sbDrag || (e && e.pointerId !== undefined && e.pointerId !== sbDrag.id)) return;
  const root = document.documentElement, { k, v, id, raf } = sbDrag;
  sbDrag = null;
  if (raf) cancelAnimationFrame(raf);
  for (const [t, f] of [['pointermove', sbMove], ['pointerup', sbEnd], ['pointercancel', sbEnd], ['lostpointercapture', sbEnd]]) root.removeEventListener(t, f);
  try { root.releasePointerCapture(id); } catch {}
  root.classList.remove('resizing', 'op-preview');
  if (v != null) commit(k, v);
  if (k === 'size') { render(); api.higgsResize?.('end'); }
}
/** 막대 자리: 면 아래 — 아래가 화면 밖이면 면 위(위젯의 placeUnder와 같은 판단) */
function placeUnder() {
  const u = document.querySelector('.w-under');
  if (!u) return;
  const z = Number(document.body.style.zoom) || 1;
  const below = PAD + UNDER_H + panel.offsetHeight + UNDER_GAP;
  const availBottom = (screen.availTop || 0) + screen.availHeight;
  const up = window.screenY + (below + UNDER_H) * z > availBottom + 1;
  u.style.setProperty('top', `${up ? PAD + UNDER_H - UNDER_GAP - 56 : below}px`);
  u.style.setProperty('width', `${panel.offsetWidth}px`);
  u.classList.toggle('up', up);
}
document.documentElement.addEventListener('pointerenter', placeUnder);

/** 글자 크기(전체 배율) — 위젯 크기를 따름(자동이면 화면에 맞춘 값) */
function zoomNow() {
  const v = Number(st?.settings?.widgetScale);
  return Math.max(0.6, Math.min(1.8, Number.isFinite(v) && v > 0 ? v : 1));
}
/** 끌어서 정한 면 크기 { w?, h? } — 끄는 중이면 그 값 */
function boxNow() {
  if (rzDrag?.val) return rzDrag.val;
  const b = st?.settings?.widgetHiggsBox || {};
  const out = {};
  if (Number.isFinite(b.w)) out.w = Math.max(BOX.minW, Math.min(BOX.maxW, b.w));
  if (Number.isFinite(b.h)) out.h = Math.max(BOX.minH, Math.min(BOX.maxH, b.h));
  return out;
}
/** 정한 가로 · 세로를 면에 넣음 — 세로가 모자라면 생성물 줄을 아래부터 빼고, 그래도 넘치면 내용 높이까지 늘림(글이 잘리지 않게) */
function applyBox(box) {
  panel.style.width = box.w ? `${box.w}px` : '';
  panel.style.height = '';
  if (!box.h) return;
  panel.style.height = `${box.h}px`;
  const over = () => panel.scrollHeight > panel.clientHeight + 1;
  for (const acc of [...panel.querySelectorAll('.hw-acc')].reverse()) {
    const gens = [...acc.querySelectorAll('.hw-gen')];
    while (over() && gens.length > 1) gens.pop().remove();   // 계정마다 한 줄은 남김
  }
  if (over()) panel.style.height = '';   // 생성물을 다 빼도 넘치면 내용 높이 그대로(세로는 그 이상만 늘어남)
}

// ── 가장자리 · 모서리 손잡이(위젯 widget-resize.js와 같은 방법: 화면 좌표로 값을 셈 · main이 반대쪽 모서리를 붙듦) ──
const RZ_DIRS = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'];
const RZ_CURSOR = { n: 'ns', s: 'ns', e: 'ew', w: 'ew', ne: 'nesw', sw: 'nesw', nw: 'nwse', se: 'nwse' };
let rzDrag = null;   // 끄는 중 { dir, id, x, y, start:{w,h}, val, raf }
document.addEventListener('pointerdown', (e) => {
  const h = e.target.closest?.('.rz');
  if (!h || e.button !== 0 || rzDrag) return;
  e.preventDefault(); e.stopPropagation();   // 면의 '끌어 옮기기'로 가지 않게
  const dir = h.dataset.dir, root = document.documentElement;
  rzDrag = { dir, id: e.pointerId, x: e.screenX, y: e.screenY, start: { w: panel.offsetWidth, h: panel.offsetHeight }, val: null, raf: 0 };
  try { root.setPointerCapture(e.pointerId); } catch {}
  for (const [t, f] of [['pointermove', rzMove], ['pointerup', rzEnd], ['pointercancel', rzEnd], ['lostpointercapture', rzEnd]]) root.addEventListener(t, f);
  root.classList.add('resizing', `rzc-${RZ_CURSOR[dir]}`);
  api.higgsResize?.('start', dir);   // main: 반대쪽 모서리를 붙듦
}, true);
function rzMove(e) {
  if (!rzDrag || e.pointerId !== rzDrag.id) return;
  const { dir, start } = rzDrag, z = Number(document.body.style.zoom) || 1;
  const sx = dir.includes('e') ? 1 : dir.includes('w') ? -1 : 0, sy = dir.includes('s') ? 1 : dir.includes('n') ? -1 : 0;
  const val = { ...(st?.settings?.widgetHiggsBox || {}) };   // 끄지 않는 축은 정한 값 그대로(없으면 내용에 맞춤)
  if (sx) val.w = Math.round(Math.max(BOX.minW, Math.min(BOX.maxW, start.w + sx * (e.screenX - rzDrag.x) / z)));
  if (sy) val.h = Math.round(Math.max(BOX.minH, Math.min(BOX.maxH, start.h + sy * (e.screenY - rzDrag.y) / z)));
  if (JSON.stringify(val) === JSON.stringify(rzDrag.val)) return;
  rzDrag.val = val;
  if (!rzDrag.raf) rzDrag.raf = requestAnimationFrame(() => { if (rzDrag) rzDrag.raf = 0; render(); });
}
function rzEnd(e) {
  if (!rzDrag || (e && e.pointerId !== undefined && e.pointerId !== rzDrag.id)) return;
  const root = document.documentElement, { val, raf, id } = rzDrag;
  rzDrag = null;
  if (raf) cancelAnimationFrame(raf);
  for (const [t, f] of [['pointermove', rzMove], ['pointerup', rzEnd], ['pointercancel', rzEnd], ['lostpointercapture', rzEnd]]) root.removeEventListener(t, f);
  try { root.releasePointerCapture(id); } catch {}
  root.classList.remove('resizing', ...Object.values(RZ_CURSOR).map((c) => `rzc-${c}`));
  if (val) { if (st?.settings) st.settings.widgetHiggsBox = val; api.setSettings?.({ widgetHiggsBox: val }); }
  render();
  api.higgsResize?.('end');
}
// 손잡이를 두 번 누르면 처음 크기(내용에 맞춤)
document.addEventListener('dblclick', (e) => {
  if (!e.target.closest?.('.rz')) return;
  e.stopPropagation();
  if (st?.settings) st.settings.widgetHiggsBox = {};
  api.setSettings?.({ widgetHiggsBox: {} });
  render();
}, true);

let lastKey = '';
/** 작은 창의 내용 크기(+여백 PAD, 위·아래 막대 자리 UNDER_H, zoom 곱)를 main에 알림(api.higgsWinSize) — 지난번과 같으면 보내지 않음 */
function reportSize() {
  const z = Number(document.body.style.zoom) || 1;
  const u = UNDER_H;
  document.documentElement.style.setProperty('--w-above', `${u}px`);   // 면을 위 막대 자리만큼 내림(widget.css .w-panel top)
  placeUnder();
  const w = Math.ceil((panel.offsetWidth + PAD * 2) * z), h = Math.ceil((panel.offsetHeight + PAD * 2 + u * 2) * z);
  const key = `${w}x${h}x${z}`;
  if (key === lastKey) return;
  lastKey = key;
  api.higgsWinSize?.(w, h, PAD * z, { t: Math.round(u * z), b: Math.round(u * z) });
  for (const ms of [200, 700]) setTimeout(placeUnder, ms);   // main이 새 크기로 창을 놓은 뒤 위·아래를 다시 봄
}

const toHub = () => api.toHub?.({ reduced: reduceMotion.matches });

// 끌기(4px 넘게) = 창 옮기기 — 위젯과 같은 방식(main이 마우스를 따라 창을 옮김)
let press = null;
panel.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || e.target.closest('button')) return;
  try { panel.setPointerCapture(e.pointerId); } catch {}
  press = { x: e.clientX, y: e.clientY, drag: false };
});
panel.addEventListener('pointermove', (e) => {
  if (!press || press.drag) return;
  if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > 4) { press.drag = true; panel.classList.add('dragging'); api.higgsDragStart?.(); }
});
const endPress = () => { if (!press) return; const p = press; press = null; if (p.drag) { panel.classList.remove('dragging'); api.higgsDragEnd?.(); } };
panel.addEventListener('pointerup', endPress);
panel.addEventListener('lostpointercapture', endPress);
panel.addEventListener('dblclick', (e) => { if (!e.target.closest('button')) toHub(); });
document.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.code === 'KeyW') { e.preventDefault(); toHub(); } });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', render);

api.onState((s) => { st = s; render(); });
api.getState?.().then((s) => { if (!st) { st = s; render(); } });
document.fonts?.ready.then(() => { lastKey = ''; render(); });
setInterval(render, 30 * 1000);   // 'n분 전' 글자

/** 시험(CU_WIDGET hgjs:)에서 부르는 손잡이 — 읽기만 */
window.__htest = {
  info: () => JSON.stringify({ accs: panel.querySelectorAll('.hw-acc').length, gens: panel.querySelectorAll('.hw-gen').length, w: panel.offsetWidth, h: panel.offsetHeight,
    text: [...panel.querySelectorAll('.hw-credit, .hw-line')].map((n) => n.textContent.replace(/\s+/g, ' ').trim()) }),
  overflow: () => [...document.querySelectorAll('#hw *')].filter((n) => n.children.length === 0 && n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).overflow === 'visible').length,
};
