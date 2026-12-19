'use strict';
/**
 * src/main/test-hooks.js — 개발 시험용 차례(CU_FEED · CU_SHOT · CU_WIDGET · CU_FUZZ). 실제 사용에는 돌지 않는다(환경 변수가 있을 때만).
 *
 * 맡은 일:
 *   - CU_FEED=1: 진짜 계정 대신 가짜 상태(test/feed-sim.js)로.
 *   - CU_SHOT=사진.png: CU_WAIT(기본 5초) 뒤 CU_WIDGET 차례를 돌리고 허브 화면을 찍고 끝낸다.
 *   - CU_FUZZ=<설정 JSON>: 경우의 수 훑기(test/fuzz-driver.js)를 돌리고 끝낸다.
 * 누가 부르나: main.js app.whenReady 맨 끝(runTestHooks) — 전에 main.js에 있던 자리 그대로.
 * 조심할 것:
 *   - 시험 도구(test/*.sh · same-screen · perf · fuzz)가 여기서 내는 글('[시험] 찍음' · '[허브 JS]' · '[위젯 JS]' …)을 읽는다 — 글을 바꾸지 않는다.
 *   - 차례 이름(enter · exit · wait500 · shotW · hjs: …)도 시험 스크립트와의 약속이다.
 *
 * CU_WIDGET 차례 — 줄바꿈이 있으면 줄마다, 아니면 ';'가 있으면 ';'로, 아니면 ','로 나눔(12-12 — 그래야 JSON·JS에 쉼표·;를 쓸 수 있음).
 *   끝에 &를 붙이면('enter&') 기다리지 않고 다음 차례로.
 *   enter · exit · reset            위젯으로 · 허브로 · 위젯 자리 처음으로
 *   waitN                            N ms 기다림
 *   sim:이름                         CU_FEED=1 일 때 가짜 계정 상태 단계(test/feed-sim.js: base·reply·info·warn·limit·reset·login)
 *   set:{…}                          설정 바꾸기(저장 + 상태 보내기)
 *   mdown/mmove/mup/mclick:…         진짜 마우스 사건으로 위젯 눌러 보기(선택자[@x,y] · dx,dy)
 *   permpage:<room|win|hidden> · pjs:<쪽>:<JS>   권한 시험 쪽 열기 · 그 쪽에서 JS
 *   roomwin:주소 · rsize:w,h · rjs:JS · shotR:이름   따로 연 방 창 열기 · 크기 · JS · 찍기
 *   hsize:w,h · hjs:JS · shotH:이름   허브 창 크기 · JS · 찍기
 *   wjs:JS · shotW[:이름] · shotG:이름 · wvis · hgjs:JS · shotHG:이름   위젯 · 유령 창(모션 중간) · 보이는지 · 위젯 모드의 Higgsfield 창
 *   CU_WIDGET_JS=… 위젯 창에서 돌릴 JS · CU_MOTION_LOG=파일 유령 창 자리 기록 · CU_MOTION_MS=느린 모션 · CU_JS=… 허브에서 먼저 돌릴 JS
 */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const S = require('./state');
const { ROOT } = require('./common');
const { broadcast } = require('./status');
const { roomOpen, sendRoomEvent } = require('./rooms');
const { openRoomWindow } = require('./room-windows');

/** 시험용 환경 변수 훅 — CU_FEED(가짜 상태로 poller 대체) · CU_SHOT(화면 찍기 차례) · CU_FUZZ(경우의 수 훑기 test/fuzz-driver). 환경 변수가 없으면 아무것도 안 하고 시험 코드를 불러오지도 않음 */
function runTestHooks() {
  if (process.env.CU_FEED) {
    const sim = require('../../test/feed-sim').createFeedSim();
    S.poller.state = () => sim.state(S.store.settings);   // 진짜 계정 대신 가짜 상태
    global.__feedSim = sim;
  }
  if (process.env.CU_SHOT) runShotSteps();
  // 경우의 수 훑기 — 화면 크기 · 계정 수 · 설정을 바꿔 가며 씨앗 있는 난수로 동작(세션 열기 · 접기 · 새 창으로 빼기 · 창 크기 …)을
  //   아무 차례로 하고, 동작마다 화면이 깨지지 않았는지 잼(test/fuzz-layout.sh).
  //   창 · 방 · 저장소처럼 main 안에만 있는 것을 읽을 길만 넘겨 줌. 환경 변수가 없으면 불러오지도 않음
  if (process.env.CU_FUZZ) {
    require('../../test/fuzz-driver').start({
      getWin: () => S.win, store: S.store, poller: S.poller, widget: S.widget, feed: S.feed, broadcast,
      rooms: S.rooms, roomWindows: S.roomWindows, sendRoomEvent,
      vars: () => ({
        roomsShown: S.roomsShown, railAdded: S.railAdded, sessionUserH: S.sessionUserH,
        sizeBefore: S.sizeBeforeRoom ? { ...S.sizeBeforeRoom.bounds } : null,
      }),
      quit: (code) => { S.quitting = true; app.exit(code || 0); },
    });
  }
}

