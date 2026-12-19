'use strict';
/**
 * renderer/cards-higgs.js — Higgsfield 칸의 묶음들(12-15 22:06):
 *   무제한 모델 · 모델 보이기 · 무료 생성 · 만들 수 있는 횟수 · 생성물(두 줄짜리 줄) · 바로가기 · 기간 메뉴 · 최근 사용량 · 요금제 갱신 줄.
 *   칸 짜기(cards.js column)와 옆 칸 목록(sidelist.js)이 부른다. 기간 · 구간 계산(higgsDaysOf · higgsSum · higgsRecentOf)은 cards.js에 있음.
 * 실리는 곳: index.html <script> 24개 가운데 5째(앞 cards-setup.js · 뒤 cards-api.js)
 * 전역으로 내놓는 이름(함수): higgsCreditBlock · higgsModelOn · higgsSetModel · higgsHide · hideX · higgsFreeBlock · higgsMakeBlock · tookText · higgsGensBlock
 *   higgsGenRow · higgsLinkInfo · higgsLinksBlock · openHiggsLinksMenu · higgsKindLine · openHiggsDaysMenu · higgsRecentPatch · saveHiggsRecent
 *   openHiggsRecentMenu · higgsRecentBlock · higgsRenewLine
 * 전역으로 내놓는 이름(값): HIGGS_DEFAULT_ON · higgsHidden · HIGGS_LINK_PAGES · HIGGS_LINK_MAX · higgsLinksOf · higgsNextSpan
 * 조심할 것:
 *   · 같은 계산을 위젯 쪽(higgs-calc.js)도 한다 — 규칙을 바꾸면 둘 다(test/widget-box.test.js가 견줌).
 *   · 줄의 × (hideX)는 설정 higgsHideGens · higgsShowModels에 적어 칸에서만 뺀다 — 되돌리기는 묶음 머리 · 설정 › 서비스 › Higgsfield.
 */

/**
 * Higgsfield 크레딧 사용량 — '추가 API'와 같은 자리·꼴(12-15 13:31)
 *   남은 월간 크레딧 · 최근 7일(쓴 크레딧 · 비용 · 생성 수 · 쓴 기능 수) · 요금제 갱신일
 */
function higgsCreditBlock(a) {
  const s0 = a.usage?.session, wk = a.usage?.week;
  if (!s0 || s0.state !== 'ok') return null;
  // '크레딧 사용량' 묶음은 없앰(12-15 23:52) — 7일 비용 · 남은 크레딧의 달러 값은 동그라미 아래로, 소진 예상은 동그라미 풍선말로.
  //   남는 것은 무제한 모델 줄뿐이라 묶음 이름을 '무제한 모델'로
  const box = el('section', { class: 'block' }, [el('div', { class: 'block-head' }, [el('span', {}, [T('무제한 모델')])])]);
  // 무제한 모델(요금제에 든 것)을 이름으로, 옆에 그 모델로 무제한 생성한 횟수(사용 내역의 '무제한' 줄 — 최근 25줄 안). 12-15 22:55
  const un = a.usage?.unlimited;
  if (un && (un.models?.length || un.count > 0)) {
    const key = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9가-힣]/g, '');
    const hist = (a.usage?.hist || []).filter((h) => h.how === 'unlim');
    for (const m of un.models || []) {
      const base = key(m.replace(/,.*$/, ''));
      const n = hist.filter((h) => { const k = key(h.feature); return k && (k.startsWith(base) || base.startsWith(k)); }).length;
      const row = kvRow(m, T('{0}회', [n]), T('무제한 생성'), { opt: true });
      row.title = T('{0} — 요금제에 포함된 무제한 모델. 최근 사용 내역의 무제한 생성 {1}회', [m, n]);
      row.classList.add('kv-model');
      box.append(row);
    }
    if (!(un.models || []).length) box.append(kvRow(T('무제한 모델'), T('{0}개', [un.count])));
  }
  box.title = T('요금제에 포함된 무제한 모델과 최근 사용 내역에서 무제한으로 만든 횟수예요');
  return box.children.length > 1 ? box : null;
}

/**
 * 모델을 칸에 보일지 — 설정 higgsShowModels[이름](true·false)이 있으면 그것, 없으면 기본:
 *   값 표에 있는 모델은 종합 순위 위 HIGGS_DEFAULT_ON개(영상 · 이미지 따로)만, 표에 없는 것(무료 생성 줄에만 뜨는 모델)은 보임. 12-15 23:34
 */
