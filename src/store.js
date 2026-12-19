'use strict';
/**
 * store.js — 계정 목록과 설정을 JSON 파일로 저장/읽기.
 *
 * 저장 자리: Electron의 userData 폴더 (윈도우: %APPDATA%\ClaudeUsage\)
 *   accounts.json : [{ id, name, partition, createdAt }]
 *     name: 사용자가 정한 칸 이름. null이면 계정 이름(claude.ai에서 읽은 것)을 그대로 보여 준다.
 *     planLabel: 사용자가 정한 요금제 꼬리표 글자(예: '맥스 5x'). null이면 자동.
 *   session-names.json : { 세션 id: 사용자가 정한 방 이름 }
 *   settings.json : { intervalSec, alwaysOnTop, openAtLogin, phoneSync, windowSize, sessionWindowHours, unreadKeepDays, … }
 *
 * ▣ 로그인 정보(쿠키)는 여기 없다. 계정마다 Electron의 'partition'(따로 떨어진 브라우저 저장소)에
 *   Chromium이 직접 보관한다(윈도우에서는 DPAPI로 암호화). 이 앱은 쿠키 값을 꺼내 쓰지 않는다.
 *
 * ▣ 쓰기는 '임시 파일에 쓰고 이름 바꾸기'로 해서, 쓰는 도중 꺼져도 파일이 반쪽이 되지 않게 한다.
 *
 * 누가 부르나: main.js(new Store) · src/main/status.js(recentSpansOf) · src/main/ipc/settings.js(DEFAULT_SETTINGS) · src/poller.js · src/services/chatgpt.js(sessionHoursOf) · 시험 guard · site-perms · trend · widget-box.
 * 조심할 것: 새 설정 키는 DEFAULT_SETTINGS · _normalize(정리) · 칸 서명(boardSigBase)까지(코드규칙 4절). 이 파일이 src/services.js를 맨 위에서 부르므로
 *   services 쪽은 store를 함수 안에서 늦게 부른다(순환 require를 피함).
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { SERVICE_IDS } = require('./services');
const WidgetBox = require('../renderer/widget-box');   // 위젯 가로·세로 값 다듬기(화면과 같은 규칙)

/** 추가 API '최근 사용량' 구간으로 고를 수 있는 값(분): 5·15·30분, 1~24시간(1시간 간격) */
const RECENT_SPANS = [5, 15, 30, ...Array.from({ length: 24 }, (_, i) => (i + 1) * 60)];
/** 세션 목록에 보일 시간으로 고를 수 있는 값(시간): 1·3·6·12시간, 1~5일 (4·5일은 12-15 12:04) */
const SESSION_HOURS = [1, 3, 6, 12, 24, 72, 96, 120];
/** 고를 수 있는 구간만 남긴 최근 사용량 줄(1~4줄) — 틀리면 null */
const cleanSpans = (v) => { const r = Array.isArray(v) ? v.map(Number).filter((m) => RECENT_SPANS.includes(m)).slice(0, 4) : []; return r.length ? r : null; };
/** 이 칸의 최근 사용량 구간들 — 칸 값이 없으면 기본값 */
const recentSpansOf = (settings, id) => cleanSpans(settings?.acctOpts?.[id]?.recentSpans) || cleanSpans(settings?.recentSpans) || [60];
/** 이 칸의 세션 보일 시간 — 칸 값이 없으면 기본값 */
const sessionHoursOf = (settings, id) => {
  const own = Number(settings?.acctOpts?.[id]?.sessionWindowHours);
  if (SESSION_HOURS.includes(own)) return own;
  const all = Number(settings?.sessionWindowHours);
  return SESSION_HOURS.includes(all) ? all : 24;
};

/** Higgsfield 동그라미의 기간(일) · '최근 사용량' 구간(분)으로 고를 수 있는 값 — renderer/cards.js HIGGS_DAYS · HIGGS_RECENT, renderer/higgs-calc.js와 같아야 함 */
const HIGGS_DAYS = [1, 2, 3, 7, 14, 30];
const HIGGS_RECENT = [3, 5, 10, 15, 30, 60, 180, 360, 720];
/** 고를 수 있는 구간만 남긴 Higgsfield 최근 사용량 줄(겹침을 빼고 짧은 것부터, 1~4줄) — 틀리거나 비면 null */
const cleanHiggsSpans = (v) => { const r = Array.isArray(v) ? [...new Set(v.map(Number).filter((m) => HIGGS_RECENT.includes(m)))].sort((a, b) => a - b).slice(0, 4) : []; return r.length ? r : null; };

