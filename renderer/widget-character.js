'use strict';
/**
 * renderer/widget-character.js — 캐릭터 위젯 (12-12 총지휘 '캐릭터 위젯 틀')
 *   util.js · widget-screens.js 다음에 읽는다.
 *
 *   그림: main이 건넨 정보(src/characters.js) { w, h, quad, crop, hot, moods, glows, views }.
 *         crop(모든 방향·표정 그림의 알파 경계 합)만 보이게 놓는다 → 방향을 바꿔도 크기·자리가 같음. 창 바탕은 없음.
 *   크기: 캐릭터마다 기본 폭(CHAR_META.base, crop 폭 기준) × 설정(작게 0.85 · 보통 1 · 크게 1.2) × 크기 막대(40~180%),
 *         그다음 위젯이 놓인 모니터 작업 영역의 가로 30%·세로 60%(크기 막대로 키웠으면 그만큼 더)를 넘지 않게 줄임. 접기면 ×0.6.
 *         작아져도 글씨는 줄이지 않고(11px 아래 없음) 한 화면에 들어가는 줄 수만 줄어든다(나머지는 목록 묶음).
 *         화면 칸 글씨는 크기와 상관없이 그대로 — 칸이 작으면 덜 중요한 줄부터 뺌(12-12 23:25).
 *   화면: 그림 화면 칸(quad)을 놓인 크기로 바꾼 실제 픽셀 크기 판(.ch-scr)에 채널 화면을 짓고
 *         호모그래피 matrix3d로 원근만 준다(배율 ≈ 1). 판 크기는 늘 r 방향 칸 기준 — 방향이 바뀌면 원근만 0.2초에 바뀜.
 *   방향(12-12 돌아다니기): r(지금 그림) · f(정면) · l(반대 사선). 그 방향·표정 그림이 없으면 r로(표정을 지킴).
 *         화면 칸·누름 자리·빛 가림판도 그 방향 것(views). 바뀔 때 0.2초 겹쳐 바꾸기. 깜빡임(blink)은 평소 표정에서만, 바로 바꿈.
 *   표정: normal·warn·limit·login (없는 그림은 normal) — 바뀔 때 0.2초 겹쳐 바꾸기.
 *   빛(<mood>_glow.png 가림판이 있을 때): 색 겹 = 상태 색 + multiply. (빛 번짐 겹은 12-12 19:35 뺌)
 *         색 = 급한 계정 사용률의 다섯 단계(lv0~lv4) · 한도(쓸 계정 없음) = 꺼진 회색 · 로그인 = 회색 천천히 깜빡
 *         · 80%+ = 빛 번짐이 1.6초 숨쉬기 · 답 옴 = 한 번 반짝 · 동작 줄이기면 깜빡·숨쉬기 끔.
 *   움직임(CSS): 3.5초 둥실 · 답 옴 때 한 번 통통 · 임박이면 아주 약한 떨림 · 걷기(좌우 3.5도 흔들림 + 2px 통통) · 제자리 통통 · 졸기.
 *   누름 자리(screen.json hot): dial = 다음 화면 · lamps[i] = i번째 계정 세션 페이지(계정 색 빛 점) · fold = 접기.
 *         화면 칸 오른쪽 위 작은 단추: [고정][접기] (hot에 fold가 있으면 접기 단추는 없음)
 *   접기(캐릭터만 모드): 그림 0.6배, 화면엔 가장 급한 계정의 큰 % 하나와 이름만 — 설정 widgetCharMini에 저장.
 *   가로·세로 따로(12-16 01:04): 설정 widgetBox.character {x, y}만큼
 *         그림을 가로·세로로 따로 늘림(그림은 찌그러져도 됨). 화면 판은 늘어난 칸의 실제 크기(Wd×Hd)로 다시 짜고 원근만 주므로
 *         글은 찌그러지지 않고, 칸이 작으면 위 '작은 화면 칸' 단계(s · xs)로 줄 수를 줄임. 한계는 renderer/widget-box.js charLimits
 *         — 한 축도 크기 막대 40% 그림보다 작아지지 않음(글이 다 들어가는 가장 작은 칸).
 *
 * 실리는 곳: widget.html <script> 14개 가운데 7째(앞 widget-box.js · 뒤 widget-roam.js)
 * 전역으로 내놓는 이름(함수): homography · charWidth · charMinWidth · createCharacter
 * 전역으로 내놓는 이름(값): CHAR_META · SIZE_MUL · AREA_W · AREA_H · MIN_SCREEN_W · AREA_W_MAX · CHAR_MINI · HOT_D · VIEW_SFX · TURN_PATH · FOLD_ICON
 *   UNFOLD_ICON
 * 조심할 것: widget-live.js가 createCharacter로 한 번 만들고 actions(넘기기 · 고정 · 허브로 · 막대 · 설정 단추)를 건넨다 —
 *   그 함수들은 widget*.js(뒤에 실림)에 있으므로 만들 때 바로 부르지 말고 사건 때만 부를 것.
 */

/** 캐릭터마다: 넘기기 축(지금은 모두 좌우 — 'y'면 위아래로 넘김) · 기본 폭(px, 투명 여백 잘라 낸 그림 폭) */
const CHAR_META = {
  battery: { axis: 'x', base: 380, label: T('배터리') },   // 12-15 19:31: 위아래 넘기기 → 좌우로
};
const SIZE_MUL = { s: 0.85, m: 1, l: 1.2 };     // 설정 '캐릭터 크기'
const AREA_W = 0.30, AREA_H = 0.60;              // 모니터 작업 영역 한계
const MIN_SCREEN_W = 172, AREA_W_MAX = 0.45;   // 172: 기본 크기를 80%로 줄인 뒤의 화면 칸(12-12 19:09) // 화면 칸 최소 폭(이름 + % 한 줄) · 그때의 최대 한계
const CHAR_MINI = 0.6;
const HOT_D = 28;                                // 누름 자리 지름
const VIEW_SFX = { r: '', rf: '@rf', f: '@f', fl: '@fl', l: '@l' };
const TURN_PATH = ['r', 'rf', 'f', 'fl', 'l'];   // 돌 때 거쳐 가는 차례(rf·fl = 사이 각도 그림, 있을 때만)


