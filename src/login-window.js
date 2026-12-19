'use strict';
/**
 * login-window.js — 계정 하나의 claude.ai 로그인 창.
 *
 * ▣ 계정마다 partition(따로 떨어진 브라우저 저장소)이 달라서, 여러 계정이 서로 로그인을 덮어쓰지 않는다.
 * ▣ 로그인은 사용자가 이 창에서 직접 한다. 앱은 아이디·비밀번호·코드를 보거나 넣지 않는다.
 * ▣ 로그인이 끝났는지는 'sessionKey' 쿠키가 생겼는지와, 주소가 /login 에서 벗어났는지로 판단한다.
 *   (쿠키 값은 읽지 않고, 있는지만 본다.)
 * ▣ 구글 로그인은 앱 안 창을 막는 경우가 많다 → 이메일 코드 로그인을 권한다(창 위쪽 안내).
 *   막히면 ① 파이어폭스 이름으로 다시(크로미엄 표시까지 지움) ② 그래도 막히면 화면 위에 '이메일 주소를 직접 입력' 안내 + '처음부터'.
 *
 * 누가 부르나: src/main/ipc/accounts.js(계정 추가 · 다시 로그인 · API 로그인).
 * 조심할 것: 안전: 아이디 · 비밀번호 · 코드를 앱이 보거나 넣지 않는다. 다른 서비스의 브라우저 이름은 src/services/browser-ua.js applyUa로 읽기 창과 같게.
 */

const { T, K } = require('../renderer/i18n');   // 화면 글 언어(한국어 · 영어) — renderer/i18n.js
const LOGIN_URL = 'https://claude.ai/login';
const CONSOLE_LOGIN_URL = 'https://platform.claude.com/login';

/**
 * 로그인이 끝났는지 보는 법 두 가지
 *  - claude : claude.ai의 sessionKey 쿠키가 생기고 로그인 화면을 벗어남
 *  - console: 콘솔 주소에서 조직 목록이 200으로 읽힘 (콘솔 쿠키 이름은 확인하지 않음)
 */
const CHECKS = {
  claude: async (ses, url) => {
    const cookies = await ses.cookies.get({ url: 'https://claude.ai', name: 'sessionKey' });
    return cookies.length > 0 && url.startsWith('https://claude.ai') && !/\/login|\/magic-link|\/onboarding/.test(url);
  },
  console: async (ses, url) => {
    if (!url.startsWith('https://platform.claude.com') || /\/login/.test(url)) return false;
    const r = await ses.fetch('https://platform.claude.com/api/organizations', { credentials: 'include', signal: AbortSignal.timeout(8000) });
    return r.ok;
  },
};

/**
 * @param {object} deps { BrowserWindow, session }
 * @param {object} account { name, partition }
 * @param {BrowserWindow} parent 부모 창
 * @returns {Promise<boolean>} 로그인됐으면 true (창을 그냥 닫아도 resolve)
 */
const { SERVICES, SVC_API, applyUa, UA_FIREFOX, BLOCKED_RE } = require('./services');

/**
 * 로그인 창 아래 안내 띠의 글 — 서비스마다(12-15 13:20).
 *   tip: 처음부터 보이는 한 줄 · blocked: 막혔을 때(구글 등의 '안전하지 않은 브라우저') 대신할 길
 *   설정 › 계정과 계정 추가 메뉴의 '자세히'(renderer/app-menu.js LOGIN_INFO_DETAIL)에도 같은 내용을 서비스별로 적어 둠.
 */