/** 옛 기본 이름 — 'AI 허브' · '경일 AI 허브' · 'AI 사용량' 등(12-19 이름을 PitwAll로 바꿈). status.js · 설정 읽기가 씀 */
const OLD_APP_NAME = /^(경일\s*)?(AI\s*허브|AI\s*사용량|클로드\s*사용량)$/i;
const DEFAULT_SETTINGS = Object.freeze({
  intervalSec: 180,    // 몇 초마다 새로 읽을지 (30·60·120·180·300) — 0.6.0 기본 3분 (12-11 20:50). 쓰던 PC는 저장된 값 그대로
  alwaysOnTop: false,  // 창을 항상 위에
  openAtLogin: false,  // 윈도우 켤 때 같이 켜기
  phoneSync: true,     // 아이폰 위젯용 온라인 저장소로 보내기 (assets/cloud.json 이 있을 때만 실제로 보냄)
  windowSize: null,    // 사용자가 끌어서 정한 창 크기 {w,h}. null이면 내용 크기에 맞춤
  // 추가 API '최근 사용량' 줄마다 구간(분) — 1~4줄, 고를 수 있는 값은 RECENT_SPANS (12-15 01:24). 옛 apiRecentMinutes(콘솔 최근 N분)는 안 씀
  recentSpans: [60],
  // 칸마다 따로 정한 값(12-15 12:07)
  //   { '<계정id>': { recentSpans?: [분…], sessionWindowHours?: 시간 } } — 없는 값은 위의 기본값(설정 창)을 따름
  acctOpts: {},
  sessionWindowHours: 24, // (12-12 검수: 3시간 → 하루 — 새 설치만, 목록이 비어 보이지 않게) 세션 목록: 이 시간 안에 움직인 것은 멈춰 있어도 보임 (도는 중인 것은 늘 보임)
  unreadKeepDays: 3,     // (12-12 검수: 7일 → 3일 — 새 설치만, 오래된 '새 답변'이 쌓이지 않게) '새 답변' 기한(일): 답이 온 지 이만큼 지나도록 안 보면 새 답변 표시를 뗌. 0 = 기한 없음 (12-11 요청)
  // ── 0.6.0 (12-11 20:29 요청) ──
  look: 'glass',         // 테마 꼴: basic(기본) · glass(유리) — 기본은 유리(12-17. 그 전 기본은 basic)
                         //   옛 설명: basic(기본) · glass(유리) — windows · mac은 12-16에 뺌(저장돼 있으면 기본으로)
  mode: 'dark',          // 밝기: system(윈도우 설정 따라) · light · dark
  roomStack: 'h',        // 옆에 연 세션 칸을 쌓는 방향 — 'h' 옆으로(기본) / 'v' 아래로 (12-16 01:22)
  sideW: 0,              // 옆 칸(방)을 연 동안 허브(계정 목록) 너비 px — 나눔선을 끌어 바꾼 값. 0 = 기본(renderer/panes.js SIDE_W 320) (12-16 02:07)
  mono: false,           // 흑백(12-16 01:01): 사용률 · 강조를 색 대신 명암으로, 생성물 썸네일만 컬러
  apiProjects: {},       // 칸마다 API 사용량에 줄로 보일 프로젝트 { '<계정id>': ['프로젝트 id', …] } — 비면 전체 한 줄만 (12-13 13:54)
  alertOff: {},          // 안 받을 알림 종류 { 'reply'|'usage-info'|'usage-warn'|'limit'|'reset'|'login-lost'|'stale'|'stuck'|'idle-waste': true } (12-13 13:47)
  alertMuteAcc: {},      // 알림을 안 받을 계정 { '<계정id>': true }
  // Higgsfield 칸에서 뺀 것 { 글자열: true } — 기본은 모두 보임(12-15 22:51)
  // 모델마다 '만들 수 있는 횟수'를 셀 조건 { '<모델 이름>': { q: '720p', d: 8 } } — 없으면 대표 조건(영상 1080p·5초, 이미지 기본 화질). 12-15 22:48
  higgsModelCond: {},
  higgsHideModels: {},   //   (옛 칸 — 23:35 판까지. 읽을 때 higgsShowModels로 옮김)
  // 모델을 칸에 보일지 { '<모델 이름>': true 보임 | false 뺌 } — 없으면 기본: 종합 순위 위 8개(영상 · 이미지 따로)만 보임(12-15 23:34). 무료 생성 줄은 기본 보임
  higgsShowModels: {},
  higgsHideGens: {},     //   생성물 줄 id — 생성물 목록에서 뺌(되돌리기는 묶음 머리의 '되돌리기')
  higgsLinks: ['assets', 'cinema'],   // Higgsfield 칸 '바로가기'에 둘 것(차례대로): assets 에셋 · cinema 시네마 스튜디오 · super 슈퍼컴퓨터 · video/image 만들기 화면 · 'm:<video|image>:<모델 이름>' 그 모델의 만들기 화면. 기본 둘(12-16 00:19)
  higgsRenewDays: 3,     // Higgsfield '요금제 갱신 며칠 전' 알림 — 0(끔)·1·3·7일(12-15 21:44. 3일은 작업자가 고른 기본값)
  // Higgsfield 기간 · 구간의 '전체 기본'(12-16 10:55 시안 7 나) — 계정마다 따로 정한 값(acctOpts[id]의 같은 이름)이 없을 때 따르는 값.
  //   설정 › 서비스 › Higgsfield › 사용량 표시의 '전체 기본' 묶음에서 바꿈(Higgsfield 계정이 둘 이상일 때 보임). 읽는 차례: 계정 값 → 이 값 → 1일 · 15분
  higgsDays: 1,           // 동그라미 'N일 사용 · 생성'의 기간(일) — 1·2·3·7·14·30
  higgsRecentG: [15],     // '최근 사용량'의 생성 개수 줄 구간(분) — 1~4줄
  higgsRecentC: [15],     // '최근 사용량'의 사용 크레딧 줄 구간(분) — 1~4줄
  higgsLowCredits: 200,  // Higgsfield '크레딧 적음' 알림 기준 — 남은 크레딧이 이 값 이하(LOW_CREDITS 중 하나, 12-15 20:33)
  // 위젯 화면마다 뺄 계정 { '<계정id>': true } — 기본은 모두 보임(12-15 19:36). 새로 넣은 계정도 보임
  widgetHideList: {},    //   '사용량 목록' 화면(목록·작은 띠 위젯 포함)에서 뺌
  widgetHidePages: {},   //   '계정별 한도·세션' 화면에서 뺌
  widgetKeepHub: false,  // 창과 위젯 함께 보기 — 끔(기본): 위젯으로 바꾸면 창이 숨음 · 켬: 창은 그대로, 위젯만 켜고 끔(12-15 19:39)
  // 사이트 권한(12-16 05:30 시안 6 나): 마이크 · 카메라 · 화면 공유 · 위치를 사이트마다 처음 한 번 묻고 기억
  //   { '<호스트>': { mic|cam|screen|geo: true 허용 | false 거부 } } (src/site-perms.js). 비우면 다시 물음(설정 '사이트 권한 초기화')
  sitePerms: {},
  roomOnTop: {},         // 따로 연 계정 창마다 '항상 위' { '<계정id>': true|false } — 없으면 전체 설정(alwaysOnTop)을 따름(12-15 19:32)
  hideParts: {},         // 칸마다 뺀 항목 { '<계정id>:s5|wk|fb|bill|duet|api|sess': true } (12-13 11:36)
  meterStyle: 'ring',    // 한도 모양: ring 동그라미(기본, 12-13 11:31) · bar 막대(0.7.13까지의 모양)
  foldBlocks: {},        // 덩어리 접힘 { '<계정id>:duet|api|sess|ledger|hfree|hmake|hmakev|hmakei': true 접음 | false 폄 } — 칸마다 따로(12-13 17:03) — 기본: 듀엣·API 접힘, 세션 펼침(12-13 11:35)
  cardScale: 'auto',     // 칸 크기: 'auto'(창 폭에 맞춰 커지고 작아짐) 또는 0.6~2.0 고정 배율(12-12 03:36)
  perRow: 5,             // 한 줄에 칸 몇 개까지 (1~10, 기본 5) — → 21:07
  glassAlpha: 0.7,       // 유리 칸이 얼마나 덜 비치나 (0.2~1, 1 = 안 비침) — 12-11 21:06 최대치 올림
  lang: '',              // 화면 언어 'ko' · 'en'. 빈 글자 = 아직 안 정함(설치 때 고른 것 → 컴퓨터 언어 — src/main/lang.js)
  appName: '',           // 보일 이름. 빈 글자 = 'PitwAll'(메뉴바에 글자 로고). 옛 기본 이름은 읽을 때 비움(OLD_APP_NAME)
  onboarded: false,      // 처음 안내를 봤는지
  autoHideBar: true,     // 맨 윗줄을 마우스가 없으면 숨김 — 기본 켬(12-17. 그 전: 12-11 21:10)
  sessRows: 5,           // 칸마다 세션 줄을 몇 개까지 보일지 1~10, 그 뒤는 더보기 (12-11 21:31)
  sessStyle: 'box',      // 세션 목록 모양: box(상자) · plain(줄 — 0.6.0 앞 모양) (12-11 21:25)
  fitHeight: true,       // 창 높이를 내용에 딱 맞춤 (12-11 21:22)
  localSessions: true,   // 이 컴퓨터의 터미널 대화(Claude Code·Codex)를 세션 목록에 보탬 — 12-13 11:57
  floatClear: true,      // 칸만 띄우기일 때 마우스를 올려도 바탕을 숨김(윗줄만) — 12-13 11:28
  floatFrame: true,      // 기본 켬(12-17 — 그 전 기본은 끔). 마우스가 창 밖에 있으면 틀을 숨기고 칸만 떠 보이게 (12-11 21:22·21:23) — 바꾸면 창을 다시 만듦
  storeUrl: '',          // 고급: 내 저장소 주소 (빈 글자 = 기본 저장소)
  storeKey: '',          // 고급: 내 저장소 공개 키
  // ── 위젯 모드 (12-11) ──
  widgetListRows: 4,     // 목록 위젯 한 화면의 계정 줄 수: 기본 4(12-13 18:27) · 0 = 자동(화면 높이에 맞춤) · 1~12
  widgetListRowsV2: true, // 기본값을 4로 바꾼 표시 — 이 표시가 없는 옛 설정의 0(18:02 판의 기본값)은 4로 올림
  widgetStyle: 'list',   // 위젯 모양: list(목록) · strip(작은 띠) · focus(가장 급한 하나) · character(캐릭터 — 12-12). 옛 'tv'는 character+tv로
  widgetPos: null,       // 끌어 옮긴 위젯 자리 {x, y, ax:'l'|'r', ay:'t'|'b'} — (x,y)는 위젯 면의 붙은 모서리. null = 기본(오른쪽 아래)
  widgetMode: false,     // 위젯 모드로 끝냈으면 다음에 켤 때도 위젯으로 시작
  widgetUsed: false,     // 위젯으로 바꿔 본 적이 있음 — 다음에 켤 때 위젯 창을 미리 만들어 둠(그날 첫 전환이 1초쯤 늦던 것 — src/widget/switch.js warm, 12-17)
  // ── 위젯 알림 (12-12) ──
  widgetAlerts: true,    // 알림 켜기 — 끄면 위젯 화면·바탕 화면 알림 모두 안 냄
  // 위젯 화면 차례 (12-12 04:07) — 옛 widgetRotate·widgetCalendar를 흡수
  //   widgetScreens: 돌리기 차례 [{ id, on, sec }] (id = home 사용량 목록 · status 작업 현황 · calendar 달력, 앞으로 늘 화면도 여기에)
  //                  sec = 쪽마다 머무는 시간(12-13 — 목록이 여러 쪽이면 쪽마다 같은 시간, 기본 8초)
  //   widgetHome: 기본 화면(늘 켜짐) — 위젯을 켰을 때·Esc·차례를 바꿨을 때 여기서 시작
  //   (옛 widgetListSec '목록 묶음 간격'은 12-13에 없앰 — 쪽마다 sec로 하나로 합침)
  widgetScreens: null,   // null이면 fixScreens가 기본 차례(SCREEN_DEFAULT)로 채움 — 사용량 · 계정(한도+세션) · 달력 (작업 현황은 끔)
  widgetHome: 'home',
  //   widgetAlertSec: 알림·경고가 위젯 화면에 머무는 시간(초) — 아래에 남은 초가 돌고, 누르면 넘어감 (12-12 06:07)
  //   기본 30초(12-18 — 전에는 60초. 60초로 저장된 옛 설정은 한 번만 30초로 옮김: alertSec30)
  widgetAlertSec: 30,
  //   trendMin: 'N분 동안 늘어난 사용량' — 칸의 막대마다 +n%, API는 금액이 늘면 'API 쓰는 중' (0 = 끔) (12-12 06:20)
  trendMin: 60,
  widgetOpacity: 0,   // 위젯 투명도 0~0.7 (12-12 06:30)
  widgetScaleAuto: true, // 위젯 크기를 놓인 화면에 맞춰 자동으로(src/widget/place.js autoScale) — 크기 막대를 손으로 끌면 false (12-13 18:26)
  widgetScale: 1,     // 위젯 크기 0.4~1.8(목록·하나는 0.6 아래를 0.6으로 봄) — 모서리 손잡이로 끌어서 (12-12 07:17)
  // 위젯 가로·세로 따로(12-16 00:33) — 모양마다 { list|focus|strip: {w, h} px · character: {x, y} 배율 }
  //   가장자리 손잡이로 끌어서. 뜻·한계는 renderer/widget-box.js. {} = 모두 내용·그림 비율대로
  widgetBox: {},
  // 위젯 모드에서 띄울 것(12-16 05:30):
  //   'both' 위젯 + Higgsfield 창(기본 — Higgsfield 계정이 있을 때. 본체에서는 Higgsfield를 뺌)
  //   'widget' 위젯만(Higgsfield는 본체의 넘기는 화면 'higgs'로 지나감) · 'higgs' Higgsfield 창만(계정이 없으면 위젯을 띄움)
  //   옛 widgetHiggs(켬/끔, 12-16 00:27)는 읽을 때 이리로 옮김: false → 'widget'
  widgetShow: 'both',
  widgetHiggsPos: null,  // 끌어 옮긴 Higgsfield 창 자리(widgetPos와 같은 꼴) — null = 위젯 옆
  // Higgsfield 창 가로 · 세로(12-18) — 면 가장자리를 끌어서 { w, h } 줌 전 px, 정한 축만. {} = 내용에 맞춤
  widgetHiggsBox: {},
  // Higgsfield 창 혼자일 때 자리(Higgsfield 창만 · 위젯을 ✕로 닫음 — 12-18) — null = 화면 오른쪽 아래
  widgetHiggsSoloPos: null,
  hubOpacity: 0.2,    // 칸 투명도 0~0.7 — 모든 테마 하나로(옛 '유리 진하기' = 1 − 이것) (12-12 06:40·06:41, 위 줄 막대·설정 보기)
  calDefaultOff: false,   // 달력 기본 끔을 한 번 적용했는지(위 load)
  widgetHold: false,     // 이 화면 유지 — 넘겨 둔 화면에서 안 움직임(돌리기·30초 뒤 돌아가기 끔) — 12-12 03:55 · 12-18부터 단추는 화면마다 아래 진행 줄에
  // 위젯 · Higgsfield 창 항상 위(12-18) — 윗줄 핀 단추
  widgetOnTop: true,
  autoUpdateCheck: true, // 새 판 자동 확인(켤 때 · 6시간마다) — 받는 것은 사용자가 누를 때만(src/updater.js)
  widgetOsNotify: true,  // 바탕 화면 알림(임박·한도·리셋·로그인 풀림)
  widgetSound: false,    // 바탕 화면 알림 소리
  widgetSuggest: true,   // 제안 알림(오래 작업 중·지금 쓰면 이득·갱신 실패)
  widgetPin: '',         // 급한 계정 고정(계정 id). 빈 글자 = 규칙대로
  // ── 캐릭터 위젯 (12-12 총지휘) ──
  widgetChar: 'battery', // 캐릭터는 배터리 하나(12-16 — 텔레비전 · 젤리 · 모래시계는 뺌. 저장돼 있으면 배터리로)
  widgetCharSize: 'm',   // 캐릭터 크기 s 작게 320 · m 보통 420 · l 크게 520 (px, 그림 폭)
  widgetCharMini: false, // 접기(캐릭터만 모드) — 그림 0.6배, 화면엔 가장 급한 계정의 큰 % 하나
  // ── 돌아다니기·확대 (12-12 03:32 · 04:00) ──
  widgetRoam: true,      // 캐릭터가 홈 둘레(반지름 200px)를 가끔 아장아장 걷기·두리번·통통
  widgetRoamFreq: 'mid', // 얼마나 자주: low 가끔 · mid 보통 · high 자주
  // ── MCP 연결 (12-16 05:48) — src/mcp-host.js ──
  mcpOn: false,          // MCP 연결 켜기 — 끔(기본): 서버를 열지 않음. 켜면 127.0.0.1에서만 들음(이 컴퓨터 안의 AI 앱만)
  mcpTitles: true,       // 세션 제목 · Higgsfield 프롬프트를 MCP로 내보내기 — 끄면 제목 없이 상태 · 시각만
  mcpPort: 39517,        // 처음 고를 포트(쓰이는 중이면 다음 번호로 — 실제 포트는 설정 화면 · <저장 폴더>/mcp.json). 토큰은 설정이 아니라 mcp.json에
});