/** CU_SHOT: CU_WAIT 뒤 CU_WIDGET 차례를 하나씩 돌리고, 허브를 찍고 끝냄 */
function runShotSteps() {
  const { store, poller, widget, feed } = S;   // 창은 차례 도중 다시 만들어질 수 있어(set:{floatFrame}) 늘 S.win으로 읽음
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const shotDir = path.dirname(process.env.CU_SHOT);
  S.win.webContents.on('console-message', (e) => { if (e.level === 'error' || e.level === 'warning') console.log('[화면]', e.level, e.message); });
  setTimeout(async () => {
    if (process.env.CU_JS) console.log('[JS]', await S.win.webContents.executeJavaScript(process.env.CU_JS).catch(e => e.message));
    const spec = String(process.env.CU_WIDGET || '');
    const pending = [];
    for (const raw of spec.split(spec.includes('\n') ? '\n' : spec.includes(';') ? ';' : ',').map(x => x.trim()).filter(Boolean)) {
      const bg = raw.endsWith('&');
      const st = bg ? raw.slice(0, -1) : raw;
      const go = (p) => { if (!bg) return p; pending.push(p); return '(기다리지 않음)'; };
      if (st === 'enter') console.log('[시험] 위젯으로', await go(widget.enter()));
      else if (st === 'exit') console.log('[시험] 허브로', await go(widget.exit()));
      else if (st === 'reset') widget.resetPos();
      else if (/^wait\d+$/.test(st)) await sleep(Number(st.slice(4)));
      else if (st.startsWith('sim:') && global.__feedSim) {
        if (st === 'sim:base') feed.reset();   // 가짜 상태의 첫 판을 기준으로
        for (const u of global.__feedSim.step(st.slice(4))) {
          u.before?.();
          if (u.silent) feed.update(poller.state(), { now: u.now, silent: true });
          else await broadcast(poller.state(), { feedNow: u.now });
        }
      } else if (st.startsWith('set:')) {
        store.setSettings(JSON.parse(st.slice(4)));
        await broadcast(poller.state());
      } else if (/^m(down|move|up|click):?/.test(st) && widget.window()) {
        await mouseStep(st, sleep);
      } else if (st.startsWith('permpage:')) {
        await openPermPage(st.slice(9));
      } else if (st.startsWith('pjs:')) {   // pjs:<room|win|hidden>:<JS> — 권한 시험 쪽에서 JS(사용자가 누른 것처럼)
        const [, kind, js] = /^pjs:(\w+):(.*)$/.exec(st) || [];
        const wc = global.__permWc && global.__permWc[kind];
        console.log(`[권한 쪽 ${kind}]`, wc ? await wc.executeJavaScript(js, true).catch((e) => '오류 ' + e.message) : '쪽 없음');
      } else if (st.startsWith('roomwin:')) {   // 첫 계정의 따로 창 열기(주소 = 뒤의 글) — 윗줄 시험용
        const acct = store.accounts[0] || { id: 'sim1', name: '시험 계정', partition: 'sim1', service: 'claude' };
        openRoomWindow(acct, st.slice(8), '시험 세션 — 제목이 길면 말줄임으로 줄어드는지 보는 긴 제목');
      } else if (st.startsWith('rsize:')) {
        const r = [...S.roomWindows.values()][0]; const [w, h] = st.slice(6).split(',').map(Number); if (r) r.w.setContentSize(w, h);
      } else if (st.startsWith('rjs:')) {
        const r = [...S.roomWindows.values()][0];
        const res = r ? await r.w.webContents.executeJavaScript(st.slice(4)).catch(e => '오류 ' + e.message) : '창 없음';
        console.log('[방 창 JS]', res, '항상 위', r ? r.w.isAlwaysOnTop() : '-', '허브', S.win.isAlwaysOnTop());
      } else if (st.startsWith('shotR:')) {
        const r = [...S.roomWindows.values()][0];
        if (r) {
          fs.writeFileSync(path.join(shotDir, `${st.slice(6)}.png`), (await r.w.webContents.capturePage()).toPNG());
          console.log('[시험] 방 창 찍음', st.slice(6), JSON.stringify(r.w.getContentSize()), JSON.stringify(r.view.getBounds()));
        }
      } else if (st.startsWith('hsize:')) {   // 허브 창 내용 크기 바꾸기(사용자가 끈 것처럼 windowSize도 저장)
        const [w, h] = st.slice(6).split(',').map(Number);
        store.setSettings({ windowSize: { w, h } }); S.win.setContentSize(w, h);
      } else if (st.startsWith('hjs:')) {
        console.log('[허브 JS]', await S.win.webContents.executeJavaScript(st.slice(4)).catch(e => '오류 ' + e.message));
      } else if (st.startsWith('shotH:')) {
        fs.writeFileSync(path.join(shotDir, `${st.slice(6)}.png`), (await S.win.webContents.capturePage()).toPNG());
        console.log('[시험] 허브 찍음', st.slice(6), JSON.stringify(S.win.getContentSize()));
      } else if (st.startsWith('wjs:') && widget.window()) {
        console.log('[위젯 JS]', await widget.window().webContents.executeJavaScript(st.slice(4)).catch(e => '오류 ' + e.message));
      } else if (st.startsWith('shotG:') && widget.ghostWindow()) {
        const g = widget.ghostWindow();
        fs.writeFileSync(path.join(shotDir, `${st.slice(6)}.png`), (await g.webContents.capturePage()).toPNG());
        console.log('[시험] 유령 찍음', st.slice(6), JSON.stringify(g.getBounds()));
      } else if (st === 'wvis') {   // 띄울 위젯 시험(12-16 05:30): 위젯 창 · Higgsfield 창 · 허브가 지금 보이는지
        const w = widget.window(), g = widget.higgsWindow();
        const seen = { 위젯: !!w && w.isVisible(), 힉스: !!g && g.isVisible(), 허브: !!S.win && !S.win.isDestroyed() && S.win.isVisible(), 위젯모드: widget.active() };
        console.log('[시험] 보임', JSON.stringify(seen));
      } else if (st.startsWith('hgjs:') || st.startsWith('shotHG:')) {   // 위젯 모드의 Higgsfield 창(12-16): hgjs:<JS> · shotHG:이름 — 창이 없으면 '창 없음'
        const g = widget.higgsWindow();
        if (!g) console.log('[힉스 JS] 창 없음');
        else if (st.startsWith('hgjs:')) console.log('[힉스 JS]', await g.webContents.executeJavaScript(st.slice(5)).catch(e => '오류 ' + e.message));
        else {
          fs.writeFileSync(path.join(shotDir, `${st.slice(7)}.png`), (await g.webContents.capturePage()).toPNG());
          console.log('[시험] 힉스 창 찍음', st.slice(7), JSON.stringify(g.getBounds()), '보임', g.isVisible());
        }
      } else if (st.startsWith('shotW') && widget.window()) {
        const w = widget.window();
        if (process.env.CU_WIDGET_JS) console.log('[위젯 JS]', await w.webContents.executeJavaScript(process.env.CU_WIDGET_JS).catch(e => e.message));
        const file = st.startsWith('shotW:') ? path.join(shotDir, `${st.slice(6)}.png`) : process.env.CU_SHOT.replace(/\.png$/, '_widget.png');
        fs.writeFileSync(file, (await w.webContents.capturePage()).toPNG());
        console.log('[시험] 위젯 찍음', path.basename(file), JSON.stringify(w.getBounds()));
      }
    }
    await Promise.all(pending);
    if (process.env.CU_MOTION_LOG) fs.writeFileSync(process.env.CU_MOTION_LOG, JSON.stringify(widget.motionLog()));
    if (widget.sizeLog()) console.log('[시험] 걷는 동안 창 크기', JSON.stringify(widget.sizeLog()));
    if (S.win.isVisible()) fs.writeFileSync(process.env.CU_SHOT, (await S.win.webContents.capturePage()).toPNG());   // 숨긴 창은 찍기가 끝나지 않음
    console.log('[시험] 찍음', S.win.getContentSize(), '허브 보임', S.win.isVisible(), '위젯 모드', widget.active());
    S.quitting = true; app.exit(0);
  }, Number(process.env.CU_WAIT || 5000));
}

