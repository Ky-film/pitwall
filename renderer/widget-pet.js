'use strict';
/**
 * renderer/widget-pet.js — 캐릭터 '다마고치처럼 돌아다니기'를 실제로 돌리는 곳 (12-12)
 *   widget-roam.js(판단) · widget-character.js(그림) 다음, widget.js(위젯 화면 다섯 파일) 앞에 읽는다.
 *
 *   - 몇십 초~몇 분(설정 '얼마나 자주')마다 WidgetRoam.nextAction으로 행동 하나: 걷기 · 두리번 · 통통 · 홈으로 · 졸기(한도)
 *   - 걷기: 걷는 쪽을 향하고(0.22초 돌아선 뒤) 몸을 흔들며, 창 옮기기는 main에 '어디로 얼마나'만 청함(api.widgetRoam).
 *           멈추면 가끔 정면.
 *   - 깜빡임: 3~7초마다 0.12초(평소 표정일 때만 — 그림이 없으면 그냥 넘어감). 돌아다니기를 꺼도 깜빡임은 함.
 *   - 답 도착: 그 자리에서 2.5초 정면(통통은 widget-character.js가 함).
 *   - 멈춤: WidgetRoam.stopReason(마우스 올림·누름·끌기·넘기기·화면 고정·확대·사건 화면·동작 줄이기·허브 모드·로그인 필요 …)
 *           — 걷는 중에 멈출 까닭이 생기면 poke()가 main에 멈추라고 함.
 *
 *   createPet({ character, getCtx }) — getCtx() = stopReason에 넣을 상태(widget-live.js petCtx가 모음)
 *
 * 실리는 곳: widget.html <script> 14개 가운데 9째(앞 widget-roam.js · 뒤 widget.js)
 * 전역으로 내놓는 이름(함수): createPet
 * 조심할 것: getCtx()는 widget-live.js petCtx — 멈출 조건을 더하면 그쪽과 widget-roam.js stopReason을 같이.
 */
function createPet({ character, getCtx, roam = (o) => api.widgetRoam?.(o), roamStop = () => api.widgetRoamStop?.() }) {   // roam: 무대면 화면 안에서 걷기(widget-live.js stageRoam)
  const R = WidgetRoam;
  const rnd = R.rng((Date.now() ^ (Math.random() * 1e9)) >>> 0);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let timer = null, blinkTimer = null, faceTimer = null;
  let busy = false, walkingNow = false;
  let off = { x: 0, y: 0 };   // main이 알려 준 홈에서 거리

  const ctx = () => ({ ...getCtx(), off, radius: R.RADIUS, views: character.views(), view: character.view() });
  const blocked = () => R.stopReason(ctx());

  function schedule(ms) { clearTimeout(timer); timer = setTimeout(tick, ms); }

  async function tick() {
    if (busy || blocked()) { schedule(2500); return; }
    const a = R.nextAction(ctx(), rnd);
    busy = true;
    try { await run(a); } catch { /* 다음 차례에 다시 */ } finally { busy = false; }
    schedule(R.nextDelay(ctx(), rnd));
  }

  async function run(a) {
    if (a.type === 'walk') return walk(a);
    if (a.type === 'look') {
      for (const s of a.seq) { if (blocked()) return; character.setView(s.view); if (s.ms) await sleep(s.ms); }
      return;
    }
    if (a.type === 'hop') character.hop();
    else if (a.type === 'doze') character.doze();
  }

  /** 걷기: 돌아서기 → 흔들며 걷기(main이 창을 옮김) → 멈추고 가끔 정면 */
  async function walk(a, force = false) {
    if (a.face && a.face !== 'f') character.setView(a.face);
    await sleep(220);
    if (!force && blocked()) return;
    walkingNow = true;
    character.walking(true, a.speed);
    let r = null;
    try { r = await roam({ dx: a.dx, dy: a.dy, speed: a.speed }); } catch { r = null; }
    walkingNow = false;
    character.walking(false);
    if (r && r.off) off = r.off;
    if (a.front && !blocked()) { await sleep(300); character.setView('f'); }
  }

  /** 상태가 바뀜(마우스·누름·사건·설정) — 걷는 중에 멈출 까닭이 생기면 바로 멈춤 */
  function poke() {
    if (walkingNow && blocked()) { roamStop(); character.walking(false); }
  }

  function blinkLoop() {
    clearTimeout(blinkTimer);
    blinkTimer = setTimeout(() => {
      const c = getCtx();
      if (c.style === 'character' && c.widget && !walkingNow) character.blink(R.BLINK_MS);
      blinkLoop();
    }, R.blinkDelay(rnd));
  }

  /** 답 도착: 잠깐 정면 */
  function onReply() {
    const c = getCtx();
    if (c.style !== 'character' || c.reduced) return;
    const before = character.view();
    character.setView('f');
    clearTimeout(faceTimer);
    faceTimer = setTimeout(() => { if (!busy) character.setView(before === 'f' ? 'r' : before); }, 2500);
  }

  /** 끌어 옮기면 그 자리가 새 홈 */
  function newHome() { off = { x: 0, y: 0 }; }

  schedule(Math.round(4000 + rnd() * 6000));
  blinkLoop();

  return {
    poke, onReply, newHome,
    /** 시험: 바로 걷기(CU_WIDGET wjs:) — 걷고 난 뒤 홈에서 거리 */
    walkNow: async (dx, speed = 45) => { await walk({ dx, dy: 0, speed, face: R.facingFor(dx), front: false }, true); return off; },
    state: () => ({ off, busy, walking: walkingNow, stop: blocked() }),
  };
}