const HIGGS_DEFAULT_ON = 8;
/** Higgsfield 모델 묶음에서 이 모델을 보일지 — 설정 higgsShowModels[name]에 true/false가 있으면 그 값, 없으면 순위(rank)가 HIGGS_DEFAULT_ON 안일 때만(순위를 모르면 보임) */
function higgsModelOn(name, rank) {
  const o = state?.settings?.higgsShowModels?.[name];
  return typeof o === 'boolean' ? o : rank == null || rank < HIGGS_DEFAULT_ON;
}
/** 모델 보이기 바꾸기 — 기본과 같아지면 칸을 지워 설정을 가볍게 */
function higgsSetModel(name, on, rank) {
  const all = { ...(state?.settings?.higgsShowModels || {}) };
  if (on === (rank == null || rank < HIGGS_DEFAULT_ON)) delete all[name]; else all[name] = on;
  saveSettings({ higgsShowModels: all });
}
/** Higgsfield 칸에서 뺀 것(설정 higgsHideGens) — { 글자열: true } */
const higgsHidden = (key) => state?.settings?.[key] || {};
/** Higgsfield 칸에서 줄 하나를 뺌 — key = 뺀 목록의 설정 이름(higgsHidden이 읽는 것), id = 뺄 줄의 글자열. { [id]: true }를 더해 저장. 줄 × 단추(hideX)가 부름 */
function higgsHide(key, id) { saveSettings({ [key]: { ...higgsHidden(key), [id]: true } }); }
/** 줄에 올리면 뜨는 × — 누르면 그 줄을 칸에서 뺌(12-15 22:51) */
function hideX(title, onclick) {
  const b = el('button', { class: 'row-x', type: 'button', title, 'aria-label': title }, [icon(ICON.close, 10)]);
  b.addEventListener('click', (e) => { e.stopPropagation(); e.preventDefault(); onclick(); });
  return b;
}
/**
 * Higgsfield '무료 생성' 묶음 — 모델별 남은 무료 횟수(모델 고르기 창에서 1시간마다 읽음). 처음 4줄, 나머지는 더보기(12-15 22:48)
 */
function higgsFreeBlock(a) {
  const fr = a.usage?.gen?.free;
  if (!fr || !fr.items?.length) return null;
  const hm = fr.at ? hhmm(fr.at) : '';
  const box = el('section', { class: 'block' }, [el('div', { class: 'block-head' }, [el('span', {}, [T('무료 생성'), el('span', { class: 'lg', text: hm ? T(' · {0} 기준', [hm]) : '' })])])]);
  const rankBy = new Map((state?.higgs?.models || []).map((m) => [m.name, m.rank]));
  // 무료 줄은 순위와 상관없이 기본 보임(남은 횟수가 있는 모델만 뜨는 목록이라) — 뺀 것만 빠짐
  const items = fr.items.filter((f) => state?.settings?.higgsShowModels?.[f.name] !== false);
  if (!items.length) return null;
  const key = `${a.id}:hfree`, base = 4, shown = Math.min(items.length, base + moreOf(key));
  items.slice(0, shown).forEach((f, i) => {
    const row = kvRow(f.name, T('{0}회', [Number(f.n).toLocaleString('en-US')]), f.kind === 'video' ? T('영상') : T('이미지'), { opt: true });
    row.title = T('{0} — 무료 생성 {1}회 남음({2})', [f.name, f.n, f.kind === 'video' ? T('영상') : T('이미지')]);
    row.classList.add('kv-model', 'has-x'); if (i >= base) row.classList.add('x-more');
    row.append(hideX(T('{0} 빼기 (되돌리기: 설정 › 플랫폼 › Higgsfield)', [f.name]), () => higgsSetModel(f.name, false, rankBy.has(f.name) ? rankBy.get(f.name) : null)));
    box.append(row);
  });
  if (items.length > base) box.append(...moreButtons(key, items.length, shown));
  box.title = T('모델별 남은 무료 생성 횟수예요. Higgsfield 모델 고르기 창에서 1시간마다 읽어요.');
  return box;
}
/**
 * Higgsfield '만들 수 있는 횟수' 묶음 — 지금 크레딧으로 모델마다 몇 번(값 표: src/higgs-prices.js, 차례 = 종합 순위 assets/higgs-rank.json).
 *   kind: 'video' | 'image' — 영상 · 이미지를 따로 접고 펴는 묶음으로(12-15 23:34). '' = 표에 없는 기능(최근 차감)
 *   보이는 모델: 설정에서 고른 것(기본은 순위 위 8개). 처음 4줄, 나머지는 더보기. 값 기준 · 다시 읽기 줄은 영상 묶음에만.
 */