/** 네 점(위왼·위오·아래오·아래왼)에 w×h 판을 얹는 matrix3d (총지휘가 준 식 그대로) */
function homography(w, h, q) {
  const [x0, y0] = q[0], [x1, y1] = q[1], [x2, y2] = q[2], [x3, y3] = q[3];
  const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2, sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3;
  const den = dx1 * dy2 - dx2 * dy1, g = (sx * dy2 - dx2 * sy) / den, hh = (dx1 * sy - sx * dy1) / den;
  const a = x1 - x0 + g * x1, b = x3 - x0 + hh * x3, c = x0, d = y1 - y0 + g * y1, e = y3 - y0 + hh * y3, f = y0;
  return `matrix3d(${[a / w, d / w, 0, g / w, b / h, e / h, 0, hh / h, 0, 0, 1, 0, c, f, 0, 1].join(',')})`;
}

/** 그림 폭(px): 기본 폭 × 설정 × 크기 막대 → 작업 영역 한계 → 화면 칸 최소 폭 → 접기 */
function charWidth(id, info, st, area) {
  const userK = Math.max(0.4, Math.min(1.8, Number(st.widgetScale) || 1));   // 하한 0.4(12-12 23:25)   // 모서리 손잡이로 끈 크기(07:17)
  let W = (CHAR_META[id]?.base || 420) * 0.8 * (SIZE_MUL[st.widgetCharSize] || 1) * userK;   // × 0.8: 기본 크기 줄임(19:09)
  const hasArea = area && area.width > 0 && area.height > 0;
  const ratio = info.crop.w / info.crop.h;
  // 화면 한계: 직접 키웠으면(userK > 1) 그만큼 넓혀 줌(가로 60%·세로 90%까지)
  if (hasArea) W = Math.min(W, area.width * Math.min(0.6, AREA_W * Math.max(1, userK)), area.height * Math.min(0.9, AREA_H * Math.max(1, userK)) * ratio);
  // 화면 칸이 '계정 이름 + 사용률' 한 줄을 다 보일 만큼은 되어야 함(12-12 03:30)
  // 작업 영역 한계로 줄었어도 화면 폭이 MIN_SCREEN_W 밑이면 다시 키움(단 작업 영역 가로 45%까지)
  const q = info.quad, sw = Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]) / info.crop.w;
  if (sw > 0 && userK >= 1) {   // 직접 작게 줄였으면(userK < 1) 그 크기 그대로
    let need = MIN_SCREEN_W / sw;
    // 단 작업 영역 세로 62%는 넘지 않게 — 1366×768 노트북에서 텔레비전이 화면 높이 75%를 차지했음(12-12 검수)
    if (hasArea) need = Math.min(need, area.width * AREA_W_MAX, area.height * 0.62 * ratio);
    W = Math.max(W, need);
  }
  if (!st.widgetCharMini) return Math.round(W);
  // 접기: 0.6배 — 단 크기를 60% 밑으로 줄였어도 접은 모습은 60% 때보다 작아지지 않게(큰 %가 칸을 넘지 않게)
  const floor = (CHAR_META[id]?.base || 420) * 0.8 * (SIZE_MUL[st.widgetCharSize] || 1) * 0.6;
  return Math.round(Math.max(W, floor) * CHAR_MINI);
}

/** 늘리기 아래 끝의 기준 그림 폭 — 크기 막대 40%(접기면 접은 모습의 가장 작은 폭) */
function charMinWidth(id, st) {
  const b = (CHAR_META[id]?.base || 420) * 0.8 * (SIZE_MUL[st.widgetCharSize] || 1);
  return st.widgetCharMini ? b * 0.6 * CHAR_MINI : b * 0.4;
}

const FOLD_ICON = ['M4 14h6v6', 'M20 10h-6V4', 'M14 10l7-7', 'M3 21l7-7'];
const UNFOLD_ICON = ['M14 4h6v6', 'M20 4l-7 7', 'M10 20H4v-6', 'M4 20l7-7'];

/**
 * 캐릭터 위젯 그리기 담당을 만듦 — panel=그릴 상자, onRendered(종류)=그린 뒤·모니터 영역을 받은 뒤 알림, actions=메뉴 단추 동작. 돌려주는 것: prepare · render · axis · insets · bodyBox ·
 *   placeMenu · resizeHost · stretch · swipeZone · setView · blink · walking · hop · doze · view(s) · debug
 */
