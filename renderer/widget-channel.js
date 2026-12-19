'use strict';
/**
 * renderer/widget-channel.js — 위젯 화면 차례 정하기 (12-12, 12-13 다시 짬)
 *
 *   돌리기
 *     켠 화면(widgetScreens 차례)을 '쪽' 단위로 한 줄로 세움 — 예) 사용량 1/2 → 사용량 2/2 → 작업 현황 → 달력 → 처음으로.
 *     쪽마다 그 화면에 정한 시간(sec, 기본 8초)만큼 똑같이 머묾. 화면이 쪽 몇 개인지는 담는 쪽이 setGroups로 알려 줌
 *     (사용량·작업 현황은 한 화면에 다 들어가는 줄 수로 나눔, 달력은 1쪽).
 *     화면 아래 진행 막대(widget-screens.js progress)가 이 줄을 그대로 보여 줌 → 지금 어디인지·다음이 무엇인지 보임.
 *   넘기기(화살표·끝 띠·휠·키): 같은 줄에서 앞·뒤 쪽으로. 넘긴 쪽부터 다시 같은 간격으로 돎.
 *   계정 세션 화면(page 1..n): 계정 줄을 누르면 들어감. 그 안에서 넘기면 다른 계정(0이면 돌리기로 돌아옴).
 *     30초 손대지 않으면 돌리기로 — 떠났던 쪽부터 이어서.
 *   사건(알림·경고): 끼어들어 정한 시간 보이고, 끝나면 보던 쪽부터 이어서(처음으로 되돌리지 않음).
 *     겹치면 우선순위 순 대기열. 더 급한 사건이 오면 지금 것을 끊고 먼저.
 *   화면 고정(hold): 돌리기 없이 그 쪽 그대로(사건은 잠깐 끼어들고 돌아옴).
 *   기본 화면(widgetHome): 위젯을 켰을 때·Esc·차례를 바꿨을 때 여기서 시작.
 *
 *   current() → { screen: 'home'|'status'|'calendar'|'page'|'event', page, event, sub(그 화면의 쪽), groups(그 화면 쪽 수),
 *                 seq:[{id, n}], rot(seq 안 화면 번호), slideAt, slideMs }
 *   onChange(info) — 다시 그리라는 뜻. info.newEvent = 방금 나타난 사건 · info.listFlip = 같은 화면 안에서 쪽이 저절로 넘어감
 *   시험(test/channel.test.js): { clock, autoTick:false }로 만들고 tick()을 직접 부름
 *
 * 실리는 곳: widget.html <script> 14개 가운데 5째(앞 widget-screens.js · 뒤 widget-box.js)
 *   node에서도 require함: test/channel.test.js · test/widget-box.test.js
 * 전역으로 내놓는 이름(함수): createChannel
 * 전역으로 내놓는 이름(값): CHANNEL_SCREENS · PER_ACCOUNT · DEFAULT_SEC
 *   node에서는 module.exports = { createChannel, CHANNEL_SCREENS, DEFAULT_SEC }
 * 조심할 것: 시각은 만들 때 받은 clock으로만(시험이 가짜 시계로 돌림). 화면 이름은 src/store.js SCREEN_IDS · settings-lists.js WSCREEN_NAMES와 같게.
 */
// 화면들(src/store.js SCREEN_IDS 와 같게) — 12-13 10:12
//   home 사용량(계정 목록) · account 계정별 한도+세션(한 쪽 = 계정 하나) · calendar 달력 · status 작업 현황(기본 끔)
//   higgs Higgsfield(12-16 05:30) — '위젯만'일 때만 쪽이 생김(쪽 수 = Higgsfield 계정 수, 아니면 0이라 돌리기에서 빠짐)
const CHANNEL_SCREENS = ['home', 'account', 'calendar', 'status', 'higgs'];
const PER_ACCOUNT = ['home', 'status', 'account', 'higgs'];   // 쪽 수를 담는 쪽이 알려 주는 화면
const DEFAULT_SEC = 12;

