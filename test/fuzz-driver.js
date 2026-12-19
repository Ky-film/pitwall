'use strict';
/**
 * test/fuzz-driver.js — 경우의 수 훑기
 *   src/main/test-hooks.js가 CU_FUZZ=<설정 JSON>일 때만 불러 start(hub)를 부른다(실제 사용에는 없음). 띄우는 쪽은 test/fuzz-layout.sh.
 *
 *   하는 일: 씨앗(seed) 있는 난수로 동작을 하나 고름 → 실제로 함 → 자리가 잡히길 기다림 → 잼 → 0.5초 뒤 다시 잼 → 어긴 것을 적음. 이것을 steps번.
 *     같은 씨앗 · 같은 설정이면 같은 차례가 다시 나온다. 차례를 그대로 되풀이하려면 설정의 script에 기록(log.jsonl)의 동작들을 넣는다.
 *
 *   설정(CU_FUZZ): { seed, steps, out, script?, only?, shotAll?, mode? }
 *     mode   'pins'면 동작 훑기 대신 Higgsfield 칸 자리 전수 검사(runPins)
 *     out    결과 폴더 — log.jsonl(동작마다 한 줄) · result.json(모음) · bad_<번호>.png(어긴 때의 화면)
 *     script [{ act, args }] — 난수 대신 이 차례대로(걸린 씨앗의 앞부분만 다시 돌릴 때)
 *     only   [동작 이름] — 이 동작들만 고름
 *     endJs  다 돈 뒤 허브 화면에서 돌려 결과를 터미널에 찍을 JS(걸린 것을 들여다볼 때)
 *
 *   가짜 계정으로 '진짜 방'을 여는 길: 저장소에 가짜 계정을 메모리로만 넣고(파일 · 네트워크 읽기는 막음), 세션 주소는 이 컴퓨터 안에 띄운 빈 쪽으로 돌린다
 *     (src/main/session-url.js sessionUrl의 CU_FUZZ 줄). 그래서 room:open → roomLayout → 새 창으로 빼기(roomToWindow) → 허브에 넣기(roomWindowToPane → 'adopt')가
 *     실제 코드 그대로 돈다. 바깥 사이트에는 아무것도 보내지 않는다.
 *
 *   어긴 것의 코드(자세한 것은 test/fuzz-probe.js 머리 · 아래 check):
 *     E-오류   허브 · 위젯 · 방 창 화면의 오류, main의 잡히지 않은 오류
 *     P-* B-* C-*   화면이 잰 것(칸 겹침 · 밖 · 제목 · 닫기 / 계정 칸 겹침 · 가로 스크롤 / 칸 수 · 표시가 상태와 다름)
 *     B-넘침 · S-넘침   글 넘침(test/ui-overflow.js — 메뉴바 · 칸 격자 · 설정 / 같은 규칙을 계정 줄 목록 · 접은 목록 · 방 머리에)
 *     M-방자리 · M-방겹침 · M-방보임 · M-방남음   main이 놓은 방 화면이 그 칸의 몸통 밖 / 서로 겹침 / 접었는데 보임 · 폈는데 안 보임 / 화면이 모르는 방이 남음
 *     M-상태   main이 아는 '펴진 방이 있나' · 접은 목록 몫 너비가 화면과 다름
 *     W-밖 · W-큼 · W-넘침 · W-되돌림   창의 위 · 왼쪽이 화면 밖 / 창이 화면보다 큼 / 앱이 키운 창이 화면 아래 · 오른쪽으로 넘침 / 방을 다 닫았는데 열기 전 크기가 아님
 *     C-설정 · C-설정되펴기 · W-설정되돌림   설정 판이 열려 있는데 펴진 세션이 있음(화면이 잼) / 설정을 닫았는데 접어 둔 세션이 그대로 되펴지지 않음 /
 *                                          되편 뒤의 창이 설정을 열기 전 크기 · 자리가 아님 (12-16 10:55 시안 1 가 — renderer/panes-rooms.js '설정을 여는 동안 세션 접어 두기')
 *     C-접은것 · C-자동접기   사용자가 접은 세션이 창 크기를 바꾸자 펴짐 / 창을 줄였는데 좁거나 낮은 세션이 그대로 펴져 있음(renderer/panes-fit.js)
 *     T-늦음 · T-흔들림   자리 잡은 뒤 0.5초 사이에 또 바뀜(그 뒤 멈춤 / 계속 바뀜)
 */
const { app, screen, webContents } = require('electron');
const fs = require('fs');
const path = require('path');
const http = require('http');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const J = JSON.stringify;
/** 씨앗 있는 난수(mulberry32) — 같은 씨앗이면 같은 수열 */
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const RAIL_W = 132;   // 접은 세션 목록 너비 — renderer/panes.js RAIL_W와 같게

