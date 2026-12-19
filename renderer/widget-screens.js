'use strict';
/**
 * renderer/widget-screens.js — 위젯 '채널' 화면들 (12-12 총지휘 시안 screens.html 여덟 꼴)
 *   util.js(el·spinner·level·fmtLeft·fmtDate·hhmm·ago)와 widget-feed.js(WidgetFeed) 다음에 읽는다.
 *
 *   화면 하나 = .sc 덩이(세로로 꽉 참). 크기는 담는 쪽이 정한다:
 *     - 캐릭터: 그림 화면 칸의 실제 픽셀 크기 판(.ch-scr)을 원근만 주어 얹음(배율 ≈ 1)
 *     - 목록·가장 급한 하나: 위젯 면 안, 높이는 평소 화면 높이에 맞춤
 *   글자 크기는 px 고정(담는 쪽이 --sc-top·--sc-name·--sc-pct·--sc-small·--sc-big·--sc-head로 정함, 캐릭터는 11px 아래 없음).
 *   다 안 들어가면 글자를 줄이지 않고 줄 수를 줄인다(목록은 다음 페이지로, 나머지는 '외 n개', 사건은 덜 중요한 줄부터 뺌).
 *   색은 theme 변수(--text·--lv0…)만.
 *
 *   Screens.home(view, o)         ① 사용량 목록 (캐릭터용 — o.from·o.count·o.pageNo·o.pages 로 나눠 보이기)
 *   Screens.status(view, o)       ③ 작업 현황 (작업 중인 계정이 위로 · o.from·o.count·o.pageNo·o.pages 로 쪽 나누기)
 *   Screens.progress(ch)          화면 아래 진행 막대(차례 전체를 쪽 칸으로 — 지금 어디·다음이 무엇)
 *   Screens.page(view, i, axis, on, n, o)  ⑦ 계정 i(1부터)의 세션 목록, 아래 점 n개 중 on번째 (axis 'y'면 점이 오른쪽 세로) · o.slide면 돌리기 한 쪽
 *   Screens.limits(view, i, o)    계정별 한도 — 한도 칸이 있는 계정 중 i번째(0부터) 한 쪽
 *   Screens.event(ev, view)       ② 답 옴 · ④ 50~70% · ⑤ 임박 · ⑥ 한도 · ⑧ 리셋 · 로그인 풀림 · 갱신 안 됨 · 오래 작업 중 · 지금 쓰면 이득
 *   Screens.calendar(view)         달력 — 이번 달, 주간 리셋(계정 색 점)·결제일(네모), 오늘 테두리, 아래 '다음' 한 줄
 *   Screens.higgs(view, i)        Higgsfield i번째 계정(0부터) — '위젯만'일 때 넘기는 화면(12-16 05:30). 값은 Higgsfield 창과 같은 계산(higgs-calc.js)
 *   Screens.mini(view, ev)        접은 캐릭터: 가장 급한 계정의 큰 % 하나 + 이름 (사건이면 그 짧은 글)
 *   Screens.stripEvent(ev)        작은 띠: 한 줄 사건
 *   Screens.fit(root)             목록이 넘치면 뒤 줄을 덜고 '외 n개' · 사건 화면은 data-opt 줄부터 뺌
 *                                 (세션 목록 줄은 .sc-scroll — 덜지 않고 휠로 스크롤, 보이는 높이는 온 줄 단위로 끊음 12-13)
 *   Screens.countFit(rowsEl)      목록 칸에 다 보이는 줄 수(사용량 목록 묶음 나누기)
 *   Screens.slideRows(old, now)   목록 묶음이 저절로 넘어갈 때 0.2초 겹쳐 바꾸기(옛 줄은 위로 흐려지고 새 줄은 아래서 올라옴)
 *
 * 실리는 곳: widget.html <script> 14개 가운데 4째(앞 widget-feed.js · 뒤 widget-channel.js)
 * 전역으로 내놓는 이름(값): Screens
 * 조심할 것: 글자 크기는 담는 쪽이 CSS 변수로 정한다 — 넘치면 글자를 줄이지 말고 줄 수를 줄일 것(Screens.fit).
 */