function higgsMakeBlock(a, kind) {
  const s0 = a.usage?.session, hg = state?.higgs;
  const list = (hg?.picks?.[a.id] || []).filter((p) => p.c > 0 && (p.kind || '') === kind && (p.hist || higgsModelOn(p.name, p.rank)));
  if (!s0 || s0.state !== 'ok' || !list.length) return null;
  const label = kind === 'video' ? T('영상') : kind === 'image' ? T('이미지') : T('기타');
  const box = el('section', { class: 'block hg-make' }, [el('div', { class: 'block-head' }, [el('span', {}, [T('만들 수 있는 횟수 · {0}', [label])])])]);   // 종류(영상 · 이미지)는 작은 칸에서도 남김 — 덧붙임 글(.lg)로 두면 빠져서 같은 이름이 둘이 됐음
  const key = `${a.id}:hmake${kind ? `-${kind}` : ''}`, base = 4, shown = Math.min(list.length, base + moreOf(key));
  // 남은 크레딧을 못 읽은 때(state는 ok인데 left가 빔 — 칸의 '남은 크레딧'도 '-')는 횟수를 셀 수 없음 → 'NaN번' 대신 '–'
  const canCount = Number.isFinite(s0.left);
  list.slice(0, shown).forEach((p, i) => {
    const cond = p.hist ? T('최근 차감') : [p.q, p.d != null ? T('{0}초', [p.d]) : ''].filter(Boolean).join(' ') || T('기본');   // hist: 표에 없는 기능 — 사용 내역의 실제 차감
    const times = canCount ? T('{0}회', [Math.floor(s0.left / p.c).toLocaleString('en-US')]) : '–';
    const row = kvRow(p.name, times, ' ', { opt: true });
    // 덧붙임 글은 두 꼴을 넣고 CSS가 고름: 넓으면 '조건 · 크레딧', 좁으면 크레딧만(06-card-higgs.css .hg-make — 12-16 22:28 시안 3 다)
    $('.x', row).replaceChildren(el('span', { class: 'mk-full', text: `${cond} · ${p.c}` }), el('span', { class: 'mk-short', text: T('{0} 크레딧', [p.c]) }));
    row.title = T('{0} — {1} 한 번에 {2} 크레딧{3}\n조건 · 보일 모델 바꾸기: 설정 › 플랫폼 › Higgsfield › 모델', [p.name, cond, p.c, p.custom ? T(' (설정에서 고른 조건)') : '']);
    row.classList.add('kv-model', 'has-x'); if (i >= base) row.classList.add('x-more');
    if (!p.hist) row.append(hideX(T('{0} 빼기 (되돌리기: 설정 › 플랫폼 › Higgsfield)', [p.name]), () => higgsSetModel(p.name, false, p.rank)));
    box.append(row);
  });
  if (list.length > base) box.append(...moreButtons(key, list.length, shown));
  if (kind === 'video') {
    const when = hg.readAt ? shortDate(hg.readAt) : '';
    const re = el('button', { class: 'link-btn', type: 'button', text: hg.learning ? T('계산 중…') : T('다시 계산'), title: T('Higgsfield 만들기 화면에서 모델별 크레딧을 다시 읽어요. 몇 분 걸리고, 생성은 하지 않아요') });
    re.disabled = !!hg.learning;
    re.addEventListener('click', (e) => { e.stopPropagation(); re.disabled = true; re.textContent = T('계산 중…'); api.higgsLearn?.(); });
    box.append(el('div', { class: 'kv-foot' }, [el('span', { text: T('가격 기준 {0}{1}{2}', [when, hg.source === 'seed' ? T(' · 기본 가격표') : '', hg.lastError ? T(' · 다시 읽기 실패') : '']) }), re]));
  }
  return box;
}

/** 걸린 시간 글 — 허브가 30초마다 봐서 잰 값이라 어림('약 2분'). 45초 안이면 '1분 안' */
function tookText(ms) { return !(ms > 0) ? '' : ms < 45000 ? T('1분 안') : T('약 {0}분', [Math.max(1, Math.round(ms / 60000))]); }
/**
 * Higgsfield 생성물 묶음 — 이 서비스에 맞춘 꼴(12-15 22:06). 다른 칸의 세션 줄(한 줄)과 달리 두 줄짜리:
 *   [썸네일] 프롬프트 첫 줄                      크레딧(−2 · 무제한 · 무료)
 *            모델 · 조건 · 걸린 시간              언제
 *   머리 아래 한 줄: 동시 생성(지금 만드는 수 / 요금제 한도). 줄에 올리면 '복사'(프롬프트). 줄 수는 설정의 세션 개수, 나머지는 더보기.
 *   자료: main → a.sessions 가운데 gen 칸이 있는 줄(src/services/higgsfield-gens.js higgsSessionsOf) · a.usage.gen
 */
