'use strict';
/**
 * src/widget/motion.js — 허브 ↔ 위젯 바꾸기 모션 도우미.
 *
 * 맡은 일: 창을 찍어 그림으로(snapshot) · 창 옮기기 트윈(tween) · 투명도(fade) · '동작 줄이기'(reducedMotion)
 *   · 두 자리가 같은 모니터인가(unionIfSameDisplay) · 단계별 걸린 시간 기록(stepTimer).
 * 누가 부르나: src/widget/switch.js(enter · exit) · src/widget/windows.js(playGhost가 tween)가 ctl을 거쳐.
 * 조심할 것: 찍기는 0.8초를 넘기면 건너뛴다(전환이 묶이지 않게 — 12-12 06:18).
 */
const { screen, systemPreferences } = require('electron');
const { TICK, ease, lerp, lerpRect, wait, alive } = require('./geom');

/** ctl에 바꾸기 모션 도우미(unionIfSameDisplay · stepTimer · tween · fade · reducedMotion · snapshot)를 붙임 */
function install(ctl) {
  /** 두 자리가 같은 모니터면 둘을 다 덮는 창 자리(자리 모드), 아니면 null */
  function unionIfSameDisplay(a, b) {
    try {
      if (screen.getDisplayMatching(a).id !== screen.getDisplayMatching(b).id) return null;
    } catch { return null; }
    const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
    return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
  }

  /** 단계별 걸린 시간을 기록에 — 1초가 넘으면 WARN으로(느린 단계 찾기) */
  function stepTimer(name) {
    const { log } = ctl;
    const t0 = Date.now(); let last = t0; const steps = {};
    return {
      mark(k) { const n = Date.now(); steps[k] = n - last; last = n; },
      done(extra) {
        const total = Date.now() - t0;
        (total > 1000 ? log.warn : log.event)(`[위젯] ${name} ${total}ms`, { ...steps, ...extra });
      },
    };
  }

  /** 창을 from→to로 16ms마다 옮김 */
  function tween(w, from, to, ms) {
    return new Promise((resolve) => {
      const t0 = Date.now();
      const step = () => {
        const t = Math.min(1, (Date.now() - t0) / ms);
        const b = lerpRect(from, to, ease(t));
        if (alive(w)) w.setBounds(b);
        if (ctl.motionLog) ctl.motionLog.push({ t: Math.round(t * 1000) / 1000, ...b });
        if (t >= 1) { clearInterval(id); resolve(); }
      };
      const id = setInterval(step, TICK);
      step();
    });
  }

  /** 창 투명도 바꾸기 (리눅스는 setOpacity가 안 먹어서 그냥 끝남) */
  async function fade(w, from, to, ms) {
    if (!alive(w)) return;
    const n = Math.max(1, Math.round(ms / TICK));
    for (let i = 0; i <= n; i++) {
      if (!alive(w)) return;
      try { w.setOpacity(lerp(from, to, i / n)); } catch {}
      if (i < n) await wait(TICK);
    }
  }

  /** OS '동작 줄이기' 또는 화면이 알려 준 prefers-reduced-motion */
  function reducedMotion(hint) {
    if (hint === true) return true;
    try { return !!systemPreferences.getAnimationSettings?.().prefersReducedMotion; } catch { return false; }
  }

  /**
   * 창을 찍어 data URL로 (실패·800ms 넘김이면 null → 흐려지기로 대신). 불투명 허브는 JPEG(빠름), 투명한 곳이 있으면 PNG.
   *   찍은 그림은 화면 크기(DIP)로 줄임 — 고해상도 모니터에서 큰 그림을 만들고 넘기고 푸는 시간을 줄임.
   *   (12-12 06:18 — 찍기에 시간 제한이 없어 멈추면 전환이 묶였음)
   */
  async function snapshot(w, rect, png) {
    const { log } = ctl;
    try {
      const cap = rect ? w.webContents.capturePage(rect) : w.webContents.capturePage();
      let img = await Promise.race([cap, wait(800).then(() => 'late')]);
      if (img === 'late') { log.warn('[위젯] 화면 찍기가 0.8초를 넘어 건너뜀'); return null; }
      if (!img || img.isEmpty()) return null;
      const dip = rect || w.getContentBounds();
      if (img.getSize().width > dip.width * 1.05) img = img.resize({ width: Math.round(dip.width), quality: 'good' });
      return png ? img.toDataURL() : `data:image/jpeg;base64,${img.toJPEG(85).toString('base64')}`;
    } catch (e) { log.warn('[위젯] 화면 찍기 실패', e.message); return null; }
  }

  Object.assign(ctl, { unionIfSameDisplay, stepTimer, tween, fade, reducedMotion, snapshot });
}

module.exports = { install };
