'use strict';
/**
 * src/services/table.js — 서비스 표: 서비스마다 { label, short, loginUrl, loggedIn(ses, url, wc), fetch(deps, account), meters … }와
 *   서비스별 'API 사용량' 자리(SVC_API).
 *
 * 누가 부르나: src/login-window.js(로그인 창 — SERVICES · SVC_API) · src/poller.js(읽기 — serviceOf · SVC_API) · src/store.js(SERVICE_IDS)
 *   · src/main/ipc/accounts.js(serviceOf) — 모두 src/services.js 입구로.
 * 조심할 것: SERVICES의 열쇠 차례가 곧 SERVICE_IDS(설정 정리 · 화면의 서비스 고르기)의 차례다 — 넣는 차례를 지킨다.
 *   열쇠(id)는 renderer/app-menu.js SERVICE_CHOICES · src/mcp-tools.js의 서비스 id와 같아야 한다. 새 서비스는 세 곳 모두에.
 *   fetch는 Claude와 같은 모양을 돌려준다: { plan, planLabel, accountName, usage: { session, weekly }, raw } (gemini.js 머리 주석).
 */
const { T, K } = require('../../renderer/i18n');   // 화면 글 언어(한국어 · 영어) — renderer/i18n.js
const { readHiddenPage } = require('./hidden-page');
const { fetchGemini } = require('./gemini');
const { fetchChatgpt } = require('./chatgpt');
const { fetchAntigravity } = require('./antigravity');
const { fetchHiggsfield } = require('./higgsfield');
const { fetchOpenclaw } = require('./openclaw');
const { normalizeGatewayUrl } = require('./openclaw-parse');

/** 서비스의 'API 사용량' 읽기에 줄 읽개: 숨은 창에 화면을 띄워 js가 돌려주는 글을 기다림 */
const apiReader = (deps, account) => (url, js, ready, waitMs) => readHiddenPage(deps.BrowserWindow, account.partition, url, ready, waitMs, account, { readJs: js });
const API_USAGE = require('../api-usage');
/** 서비스별 API 사용량 자리(로그인 창·읽기) — Claude는 extras.js fetchConsole 이 따로 함 */
const SVC_API = {
  chatgpt: {
    label: K('OpenAI 플랫폼(API)'), loginUrl: 'https://platform.openai.com/login', loginCheckUrl: 'https://platform.openai.com/',
    loggedIn: async (_ses, url) => /^https:\/\/platform\.openai\.com\//.test(url) && !/platform\.openai\.com\/(login|auth)/.test(url),
    fetch: (deps, account) => API_USAGE.fetchOpenaiApi(apiReader(deps, account)),
  },
  gemini: {
    label: K('AI 스튜디오(API)'), loginUrl: 'https://aistudio.google.com/projects', loginCheckUrl: 'https://aistudio.google.com/',
    loggedIn: async (_ses, url) => /^https:\/\/aistudio\.google\.com\//.test(url),
    fetch: (deps, account) => API_USAGE.fetchGoogleApi(apiReader(deps, account)),
  },
};
/** 서비스 표 — id → { label, short, loginUrl, loggedIn, fetch, meters, noLogin?, loginTitle? }. Claude는 이름표만(읽기는 claude-api.js) */
const SERVICES = {
  claude: { label: 'Claude', short: 'C' },   // 로그인·읽기는 claude-api.js·login-window.js가 원래대로
  gemini: {
    label: 'Gemini', short: 'G',
    loginUrl: 'https://accounts.google.com/ServiceLogin?hl=ko&continue=https%3A%2F%2Fgemini.google.com%2Fapp',
    // 구글 로그인 쿠키가 생기고 제미나이 화면에 들어왔으면 끝
    loggedIn: async (ses, url) => url.startsWith('https://gemini.google.com') && (await ses.cookies.get({ url: 'https://gemini.google.com', name: '__Secure-1PSID' })).length > 0,
    fetch: fetchGemini,
    meters: { session: '현재 (5시간)', weekly: '주간 한도' },
  },
};
SERVICES.chatgpt = {
  label: 'ChatGPT', short: 'G',
  loginUrl: 'https://chatgpt.com/auth/login',
  loginCheckUrl: 'https://chatgpt.com/',
  // 로그인 쿠키(next-auth 세션 — 길면 .0·.1로 나뉨)가 생기고 로그인 화면을 벗어났으면 끝
  loggedIn: async (ses, url) => url.startsWith('https://chatgpt.com') && !/\/auth\//.test(url)
    && (await ses.cookies.get({ url: 'https://chatgpt.com' })).some((c) => c.name.startsWith('__Secure-next-auth.session-token')),
  fetch: fetchChatgpt,
  meters: { session: '5시간', weekly: '주간' },
};
SERVICES.higgsfield = {
  label: 'Higgsfield', short: 'H',
  loginUrl: 'https://higgsfield.ai/me/settings',   // 로그인 전이면 Higgsfield가 로그인 화면으로 보냄
  loginTitle: K('Higgsfield 로그인'),
  // 계정 설정 화면에 크레딧 글이 보이면 로그인 끝
  loggedIn: async (_ses, url, wc) => /higgsfield\.ai\/(?:[a-z]{2}\/)?me\/settings/.test(url || '') && !!wc
    && (await wc.executeJavaScript('document.body ? document.body.innerText : ""', true).catch(() => '')).match(/크레딧\s*남음|credits?\s+(?:left|remaining)|월간\s*크레딧/i) != null,
  fetch: fetchHiggsfield,
  meters: { session: '월간 크레딧', weekly: '주간' },
};
SERVICES.antigravity = {
  label: 'Antigravity', short: 'A',
  noLogin: true,   // 로그인 창 없음 — agy가 가진 로그인을 씀
  fetch: fetchAntigravity,
  meters: { session: 'Gemini · 5시간', weekly: 'Gemini · 주간' },
};
SERVICES.openclaw = {
  label: 'OpenClaw', short: 'O',
  loginTitle: K('OpenClaw 연결 — 화면의 \'이 브라우저 페어링\'을 누르고, 본체 터미널에서 openclaw pair 코드로 승인'),
  // 로그인 창 = 그 칸의 게이트웨이 웹 화면(페어링 화면). 주소는 칸마다(account.gatewayUrl)
  // 로그인 창 = 그 게이트웨이 웹 화면의 '사용량'(연결 전이면 그 화면이 페어링을 안내)
  loginUrl: (account) => (normalizeGatewayUrl(account?.gatewayUrl) ? `${normalizeGatewayUrl(account.gatewayUrl)}/usage` : 'about:blank'),
  // 사용량 화면의 비용 칸 셋에 숫자가 들어오면 연결된 것(메뉴 링크는 연결 전에도 보여 쓰지 않음 — 12-15). 창을 닫았을 때(wc 없음)는 읽어 보고 판단 → true
  loggedIn: async (_ses, _url, wc) => (wc
    ? (await wc.executeJavaScript('[...document.querySelectorAll(".cost-window__value")].filter((e) => /\\d/.test(e.textContent)).length', true).catch(() => 0)) >= 3
    : true),
  fetch: fetchOpenclaw,
};
/** 서비스 id 목록(표의 차례) — src/store.js가 계정의 service 값을 가릴 때 씀 */
const SERVICE_IDS = Object.keys(SERVICES);
/** 계정의 서비스 표 칸 — 모르는 값 · 없으면 Claude */
const serviceOf = (account) => SERVICES[account?.service] || SERVICES.claude;

module.exports = { SVC_API, SERVICES, SERVICE_IDS, serviceOf };
