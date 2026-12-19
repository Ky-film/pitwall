'use strict';
/**
 * src/main/ipc/web.js — IPC 갈래 '폰·웹(보기 전용 웹앱)': 연결 링크로 기본 브라우저에서 열기 · 연결 코드 새로 만들기 · 연결 코드 복사.
 *
 * 누가 부르나: ipc/index.js registerIpc. 화면 쪽 이름은 preload.js webOpen · webRotate · webCopyCode.
 * 조심할 것:
 *   - 안전: 실제로 밖과 주고받는 동작(연결 코드 만들기 · 새로 만들기)은 시험에서 부르지 않는다. '폰·웹으로 보내기'가 꺼져 있으면 아무것도 하지 않는다.
 *   - 연결 코드를 새로 만들면 옛 코드로 연결된 웹앱 · 위젯은 모두 풀린다(화면에서 확인 창을 거친 뒤 부름).
 */
const { T } = require('../../../renderer/i18n');   // 화면 글 언어(한국어 · 영어) — renderer/i18n.js
const { ipcMain, shell, clipboard } = require('electron');
const S = require('../state');
const { refreshWebCode } = require('../status');

/**
 * 안전: 폰 · 웹 연결 IPC 등록 — web:open(연결 링크를 기본 브라우저로) · web:rotate(연결 코드 새로 만들기 — 옛 코드로 연결된 웹앱 · 위젯이 모두 풀림) · web:copyCode(코드를 main에서 클립보드로). '폰·웹으로
 *   보내기'가 꺼져 있으면 거절
 */
function registerWebIpc() {
  const { store, phone } = S;
  ipcMain.handle('web:open', async () => {
    if (!store.settings.phoneSync) return false;
    const c = await phone.webConnection().catch(() => null);
    if (c) shell.openExternal(c.link);
    return !!c;
  });
  // 연결 코드 새로 만들기 — 옛 코드로 연결된 웹앱·위젯은 모두 풀림(화면에서 확인 창을 거친 뒤 부름)
  ipcMain.handle('web:rotate', async () => {
    if (!store.settings.phoneSync) return { ok: false, why: T('먼저 \'폰·웹으로 보내기\'를 켜세요') };
    const r = await phone.rotateCode().catch((e) => ({ ok: false, why: String(e.message || e).slice(0, 120) }));
    await refreshWebCode();
    return r;
  });
  ipcMain.handle('web:copyCode', async () => {
    if (!store.settings.phoneSync) return { ok: false, reason: 'off' };
    const c = await phone.webConnection().catch((e) => ({ error: e.message }));
    if (!c || c.error) return { ok: false, reason: c?.error || 'none' };
    clipboard.writeText(c.code);
    return { ok: true, code: c.code };
  });
}

module.exports = { registerWebIpc };