const Screens = (() => {
  const dur = WidgetFeed.dur;
  const C = (cls, text) => el('span', { class: cls, text });

  /** 맨 윗줄: 왼쪽 이름표 · 오른쪽 작은 글 */
  function top(left, right) {
    return el('div', { class: 'sc-top' }, [el('span', { class: 'sc-top-l' }, [].concat(left)), right ? el('span', { class: 'sc-top-r' }, [].concat(right)) : null]);
  }
  /** 윗줄 왼쪽: 화면 이름 + 쪽(1/2). 옛 'CH 1·2·3' 번호는 12-13에 뺌("채널1234 이거 채널기준이 뭐야 ? 헷갈리는데") */
  const nameTag = (name, pg, who) => [el('b', { class: 'sc-ch', text: name }), who ? C('sc-whom', ` ${who}`) : null, pg ? C('sc-pg', ` ${pg}`) : null];
  const tag = (text, kind) => el('span', { class: `sc-tag ${kind}`, text });
  const nowText = () => hhmm(Date.now());
  const agoText = (t) => (t ? (Date.now() - t < 60000 ? T('방금') : ago(t)) : '');

  function bar(p, extra = '') {
    const i = el('i', { class: `sc-fill ${level(p)}` });
    i.style.width = `${Math.max(0, Math.min(100, p))}%`;   // CSP: CSSOM으로
    return el('div', { class: `sc-bar ${extra}` }, [i]);
  }
  /** 문턱 눈금 막대(50·60·70·80·90) */
  function ticks(p, cls) {
    const box = el('div', { class: 'sc-ticks' });
    const i = el('i', { class: `sc-fill ${cls || level(p)}` });
    i.style.width = `${Math.max(0, Math.min(100, p))}%`;
    box.append(i);
    for (const x of [50, 60, 70, 80, 90]) { const u = el('u'); u.style.left = `${x}%`; box.append(u); }
    return box;
  }
  function tickLabels() {
    return el('div', { class: 'sc-tl', 'data-opt': '0' }, [50, 60, 70, 80, 90].map((x) => { const s = C('', String(x)); s.style.left = `${x}%`; return s; }));
  }

  /** 계정 이름 줄의 숫자: 로그인 · 한도 · n% */
  function pctText(a) {
    if (a.login) return C('sc-pc sc-muted', T('로그인'));
    if (a.limited) return C('sc-pc lv4', T('한도'));
    if (!a.main) return C('sc-pc sc-muted', a.loading ? '…' : '–');
    const p = Math.max(a.p5 ?? -1, a.pw ?? -1);
    return C(`sc-pc ${level(p)}`, `${p}%`);
  }
  function dotOf(a) {
    if (a.running) return spinner();
    return el('span', { class: `sc-dot ${a.login ? 'off' : a.limited ? 'lim' : a.main ? level(Math.max(a.p5 ?? 0, a.pw ?? 0)) : 'off'}` });
  }

  // 화면마다 보일 계정(설정 › 위젯 화면 › 화면별 계정, 12-15) — widget.js buildView가 나눠 줌. 없으면(옛 모양) 모든 계정
  const listOf = (view) => view.listAccounts || view.accounts;    // '사용량 목록'
  const pagesOf = (view) => view.pageAccounts || view.accounts;   // '계정별 한도·세션'

  // ─────────────────────────────────────────────────────────────
  // ① 사용량 목록 (캐릭터)
  // ─────────────────────────────────────────────────────────────
  function home(view, o = {}) {
    const rows = el('div', { class: 'sc-rows' });
    if (!listOf(view).length) rows.append(el('div', { class: 'sc-empty', text: T('표시할 계정이 없어요') }));
    const from = o.from || 0, count = o.count ?? Infinity;
    for (const a of listOf(view).slice(from, from + count)) {
      const p = Math.max(a.p5 ?? -1, a.pw ?? -1);
      rows.append(el('div', { class: 'sc-r', 'data-acc': a.id }, [
        el('span', { class: `sc-dot ${a.login ? 'off' : a.limited ? 'lim' : p >= 0 ? level(p) : 'off'}` }),
        el('span', { class: 'sc-nm' }, [a.name, a.id === view.urgentId ? el('span', { class: 'sc-star', text: '★', title: T('가장 급한 계정') }) : null]),
        pctText(a),
        a.main && !a.login ? bar(a.limited ? 100 : p, a.limited ? 'lim' : '') : null,
      ]));
    }
    const pg = o.pages > 1 ? `${(o.pageNo || 0) + 1}/${o.pages}` : '';
    return el('div', { class: 'sc sc-home' }, [
      top(nameTag(T('사용량'), pg), C('sc-time', nowText())),   // 이름·쪽 · 시각(작은 칸에선 시각 뺌)
      rows,
      el('div', { class: 'sc-ft', 'data-opt': '1' }, [C('', view.running ? T('작업 중 {0}', [view.running]) : T('대기 중')), C('', view.every)]),
    ]);
  }

  // ─────────────────────────────────────────────────────────────
  // ③ 작업 현황
  // ─────────────────────────────────────────────────────────────
  function statusText(a) {
    if (a.login) return [T('로그인 필요'), 'sc-muted'];
    if (a.running && a.unread) return [T('새 답변 {0} · 작업 중 {1}', [a.unread, a.running]), 'sc-acc'];
    if (a.running) return [T('작업 중 {0}', [a.running]), 'lv1'];
    if (a.unread) return [T('새 답변 {0}', [a.unread]), 'sc-acc'];
    if (a.limited) return [T('한도 소진'), 'sc-muted'];
    return [T('대기 중'), 'sc-muted'];
  }
  /**
   * 작업 현황 줄 차례 — 작업 중인 계정을 위로(12-13 04:06), 그다음 답 온 계정, 나머지는 원래 차례.
   *   사용량 목록은 원래 차례 그대로(자리로 기억하게).
   */
  function statusOrder(accounts) {
    const rank = (a) => (a.running ? 0 : a.unread ? 1 : a.login ? 3 : 2);
    return accounts.map((a, i) => [a, i]).sort((x, y) => (rank(x[0]) - rank(y[0])) || (x[1] - y[1])).map((x) => x[0]);
  }
  /** o: { from, count, pageNo, pages } — 한 화면에 다 안 들어가면 쪽으로 나눔(잘린 줄이 보이지 않게, 12-13) */
  function status(view, o = {}) {
    const rows = el('div', { class: 'sc-rows' });
    const from = o.from || 0, count = o.count ?? Infinity;
    for (const a of statusOrder(view.accounts).slice(from, from + count)) {
      const [t, cls] = statusText(a);
      rows.append(el('div', { class: 'sc-srow', 'data-acc': a.id }, [
        a.running ? spinner() : el('span', { class: `sc-dot ${a.unread ? 'acc' : 'off'}` }),
        C('sc-nm', a.name), C(`sc-st ${cls}`, t),
      ]));
    }
    if (!view.accounts.length) rows.append(el('div', { class: 'sc-empty', text: T('표시할 계정이 없어요') }));
    const r = view.recent || { replies: 0, starts: 0, minutes: 10 };
    const pg = o.pages > 1 ? `${(o.pageNo || 0) + 1}/${o.pages}` : '';
    return el('div', { class: 'sc sc-status' }, [
      top(nameTag(T('작업 현황'), pg), C('sc-time', nowText())),
      rows,
      el('div', { class: 'sc-act', 'data-opt': '1' }, [T('최근 {0}분: 답 ', [r.minutes]), el('b', { text: T('{0}번', [r.replies]) }), T(' · 새 작업 {0}개', [r.starts])]),
    ]);
  }

  // ─────────────────────────────────────────────────────────────
  // ⑦ 계정별 세션 목록 (페이지 i = 계정 i-1)
  // ─────────────────────────────────────────────────────────────
  function dots(n, on, axis) {
    return el('div', { class: `sc-dots ${axis === 'y' ? 'y' : ''}` }, Array.from({ length: n }, (_, i) => el('i', { class: i === on ? 'on' : '' })));
  }
  /** 세션 차례: 작업 중 → 답 옴 → 최근 */
  const sessOrder = (list) => list.map((s, i) => [s, i]).sort((x, y) => {
    const r = (s) => (s.state === 'running' ? 0 : s.state === 'unread' ? 1 : 2);
    return (r(x[0]) - r(y[0])) || ((y[0].at || 0) - (x[0].at || 0)) || (x[1] - y[1]);
  }).map((x) => x[0]);
  /** 돌리기에 들어가는 계정들 — 세션: 세션이 있는 계정 · 한도: 한도 칸이 있는 계정 (12-13) */
  const sessAccounts = (view) => pagesOf(view).filter((a) => (a.sessions || []).length);
  const limitAccounts = (view) => pagesOf(view).filter((a) => (a.meters || []).length);
  /**
   * o.slide = 돌리기 한 쪽(12-13 '계정별 세션목록'): 점·‹ › 없이 이름 + 쪽, 줄은 다 보이는 만큼만(넘치면 '외 n개')
   * 아니면 계정 줄을 눌러 들어온 세션 화면(점 n개, 스크롤)
   */
  function page(view, idx, axis = 'x', dotOn = idx, dotN = pagesOf(view).length + 1, o = {}) {
    const a = pagesOf(view)[idx - 1];   // 넘겨 보는 계정 쪽 = '한도·세션'에서 켠 계정만
    if (!a) return home(view);
    const rows = el('div', { class: o.slide ? 'sc-rows' : 'sc-rows sc-scroll' });
    const list = sessOrder(a.sessions || []);
    for (const s of list) {
      const st = s.state === 'running' ? [T('작업 중'), 'lv1'] : s.state === 'unread' ? [T('새 답변'), 'sc-acc'] : [agoText(s.at) || T('멈춤'), 'sc-muted'];
      rows.append(el('div', { class: `sc-srow sess${s.state === 'running' ? ' run' : ''}`, 'data-sid': s.id, 'data-acc': a.id, title: T('{0} — 누르면 허브에서 열어요', [s.title]) }, [
        s.state === 'running' ? spinner() : el('span', { class: `sc-dot ${s.state === 'unread' ? 'acc' : 'off'}` }),
        C('sc-nm thin', s.title), C(`sc-st ${st[1]}`, st[0]),
      ]));
    }
    if (!list.length) rows.append(el('div', { class: 'sc-empty', text: a.login ? T('로그인이 필요해요') : a.sessionsKnown ? T('최근 세션이 없어요') : T('세션을 읽는 중…') }));
    const pctT = a.limited ? T('한도') : a.main ? `${Math.max(a.p5 ?? -1, a.pw ?? -1)}%` : '';
    if (o.slide) {
      return el('div', { class: 'sc sc-page sc-slide' }, [
        top(nameTag(T('세션'), '', a.name), C(`sc-top-pc ${a.limited ? 'lv4' : level(Math.max(a.p5 ?? 0, a.pw ?? 0))}`, pctT)),
        rows,
      ]);
    }
    const arrows = axis === 'y' ? [a.name] : ['‹ ', el('span', { class: 'sc-pg-nm', text: a.name }), ' ›'];
    const body = el('div', { class: 'sc-pg-body' }, [rows]);
    const n = dotN;
    idx = dotOn;
    // 아래 점(몇 번째 계정)은 뺌 — 진행 막대(돌아가기까지)가 그 자리에 붙음(12-13, 둘이 겹쳐 세션 줄을 가렸음)
    void n; void idx;
    return el('div', { class: `sc sc-page ${axis === 'y' ? 'ay' : ''}` }, [
      top(el('span', { class: 'sc-pg-title' }, arrows), a.login ? T('로그인') : a.limited ? T('한도') : a.main ? `${Math.max(a.p5 ?? -1, a.pw ?? -1)}%` : ''),
      body,
    ]);
  }

  // ─────────────────────────────────────────────────────────────
  // 계정별 한도 (12-13 04:10) — 한 쪽 = 계정 하나
  //   [이름 · 서비스/요금제] / 칸마다 [이름 … %] [막대] [리셋까지]
  // ─────────────────────────────────────────────────────────────
  const SVC_NAME = { gemini: 'Gemini', chatgpt: 'ChatGPT', higgsfield: 'Higgsfield', antigravity: 'Antigravity', openclaw: 'OpenClaw' };
  // OpenClaw는 한도 대신 오늘 비용을 이름 옆 작은 글로(12-14)
  const costTag = (a) => (a.costs?.today?.costText ? T('오늘 {0}', [a.costs.today.costText.replace(/^US/, '')]) : '');
  function limits(view, idx, o = {}) {
    const a = limitAccounts(view)[idx];
    if (!a) return home(view);
    const rows = el('div', { class: 'sc-rows sc-lims' });
    for (const m of a.meters) {
      // 한 줄: [칸 이름 · 리셋까지] [%] — 작은 칸에서도 줄 하나 + 막대로 들어가게
      rows.append(el('div', { class: 'sc-lim', title: m.resetsAt ? `${m.label} · ${leftReset(m.resetsAt)}` : m.label }, [
        el('span', { class: 'sc-nm thin' }, [m.label, m.resetsAt ? C('sc-lim-r', ` · ${fmtLeft(m.resetsAt)}`) : null]),
        C(`sc-pc ${level(m.p)}`, m.p >= 100 ? T('한도') : `${m.p}%`),
        bar(m.p, m.p >= 100 ? 'lim' : ''),
      ]));
    }
    const sub = [a.service !== 'claude' ? SVC_NAME[a.service] || a.service : '', a.plan || '', costTag(a)].filter(Boolean).join(' · ');
    return el('div', { class: 'sc sc-limits' }, [
      top(nameTag(T('한도'), '', a.name), sub ? C('sc-time', sub) : null),
      rows,
      a.credits ? el('div', { class: 'sc-ft', 'data-opt': '1' }, [C('', a.credits.unlimited ? T('크레딧 무제한') : T('크레딧 {0}', [a.credits.balance]))]) : null,
    ]);
  }

  // ─────────────────────────────────────────────────────────────
  // 계정 화면 (12-13 10:12) — 한 쪽 = 계정 하나
  //   [이름 · 서비스/요금제] / 한도 칸들(한 줄 + 막대) / ── / 세션(프로젝트별 묶음) — 넘치면 세션부터 '외 n개'
  // ─────────────────────────────────────────────────────────────
  /** 돌리기에 들어가는 계정 — 한도 칸이나 세션이 있는 계정 */
  const accountList = (view) => pagesOf(view).filter((a) => !a.login && ((a.meters || []).length || (a.sessions || []).length));
  function sessRow(a, s, inGroup) {
    const st = s.state === 'running' ? [T('작업 중'), 'lv1'] : s.state === 'unread' ? [T('새 답변'), 'sc-acc'] : [agoText(s.at) || T('멈춤'), 'sc-muted'];
    return el('div', {
      class: `sc-srow sess${s.state === 'running' ? ' run' : ''}${inGroup ? ' in-proj' : ''}`, 'data-sid': s.id, 'data-acc': a.id,
      title: T('{0}{1} — 누르면 허브에서 열어요', [s.projectName ? `[${s.projectName}] ` : '', s.title]),
    }, [
      s.state === 'running' ? spinner() : el('span', { class: `sc-dot ${s.state === 'unread' ? 'acc' : 'off'}` }),
      C('sc-nm thin', s.title), C(`sc-st ${st[1]}`, st[0]),
    ]);
  }
  function account(view, idx) {
    const a = accountList(view)[idx];
    if (!a) return home(view);
    const rows = el('div', { class: 'sc-rows sc-acct' });
    for (const m of a.meters || []) {
      rows.append(el('div', { class: 'sc-lim', title: m.resetsAt ? `${m.label} · ${leftReset(m.resetsAt)}` : m.label }, [
        el('span', { class: 'sc-nm thin' }, [m.label, m.resetsAt ? C('sc-lim-r', ` · ${fmtLeft(m.resetsAt)}`) : null]),
        C(`sc-pc ${level(m.p)}`, m.p >= 100 ? T('한도') : `${m.p}%`),
        bar(m.p, m.p >= 100 ? 'lim' : ''),
      ]));
    }
    const list = sessOrder(a.sessions || []);
    if (list.length) {
      const running = list.filter((x) => x.state === 'running').length;
      rows.append(el('div', { class: 'sc-sess-h' }, [C('', T('세션')), running ? C('lv1', T('작업 중 {0}', [running])) : C('sc-muted', T('{0}개', [list.length]))]));
      const groups = groupSessions(list);
      if (groups) for (const g of groups) {
        rows.append(el('div', { class: `sc-proj${g.key ? '' : ' none'}` }, [C('sc-proj-n', g.name), C('sc-proj-c', String(g.items.length))]));
        for (const x of g.items) rows.append(sessRow(a, x, true));
      } else for (const x of list) rows.append(sessRow(a, x, false));
    } else if (a.service === 'claude' || !a.service) {
      rows.append(el('div', { class: 'sc-sess-h' }, [C('', T('세션')), C('sc-muted', a.sessionsKnown ? T('최근 없음') : T('읽는 중…'))]));
    }
    const subT = [a.service && a.service !== 'claude' ? SVC_NAME[a.service] || a.service : '', a.plan || '', costTag(a)].filter(Boolean).join(' · ');
    return el('div', { class: 'sc sc-account' }, [
      top(nameTag(a.name), subT ? C('sc-time', subT) : null),
      rows,
      a.credits ? el('div', { class: 'sc-ft', 'data-opt': '1' }, [C('', a.credits.unlimited ? T('크레딧 무제한') : T('크레딧 {0}', [a.credits.balance]))]) : null,
    ]);
  }

  // ─────────────────────────────────────────────────────────────
  // 사건 화면
  // ─────────────────────────────────────────────────────────────
  const sub = (children, cls = '') => el('div', { class: `sc-sub ${cls}`, 'data-opt': '3' }, [].concat(children));
  const who = (ev) => el('div', { class: 'sc-who' }, [C('sc-who-n', ev.name), ev.label ? T(' · {0} 한도', [ev.label]) : '']);
  const head = (text, cls = '') => el('div', { class: `sc-head ${cls}` }, [].concat(text));
  const foot = (l, r) => el('div', { class: 'sc-ft', 'data-opt': '1' }, [C('', l), C('', r)]);
  const act = (children) => el('div', { class: 'sc-act', 'data-opt': '2' }, [].concat(children));
  /**
   * 사건 화면 맨 아래: [알림 · 줄어드는 막대 · 남은 초] / 그 밑에 [여는 단추][확인] (12-12 06:07)
   *   화면 어디를 눌러도 넘어감 — 방·계정 열기는 단추로만(widget-input.js clickAt)
   *   '확인'(12-18): 어디를 눌러도 넘어가는 것을 눈에 보이는 단추로 — 누르면 넘어감(clickAt이 dismiss)
   *   막대는 CSS 애니메이션(길이 --cd-ms, 이미 지난 만큼 --cd-past 앞당김), 초 글자는 widget-live.js가 1초마다 고침
   */
  const countdown = (ev, open) => {
    const ms = ev.showMs || ev.ms || 6000;
    const left = Math.max(0, ms - (Date.now() - (ev.shownAt || Date.now())));
    const bar = el('i', { class: 'sc-cd-bar' });
    bar.style.setProperty('--cd-ms', `${ms}ms`);
    bar.style.setProperty('--cd-past', `${-(ms - left)}ms`);
    // 아래 줄은 다른 화면의 진행 막대와 같은 꼴 — [알림] [줄어드는 막대] [n초] (12-13 10:14)
    return el('div', { class: 'sc-cd' }, [
      // data-opt 4: 칸이 낮아 넘치면 보조 글 다음으로 이 줄(남은 초 막대)을 뺌 — 단추가 잘리지 않게(12-16 가로·세로 따로)
      el('div', { class: 'sc-prog sc-prog-ev', 'aria-hidden': 'true', 'data-opt': '4' }, [
        el('span', { class: 'sc-prog-cur on', text: T('알림') }),
        el('span', { class: 'sc-cd-track' }, [bar]),
        el('span', { class: 'sc-cd-n sc-prog-next', 'data-cd-end': String((ev.shownAt || Date.now()) + ms), text: T('{0}초', [Math.ceil(left / 1000)]) }),
      ]),
      // 단추는 맨 아래 줄에 나눠 차지(12-18)
      el('div', { class: 'sc-cd-btns' }, [
        open ? el('button', { class: 'sc-open', type: 'button', 'data-ev-open': '1', text: open }) : null,
        el('button', { class: 'sc-open sc-ok', type: 'button', 'data-ev-ok': '1', text: T('확인') }),
      ]),
    ]);
  };
  /** 큰 숫자 + 옆에 작은 두 줄(좁은 화면에서도 가장 중요한 말이 숫자 옆에 남게) */
  const bigRow = (cls, num, unit, l1, l2) => el('div', { class: 'sc-bigrow' }, [
    el('div', { class: `sc-big ${cls}` }, [num, el('small', { text: unit })]),
    // 옆 첫 줄('이 속도면' 등)은 아주 낮은 칸에서 마지막으로 뺌(6) — 둘째 줄(시각·소진)이 뜻을 지님(12-16)
    el('div', { class: 'sc-side' }, [l1 ? el('span', { class: 'sc-side-1', 'data-opt': '6' }, [l1]) : null, l2 ? el('span', { class: 'sc-side-2' }, [].concat(l2)) : null]),
  ]);

  const EVENT = {
    reply: (ev) => [
      top(el('b', { class: 'sc-new', text: T('● 새 답변') }), agoText(ev.at)),
      el('div', { class: 'sc-who' }, [C('sc-who-n', ev.name)]),
      head([el('span', { class: 'sc-q' }, [`'`, C('sc-qt', ev.session?.title || T('세션')), `'`]), C('', T(' 세션에')), el('br'), T('답이 왔어요')], 'two'),
      sub(T('{0} 걸림{1}', [dur(ev.took), ev.others ? T(' · 다른 작업 중 {0}', [ev.others]) : ''])),
      countdown(ev, ev.session ? T('세션 열기') : ''),
    ],
    'usage-info': (ev) => [
      top(el('b', { class: 'lv2', text: T('사용량 알림') }), T('10% 단위')),
      who(ev),
      bigRow(level(ev.p), String(ev.step), T('% 넘음'), ev.resetsAt ? T('리셋까지') : '', ev.resetsAt ? leftBare(ev.resetsAt) : ''),
      ticks(ev.p), tickLabels(),
      foot(ev.resetsAt ? untilReset(ev.resetsAt) : '', ev.nextStep ? T('다음 알림 {0}%', [ev.nextStep]) : ''),
    ],
    'usage-warn': (ev) => [
      top(tag(T('임박'), 'red'), T('{0}%부터', [ev.step])),
      who(ev),
      ev.exhaustAt && ev.beforeReset
        ? bigRow('lv4', String(ev.p), '%', T('이 속도면'), el('b', { text: T('{0} 뒤 소진', [dur(ev.exhaustAt - Date.now())]) }))
        : bigRow('lv4', String(ev.p), '%', T('리셋까지'), ev.resetsAt ? leftBare(ev.resetsAt) : T('모름')),
      ev.exhaustAt && ev.beforeReset && ev.resetsAt ? sub(soon(ev.resetsAt) ? soonReset() : T('리셋은 {0}', [fmtLeft(ev.resetsAt)]), 'warn') : null,
      act(ev.suggest ? [T('다른 계정 추천 → '), el('b', { text: ev.suggest.name }), T(' ({0}% 사용)', [ev.suggest.p])] : T('추천할 다른 계정이 없어요')),
    ],
    limit: (ev) => [
      top(tag(T('한도'), 'grey'), agoText(ev.at)),
      el('div', { class: 'sc-who' }, [C('sc-who-n', ev.name)]),
      head(T('{0} 한도 소진', [ev.label])),
      sub(ev.resetsAt ? (soon(ev.resetsAt) ? T('곧 다시 쓸 수 있어요') : T('{0} 다시 쓸 수 있어요', [fmtLeft(ev.resetsAt)])) : ''),
      act(ev.suggest ? [T('지금 쓸 수 있는 계정 → '), el('b', { text: ev.suggest.name }), T(' {0}% 사용', [ev.suggest.p])/* 쓴 양으로(12-17 사용자 고름 — 칸의 숫자 · 임박 알림과 같게) */] : T('지금 쓸 수 있는 계정이 없어요')),
    ],
    reset: (ev) => [
      top(tag(T('리셋'), 'green'), agoText(ev.at)),
      el('div', { class: 'sc-who' }, [C('sc-who-n', ev.name)]),
      head(T('다시 쓸 수 있어요')),
      ticks(100, 'lv0'),
      sub(T('{0} 한도 {1}%{2}', [ev.label, ev.p, ev.nextResetsAt ? T(' · 다음 리셋 {0}', [fmtDate(ev.nextResetsAt)]) : ''])),
    ],
    'renew-soon': (ev) => [
      top(tag(T('갱신 임박'), 'amber'), agoText(ev.at)),
      el('div', { class: 'sc-who' }, [C('sc-who-n', ev.name)]),
      head(T('{0}일 뒤 갱신', [Math.max(1, Math.ceil((ev.renewAt - Date.now()) / 86400000))])),
      sub(T('남은 크레딧 {0} · 이월되지 않아요', [Number(ev.left).toLocaleString('en-US')])),
      countdown(ev, ev.acc ? T('이 계정 보기') : ''),
    ],
    'credits-low': (ev) => [
      top(tag(T('크레딧 적음'), 'amber'), agoText(ev.at)),
      el('div', { class: 'sc-who' }, [C('sc-who-n', ev.name)]),
      head(T('남은 크레딧 {0}', [Number(ev.left).toLocaleString('en-US')])),
      sub(T('기준 {0} 이하예요', [Number(ev.limit).toLocaleString('en-US')])),
      countdown(ev, ev.acc ? T('이 계정 보기') : ''),
    ],
    'login-lost': (ev) => [
      top(tag(T('로그인'), 'amber'), agoText(ev.at)),
      el('div', { class: 'sc-who' }, [C('sc-who-n', ev.name)]),
      head(T('로그인이 필요해요')),
      sub(T('허브 창에서 다시 로그인하세요 · 그동안 사용량을 읽지 못해요')),
      countdown(ev, ev.acc ? T('이 계정 보기') : ''),
    ],
    stale: (ev) => [
      top(tag(T('읽기 지연'), 'amber'), agoText(ev.at)),
      el('div', { class: 'sc-who' }, [C('sc-who-n', ev.name)]),
      head(T('사용량을 읽지 못해요')),
      sub(T('{0}째 · 이전 값 표시 중 · 인터넷과 로그인을 확인하세요', [dur(Date.now() - ev.since)])),
      countdown(ev, ev.acc ? T('이 계정 보기') : ''),
    ],
    stuck: (ev) => [
      top(tag(T('오래 작업 중'), 'blue'), agoText(ev.at)),
      el('div', { class: 'sc-who' }, [C('sc-who-n', ev.name)]),
      head([el('span', { class: 'sc-q' }, [`'`, C('sc-qt', ev.session?.title || T('세션')), `'`])]),
      sub(T('{0}째 작업 중이에요 · 멈추지 않았는지 확인하세요', [dur(ev.took)])),
      countdown(ev, ev.acc ? T('세션 목록 보기') : ''),
    ],
    'idle-waste': (ev) => [
      top(tag(T('사용 권장'), 'green'), T('5시간 한도')),
      el('div', { class: 'sc-who' }, [C('sc-who-n', ev.name)]),
      bigRow(level(ev.p), String(ev.p), T('% 사용'), T('리셋까지'), leftBare(ev.resetsAt)),
      sub(T('남은 {0}%는 리셋되면 사라져요', [100 - ev.p])),
    ],
  };
  function event(ev) {
    const make = EVENT[ev.type];
    const kids = (make ? make(ev) : [top(ev.type, ''), head(ev.name || '')]).filter(Boolean);
    if (!kids.some((k) => k.classList?.contains('sc-cd'))) kids.push(countdown(ev, ''));
    return el('div', { class: `sc sc-ev ev-${ev.type} lv-${ev.level}` }, kids);
  }

  // ─────────────────────────────────────────────────────────────
  // 접은 캐릭터 · 작은 띠 한 줄
  // ─────────────────────────────────────────────────────────────
  const SHORT = {
    reply: (ev) => [ev.session?.kind === 'higgsfield' ? T('생성 끝') : T('새 답변'), 'sc-acc'], 'usage-info': (ev) => [`${ev.step}%+`, level(ev.p)], 'usage-warn': (ev) => [`${ev.p}%`, 'lv4'],
    limit: () => [T('한도'), 'lv4'], reset: () => [T('충전'), 'lv0'], 'login-lost': () => [T('로그인'), 'sc-muted'], stale: () => [T('지연'), 'sc-muted'],
    stuck: () => [T('작업 중'), 'lv1'], 'idle-waste': (ev) => [`${ev.p}%`, 'lv0'], 'credits-low': (ev) => [String(ev.left), 'lv3'], 'renew-soon': () => [T('갱신'), 'lv3'],
  };
  function mini(view, ev) {
    if (ev) {
      const [t, cls] = (SHORT[ev.type] || (() => [T('알림'), '']))(ev);
      return el('div', { class: 'sc sc-mini' }, [el('div', { class: `sc-mini-big ${cls} txt` }, [t]), el('div', { class: 'sc-mini-nm', text: ev.name || '' })]);
    }
    const a = view.accounts.find((x) => x.id === view.urgentId);
    if (!a) {
      const t = view.urgentReason === 'limit' ? T('한도') : view.urgentReason === 'login' ? T('로그인') : '–';
      return el('div', { class: 'sc sc-mini' }, [el('div', { class: 'sc-mini-big sc-muted txt', text: t }), el('div', { class: 'sc-mini-nm', text: view.accounts.length ? T('쓸 수 있는 계정 없음') : T('계정 없음') })]);
    }
    const p = Math.max(a.p5 ?? -1, a.pw ?? -1);
    const big = a.login ? [C('', T('로그인'))] : p < 0 ? [C('', '…')] : [String(p), el('small', { text: '%' })];
    return el('div', { class: 'sc sc-mini' }, [
      el('div', { class: `sc-mini-big ${p >= 0 && !a.login ? level(p) : 'sc-muted txt'}` }, big),
      el('div', { class: 'sc-mini-nm' }, [a.name]),
    ]);
  }

  const STRIP = {
    reply: (ev) => [`${ev.session?.kind === 'higgsfield' ? T('생성 끝') : T('새 답변')} · ${ev.name}`, ` '${ev.session?.title || T('세션')}'`], 'usage-info': (ev) => [`${ev.name} · ${ev.label}`, T(' {0}% 넘음', [ev.step])],
    'usage-warn': (ev) => [T('임박 · {0}', [ev.name]), ` ${ev.label} ${ev.p}%`], limit: (ev) => [T('한도 · {0}', [ev.name]), ` ${ev.label}`],
    reset: (ev) => [T('리셋 · {0}', [ev.name]), ''], 'login-lost': (ev) => [T('로그인 필요 · {0}', [ev.name]), ''], stale: (ev) => [T('읽기 지연 · {0}', [ev.name]), ''],
    stuck: (ev) => [T('오래 작업 중 · {0}', [ev.name]), ` '${ev.session?.title || ''}'`], 'idle-waste': (ev) => [T('사용 권장 · {0}', [ev.name]), ` ${ev.p}%`],
    'credits-low': (ev) => [T('크레딧 적음 · {0}', [ev.name]), T(' 남은 {0}', [Number(ev.left).toLocaleString('en-US')])],
    'renew-soon': (ev) => [T('갱신 임박 · {0}', [ev.name]), T(' 남은 {0}', [Number(ev.left).toLocaleString('en-US')])],
  };
  function stripEvent(ev) {
    const [b, rest] = (STRIP[ev.type] || (() => [ev.name || T('알림'), '']))(ev);
    return el('div', { class: `s-event lv-${ev.level} ev-${ev.type}` }, [el('span', { class: 's-ev-dot' }), el('span', { class: 's-ev-t w-ell' }, [el('b', { text: b }), rest])]);
  }

  // ─────────────────────────────────────────────────────────────
  // 넘치면 뒤 줄 덜기 — 그린 뒤(문서에 붙은 뒤) 부름
  // ─────────────────────────────────────────────────────────────
  function fit(root) {
    // 넘치면 data-opt 작은 것부터(눈금 글자 → 아래 줄 → 추천 줄 → 보조 글) 뺌 — 목록 화면은 줄이 잘릴 때 아래 줄을 먼저 뺌
    // 눈금 글자는 폭이 좁으면(200px 아래) 겹치므로 뺌
    for (const tl of root.querySelectorAll('.sc-tl')) if (tl.clientWidth < 200) tl.remove();
    for (const sc of root.querySelectorAll('.sc')) {
      const rows = sc.querySelector('.sc-rows');
      // 스크롤 줄은 넘쳐도 아래 줄을 빼지 않음 · sc-trim 줄(Higgsfield 생성물)은 위 보조 줄보다 자기 줄을 먼저 덜어 냄(아래 줄 덜기)
      const cut = rows && !rows.classList.contains('sc-scroll') && !rows.classList.contains('sc-trim');
      const over = () => (cut ? rows.scrollHeight > rows.clientHeight + 1 : false) || sc.scrollHeight > sc.clientHeight + 1;
      const opts = [...sc.querySelectorAll('[data-opt]')].sort((a, b) => a.dataset.opt - b.dataset.opt);
      while (opts.length && over()) opts.shift().remove();
      if (sc.scrollHeight > sc.clientHeight + 1) sc.classList.add('sc-scroll');   // 그래도 넘치면(사건 글) 화면째 스크롤
    }
    // 세션 목록 줄(스크롤 칸): 보이는 높이를 온 줄 단위로 끊음 — 맨 아래 줄이 반만 보이며 글이 잘리지 않게(12-16 가로·세로 따로 정한 낮은 칸에서 드러남).
    //   칸을 끝까지 보이는 마지막 줄의 아래 끝까지로 줄이고, 남은 줄은 휠로(아래 흐림 표시가 '더 있음'을 알림)
    for (const s of root.querySelectorAll('.sc-rows.sc-scroll')) {
      s.style.removeProperty('max-height');
      if (s.scrollHeight <= s.clientHeight + 1) continue;
      const lim = s.clientHeight + 1;
      let bottom = 0;
      for (const r of s.children) { const b = r.offsetTop + r.offsetHeight; if (b <= lim) bottom = b; else break; }
      if (bottom > 0 && bottom < s.clientHeight - 1) s.style.setProperty('max-height', `${bottom}px`);
    }
    for (const rows of root.querySelectorAll('.sc-rows:not(.sc-scroll)')) {
      // 머리 줄(세션·프로젝트 이름)은 '외 n개'에 세지 않음
      const isHead = (n) => n.classList.contains('sc-sess-h') || n.classList.contains('sc-proj');
      let cut = 0;
      const drop = () => { const n = rows.lastElementChild; if (!isHead(n)) cut++; n.remove(); };
      while (rows.children.length > 1 && rows.scrollHeight > rows.clientHeight + 1) drop();
      if (cut) {
        // '외 n개' 줄을 붙일 자리 — 줄이 둘 이상 남을 때만 하나를 더 빼고 붙임(한 줄뿐이면 그 줄을 남김, 12-13 '외 3개'만 보이던 것)
        if (rows.children.length > 1) { drop(); while (rows.children.length > 1 && isHead(rows.lastElementChild)) drop(); rows.append(el('div', { class: 'sc-more', text: T('외 {0}개', [cut]) })); }
        else rows.lastElementChild?.classList.add('sc-cutmore');
      }
    }
  }

  /** 목록 묶음이 저절로 넘어갈 때: 옛 줄(이미 떼어 낸 노드)을 새 줄 자리에 겹쳐 위로 흐리고, 새 줄은 아래서 올라옴 */
  function slideRows(old, now) {
    if (!old || !now || !now.parentNode || reduceMotion.matches || !now.animate) return;
    const host = now.parentNode;
    old.classList.add('sc-ghost');
    old.style.top = `${now.offsetTop}px`; old.style.left = `${now.offsetLeft}px`;
    old.style.width = `${now.offsetWidth}px`; old.style.height = `${now.offsetHeight}px`;
    host.append(old);
    const o = { duration: 200, easing: 'ease-out' };
    old.animate([{ opacity: 1, transform: 'translateY(0)' }, { opacity: 0, transform: 'translateY(-6px)' }], { ...o, fill: 'forwards' }).onfinish = () => old.remove();
    now.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'translateY(0)' }], o);
  }

  /**
   * 진행 막대(12-13) — 화면 아래 얇은 줄에 차례 전체를 쪽 단위 칸으로.
   *   화면이 바뀌는 곳은 틈을 넓게, 지난 쪽은 채움, 지금 쪽은 머무는 시간 동안 차오름, 지금 화면의 마지막 쪽이면 오른쪽 끝에 '▸ 다음 화면'.
   *   ch: widget-channel current() — seq:[{id,n}], rot, sub, slideAt, slideMs, held
   */
  const SEQ_NAME = { home: T('사용량'), account: T('계정'), calendar: T('달력'), status: T('작업 현황'), higgs: 'Higgsfield' };
  function progress(ch) {
    // 계정 줄을 눌러 들어온 세션 화면: 손대지 않으면 돌아가기까지 남은 시간(12-13 10:14)
    if (ch.screen === 'page') {
      const ms = ch.idleMs || 30000, past = Math.max(0, Date.now() - (ch.touchAt || Date.now()));
      const seg = el('i', { class: 'now' });
      seg.style.setProperty('--pg-ms', `${ms}ms`); seg.style.setProperty('--pg-past', `${-Math.min(past, ms)}ms`);
      const g = el('span', { class: 'sc-prog-g' }, [seg]);
      g.style.flexGrow = '1';   // style 속성 글은 화면 보안 규칙(CSP)이 막아서 CSSOM으로
      const pg = el('div', { class: `sc-prog${ch.held ? ' held' : ''}` }, [
        el('span', { class: 'sc-prog-cur on', text: T('세션'), 'aria-hidden': 'true' }), g,
        el('span', { class: 'sc-prog-next', text: `▸ ${SEQ_NAME[(ch.seq || [])[ch.rot]?.id] || T('돌아가기')}`, 'aria-hidden': 'true' }),
        keepBtn(ch.held),   // 눌러 들어온 세션 화면도 머물 수 있게
      ]);
      g.setAttribute('aria-hidden', 'true');
      return pg;
    }
    const seq = ch.seq || [];
    const total = seq.reduce((s, x) => s + x.n, 0);
    if (total < 2) return null;
    const box = el('div', { class: `sc-prog${ch.held ? ' held' : ''}` });
    const cur0 = seq[ch.rot];
    if (cur0) box.append(el('span', {   // 작은 칸에서만 보임(CSS)
      class: 'sc-prog-cur',
      text: `${SEQ_NAME[cur0.id] || ''}${cur0.n > 1 && (cur0.id === 'home' || cur0.id === 'account') ? ` ${ch.sub + 1}/${cur0.n}` : ''}`,
    }));
    seq.forEach((x, r) => {
      const grp = el('span', { class: 'sc-prog-g' });
      grp.style.flexGrow = String(x.n);
      for (let s = 0; s < x.n; s++) {
        const done = r < ch.rot || (r === ch.rot && s < ch.sub), now = r === ch.rot && s === ch.sub;
        const seg = el('i', { class: done ? 'done' : now ? 'now' : '' });
        if (now && !ch.held) {
          const past = Math.max(0, Date.now() - (ch.slideAt || Date.now()));
          seg.style.setProperty('--pg-ms', `${ch.slideMs || 8000}ms`);
          seg.style.setProperty('--pg-past', `${-past}ms`);
        }
        grp.append(seg);
      }
      box.append(grp);
    });
    // 다음 화면 이름(지금 화면의 마지막 쪽일 때만 — 같은 화면의 다음 쪽이면 이름이 같으니 생략)
    const cur = seq[ch.rot];
    if (cur && ch.sub >= cur.n - 1 && seq.length > 1) {
      const nx = seq[(ch.rot + 1) % seq.length];
      box.append(el('span', { class: 'sc-prog-next', text: `▸ ${SEQ_NAME[nx.id] || ''}` }));
    }
    for (const n of box.children) n.setAttribute('aria-hidden', 'true');   // 칸 막대 · 다음 이름은 읽지 않음 — 단추만 읽힘
    box.append(keepBtn(ch.held));
    return box;
  }
  /**
   * '이 화면 유지' 단추(12-18) — 넘어가는 화면마다 아래 진행 줄 끝에.
   *   누르면 설정 widgetHold를 뒤집음(켜면 돌리기 · 30초 뒤 돌아가기 없이 지금 화면에 머묾). 알림 화면에는 진행 줄 대신 남은 초 줄이라 없음.
   *   그리는 쪽(위젯 · 캐릭터)이 다르므로 문서에 'w-keep' 사건을 보내고 widget.js toggleKeep이 받음
   */
  function keepBtn(held) {
    const b = el('button', {
      class: `sc-keep${held ? ' on' : ''}`, type: 'button', 'aria-pressed': String(!!held),
      title: held ? T('이 화면에 머무는 중 — 누르면 다시 넘어가요') : T('이 화면에 머물기 (자동으로 넘어가지 않게)'),
    }, [held ? T('유지 중') : T('유지')]);
    b.addEventListener('click', (e) => { e.stopPropagation(); document.dispatchEvent(new Event('w-keep')); });
    b.addEventListener('pointerdown', (e) => e.stopPropagation());   // 누름이 끌기 · 넘기기로 번지지 않게
    b.addEventListener('dblclick', (e) => e.stopPropagation());
    return b;
  }

  /** 목록 칸에 끝까지 보이는 줄 수 */
  function countFit(rows) {
    const lim = rows.clientHeight + 1;
    let n = 0;
    for (const r of rows.children) { if (r.offsetTop + r.offsetHeight <= lim) n++; else break; }
    return n;
  }

  // ─────────────────────────────────────────────────────────────
  // 달력 (12-12 03:55) — 사용량에 쓸모 있는 날만 표시
  // ─────────────────────────────────────────────────────────────
  const WD = [T('일'), T('월'), T('화'), T('수'), T('목'), T('금'), T('토')];   // 영어판은 S M T W T F S
  function calEvents(view) {
    const out = [];
    for (const a of view.accounts) {
      if (a.week?.resetsAt) out.push({ at: a.week.resetsAt, kind: 'reset', acc: a, cls: level(a.pw ?? 0) });
      if (a.bill?.at) out.push({ at: a.bill.at, kind: a.bill.ends ? 'ends' : 'bill', acc: a, cls: 'bill' });
    }
    return out.sort((x, y) => x.at - y.at);
  }
  function calendar(view) {
    const now = new Date(), y = now.getFullYear(), m = now.getMonth();
    const first = new Date(y, m, 1), days = new Date(y, m + 1, 0).getDate();
    const evs = calEvents(view);
    const byDay = {};
    for (const e of evs) { const d = new Date(e.at); if (d.getFullYear() === y && d.getMonth() === m) (byDay[d.getDate()] ||= []).push(e); }
    const grid = el('div', { class: 'sc-cal' });
    WD.forEach((w, i) => grid.append(el('span', { class: `sc-cal-h${i === 0 ? ' sun' : i === 6 ? ' sat' : ''}`, text: w })));   // 일요일 · 토요일은 차례로(글은 언어마다 다름)
    for (let i = 0; i < first.getDay(); i++) grid.append(el('span', { class: 'sc-cal-d blank' }));
    for (let d = 1; d <= days; d++) {
      const list = byDay[d] || [];
      const wd = (first.getDay() + d - 1) % 7;
      const cell = el('span', { class: `sc-cal-d${d === now.getDate() ? ' today' : ''}${d < now.getDate() ? ' past' : ''}${wd === 0 ? ' sun' : wd === 6 ? ' sat' : ''}`,
        title: list.map((e) => `${e.acc.name} ${e.kind === 'reset' ? T('주간 리셋') : e.kind === 'ends' ? T('구독 끝남') : T('결제')} ${hhmm(e.at)}`).join('\n') || null }, [
        el('b', { text: String(d) }),
        list.length ? el('span', { class: 'sc-cal-marks' }, list.slice(0, 3).map((e) => el('i', { class: e.kind === 'reset' ? `r ${e.cls}` : 'b' }))) : null,
      ]);
      grid.append(cell);
    }
    const next = evs.find((e) => e.at > Date.now());
    const nextText = next ? T('다음: {0} {1} {2}', [next.acc.name, next.kind === 'reset' ? T('주간 리셋') : next.kind === 'ends' ? T('구독 끝남') : T('결제'), fmtDate(next.at)]) : T('다가오는 리셋·결제일이 없어요');
    return el('div', { class: 'sc sc-calendar' }, [
      top(nameTag(T('달력')), I18N.lang === 'en' ? ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][m] : T('{0}월', [m + 1])),   // 영어는 달 이름
      grid,
      el('div', { class: 'sc-ft sc-ell' }, [C('sc-ell', nextText)]),   // 날짜판이 줄어도 '다음' 줄은 남김
    ]);
  }

  // ─────────────────────────────────────────────────────────────
  // Higgsfield (12-16 05:30)
  //   Higgsfield 창(renderer/widget-higgs.js)과 같은 값을 본체 화면 칸 크기에 맞게:
  //   [Higgsfield 계정 이름 · 요금제] / 남은 크레딧 큰 숫자 + 전체 대비 / 남은 비율 막대 /
  //   기간 사용 · 생성(3) · 최근 구간(2) · 동시 생성(1) — 칸이 낮으면 숫자 작은 것부터 뺌 / 최근 생성물 줄(남는 만큼, 나머지는 '외 n개')
  //   view.higgs = 숨기지 않은 Higgsfield 계정(상태 그대로) · view.settings = 설정(기간 · 구간 · 뺀 생성물)
  // ─────────────────────────────────────────────────────────────
  function higgs(view, idx) {
    const a = (view.higgs || [])[idx] || (view.higgs || [])[0];
    if (!a) return home(view);
    const st = view.settings || {};
    const kids = [top(nameTag('Higgsfield', (view.higgs || []).length > 1 ? `${idx + 1}/${view.higgs.length}` : '', a.name), a.planLabel ? C('sc-time', T(a.planLabel)) : null)];
    if (a.status === 'auth') return el('div', { class: 'sc sc-higgs' }, [...kids, el('div', { class: 'sc-empty', text: T('로그인이 필요해요') })]);
    if (!a.usage) return el('div', { class: 'sc sc-higgs' }, [...kids, el('div', { class: 'sc-empty', text: T('읽는 중…') })]);
    const v = HiggsCalc.summary(a, st);
    const num = (x) => (x == null || !Number.isFinite(Number(x)) ? '–' : Number(x).toLocaleString('en-US'));
    const b = (t, zero) => el('b', { class: zero ? 'sc-muted' : '', text: t });
    kids.push(el('div', { class: 'sc-hg-cr', title: v.total != null ? T('남은 월간 크레딧 {0} / {1}', [num(v.left), num(v.total)]) : '' }, [
      C('sc-hg-k', T('남은 크레딧')), el('span', { class: `sc-hg-left${v.low ? ' lv4' : ''}`, text: num(v.left) }),
      v.total != null ? C('sc-hg-tot', `/ ${num(v.total)}${v.leftPct != null ? ` · ${v.leftPct}%` : ''}`) : null,
    ]));
    if (v.leftPct != null) {   // 막대는 남은 비율 — 색은 쓴 비율의 단계(적게 남을수록 붉게)
      const i = el('i', { class: `sc-fill ${level(100 - v.leftPct)}` });
      i.style.width = `${Math.max(0, Math.min(100, v.leftPct))}%`;
      kids.push(el('div', { class: 'sc-bar sc-hg-bar' }, [i]));
    }
    const line = (opt, k, parts) => el('div', { class: 'sc-hg-l', 'data-opt': String(opt) }, [C('sc-hg-k', k), ...parts]);
    kids.push(line(3, T('{0} 사용', [v.dayText]), [b(num(v.used), !v.used), C('sc-hg-sep', '·'), T('생성 '), b(T('{0}개', [num(v.made)]), !v.made)]));
    if (v.recent) {
      const { g, c, rg, rc } = v.recent, same = g === c;
      kids.push(line(2, same ? T('최근 {0}', [HiggsCalc.spanText(g)]) : T('최근'), [
        same ? T('생성 ') : T('{0} 생성 ', [HiggsCalc.spanText(g)]), b(T('{0}개', [rg]), !rg), C('sc-hg-sep', '·'),
        same ? T('사용 ') : T('{0} 사용 ', [HiggsCalc.spanText(c)]), b(num(rc), !rc),
      ]));
    }
    if (v.making || v.limits) {
      const mk = v.making || {}, lim = v.limits || {}, busy = (mk.video || 0) + (mk.image || 0);
      const part = (ko, n, max) => [`${ko} `, b(n == null ? '–' : String(n), !n), max ? `/${max}` : ''];
      kids.push(line(1, T('동시 생성'), [busy ? spinner(T('만드는 중')) : null, ...part(T('영상'), mk.video, lim.video), C('sc-hg-sep', '·'), ...part(T('이미지'), mk.image, lim.image)]));
    }
    // 최근 생성물 — 허브 칸에서 뺀 줄(higgsHideGens)은 빼고, 남는 높이만큼(sc-trim: 줄부터 덜어 냄)
    const off = st.higgsHideGens || {};
    const gens = (a.sessions || []).filter((x) => x.gen && !off[x.id]);
    const rows = el('div', { class: 'sc-rows sc-trim sc-hg-gens' });
    if (!a.sessions) rows.append(el('div', { class: 'sc-empty', text: T('생성물을 읽는 중…') }));
    else if (!gens.length) rows.append(el('div', { class: 'sc-empty', text: T('생성물이 없어요') }));
    else for (const x of gens.slice(0, 8)) {
      const making = x.state === 'running', kindKo = x.gen === 'video' ? T('영상') : x.gen === 'etc' ? T('기능') : T('이미지');
      const thumb = making ? spinner(T('만드는 중')) : x.thumb ? el('img', { class: 'sc-hg-th', src: x.thumb, alt: '', draggable: 'false' }) : el('span', { class: 'sc-hg-th none' });
      rows.append(el('div', { class: 'sc-srow sc-hg-row', title: [x.prompt ? x.prompt.slice(0, 300) : x.title, x.detail].filter(Boolean).join('\n') }, [
        thumb, C('sc-nm thin', x.title || kindKo),
        C(`sc-st${making ? ' lv1' : ' sc-muted'}`, making ? T('만드는 중') : x.tail || (x.at ? ago(x.at) : '')),
      ]));
    }
    kids.push(rows);
    return el('div', { class: 'sc sc-higgs' }, kids);
  }

  return { higgs, listOf, pagesOf, home, status, statusOrder, page, limits, account, accountList, sessAccounts, limitAccounts, event, mini, stripEvent, fit, countFit, calendar, slideRows, progress };
})();