const LOGIN_TIPS = {
  claude: { tip: K('Google 로그인이 막히면 이메일 주소로 계속하세요. 메일로 받은 링크·코드로 로그인돼요.'),
    blocked: K('Google이 이 로그인 창을 막았어요. \'처음부터\'를 누르고 Google 대신 이메일 주소로 계속하세요.') },
  console: { tip: K('Google 로그인이 막히면 이메일 주소로 계속하세요.'),
    blocked: K('Google이 이 로그인 창을 막았어요. \'처음부터\'를 누르고 이메일 주소로 계속하세요.') },
  gemini: { tip: K('Google 계정 로그인이에요. 막히면 \'처음부터\'를 누르고 이메일 주소를 직접 입력하세요.'),
    blocked: K('Google이 이 로그인 창을 막았어요. \'처음부터\'를 누르고 이메일 주소를 직접 입력하세요. 계속 막히면 잠시 뒤 다시 시도하세요.') },
  chatgpt: { tip: K('\'Google로 계속하기\'가 막히면 이메일 주소로 계속하세요. 비밀번호나 메일로 받은 코드로 로그인돼요.'),
    blocked: K('Google이 이 로그인 창을 막았어요. \'처음부터\'를 누르고 이메일 주소로 계속하세요.') },
  higgsfield: { tip: K('Google 로그인이 막히면 이메일 주소를 입력하세요. 메일로 받은 코드로 로그인돼요.'),
    blocked: K('Google이 이 로그인 창을 막았어요. \'처음부터\'를 누르고 Google 대신 이메일 주소를 입력하세요. 메일로 받은 코드로 로그인돼요.') },
  openclaw: { tip: K('\'이 브라우저 페어링\'을 누르고, 본체 터미널에서 openclaw pair 코드로 승인하세요.'),
    blocked: K('로그인 화면이 막혔어요. \'처음부터\'를 눌러 다시 여세요.') },
};
/**
 * 맥에서만 덧붙이는 글 — 패스키(12-15 17:36 맥: ChatGPT 로그인 창의 '패스키로 계속하기'가 눌리지 않음).
 *   맥의 패스키(Touch ID · iCloud 키체인)는 애플이 서명·허가한 앱의 창에서만 쓸 수 있음 — 서명 없는 이 앱의 로그인 창에서는 안 됨.
 */
const LOGIN_TIP_MAC_PASSKEY = K('패스키는 이 창에서 쓸 수 없어요. \'다른 방법으로 시도하기\'를 누르세요.');
/** 막혔을 때 모든 서비스에 덧붙이는 글 */
const LOGIN_TIPS_COMMON = K('2단계 인증·사람 확인은 화면 안내대로 직접 하세요.');

/**
 * @param opts.alt  true면 ② 길(파이어폭스 이름)로 바로 — 메뉴 '다른 방법으로 로그인'
 *   ① 길에서 '이 브라우저로는 로그인 못 함' 화면이 뜨면 저절로 ② 길로 다시 엶(한 번) · 고른 길은 deps.saveUa로 계정에 남김
 */