/** 위젯 화면 이름 — renderer/widget-channel.js 와 같게 */
// 위젯 화면(renderer/widget-channel.js CHANNEL_SCREENS 와 같게)
//   home 사용량(계정 목록) · account 계정별 한도+세션(한 쪽 = 계정 하나) · calendar 달력 · status 작업 현황(기본 끔)
//   higgs Higgsfield(12-16 05:30) — '위젯만'(widgetShow 'widget')이고 Higgsfield 계정이 있을 때만 지나감. 기본 화면으로는 못 고름
const SCREEN_IDS = ['home', 'account', 'calendar', 'status', 'higgs'];
/** 위젯 화면 기본 차례(함수라 부를 때마다 새 배열) — 사용량 · 계정 · 달력 · 작업 현황(기본 끔: 계정 화면과 겹침) · Higgsfield, 모두 12초. fixScreens가 설정이 비었거나 옛 기본 그대로일 때 씀 */
const SCREEN_DEFAULT = () => [
  { id: 'home', on: true, sec: 12 }, { id: 'account', on: true, sec: 12 },
  { id: 'calendar', on: true, sec: 12 }, { id: 'status', on: false, sec: 12 },   // 작업 현황은 계정 화면과 겹쳐 기본 끔
  { id: 'higgs', on: true, sec: 12 },
];
const SCREEN_SECS = [5, 8, 10, 12, 15, 20, 30, 60];
const ALERT_SECS = [10, 30, 60, 120, 300];   // 알림 머무는 시간 고르기