/**
 * 진짜 마우스 사건으로 위젯 눌러 보기(12-12 22:28): mdown:선택자[@x,y] · mmove:dx,dy · mup · mclick:선택자[@x,y]
 *   @x,y = 그 요소 안에서의 비율(0~1, 기본 가운데). 좌표는 위젯 창 안쪽 기준.
 */
async function mouseStep(st, sleep) {
  const { widget } = S;
  const wc = widget.window().webContents;
  const [, kind, arg = ''] = /^m(down|move|up|click):?(.*)$/.exec(st);
  const at = async (sel) => {
    const [q, frac] = sel.split('@'); const [fx, fy] = (frac || '0.5,0.5').split(',').map(Number);
    const r = await wc.executeJavaScript(`(()=>{const e=document.querySelector(${JSON.stringify(q)});if(!e)return null;`
      + 'const r=e.getBoundingClientRect();const z=Number(getComputedStyle(document.body).zoom)||1;'
      + `return {x:(r.left+r.width*${fx})*z,y:(r.top+r.height*${fy})*z}})()`);
    return r ? { x: Math.round(r.x), y: Math.round(r.y) } : null;
  };
  const ev = (type, p, extra = {}) => {
    const wb = widget.window().getBounds();
    wc.sendInputEvent({ type, x: p.x, y: p.y, globalX: wb.x + p.x, globalY: wb.y + p.y, button: 'left', clickCount: 1, ...extra });
  };
  if (kind === 'down' || kind === 'click') {
    const p = await at(arg);
    if (!p) console.log('[시험] 못 찾음', arg);
    else { global.__mp = p; ev('mouseMove', p); await sleep(40); ev('mouseDown', p); if (kind === 'click') { await sleep(40); ev('mouseUp', p); } }
  } else if (kind === 'move' && global.__mp) {
    const [dx, dy] = arg.split(',').map(Number), from = global.__mp, to = { x: from.x + dx, y: from.y + dy };
    for (let i = 1; i <= 6; i++) {
      ev('mouseMove', { x: Math.round(from.x + (dx * i) / 6), y: Math.round(from.y + (dy * i) / 6) }, { modifiers: ['leftButtonDown'] });
      await sleep(20);
    }
    global.__mp = to;
  } else if (kind === 'up' && global.__mp) ev('mouseUp', global.__mp);
  await sleep(60);
}