function higgsGensBlock(a) {
  const offG = higgsHidden('higgsHideGens'), allGens = (a.sessions || []).filter((x) => x.gen);
  const gens = allGens.filter((x) => !offG[x.id]), nOff = allGens.length - gens.length;
  const running = gens.filter((x) => x.state === 'running').length;
  const g = a.usage?.gen, lim = g?.limits, mk = g?.making;
  const box = el('section', { class: 'block sessions hg' }, [el('div', { class: 'block-head' }, [
    el('span', {}, [T('생성물'), el('span', { class: 'lg', text: T(' · 최근') }),
      // 뺀 줄 되돌리기 — '최근' 옆(12-15 22:52)
      nOff ? el('button', {
        class: 'link-btn head-link', type: 'button', text: T('뺀 {0}개 되돌리기', [nOff]), title: T('×로 뺀 생성물 다시 표시'),
        onclick: (e) => { e.stopPropagation(); saveSettings({ higgsHideGens: {} }); },
      }) : null]),
    running ? el('span', { class: 'badge' }, [spinner(T('만드는 중')), el('span', { text: T('{0}개 만드는 중', [running]) })]) : null,
  ])]);
  if (lim || mk) {
    const part = (label, n, max) => [el('span', { text: `${label} ` }), el('b', { text: n == null ? '–' : String(n) }), max ? el('span', { text: ` / ${max}` }) : null];
    box.append(el('div', { class: 'hg-now', title: T('지금 만드는 수 / 요금제의 동시 생성 한도\n영상·이미지 만들기 화면에서 읽어요. 시네마 스튜디오·슈퍼컴퓨터에서 만드는 것은 끝난 뒤 목록에 떠요') }, [
      el('span', { class: 'hg-now-k', text: T('동시 생성') }),
      el('span', {}, part(T('영상'), mk?.video, lim?.video)),
      el('span', { class: 'hg-dot', text: '·' }),
      el('span', {}, part(T('이미지'), mk?.image, lim?.image)),
    ]));
  }
  if (!gens.length) {
    box.append(el('div', { class: 'block-note muted hg-empty', text: g ? T('생성물이 없어요') : T('생성물을 읽는 중…') }), el('div', { class: 'more-pad', 'aria-hidden': 'true' }));
    return box;
  }
  const key = `${a.id}:hg`, want = sessRows(), shown = Math.min(gens.length, want + moreOf(key));
  const ul = el('div', { class: 'hg-list' });
  gens.slice(0, shown).forEach((x, i) => { const r = higgsGenRow(x, a.id); if (i >= want) r.classList.add('x-more'); ul.append(r); });
  box.append(ul);
  if (gens.length > want) box.append(...moreButtons(key, gens.length, shown));
  else box.append(el('div', { class: 'more-pad', 'aria-hidden': 'true' }));
  return box;
}
/** Higgsfield 생성물 한 줄 — x=세션 항목(영상 · 이미지 · 기능), accountId. 썸네일(만드는 중이면 도는 원) · 제목 · 모델 · 걸린 시간 · 조건 · 크레딧 · 시각 · 열기/프롬프트 복사 단추. 걸린 시간은 허브가 잰 추정값 */
function higgsGenRow(x, accountId) {
  const making = x.state === 'running', kindKo = x.gen === 'video' ? T('영상') : x.gen === 'etc' ? T('기능') : T('이미지');   // etc: 에셋이 안 생기는 사용(캐릭터 만들기 등)
  const thumb = making ? el('span', { class: 'hg-thumb making' }, [spinner(T('만드는 중'))])
    : x.thumb ? el('img', { class: 'hg-thumb', src: x.thumb, alt: '', draggable: 'false' }) : el('span', { class: 'hg-thumb none', text: kindKo });
  const took = tookText(x.took);
  // 둘째 줄: 모델 · 걸린 시간 · 조건 — 좁으면 뒤(조건)부터 잘리게 걸린 시간을 앞에 둠(12-15 22:06)
  const [model, ...cond] = String(x.detail || '').split(' · ');
  const sub = making ? [T('만드는 중'), x.at ? (agoBare(x.at) ? T('{0}째', [agoBare(x.at)]) : T('방금 시작')) : ''   /* 1분 안이면 '방금째'가 되던 것(12-17) */, x.detail].filter(Boolean).join(' · ')
    : [model || (x.gen === 'etc' ? T('기능 사용') : kindKo), took ? T('{0} 걸림', [took]) : '', ...cond].filter(Boolean).join(' · ');
  const when = x.at ? dateTime(x.at) : '';
  const tip = [
    x.prompt ? x.prompt.slice(0, 600) + (x.prompt.length > 600 ? '…' : '') : x.title,
    x.detail,
    [when ? T('시작 {0}', [when]) : '', took ? T('{0} 걸림(허브 측정 · 추정)', [took]) : '', x.tail ? (/^[−+\d]/.test(x.tail) ? T('{0} 크레딧', [x.tail]) : x.tail) : '']
      .filter(Boolean).join(' · '),
  ].filter(Boolean).join('\n');
  const row = el('div', { class: `hg-row${making ? ' making' : ''}`, title: tip, 'data-sid': x.id }, [
    thumb,
    el('div', { class: 'hg-main' }, [el('span', { class: 'hg-t', text: x.title }), el('span', { class: 'hg-s', text: sub })]),
    el('div', { class: 'hg-side' }, [
      el('span', { class: `hg-c${/^[−+\d]/.test(x.tail || '') ? '' : ' word'}`, text: x.tail || '' }),
      el('span', { class: 'hg-w', text: making ? '' : x.at ? ago(x.at) : '' }),
    ]),
  ]);
  // 오른쪽 끝 버튼 둘(늘 보임 — 12-15 22:46): 위 = 프롬프트 복사, 아래 = 열기.
  //   그림 대신 작은 글자 버튼으로(12-16 02:50) — 세션 줄의 '이동'과 같은 꼴(.go-btn)
  const acts = el('div', { class: 'hg-acts' });
  let pBtn = null;
  // 프롬프트 복사 — '프롬프트' 단추와 줄 오른쪽 클릭 메뉴가 같이 씀(12-19). 결과는 단추에(단추가 숨은 작은 칸이면 줄에 잠깐)
  const copyPrompt = async () => {
    const ok = await api.copyText?.(x.prompt).catch(() => false);
    const t = pBtn || row;
    t.classList.add(ok ? 'done' : 'fail');
    if (pBtn) { pBtn.title = ok ? T('복사됨') : T('복사하지 못함'); pBtn.textContent = ok ? T('복사됨') : T('실패'); }
    setTimeout(() => { t.classList.remove('done', 'fail'); if (pBtn) { pBtn.title = T('프롬프트 복사'); pBtn.textContent = T('프롬프트'); } }, 1400);
  };
  const menuExtra = () => (x.prompt ? [[T('프롬프트 복사'), copyPrompt]] : []);
  if (x.prompt) {
    pBtn = el('button', { class: 'go-btn hg-act', type: 'button', title: T('프롬프트 복사'), 'aria-label': T('프롬프트 복사'), text: T('프롬프트') });
    pBtn.addEventListener('click', (e) => { e.stopPropagation(); copyPrompt(); });
    acts.append(pBtn);
  }
  if (x.id && !x.noGo && x.gen !== 'etc' && !making) {
    // 열기: 다른 칸의 '이동'과 같은 동작(짧게 = 옆에 나눠서 · 길게·오른쪽 클릭 = 열 곳 고르기) — Higgsfield 에셋 상세 화면
    const sess = { id: x.id, kind: x.kind, title: x.title };
    const g = goButton(accountId, sess, { extra: menuExtra });
    g.className = 'go-btn hg-act'; g.textContent = T('열기');
    g.title = T('열 곳 고르기'); g.setAttribute('aria-label', T('열 곳 고르기'));
    acts.append(g);
    row.classList.add('can-go');
    bindGo(row, accountId, sess, menuExtra);   // 줄을 누르면 옆에 나눠서 열기 · 길게 · 오른쪽 클릭 = 고르기(맨 아래 '프롬프트 복사')
  } else if (x.prompt) {
    // 열 곳이 없는 줄(만드는 중 · 기능 사용)도 오른쪽 클릭 = 프롬프트 복사 메뉴
    row.addEventListener('contextmenu', (e) => {
      if (e.target.closest('button')) return;
      e.preventDefault();
      showMenu(row, [el('button', { text: T('프롬프트 복사'), onclick: () => { closeMenu(); copyPrompt(); } })], 'right');
    });
  }
  if (acts.children.length) row.append(acts);
  if (!making) row.append(hideX(T('목록에서 빼기 (목록 제목 옆 \'되돌리기\'로 다시 표시)'), () => higgsHide('higgsHideGens', x.id)));
  return row;
}

