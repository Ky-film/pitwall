'use strict';
/**
 * src/main/higgs.js — Higgsfield 모델별 값 표를 때맞춰 다시 배우기(src/higgs-prices.js) + 그 IPC.
 *
 * 맡은 일: 표가 없거나 낡았거나 사용 내역과 안 맞으면 숨은 창으로 다시 읽음(higgsLearnIfDue). 30분마다 · 켜고 3분 뒤 한 번 볼 때를 정함.
 *   IPC: higgs:learn(칸의 '다시 계산') · clip:write(Higgsfield 생성물의 프롬프트 복사).
 * 누가 부르나: main.js(app.whenReady — startHiggsSchedule) · ipc/index.js(registerHiggsIpc).
 * 조심할 것: 시험 실행(CU_FEED · CU_SHOT)에서는 배우지 않는다(바깥 사이트를 읽지 않게).
 */
const { BrowserWindow, ipcMain, clipboard } = require('electron');
const S = require('./state');
const { broadcast } = require('./status');

/**
 * Higgsfield 값 표를 다시 배울 때인지 보고 배움 — 표가 없거나 처음 표뿐 · 7일 넘음 · 사용 내역이 표와 안 맞음(값이 바뀜).
 *   읽기가 잘 되는(ok) Higgsfield 칸이 있어야 함. 시험 실행(CU_FEED 등)에서는 하지 않음. force = 설정에서 '지금 다시 읽기'.
 */
async function higgsLearnIfDue(force = false) {
  const { higgsPrices, poller, store, log } = S;
  if (!higgsPrices || !poller || process.env.CU_FEED || process.env.CU_SHOT) return false;
  const st = poller.state().accounts.find((a) => a.service === 'higgsfield' && a.status === 'ok' && !a.hidden);
  const account = st && store.accounts.find((a) => a.id === st.id);
  if (!account) return false;
  if (!force && !higgsPrices.due(st.usage?.hist || [])) return false;
  const p = higgsPrices.learn({ BrowserWindow, log }, account, { force });
  setTimeout(() => broadcast(S.poller.state()), 500);   // '읽는 중' 표시
  const ok = await p;
  broadcast(S.poller.state());
  return ok;
}

/** 30분마다 · 켜고 3분 뒤 한 번(첫 읽기가 끝난 뒤) 배울 때인지 봄 */
function startHiggsSchedule() {
  setInterval(() => higgsLearnIfDue(), 30 * 60 * 1000);
  setTimeout(() => higgsLearnIfDue(), 3 * 60 * 1000);   // 켜고 3분 뒤 한 번(첫 읽기가 끝난 뒤)
}

/** Higgsfield IPC 등록 — higgs:learn(칸의 '다시 계산', higgsLearnIfDue(true)) · clip:write(글을 클립보드에 씀 — 8000자까지, 빈 글은 false). 프롬프트 복사 단추가 clip:write를 씀 */
function registerHiggsIpc() {
  ipcMain.handle('higgs:learn', () => higgsLearnIfDue(true));   // 칸의 '다시 계산'(12-15 23:43 문구를 바꿈)
  // 글 복사(Higgsfield 생성물의 프롬프트 복사 단추 — 12-15 21:44). 글자 수만 막음
  ipcMain.handle('clip:write', (_e, text) => {
    const t = String(text || '').slice(0, 8000);
    if (!t) return false;
    clipboard.writeText(t);
    return true;
  });
}

module.exports = { higgsLearnIfDue, startHiggsSchedule, registerHiggsIpc };