/**
 * 위젯 화면 차례 고르기 — 모르는 화면은 빼고, 빠진 화면은 뒤에 붙임, 기본 화면은 늘 켜짐.
 *   옛 설정(0.6.2까지)에서 옮김: widgetCalendar=false → 달력 끔, widgetRotate=false → 기본 화면 말고 다 끔(그 화면에 머묾)
 *   12-13(0.7.11): 옛 기본 차례(사용량·작업 현황·달력, 모두 20초)를 손대지 않았으면 새 기본 차례로 바꿈.
 *     손댄 차례면 그대로 두고, 새 화면(세션·한도)만 사용량 바로 뒤에 켜서 끼움.
 */
function fixScreens(s) {
  let list = Array.isArray(s.widgetScreens) ? s.widgetScreens : null;
  if (!list) {
    list = SCREEN_DEFAULT();
    if (s.widgetCalendar === false) list.find((x) => x.id === 'calendar').on = false;
    if (s.widgetRotate === false) for (const x of list) x.on = x.id === 'home';
  }
  if (!s.widgetScreensV2) {
    const old = JSON.stringify(list.map((x) => [x?.id, x?.on !== false, Number(x?.sec)]));
    const untouched = [JSON.stringify([['home', true, 20], ['status', true, 20], ['calendar', false, 20]]), JSON.stringify([['home', true, 20], ['status', true, 20], ['calendar', true, 20]])];
    if (untouched.includes(old)) list = SCREEN_DEFAULT();
    else if (!list.some((x) => x?.id === 'sessions' || x?.id === 'account')) {
      const i = Math.max(0, list.findIndex((x) => x?.id === 'home')) + 1;
      list = [...list.slice(0, i), { id: 'sessions', on: true, sec: 8 }, { id: 'limits', on: true, sec: 8 }, ...list.slice(i)];
    }
    s.widgetScreensV2 = true;
  }
  // 0.7.14: 계정별 세션(sessions)·계정별 한도(limits) → 계정(account) 한 화면으로. 0.7.11 기본(모두 8초)을 손대지 않았으면 새 기본(12초)
  if (!s.widgetScreensV3) {
    const v2def = JSON.stringify([['home', true, 8], ['sessions', true, 8], ['limits', true, 8], ['calendar', true, 8], ['status', false, 8]]);
    if (JSON.stringify(list.map((x) => [x?.id, x?.on !== false, Number(x?.sec)])) === v2def) list = SCREEN_DEFAULT();
    else {
      const out = [];
      for (const x of list) {
        if (!x) continue;
        if (x.id === 'sessions' || x.id === 'limits') {
          if (out.some((y) => y.id === 'account')) { const a = out.find((y) => y.id === 'account'); a.on = a.on || x.on !== false; continue; }
          out.push({ id: 'account', on: x.on !== false, sec: Number(x.sec) || 12 });
        } else out.push(x);
      }
      list = out;
    }
    if (s.widgetHome === 'sessions' || s.widgetHome === 'limits') s.widgetHome = 'account';
    s.widgetScreensV3 = true;
  }
  const seen = new Set(), out = [];
  for (const x of list) {
    if (!x || !SCREEN_IDS.includes(x.id) || seen.has(x.id)) continue;
    seen.add(x.id);
    const sec = Number(x.sec);
    out.push({ id: x.id, on: x.on !== false, sec: SCREEN_SECS.includes(sec) ? sec : 12 });
  }
  for (const d of SCREEN_DEFAULT()) if (!seen.has(d.id)) out.push(d);
  delete s.widgetListSec;
  s.widgetHome = SCREEN_IDS.includes(s.widgetHome) && s.widgetHome !== 'higgs' ? s.widgetHome : 'home';   // Higgsfield 화면은 계정이 없으면 빠지므로 기본 화면이 될 수 없음
  for (const x of out) if (x.id === s.widgetHome) x.on = true;
  s.widgetScreens = out;
  delete s.widgetRotate;
  delete s.widgetCalendar;
}

/** 위젯 모양 이름들 — renderer/widget-draw.js 의 WIDGET_STYLES 와 같게 */
const WIDGET_STYLES = ['list', 'strip', 'focus', 'character'];
const CHAR_IDS = ['battery'];
const LOW_CREDITS = [100, 200, 300, 500, 700, 1000, 1500];   // '크레딧 적음' 기준으로 고를 수 있는 값(설정 › 알림과 같게)   // src/characters.js 와 같게

/** 새로 설치한 PC의 기본값 — 폰·웹 보내기는 켜는 사람만 (다른 사람도 쓸 수 있게, 12-11) */
const FRESH_INSTALL = Object.freeze({ phoneSync: false });

