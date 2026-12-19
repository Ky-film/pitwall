'use strict';
/**
 * src/main/background.js — 켜 둔 동안 뒤에서 도는 일 둘.
 *
 * 맡은 일:
 *   - 다른 컴퓨터의 터미널 대화 읽기(startRemoteLocalPull): 같은 온라인 칸을 쓰는 컴퓨터가 올린 것을 2분마다 읽어 세션 목록에 보탠다
 *     (12-13 11:57) — 폰·웹 보내기를 켠 컴퓨터끼리만.
 *   - 절전에서 깨어나면 새로 읽기(watchResume).
 * 누가 부르나: main.js app.whenReady(poller.start 다음 · refreshWebCode 다음 — 전과 같은 자리).
 * 조심할 것: 시험용 가짜 상태(CU_FEED)에서는 다른 컴퓨터 대화를 읽지 않는다.
 */
const { powerMonitor } = require('electron');
const os = require('os');
const S = require('./state');
const { broadcast } = require('./status');

/** 다른 컴퓨터의 터미널 대화 — 켜고 20초 뒤 한 번, 그 뒤 2분마다 */
function startRemoteLocalPull() {
  const pullRemoteLocal = async () => {
    const { store, phone, poller } = S;
    try {
      const on = store.settings.phoneSync && store.settings.localSessions !== false && phone.available && !process.env.CU_FEED;
      const boards = on ? await phone.pullBoards() : [];
      if (!boards) return;   // 이번엔 못 읽음 — 지난 목록 그대로
      const since = Date.now() - poller.maxSessionHours() * 3600000;   // 칸마다 다른 시간 → 가장 긴 것으로 받고 칸마다 거름(12-15)
      const list = require('../local-sessions').pickRemoteLocal(boards, os.hostname(), since);
      if (poller.setRemoteLocal(list)) broadcast(poller.state());
    } catch (e) { console.error('[세션] 다른 컴퓨터 대화 읽기 실패', e && e.message); }
  };
  setTimeout(pullRemoteLocal, 20000);
  setInterval(pullRemoteLocal, 120000);
}

/**
 * 절전에서 깨어나면: 네트워크가 다시 붙을 틈(4초)을 두고 새로 읽고, 그때도 안 붙었을 수 있어 15초 뒤 한 번 더.
 *   그동안 '갱신이 안 돼요'·'오래 작업 중' 같은 거짓 알림이 뜨지 않게 알림 쪽에도 알림(src/feed-watch.js) — 제미나이 검수 14번
 */
function watchResume() {
  try {
    powerMonitor.on('resume', () => {
      console.log('[전원] 절전에서 깨어남 — 잠깐 뒤 새로 읽음');
      S.feed?.resumed();
      setTimeout(() => S.poller?.pollAll(), 4000);
      setTimeout(() => S.poller?.pollAll(), 15000);
    });
  } catch (e) { console.warn('[전원] 깨어남 알림을 못 붙임', e.message); }
}

module.exports = { startRemoteLocalPull, watchResume };
