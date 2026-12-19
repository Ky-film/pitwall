'use strict';
/**
 * renderer/i18n.js — 화면 글의 언어(한국어 · 영어). 12-19 → 고른 것:
 *   ① 설치할 때 한 번 고르고 설정에서 바꿈 ② 바꾸면 바로(창을 다시 그림) ③ 12-16 영어 초안 + 새 글 ⑤ 짧은 시간 꼴(in 4d 3h · 50m ago · 11:24 PM)
 *   ⑥ 담백한 말투 ⑦ 영어가 길면 말을 줄임(칸 꼴은 그대로)
 *
 * ▣ 쓰는 법
 *   T('세션 전체 접기')                → 한국어면 그대로, 영어면 사전(i18n-en.js)의 영어
 *   T('{0}분 전', [n])                 → 자리표시자 {0} {1} … 에 차례대로 값. 영어 사전 글에도 같은 번호가 있어야 함
 *   I18N.translateDom(document.body)  → HTML에 박힌 글(글 마디 · title · placeholder · aria-label · alt)을 사전으로 바꿈(영어일 때만)
 *   사전의 열쇠는 한국어 원문 그대로 — 그래서 코드를 읽는 사람은 화면에 뜨는 한국어를 바로 봄.
 *
 * ▣ 언어는 어디서 오나
 *   화면(창): 주소의 ?lang=en (main이 창을 열 때 붙임 — src/main/lang.js pageQuery). 없으면 한국어.
 *   main: src/main/lang.js가 설정(settings.lang) · 설치 때 고른 것 · 컴퓨터 언어 차례로 정해 I18N.setLang으로 넣음.
 *
 * ▣ 사전에 없는 글: 한국어를 그대로 보임(앱이 멈추지 않게). 빠진 글은 시험(test/i18n.test.js)이 찾아냄.
 * 누가 부르나: 모든 화면 html(<script> 맨 앞 — util.js보다 먼저) · main(require('../renderer/i18n'))
 * 조심할 것: 이 파일은 화면(브라우저)과 main(Node) 양쪽에서 읽힘 — window · document · require를 함부로 쓰지 않는다.
 */