/** 계정 목록 · 설정 · 방 이름 저장소 — 읽을 때 정리(_normalize)하고, 쓸 때는 임시 파일 → 이름 바꾸기 */
class Store {
  /** @param {string} dir 저장 폴더 (보통 app.getPath('userData')) */
  constructor(dir) {
    this.dir = dir;
    fs.mkdirSync(dir, { recursive: true });
    // 계정 목록: 배열이 아니거나 모양이 틀린 항목은 버림(파일이 깨졌을 때 켜지지도 않던 것을 막음 — 12-12 검수)
    const rawAccounts = this._read('accounts.json', []);
    this.accounts = (Array.isArray(rawAccounts) ? rawAccounts : [])
      .filter((a) => a && typeof a === 'object' && typeof a.id === 'string' && a.id && typeof a.partition === 'string' && a.partition.startsWith('persist:'));
    // settings.json이 아예 없으면 새로 설치한 PC → 폰·웹 보내기는 꺼 둔 채로 시작
    let savedSettings = this._read('settings.json', null);
    if (!savedSettings || typeof savedSettings !== 'object' || Array.isArray(savedSettings)) savedSettings = null;   // 모양이 틀리면 없는 것으로
    this.settings = { ...DEFAULT_SETTINGS, ...(savedSettings ? {} : FRESH_INSTALL), ...(savedSettings || {}) };
    // 0.5.x에서 넘어온 PC(설정 파일이 있음)는 이미 쓰던 사람 → 처음 안내를 띄우지 않음
    if (savedSettings && savedSettings.onboarded === undefined) this.settings.onboarded = true;
    // 12-17에 기본이 바뀐 것(배경 투명 켬 · 유리 테마 · 메뉴바 자동 숨김 켬): 이미 쓰던 PC의 설정 파일에 그 값이 없으면 옛 기본으로 둠 — 판올림만으로 모양이 바뀌지 않게
    if (savedSettings && savedSettings.floatFrame === undefined) this.settings.floatFrame = false;
    if (savedSettings && savedSettings.look === undefined) this.settings.look = 'basic';
    if (savedSettings && savedSettings.autoHideBar === undefined) this.settings.autoHideBar = false;
    /** 설정 파일이 없던 새 설치인가 — main이 처음 한 번 모니터 크기에 맞는 칸 크기를 고를 때 봄(src/main/first-defaults.js) */
    this.fresh = !savedSettings;
    // 0.6.2까지의 화면 돌리기·달력 설정 → 위젯 화면 차례(widgetScreens)로 옮김 (12-12 04:07)
    if (savedSettings && !Array.isArray(savedSettings.widgetScreens)) delete this.settings.widgetScreens;
    // 0.6.6: 달력은 기본 끔(12-12 06:06) — 0.6.3~0.6.5가 기본으로 켜 둔 달력을 한 번만 끔(그 뒤 사용자가 켜면 그대로).
    //   옛 차례(세션 화면이 없는 것)에만 — 0.7.11 새 기본 차례는 달력을 켬(12-13 04:10)
    if (!this.settings.calDefaultOff) {
      const list = Array.isArray(this.settings.widgetScreens) ? this.settings.widgetScreens : null;
      const cal = list && !list.some((x) => ['sessions', 'limits', 'account'].includes(x?.id)) ? list.find((x) => x?.id === 'calendar') : null;
      if (cal && this.settings.widgetHome !== 'calendar') cal.on = false;
      this.settings.calDefaultOff = true;
    }
    fixScreens(this.settings);
    // 세션(방) 이름을 사용자가 정한 것: { 세션 id: 이름 } — 12-11
    { const sn = this._read('session-names.json', {}); this.sessionNames = {};
      if (sn && typeof sn === 'object' && !Array.isArray(sn)) for (const [k, v] of Object.entries(sn)) if (typeof v === 'string' && v) this.sessionNames[k] = v; }
    // 0.1판은 '계정 1' 같은 이름을 자동으로 붙였다 → 0.2부터는 계정 이름이 기본이므로 비운다
    let migrated = false;
    for (const a of this.accounts) {
      if (a.name != null && typeof a.name !== 'string') { a.name = null; migrated = true; }               // 글자가 아닌 이름·라벨은 버림
      if (a.planLabel != null && typeof a.planLabel !== 'string') { a.planLabel = null; migrated = true; }
      if (typeof a.name === 'string' && /^계정 \d+$/.test(a.name)) { a.name = null; migrated = true; }
      // 12-11 13:45: 직접 정해 둔 '프로 5x' 꼴 꼬리표도 '맥스 5x'로 (배수가 붙은 '프로'만)
      if (typeof a.planLabel === 'string' && /^프로\s*\d+x$/i.test(a.planLabel)) { a.planLabel = a.planLabel.replace(/^프로/, '맥스'); migrated = true; }
    }
    if (migrated) this._write('accounts.json', this.accounts);
    // 읽은 설정을 한 번 다듬음 — 옛 판이 남긴 범위 밖 값(예: 칸 크기 60%)·손으로 고친 틀린 값이 그대로 쓰이지 않게(12-12 검수)
    //   새로 설치한 PC는 파일을 만들지 않음(다음에 켤 때도 '새 설치'로 알아보게)
    this._normalize();
    if (savedSettings) this._write('settings.json', this.settings);
  }

  _read(name, fallback) {
    try {
      return JSON.parse(fs.readFileSync(path.join(this.dir, name), 'utf8'));
    } catch {
      return fallback; // 처음 켤 때나 파일이 깨졌을 때
    }
  }

  /**
   * 쓰기 — 임시 파일에 쓰고 이름 바꾸기. 실패해도 앱은 계속(메모리의 값은 살아 있고 다음 쓰기 때 다시 시도).
   *   윈도우에서는 백신·동기화 프로그램이 파일을 잠깐 잡고 있으면 이름 바꾸기가 EPERM·EBUSY로 실패할 수 있음
   *   → 한 번 더 해 보고, 그래도 안 되면 바로 덮어씀. 예전엔 여기서 던진 오류가 위젯 전환·설정 바꾸기를 끊었음(12-12 검수)
   */
  _write(name, data) {
    const file = path.join(this.dir, name);
    const tmp = `${file}.tmp`;
    const text = JSON.stringify(data, null, 2);
    try {
      fs.writeFileSync(tmp, text, 'utf8');
      try { fs.renameSync(tmp, file); }
      catch { try { fs.renameSync(tmp, file); } catch { fs.writeFileSync(file, text, 'utf8'); try { fs.unlinkSync(tmp); } catch {} } }
      return true;
    } catch (e) {
      console.warn(`[저장] ${name} 쓰기 실패: ${e.code || e.message}`);
      return false;
    }
  }

  // ── 계정 ────────────────────────────────────────────

  /** 새 계정 칸을 만든다. partition 이름은 다시 바꾸지 않는다(바꾸면 로그인이 사라짐). */
  addAccount(service = 'claude', extra = {}) {
    const id = crypto.randomUUID().slice(0, 8);
    const account = { id, name: null, partition: `persist:acct-${id}`, createdAt: Date.now() };
    // 서비스(12-12 22:46): claude 말고는 적어 둠 — 옛 계정에는 이 칸이 없고 그것은 claude
    if (service && service !== 'claude' && SERVICE_IDS.includes(service)) account.service = service;
    // OpenClaw(12-14): 게이트웨이 주소 — 다른 컴퓨터에서 웹 화면으로 읽을 때만 씀(본체는 비워도 됨)
    if (account.service === 'openclaw' && extra.gatewayUrl) account.gatewayUrl = String(extra.gatewayUrl).slice(0, 300);
    this.accounts.push(account);
    this._write('accounts.json', this.accounts);
    return account;
  }

  /** 칸 이름 바꾸기 — 빈 이름이면 계정 이름으로 되돌림(24자까지) */
  renameAccount(id, name) {
    const a = this.accounts.find(x => x.id === id);
    if (!a) return;
    // 빈 이름 = 계정 이름으로 되돌리기
    a.name = String(name || '').trim().slice(0, 24) || null;
    this._write('accounts.json', this.accounts);
  }

  /** 세션(방) 이름 정하기. 빈 글자면 지워서 원래 제목으로 */
  setSessionName(sessionId, name) {
    if (!sessionId) return;
    const v = String(name || '').trim().slice(0, 40);
    if (v) this.sessionNames[sessionId] = v; else delete this.sessionNames[sessionId];
    this._write('session-names.json', this.sessionNames);
  }

  /** 요금제 꼬리표 글자. 빈 글자면 null(= claude.ai 등급에서 자동으로) */
  setPlanLabel(id, label) {
    const a = this.accounts.find(x => x.id === id);
    if (!a) return;
    a.planLabel = String(label || '').trim().slice(0, 12) || null;
    this._write('accounts.json', this.accounts);
  }

  /** 로그인 길(12-12 23:20) — 'firefox'면 ② 길(파이어폭스 이름), null이면 기본 */
  setUa(id, ua) {
    const a = this.accounts.find(x => x.id === id);
    if (!a) return;
    if (ua === 'firefox') a.ua = 'firefox'; else delete a.ua;
    this._write('accounts.json', this.accounts);
  }

  /**
   * 칸의 서비스 바꾸기 (12-14 21:38)
   *   - 저장 방식은 addAccount와 같다: claude는 칸을 비워 두고, 그 밖의 서비스만 적는다.
   *   - partition(로그인 저장소)은 그대로 둔다 — 서비스마다 사이트가 달라 쿠키가 섞이지 않고, 되돌리면 예전 로그인이 살아 있다.
   *   - 로그인 길(ua)과 '읽힌 적 있음' 표시는 앞 서비스의 것이라 지운다.
   * @returns {boolean} 실제로 바뀌었으면 true
   */
  setService(id, service) {
    const a = this.accounts.find(x => x.id === id);
    const next = SERVICE_IDS.includes(service) ? service : null;
    if (!a || !next || (a.service || 'claude') === next) return false;
    if (next === 'claude') delete a.service; else a.service = next;
    delete a.ua;
    delete a.everOk;
    this._write('accounts.json', this.accounts);
    return true;
  }