/** 권한 시험(12-16): test/perm-page.html을 이 컴퓨터 주소로 내어 방(room) · 계정 창(win) · 숨은 창(hidden)에서 엶 — 이 차례로만 열림 */
async function openPermPage(kind) {
  if (!global.__permSrv) {
    const html = fs.readFileSync(path.join(ROOT, 'test', 'perm-page.html'));
    global.__permSrv = require('http').createServer((_q, r) => { r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); r.end(html); });
    await new Promise((ok) => global.__permSrv.listen(0, '127.0.0.1', ok));
    global.__permWc = {};
  }
  const url = `http://127.0.0.1:${global.__permSrv.address().port}/`;
  const acct = { id: 'permtest', name: '권한 시험', partition: 'persist:perm-test', service: 'claude' };
  if (kind === 'room') {
    const m = roomOpen(acct, { title: '권한 시험', kind: 'gemini' }, url);
    sendRoomEvent({ type: 'adopt', id: m.id, title: m.title, account: m.account, accountId: acct.id, sid: 'permtest' });
    global.__permWc.room = S.rooms.get(m.id).view.webContents;
  } else if (kind === 'win') {
    openRoomWindow(acct, url, '권한 시험');
    global.__permWc.win = S.roomWindows.get(acct.id).view.webContents;
  } else {
    const hw = new BrowserWindow({ show: false, webPreferences: { partition: acct.partition, sandbox: true, contextIsolation: true } });
    hw.loadURL(url); global.__permWc.hidden = hw.webContents;
  }
}

module.exports = { runTestHooks };