function openLoginWindow(deps, account, parent, kind = 'claude', opts = {}) {
  // Claude가 아닌 서비스(제미나이 등): 그 서비스의 로그인 주소·끝남 판단을 씀
  //   kind 'api': 그 서비스의 API 사용량 화면(OpenAI 플랫폼·구글 AI 스튜디오)에 같은 칸 저장소로 로그인 — 12-13
  const apiSvc = kind === 'api' ? (SVC_API[account.service] || null) : null;
  const svc = apiSvc || (kind === 'claude' && account.service && account.service !== 'claude' ? SERVICES[account.service] : null);
  if (svc && !apiSvc) kind = account.service;
  const { BrowserWindow, session } = deps;
  const ses = session.fromPartition(account.partition);
  if (opts.alt && account.ua !== 'firefox') { account.ua = 'firefox'; deps.saveUa?.(account.id, 'firefox'); }
  // 제미나이는 구글 로그인뿐이라(12-15 00:52) 처음부터 파이어폭스 이름으로 — 한 번 막힌 뒤 바꾸는 것보다 덜 막힘
  if (account.service === 'gemini' && kind === 'gemini' && account.ua !== 'firefox') { account.ua = 'firefox'; deps.saveUa?.(account.id, 'firefox'); }
  applyUa(ses, account);

  return new Promise((resolve) => {
    const win = new BrowserWindow({
      width: 520,
      height: 760,
      parent: parent && !parent.isDestroyed() ? parent : undefined,
      title: (svc?.loginTitle && T(svc.loginTitle)) || T('{0} — {1} 로그인{2}', [account.name || T('새 계정'), kind === 'console' ? T('콘솔(API)') : svc ? T(svc.label) : 'Claude', svc ? '' : T(' (이메일 로그인 권장)')]),
      autoHideMenuBar: true,
      backgroundColor: '#1a1a1a',
      webPreferences: { partition: account.partition, sandbox: true, contextIsolation: true },
    });
    // 창 제목은 앱이 정한 글 그대로 — 사이트 제목으로 바뀌지 않게(12-15 01:47 캡처: OpenClaw 창 제목에 에이전트 이름이 뜸)
    win.on('page-title-updated', (e) => e.preventDefault());

    let done = false;
    const finish = (ok) => {
      if (done) return;
      done = true;
      clearInterval(timer);
      if (!win.isDestroyed()) win.close();
      resolve(ok);
    };

    // 1초마다: 로그인 쿠키가 생기고 로그인 화면을 벗어났으면 끝
    let ocShown = false;    // OpenClaw: '연결됨' 띠를 한 번 띄웠는지(창은 사용자가 닫음)
    let checking = false;   // 앞 확인이 아직 안 끝났으면 건너뜀(느린 네트워크에서 확인이 겹쳐 쌓이지 않게)
    const timer = setInterval(async () => {
      if (win.isDestroyed() || checking || done) return;
      checking = true;
      try {
        if (await (svc ? svc.loggedIn : CHECKS[kind])(ses, win.webContents.getURL(), win.webContents)) {   // 셋째: 화면을 봐야 아는 서비스(OpenClaw 페어링)
          if (account.service === 'openclaw' && !win.isDestroyed()) {
            // OpenClaw는 이미 연결돼 있으면 비용이 바로 보여 창이 뜨자마자 닫혔음(12-15 12:32)
            //   13:23 — 저절로 닫지 않고 띠만 보임. 사용자가 화면을 보고 닫으면 허브가 다시 읽음.
            if (ocShown) { checking = false; return; }
            ocShown = true;
            console.log('[로그인] OpenClaw 연결하기 창 — 비용 숫자가 보임');
            const okText = T('연결됨 — 이 창에서 사용량이 보여요. 창을 닫으면 허브가 다시 읽어요.');
            // i18n-off — 아래는 그 화면에 넣는 코드(글은 위에서 T로 바꿔 넣음)
            win.webContents.executeJavaScript(`(() => { if (document.getElementById('__aihub_ok')) return;
              const d = document.createElement('div'); d.id = '__aihub_ok'; d.textContent = ${JSON.stringify(okText)};
              Object.assign(d.style, { position: 'fixed', left: '0', right: '0', top: '0', zIndex: '2147483647', background: '#1b7f4b', color: '#fff',
                font: '600 13px/1.5 system-ui, sans-serif', padding: '10px 14px', boxShadow: '0 2px 8px rgba(0,0,0,.3)' });
              document.documentElement.appendChild(d); })()`, true).catch(() => {});
            // i18n-on
          } else setTimeout(() => finish(true), 800); // 화면이 넘어가는 걸 잠깐 보여 주고 닫기
        }
      } catch { /* 창이 닫히는 중 */ }
      finally { checking = false; }
    }, 1000);

    win.on('closed', async () => {
      // 사용자가 그냥 닫았어도, 쿠키가 있으면 로그인된 것으로 본다
      let ok = false;
      try {
        ok = svc ? await svc.loggedIn(ses, svc.loginCheckUrl || 'https://gemini.google.com/app').catch(() => false)
          : kind === 'console'
          ? (await ses.fetch('https://platform.claude.com/api/organizations', { credentials: 'include', signal: AbortSignal.timeout(8000) })).ok
          : (await ses.cookies.get({ url: 'https://claude.ai', name: 'sessionKey' })).length > 0;
      } catch {}
      finish(ok);
    });

    // loginUrl이 함수면 칸마다 다른 주소(OpenClaw — 칸에 적은 게이트웨이 주소)
    const startUrl = svc ? (typeof svc.loginUrl === 'function' ? svc.loginUrl(account) : svc.loginUrl) : kind === 'console' ? CONSOLE_LOGIN_URL : LOGIN_URL;

    // 로그인 중 새 창(구글 등)은 같은 저장소를 쓰는 작은 창으로 연다
    //   https 주소만 연다(그 밖은 막음). 그렇게 열린 창이 또 여는 창에도 같은 규칙 — 12-12 제미나이 검수 5번
    //   (빈 창 about:blank으로 먼저 열고 주소를 옮기는 로그인 흐름이 있어 그것은 둠)
    const openRule = ({ url }) => (/^(https:\/\/|about:blank$|$)/i.test(String(url || ''))
      ? { action: 'allow', overrideBrowserWindowOptions: { parent: win, autoHideMenuBar: true, webPreferences: { partition: account.partition, sandbox: true, contextIsolation: true } } }
      : { action: 'deny' });
    /**
     * 로그인 안내 띠(창 아래) — 서비스마다 막히기 쉬운 곳과 대신할 길을 처음부터 보여 줌.
     *   → 띠는 늘 작게 아래에(× 로 숨김). 구글 등이 '안전하지 않은 브라우저'로 막으면 띠가 눈에 띄게 바뀌고 '처음부터' 단추가 생김.
     *   글자만 넣음(textContent). 팝업 창(구글 로그인 작은 창)이 막히면 그 창에도 띠를 띄우고 '닫고 이메일로' 단추로 닫게 함.
     */
    let switched = account.ua === 'firefox';   // 다른 방법(파이어폭스 이름)으로 바꿨는지 — 한 번만
    let retried = false;                       // 다른 방법으로도 막혔을 때 처음 화면부터 자동으로 다시 연 적이 있는지 — 한 번만
    const tipKey = svc ? account.service : kind === 'console' ? 'console' : 'claude';
    const tip = LOGIN_TIPS[tipKey] || LOGIN_TIPS.claude;
    const blockedText = `${T(tip.blocked)} ${T(LOGIN_TIPS_COMMON)}`;   // 표는 K(열쇠)라 여기서 지금 언어로
    let tipHidden = false;   // 사용자가 × 를 눌렀으면 이 창에서는 다시 띄우지 않음(막힘 안내는 그래도 띄움)
    /** 띠 넣기 — mode: 'tip'(평소) · 'blocked'(막힘, 큰 창) · 'popup'(막힘, 작은 창) */
    const btnStart = T('처음부터'), btnPopup = T('닫고 이메일로');
    // i18n-off — 아래는 로그인 화면에 넣는 코드(단추 글은 바로 위에서 T로 바꿔 넣음)
    const showBar = (wc, mode) => wc.executeJavaScript(`(() => {
      const mode = ${JSON.stringify(mode)};
      const old = document.getElementById('__aihub_hint');
      if (old && old.dataset.mode === mode) return;
      if (old) old.remove();
      const d = document.createElement('div'); d.id = '__aihub_hint'; d.dataset.mode = mode;
      const t = document.createElement('span'); t.textContent = ${JSON.stringify(T(tip.tip) + (process.platform === 'darwin' ? ` ${T(LOGIN_TIP_MAC_PASSKEY)}` : ''))};
      if (mode !== 'tip') t.textContent = ${JSON.stringify(blockedText)};
      t.style.flex = '1 1 auto';
      const warn = mode !== 'tip';
      Object.assign(d.style, { position: 'fixed', left: '0', right: '0', bottom: '0', zIndex: '2147483647', display: 'flex', gap: '10px', alignItems: 'center',
        background: warn ? '#7a3e00' : 'rgba(29,53,87,.94)', color: '#fff', font: (warn ? '600 ' : '') + '12.5px/1.5 system-ui, sans-serif', padding: warn ? '10px 14px' : '7px 12px',
        boxShadow: '0 -2px 8px rgba(0,0,0,.25)' });
      const btn = (text, fn, primary) => { const b = document.createElement('button'); b.textContent = text; b.onclick = fn;
        Object.assign(b.style, { flex: '0 0 auto', border: '0', borderRadius: '6px', padding: '5px 10px', cursor: 'pointer',
          background: primary ? '#fff' : 'transparent', color: primary ? '#1d3557' : '#fff', font: '600 12px system-ui, sans-serif' }); return b; };
      d.append(t);
      if (mode === 'blocked') d.append(btn(${JSON.stringify(btnStart)}, () => { location.href = ${JSON.stringify('__START__')}; }, true));
      if (mode === 'popup') d.append(btn(${JSON.stringify(btnPopup)}, () => window.close(), true));
      if (mode === 'tip') d.append(btn('×', () => { d.remove(); window.__aihubTipHidden = true; console.log('__aihub_tip_hidden'); }, false));
      document.documentElement.appendChild(d);
    })()`.replace('__START__', startUrl), true).catch(() => {});
    // i18n-on
    // 화면 글에 '막힘'이 보이면 막힘 띠, 아니면 (큰 창이고 숨기지 않았으면) 평소 띠
    const checkHint = async (wc, isMain) => {
      if (done || wc.isDestroyed()) return;
      const r = await wc.executeJavaScript('({ t: document.body ? document.body.innerText.slice(0, 3000) : "", h: !!window.__aihubTipHidden })', true).catch(() => ({ t: '', h: false }));
      if (r.h) tipHidden = true;
      if (BLOCKED_RE.test(r.t)) {
        console.log(`[로그인] ${svc ? svc.label : kind} — 로그인이 막힘(${isMain ? '창' : '작은 창'}, ${account.ua === 'firefox' ? '다른 방법' : '기본'}) → 안내`);
        if (!isMain) onPopupBlocked();
        if (isMain && account.ua !== 'firefox') return;   // 큰 창은 먼저 다른 방법으로 다시 열어 봄(watchBlock) — 그래도 막히면 안내
        // 다른 방법으로도 막히면 처음 화면부터 한 번 저절로 다시 엶(12-15 17:48 맥 제미나이: 처음엔 막히고, 메뉴로 다시 여니
        //   보안문자를 거쳐 로그인됨). 같은 방법의 두 번째 시도라 구글이 받아 줄지는 그때그때 다름 → 한 번만, 그래도 막히면 안내 띠
        if (isMain && !retried) {
          retried = true;
          console.log(`[로그인] ${svc ? svc.label : kind} — 다른 방법으로도 막혀 처음 화면부터 한 번 다시 엶`);
          setTimeout(() => { if (!done && !win.isDestroyed()) win.loadURL(startUrl).catch(() => {}); }, 1200);
          return;
        }
        showBar(wc, isMain ? 'blocked' : 'popup');
      } else if (isMain && !tipHidden) showBar(wc, 'tip');
    };
    const guard = (wc, isMain) => {
      wc.setWindowOpenHandler(openRule);
      if (account.ua === 'firefox' && !svc) wc.setUserAgent(UA_FIREFOX);   // Claude 칸만 창 전체 — 다른 서비스는 구글 주소에만(services/browser-ua.js applyUa)
      wc.on('did-create-window', (child) => { if (child && !child.isDestroyed()) guard(child.webContents, false); });
      wc.on('did-finish-load', () => setTimeout(() => checkHint(wc, isMain), 700));
      wc.on('did-navigate-in-page', () => setTimeout(() => checkHint(wc, isMain), 700));
      // 띠의 × — 화면이 넘어가도 이 창에서는 다시 띄우지 않게(Electron 새·옛 이벤트 모양 둘 다)
      if (isMain) wc.on('console-message', (e, _lv, msg) => { if ((e?.message ?? msg) === '__aihub_tip_hidden') tipHidden = true; });
    };
    guard(win.webContents, true);
    /** 작은 창(구글 로그인 팝업)이 막혔을 때 — 아직 기본 길이면 저장소 전체를 다른 방법으로 바꿔 다음 시도부터 그 이름으로 */
    const onPopupBlocked = () => {
      if (switched || done) return;
      switched = true;
      account.ua = 'firefox'; deps.saveUa?.(account.id, 'firefox');
      applyUa(ses, account);
      console.log(`[로그인] ${svc ? svc.label : kind} — 작은 창이 막혀 다음 시도부터 다른 방법(파이어폭스 이름)`);
    };

    // ① 길이 막혔는지 봄: 로그인 화면(구글·오픈AI)에 '안전하지 않은 브라우저' 글이 뜨면 ② 길(파이어폭스 이름)로 다시 엶 — 한 번만
    const watchBlock = async () => {
      if (switched || done || win.isDestroyed()) return;
      const text = await win.webContents.executeJavaScript('document.body ? document.body.innerText.slice(0, 3000) : ""', true).catch(() => '');
      if (!BLOCKED_RE.test(text) || switched) return;
      switched = true;
      account.ua = 'firefox'; deps.saveUa?.(account.id, 'firefox');
      applyUa(ses, account);   // 이름 + 크로미엄 표시 지우기(services/browser-ua.js)
      if (!svc) win.webContents.setUserAgent(UA_FIREFOX);
      console.log(`[로그인] ${svc ? svc.label : kind} — 앱 안 로그인이 막혀 다른 방법(파이어폭스 이름)으로 다시`);
      win.setTitle(T('{0} · 다른 방법으로 다시 열었어요', [win.getTitle()]));
      win.loadURL(startUrl).catch(() => {});
    };
    win.webContents.on('did-finish-load', () => setTimeout(watchBlock, 600));
    win.webContents.on('did-navigate-in-page', () => setTimeout(watchBlock, 600));
    if (account.ua === 'firefox' && !svc) win.webContents.setUserAgent(UA_FIREFOX);

    win.loadURL(startUrl).catch(() => {});   // 인터넷 끊김이면 창이 오류 화면을 보임
  });
}

/** 다시 로그인하기 전에 그 계정 저장소를 비운다(다른 계정으로 바꾸고 싶을 때도 이것). */
async function clearAccountSession(session, partition) {
  const ses = session.fromPartition(partition);
  await ses.clearStorageData();
}

module.exports = { openLoginWindow, clearAccountSession };
