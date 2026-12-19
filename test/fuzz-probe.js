// 경우의 수 훑기(test/fuzz-layout.sh)의 화면 쪽 재는 도구 — test/fuzz-driver.js가 허브 화면에 넣어 돌림(창을 다시 만들면 다시 넣음).
//   허브 화면의 스크립트들은 한 전역 자리를 같이 쓰므로(panes · state · hubFolded · hideRooms …) 여기서 그대로 읽는다.
//   하는 일 셋:
//     __fz.info()     다음 동작을 고를 때 볼 지금 상태(펴진 · 접은 세션, 계정과 세션, 열린 판 …)
//     __fz.measure()  동작 하나가 끝난 뒤의 자리(geo — 0.5초 뒤 다시 재서 같아야 함)와 어긴 것(bad — '코드 설명' 글줄들)
//     __fz.pt(…)      진짜 마우스 사건을 보낼 자리(그 자리에 실제로 그 요소가 놓여 있을 때만) · 그 밖의 작은 도우미
//   재는 규칙(bad의 코드):
//     P-겹침 · P-밖 · P-제목 · P-닫기   #panes 안의 칸 · 나눔선 · 접은 목록이 서로 겹치거나 밖으로 나감 / 방 머리 제목 20px 미만 / 닫기 버튼이 칸 밖
//     B-겹침 · B-가로스크롤              계정 칸끼리 겹침 / 허브 · 문서에 가로 스크롤
//     B-판밖 · B-틈 · B-붙박이          계정 칸이 판(#board) 밖으로 / 위 칸과의 세로 틈이 벌어지거나 파고듦 / Higgsfield 칸의 자리가 설정 · 규칙과 다름
//     B-창버튼                          메뉴바의 버튼 묶음이 창 버튼 자리로 들어가거나 이름과 겹침
//     C-펴진수 · C-접은수 · C-목록 · C-분할 · C-전체접기 · C-머리   화면의 칸 수 · body 표시 · 메뉴바 버튼이 칸 배열(panes)과 다름
//     C-설정                            설정 판이 열려 있는데 펴진 세션이 있음(12-16 10:55 시안 1 가 — 설정을 열면 펴 둔 세션을 접고, 세션을 펴면 설정 판이 닫혀야 함)
//   (글 넘침은 test/ui-overflow.js를 그대로 돌려 driver가 따로 셈 — B-넘침 · S-넘침)
(() => {
  const q = (s, r = document) => r.querySelector(s), qa = (s, r = document) => [...r.querySelectorAll(s)];
  const box = (n) => { const r = n.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; };
  const vis = (n) => { if (!n || !n.isConnected) return false; const r = n.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return false; for (let p = n; p; p = p.parentElement) { const c = getComputedStyle(p); if (c.display === 'none' || c.visibility === 'hidden') return false; } return true; };
  /** 두 상자가 가로 · 세로 모두 tol px 넘게 겹치나 */
  const hit = (a, b, tol = 1) => Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]) > tol && Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]) > tol;
  const errs = [];
  window.addEventListener('error', (e) => errs.push(`error ${e.message} @${String(e.filename || '').split('/').pop()}:${e.lineno}`));
  window.addEventListener('unhandledrejection', (e) => errs.push(`rejection ${e.reason && (e.reason.stack || e.reason.message) || e.reason}`));

  /** #panes 안 아이의 이름표 */
  const kidName = (n) => n.id === 'hub-pane' ? 'hub' : n.id === 'room-rail' ? 'rail' : n.classList.contains('divider') ? (n.classList.contains('h') ? 'div-h' : 'div-v') : `room:${n.dataset.room}`;

  function info() {
    const accs = (state?.accounts || []).map((a) => ({
      id: a.id, service: a.service || 'claude', hidden: !!a.hidden, status: a.status,
      sess: (a.sessions || []).filter((x) => x && x.id && !x.noGo).slice(0, 8).map((x) => ({ id: x.id, kind: x.kind, title: x.title })),
    }));
    const st = state?.settings || {};
    return {
      ready: !!state, open: openRooms().map((p) => p.id), folded: foldedRooms().map((p) => p.id), sids: panes.filter((p) => p.kind === 'room').map((p) => p.sid),
      fit: openRooms().length < 2 || roomsFit(openRooms().length), auto: autoFolded().map((p) => p.id),   // 창이 좁아 저절로 접기(panes-fit.js)
      hub: hasHub(), hubFolded, stackV: stackV(), full: roomsFull(), cap: stackV() ? roomCapV() : paneCap(), sideList: document.body.classList.contains('side-list'),
      accs, cols: qa('#board > .col').map((n) => n.dataset.id), pins: qa('#board > .col[data-pin="1"]').map((n) => n.dataset.id), board: box(q('#board', hubPaneEl)), boardShown: vis(q('#board', hubPaneEl)),
      divV: qa('#panes > .divider:not(.h)').length, divH: qa('#panes > .divider.h').length,
      more: qa('#board .more-btn, #side-list .more-btn').filter(vis).length, slRows: qa('#side-list .sl-row').length,
      blkHeads: qa('#board .foldable > .block-head').filter(vis).length,
      // 설정을 여는 동안 접어 둔 세션(panes-rooms.js settingsStash) — 설정을 닫은 뒤 이 방들이 다시 펴졌는지 driver가 견줌
      stash: settingsStash ? { open: settingsStash.open.map((o) => o.id), hadHub: settingsStash.hadHub, stack: settingsStash.stack ? 'v' : 'h' } : null,
      settingsOpen: !!q('#settings-wrap', hubPaneEl)?.classList.contains('open'), viewOpen: !q('#view-pop').hidden, menuOpen: !q('#menu').hidden, modalOpen: typeof modalOpen !== 'undefined' && modalOpen,
      dragging: drag.active || drag.settling, editing: !!editingId, hideRooms,
      set: { perRow: st.perRow, sessRows: st.sessRows, cardScale: st.cardScale, look: st.look, mode: st.mode, mono: !!st.mono, floatFrame: !!st.floatFrame, floatClear: st.floatClear !== false,
        autoHideBar: !!st.autoHideBar, fitHeight: st.fitHeight !== false, roomStack: st.roomStack === 'v' ? 'v' : 'h', widgetKeepHub: !!st.widgetKeepHub, hasWinSize: !!st.windowSize },
      win: [innerWidth, innerHeight], scr: [screen.availWidth, screen.availHeight],
    };
  }

  function measure() {
    const bad = [], host = q('#panes'), H = box(host), cls = document.body.classList;
    const kids = [...host.children].map((n) => ({ n, name: kidName(n), b: box(n) }));
    // ── 칸 · 나눔선 · 접은 목록: 서로 겹치지 않고 #panes 안에
    for (let i = 0; i < kids.length; i++) {
      const a = kids[i];
      if (a.name === 'rail' && !vis(a.n) && innerWidth <= 491 && q('#settings-wrap', hubPaneEl)?.classList.contains('open')) continue;   // 좁은 창에서 설정을 여는 동안은 감춤(03-panes.css 끝)
      if (a.b[0] < H[0] - 1 || a.b[1] < H[1] - 1 || a.b[0] + a.b[2] > H[0] + H[2] + 1 || a.b[1] + a.b[3] > H[1] + H[3] + 1) bad.push(`P-밖 ${a.name} [${a.b}] ⊄ #panes [${H}]`);
      for (let j = i + 1; j < kids.length; j++) if (hit(a.b, kids[j].b)) bad.push(`P-겹침 ${a.name} [${a.b}] × ${kids[j].name} [${kids[j].b}]`);
    }
    if (H[0] + H[2] > innerWidth + 1 || H[1] + H[3] > innerHeight + 1) bad.push(`P-밖 #panes [${H}] ⊄ 창 ${innerWidth}x${innerHeight}`);
    // ── 방 칸 머리: 제목이 보이고(20px 이상) 닫기 버튼이 칸 안
    const rooms = [];
    for (const k of kids.filter((x) => x.name.startsWith('room:'))) {
      const t = q('.pane-title', k.n), x = q('.pane-btn.close', k.n), body = q('.pane-body', k.n), tb = box(t), xb = box(x);
      // 제목이 줄어서 20px도 안 남았을 때만(한두 글자짜리 제목은 원래 좁음)
      if (!vis(t) || (tb[2] < 20 && t.scrollWidth > t.clientWidth + 1)) bad.push(`P-제목 ${k.name} 제목 폭 ${tb[2]}px(칸 폭 ${k.b[2]})`);
      if (!vis(x) || xb[0] < k.b[0] - 1 || xb[0] + xb[2] > k.b[0] + k.b[2] + 1 || xb[1] < k.b[1] - 1 || xb[1] + xb[3] > k.b[1] + k.b[3] + 1) bad.push(`P-닫기 ${k.name} 닫기 버튼 [${xb}] ⊄ 칸 [${k.b}]`);
      rooms.push({ id: k.n.dataset.room, pane: k.b, body: box(body), title: tb[2] });
    }
    // ── 계정 칸 격자: 칸끼리 겹치지 않음(끄는 중이 아닐 때) · 가로 스크롤 없음
    // 허브 칸을 닫아 두면(방만 있는 꼴) 허브 칸이 화면에서 빠져 있음 — 그 안의 것은 hubPaneEl에서 찾음
    const board = q('#board', hubPaneEl), boardShown = vis(board), cols = boardShown ? qa('#board > .col').map((n) => ({ id: n.dataset.id, b: box(n) })) : [];
    if (boardShown && !drag.active && !drag.settling) for (let i = 0; i < cols.length; i++) for (let j = i + 1; j < cols.length; j++) if (hit(cols[i].b, cols[j].b, 2)) bad.push(`B-겹침 ${cols[i].id} [${cols[i].b}] × ${cols[j].id} [${cols[j].b}]`);
    if (boardShown && !drag.active && !drag.settling) bad.push(...boardCheck());
    const sc = q('#hub-scroll', hubPaneEl), de = document.documentElement;
    if (vis(sc) && sc.scrollWidth > sc.clientWidth + 1) bad.push(`B-가로스크롤 #hub-scroll ${sc.scrollWidth} > ${sc.clientWidth}`);
    if (de.scrollWidth > innerWidth + 1) bad.push(`B-가로스크롤 문서 ${de.scrollWidth} > ${innerWidth}`);
    // ── 메뉴바: 버튼 묶음이 창 버튼 자리(윈도우는 오른쪽 148px을 비워 둠 · 칸만 띄우기는 화면이 그린 창 버튼)로 들어가지 않음
    //   넘침 검사(ui-overflow.js)는 창 밖 · 잘린 것만 봐서, 창 안에서 운영체제 창 버튼 밑으로 들어간 것은 못 잡음
    { const bar = q('#bar'), tools = q('#bar .tools'), caps = q('#caps');
      if (bar && tools && vis(tools) && !cls.contains('bar-collapsed')) {
        const br = bar.getBoundingClientRect(), tr = tools.getBoundingClientRect();
        const edge = caps && vis(caps) ? caps.getBoundingClientRect().left : br.right - (parseFloat(getComputedStyle(bar).paddingRight) || 0);
        if (tr.right > edge + 1.5) bad.push(`B-창버튼 메뉴바 버튼 묶음이 창 버튼 자리로 ${Math.round(tr.right - edge)}px 들어감(메뉴바 폭 ${Math.round(br.width)})`);
        if (tr.left < br.left - 1) bad.push(`B-창버튼 메뉴바 버튼 묶음이 메뉴바 왼쪽 밖으로 ${Math.round(br.left - tr.left)}px`);
        const brand = q('#brand'); if (brand && vis(brand) && brand.getBoundingClientRect().right > tr.left + 1.5) bad.push(`B-창버튼 메뉴바 이름과 버튼 묶음이 ${Math.round(brand.getBoundingClientRect().right - tr.left)}px 겹침`);
      } }
    // ── 칸 배열(panes)과 화면이 맞나
    const nOpen = openRooms().length, nFold = foldedRooms().length, rail = q('#room-rail'), railRows = rail && rail.isConnected ? qa('.rr-row', rail).length : 0;
    const hubEl = q('#hub-pane');
    if (rooms.length !== nOpen) bad.push(`C-펴진수 펴진 세션 ${nOpen} ≠ 방 칸 ${rooms.length}`);
    if (railRows !== nFold) bad.push(`C-접은수 접은 세션 ${nFold} ≠ 접은 줄 ${railRows}`);
    const wantSide = nOpen > 0 && hasHub() && !hubFolded;
    if (cls.contains('side-list') !== wantSide) bad.push(`C-목록 body.side-list ${cls.contains('side-list')} ≠ ${wantSide}`);
    if (wantSide === boardShown && hasHub() && !hubFolded) bad.push(`C-목록 계정 줄 목록 ${wantSide}인데 칸 격자 보임 ${boardShown}`);
    if (cls.contains('split') !== (shownPanes().length > 1)) bad.push(`C-분할 body.split ${cls.contains('split')} ≠ 칸 ${shownPanes().length}개`);
    const fa = q('#btn-fold-all');
    if (fa && fa.hidden !== (nOpen === 0)) bad.push(`C-전체접기 버튼 숨김 ${fa.hidden} ≠ 펴진 세션 ${nOpen}`);
    if (hasHub() && hubEl.classList.contains('with-head') !== (nOpen > 0)) bad.push(`C-머리 허브 머리 ${hubEl.classList.contains('with-head')} ≠ 펴진 세션 ${nOpen}`);
    if (hasHub() && !hubEl.isConnected) bad.push('C-머리 허브 칸이 배열에는 있는데 화면에 없음');
    // ── 설정 판과 펴진 세션은 함께 있지 않음(좁은 계정 목록 칸에 설정 판이 끼지 않게 — panes-rooms.js '설정을 여는 동안 세션 접어 두기')
    if (q('#settings-wrap', hubPaneEl)?.classList.contains('open') && nOpen > 0) bad.push(`C-설정 설정 판이 열려 있는데 펴진 세션 ${nOpen}`);
    // 0.5초 뒤 다시 재서 견줄 자리 값
    const geo = {
      win: [innerWidth, innerHeight], kids: kids.map((k) => [k.name, ...k.b]), cols: cols.map((c) => [c.id, ...c.b]),
      cls: ['side-list', 'split', 'rooms-hidden', 'resizing', 'dragging'].filter((c) => cls.contains(c)).join(' '), bar: box(q('#bar')),
      sl: vis(q('#side-list', hubPaneEl)) ? box(q('#side-list', hubPaneEl)) : null, zoom: board.style.getPropertyValue('--col-zoom'), n: board.style.getPropertyValue('--n'),
    };
    // 붙박이(Higgsfield) 칸의 '배율을 뺀' 너비 — 칸 안 글은 배율만큼 커지거나 작아지므로, 글이 쓸 수 있는 자리는 너비 ÷ 배율
    const colZ = Math.max(Number(board.style.getPropertyValue('--txt-zoom')) || 1, 0.1);
    const pinW = boardShown ? qa('#board > .col[data-pin="1"]').map((n) => Math.round(box(n)[2] / colZ)) : [];
    return { bad, geo, rooms, nOpen, nFold, hideRooms, cover: [...coverIds], coverWant: [...roomsUnderMenus()], coverSnap: [...roomEls].filter(([, n]) => n.isConnected && n.querySelector('.pane-snap')).map(([id]) => id), pinMinW: pinW.length ? Math.min(...pinW) : null, hubW: hasHub() && hubEl.isConnected ? box(hubEl)[2] : 0, errs: errs.splice(0) };
  }

  /**
   * 계정 칸 격자를 배열 규칙(layout.js boardPlace)과 맞춰 봄 — 겹침은 measure가 따로 봄.
   *   B-판밖    칸이 판의 왼쪽 · 오른쪽 밖으로 나감
   *   B-틈      여러 줄 배치에서, 위에 걸친 칸이 있는 칸의 위 틈이 줄 틈(10px)과 다름(벌어짐 = 빈 자리가 남음 · 좁음 = 파고듦)
   *   B-붙박이  Higgsfield 칸의 줄 · 칸 값(data-pinr · data-pinc)이 설정(acctOpts[id].pinRow · pinCol)과 다르거나, 놓인 격자 자리가 규칙이 정한 자리와 다름
   */
  function boardCheck() {
    const bad = [], board = q('#board', hubPaneEl), B = box(board);
    const items = boardItems(), cells = boardPlace(items, gridN).cells;
    const bx = new Map(items.map((n) => [n, box(n)]));
    for (const x of cells) {
      const b = bx.get(x.it), id = x.it.dataset.id || '자리 표시';
      if (b[0] < B[0] - 1 || b[0] + b[2] > B[0] + B[2] + 1) bad.push(`B-판밖 ${id} [${b}] ⊄ 판 [${B}]`);
      if (x.it.style.gridRow !== String(x.r + 1) || x.it.style.gridColumn !== `${x.c + 1} / span ${x.s}`) bad.push(`B-붙박이 ${id} 격자 자리 ${x.it.style.gridRow}/${x.it.style.gridColumn} ≠ 규칙 (${x.r + 1}, ${x.c + 1} span ${x.s})`);
      if (x.it.dataset.pin === '1' && x.it.dataset.id) {
        const o = state?.settings?.acctOpts?.[x.it.dataset.id] || {};
        const wr = Number.isInteger(o.pinRow) && o.pinRow > 0 ? String(o.pinRow) : '', wc = Number.isInteger(o.pinCol) ? String(o.pinCol) : '';
        if ((x.it.dataset.pinr || '') !== wr || (x.it.dataset.pinc || '') !== wc) bad.push(`B-붙박이 ${id} 칸의 자리 값 (${x.it.dataset.pinr || '-'},${x.it.dataset.pinc || '-'}) ≠ 설정 (${wr || '-'},${wc || '-'})`);
      }
    }
    if (board.classList.contains('multi-row') && !board.classList.contains('is-empty')) {
      const gap = parseFloat(getComputedStyle(board).rowGap) || 10;
      for (const x of cells) {
        if (x.r === 0) continue;
        const b = bx.get(x.it);
        let bottom = null;
        for (const y of cells) { if (y === x || y.r >= x.r) continue; const a = bx.get(y.it); if (a[0] + a[2] > b[0] + 1 && a[0] < b[0] + b[2] - 1) bottom = Math.max(bottom == null ? -1e9 : bottom, a[1] + a[3]); }
        if (bottom != null && Math.abs(b[1] - bottom - gap) > 2.5) bad.push(`B-틈 ${x.it.dataset.id} 위 틈 ${b[1] - bottom}px(줄 틈 ${gap}) — 줄 ${x.r} 칸 ${x.c}`);
      }
    }
    return bad;
  }
  /**
   * 진짜 마우스 사건을 보낼 자리 — sel(또는 요소)의 안쪽 (fx, fy) 비율 자리. 그 자리에 실제로 그 요소(나 그 안쪽)가 놓여 있을 때만 돌려줌
   *   (다른 것에 가려 있거나 창 밖이면 null → driver가 그 동작을 건너뛰거나 .click()으로 대신함)
   */
  function pt(sel, idx = 0, fx = 0.5, fy = 0.5) {
    const n = typeof sel === 'string' ? qa(sel)[idx] : sel;
    if (!n || !vis(n)) return null;
    const r = n.getBoundingClientRect(), x = Math.round(r.left + r.width * fx), y = Math.round(r.top + r.height * fy);
    const top = document.elementFromPoint(x, y);
    return top && (top === n || n.contains(top)) ? { x, y } : null;
  }
  /** 계정 칸 머리에서 끌기를 시작할 수 있는 자리(버튼 · 입력 칸 · 요금제 라벨이 아닌 곳) */
  function dragPt(id) {
    const head = q(`#board > .col[data-id="${CSS.escape(id)}"] .col-head`);
    if (!head || !vis(head)) return null;
    const r = head.getBoundingClientRect();
    for (const fy of [0.5, 0.2, 0.8]) for (const fx of [0.5, 0.3, 0.7, 0.1, 0.9]) {
      const x = Math.round(r.left + r.width * fx), y = Math.round(r.top + r.height * fy), top = document.elementFromPoint(x, y);
      if (top && head.contains(top) && !top.closest('button, input, select, .plan, a')) return { x, y };
    }
    return null;
  }
  const colBox = (id) => { const n = q(`#board > .col[data-id="${CSS.escape(id)}"]`); return n && vis(n) ? box(n) : null; };
  /** 재다가 난 오류는 어디서 났는지 글로 돌려줌(executeJavaScript는 오류 내용을 넘겨주지 않아서) */
  const safe = (fn) => (...a) => { try { return fn(...a); } catch (e) { return { probeError: String(e && e.stack || e).slice(0, 600) }; } };
  window.__fz = { info: safe(info), measure: safe(measure), boardCheck: safe(boardCheck), pt, dragPt, colBox, vis, box, q, qa };
  return 'ok';
})()
