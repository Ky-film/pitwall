'use strict';
/**
 * src/main/cursor-watch.js — 허브 창 위 마우스 자리 감시 둘(칸만 띄우기 · 맨 윗줄 자동 숨김).
 *
 * 맡은 일: 커서가 창 안인지 main이 보고 바뀔 때만 화면에 알린다('float:inside' · 'bar:hover') — 윗줄은 창 끌기 자리라
 *   화면이 그 위의 마우스(mouseenter)를 받지 못하기 때문. 그리고 칸만 띄우기의 빈 곳 클릭 통과(setFloatPass, 12-19).
 * 누가 부르나: 이 모듈을 처음 require할 때 두 감시가 돌기 시작한다(main.js가 시작할 때 — 전에 main.js 맨 위에서 돌던 것과 같은 때).
 *   kickCursorWatch()는 hub-window.js(창이 보이게 됐을 때) · settings-apply.js(윗줄 자동 숨김을 바꿨을 때)가 부름.
 * 조심할 것: 기능을 꺼 둔 동안에는 1초마다만 깬다(IDLE_WATCH_MS) — 다시 0.1초마다로 바꾸지 않기(12-16 성능).
 */
const { screen } = require('electron');
const S = require('./state');
const { FLOAT } = require('./common');

/**
 * 마우스 자리 감시 둘(아래)을 돌리는 틀 — 쓰는 동안에는 fastMs마다, 쓰지 않는 동안에는 1초마다 tick()을 부른다. tick은 '지금 쓰는 중인가'를 돌려줌.
 *   전에는 두 감시가 기능을 꺼 두었을 때도 0.1초 · 0.15초마다 돌아 main이 1초에 17번쯤 깨어났음(12-16 성능 — 가만히 있을 때 잰 값: 깨어남 18번/초).
 *   돌려주는 함수를 부르면 바로 한 번 봄 — 창이 보이게 됐을 때(updateVisibility) · 설정을 바꿨을 때(applySettings) 불러서, 켜자마자 전처럼 바로 따라가게 함.
 */
const IDLE_WATCH_MS = 1000;
/** 마우스 자리 감시용 반복 타이머 — tick()이 true(쓰는 중)면 fastMs 눈금에 맞춰, false(쉬는 중)면 1초(IDLE_WATCH_MS) 뒤에 다시. 돌려주는 run을 부르면 기다리지 않고 바로 한 번 돌림 */
function watchWhile(tick, fastMs) {
  let timer = null;
  // 쓰는 동안의 다음 때는 시각의 눈금(fastMs의 배수)에 맞춤 — 두 감시가 전처럼 같은 때에 겹쳐 깨어나게(0.1초 · 0.15초는 0.3초마다 겹침)
  //   tick이 숫자를 돌려주면 그만큼 뒤에(칸만 띄우기에서 커서가 창 안일 때 더 자주 — 빈 곳 클릭 통과가 늦지 않게)
  const run = () => {
    clearTimeout(timer);
    const r = tick();
    const ms = typeof r === 'number' ? r : r ? fastMs : 0;
    timer = setTimeout(run, ms ? ms - (Date.now() % ms) : IDLE_WATCH_MS);
  };
  run();
  return run;
}
/**
 * 칸만 띄우기: 커서가 창 안인지 0.15초마다 봐서 화면에 알림(바뀔 때만) — 화면은 창 끌기 자리(위 줄) 위의 마우스를 못 봄
 */
const kickFloatWatch = watchWhile(() => {
  const { win } = S;
  if (!win || win.isDestroyed() || !FLOAT() || !win.isVisible()) { S.floatInside = null; setFloatPass(false); return false; }
  const p = screen.getCursorScreenPoint(), b = win.getBounds();
  const inside = p.x >= b.x && p.x < b.x + b.width && p.y >= b.y && p.y < b.y + b.height;
  if (inside !== S.floatInside) { S.floatInside = inside; win.webContents.send('float:inside', inside); }
  if (!inside) { S.floatProbe = null; return true; }
  // 빈 곳 클릭 통과(아래 setFloatPass): 커서 자리가 보이는 것(칸 · 윗줄 · 세션 칸 …) 위인지 화면에 물음 — 자리가 바뀔 때만.
  //   화면도 마우스가 움직일 때 스스로 알리지만, 세션 칸(따로 그리는 화면) 위에서는 화면이 마우스를 못 받으므로 여기서 물음
  const key = `${p.x - b.x},${p.y - b.y}`;
  if (key !== S.floatProbe) { S.floatProbe = key; win.webContents.send('float:probe', { x: p.x - b.x, y: p.y - b.y }); }
  return FLOAT_INSIDE_MS;
}, 150);
const FLOAT_INSIDE_MS = 50;   // 칸만 띄우기에서 커서가 창 안일 때 보는 간격 — 빈 곳에서 칸으로 들어가 바로 눌러도 받게

/**
 * 빈 곳 클릭 통과 (12-19):
 *   바탕이 숨은 칸만 띄우기에서, 커서가 아무것도 그려지지 않은 자리(칸 사이 틈 · 칸 아래 빈 곳)에 있으면 창이 마우스를 받지 않고
 *   뒤의 창 · 바탕화면으로 흘려보낸다. 칸 · 윗줄 · 세션 칸 · 메뉴 · 설정 위로 오면 다시 받는다. 어느 자리인지는 화면이 정함(renderer/settings.js floatSolidAt).
 *   forward: 흘려보내는 동안에도 마우스 움직임은 화면에 알려 줌(윈도우 · 맥) — 칸 위로 들어오는 순간 화면이 바로 '받기'로 바꿈.
 * @param pass true면 흘려보냄
 */
function setFloatPass(pass) {
  const { win } = S;
  if (!win || win.isDestroyed()) return;
  pass = !!pass && FLOAT();
  if (S.floatPass === pass && S.floatPassWin === win.id) return;
  S.floatPass = pass; S.floatPassWin = win.id;
  try { win.setIgnoreMouseEvents(pass, pass ? { forward: true } : undefined); } catch { /* 창이 닫히는 중 */ }
}

/**
 * 맨 윗줄 자동 숨김: 커서가 창 안에 있는지 0.1초마다 봐서 화면에 알림(창 안이면 윗줄을 폄) — 윗줄은 창 끌기 자리라
 *   화면이 그 위의 마우스(mouseenter)를 못 받음 (12-13 11:27)
 */
const kickBarWatch = watchWhile(() => {
  const { win } = S;
  if (!win || win.isDestroyed() || !S.store?.settings?.autoHideBar || !win.isVisible() || win.isMinimized()) { S.barHover = null; return false; }
  // 11:27 → 창 안 어디든 마우스가 오면 윗줄을 폄
  const p = screen.getCursorScreenPoint(), b = win.getBounds();
  const over = p.x >= b.x && p.x < b.x + b.width && p.y >= b.y && p.y < b.y + b.height;
  if (over !== S.barHover) { S.barHover = over; win.webContents.send('bar:hover', over); }
  return true;
}, 100);
/** 두 감시를 바로 한 번 돌림(쉬는 중이었으면 1초를 기다리지 않게) */
function kickCursorWatch() { kickFloatWatch(); kickBarWatch(); }

module.exports = { kickCursorWatch, setFloatPass };