  /** OpenClaw 칸의 게이트웨이 주소 바꾸기(빈 글자면 지움 — 본체에서 명령으로만 읽음) */
  setGatewayUrl(id, url) {
    const a = this.accounts.find(x => x.id === id);
    if (!a) return;
    const v = String(url || '').trim().slice(0, 300);
    if (v) a.gatewayUrl = v; else delete a.gatewayUrl;
    this._write('accounts.json', this.accounts);
  }

  /**
   * 이 칸이 이 컴퓨터에서 한 번이라도 읽혔다는 표시(12-14).
   *   표시가 없는 칸 = 아직 한 번도 로그인하지 않은 빈 칸 → '로그인'을 누르면 서비스부터 고르게 한다(renderer/app-menu.js openServiceMenu).
   */
  markEverOk(id) {
    const a = this.accounts.find(x => x.id === id);
    if (!a || a.everOk) return;
    a.everOk = true;
    this._write('accounts.json', this.accounts);
  }

  /** 계정 칸 숨기기·다시 보이기 (12-11 21:07) */
  setHidden(id, hidden) {
    const a = this.accounts.find(x => x.id === id);
    if (!a) return;
    if (hidden) a.hidden = true; else delete a.hidden;
    this._write('accounts.json', this.accounts);
  }

  /** 정한 방 이름을 모두 지움(원래 제목으로). 지운 개수를 돌려줌 */
  resetAllSessionNames() {
    const n = Object.keys(this.sessionNames).length;
    this.sessionNames = {};
    this._write('session-names.json', this.sessionNames);
    return n;
  }

  /** 끌어서 바꾼 순서 그대로 저장 (모르는 id는 무시, 빠진 계정은 뒤에 붙임) */
  setOrder(ids) {
    const byId = new Map(this.accounts.map(a => [a.id, a]));
    const next = [];
    for (const id of ids || []) if (byId.has(id)) { next.push(byId.get(id)); byId.delete(id); }
    this.accounts = next.concat([...byId.values()]);
    this._write('accounts.json', this.accounts);
  }

  /** 순서 바꾸기: delta = -1(왼쪽) / +1(오른쪽) */
  moveAccount(id, delta) {
    const i = this.accounts.findIndex(x => x.id === id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= this.accounts.length) return;
    [this.accounts[i], this.accounts[j]] = [this.accounts[j], this.accounts[i]];
    this._write('accounts.json', this.accounts);
  }

  /** 계정 칸 지우기(목록에서만 — 저장소 지우기는 main이 따로) */
  removeAccount(id) {
    this.accounts = this.accounts.filter(x => x.id !== id);
    this._write('accounts.json', this.accounts);
  }

  // ── 설정 ────────────────────────────────────────────

  /** 설정 바꾸기 — DEFAULT_SETTINGS에 있는 키만 받고, 정리(_normalize)한 뒤 파일에 씀 */
  setSettings(patch) {
    const allowed = Object.keys(DEFAULT_SETTINGS);
    for (const k of Object.keys(patch || {})) {
      if (allowed.includes(k)) this.settings[k] = patch[k];
    }
    this._normalize();
    this._write('settings.json', this.settings);
    return this.settings;
  }

