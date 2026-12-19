'use strict';
/**
 * src/services.js — Claude 말고 다른 AI 서비스(Gemini · ChatGPT · Higgsfield · Antigravity · OpenClaw)의 사용량 읽기: 입구.
 *
 * 이 파일은 얇은 입구다 — 본문은 src/services/ 아래에 서비스별 · 맡은 일별로 나뉘어 있고, 여기서는 예전 이름을 그대로 다시 내보낸다.
 *   (12-16 정리: 1,627줄 한 파일 → 아래 표. 이름 · 동작은 그대로)
 *
 * 누가 부르나: main.js(setHiggsDir) · src/main/ipc/accounts.js · ipc/agy.js · ipc/logs-env.js · src/main/session-url.js · src/store.js · src/poller.js
 *   · src/login-window.js · src/env-check.js(ipc/logs-env.js가 넘김) · 시험 test/*.test.js
 *   — 모두 `require('./src/services')` 또는 `require('../src/services')`. 새 코드도 이 입구로 부른다.
 * 조심할 것: 이름을 빼거나 바꾸지 않는다(시험 · main이 이 이름에 기댐). 새 이름을 내보내면 여기에도 한 줄.
 *
 * ▣ src/services/ 의 짜임(아래가 위에 기댐 — 순환 없음)
 *   browser-ua.js        브라우저 이름(파이어폭스 이름 · 구글 주소에만) · OpenClaw 칸 미리 넣기 · 막힘 글
 *   hidden-page.js       숨은 창에 화면을 띄워 글 읽기(한 번에 둘까지) · 로그인 오류 꼴
 *   cli-env.js           명령줄 도구를 돌릴 환경(사용자 PATH · 흔한 설치 폴더 · 명령 자리 · 못 돌린 까닭)
 *   gemini.js · chatgpt.js · antigravity.js       서비스마다 해석(순수) + 가져오기
 *   higgsfield-parse.js  Higgsfield 화면 글 해석(순수)
 *   higgsfield-gens.js   Higgsfield 생성물의 읽어 둔 것(메모리 · 파일) · 세션 줄
 *   higgsfield.js        Higgsfield 화면 읽기(구독 · 사용 내역 · 생성물)
 *   openclaw-parse.js    OpenClaw 해석(순수 — 키 ↔ 주소 · JSON · 게이트웨이 주소)
 *   openclaw.js          OpenClaw 읽기(명령 → 웹 화면)
 *   table.js             서비스 표(SERVICES · SVC_API · SERVICE_IDS · serviceOf)
 */
const ua = require('./services/browser-ua');
const hidden = require('./services/hidden-page');
const cli = require('./services/cli-env');
const gemini = require('./services/gemini');
const chatgpt = require('./services/chatgpt');
const agy = require('./services/antigravity');
const higgsParse = require('./services/higgsfield-parse');
const higgsGens = require('./services/higgsfield-gens');
const higgs = require('./services/higgsfield');
const ocParse = require('./services/openclaw-parse');
const oc = require('./services/openclaw');
const table = require('./services/table');

// 밖(main · store · poller · 시험)에서 부르는 이름만 내보냄. 한 서비스 안에서만 쓰는 것은 그 파일에서 바로 require
module.exports = {
  pathBetweenMarks: cli.pathBetweenMarks, pathFromRegText: cli.pathFromRegText, cliWhy: cli.cliWhy, commonBinDirs: cli.commonBinDirs,
  cliEnv: cli.cliEnv, userPath: cli.userPath, findCli: cli.findCli, localGatewayUp: oc.localGatewayUp,
  higgsKindOf: higgsParse.higgsKindOf, refreshHiggsGens: higgs.refreshHiggsGens,
  higgsView: higgsGens.higgsView, higgsMaking: higgsGens.higgsMaking, higgsPending: higgsGens.higgsPending, setHiggsDir: higgsGens.setHiggsDir,
  higgsSessionsOf: higgsGens.higgsSessionsOf, parseHiggsDetail: higgsParse.parseHiggsDetail, higgsDay: higgsParse.higgsDay,
  ocWhen: ocParse.ocWhen, ocPathKey: ocParse.ocPathKey, ocGroupOf: ocParse.ocGroupOf, splitGeminiRead: gemini.splitGeminiRead,
  ocKeyPath: ocParse.ocKeyPath, applyFocusSpoof: ua.applyFocusSpoof,
  parseHiggsfieldText: higgsParse.parseHiggsfieldText, parseHiggsfieldUsage: higgsParse.parseHiggsfieldUsage, higgsDate: higgsParse.higgsDate,
  parseOpenclawWeb: ocParse.parseOpenclawWeb, costInCli: ocParse.costInCli,
  normalizeGatewayUrl: ocParse.normalizeGatewayUrl,
  SVC_API: table.SVC_API, applyUa: ua.applyUa, UA_FIREFOX: ua.UA_FIREFOX, BLOCKED_RE: ua.BLOCKED_RE,
  agyCandidates: agy.agyCandidates, SERVICES: table.SERVICES, SERVICE_IDS: table.SERVICE_IDS, serviceOf: table.serviceOf,
  parseGeminiText: gemini.parseGeminiText, parseChatgptUsage: chatgpt.parseChatgptUsage,
  parseAntigravityText: agy.parseAntigravityText,
  resetOf: gemini.resetOf, readHiddenPage: hidden.readHiddenPage,
};
