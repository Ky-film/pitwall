'use strict';
/**
 * renderer/widget-roam.js — 캐릭터 '다마고치처럼 돌아다니기'의 판단 (순수 함수 · 브라우저와 node 둘 다에서 돈다)
 *
 * ▣ 쓰는 곳
 *   - 위젯 화면(renderer/widget-pet.js): 다음 행동·기다릴 시간·멈출지 고르기
 *   - main(src/widget/drag-roam.js · place.js): 걸을 자리를 홈 반지름·작업 영역 안으로 당기기(clampOffset)
 *   - test/roam.test.js — 무작위는 rng(씨앗)으로 재현
 *
 * ▣ 말
 *   off   = 홈(사용자가 끌어 둔 자리 widgetPos)에서 지금 창이 떨어진 거리 {x, y} (px)
 *   view  = 보는 방향 r(화면 왼쪽을 조금 향함 · 지금 그림) · f(정면) · l(화면 오른쪽을 조금 향함)
 *           → 왼쪽으로 걸으면 r, 오른쪽으로 걸으면 l
 *
 * ▣ 행동 표(보고서에도) — 다음 행동까지 기다리는 시간은 '얼마나 자주'(widgetRoamFreq)
 *     가끔 45~180초 · 보통 20~90초 · 자주 8~40초,  임박(warn)이면 × 0.45
 *   평소   걷기 45 · 두리번 25 · 통통 15 · 홈으로 15(홈에서 60px 넘게 떨어졌을 때만, 반지름 70% 넘으면 ×2.5)
 *   임박   걷기 70(종종걸음 60~95px/초) · 통통 15 · 두리번 15
 *   한도   졸기만(걷지 않음)
 *   걷기   40~180px 옆으로(위아래 ±14px, 홈 기준 위아래 ±40px 안), 초속 30~60px, 홈 쪽으로 갈 확률이 멀수록 큼,
 *          멈추면 35% 확률로 정면
 *   깜빡임 3~7초마다 0.12초 (평소 표정일 때만)
 *
 * 실리는 곳: widget.html <script> 14개 가운데 8째(앞 widget-character.js · 뒤 widget-pet.js)
 *   node에서도 require함: src/widget/geom.js · drag-roam.js · place.js · test/roam.test.js
 * 전역으로 내놓는 이름: WidgetRoam(브라우저 — globalThis에) / node에서는 module.exports
 * 조심할 것: 순수 함수 — 무작위는 받은 rng(씨앗)로만(시험 재현). main(src/widget/*)과 화면이 같은 파일을 쓴다.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.WidgetRoam = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const RADIUS = 200;                         // 홈에서 이만큼 안에서만
  const Y_RANGE = 40;                         // 위아래는 홈 기준 이만큼만(옆으로 걷는 느낌)
  const FREQ = { low: [45, 180], mid: [20, 90], high: [8, 40] };   // 다음 행동까지(초)
  const WARN_FASTER = 0.45;
  const WALK = { dist: [40, 180], dy: [-14, 14], speed: [30, 60], trot: [60, 95], minStep: 24 };
  const FRONT_AFTER_WALK = 0.35;
  const BLINK = [3000, 7000], BLINK_MS = 120;
  const LOOK_MS = [600, 1300];
  const HOME_NEAR = 60;
  const WEIGHTS = {
    normal: { walk: 45, look: 25, hop: 15, home: 15 },
    warn: { walk: 70, hop: 15, look: 15 },
    limit: { doze: 100 },
  };

  /** 씨앗을 넣으면 늘 같은 차례의 [0,1) 수 (mulberry32) */
  function rng(seed) {
    let a = (Number(seed) >>> 0) || 1;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const between = (r, [a, b]) => a + (b - a) * r();
  const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi));

  /**
   * 지금 돌아다니면 안 되는 까닭(없으면 null). c = {
   *   enabled 설정 '돌아다니기' · style 'character'만 · widget 위젯 모드로 보이는 중 · reduced OS 동작 줄이기
   *   hold 화면 고정 · hover 마우스 올림 · pressing 누름·끌기·넘기기 · event 사건 화면 · mood 표정 }
   */
  function stopReason(c) {
    if (!c || !c.enabled) return 'off';
    if (c.style !== 'character') return 'style';
    if (!c.widget) return 'hub';
    if (c.reduced) return 'reduced';
    if (c.hold) return 'hold';
    if (c.pressing) return 'press';
    if (c.hover) return 'hover';
    if (c.event) return 'event';
    if (c.mood === 'login') return 'login';
    return null;
  }

  /** 다음 행동까지 기다릴 시간(ms) */
  function nextDelay(c, r) {
    let s = between(r, FREQ[c && c.freq] || FREQ.mid);
    if (c && c.mood === 'warn') s *= WARN_FASTER;
    return Math.round(s * 1000);
  }
  const blinkDelay = (r) => Math.round(between(r, BLINK));

  /** 지금 표정·자리에서의 행동 무게 */
  function weightsFor(c) {
    if (c.mood === 'limit') return { ...WEIGHTS.limit };
    const w = { ...(c.mood === 'warn' ? WEIGHTS.warn : WEIGHTS.normal) };
    const off = c.off || { x: 0, y: 0 };
    const d = Math.hypot(off.x, off.y), R = c.radius || RADIUS;
    if ('home' in w) w.home = d < HOME_NEAR ? 0 : d > R * 0.7 ? w.home * 2.5 : w.home;
    if (!c.views || c.views.length < 2) w.look = 0;   // 방향 그림이 하나뿐이면 두리번은 안 보임
    return w;
  }
  function pick(w, r) {
    const keys = Object.keys(w).filter((k) => w[k] > 0);
    const sum = keys.reduce((s, k) => s + w[k], 0);
    if (!sum) return 'none';
    let x = r() * sum;
    for (const k of keys) { x -= w[k]; if (x < 0) return k; }
    return keys[keys.length - 1];
  }

  const facingFor = (dx) => (dx < 0 ? 'r' : dx > 0 ? 'l' : 'f');

  /** 짧은 걷기 — 홈 반지름 안, 멀리 있을수록 홈 쪽으로 */
  function pickWalk(c, r) {
    const R = c.radius || RADIUS, off = c.off || { x: 0, y: 0 };
    const dist = between(r, WALK.dist);
    const leftP = 0.5 + clamp(off.x / R, -1, 1) * 0.4;   // 오른쪽에 있으면 왼쪽으로 갈 확률이 큼
    let dir = r() < leftP ? -1 : 1;
    const fit = (d) => Math.round(clamp(d * dist, -R - off.x, R - off.x));
    let dx = fit(dir);
    if (Math.abs(dx) < WALK.minStep) { dir = -dir; dx = fit(dir); }
    const dy = Math.round(clamp(between(r, WALK.dy), -Y_RANGE - off.y, Y_RANGE - off.y));
    const speed = Math.round(between(r, c.mood === 'warn' ? WALK.trot : WALK.speed));
    return { type: 'walk', dx, dy, speed, face: facingFor(dx), front: r() < FRONT_AFTER_WALK };
  }

  /** 두리번: 지금 방향 말고 다른 방향을 2~3번 보고 지금 방향이나 정면으로 */
  function lookSeq(views, cur, r) {
    const pool = (views || []).filter((v) => v !== cur);
    if (!pool.length) return [];
    const n = 2 + (r() < 0.5 ? 1 : 0);
    const seq = [];
    let last = cur;
    for (let i = 0; i < n; i++) {
      const choices = (views || []).filter((v) => v !== last);
      const v = choices[Math.floor(r() * choices.length)] || pool[0];
      seq.push({ view: v, ms: Math.round(between(r, LOOK_MS)) });
      last = v;
    }
    const end = (views || []).includes('f') && r() < 0.5 ? 'f' : cur;
    if (last !== end) seq.push({ view: end, ms: 0 });
    return seq;
  }

  /**
   * 다음 행동. c = { mood, off, radius, views(쓸 수 있는 방향), view(지금 방향), freq }
   *   → { type:'walk', dx, dy, speed, face, front, home? } · { type:'look', seq } · { type:'hop' } · { type:'doze' } · { type:'none' }
   */
  function nextAction(c, r) {
    const t = pick(weightsFor(c), r);
    if (t === 'walk') return pickWalk(c, r);
    if (t === 'home') {
      const off = c.off || { x: 0, y: 0 };
      const speed = Math.round(between(r, c.mood === 'warn' ? WALK.trot : WALK.speed));
      return { type: 'walk', home: true, dx: -off.x, dy: -off.y, speed, face: facingFor(-off.x), front: true };
    }
    if (t === 'look') return { type: 'look', seq: lookSeq(c.views, c.view || 'r', r) };
    return { type: t };
  }

  /**
   * 걸어갈 자리를 당겨 넣기 — 홈에서 반지름 안 + 면(창에서 그림자 자리를 뺀 판)이 작업 영역 밖으로 안 나가게
   *   off = 원하는 {x, y} · o = { radius, home: 홈 자리의 면 {x,y,width,height}, area: 작업 영역 {x,y,width,height} }
   */
  function clampOffset(off, o) {
    let x = Number(off && off.x) || 0, y = Number(off && off.y) || 0;
    const R = o && o.radius > 0 ? o.radius : RADIUS;
    const d = Math.hypot(x, y);
    if (d > R) { x *= R / d; y *= R / d; }
    const h = o && o.home, a = o && o.area;
    if (h && a) {
      x = clamp(x, a.x - h.x, a.x + a.width - (h.x + h.width));
      y = clamp(y, a.y - h.y, a.y + a.height - (h.y + h.height));
    }
    return { x: Math.round(x), y: Math.round(y) };
  }

  return {
    RADIUS, Y_RANGE, FREQ, WALK, WEIGHTS, BLINK, BLINK_MS, WARN_FASTER,
    rng, stopReason, nextDelay, blinkDelay, weightsFor, nextAction, pickWalk, lookSeq, facingFor, clampOffset,
  };
});