/**
 * Higgsfield '바로가기' — 설정 higgsLinks(차례대로)의 단추들. 누르면 열 곳 고르기(옆에 나눠서 / 이 칸에서 / 새 창 / 내 브라우저 — 12-16 00:15).
 *   기본 둘(에셋 · 시네마 스튜디오). 머리의 '고르기' · 설정 › Higgsfield › 모델에서 빼고 더함: 고정 화면 다섯 + 종합 순위 위 모델의 만들기 화면.
 *   모델 단추의 주소는 src/main/session-url.js sessionUrl('hfm:<종류>:<이름>') — 값 표에 있는 모델만 열림.
 */
const HIGGS_LINK_PAGES = [['assets', T('에셋')], ['cinema', T('시네마 스튜디오')], ['super', T('슈퍼컴퓨터')], ['video', T('영상 만들기')], ['image', T('이미지 만들기')]];
const HIGGS_LINK_MAX = 12;
const higgsLinksOf = () => (Array.isArray(state?.settings?.higgsLinks) ? state.settings.higgsLinks : ['assets', 'cinema']);
/** 바로가기 id → { text, sess }(열 주소는 main이 sess.id로 정함). 모르는 id는 null */
function higgsLinkInfo(id) {
  const pg = HIGGS_LINK_PAGES.find(([k]) => k === id);
  if (pg) return { text: pg[1], sess: { id: `hfs:${id}`, kind: 'higgsfield', title: pg[1] } };
  const m = /^m:(video|image):(.+)$/.exec(id);
  return m ? { text: m[2], sess: { id: `hfm:${m[1]}:${m[2]}`, kind: 'higgsfield', title: m[2] }, tip: T('{0} — {1} 만들기 화면', [m[2], m[1] === 'video' ? T('영상') : T('이미지')]) } : null;
}
/** Higgsfield 칸의 '바로가기' 묶음 — 설정 higgsLinks에서 고른 화면·모델을 단추로 늘어놓음(누르면 열 곳 고르기). 머리의 '고르기'는 openHiggsLinksMenu · 고른 게 없으면 안내 글 */
function higgsLinksBlock(a) {
  const edit = el('button', { class: 'link-btn head-link hl-pick', type: 'button', text: T('고르기'), title: T('바로가기에 둘 화면 · 모델 고르기') });
  edit.addEventListener('click', (e) => { e.stopPropagation(); openHiggsLinksMenu(edit); });
  const box = el('section', { class: 'block' }, [el('div', { class: 'block-head' }, [el('span', {}, [T('바로가기'), edit])])]);
  const row = el('div', { class: 'hg-links', role: 'group', 'aria-label': T('바로가기') });
  for (const id of higgsLinksOf()) {
    const info = higgsLinkInfo(id);
    if (!info) continue;
    const g = goButton(a.id, info.sess);   // 누르면 열 곳 고르기
    g.className = 'hg-link'; g.textContent = info.text; g.title = T('{0} — 열 곳 고르기', [info.tip || info.text]);
    row.append(g);
  }
  if (!row.children.length) row.append(el('span', { class: 'block-note muted', text: T('고른 바로가기가 없어요') }));
  box.append(row);
  return box;
}
/** 바로가기 고르기 — 누르면 바로 켜고 끔(메뉴는 열린 채). 칸 머리의 '고르기'와 설정에서 같이 씀 */
function openHiggsLinksMenu(anchor) {
  const models = state?.higgs?.models || [];
  const top = (kind) => models.filter((m) => m.kind === kind).sort((x, y) => x.rank - y.rank).slice(0, HIGGS_DEFAULT_ON).map((m) => [`m:${kind}:${m.name}`, m.name]);
  const draw = () => {
    const cur = higgsLinksOf();
    const item = ([id, text]) => el('button', { class: 'menu-check', disabled: !cur.includes(id) && cur.length >= HIGGS_LINK_MAX, onclick: () => {
      const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
      // 저장하면 칸을 다시 그려 머리의 '고르기' 단추가 새로 생김 → 새 단추에 다시 붙여 메뉴를 열어 둠
      saveSettings({ higgsLinks: next }).then(() => { if (!document.body.contains(anchor)) anchor = $('#board .hl-pick'); if (anchor) { menuSkip = null; draw(); } else closeMenu(); });
    } }, [el('span', { class: 'mc-box', text: cur.includes(id) ? '✓' : '' }), text]);
    const vid = top('video'), img = top('image');
    showMenu(anchor, [
      el('div', { class: 'menu-head', text: T('Higgsfield 바로가기') }),
      ...HIGGS_LINK_PAGES.map(item),
      vid.length ? el('div', { class: 'menu-head', text: T('영상 모델 — 만들기 화면') }) : null, ...vid.map(item),
      img.length ? el('div', { class: 'menu-head', text: T('이미지 모델 — 만들기 화면') }) : null, ...img.map(item),
      el('div', { class: 'menu-note', text: T('고른 순서대로 표시돼요({0}개까지).', [HIGGS_LINK_MAX]) }),
    ], 'left');
  };
  draw();
}
/** 풍선말의 종류별 한 줄 — '영상 2개 · 이미지 3개 · 사운드 0개'(그 밖은 있을 때만). f = 'g' 생성 수 · 'c' 쓴 크레딧 */
function higgsKindLine(by, f, unit) {
  return [['v', T('영상')], ['i', T('이미지')], ['a', T('사운드')], ['e', T('기타')]].filter(([k]) => k !== 'e' || by.e[f] > 0).map(([k, ko]) => `${ko} ${by[k][f]}${unit}`).join(' · ');
}
/** 동그라미를 누르면 — 이 칸의 기간. 고른 값은 이 칸에만 적용(전체 기본과 같아도 그대로 남김 — 세션 · API와 같은 규칙), '기본값 따르기'로 지움 */
function openHiggsDaysMenu(a, anchor) {
  const cur = higgsDaysOf(a.id), own = acctOpt(a.id).higgsDays != null;
  showMenu(anchor, [
    el('div', { class: 'menu-head', text: T('{0} — 사용 · 생성 기간', [a.name]) }),
    ...HIGGS_DAYS.map((d) => el('button', { class: 'menu-check', onclick: () => { closeMenu(); saveAcctOpt(a.id, { higgsDays: d }); } },
      [el('span', { class: 'mc-box', text: d === cur ? '✓' : '' }), d === 30 ? T('한 달') : T('{0}일', [d])])),
    own ? el('button', { text: T('기본값 따르기'), onclick: () => { closeMenu(); saveAcctOpt(a.id, { higgsDays: null }); } }) : null,
    el('div', { class: 'menu-note', text: T('허브가 읽어 둔 사용 내역으로 계산해요. 긴 기간은 내역이 쌓인 만큼만 반영돼요.') }),
  ], 'left');
}
/** 구간 목록 저장 — 겹침을 빼고 짧은 것부터(12-16 00:18). 고른 것은 기본과 같아도 이 칸의 값으로 남김
 *   (전에는 15분 한 줄이면 지웠음 — 전체 기본이 생겨 '이 칸만 15분'이 뜻을 가지게 됨, 12-16 10:55). 비면 지움 = 기본값 따르기.
 *   higgsRecentPatch는 저장할 값만 만든다(생성 · 사용 두 줄을 한 번에 저장하는 곳 — sidelist.js · settings.js — 이 합쳐서 saveAcctOpt로) */