/**
 * 위젯 화면 차례(채널) 상태기계를 만듦 — 돌리기 · 넘기기 · 사건(알림) 끼어들기 · 화면 고정을 맡음. 돌려주는 것: tick · setOptions · setGroups · push · flip · current 등(규칙은 파일 머리). clock ·
 *   autoTick은 시험이 가짜 시계로 돌리려고 받음
 */
function createChannel({ onChange, idleMs = 30000, tickMs = 250, clock = () => Date.now(), autoTick = true }) {
  let page = 0, pages = 1;
  let rot = 0, sub = 0, slideAt = clock();
  const groupsBy = { home: 1, status: 1, account: 1, calendar: 1, higgs: 0 };   // 0쪽이면(세션 있는 계정이 없으면) 돌리기에서 빠짐
  let ev = null, queue = [], evTimer = null;
  let lastTouch = 0;
  const opt = { alerts: true, hold: false, alertMs: 0, home: 'home', screens: CHANNEL_SCREENS.map((id) => ({ id, on: true, sec: DEFAULT_SEC })) };

  /** 돌리기 차례(켠 화면, 기본 화면은 늘 들어감) */
  const rotList = () => {
    const list = opt.screens.filter((x) => (x.on || x.id === opt.home) && CHANNEL_SCREENS.includes(x.id) && (x.id === opt.home || (groupsBy[x.id] ?? 1) > 0));
    return list.length ? list : [{ id: 'home', sec: DEFAULT_SEC }];
  };
  const homeIdx = () => Math.max(0, rotList().findIndex((x) => x.id === opt.home));
  const gOf = (id) => Math.max(1, groupsBy[id] || 1);
  const totalSlides = () => rotList().reduce((s, x) => s + gOf(x.id), 0);
  /** 지금 쪽이 머무는 시간 */
  const slideMs = () => ((rotList()[rot] || {}).sec || DEFAULT_SEC) * 1000;
  /** 기본 화면 첫 쪽으로 */
  function toHome(now = clock()) { page = 0; rot = homeIdx(); sub = 0; slideAt = now; }
  /** 줄에서 d(+1·-1)쪽 옮김 → 같은 화면 안에서 옮겼으면 true */
  function step(d, now = clock()) {
    const list = rotList();
    if (rot >= list.length) { rot = homeIdx(); sub = 0; }
    let r = rot, s = sub + d;
    if (s >= gOf(list[r].id)) { r = (r + 1) % list.length; s = 0; }
    else if (s < 0) { r = (r - 1 + list.length) % list.length; s = gOf(list[r].id) - 1; }
    const same = r === rot;
    rot = r; sub = s; slideAt = now;
    return same;
  }

  function show(next) {
    clearTimeout(evTimer);
    ev = next || null;
    if (ev) {
      // 머무는 시간: 설정(alertMs, 기본 60초)이 있으면 그것, 없으면 사건마다 정한 값 — 화면이 남은 초를 그리도록 시작·길이를 붙여 둠
      const ms = opt.alertMs || ev.ms || 6000;
      ev.shownAt = clock(); ev.showMs = ms;
      evTimer = setTimeout(() => { slideAt = clock(); show(queue.shift()); }, ms);   // 끝나면 보던 쪽부터 이어서
    }
    onChange({ newEvent: ev });
  }

  /** 시간 흐름 — 세션 화면에서 돌아오기 · 쪽 넘기기 */
  function tick() {
    const now = clock();
    if (opt.hold) return;   // 화면 고정: 그대로
    if (rot >= rotList().length) { rot = homeIdx(); sub = 0; slideAt = now; }
    if (page > 0 && now - lastTouch > idleMs) { page = 0; slideAt = now; onChange({}); return; }
    if (ev || page !== 0) return;
    if (totalSlides() > 1 && now - slideAt >= slideMs()) {
      const same = step(1, now);
      onChange(same ? { listFlip: true } : {});
    }
  }
  if (autoTick) setInterval(tick, tickMs);

  return {
    tick,
    /** { alerts, hold, alertMs, home, screens:[{id,on,sec}] } — 차례·기본 화면이 바뀌면 기본 화면부터 */
    setOptions(o) {
      const before = JSON.stringify([opt.home, opt.screens]);
      Object.assign(opt, o);
      if (JSON.stringify([opt.home, opt.screens]) !== before && page === 0 && !ev) toHome();
      if (!opt.alerts && (ev || queue.length)) { queue = []; show(null); }
    },
    setPages(n) { pages = Math.max(1, n); if (page >= pages) page = 0; },
    /** 화면마다 쪽 수 — 숫자 하나면 사용량 목록 것(목록 위젯), 아니면 { home, status, account } */
    setGroups(g) {
      const o = typeof g === 'object' && g ? g : { home: g };
      const curId = rotList()[rot]?.id;
      for (const id of PER_ACCOUNT) if (o[id] != null) groupsBy[id] = Math.max(id === 'home' ? 1 : 0, o[id] | 0);
      // 화면이 빠지거나 다시 들어와도 보던 화면에 머묾
      const i = rotList().findIndex((x) => x.id === curId);
      if (i < 0) { rot = homeIdx(); sub = 0; } else { rot = i; if (sub >= gOf(curId)) sub = 0; }
    },
    /** main에서 온 사건들 */
    push(events) {
      if (!opt.alerts || !Array.isArray(events) || !events.length) return;
      queue.push(...events);
      queue.sort((a, b) => (b.prio - a.prio) || (a.at - b.at));
      if (!ev) show(queue.shift());
      else if (queue[0].prio > ev.prio) { queue.push(ev); queue.sort((a, b) => (b.prio - a.prio) || (a.at - b.at)); show(queue.shift()); }
    },
    /** 넘기기 (+1 다음 · -1 앞) — 사건이 떠 있으면 그 사건을 닫고 넘김. 돌리기 중이면 줄에서 한 쪽, 세션 화면이면 다른 계정 */
    flip(delta) {
      lastTouch = clock();
      if (ev) { clearTimeout(evTimer); ev = null; }
      if (page === 0) step(delta > 0 ? 1 : -1);
      else { page = (page + delta + pages) % pages; if (page === 0) slideAt = clock(); }
      onChange({});
    },
    /** 세션 화면 p(1..)로 · 0이면 돌리기로 */
    goto(p) { lastTouch = clock(); if (ev) { clearTimeout(evTimer); ev = null; } page = Math.max(0, Math.min(pages - 1, p)); if (!page) slideAt = clock(); onChange({}); },
    /** 지금 사건을 닫음(다음 대기 사건으로) */
    dismiss() { slideAt = clock(); show(queue.shift()); },
    /** 기본 화면으로(위젯을 켰을 때·Esc) — 대기 사건도 비움 */
    clear() { queue = []; clearTimeout(evTimer); ev = null; toHome(); onChange({}); },
    touch() { lastTouch = clock(); },
    held: () => !!opt.hold,
    /** 시험: 작업 현황 화면으로 */
    /** 차례 안의 그 화면으로(시험 · 앞으로 버튼용) — 차례에 없으면 그대로 */
    showScreen(id) {
      const r = rotList().findIndex((x) => x.id === id);
      if (r < 0) return false;
      clearTimeout(evTimer); ev = null; page = 0; rot = r; sub = 0; slideAt = clock();
      onChange({});
      return true;
    },
    showStatus() { clearTimeout(evTimer); ev = null; page = 0; rot = Math.max(0, rotList().findIndex((x) => x.id === 'status')); sub = 0; slideAt = clock(); onChange({}); },
    current() {
      const list = rotList();
      const cur = list[rot] || list[0];
      const base = { sub, groups: gOf(cur.id), seq: list.map((x) => ({ id: x.id, n: gOf(x.id) })), rot, slideAt, slideMs: slideMs(), held: !!opt.hold, touchAt: lastTouch, idleMs };
      if (ev) return { ...base, screen: 'event', page, event: ev };
      if (page > 0) return { ...base, screen: 'page', page, event: null };
      return { ...base, screen: cur.id, page: 0, event: null };
    },
  };
}

if (typeof module === 'object' && module.exports) module.exports = { createChannel, CHANNEL_SCREENS, DEFAULT_SEC };