(function (root) {
  let lang = 'ko';
  let EN = {};
  const warned = new Set();

  /** '{0}분 전' + [3] → '3분 전'. 값이 하나면 배열이 아니어도 됨 */
  function fill(s, args) {
    if (args == null) return s;
    const a = Array.isArray(args) ? args : [args];
    return s.replace(/\{(\d+)\}/g, (m, i) => (a[i] === undefined ? m : String(a[i])));
  }
  /**
   * 화면 글 하나 — ko는 한국어 원문(사전 열쇠).
   *   같은 한국어가 자리마다 다른 영어여야 하면 열쇠 앞에 '자리|'를 붙임: T('bar|계정 추가') → 한국어 '계정 추가' · 영어는 사전의 'bar|계정 추가'
   */
  const CTX = /^[a-z][a-z0-9-]*\|/;
  function t(ko, args) {
    if (typeof ko === 'string' && lang !== 'en' && CTX.test(ko)) ko = ko.replace(CTX, '');
    if (lang !== 'en' || typeof ko !== 'string') return fill(ko, args);
    const en = EN[ko];
    if (en === undefined) {
      if (CTX.test(ko)) return t(ko.replace(CTX, ''), args);   // 자리 열쇠가 사전에 없으면 그냥 열쇠로
      if (!/[가-힣]/.test(ko)) return fill(ko, args);   // 'Claude' 같은 이름은 사전에 없어도 그대로
      if (!warned.has(ko)) { warned.add(ko); if (warned.size <= 30) console.warn('[i18n] 사전에 없음:', ko.slice(0, 80)); }
      return fill(ko, args);
    }
    return fill(en, args);
  }

  /** 한국어 원문 → 지금 언어(앞뒤 빈칸은 그대로). 사전에 없으면 null */
  function swap(text) {
    const k = text.trim();
    if (!k || !/[가-힣]/.test(k)) return null;
    const en = EN[k];
    if (en === undefined) return null;
    return text.replace(k, en);
  }
  const ATTRS = ['title', 'placeholder', 'aria-label', 'alt', 'data-tip', 'data-label'];
  /**
   * HTML에 박힌 한국어를 사전대로 바꿈(영어일 때만 — 한국어는 HTML이 이미 한국어).
   *   글 마디(text node)와 ATTRS 속성. script · style 안은 건드리지 않음. 두 번 불러도 됨(이미 영어면 사전에 없어 그대로)
   */
  function translateDom(rootEl) {
    if (lang !== 'en' || !rootEl || typeof document === 'undefined') return;
    const walker = document.createTreeWalker(rootEl, 4 /* NodeFilter.SHOW_TEXT */);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const p = n.parentNode && n.parentNode.nodeName;
      if (p === 'SCRIPT' || p === 'STYLE') continue;
      if (n.parentElement && n.parentElement.closest('[translate="no"]')) continue;   // 늘 그 말 그대로 둘 글(언어 고르기의 '한국어' 등)
      const r = swap(n.nodeValue);
      if (r != null) n.nodeValue = r;
    }
    // data-i18n="자리|한국어": 같은 한국어가 여기서만 다른 영어일 때 — 그 요소의 글을 사전의 그 열쇠로
    for (const e of [rootEl, ...rootEl.querySelectorAll('[data-i18n]')]) {
      const k = e.getAttribute && e.getAttribute('data-i18n');
      if (k && EN[k] !== undefined) e.textContent = EN[k];
    }
    const sel = ATTRS.map((a) => `[${a}]`).join(',');
    for (const e of [rootEl, ...rootEl.querySelectorAll(sel)]) {
      if (!e.getAttribute) continue;
      for (const a of ATTRS) {
        const v = e.getAttribute(a);
        if (v) { const r = swap(v); if (r != null) e.setAttribute(a, r); }
      }
    }
  }

  const I18N = {
    t, fill, translateDom,
    get lang() { return lang; },
    /** 'en'이 아니면 모두 한국어 */
    setLang(l) { lang = l === 'en' ? 'en' : 'ko'; if (typeof document !== 'undefined') document.documentElement.lang = lang; },
    setDict(d) { EN = d || {}; },
    has(ko) { return Object.prototype.hasOwnProperty.call(EN, ko); },
  };

  if (typeof module !== 'undefined' && module.exports) {
    // main(Node): 사전을 바로 읽음
    try { I18N.setDict(require('./i18n-en.js')); } catch { /* 사전이 아직 없으면 한국어만 */ }
    I18N.T = t;   // main에서는 const { T } = require('../renderer/i18n')
    // K('…') = 사전 열쇠라는 표시만(그대로 돌려줌). main의 함수 밖 표처럼 파일을 읽을 때 정해지는 글에 씀 — 보여 줄 때 T(값)
    I18N.K = (ko) => ko;
    module.exports = I18N;
  } else {
    // 화면: i18n-en.js가 먼저 실려 I18N_EN을 남김. 언어는 주소의 ?lang=
    I18N.setDict(root.I18N_EN || {});
    let q = 'ko';
    try { q = new URLSearchParams(root.location.search).get('lang') || 'ko'; } catch { /* 주소가 없는 곳 */ }
    I18N.setLang(q);
    root.I18N = I18N;
    root.T = t;   // 코드에서 쓰는 이름은 T — 't'는 이미 지역 변수로 많이 쓰여(200곳 넘게) 겹침
    // 화면 글은 스크립트가 끝난 뒤가 아니라 지금 바로 — html의 마지막 쪽에서 이 파일을 실으면 그 위의 글은 이미 다 있음.
    //   뒤에 실린 스크립트가 만드는 글은 각자 t()를 씀. 늦게 붙는 html 조각은 그 자리에서 I18N.translateDom을 부를 것
    if (lang === 'en' && root.document && root.document.body) {
      translateDom(root.document.body);
      const tt = swap(root.document.title || '');
      if (tt != null) root.document.title = tt;   // <title>은 body 밖이라 따로
    }
  }
}(typeof window !== 'undefined' ? window : globalThis));