function higgsRecentPatch(what, next) {
  const v = [...new Set(next)].filter((m) => HIGGS_RECENT.includes(m)).sort((x, y) => x - y).slice(0, 4);
  return { [HIGGS_RECENT_KEY[what]]: v.length ? v : null };
}
/** 최근 사용량 구간 목록을 이 계정만의 값으로 저장 — what 'g'(생성 개수) · 'c'(사용 크레딧), next=구간(분) 배열. 저장이 끝나면 풀리는 Promise를 돌려줌(saveAcctOpt) */
function saveHiggsRecent(a, what, next) { return saveAcctOpt(a.id, higgsRecentPatch(what, next)); }
/** 더할 구간 — 그 줄보다 긴 것 가운데 아직 없는 첫 값, 없으면 아직 없는 아무 값 */
const higgsNextSpan = (spans, from) => HIGGS_RECENT.find((m) => m > from && !spans.includes(m)) ?? HIGGS_RECENT.find((m) => !spans.includes(m));
/** '최근 사용량' 줄의 구간 메뉴 — what 'g'|'c', i=몇째 줄, anchor=누른 단추. 구간 바꾸기(다른 줄이 쓰는 구간은 못 고름) · 줄 더하기(넷까지) · 이 줄 빼기(하나는 남김) · 기본값 따르기(이 칸의 값을 지움) */
function openHiggsRecentMenu(a, what, i, anchor) {
  const spans = higgsRecentOf(a.id, what), name = what === 'g' ? T('생성 개수') : T('사용 크레딧');
  const set = (next) => { closeMenu(); saveHiggsRecent(a, what, next); };
  showMenu(anchor, [
    el('div', { class: 'menu-head', text: T('{0} — {1} 동안 {2}', [a.name, higgsSpanText(spans[i]), name]) }),
    el('div', { class: 'menu-grid' }, HIGGS_RECENT.map((m) => el('button', {
      class: m === spans[i] ? 'checked' : '', disabled: m !== spans[i] && spans.includes(m), text: higgsSpanText(m),
      onclick: () => { const next = [...spans]; next[i] = m; set(next); },
    }))),
    spans.length < 4 ? el('button', { text: T('줄 더하기'), onclick: () => set([...spans, higgsNextSpan(spans, spans[i])]) }) : null,
    spans.length > 1 ? el('button', { text: T('이 줄 빼기'), onclick: () => set(spans.filter((_, k) => k !== i)) }) : null,
    acctOpt(a.id)[HIGGS_RECENT_KEY[what]] != null ? el('button', { text: T('기본값 따르기'), onclick: () => set([]) }) : null,
  ]);
}
/** Higgsfield '최근 사용량' 묶음 — 원장(a.usage.ledger)을 구간별로 합쳐 '생성 개수'·'사용 크레딧' 줄을 구간이 짧은 순(같으면 개수 먼저)으로 그림. 원장이 없으면 null · 크레딧 줄 풍선말에 달러 환산(creditUsd) */
function higgsRecentBlock(a) {
  if (!Array.isArray(a.usage?.ledger)) return null;
  const usd = a.usage?.creditUsd;
  const box = el('section', { class: 'block' }, [el('div', { class: 'block-head' }, [el('span', {}, [T('최근 사용량')])])]);
  const line = (what, m, i, spans) => {
    const r = higgsSum(a.usage.ledger, m), span = higgsSpanText(m), name = what === 'g' ? T('생성 개수') : T('사용 크레딧');
    const k = el('button', { class: 'k pick', type: 'button', title: T('구간 바꾸기 · 줄 빼기') }, [pickVal(span), T(' 동안 {0}', [name])]);
    k.addEventListener('click', (e) => { e.stopPropagation(); openHiggsRecentMenu(a, what, i, k); });
    const dollars = what === 'c' && usd > 0 && r.credits > 0 ? `US$${(r.credits * usd).toFixed(2)}` : '';
    // 풍선말: 종류별(영상 · 이미지 · 사운드)로 나눠서 — 12-15 23:57. 달러 값도 풍선말에(줄이 좁아 이름이 잘렸음)
    const tip = what === 'g'
      ? T('최근 {0} 동안 생성 {1}개\n{2}', [span, r.gens, higgsKindLine(r.by, 'g', T('개'))])
      : T('최근 {0} 동안 사용 {1} 크레딧{2}\n{3}', [span, r.credits, dollars ? ` (≈ ${dollars})` : '', higgsKindLine(r.by, 'c', '')]);
    // 이름 옆 +: 같은 종류의 줄을 하나 더(넷까지 — 12-16 00:17)
    const full = spans.length >= 4;
    const add = el('button', { class: 'hg-add', type: 'button', text: '+', disabled: full, title: full ? T('{0} 줄은 최대 4개', [name]) : T('{0} 줄 더하기', [name]), 'aria-label': T('{0} 줄 더하기', [name]) });
    add.addEventListener('click', (e) => { e.stopPropagation(); saveHiggsRecent(a, what, [...spans, higgsNextSpan(spans, m)]); });
    return el('div', { class: 'kv kv-model hg-recent', title: tip }, [k, add, el('span', { class: 'v', text: what === 'g' ? T('{0}개', [r.gens]) : String(r.credits) })]);   // + 는 이름 바로 오른쪽(12-16 01:10)
  };
  // 짧은 구간부터, 같은 구간이면 생성 개수 → 사용 크레딧
  const gs = higgsRecentOf(a.id, 'g'), cs = higgsRecentOf(a.id, 'c');
  const rows = [...gs.map((m, i) => ['g', m, i, gs]), ...cs.map((m, i) => ['c', m, i, cs])].sort((x, y) => x[1] - y[1] || (x[0] === 'g' ? -1 : 1));
  for (const r of rows) box.append(line(...r));
  return box;
}
/** Higgsfield 요금제 갱신 줄 — 다른 칸의 '다음 결제' 줄과 같은 꼴 */
function higgsRenewLine(when) {
  return el('div', { class: 'sub-line', 'data-reset': String(when), title: T('요금제 갱신일이에요. 월간 크레딧이 다시 채워지고 남은 크레딧은 이월되지 않아요') }, [
    el('span', { class: 'k', text: T('요금제 갱신') }), ` ${fmtDay(when)}`,
    el('span', { class: 'sep', text: ' · ' }), el('span', { class: 'rel', text: fmtLeft(when) }),
    el('span', { class: 'rel-short', text: fmtLeftShort(when) }),
  ]);
}