function createCharacter({ panel, onRendered, actions }) {
  let id = null, info = null, loading = null, failed = false;
  let dom = null;            // { float, walk, pop, body, imgs:[a,b], front, glow:{box,col}, ov, scr, hots }
  let moodUrl = null, glowUrl = null;
  let menuKey = '';          // 메뉴 줄에 지어 둔 내용(접기·고정·운영체제) — 같으면 다시 짓지 않음
  let layoutKey = '', sizeKey = '', fitKey = '', rowsFit = 99, statusFit = 99;
  let lastSt = null, lastData = null;   // 마지막 설정·화면 모양(방향만 바꿀 때 씀)
  let area = null;
  let curMood = 'normal';
  const pose = { view: 'r', blink: false, mid: null };   // mid: 돌고 있는 중간 각도(rf·fl)   // 돌아다니기(widget-pet.js)가 바꿈
  let turnTimer = null;

  // 모니터 작업 영역(크기 한계) — 처음 한 번 묻고, 옮기거나 모니터가 바뀌면 main이 알려 줌
  api.widgetArea?.().then((a) => { if (a) { area = a; onRendered('area'); } }).catch(() => {});
  api.onWidgetArea?.((a) => { area = a; onRendered('area'); });

  async function load(want) {
    id = want; info = null; failed = false; dom = null; moodUrl = null; glowUrl = null; layoutKey = ''; fitKey = '';
    pose.view = 'r'; pose.blink = false;
    const my = (loading = api.widgetCharacter ? api.widgetCharacter(want) : Promise.resolve(null));
    let r = null;
    try { r = await my; } catch { r = null; }
    if (loading !== my) return;
    loading = null;
    info = r; failed = !r;
    if (info) {   // 방향·깜빡임 그림을 미리 풀어 둠(처음 바꿀 때 늦지 않게)
      for (const u of [...Object.values(info.moods || {}), ...Object.values(info.glows || {})]) { const im = new Image(); im.src = u; }
      if (!info.views) info.views = { r: { quad: info.quad, hot: info.hot || {} } };
    }
    onRendered('loaded');
  }

  // ── 방향·그림 고르기 ──────────────────────────────────────
  const baseMood = (m) => (info.moods[m] ? m : 'normal');
  /** 이 표정에서 실제로 보일 방향(그 방향 그림이 없으면 r) */
  function effView(m) {
    const v = pose.mid || pose.view, b = baseMood(m);   // mid = 돌고 있는 중간 각도
    return v === 'r' || (info.views[v] && info.moods[b + VIEW_SFX[v]]) ? v : 'r';
  }
  /** 이 표정에서 쓸 수 있는 방향들 */
  function viewsFor(m) {
    const b = baseMood(m);
    return ['r', 'f', 'l'].filter((v) => v === 'r' || (info.views[v] && info.moods[b + VIEW_SFX[v]]));
  }
  /** 지금 보일 그림 키(표정 + 방향, 깜빡이면 blink) */
  function imageKey(m) {
    const v = effView(m), s = VIEW_SFX[v], b = baseMood(m);
    if (pose.blink && b === 'normal' && info.moods[`blink${s}`]) return `blink${s}`;
    return b + s;
  }

  function build() {
    const imgs = [el('img', { class: 'ch-img on', alt: '', draggable: 'false' }), el('img', { class: 'ch-img', alt: '', draggable: 'false' })];
    // 빛은 색 겹 하나만(상태 색을 전구에 입힘). 빛 번짐 겹(흐림 + screen)과 숨쉬기는 뺌 — 80%를 넘으면 끝없이 다시 그려 무거웠음
    const col = el('div', { class: 'ch-g col' });
    const gbox = el('div', { class: 'ch-glow' }, [col]);
    const scr = el('div', { class: 'ch-scr' });
    const ov = el('div', { class: 'ch-ov' }, [scr]);
    const hots = el('div', { class: 'ch-hots' });
    const menu = el('div', { class: 'ch-menu', role: 'toolbar', 'aria-label': T('위젯 메뉴') });   // 마우스를 올리면 뜨는 메뉴 줄 (06:32·06:33)
    const body = el('div', { class: 'ch-body' }, [...imgs, gbox, ov, hots]);
    const pop = el('div', { class: 'ch-pop' }, [body]);
    const walk = el('div', { class: 'ch-walk' }, [pop]);      // 걷기·통통·졸기 (돌아다니기)
    // 메뉴 줄은 몸(ch-body — 잘라 그림) 밖, 다리 밑 자리에 (12-12 07:15)
    const float = el('div', { class: 'ch-float' }, [walk, menu]);
    pop.addEventListener('animationend', (e) => { if (e.animationName === 'ch-bounce') pop.classList.remove('bounce'); if (e.animationName === 'ch-breath') pop.classList.remove('breath'); });
    walk.addEventListener('animationend', (e) => { if (e.animationName === 'ch-hop' || e.animationName === 'ch-doze') walk.classList.remove('hop', 'doze'); });
    pop.addEventListener('animationend', (e) => { if (e.animationName === 'ch-turn') pop.classList.remove('turn'); });
    dom = { float, walk, pop, body, imgs, front: 0, glow: { box: gbox, col }, ov, scr, hots, menu };
    menuKey = '';   // 새 메뉴 줄 — 버튼을 다시 지음
    shownBase = null;   // 새로 지었으면 바꾸는 과정 없이 바로
    panel.replaceChildren(float);
  }

  // 메뉴는 창 맨 아래가 아니라 '보이는 발' 바로 밑에 붙임 — 크게 하면 그림 아래 투명 여백도 커져 창 아래 끝이
  // 화면 밖으로 나가 메뉴가 머리 위로 뜨던 것(12-12 23:24)을 막음.
  // 발 밑에 메뉴 높이만큼 화면이 없을 때만 머리 위로.
  function placeMenu() {
    if (!dom || !insets) return;
    const r = dom.body.getBoundingClientRect(), fr = dom.float.getBoundingClientRect();
    const feet = r.bottom - insets.b, head = r.top + insets.t;     // 창 안 px
    const mh = dom.menu.offsetHeight || 84, gap = 4;
    const avail = (screen.availTop || 0) + screen.availHeight;
    const up = window.screenY + feet + gap + mh > avail - 2;
    const top = up ? Math.max(2, head - gap - mh) : Math.min(fr.height - mh - 2, feet + gap);
    dom.menu.classList.toggle('up', up);
    dom.menu.style.setProperty('top', `${Math.round(top - fr.top)}px`);
    dom.menu.style.setProperty('bottom', 'auto');
  }

  let insets = null;   // 몸 둘레 투명 여백 {l,t,r,b} (layout이 채움)
  let stretch = { x: 1, y: 1 };   // 지금 쓰는 가로·세로 늘리기(한계 안으로 당긴 값 — widget-resize.js 손잡이가 끌기 시작 값으로 씀)
  /** 그림·빛·화면 판·누름 자리를 놓음 (크기·방향이 바뀔 때만) */
  function layout(st) {
    const W = charWidth(id, info, st, area);
    const v = effView(curMood);
    stretch = WidgetBox.charStretch(st.widgetBox, WidgetBox.charLimits({ W, Wmin: charMinWidth(id, st), ratio: info.crop.w / info.crop.h, area }));
    const sk = `${info.id}|${W}|${stretch.x}|${stretch.y}|${JSON.stringify(info.crop)}|${!!st.widgetCharMini}`;
    const key = `${sk}|${v}`;
    if (key === layoutKey) return;
    const sizeChanged = sk !== sizeKey;
    layoutKey = key; sizeKey = sk;
    if (sizeChanged) fitKey = '';
    const { crop } = info;
    // 가로 sx · 세로 sy 배율 — 늘리지 않았으면 둘이 같음(예전 그대로)
    const s = W / crop.w, sx = s * stretch.x, sy = s * stretch.y;
    // 몸 둘레 투명 여백(창 px) — main이 화면 모서리에 붙일 때 이만큼은 화면 밖으로 나가도 되게 (06:32)
    { const b = info.body || crop;
      insets = { l: Math.max(0, (b.x - crop.x) * sx), t: Math.max(0, (b.y - crop.y) * sy),
        r: Math.max(0, (crop.x + crop.w - b.x - b.w) * sx), b: Math.max(0, (crop.y + crop.h - b.y - b.h) * sy) }; }
    dom.body.style.width = `${Math.round(crop.w * sx)}px`;
    dom.body.style.height = `${Math.round(crop.h * sy)}px`;
    // 그림과 빛 가림판은 늘 같은 크기 → 같은 상자에 100%로 겹침(가로·세로를 따로 늘이면 그림이 그만큼 찌그러짐 — 12-16)
    for (const n of [...dom.imgs, dom.glow.box]) {
      n.style.width = `${info.w * sx}px`; n.style.height = `${info.h * sy}px`;
      n.style.left = `${-crop.x * sx}px`; n.style.top = `${-crop.y * sy}px`;
    }
    // 화면 판: r 방향 칸의 실제 크기로 짓고(방향이 바뀌어도 글이 다시 흐르지 않게) 그 방향 칸에 원근만
    //   늘린 그림에서도 칸 크기(Wd×Hd)를 늘어난 네 점으로 재므로 판 배율 ≈ 1 → 글은 찌그러지지 않고 칸에 맞춰 다시 흐름
    const toBox = (quad) => quad.map(([x, y]) => [(x - crop.x) * sx, (y - crop.y) * sy]);
    const q0 = toBox(info.quad), q = toBox(info.views[v].quad);
    const len = (p, r) => Math.hypot(r[0] - p[0], r[1] - p[1]);
    const Wd = Math.round((len(q0[0], q0[1]) + len(q0[3], q0[2])) / 2);
    const Hd = Math.round((len(q0[0], q0[3]) + len(q0[1], q0[2])) / 2);
    dom.scr.style.width = `${Wd}px`;
    dom.scr.style.height = `${Hd}px`;
    // 작은 화면 칸(12-13 04:06 ·
    //   04:07) — 글씨를 칸 크기에 맞춰 0.75배까지 줄이고(읽히는 아래 끝은 지킴),
    //   그래도 좁으면 덜 중요한 것부터 뺌(12-12 23:25의 단계를 줄인 글씨 기준으로):
    //   s  — 윗줄은 화면 이름·쪽만(시각 뺌), 아랫줄(작업 중·갱신 주기) 뺌
    //   xs — 사용량 목록은 윗줄도 빼고, 계정 줄은 이름 한 줄 + % 한 줄
    const fz = Math.max(0.75, Math.min(1, Wd / 200, Hd / 130));
    dom.fz = Math.round(fz * 100) / 100;
    const px = (v, lo) => `${Math.round(Math.max(lo, v * fz) * 2) / 2}px`;
    dom.scr.style.setProperty('--ch-top', px(11, 9));
    dom.scr.style.setProperty('--ch-name', px(13, 10.5));
    dom.scr.style.setProperty('--ch-pct', px(14, 11));
    dom.scr.style.setProperty('--ch-small', px(11, 9));
    const We = Wd / fz, He = Hd / fz;   // 글씨를 줄인 만큼 칸이 넓은 셈
    const tier = We < 116 || He < 76 ? 'xs' : We < 160 || He < 104 ? 's' : '';
    if (tier) dom.scr.dataset.fit = tier; else delete dom.scr.dataset.fit;
    // 달력 날짜판(6줄)은 칸 높이 150px 밑이면 숫자가 겹침(아래 진행 막대 자리까지 — 12-13) → 그때는 '다음: …' 줄만 크게
    if (Hd < 150) dom.scr.dataset.short = '1'; else delete dom.scr.dataset.short;
    dom.scr.style.setProperty('--ch-big', `${Math.round(Math.max(22, Math.min(40, Hd * 0.26)))}px`);
    dom.scr.style.setProperty('--ch-head', `${Math.round(Math.max(14, Math.min(19, Hd * 0.13)))}px`);
    dom.scr.style.setProperty('--ch-mini', `${Math.round(Math.max(18, Math.min(56, Hd * 0.42)))}px`);
    if (!sizeChanged) {   // 방향만 바뀜 → 원근을 0.2초에
      dom.ov.classList.add('turning');
      clearTimeout(turnTimer);
      turnTimer = setTimeout(() => dom && dom.ov.classList.remove('turning'), 260);
    }
    dom.ov.style.setProperty('transform', homography(Wd, Hd, q));   // CSP: style 속성 대신 CSSOM
    dom.scrSize = { Wd, Hd };
    placeMenu();   // 크기가 바뀌면 메뉴도 새 발 밑으로(창 자리는 main이 옮긴 뒤 widget-live.js reportSize가 다시 봄)
    // 누름 자리 (그 방향 것)
    const hot = info.views[v].hot || {};
    const d = Math.round(HOT_D * (st.widgetCharMini ? 0.75 : 1));
    const spot = (pt, title, fn, extra = '') => {
      const b = el('button', { class: `ch-hot ${extra}`, type: 'button', title, 'aria-label': title, 'data-label': title });
      b.style.width = `${d}px`; b.style.height = `${d}px`;
      b.style.left = `${(pt[0] - crop.x) * sx - d / 2}px`;
      b.style.top = `${(pt[1] - crop.y) * sy - d / 2}px`;
      b.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
      return b;
    };
    const spots = [];
    if (hot.dial) spots.push(spot(hot.dial, T('다음 화면 ›'), () => actions.flip(1), 'dial'));
    if (hot.fold) spots.push(spot(hot.fold, st.widgetCharMini ? T('펴기') : T('접기 (캐릭터만)'), actions.toggleMini, 'fold'));
    (hot.lamps || []).forEach((pt, i) => spots.push(spot(pt, T('{0}번째 계정 세션', [i + 1]), () => actions.gotoAccount(i), 'lamp')));
    dom.hots.replaceChildren(...spots);
  }

  // ── 사건 표정 덮어쓰기 (12-12 07:2x 고른 표) ───────────────
  //   답 옴·충전 = 기쁨 4초 · 50~70% = 놀람 3초 · 오래 작업 중 = 땀 3초 (사건이 올 때 한 번)
  //   임박 = 땀 · 한도 = 지침 · 로그인 풀림 = 무표정 — 그 알림이 화면에 떠 있는 동안
  const EVENT_MOOD = { reply: ['happy', 4000], reset: ['happy', 4000], 'usage-info': ['surprised', 3000], stuck: ['warn', 3000] };
  const SHOWING_MOOD = { 'usage-warn': 'warn', limit: 'limit', 'login-lost': 'login' };
  let overlay = null;   // { mood, until }
  function moodFor(view, ch, fresh) {
    if (fresh && EVENT_MOOD[fresh.type]) {
      const [m, ms] = EVENT_MOOD[fresh.type];
      overlay = { mood: m, until: Date.now() + ms };
      setTimeout(() => onRendered('mood'), ms + 30);   // 끝나면 다시 그려 기본 표정으로
    }
    if (overlay && Date.now() < overlay.until) return overlay.mood;
    overlay = null;
    if (ch && ch.screen === 'event' && ch.event && SHOWING_MOOD[ch.event.type]) return SHOWING_MOOD[ch.event.type];
    return view.mood || 'normal';
  }

  // ── 표정이 바뀌는 과정 (07:2x "중간 표정까지 렌더") ──────────────
  //   r 방향이고 중간 그림이 있으면: 지금 표정 → 지금-half → 새-half → 새 표정(한 장에 90ms 안팎, 마지막은 0.26초 겹침)
  //   중간 그림이 없거나 다른 방향이면 0.5초 겹쳐 바꿈. 바뀌는 순간 몸이 살짝 숨 고르기(ch-pop.breath)
  let shownBase = null, morphTok = 0;
  const halfKey = (m) => (info.moods[`${m}-half`] ? `${m}-half` : null);
  function morphTo(target) {
    const from = shownBase;
    shownBase = target;
    const tok = ++morphTok;
    const v = effView(target);
    const steps = [];
    if (from && from !== target && v === 'r' && !reduce()) {
      const a = halfKey(baseMood(from)), b = halfKey(baseMood(target));
      if (a) steps.push(a);
      if (b && b !== a) steps.push(b);
    }
    if (from && from !== target && dom) { dom.pop.classList.remove('breath'); void dom.pop.offsetWidth; dom.pop.classList.add('breath'); }
    const next = () => {
      if (tok !== morphTok || !ready()) return;
      const k = steps.shift();
      if (k) { showUrl(info.moods[k], 90); setTimeout(next, 95); return; }
      applyImage(false, from && from !== target ? (steps.length === 0 && v === 'r' && halfKey(baseMood(target)) ? 260 : 500) : null);
    };
    next();
  }
  const reduce = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  /**
   * 그림 바꾸기의 겹침: 옛 그림(front)은 진한 채로 두고 새 그림(back)을 그 위에 놓아 진하게 → 끝나면 옛 그림을 바로 지움.
   *   예전엔 둘을 반반 겹쳐(옛 것 흐려짐 + 새 것 진해짐) 중간에 몸이 비쳐 보여 '움직일 때 깜박임'으로 보였음 (12-12 19:09)
   */
  let layerTimer = 0;
  function layerSwap(back, front, ms) {
    clearTimeout(layerTimer); layerTimer = 0;
    if (front.nextSibling !== back) dom.body.insertBefore(back, front.nextSibling);   // 새 그림을 위로(빛·화면 겹보다는 아래)
    back.classList.remove('nofade'); void back.offsetWidth;   // '꺼진 채'를 먼저 굳혀야 아래의 진해지기가 움직임으로 보임
    back.classList.add('on');
    if (!ms) { front.classList.remove('on'); return; }
    layerTimer = setTimeout(() => { layerTimer = 0; front.classList.add('nofade'); front.classList.remove('on'); requestAnimationFrame(() => front.classList.remove('nofade')); }, ms + 20);
  }
  /**
   * 앞 겹침이 아직 안 끝났는데 다음 그림이 오면: 먼저 마무리 — 위 그림은 바로 진하게, 밑 그림은 바로 끔.
   *   (중간 표정은 0.09초마다 오는데 마무리 타이머는 0.11초 → 두 그림이 다 켜진 채 밑 그림의 주소부터 바뀌어
   *    겹침 없이 툭 바뀌거나 빈 장면이 비칠 수 있었음 — 12-12 제미나이 검수 9번)
   */
  function settleSwap() {
    if (!layerTimer || !dom) return;
    clearTimeout(layerTimer); layerTimer = 0;
    const top = dom.imgs[dom.front], under = dom.imgs[1 - dom.front];
    top.classList.add('nofade'); under.classList.add('nofade');
    top.classList.add('on'); under.classList.remove('on');
    void top.offsetWidth;
    top.classList.remove('nofade');   // under의 nofade는 layerSwap이 뗌
  }

  /** 그림 하나를 겹쳐 보이기(ms = 겹치는 시간) — 중간 그림용 */
  function showUrl(url, ms) {
    settleSwap();
    if (!url || url === moodUrl) return;
    dom.body.style.setProperty('--fade', `${ms}ms`);
    moodUrl = url;
    const back = dom.imgs[1 - dom.front], front = dom.imgs[dom.front];
    const swap = () => { if (moodUrl !== url) return; back.onload = null; layerSwap(back, front, ms); dom.front = 1 - dom.front; };
    if (back.getAttribute('src') === url && back.complete) { swap(); return; }
    back.onload = swap; back.src = url;
  }

  /** 그림 바꾸기 — 뒤 그림에 새 것을 풀고 겹쳐 바꿈(instant면 바로). 빛 가림판도 그 그림 것으로. fadeMs: 겹치는 시간 */
  function applyImage(instant = false, fadeMs = null) {
    if (dom) dom.body.style.setProperty('--fade', `${fadeMs || 200}ms`);
    const k = imageKey(curMood);
    const url = info.moods[k] || info.moods.normal;
    const gk = info.glows[k] ? k : `normal${VIEW_SFX[effView(curMood)]}`;
    const glow = info.glows[gk] || null;
    if (glow !== glowUrl) {
      glowUrl = glow;
      const v = glow ? `url("${glow}")` : 'none';
      dom.glow.col.style.setProperty('-webkit-mask-image', v);
      dom.glow.col.style.setProperty('mask-image', v);
      dom.glow.box.hidden = !glow;   // 가림판이 없으면 색 겹 없이
    }
    if (url === moodUrl) return;
    moodUrl = url;
    settleSwap();
    const back = dom.imgs[1 - dom.front], front = dom.imgs[dom.front];
    if (!front.getAttribute('src')) { front.src = url; return; }
    if (front.getAttribute('src') === url) { back.onload = null; return; }   // 바꾸려던 것을 되돌림(깜빡임 끝 등)
    const swap = () => {
      if (moodUrl !== url) return;
      back.onload = null;
      dom.body.classList.toggle('snap', instant);
      layerSwap(back, front, instant ? 0 : (fadeMs || 200));
      dom.front = 1 - dom.front;
      if (instant) requestAnimationFrame(() => requestAnimationFrame(() => dom && dom.body.classList.remove('snap')));
    };
    back.onerror = () => { if (url !== info.moods.normal) { moodUrl = null; curMood = 'normal'; applyImage(); } };
    if (back.getAttribute('src') === url && back.complete) { swap(); return; }
    back.onload = swap;
    back.src = url;
  }

  /** 빛 색: 한도 = off · 로그인 = login · 그 밖 = 급한 계정 사용률 단계 */
  function setGlow(view) {
    // 급한 계정이 본체에서 빠진 Higgsfield면(창 쪽에만 — 12-16 05:30) 남은 계정 가운데 가장 많이 쓴 것으로 빛 색을 정함
    const a = view.accounts.find((x) => x.id === view.urgentId) || (view.urgentId ? [...view.accounts].sort((x, y) => y.urgency - x.urgency)[0] : null);
    const p = a ? Math.max(a.p5 ?? -1, a.pw ?? -1) : -1;
    const g = view.mood === 'login' ? 'login' : view.mood === 'limit' ? 'off' : p >= 0 ? level(p).split(' ')[0] : 'off';
    dom.body.dataset.glow = g;
    // 계정 불(lamps): 계정 상태 색 작은 빛 점
    const lamps = dom.hots.querySelectorAll('.ch-hot.lamp');
    lamps.forEach((b, i) => {
      const acc = Screens.pagesOf(view)[i];   // 불 하나 = 넘겨 보는 계정 쪽 하나
      const lp = acc ? Math.max(acc.p5 ?? -1, acc.pw ?? -1) : -1;
      b.dataset.lv = !acc ? '' : acc.login ? 'off' : acc.limited ? 'lim' : lp >= 0 ? level(lp).split(' ')[0] : 'off';
      b.title = acc ? T('{0} 세션 보기', [acc.name]) : T('계정 없음');
    });
  }

  /** 목록 한 화면에 들어가는 줄 수(크기·계정 수가 바뀔 때만 재 봄) */
  /**
   * 한 화면에 다 보이는 줄 수 재기 — 사용량 목록(rowsFit)·작업 현황(statusFit).
   *   진행 막대 자리도 함께 둔 채 잼(막대가 붙어도 줄이 잘리지 않게). 줄이 넘치면 아래 줄(data-opt) 없이.
   */
  function measure(view) {
    // 글꼴이 다 풀리기 전·뒤로 줄 높이가 달라짐 → 글꼴 상태도 열쇠에(풀리기 전에 잰 줄 수로 '외 2개'가 남던 것, 12-13)
    const key = `${sizeKey}|${view.accounts.length}|${Screens.listOf(view).length}|${document.fonts?.status || ''}`;
    if (key === fitKey) return;
    fitKey = key;
    const fakeProg = Screens.progress({ seq: [{ id: 'home', n: 1 }, { id: 'account', n: 1 }], rot: 0, sub: 0, held: true });   // '▸ 다음' 글까지 든 가장 높은 꼴로
    const count = (probe) => {
      if (fakeProg) probe.append(fakeProg.cloneNode(true));
      dom.scr.replaceChildren(probe);
      const rows = probe.querySelector('.sc-rows');
      for (const o of probe.querySelectorAll('[data-opt]')) if (rows && rows.scrollHeight > rows.clientHeight + 1) o.remove();
      return Math.max(1, rows ? Screens.countFit(rows) : 1);
    };
    rowsFit = count(Screens.home(view));
    statusFit = count(Screens.status(view));
  }
  /** 화면마다 쪽 수(widget-channel setGroups) */
  const groupsOf = (view) => ({
    home: Math.max(1, Math.ceil(Screens.listOf(view).length / rowsFit)),
    status: Math.max(1, Math.ceil(view.accounts.length / statusFit)),
    account: Screens.accountList(view).length,
    higgs: (view.higgs || []).length,   // Higgsfield 화면 — '위젯만'일 때만 쪽이 생김(12-16 05:30)
  });

  /**
   * 준비 — 그림 정보·크기·줄 수. 돌려줌: { ready: true|false|null, groups }
   *   false = 불러오는 중(다 오면 다시 그림) · null = 그림이 없음(목록 모양으로 대신)
   *   groups = 사용량 목록 묶음 수(목록은 넘기기 페이지 하나, 그 안에서 묶음이 저절로 넘어감)
   */
  function prepare(view, st) {
    const want = CHAR_META[st.widgetChar] ? st.widgetChar : 'battery';
    if (want !== id) { load(want); return { ready: false, groups: 1 }; }
    if (failed) return { ready: null, groups: 1 };
    if (!info) return { ready: false, groups: 1 };
    curMood = shownBase || view.mood || 'normal';   // 크기·자리 재기는 지금 보이는 표정으로(바꾸기는 render가)
    lastSt = st;
    if (!dom || !panel.contains(dom.float)) { build(); layoutKey = ''; sizeKey = ''; fitKey = ''; moodUrl = null; glowUrl = null; }
    layout(st);
    if (st.widgetCharMini) return { ready: true, groups: 1 };
    measure(view);
    return { ready: true, groups: groupsOf(view) };
  }

  /** 그리기 (prepare가 ready일 때). 채널 페이지 0 = 돌리기 화면, 1..n = 계정 세션, 그 뒤 = 달력 */
  function render(view, ch, st, fresh, listFlip) {
    curMood = moodFor(view, ch, fresh);
    lastData = view;
    if (curMood !== shownBase) morphTo(curMood); else applyImage();
    setGlow(view);
    const axis = (CHAR_META[id] || {}).axis || 'x';
    const mini = !!st.widgetCharMini;
    panel.classList.toggle('mini', mini);
    panel.classList.toggle('roam', st.widgetRoam !== false);   // 걷기 흔들림 자리
    dom.pop.classList.toggle('shake', view.mood === 'warn');
    if (fresh && fresh.type === 'reply') {
      dom.pop.classList.remove('bounce'); void dom.pop.offsetWidth; dom.pop.classList.add('bounce');
    }
    const n = Screens.pagesOf(view).length;   // 넘겨 보는 계정 쪽 수('한도·세션'에서 켠 계정만)
    const g = groupsOf(view), sub = ch.sub || 0;
    const pageOf = (id, per) => ({ from: Math.min(sub, g[id] - 1) * per, count: per, pageNo: Math.min(sub, g[id] - 1), pages: g[id] });
    const screen = mini ? Screens.mini(view, ch.event)
      : ch.screen === 'event' ? Screens.event(ch.event, view)
      : ch.screen === 'calendar' || (ch.screen === 'page' && ch.page > n) ? Screens.calendar(view)
      : ch.screen === 'page' ? Screens.page(view, ch.page, axis, ch.page, n + 2)
      : ch.screen === 'account' ? Screens.account(view, Math.min(sub, Math.max(0, g.account - 1)))
      : ch.screen === 'higgs' ? Screens.higgs(view, Math.min(sub, Math.max(0, g.higgs - 1)))
      : ch.screen === 'status' ? Screens.status(view, pageOf('status', statusFit))
      : Screens.home(view, pageOf('home', rowsFit));
    // 돌리기 화면이면 아래에 진행 막대(지금 어디 · 다음이 무엇) — 12-13
    if (!mini && ch.screen !== 'event') { const pr = Screens.progress(ch); if (pr) screen.append(pr); }   // 세션 화면(page)은 돌아가기까지
    // 메뉴 줄(마우스를 올리면 몸 아래쪽에 뜸): [‹ 이전][다음 ›] · [고정][접기] · [창으로] — 글자를 붙여 무슨 단추인지 보이게
    //   예전의 화면 칸 오른쪽 위 작은 단추 셋은 이 줄로 옮김(화면 글 자리도 넓어짐)
    const btns = [];
    // 메뉴는 내용이 바뀔 때만 다시 지음(12-15 19:31)
    //   예전엔 그릴 때마다(상태가 올 때마다) 단추를 새로 만들어, 마우스 밑 단추가 바뀌며 깜빡이고 누름이 끊겼음.
    //   막대 값(크기·투명도)은 widget-live.js render가 그린 뒤 다시 채움(showBar).
    const mkey = `${mini ? 1 : 0}|${st.widgetOnTop === false ? 0 : 1}|${document.documentElement.dataset.platform || ''}`;
    if (mkey !== menuKey) { menuKey = mkey; dom.menu.replaceChildren(...menuButtons(mini)); }
        const oldRows = listFlip ? dom.scr.querySelector('.sc-home .sc-rows') : null;
    dom.scr.dataset.btns = String(btns.length);
    dom.scr.replaceChildren(screen, ...btns, ...screenArrows());
    Screens.fit(dom.scr);
    if (oldRows) Screens.slideRows(oldRows, dom.scr.querySelector('.sc-home .sc-rows'));
  }

  /** 메뉴 — 첫 줄: 고정·접기·설정·창으로 / 둘째 줄: 크기 막대(접었을 땐 없음). 넘기기는 화면 위 화살표 */
  function menuButtons(mini) {
    const mk = (cls, label, text, fn, kids) => {
      const b = el('button', { class: `ch-mb ${cls}`, type: 'button', title: label, 'aria-label': label }, kids || [el('span', { class: 'mb-t', text })]);
      b.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
      return b;
    };
    const out = [];
    if (!mini) {
      const b = actions.topBtn?.('ch-mb');   // 항상 위(12-18 — 전에는 화면 고정. '이 화면 유지'는 화면 아래 진행 줄에)
      if (b) { b.append(el('span', { class: 'mb-t', text: T('위 고정') })); out.push(b); }
    }
    out.push(mk('fold', mini ? T('펴기') : T('접기 (캐릭터만)'), '', actions.toggleMini, [icon(mini ? UNFOLD_ICON : FOLD_ICON, 11), el('span', { class: 'mb-t', text: mini ? T('펴기') : T('접기') })]));
    out.push(el('i', { class: 'mb-sep' }));
    if (actions.settingsBtn) { const g = actions.settingsBtn('ch-mb'); g.append(el('span', { class: 'mb-t', text: T('설정') })); out.push(g); }   // 위젯 설정(22:26)
    if (actions.toHub) out.push(mk('hub', T('허브 창으로 (두 번 누르기)'), T('허브로'), actions.toHub));
    if (actions.closeWidget) out.push(mk('close', T('위젯 닫기 (트레이에서 다시 띄울 수 있어요)'), T('닫기'), actions.closeWidget));   // ✕(12-18)
    const rows = [el('div', { class: 'mb-row' }, out)];
    if (!mini && actions.sizeBars) rows.push(...actions.sizeBars());   // 크기·투명도 끌기 막대(19:08 · 22:26)
    return rows;
  }

  /** 화면 위 넘기기 화살표 — 화면에 마우스를 올리면 좌우(축이 'y'인 캐릭터는 위아래)에 뜸 (12-12 19:09) */
  function screenArrows() {
    const y = ((CHAR_META[id] || {}).axis || 'x') === 'y';
    return [[-1, y ? '▲' : '‹', T('이전 화면')], [1, y ? '▼' : '›', T('다음 화면')]].map(([d, t, label]) => {
      const b = el('button', { class: `scr-arrow ${d < 0 ? 'prev' : 'next'}${y ? ' y' : ''}`, type: 'button', title: label, 'aria-label': label, text: t });
      b.addEventListener('click', (e) => { e.stopPropagation(); actions.flip(d); });
      b.addEventListener('pointerdown', (e) => e.stopPropagation());
      return b;
    });
  }

  // ── 돌아다니기가 부르는 것들 (widget-pet.js) ────────────────
  const ready = () => !!(info && dom);
  /** 보는 방향 바꾸기(그 방향 그림이 없으면 r 그대로) */
  //   그림이 세 방향(왼쪽 사선·정면·오른쪽 사선)뿐이라 사이 각도가 없음 → 그냥 겹쳐 바꾸면 '훅' 바뀌어 보임
  //   우선: 몸을 살짝 좁혔다 펴는 움직임(0.24초) 한가운데에서 그림을 바꿔 '몸을 트는' 것처럼 — 진짜로 돌리려면 사이 각도 렌더가 필요(남은일)
  let turnTok = 0;
  const TURN_FRAME_MS = 75;   // 사이 각도 한 장이 머무는 시간
  function setView(v) {
    if (!['r', 'f', 'l'].includes(v) || pose.view === v) return;
    const from = pose.view;
    pose.view = v;
    if (!ready() || !lastSt) return;
    const tok = ++turnTok;
    // 사이 각도 그림이 있으면(12-13 렌더) 몸을 좁히는 흉내 대신 실제로 거쳐 돌아감: r → rf → f → fl → l
    const b = baseMood(curMood);
    const has = (x) => x === 'r' || (info.views[x] && info.moods[b + VIEW_SFX[x]]);
    const i0 = TURN_PATH.indexOf(from), i1 = TURN_PATH.indexOf(v), d = Math.sign(i1 - i0);
    const frames = [];
    for (let i = i0 + d; d && i !== i1; i += d) if (has(TURN_PATH[i])) frames.push(TURN_PATH[i]);   // r → l 이면 rf · f · fl 을 거침
    if (frames.length && !reduce()) {
      frames.push(null);   // 끝 = 정한 방향
      let k = 0;
      const next = () => {
        if (tok !== turnTok || !ready() || !lastSt) { pose.mid = null; return; }
        pose.mid = frames[k] || null;
        layout(lastSt);
        applyImage(true);
        if (lastData) setGlow(lastData);
        if (++k < frames.length) setTimeout(next, TURN_FRAME_MS);
      };
      next();
      return;
    }
    pose.mid = null;
    const show = () => {
      if (tok !== turnTok || !ready() || !lastSt) return;
      layout(lastSt);
      applyImage(false, 110);
      if (lastData) setGlow(lastData);   // 누름 자리를 새로 놓았으니 계정 불 색도
    };
    if (reduce()) { show(); return; }
    dom.pop.classList.remove('turn'); void dom.pop.offsetWidth; dom.pop.classList.add('turn');
    setTimeout(show, 85);
  }
  /** 깜빡임 — ms 뒤 눈을 뜸(평소 표정·그 방향 blink 그림이 있을 때만) */
  function blink(ms = 120) {
    if (!ready() || pose.blink || baseMood(curMood) !== 'normal' || !info.moods[`blink${VIEW_SFX[effView(curMood)]}`]) return false;
    pose.blink = true; applyImage(true);
    setTimeout(() => { pose.blink = false; if (ready()) applyImage(true); }, ms);
    return true;
  }
  function walking(on, speed = 45) {
    if (!ready()) return;
    dom.walk.style.setProperty('--walk-ms', `${Math.round(Math.max(280, Math.min(620, 24000 / Math.max(20, speed))))}ms`);
    dom.walk.classList.toggle('on', !!on);
  }
  const once = (cls) => { if (!ready()) return; dom.walk.classList.remove('hop', 'doze'); void dom.walk.offsetWidth; dom.walk.classList.add(cls); };

  return {
    prepare, render,
    axis: () => ((CHAR_META[id] || {}).axis || 'x'),
    /** 몸 둘레 투명 여백(창 px) — widget-live.js reportSize가 main에 */
    insets: () => insets,
    /** 보이는 몸 상자(창 안 px: l·t·r·b) — 그림 상자 위치에서 투명 여백을 뺌. 창 둘레 여백·메뉴 자리도 '밖'으로 셈 */
    bodyBox: () => {
      if (!dom || !insets) return null;
      const r = dom.body.getBoundingClientRect();
      return { l: r.left + insets.l, t: r.top + insets.t, r: r.right - insets.r, b: r.bottom - insets.b };
    },
    /** 메뉴 줄: 화면 아래 끝에 붙어 다리 밑 자리가 화면 밖이면 몸 위로 올려 띄움 */
    placeMenu,
    /** 가로·세로 손잡이(widget-resize.js)를 얹을 곳 — 그림 상자(ch-body) · 그 안 보이는 몸 둘레 여백 · 누름 자리 겹(손잡이는 그 밑에) */
    resizeHost: () => (dom && insets ? { host: dom.body, before: dom.hots, ins: insets } : null),
    stretch: () => ({ ...stretch }),
    swipeZone: (target) => !!(dom && target.closest && target.closest('.ch-scr')),
    setView, blink, walking,
    hop: () => once('hop'),
    doze: () => once('doze'),
    view: () => (info ? effView(curMood) : 'r'),
    views: () => (info ? viewsFor(curMood) : ['r']),
    /** 시험: 지금 크기·줄 수·방향 */
    debug: () => ({
      id, width: dom ? dom.body.offsetWidth : 0, height: dom ? dom.body.offsetHeight : 0, stretch, tier: dom?.scr.dataset.fit || '', screen: dom?.scrSize,
      rowsFit, statusFit, fz: dom?.fz, area, view: info ? effView(curMood) : null, views: info ? viewsFor(curMood) : [],
      img: moodUrl && moodUrl.split('/').pop().split('?')[0],
    }),
  };
}