function start(hub) {
  const cfg = JSON.parse(process.env.CU_FUZZ);
  const out = cfg.out; fs.mkdirSync(out, { recursive: true });
  const rnd = rng(Number(cfg.seed) || 1);
  const ri = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));        // lo~hi 정수
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const logFile = path.join(out, 'log.jsonl'); fs.writeFileSync(logFile, '');
  const errors = [];   // 동작 사이에 쌓인 오류(동작 하나를 잴 때 비움)
  process.env.CU_SHOT = path.join(out, 'unused.png');   // 바탕 화면 알림을 띄우지 않고 터미널에만 적게(src/main/tray.js osNotify) — 찍고 끝내는 차례(CU_SHOT 본래 쓰임)는 이미 지나감

  // ── 오류 모으기: 모든 화면의 console 오류 + main의 잡히지 않은 오류
  const watch = (wc) => {
    wc.on('console-message', (e) => {
      const lv = e.level, msg = String(e.message || '');   // '__fz is not defined'은 뺌 — 창을 다시 만든 사이에 이 도구가 부른 것
      if ((lv === 'error' || lv === 3) && !/Electron Security Warning|ERR_ABORTED|ERR_FAILED|net::ERR_|__fz is not defined/.test(msg)) errors.push(`[${wc.getTitle() || '화면'}] ${msg}`.slice(0, 400));
    });
    wc.on('render-process-gone', (_e, d) => { if (d?.reason !== 'clean-exit') errors.push(`화면 프로세스가 죽음(${d?.reason})`); });
  };
  for (const wc of webContents.getAllWebContents()) watch(wc);
  app.on('web-contents-created', (_e, wc) => watch(wc));
  process.on('uncaughtException', (e) => errors.push(`[main] ${e && (e.stack || e.message) || e}`.slice(0, 600)));
  process.on('unhandledRejection', (e) => errors.push(`[main 약속 거절] ${e && (e.stack || e.message) || e}`.slice(0, 600)));

  // ── 가짜 세션이 열 빈 쪽(이 컴퓨터 안에서만)
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><title>시험 세션</title><body style="margin:0;background:#1d2330;color:#9fb0c8;font:13px sans-serif;padding:10px">시험 세션 ${decodeURIComponent(req.url).replace(/[<>&]/g, '')}</body>`);
  });
  server.listen(0, '127.0.0.1');
  global.__fuzzRoomUrl = (session) => `http://127.0.0.1:${server.address().port}/s/${encodeURIComponent(String(session?.id || session?.title || 'x'))}`;

  // ── 가짜 계정을 저장소에(메모리로만) — 계정 숨기기 · 차례 바꾸기 · 방 열기가 실제 길로 돌게. 네트워크로 읽는 일은 모두 막음
  const { store, poller, widget } = hub;
  poller.stop();
  for (const k of ['pollAll', 'pollOne', 'pollSessions', 'restartSchedule']) poller[k] = async () => null;
  const simState = poller.state;   // CU_FEED의 가짜 상태(test/feed-sim.js)
  store._write = () => {};         // 시험 중에는 파일을 쓰지 않음(설정 · 계정 — 값은 메모리에 그대로 있음)
  store.accounts = simState().accounts.map((a) => ({ id: a.id, name: a.name, partition: `fuzz-${a.id}`, service: a.service || 'claude', createdAt: 1 }));
  poller.state = () => {
    const s = simState(), by = new Map(s.accounts.map((a) => [a.id, a]));
    // 저장소의 차례 · 숨김을 따름(진짜 poller.state가 하는 일)
    return { ...s, accounts: store.accounts.filter((x) => by.has(x.id)).map((x) => ({ ...by.get(x.id), hidden: !!x.hidden })) };
  };
  const simIds = new Set(store.accounts.map((a) => a.id));

  const W = () => hub.getWin();
  const jsRaw = (code) => W().webContents.executeJavaScript(code, true);
  /** 허브 화면에서 JS — 5초 안에 안 끝나면 '멈춤'으로 침 */
  const js = (code) => Promise.race([jsRaw(code), sleep(5000).then(() => { throw new Error('화면이 5초 동안 답하지 않음'); })])
    .catch((e) => { throw new Error(`${e.message} ← ${String(code).replace(/\s+/g, ' ').slice(0, 160)}`); });   // 어느 줄에서 났는지 알 수 있게
  const probeSrc = fs.readFileSync(path.join(__dirname, 'fuzz-probe.js'), 'utf8');
  const overflowSrc = fs.readFileSync(path.join(__dirname, 'ui-overflow.js'), 'utf8');
  // 같은 넘침 규칙을 옆 칸 모드의 것들에 — 계정 줄 목록 · 접은 세션 목록 · 방 머리
  const overflowSideSrc = overflowSrc.replace("'#bar, #board, #settings-wrap.open #settings'", "'#side-list, #room-rail, #panes .pane-head'");
  if (overflowSideSrc === overflowSrc) throw new Error('ui-overflow.js의 살피는 곳 줄이 바뀜 — fuzz-driver.js의 바꿔 넣기를 맞출 것');

  /** 허브 화면이 떠서 상태를 받았고 재는 도구가 들어가 있게(창을 다시 만든 뒤에도) */
  async function ensureProbe() {
    for (let i = 0; i < 80; i++) {
      const w = W();
      if (w && !w.isDestroyed() && !w.webContents.isLoading()) {
        const ok = await jsRaw('typeof state !== "undefined" && !!state && typeof panes !== "undefined" ? (typeof __fz === "undefined" ? "probe" : "ok") : "wait"').catch(() => 'wait');
        if (ok === 'probe') { await jsRaw(probeSrc); return; }
        if (ok === 'ok') return;
      }
      await sleep(100);
    }
    throw new Error('허브 화면이 8초 안에 준비되지 않음');
  }

  // ── 진짜 마우스 사건(허브 화면에)
  const mouse = (type, p, extra = {}) => W().webContents.sendInputEvent({ type, x: p.x, y: p.y, button: 'left', clickCount: 1, ...extra });
  async function mouseClick(p) { mouse('mouseMove', p); await sleep(25); mouse('mouseDown', p); await sleep(35); mouse('mouseUp', p); await sleep(25); }
  async function mouseDrag(from, to, { steps = 6, hold = 60 } = {}) {
    mouse('mouseMove', from); await sleep(25); mouse('mouseDown', from); await sleep(40);
    for (let i = 1; i <= steps; i++) { mouse('mouseMove', { x: Math.round(from.x + ((to.x - from.x) * i) / steps), y: Math.round(from.y + ((to.y - from.y) * i) / steps) }, { modifiers: ['leftButtonDown'] }); await sleep(22); }
    await sleep(hold); mouse('mouseUp', to); await sleep(30);
  }
  /** 그 요소를 누름 — 보이고 가려져 있지 않으면 진짜 마우스로, 보이는데 다른 것에 가려 있으면 .click()으로(그때는 notes에 적음). 안 보이면 null */
  const notes = [];
  async function clickSel(sel, idx = 0, fx = 0.5, fy = 0.5) {
    const r = await js(`(()=>{const n=__fz.qa(${J(sel)})[${idx}];if(!n||!__fz.vis(n))return null;const p=__fz.pt(n,0,${fx},${fy});if(p)return p;n.click();return 'covered'})()`);
    if (!r) return null;
    if (r === 'covered') { notes.push(`가려짐 ${sel}[${idx}] — 보이지만 그 자리에 다른 것이 놓여 .click()으로 누름`); return 'click()'; }
    await mouseClick(r); return 'mouse';
  }

  // ─────────────────────────────────────────────────────────────
  // 재기
  // ─────────────────────────────────────────────────────────────
  async function measureAll() {
    const w = W(), b = w.getBounds(), [cw, ch] = w.getContentSize(), wa = screen.getDisplayMatching(b).workArea, visible = w.isVisible();
    // 창을 다시 만든 바로 뒤(칸만 띄우기 켜고 끔)에는 새 화면이 자리 잡는 사이 한 번 실패할 수 있어, 재는 도구를 다시 넣고 한 번 더
    const r = visible ? await js('__fz.measure()').catch(async () => { await sleep(400); await ensureProbe(); return js('__fz.measure()'); }) : null;
    if (r && r.probeError) throw new Error(`재는 도구 오류: ${r.probeError}`);
    const views = {};
    for (const [id, room] of hub.rooms) { const v = room.view.getBounds(); views[id] = [room.view.getVisible() ? 1 : 0, v.x, v.y, v.width, v.height]; }
    return { r, win: { x: b.x, y: b.y, w: b.width, h: b.height, cw, ch, wa: [wa.x, wa.y, wa.width, wa.height], visible }, views, vars: hub.vars(), roomWins: [...hub.roomWindows.keys()], widget: widget.active() };
  }
  /** 0.5초 뒤와 견줄 값 — 자리만(오류 · 어긴 것 목록은 빼고) */
  const sig = (m) => J([m.r && m.r.geo, m.win, m.views, m.roomWins, m.widget]);
  /** 자리가 멈출 때까지 — 0.2초 간격으로 재서 세 번 내리 같으면(0.4초 동안 그대로) 멈춘 것. 많아야 4초 */
  async function settle() {
    await sleep(220);
    let last = sig(await measureAll()), same = 0;
    for (let t = 0; t < 19 && same < 2; t++) { await sleep(200); const s = sig(await measureAll()); same = s === last ? same + 1 : 0; last = s; }
    return same >= 2;
  }

  /** 두 상자 [x,y,w,h]가 겹치나 */
  const hit = (a, b) => Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]) > 1 && Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]) > 1;

  /** 잰 것에서 어긴 것을 찾음. ctx = 이 동작의 앞뒤 사정(driver가 따로 기억하는 것) */
  function check(m, ctx) {
    const bad = [...errors.splice(0).map((e) => `E-오류 ${e}`)];
    const { r, win, views, vars } = m;
    if (r) {
      bad.push(...r.errs.map((e) => `E-오류 [허브] ${e}`), ...r.bad);
      // ── main이 놓은 방 화면: 펴진 방은 그 칸의 몸통 안에 보이고 서로 안 겹침, 접은 방은 안 보임
      const shown = [];
      for (const room of r.rooms) {
        const v = views[room.id];
        if (!v) { bad.push(`M-방남음 화면에는 방 ${room.id}가 있는데 main에는 없음`); continue; }
        if (r.hideRooms > 0) { if (v[0]) bad.push(`M-방보임 작은 창 · 나눔선 끌기 중인데 방 ${room.id} 화면이 보임`); continue; }
        // 메뉴 · 보기 판이 방 위로 내려와 있는 동안(panes-sync.js syncRoomCover): 겹친 방만 화면을 숨기고 그 자리에 찍어 둔 그림을 깖.
        //   지켜야 할 것 — 가려 둔 방은 지금도 메뉴와 겹쳐야 하고(메뉴가 걷혔는데 숨은 채 남으면 안 됨), 화면은 숨어 있어야 함
        if ((r.cover || []).includes(room.id)) {
          if (!(r.coverWant || []).includes(room.id)) bad.push(`M-방보임 메뉴가 걷혔는데 방 ${room.id}가 가려진 채 남음`);
          else if (v[0]) bad.push(`M-방보임 메뉴에 가려 둔 방 ${room.id}의 화면이 보임(메뉴를 덮음)`);
          continue;
        }
        if ((r.coverWant || []).includes(room.id) && v[0]) bad.push(`M-방보임 메뉴가 방 ${room.id} 위에 있는데 화면을 숨기지 않음(메뉴가 가려짐)`);
        if (!v[0]) { bad.push(`M-방보임 펴진 방 ${room.id}의 화면이 안 보임`); continue; }
        const [bx, by, bw, bh] = room.body;
        if (v[1] < bx - 1 || v[2] < by - 1 || v[1] + v[3] > bx + bw + 1 || v[2] + v[4] > by + bh + 1) bad.push(`M-방자리 방 ${room.id} 화면 [${v.slice(1)}] ⊄ 몸통 [${room.body}]`);
        if (v[1] + v[3] > win.cw + 1 || v[2] + v[4] > win.ch + 1) bad.push(`M-방자리 방 ${room.id} 화면 [${v.slice(1)}]이 창 ${win.cw}x${win.ch} 밖`);
        shown.push([room.id, v.slice(1)]);
      }
      for (let i = 0; i < shown.length; i++) for (let k = i + 1; k < shown.length; k++) if (hit(shown[i][1], shown[k][1])) bad.push(`M-방겹침 ${shown[i][0]} [${shown[i][1]}] × ${shown[k][0]} [${shown[k][1]}]`);
      const openIds = new Set(r.rooms.map((x) => x.id)), known = new Set([...ctx.info.open, ...ctx.info.folded]);
      for (const [id, v] of Object.entries(views)) {
        if (!openIds.has(id) && v[0]) bad.push(`M-방보임 펴져 있지 않은 방 ${id}의 화면이 보임 [${v.slice(1)}]`);
        if (!known.has(id)) bad.push(`M-방남음 main에 방 ${id}가 남았는데 화면의 칸 배열에는 없음`);
      }
      // ── main이 아는 상태
      if (vars.roomsShown !== (r.nOpen > 0)) bad.push(`M-상태 main roomsShown ${vars.roomsShown} ≠ 펴진 세션 ${r.nOpen}`);
      if (r.nOpen === 0 && vars.sizeBefore) bad.push('M-상태 펴진 세션이 없는데 main이 "열기 전 크기"를 아직 들고 있음');
      // 접은 목록 몫으로 더한 너비: 접은 것이 있으면 132px(화면 폭에 걸려 덜 넓어졌으면 그만큼), 없으면 0
      //   (화면 폭에 걸렸던 창을 그 뒤 손으로 줄이면 '덜 넓어진 값'이 그대로 남음 — 그 창 너비가 사용자가 정한 것이라 맞음)
      const railOk = r.nFold ? vars.railAdded >= 0 && vars.railAdded <= RAIL_W : vars.railAdded === 0;
      if (r.nOpen === 0 && !railOk) bad.push(`M-상태 main railAdded ${vars.railAdded} ≠ ${r.nFold ? RAIL_W : 0}(접은 세션 ${r.nFold} · 창 ${win.w}/${win.wa[2]})`);
    }
    // ── 창과 화면(작업 영역)
    const [ax, ay, aw, ah] = win.wa;
    if (win.visible) {
      if (!ctx.manualMove && (win.x < ax || win.y < ay)) bad.push(`W-밖 창 위 · 왼쪽이 화면 밖 (${win.x},${win.y}) 작업 영역 (${ax},${ay})`);
      // 사용자가 손으로 화면보다 크게 끌어 둔 창은 앱이 스스로 줄이지 않음 → 다시 화면 안 크기가 될 때까지 따지지 않음(ctx.userBig)
      if (!ctx.userBig && (win.w > aw || win.h > ah)) bad.push(`W-큼 창 ${win.w}x${win.h} > 화면 ${aw}x${ah}`);
      ctx.bigAfter = win.w > aw || win.h > ah;
      const inside = win.x >= ax && win.y >= ay && win.x + win.w <= ax + aw && win.y + win.h <= ay + ah;
      if (ctx.insideBefore && !ctx.manual && !inside) bad.push(`W-넘침 앱이 바꾼 창이 화면 밖으로 (${win.x},${win.y}) ${win.w}x${win.h} — 화면 ${aw}x${ah}`);
      ctx.insideAfter = inside;
    }
    // ── 방을 다 닫았으면(또는 다 접었으면) 열기 전 크기로
    if (r && ctx.pre && ctx.hadOpen && r.nOpen === 0 && ctx.pre.clean) {
      const wantW = Math.min(aw, ctx.pre.cw + (r.nFold ? RAIL_W : 0));
      if (Math.abs(win.cw - wantW) > 2) bad.push(`W-되돌림 너비 ${win.cw} ≠ 열기 전 ${ctx.pre.cw}${r.nFold ? ` + 접은 목록 ${RAIL_W}` : ''}`);
      if (ctx.pre.cleanH && Math.abs(win.ch - Math.min(ah, ctx.pre.ch)) > 2) bad.push(`W-되돌림 높이 ${win.ch} ≠ 열기 전 ${ctx.pre.ch}`);
      // 자리도(그사이 창을 옮기지 않았으면) — 접은 목록 몫으로 넓어져 화면 오른쪽을 넘으면 왼쪽으로 당겨지는 것은 맞음
      const wantX = Math.max(ax, Math.min(ctx.pre.x, ax + aw - win.w));
      if (Math.abs(win.x - wantX) > 2) bad.push(`W-되돌림 자리 x ${win.x} ≠ 열기 전 ${ctx.pre.x}`);
      const wantY = Math.max(ay, Math.min(ctx.pre.y, ay + ah - win.h));
      if (ctx.pre.cleanH && Math.abs(win.y - wantY) > 2) bad.push(`W-되돌림 자리 y ${win.y} ≠ 열기 전 ${ctx.pre.y}`);
    }
    return bad;
  }

  // ─────────────────────────────────────────────────────────────
  // 동작 — plan(i) = 지금 할 수 있으면 인자(args), 아니면 null · run(args) = 실제로 함(한 일을 글로 돌려줌)
  //   w = 고를 때의 무게. kind: 'size' 사용자가 창 크기를 바꿈 · 'move' 창을 옮김 · 'h' 내용 높이가 달라질 수 있음(창 높이 되돌림을 견주지 않음)
  // ─────────────────────────────────────────────────────────────
  const roomSel = (id, btn) => `#panes > .pane.room[data-room="${id}"] .pane-btn.${btn}`;
  /** 아직 열지 않은 세션 하나 고르기 */
  function planSession(i) {
    const c = [];
    for (const a of i.accs) if (!a.hidden) for (const s of a.sess) if (!i.sids.includes(s.id)) c.push({ acc: a.id, sess: s });
    return c.length ? pick(c) : null;
  }
  const scr = () => { const a = screen.getPrimaryDisplay().workArea; return [a.width, a.height]; };
  const ACT = {
    // ── 세션 열기
    openSide: { w: 16, plan: (i) => planSession(i), run: (a) => js(`openRoomFromHub(${J(a.acc)}, ${J(a.sess)}, 'side').then(() => '옆에 열기 ${a.acc}/${a.sess.id}')`) },
    openReplace: { w: 3, plan: (i) => (i.hub ? planSession(i) : null), run: (a) => js(`openRoomFromHub(${J(a.acc)}, ${J(a.sess)}, 'replace').then(() => '이 칸에서 열기 ${a.acc}/${a.sess.id}')`) },
    openClick: { w: 5,   // 세션 줄 · 생성물 줄을 진짜로 눌러서
      plan: async () => { const n = await js(`__fz.qa('#board .sess.can-go:not(.cut), #side-list .sess.can-go:not(.cut), #board .hg-row, #side-list .hg-row').filter(__fz.vis).length`); return n ? { idx: ri(0, n - 1) } : null; },
      run: async (a) => {
        const p = await js(`(()=>{const n=__fz.qa('#board .sess.can-go:not(.cut), #side-list .sess.can-go:not(.cut), #board .hg-row, #side-list .hg-row').filter(__fz.vis)[${a.idx}];return n?{p:__fz.pt(n,0,0.35,0.5),sid:n.dataset.sid}:null})()`);
        if (!p || !p.p) return null;
        await mouseClick(p.p); await sleep(150); return `세션 줄 누름 ${p.sid}`;
      } },
    // ── 방 칸 머리의 버튼들
    close: { w: 8, plan: (i) => (i.open.length ? { id: pick(i.open) } : null), run: async (a) => { const how = await clickSel(roomSel(a.id, 'close')); return how && `닫기 ${a.id}(${how})`; } },
    fold: { w: 9, plan: (i) => (i.open.length ? { id: pick(i.open) } : null), run: async (a) => { const how = await clickSel(roomSel(a.id, 'fold')); return how && `접기 ${a.id}(${how})`; } },
    split: { w: 4, plan: (i) => (i.open.length && !i.hub ? { id: pick(i.open) } : null), run: async (a) => { const how = await clickSel(roomSel(a.id, 'split')); return how && `분할 ${a.id}(${how})`; } },
    toWindow: { w: 7, plan: (i) => (i.open.length ? { id: pick(i.open) } : null), run: async (a) => { const how = await clickSel(roomSel(a.id, 'to-win')); await sleep(300); return how && `새 창으로 ${a.id}(${how})`; } },
    // 따로 연 창의 '허브에 넣기' 버튼을 그 창에서 누름(roomwin:toPane → roomWindowToPane → 'adopt')
    //   누름의 답은 기다리지 않음 — 앱이 누르자마자 그 창을 닫아, 기다리면 'Render frame was disposed before the request completed'가
    //   오류(E-오류)로 잡혔음(앱은 정상). 그 말만 정상으로 보고, 다른 실패(버튼이 없음 등)는 그대로 오류로 셈
    toPane: { w: 12, plan: () => { const ids = [...hub.roomWindows.keys()]; return ids.length ? { acc: pick(ids) } : null; },
      run: async (a) => {
        const r = hub.roomWindows.get(a.acc); if (!r || r.w.isDestroyed()) return null;
        r.w.webContents.executeJavaScript('document.getElementById("rw-topane").click()', true)
          .catch((e) => { if (!/Render frame was disposed/i.test(String(e?.message))) errors.push(`[동작 toPane] ${e?.message || e}`); });
        await sleep(300); return `허브에 넣기 ${a.acc}`;
      } },
    winClose: { w: 1, plan: () => { const ids = [...hub.roomWindows.keys()]; return ids.length ? { acc: pick(ids) } : null; }, run: async (a) => { const r = hub.roomWindows.get(a.acc); if (!r) return null; r.w.close(); return `따로 연 창 닫기 ${a.acc}`; } },
    // ── 접은 목록 · 전체 접기 · 허브 접기
    unfold: { w: 9, plan: (i) => (i.folded.length ? { idx: ri(0, i.folded.length - 1) } : null), run: async (a) => { const how = await clickSel('#room-rail .rr-open', a.idx); return how && `펴기 ${a.idx}째 줄(${how})`; } },
    railClose: { w: 4, plan: (i) => (i.folded.length ? { idx: ri(0, i.folded.length - 1) } : null), run: async (a) => { const how = await clickSel('#room-rail .rr-x', a.idx); return how && `접은 줄에서 닫기 ${a.idx}째(${how})`; } },
    foldAll: { w: 5, plan: (i) => (i.open.length ? {} : null), run: async () => { const how = await clickSel('#btn-fold-all'); return how && `세션 전체 접기(${how})`; } },
    hubFold: { w: 3, plan: (i) => (i.open.length && i.hub && !i.hubFolded ? {} : null), run: async () => { const how = await clickSel('#hub-fold'); return how && `계정 목록 접기(${how})`; } },
    hubUnfold: { w: 6, plan: (i) => (i.hubFolded ? {} : null), run: async () => { const how = await clickSel('#hub-unfold'); return how && `계정 목록 펴기(${how})`; } },
    hubClose: { w: 2, plan: (i) => (i.open.length && i.hub ? {} : null), run: async () => { const how = await clickSel('#hub-close'); return how && `허브 칸 닫기(${how})`; } },
    stack: { w: 5, plan: (i) => ({ dir: i.stackV ? 'h' : 'v' }), run: (a) => js(`(setRoomStack(${J(a.dir)}), '쌓는 방향 ${a.dir}')`) },
    // ── 나눔선
    divV: { w: 6, plan: (i) => (i.divV ? { idx: ri(0, i.divV - 1), d: pick([-400, -160, -60, 60, 160, 400, 900]) } : null),
      run: async (a) => { const p = await js(`__fz.pt('#panes > .divider:not(.h)', ${a.idx})`); if (!p) return null; await mouseDrag(p, { x: p.x + a.d, y: p.y }); return `세로 나눔선 ${a.idx} 끌기 ${a.d}`; } },
    divH: { w: 6, plan: (i) => (i.divH ? { idx: ri(0, i.divH - 1), d: pick([-500, -120, -40, 40, 120, 500]) } : null),
      run: async (a) => { const p = await js(`__fz.pt('#panes > .divider.h', ${a.idx})`); if (!p) return null; await mouseDrag(p, { x: p.x, y: p.y + a.d }); return `가로 나눔선 ${a.idx} 끌기 ${a.d}`; } },
    divDbl: { w: 2, plan: (i) => (i.divV + i.divH ? { idx: ri(0, i.divV + i.divH - 1) } : null),
      run: (a) => js(`(()=>{const d=__fz.qa('#panes > .divider')[${a.idx}];if(!d)return null;d.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));return '나눔선 ${a.idx} 두 번 누름'})()`) },
    // ── 창 크기 · 자리(사용자가 끈 것처럼 — hand면 끌기 시작 사건까지)
    resize: { w: 9, kind: 'size',
      plan: () => {
        const [sw, sh] = scr(), k = pick(['narrow', 'narrow', 'low', 'low', 'small', 'mid', 'mid', 'full', 'tallNarrow', 'wideLow', 'over']);
        const [cw, ch] = W().getContentSize();
        const size = { narrow: [ri(360, 520), pick([ch, ri(400, sh)])], low: [pick([cw, ri(600, sw)]), ri(260, 400)], small: [ri(600, 800), ri(400, 600)], mid: [ri(Math.round(sw * 0.5), Math.round(sw * 0.8)), ri(Math.round(sh * 0.5), Math.round(sh * 0.85))],
          full: [sw, sh], tallNarrow: [ri(360, 480), sh], wideLow: [sw, ri(260, 360)], over: [sw + 160, sh + 90] }[k];
        return { k, w: Math.min(size[0], sw + 160), h: Math.min(size[1], sh + 90), hand: rnd() < 0.6 };
      },
      run: async (a) => { const w = W(); if (a.hand) w.emit('will-resize'); w.setContentSize(a.w, a.h); await sleep(60); w.emit('resized'); return `창 크기 ${a.k} ${a.w}x${a.h}${a.hand ? '(끌어서)' : ''}`; } },
    move: { w: 3, kind: 'move',
      plan: () => { const [sw, sh] = scr(), b = W().getBounds(); if (b.width >= sw && b.height >= sh) return null; return { x: ri(0, Math.max(0, sw - b.width)), y: ri(0, Math.max(0, sh - b.height)) }; },
      run: async (a) => { W().setPosition(a.x, a.y); return `창 옮김 (${a.x},${a.y})`; } },
    // ── 보기 값
    perRow: { w: 4, kind: 'cols', plan: (i) => { const v = pick([1, 2, 3, 4, 5, 6, 8, 10].filter((x) => x !== i.set.perRow)); return { v }; }, run: (a) => js(`(saveSettings({ perRow: ${a.v} }), '한 줄 칸 수 ${a.v}')`) },
    sessRows: { w: 2, kind: 'h', plan: (i) => ({ v: pick([1, 2, 3, 5, 8, 10].filter((x) => x !== i.set.sessRows)) }), run: (a) => js(`(state.settings = { ...state.settings, sessRows: ${a.v} }, saveSettings({ sessRows: ${a.v} }), render(state), '세션 줄 수 ${a.v}')`) },
    cardScale: { w: 3, kind: 'h', plan: (i) => ({ v: pick(['auto', 0.6, 0.8, 1, 1.3, 1.6, 2].filter((x) => x !== i.set.cardScale)) }), run: (a) => js(`(saveSettings({ cardScale: ${J(a.v)} }), '칸 크기 ${a.v}')`) },
    // ── 계정 칸: 끌어 옮기기 · 숨기기 · 묶음 접기 · 더보기 · 메뉴
    dragCard: { w: 6,
      plan: (i) => { if (!i.boardShown || i.cols.length < 2 || i.dragging || i.settingsOpen) return null; const from = pick(i.cols), to = pick(i.cols.filter((x) => x !== from)); return { from, to, side: pick([0.25, 0.75]) }; },
      run: async (a) => {
        const p = await js(`__fz.dragPt(${J(a.from)})`), t = await js(`__fz.colBox(${J(a.to)})`);
        if (!p || !t) return null;
        await mouseDrag(p, { x: Math.round(t[0] + t[2] * a.side), y: Math.round(t[1] + Math.min(t[3] * 0.4, 60)) }, { steps: 8, hold: 120 });
        return `계정 칸 끌기 ${a.from} → ${a.to}의 ${a.side < 0.5 ? '앞' : '뒤'}`;
      } },
    // Higgsfield 칸을 판의 아무 데로(12-16 05:30 — 아무 줄 · 아무 칸에 놓기). fx · fy = 판 안에서의 비율(아래로는 판 밖까지)
    dragHiggs: { w: 7, kind: 'h',
      plan: (i) => (i.boardShown && i.pins.length && !i.dragging && !i.settingsOpen ? { id: pick(i.pins), fx: Math.round(rnd() * 100) / 100, fy: Math.round(rnd() * 115) / 100, esc: rnd() < 0.08 } : null),
      run: async (a) => {
        const p = await js(`__fz.dragPt(${J(a.id)})`), b = await js(`__fz.box(__fz.q('#board'))`);
        if (!p || !b) return null;
        const to = { x: Math.round(b[0] + b[2] * a.fx), y: Math.round(Math.max(40, Math.min(b[1] + b[3] * a.fy, W().getContentSize()[1] - 8))) };
        if (!a.esc) { await mouseDrag(p, to, { steps: 10, hold: 160 }); return `Higgsfield 칸 ${a.id} 끌기 → 판의 (${a.fx}, ${a.fy})`; }
        // 끄는 도중 Esc — 제자리로 돌아가고 자리가 저장되지 않아야 함
        mouse('mouseMove', p); await sleep(25); mouse('mouseDown', p); await sleep(40);
        for (let k = 1; k <= 8; k++) { mouse('mouseMove', { x: Math.round(p.x + ((to.x - p.x) * k) / 8), y: Math.round(p.y + ((to.y - p.y) * k) / 8) }, { modifiers: ['leftButtonDown'] }); await sleep(22); }
        await sleep(120); W().webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' }); W().webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' }); await sleep(60); mouse('mouseUp', to);
        return `Higgsfield 칸 ${a.id} 끌다가 Esc`;
      } },
    hide: { w: 2, kind: 'h', plan: (i) => { const c = i.accs.filter((x) => !x.hidden); return c.length > 1 ? { id: pick(c).id } : null; }, run: (a) => js(`api.hideAccount(${J(a.id)}, true).then(() => '계정 숨김 ${a.id}')`) },
    unhide: { w: 4, kind: 'h', plan: (i) => { const c = i.accs.filter((x) => x.hidden); return c.length ? { id: pick(c).id } : null; }, run: (a) => js(`api.hideAccount(${J(a.id)}, false).then(() => '계정 다시 보임 ${a.id}')`) },
    foldBlk: { w: 4, kind: 'h', plan: (i) => (i.blkHeads ? { idx: ri(0, i.blkHeads - 1) } : null),
      run: async (a) => { const how = await js(`(()=>{const n=__fz.qa('#board .foldable > .block-head').filter(__fz.vis)[${a.idx}];if(!n)return null;n.click();return n.textContent.trim().slice(0,14)})()`); return how && `묶음 접기 · 펴기 "${how}"`; } },
    more: { w: 4, kind: 'h', plan: (i) => (i.more ? { idx: ri(0, i.more - 1) } : null),
      run: async (a) => { const how = await js(`(()=>{const n=__fz.qa('#board .more-btn, #side-list .more-btn').filter(__fz.vis)[${a.idx}];if(!n)return null;const t=n.textContent;n.click();return t})()`); return how && `더보기 "${how}"`; } },
    menu: { w: 3, plan: (i) => (i.menuOpen ? { close: true } : i.boardShown && i.cols.length ? { id: pick(i.cols) } : null),
      run: async (a) => { if (a.close) return js(`(closeMenu(), '메뉴 닫기')`); const how = await clickSel(`#board > .col[data-id="${a.id}"] .col-menu`); return how && `계정 메뉴 열기 ${a.id}(${how})`; } },
    viewPop: { w: 2, plan: () => ({}), run: async () => { const how = await clickSel('#btn-view'); return how && `보기 조절 판 열고 닫기(${how})`; } },
    // ── 설정 판 · 테마 · 창 모드
    settings: { w: 4, kind: 'h', plan: (i) => (i.settingsOpen && rnd() < 0.6 ? { open: false } : { open: true, tab: pick(['acct', 'win', 'look', 'read', 'alert', 'widget', 'phone', 'log']) }),
      run: (a) => js(a.open ? `(toggleSettings(true), setTab(${J(a.tab)}), '설정 판 열기 ${a.tab}')` : `(toggleSettings(false), '설정 판 닫기')`) },
    theme: { w: 3, kind: 'h', plan: (i) => { const c = [['basic', 'dark'], ['basic', 'light'], ['glass', 'dark'], ['glass', 'light']].filter(([l, m]) => l !== i.set.look || m !== i.set.mode); const [look, mode] = pick(c); return { look, mode, mono: rnd() < 0.15 ? !i.set.mono : i.set.mono }; },
      run: (a) => js(`(saveSettings({ look: ${J(a.look)}, mode: ${J(a.mode)}, mono: ${a.mono} }), '테마 ${a.look} ${a.mode}${a.mono ? ' 흑백' : ''}')`) },
    float: { w: 2, kind: 'size', plan: (i) => ({ on: !i.set.floatFrame }), run: async (a) => { const old = W(); jsRaw(`(saveSettings({ floatFrame: ${a.on} }), 1)`).catch(() => {});   // 답을 기다리지 않음 — 창이 다시 만들어지며 옛 화면이 사라져 답이 안 올 수 있음
        for (let t = 0; t < 60 && W() === old; t++) await sleep(50); await sleep(300); await ensureProbe(); return `칸만 띄우기 ${a.on ? '켬' : '끔'}(창을 다시 만듦)`; } },
    floatClear: { w: 1, plan: (i) => (i.set.floatFrame ? { on: !i.set.floatClear } : null), run: (a) => js(`(saveSettings({ floatClear: ${a.on} }), '칸만 띄우기 — 바탕 숨김 ${a.on}')`) },
    autoHide: { w: 2, kind: 'h', plan: (i) => ({ on: !i.set.autoHideBar }), run: (a) => js(`(saveSettings({ autoHideBar: ${a.on} }), '메뉴바 자동 숨김 ${a.on}')`) },
    fitHeight: { w: 2, kind: 'h', plan: (i) => ({ on: !i.set.fitHeight }), run: (a) => js(`(saveSettings({ fitHeight: ${a.on} }), '창 높이 자동 맞춤 ${a.on}')`) },
    // 마우스가 창 안 · 밖(main이 커서 자리를 보고 화면에 알리는 것과 같은 소식 — 여기에는 진짜 커서가 없어 소식만 보냄)
    cursor: { w: 4, kind: 'h', plan: () => ({ inside: rnd() < 0.5 }), run: async (a) => { const wc = W().webContents; wc.send('float:inside', a.inside); wc.send('bar:hover', a.inside); return `마우스가 창 ${a.inside ? '안' : '밖'}`; } },
    // ── 위젯 모드
    widgetIn: { w: 2, kind: 'h', plan: (i) => (!widget.active() ? { keep: rnd() < 0.3 } : null),
      run: async (a) => { store.setSettings({ widgetKeepHub: a.keep }); await hub.broadcast(poller.state()); await widget.enter({ reduced: rnd() < 0.5 }); await sleep(200);
        // 위젯 창이 놓인 화면(작업 영역) 안에 있나
        const ww = widget.window();
        if (ww && !ww.isDestroyed()) { const b = ww.getBounds(), wa = screen.getDisplayMatching(b).workArea; const cx = b.x + b.width / 2, cy = b.y + b.height / 2;   // 위젯 창은 그림자 · 캐릭터가 걷는 자리까지라 보이는 면보다 큼 → 가운데가 화면 안인지만
          if (cx < wa.x || cy < wa.y || cx > wa.x + wa.width || cy > wa.y + wa.height) errors.push(`W-위젯 위젯 창이 화면 밖 (${b.x},${b.y}) ${b.width}x${b.height} — 작업 영역 ${wa.width}x${wa.height}`); }
        return `위젯으로${a.keep ? '(창과 함께)' : ''}`; } },
    widgetOut: { w: 30, kind: 'h', plan: () => (widget.active() ? {} : null), run: async () => { await widget.exit({ reduced: rnd() < 0.5 }); await sleep(200); return '위젯에서 나옴'; } },
    // ── 상태가 새로 옴
    sim: { w: 6, kind: 'h',
      plan: () => { const ok = [...(simIds.has('b') ? ['base', 'reply', 'info', 'warn', 'limit'] : []), ...(simIds.has('c') ? ['reset'] : []), ...(simIds.has('a') ? ['login'] : [])]; return ok.length ? { step: pick(ok) } : null; },   // 단계들은 계정 b · c · a를 고침(test/feed-sim.js) — 그 계정이 없는 판에서는 그 단계를 빼고
      run: async (a) => {
        if (a.step === 'base') hub.feed.reset();
        for (const u of global.__feedSim.step(a.step)) { u.before?.(); if (u.silent) hub.feed.update(poller.state(), { now: u.now, silent: true }); else await hub.broadcast(poller.state(), { feedNow: u.now }); }
        return `상태 단계 ${a.step}`;
      } },
    rebroadcast: { w: 3, plan: () => ({}), run: async () => { await hub.broadcast(poller.state()); return '같은 상태가 다시 옴'; } },
    title: { w: 2, plan: (i) => (i.open.length + i.folded.length ? { id: pick([...i.open, ...i.folded]), t: pick(['Claude', '새 제목', '아주 긴 세션 제목이 페이지에서 왔을 때 칸 머리가 어떻게 되는지 보는 제목 — 줄임표', 'A']) } : null),
      run: async (a) => { hub.sendRoomEvent({ type: 'title', id: a.id, title: a.t }); return `방 제목이 바뀜 ${a.id} "${a.t.slice(0, 12)}"`; } },
    scroll: { w: 1, plan: () => ({ y: pick([0, 120, 600, 5000]) }), run: (a) => js(`(document.querySelector('#hub-scroll').scrollTop = ${a.y}, '허브 내려 보기 ${a.y}')`) },
  };
  // 허브 창이 숨어 있는 동안(위젯 모드)에는 이 동작들만
  const WHILE_HIDDEN = new Set(['widgetOut', 'sim', 'rebroadcast', 'theme']);

  /** 무게대로 하나 고름(할 수 없는 동작은 건너뜀) */
  async function choose(info, hidden) {
    let names = Object.keys(ACT).filter((n) => (!cfg.only || cfg.only.includes(n)) && (!hidden || WHILE_HIDDEN.has(n)));
    for (let guard = 0; guard < 40 && names.length; guard++) {
      const total = names.reduce((s, n) => s + ACT[n].w, 0);
      let x = rnd() * total, name = names[names.length - 1];
      for (const n of names) { x -= ACT[n].w; if (x < 0) { name = n; break; } }
      const args = await ACT[name].plan(info);
      if (args) return { act: name, args };
      names = names.filter((n) => n !== name);
    }
    return null;
  }

  // ─────────────────────────────────────────────────────────────
  // 돌리기
  // ─────────────────────────────────────────────────────────────
  async function run() {
    const res = { cfg, steps: 0, bad: 0, codes: {}, first: {}, acts: {}, known: {}, ended: 'ok', metrics: { minRoomW: null, minRoomH: null, maxFillW: 0, maxFillH: 0 } };
    const line = (o) => fs.appendFileSync(logFile, J(o) + '\n');
    let shots = 0, pre = null, insideBefore = true, lastInfo = null, userBig = false, cur = null;   // cur = 지금 하는 동작(멈췄을 때 어느 동작에서였는지 적으려고)
    const userFold = new Set();   // 사용자가 손으로 접은 방(접기 버튼 · 전체 접기) — 창을 늘려도 펴지면 안 됨
    let setWin = null;   // 세션을 편 채 설정을 열기 직전의 창 { cw, ch, x, y, clean } — 설정을 닫아 되편 뒤 견줌(그사이 창 크기 · 자리를 손댔으면 clean = false)
    try {
      await ensureProbe();
      await settle();
      { const m = await measureAll(); const bad = check(m, { info: await js('__fz.info()'), insideBefore: false, manual: true }); line({ i: 0, act: '(켠 직후)', bad, win: m.win }); if (bad.length) { res.bad += bad.length; for (const b of bad) { const c = b.split(' ')[0]; res.codes[c] = (res.codes[c] || 0) + 1; res.first[c] = res.first[c] || { i: 0, msg: b }; } }
        insideBefore = !!m.win && m.win.x >= m.win.wa[0] && m.win.y >= m.win.wa[1] && m.win.x + m.win.w <= m.win.wa[0] + m.win.wa[2] && m.win.y + m.win.h <= m.win.wa[1] + m.win.wa[3]; }
      const total = cfg.script ? cfg.script.length : Number(cfg.steps) || 50;
      for (let i = 1; i <= total; i++) {
        await ensureProbe();
        const hidden = !W().isVisible();
        const info = await js('__fz.info()');
        const [cw, ch] = W().getContentSize();
        // 방이 하나도 없을 때의 창 크기 = '열기 전 크기'. 방이 있는 동안 사용자가 크기를 바꾸면(clean) · 내용 높이가 달라질 수 있으면(cleanH) 견주지 않음
        if (!hidden && !info.open.length && !info.folded.length) { const b0 = W().getBounds(); pre = { cw, ch, x: b0.x, y: b0.y, clean: true, cleanH: true }; }
        const step = cfg.script ? cfg.script[i - 1] : await choose(info, hidden);
        if (!step) { line({ i, act: '(할 동작 없음)' }); continue; }
        const A = ACT[step.act];
        cur = { i, ...step };
        if (pre && (A.kind === 'size' || A.kind === 'move' || A.kind === 'cols')) pre.clean = false;   // cols: 한 줄 칸 수를 바꾸면 앱이 창 너비를 그 칸 수에 맞춤(접은 세션만 있을 때)
        if (pre && (A.kind === 'h' || A.kind === 'cols' || (info.set.fitHeight && info.folded.length && !info.open.length))) pre.cleanH = false;
        // 설정 여닫기 견주기: 세션을 편 채 설정을 여는 동작이면 지금 창을 적어 둠. 그사이 창을 손대는 동작(크기 · 자리 · 칸 수 · 창 다시 만들기)이 끼면 견주지 않음
        if (step.act === 'settings' && step.args.open && !info.settingsOpen && info.open.length && !hidden) { const b0 = W().getBounds(); setWin = { cw, ch, x: b0.x, y: b0.y, clean: !W().isMaximized() && !W().isFullScreen() }; }
        else if (setWin && (A.kind === 'size' || A.kind === 'move' || A.kind === 'cols' || step.act === 'widgetIn' || step.act === 'widgetOut')) setWin.clean = false;
        const t0 = Date.now();
        notes.length = 0;
        let desc = null, threw = null;
        try { desc = await A.run(step.args); } catch (e) { threw = e; }
        if (threw) errors.push(`[동작 ${step.act}] ${threw.message}`);
        if (desc == null && !threw) { line({ i, act: step.act, args: step.args, skip: true }); continue; }
        res.acts[step.act] = (res.acts[step.act] || 0) + 1;
        if (W().isVisible()) await ensureProbe();
        // 메뉴바 자동 숨김: 마우스가 메뉴바를 떠나고 0.7초 뒤에 접힘(+ 접히는 0.2초) — 일부러 늦게 바뀌는 것이라 그만큼 기다린 뒤에 잼
        if (store.settings.autoHideBar) await sleep(1000);
        const settled = await settle();
        const m1 = await measureAll();
        await sleep(500);
        const m2 = await measureAll();
        const infoAfter = W().isVisible() ? await js('__fz.info()') : info;
        const ctx = { info: infoAfter, pre, hadOpen: info.open.length > 0, insideBefore, manual: A.kind === 'size' || A.kind === 'move', manualMove: A.kind === 'move', userBig: userBig || A.kind === 'size' };
        // 손으로 화면보다 크게 · 화면 밖으로 놓은 뒤에는, 앱이 스스로 안으로 들여 놓을 때까지 '넘침'을 따지지 않음
        const bad = check(m2, ctx);
        insideBefore = ctx.insideAfter !== undefined ? ctx.insideAfter : insideBefore;
        if (ctx.bigAfter !== undefined) userBig = ctx.bigAfter && ctx.userBig;   // 손으로 키운 것이 아직 화면보다 큼
        if (m1.r) for (const e of m1.r.errs) bad.push(`E-오류 [허브] ${e}`);
        // ── 설정을 닫았으면: 접어 둔 세션(info.stash — 닫기 직전)이 그 차례대로 되펴졌나. 그사이 닫은 세션은 빼고, 한도(쌓는 방향을 바꿨을 때)를 넘는 것은 접힌 채
        if (step.act === 'settings' && !step.args.open && info.settingsOpen && info.stash && m2.r) {
          const want = info.stash.open.filter((id) => info.folded.includes(id));
          const room = Math.max(1, infoAfter.stackV ? infoAfter.cap : infoAfter.cap - (info.stash.hadHub ? 1 : 0));   // 펼 수 있는 방 수(옆으로는 허브 칸 몫을 뺌)
          const exp = want.slice(0, room);
          if (J(infoAfter.open) !== J(exp)) bad.push(`C-설정되펴기 설정을 닫은 뒤 펴진 세션 [${infoAfter.open}] ≠ 접어 둔 것 [${exp}]`);
          else if (setWin && setWin.clean && exp.length === info.stash.open.length && (infoAfter.stackV ? 'v' : 'h') === info.stash.stack) {
            const w = m2.win;
            if (Math.abs(w.cw - setWin.cw) > 2 || Math.abs(w.ch - setWin.ch) > 2 || Math.abs(w.x - setWin.x) > 2 || Math.abs(w.y - setWin.y) > 2) bad.push(`W-설정되돌림 설정을 닫은 뒤 창 ${w.cw}x${w.ch}@${w.x},${w.y} ≠ 열기 전 ${setWin.cw}x${setWin.ch}@${setWin.x},${setWin.y}`);
          }
        }
        // ── 창이 좁아 저절로 접기(renderer/panes-fit.js — 12-16 22:28 시안 5 나): 사용자가 접은 세션은 창 크기를 바꿔도 접힌 채, 창을 줄인 뒤에는 펴진 세션이 다 들어감
        if (A.kind === 'size' && step.act === 'resize') {
          for (const id of userFold) if (infoAfter.open.includes(id)) bad.push(`C-접은것 사용자가 접은 방 ${id}가 창 크기를 바꾼 뒤 펴짐`);
          if (!infoAfter.fit) bad.push(`C-자동접기 창을 바꾼 뒤에도 펴진 방 ${infoAfter.open.length}개가 좁거나 낮음(창 ${infoAfter.win})`);
        }
        if (step.act === 'fold' && infoAfter.folded.includes(step.args.id)) userFold.add(step.args.id);
        if (infoAfter.open.length === 0 && info.open.length && !infoAfter.stash) for (const id of infoAfter.folded) userFold.add(id);
        for (const id of [...userFold]) if (!infoAfter.folded.includes(id)) userFold.delete(id);
        if (!infoAfter.stash) setWin = null;   // 접어 둔 것이 없어짐(되폈거나 · 사용자가 세션을 펴서 버렸거나)
        if (!settled) bad.push('T-흔들림 4초 동안 자리가 멈추지 않음');
        else if (sig(m1) !== sig(m2)) { await sleep(900); const m3 = await measureAll(); bad.push(`${sig(m2) === sig(m3) ? 'T-늦음' : 'T-흔들림'} 자리 잡은 뒤 0.5초 사이에 바뀜 ${diffOf(m1, m2)}`); }
        // 글 넘침(판마다 도는 ui-check와 같은 규칙) — 허브가 보일 때만
        if (m2.r) {
          const o1 = JSON.parse(await js(overflowSrc)); for (const it of o1.items) bad.push(`B-넘침 ${it}`);
          const o2 = JSON.parse(await js(overflowSideSrc)); for (const it of o2.items) bad.push(`S-넘침 ${it}`);
          // ── 알려 둔 것(주인이 정할 것으로 보고서에 남긴 것 — 정해서 고치면 여기서 빼야 다시 지켜짐). 걸림으로 세지 않고 known에 횟수만 적음
          //   ① 좁은 허브: 세션을 연 채 창을 아주 좁게 줄여 계정 목록(허브 칸)이 바닥 너비(240px) 아래로 눌린 때 — 목록의 글 넘침 · 가로 스크롤
          //   ② (뺌 — 12-16 10:55 시안 1 가로 정함) 옆 칸 모드의 설정 판: 세션을 연 채 설정을 열면 좁은 계정 목록 칸 안에 떠서 라벨이 잘렸음
          //      → 이제 설정을 열면 펴 둔 세션을 접고 세션을 펴면 설정 판이 닫혀 그런 꼴이 없음(C-설정이 지킴). 설정 판의 넘침은 다시 걸림으로 셈
          //   ③ 아주 좁은 방 칸: 방을 여럿 연 채 창을 아주 좁게 줄여 방 칸이 200px도 안 될 때 — 머리 제목이 20px 미만 · 버튼이 잘림 · (48px 바닥에서도 안 들어가면) 끝 칸 · 접은 목록이 창 밖
          const side = infoAfter.sideList, hubW = m2.r.hubW;
          const tiny = new Set(m2.r.rooms.filter((x) => x.pane[2] < 200).map((x) => `room:${x.id}`));
          const known = (name, test) => { for (let k = bad.length - 1; k >= 0; k--) if (test(bad[k])) { bad.splice(k, 1); res.known[name] = (res.known[name] || 0) + 1; } };
          if (side && hubW < 240) known('좁은 허브', (x) => x.startsWith('S-넘침') || x.startsWith('B-가로스크롤 #hub-scroll'));
          //   ④ 한 칸 너비의 Higgsfield 칸: '한 줄 1칸'이나 칸 너비 1로 Higgsfield 칸이 한 칸(배율을 뺀 너비 260px 미만)일 때 — 생성물 제목 · 동그라미 라벨 · 구간 버튼이 40px 미만
          if (m2.r.pinMinW != null && m2.r.pinMinW < 260) known('한 칸 너비의 Higgsfield 칸', (x) => (x.startsWith('B-넘침') && !/#(bar|caps|cap-|btn-|updated|brand|hidden-n)|set-|acct-/.test(x)) || x.startsWith('B-가로스크롤 #hub-scroll'));   // 메뉴바(#…) · 설정 판 것은 그대로 걸림
          if (tiny.size) known('아주 좁은 방 칸', (x) => /^(P-제목|P-닫기|P-밖|M-방자리|S-넘침) /.test(x));
          //   ⑤ (뺌 — 12-16 22:28 시안 4 가 '깨지지않게') 접은 목록 옆의 좁은 설정 판 → 좁은 창에서 설정을 여는 동안 접은 목록을 감춤(03-panes.css 끝)
          // 최적화를 볼 값: 가장 좁은 · 낮은 방, 창이 화면을 덮는 비율
          for (const room of m2.r.rooms) { const M = res.metrics; if (M.minRoomW == null || room.body[2] < M.minRoomW) M.minRoomW = room.body[2]; if (M.minRoomH == null || room.body[3] < M.minRoomH) M.minRoomH = room.body[3]; }
          res.metrics.maxFillW = Math.max(res.metrics.maxFillW, Math.round((m2.win.w / m2.win.wa[2]) * 100)); res.metrics.maxFillH = Math.max(res.metrics.maxFillH, Math.round((m2.win.h / m2.win.wa[3]) * 100));
        }
        const rec = { i, act: step.act, args: step.args, desc, ms: Date.now() - t0, win: [m2.win.x, m2.win.y, m2.win.cw, m2.win.ch], open: infoAfter.open.length, folded: infoAfter.folded.length, stack: infoAfter.stackV ? 'v' : 'h',
          rooms: m2.r ? m2.r.rooms.map((x) => [x.id, x.body[2], x.body[3]]) : null, hubW: m2.r ? m2.r.hubW : null, notes: notes.slice(), bad };
        line(rec);
        res.steps++;
        if (bad.length) {
          res.bad += bad.length;
          let fresh = false;
          for (const b of bad) { const c = b.split(' ')[0]; res.codes[c] = (res.codes[c] || 0) + 1; if (!res.first[c]) { res.first[c] = { i, act: step.act, msg: b }; fresh = true; } }
          // 사진: 코드마다 처음 걸린 때 + 그 밖에는 실행마다 몇 장만(shotAll이면 모두)
          if ((fresh || cfg.shotAll || shots < 4) && W().isVisible()) { shots++; try { fs.writeFileSync(path.join(out, `bad_${String(i).padStart(3, '0')}.png`), (await W().webContents.capturePage()).toPNG()); } catch { /* 사진은 못 찍어도 계속 */ } }
        }
        if (cfg.shotAll && !bad.length && W().isVisible()) { try { fs.writeFileSync(path.join(out, `step_${String(i).padStart(3, '0')}.png`), (await W().webContents.capturePage()).toPNG()); } catch { /* 계속 */ } }
        lastInfo = infoAfter;
      }
    } catch (e) {
      res.ended = `멈춤: ${e.message}`;
      line({ i: -1, act: '(멈춤)', at: cur, bad: [`E-오류 [시험 도구] ${e.stack || e.message}`] });
      res.bad++; res.codes['E-오류'] = (res.codes['E-오류'] || 0) + 1; res.first['E-오류'] = res.first['E-오류'] || { i: -1, msg: e.message };
    }
    // 걸린 씨앗을 다시 낼 때: 끝 상태에서 돌려 볼 JS(설정 endJs — fuzz-run.js --end-js)의 결과를 터미널에
    if (cfg.endJs) console.log('[훑기 끝 JS]', await jsRaw(cfg.endJs).catch((e) => `오류 ${e.message}`));
    res.last = lastInfo ? { open: lastInfo.open.length, folded: lastInfo.folded.length, set: lastInfo.set } : null;
    fs.writeFileSync(path.join(out, 'result.json'), J(res, null, 1));
    console.log(`[훑기] 씨앗 ${cfg.seed} 동작 ${res.steps} 걸림 ${res.bad} ${J(res.codes)} ${res.ended}`);
    server.close();
    hub.quit(0);
  }
  /**
   * Higgsfield 칸 자리 전수 검사(설정 mode: 'pins') — 끌기 없이 자리 값을 바로 주고 실제 화면에서 잼:
   *   한 줄 칸 수 1~8 × Higgsfield 가로 1~3 × 놓을 수 있는 모든 (줄, 칸)과 한 줄 더 아래까지. 자리마다 칸 겹침 · 판 밖 · 가로 스크롤 · 위 틈 · 자리 값을 봄.
   *   (규칙만 도는 빠른 전수 검사는 test/board-place.test.js — 여기는 격자 · 줄 높이 · 아래 칸 올리기(packBoard)까지 실제로 그려서)
   */
  async function runPins() {
    const res = { cfg, mode: 'pins', steps: 0, bad: 0, codes: {}, first: {}, acts: {}, metrics: {}, ended: 'ok', list: [] };
    const frames = 'new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => r(1), 30)))))';
    try {
      await ensureProbe();
      const hid = (await js('__fz.info()')).pins[0];
      if (!hid) throw new Error('Higgsfield 칸이 없음(CU_SIM_HIGGS=1로 띄울 것)');
      let shots = 0;
      for (let N = 1; N <= 8; N++) for (let span = 1; span <= 3; span++) {
        // 한 줄 칸 수 · 칸 너비는 실제 저장 길로(창 너비도 그 칸 수에 맞춰짐), 자리는 아래에서 상태에 바로 적어 다시 그림
        await js(`saveSettings({ perRow: ${N}, fitHeight: false, cardScale: 'auto', acctOpts: { ${J(hid)}: { span: ${span} } } }).then(() => 1)`);
        await sleep(450); await ensureProbe();
        const g = await js('gridN'), rows = await js('boardPlace().rows');
        for (let r = 0; r <= rows + 1; r++) for (const c of [null, ...Array.from({ length: g }, (_, k) => k)]) {
          await js(`(() => { const o = { ...state.settings.acctOpts }; o[${J(hid)}] = { span: ${span}${r ? `, pinRow: ${r}` : ''}${c == null ? '' : `, pinCol: ${c}`} }; state.settings = { ...state.settings, acctOpts: o }; render(state); return ${frames}; })()`);
          const m = await js('__fz.measure()');
          if (m.probeError) throw new Error(m.probeError);
          const bad = [...m.bad, ...errors.splice(0).map((e) => `E-오류 ${e}`), ...m.errs.map((e) => `E-오류 [허브] ${e}`)];
          res.steps++;
          if (bad.length) {
            res.bad += bad.length; res.list.push({ N, g, span, r, c, bad: bad.slice(0, 6) });
            for (const b of bad) { const code = b.split(' ')[0]; res.codes[code] = (res.codes[code] || 0) + 1; res.first[code] = res.first[code] || { i: res.steps, msg: `N${N} 가로${span} (${r},${c}) ${b}` }; }
            if (shots++ < 6) fs.writeFileSync(path.join(out, `pin_bad_N${N}_s${span}_r${r}_c${c}.png`), (await W().webContents.capturePage()).toPNG());
          } else if (cfg.shotAll && N === 5 && span === 2 && (c === 0 || c === 2 || c == null)) fs.writeFileSync(path.join(out, `pin_N${N}_s${span}_r${r}_c${c}.png`), (await W().webContents.capturePage()).toPNG());
        }
        // 끝으로 그 꼴의 마지막 자리를 실제로 저장해, 저장소가 줄 자리(pinRow)를 그대로 돌려주는지
        const saved = await js(`saveAcctOpt(${J(hid)}, { span: ${span}, pinRow: 1, pinCol: 0 }).then(() => state.settings.acctOpts[${J(hid)}])`);
        if (!saved || saved.pinRow !== 1 || saved.pinCol !== 0) { res.bad++; res.codes['B-붙박이'] = (res.codes['B-붙박이'] || 0) + 1; res.first['B-붙박이'] = res.first['B-붙박이'] || { i: res.steps, msg: `저장한 자리가 돌아오지 않음 ${J(saved)}` }; }
      }
    } catch (e) { res.ended = `멈춤: ${e.message}`; res.bad++; res.codes['E-오류'] = (res.codes['E-오류'] || 0) + 1; res.first['E-오류'] = { i: -1, msg: e.message }; }
    fs.writeFileSync(path.join(out, 'result.json'), J(res, null, 1));
    console.log(`[훑기 — Higgsfield 자리] 배치 ${res.steps} 걸림 ${res.bad} ${J(res.codes)} ${res.ended}`);
    server.close();
    hub.quit(0);
  }
  /** 두 번 잰 것에서 달라진 곳을 짧게 */
  function diffOf(a, b) {
    const out = [];
    if (J(a.win) !== J(b.win)) out.push(`창 ${a.win.cw}x${a.win.ch}@${a.win.x},${a.win.y} → ${b.win.cw}x${b.win.ch}@${b.win.x},${b.win.y}`);
    if (J(a.views) !== J(b.views)) out.push('방 화면 자리');
    if (a.r && b.r) for (const k of Object.keys(a.r.geo)) if (J(a.r.geo[k]) !== J(b.r.geo[k])) out.push(`${k}: ${J(a.r.geo[k]).slice(0, 120)} → ${J(b.r.geo[k]).slice(0, 120)}`);
    return out.join(' / ').slice(0, 500);
  }
  // 전체 지킴이: 동작마다 넉넉히 6초 + 60초를 넘기면 끊음(창이 멎어 끝나지 않는 일이 없게)
  setTimeout(() => { try { fs.writeFileSync(path.join(out, 'result.json'), J({ cfg, ended: '시간 넘김', bad: 1, codes: { 'E-오류': 1 }, first: { 'E-오류': { i: -1, msg: '시험이 정한 시간 안에 끝나지 않음' } }, steps: 0, acts: {}, metrics: {} })); } catch { /* 그래도 끝냄 */ } hub.quit(3); },
    ((cfg.script ? cfg.script.length : Number(cfg.steps) || 50) * 6 + 60) * 1000);
  setTimeout(cfg.mode === 'pins' ? runPins : run, Number(cfg.wait) || 1800);
}

module.exports = { start };