  /** 설정 값을 허용 범위로 다듬음(모르는 값·범위 밖 값 → 기본값). 읽을 때와 바꿀 때 모두 거침 */
  _normalize() {
    // 숫자로 읽기: 숫자이거나 숫자 글자일 때만 — null·''·false·[]가 0으로 바뀌어 '끔'·'60%' 같은 값이 되지 않게(제미나이 검수 10번)
    for (const k of ['intervalSec', 'sessionWindowHours', 'unreadKeepDays', 'perRow', 'sessRows',
      'widgetOpacity', 'hubOpacity', 'glassAlpha', 'widgetScale', 'trendMin', 'widgetAlertSec']) {
      const v = this.settings[k];
      const ok = (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)));
      if (!ok) this.settings[k] = DEFAULT_SETTINGS[k];
    }
    for (const k of ['storeUrl', 'storeKey', 'widgetPin']) if (typeof this.settings[k] !== 'string') this.settings[k] = '';
    const iv = Number(this.settings.intervalSec);
    this.settings.intervalSec = [30, 60, 120, 180, 300].includes(iv) ? iv : 180;
    { // 최근 사용량 줄: 고를 수 있는 값만, 1~4줄(비거나 모양이 틀리면 기본 1줄 1시간)
      this.settings.recentSpans = cleanSpans(this.settings.recentSpans) || [...DEFAULT_SETTINGS.recentSpans];
      delete this.settings.apiRecentMinutes;
    }
    const wh = Number(this.settings.sessionWindowHours);
    this.settings.sessionWindowHours = SESSION_HOURS.includes(wh) ? wh : DEFAULT_SETTINGS.sessionWindowHours;   // 4·5일은 12-15 12:04
    { // 칸마다 값: 고를 수 있는 것만, 빈 칸은 지움
      const src = this.settings.acctOpts && typeof this.settings.acctOpts === 'object' ? this.settings.acctOpts : {};
      const out = {};
      for (const [id, o] of Object.entries(src)) {
        if (!o || typeof o !== 'object') continue;
        const v = {};
        const rs = cleanSpans(o.recentSpans); if (rs) v.recentSpans = rs;
        const h = Number(o.sessionWindowHours); if (SESSION_HOURS.includes(h)) v.sessionWindowHours = h;
        if (o.autoOff === true) v.autoOff = true;   // 이 칸은 자동 새로고침 끔(12-15 23:01) — 켤 때 한 번과 손으로 누를 때만 읽음
        // Higgsfield(12-15 23:55): 동그라미의 기간(일 — 없으면 1일) · '최근 사용량'의 구간(분 — 없으면 60분)
        //   12-16 10:55부터 전체 기본(settings.higgsDays · higgsRecentG · higgsRecentC)이 생겨, 계정 값은 기본과 같은 1일 · 15분 한 줄도 그대로 둠
        //   (전체 기본이 7일일 때 이 계정만 1일로 둘 수 있어야 함 — 전에는 1일이면 지웠음)
        if (HIGGS_DAYS.includes(Number(o.higgsDays))) v.higgsDays = Number(o.higgsDays);
        // '최근 사용량' 줄의 구간(분): 생성 개수 줄(higgsRecentG) · 사용 크레딧 줄(higgsRecentC) 따로, 넷까지. 없으면 15분 한 줄씩(12-15 23:57)
        for (const key of ['higgsRecentG', 'higgsRecentC']) { const hr = cleanHiggsSpans(o[key]); if (hr) v[key] = hr; }
        // 칸 너비(격자 칸 수 1~3). 없으면 기본 — Higgsfield 2칸 · 나머지 1칸(12-17)
        if ([1, 2, 3].includes(Number(o.span))) v.span = Number(o.span);
        if (o.sessBelow === true) v.sessBelow = true;   // Higgsfield 넓은 칸(2~3칸): 세션(생성물 · 크레딧 내역)을 오른쪽 대신 아래에(12-17). 없으면 오른쪽
        if ([1, 2, 3].includes(Number(o.rows))) v.rows = Number(o.rows);   // 칸 높이(격자 줄 수). 없으면 기본 — Higgsfield 2줄 · 나머지 1줄
        // 붙박이 칸(Higgsfield)을 끌어다 놓은 줄 — 위에서 몇째 줄(없으면 맨 윗줄. 12-16 05:30: 아무 줄에나). 0(맨 윗줄)은 적지 않음
        if (Number.isInteger(o.pinRow) && o.pinRow >= 1 && o.pinRow <= 40) v.pinRow = o.pinRow;
        if (Number.isInteger(o.pinCol) && o.pinCol >= 0 && o.pinCol <= 9) v.pinCol = o.pinCol;   // 붙박이 칸(Higgsfield)의 가로 자리 — 왼쪽에서 몇째 칸(없으면 오른쪽 끝)
        if (Object.keys(v).length) out[id] = v;
      }
      this.settings.acctOpts = out;
    }
    const ud = Number(this.settings.unreadKeepDays);
    this.settings.unreadKeepDays = [1, 3, 7, 14, 30, 0].includes(ud) ? ud : DEFAULT_SETTINGS.unreadKeepDays;
    const s = this.settings;
    s.look = ['basic', 'glass'].includes(s.look) ? s.look : 'basic';
    s.mode = ['system', 'light', 'dark'].includes(s.mode) ? s.mode : 'dark';
    s.perRow = Math.min(10, Math.max(1, Math.round(Number(s.perRow) || 5)));
    { const fb = {}; const src = s.foldBlocks && typeof s.foldBlocks === 'object' ? s.foldBlocks : {};
      // 0.7.14: 기본이 '듀엣·API 접힘 · 세션 펼침'으로 바뀜 — 옛 설정(접은 것만 true)은 접은 것은 그대로, 나머지는 새 기본을 따름
      // ledger·hfree·hmake = Higgsfield 칸의 크레딧 내역 · 무료 생성 · 만들 수 있는 횟수(12-15 23:27 — 이 이름들이 걸러져 접힘이 저장되지 않았음)
      for (const [k, v] of Object.entries(src)) if (typeof v === 'boolean' && /^[\w-]+:(duet|api|sess|ledger|hfree|hmake|hmakev|hmakei|hrecent|hlinks)$/.test(k)) fb[k] = v;
      s.foldBlocks = fb; }
    delete s.compactCards;
    { const ap = {}; const src = s.apiProjects && typeof s.apiProjects === 'object' && !Array.isArray(s.apiProjects) ? s.apiProjects : {};
      for (const [a, v] of Object.entries(src)) if (Array.isArray(v) && v.length) ap[a] = v.filter((x) => typeof x === 'string' && x.length < 120).slice(0, 12);
      s.apiProjects = ap; }
    for (const k of ['alertOff', 'alertMuteAcc', 'widgetHideList', 'widgetHidePages', 'higgsHideModels', 'higgsHideGens']) {   // { 글자열: true }만 남김
      const o = {}; const src = s[k] && typeof s[k] === 'object' && !Array.isArray(s[k]) ? s[k] : {};
      for (const [a, v] of Object.entries(src)) if (v === true && typeof a === 'string' && a.length < 80) o[a] = true;
      s[k] = o;
    }
    { const hp = {}; const src = s.hideParts && typeof s.hideParts === 'object' ? s.hideParts : {};
      for (const [k, v] of Object.entries(src)) if (v === true && /^[\w-]+:(s5|wk|fb|bill|duet|api|sess|links|recent)$/.test(k)) hp[k] = true;   // links = Higgsfield 바로가기 줄
      s.hideParts = hp; }
    // 60%~200% (12-13 11:25 '60까지' — 85%에서 내림)
    s.cardScale = s.cardScale === 'auto' || s.cardScale == null ? 'auto' : Math.min(2, Math.max(0.6, Math.round((Number(s.cardScale) || 1) * 20) / 20));
    s.appName = (typeof s.appName === 'string' ? s.appName : '').trim().slice(0, 24);
    if (!['', 'ko', 'en'].includes(s.lang)) s.lang = '';   // 화면 언어(src/main/lang.js)
    s.onboarded = !!s.onboarded;
    s.autoHideBar = !!s.autoHideBar;
    s.sessStyle = s.sessStyle === 'plain' ? 'plain' : 'box';
    s.sessRows = Math.min(10, Math.max(1, Math.round(Number(s.sessRows) || 5)));
    s.fitHeight = s.fitHeight !== false;
    s.mono = s.mono === true;
    { const w = Math.round(Number(s.sideW)); s.sideW = w >= 240 && w <= 1200 ? w : 0; }
    s.roomStack = s.roomStack === 'v' ? 'v' : 'h';
    s.floatFrame = !!s.floatFrame;
    s.floatClear = s.floatClear !== false;
    s.localSessions = s.localSessions !== false;
    s.meterStyle = s.meterStyle === 'bar' ? 'bar' : 'ring';
    s.storeUrl = String(s.storeUrl || '').trim().slice(0, 200);
    s.storeKey = String(s.storeKey || '').trim().slice(0, 300);
    if (s.widgetStyle === 'tv') { s.widgetStyle = 'character'; s.widgetChar = 'battery'; }   // 0.6.x 자리 이름
    s.widgetStyle = WIDGET_STYLES.includes(s.widgetStyle) ? s.widgetStyle : 'list';
    { const raw = s.widgetListRows, r = Math.round(Number(raw) || 0);
      s.widgetListRows = r >= 1 && r <= 12 ? r : (raw == null || !s.widgetListRowsV2 ? 4 : 0);   // 정한 적 없거나 옛 기본값(0)이면 4
      s.widgetListRowsV2 = true; }
    for (const k of ['widgetAlerts', 'widgetOsNotify', 'widgetSuggest', 'widgetRoam', 'autoUpdateCheck']) s[k] = s[k] !== false;
    fixScreens(s);
    { const o = Number(s.widgetOpacity); s.widgetOpacity = Number.isFinite(o) ? Math.round(Math.max(0, Math.min(0.7, o)) * 20) / 20 : 0; }
    // 투명도 하나로 (06:41) — 한 번만: 유리를 쓰던 사람은 유리 진하기를 투명도로 옮김
    //   옮길 것은 '저장돼 있던 유리 진하기'뿐 — 기본값끼리는 옮기지 않음: 유리가 기본이 된 뒤(12-17) 새 설치 · 설정 초기화에서
    //   기본 유리 진하기 0.7이 투명도 30%로 옮겨져, 정한 기본 20%(12-17)와 어긋났음
    // 이름 PitwAll(12-19 경일 "이름 ai허브 아님 바뀐이름으로 모든곳통일"): 옛 기본 이름('AI 허브' · 설치 때 넣던 '경일 AI 허브')이 저장돼 있으면 비움
    //   → 메뉴바에 글자 로고가 나옴. 사용자가 직접 지은 다른 이름은 그대로 둠
    if (typeof s.appName === 'string' && OLD_APP_NAME.test(s.appName.trim())) s.appName = '';
    if (!s.opMerged) {
      if (s.look === 'glass' && Number.isFinite(Number(s.glassAlpha)) && Number(s.glassAlpha) !== DEFAULT_SETTINGS.glassAlpha) s.hubOpacity = 1 - Number(s.glassAlpha);
      s.opMerged = true;
    }
    { const o = Number(s.hubOpacity); s.hubOpacity = Number.isFinite(o) ? Math.round(Math.max(0, Math.min(0.7, o)) * 20) / 20 : 0.2; }
    s.glassAlpha = Math.round((1 - s.hubOpacity) * 100) / 100;   // 옛 이름 — 읽는 곳이 남아 있어도 같은 값
    s.widgetScaleAuto = s.widgetScaleAuto !== false;
    { const k = Number(s.widgetScale); s.widgetScale = Number.isFinite(k) ? Math.round(Math.max(0.4, Math.min(1.8, k)) * 100) / 100 : 1; }
    s.trendMin = [0, 30, 60, 120, 300].includes(Number(s.trendMin)) ? Number(s.trendMin) : 60;   // 설정 화면의 고르기와 같게
    // 옛 기본 60초로 저장된 것은 한 번만 새 기본 30초로(12-18) — 그 뒤 사용자가 60초를 고르면 그대로
    if (!s.alertSec30) { if (Number(s.widgetAlertSec) === 60) s.widgetAlertSec = 30; s.alertSec30 = true; }
    s.widgetAlertSec = ALERT_SECS.includes(Number(s.widgetAlertSec)) ? Number(s.widgetAlertSec) : 30;
    s.widgetRoamFreq = ['low', 'mid', 'high'].includes(s.widgetRoamFreq) ? s.widgetRoamFreq : 'mid';
    delete s.widgetZoom; delete s.widgetZoomScale;   // 확대 버튼은 0.7.9에서 뺌(12-13 00:27) — 켜 둔 채 저장된 옛 값도 버림
    s.widgetHold = !!s.widgetHold;
    s.widgetOnTop = s.widgetOnTop !== false;   // 없으면(옛 설정) 켬 — 전에도 늘 항상 위였음
    s.widgetSound = !!s.widgetSound;
    s.widgetCharMini = !!s.widgetCharMini;
    s.widgetPin = String(s.widgetPin || '').slice(0, 40);
    s.widgetChar = CHAR_IDS.includes(s.widgetChar) ? s.widgetChar : 'battery';
    s.widgetCharSize = ['s', 'm', 'l'].includes(s.widgetCharSize) ? s.widgetCharSize : 'm';
    s.widgetPos = validWidgetPos(s.widgetPos);
    s.widgetBox = WidgetBox.normalize(s.widgetBox);   // 위젯 가로·세로(12-16)
    // 띄울 위젯 — 옛 widgetHiggs(켬/끔)가 남아 있으면 옮기고 지움(false → '위젯만')
    if ('widgetHiggs' in s) { if (s.widgetHiggs === false && s.widgetShow === 'both') s.widgetShow = 'widget'; delete s.widgetHiggs; }
    s.widgetShow = ['both', 'widget', 'higgs'].includes(s.widgetShow) ? s.widgetShow : 'both';
    s.widgetHiggsPos = validWidgetPos(s.widgetHiggsPos);
    s.widgetHiggsSoloPos = validWidgetPos(s.widgetHiggsSoloPos);
    { const b = s.widgetHiggsBox && typeof s.widgetHiggsBox === 'object' ? s.widgetHiggsBox : {}, out = {};   // 한계는 renderer/widget-higgs.js BOX와 같게
      if (typeof b.w === 'number' && Number.isFinite(b.w)) out.w = Math.round(Math.max(220, Math.min(640, b.w)));
      if (typeof b.h === 'number' && Number.isFinite(b.h)) out.h = Math.round(Math.max(150, Math.min(1100, b.h)));
      s.widgetHiggsBox = out; delete s.widgetHiggsScale; }
    s.widgetMode = !!s.widgetMode;
    s.widgetUsed = !!s.widgetUsed || s.widgetMode;   // 위젯 모드로 끝낸 옛 설정도 써 본 것으로
    s.alwaysOnTop = !!s.alwaysOnTop;
    s.widgetKeepHub = !!s.widgetKeepHub;
    s.higgsLowCredits = LOW_CREDITS.includes(Number(s.higgsLowCredits)) ? Number(s.higgsLowCredits) : 200;
    // Higgsfield 기간 · 구간의 전체 기본 — 고를 수 있는 값만, 틀리면 기본(1일 · 15분 한 줄)
    s.higgsDays = HIGGS_DAYS.includes(Number(s.higgsDays)) ? Number(s.higgsDays) : DEFAULT_SETTINGS.higgsDays;
    for (const key of ['higgsRecentG', 'higgsRecentC']) s[key] = cleanHiggsSpans(s[key]) || [...DEFAULT_SETTINGS[key]];
    { const o = {}; const src = s.higgsModelCond && typeof s.higgsModelCond === 'object' && !Array.isArray(s.higgsModelCond) ? s.higgsModelCond : {};
      for (const [name, v] of Object.entries(src).slice(0, 300)) {
        if (!v || typeof v !== 'object' || name.length >= 80) continue;
        const q = typeof v.q === 'string' && v.q.length < 12 ? v.q : null,
          d = Number.isFinite(Number(v.d)) && Number(v.d) >= 1 && Number(v.d) <= 300 && v.d !== null && v.d !== '' ? Math.round(Number(v.d)) : null;
        if (q || d) o[name] = { ...(q ? { q } : {}), ...(d ? { d } : {}) };
      }
      s.higgsModelCond = o; }
    { const o = {}; const src = s.higgsShowModels && typeof s.higgsShowModels === 'object' && !Array.isArray(s.higgsShowModels) ? s.higgsShowModels : {};
      for (const [name, v] of Object.entries(src).slice(0, 400)) if (typeof v === 'boolean' && name.length < 80) o[name] = v;
      for (const name of Object.keys(s.higgsHideModels || {})) if (!(name in o)) o[name] = false;   // 옛 '뺀 모델'을 옮김
      s.higgsShowModels = o; s.higgsHideModels = {}; }
    s.higgsLinks = Array.isArray(s.higgsLinks)
      ? [...new Set(s.higgsLinks.filter((x) => typeof x === 'string' && /^(assets|cinema|super|video|image|m:(video|image):.{1,60})$/.test(x)))].slice(0, 12)
      : [...DEFAULT_SETTINGS.higgsLinks];
    s.higgsRenewDays = [0, 1, 3, 7].includes(Number(s.higgsRenewDays)) && s.higgsRenewDays !== null && s.higgsRenewDays !== '' ? Number(s.higgsRenewDays) : 3;
    { // 계정 창마다 항상 위: { 글자열: 참·거짓 }만 남김
      const o = {}; const src = s.roomOnTop && typeof s.roomOnTop === 'object' && !Array.isArray(s.roomOnTop) ? s.roomOnTop : {};
      for (const [a, v] of Object.entries(src)) if (typeof v === 'boolean' && a.length < 80) o[a] = v;
      s.roomOnTop = o;
    }
    { // 사이트 권한: 호스트 이름 꼴의 열쇠 · 아는 종류의 참 · 거짓만 남김(300곳까지)
      const o = {}; const src = s.sitePerms && typeof s.sitePerms === 'object' && !Array.isArray(s.sitePerms) ? s.sitePerms : {};
      for (const [host, v] of Object.entries(src).slice(0, 300)) {
        if (!/^[a-z0-9.-]{1,100}$/.test(host) || !v || typeof v !== 'object' || Array.isArray(v)) continue;
        const one = {};
        for (const k of ['mic', 'cam', 'screen', 'geo']) if (typeof v[k] === 'boolean') one[k] = v[k];
        if (Object.keys(one).length) o[host] = one;
      }
      s.sitePerms = o;
    }
    s.openAtLogin = !!s.openAtLogin;
    s.phoneSync = !!s.phoneSync;
    // MCP 연결(12-16): 켜기는 참일 때만, 제목 내보내기는 거짓일 때만 끔, 포트는 1024~65535 정수
    s.mcpOn = s.mcpOn === true;
    s.mcpTitles = s.mcpTitles !== false;
    { const p = Number(s.mcpPort); s.mcpPort = Number.isInteger(p) && p >= 1024 && p <= 65535 ? p : DEFAULT_SETTINGS.mcpPort; }
    // 창 크기: 숫자 둘이 아니면 버림(내용 크기에 맞춤)
    { const z = s.windowSize; const w = Number(z?.w), h = Number(z?.h);
      s.windowSize = z && Number.isFinite(w) && Number.isFinite(h) && w >= 360 && h >= 260 ? { w: Math.round(w), h: Math.round(h) } : null; }
  }
}

/** 위젯 자리 값 검사 — 모양이 틀리면 null(기본 자리) */
function validWidgetPos(p) {
  if (!p || typeof p !== 'object') return null;
  const x = Number(p.x), y = Number(p.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x: Math.round(x), y: Math.round(y), ax: p.ax === 'l' ? 'l' : 'r', ay: p.ay === 't' ? 't' : 'b' };
}

module.exports = { Store, DEFAULT_SETTINGS, OLD_APP_NAME, WIDGET_STYLES, RECENT_SPANS, SESSION_HOURS, recentSpansOf, sessionHoursOf };
