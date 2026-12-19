'use strict';
/**
 * src/main/ipc/feedback.js — IPC 갈래 '의견 보내기'
 *
 * 맡은 일: 기본 저장소(assets/cloud.json — 폰·웹과 같은 Supabase)의 함수 hub_feedback_add(사진이 있으면 _v2)로 한 줄 넣는다.
 *   앱은 넣기만 하고 읽지 못함(표 hub_feedback은 개발자만 봄).
 * 누가 부르나: ipc/index.js registerIpc. 화면 쪽 이름은 preload.js feedbackInfo · feedbackSend.
 * 조심할 것:
 *   - 안전: 실제로 밖에 보내는 동작(feedback:send) — 시험에서 부르지 않는다.
 *   - 안전: 보내는 것은 적은 글 + 판 번호·만든 시각·운영체제 + (붙였으면) 사진 3장까지. 계정·사용량·로그·이메일은 보내지 않는다.
 *     사용자가 '내 저장소'를 써도 의견은 늘 기본 저장소로.
 *   - 사진은 화면을 믿지 않고 여기서 다시 본다(feedbackImages). 서버 함수가 같은 것을 또 검사한다.
 */
const { app, ipcMain, net } = require('electron');
const path = require('path');
const os = require('os');
const fs = require('fs');   // cloud.json · build.json 읽기 — 빠져 있어 의견이 늘 '인터넷 연결을 확인해 주세요'로 실패했음(12-16 검수)
const S = require('../state');
const { ROOT } = require('../common');
const { defaultConfigPath } = require('../../phone-sync');

/**
 * 안전: 의견 IPC 등록 — feedback:info(버전 · OS 한 줄) · feedback:send(실제로 밖에 보냄 — 글 4000자까지 + 사진 3장, 계정 · 메일 정보는 안 보냄). 사진은 화면을 믿지 않고 main이 다시
 *   검사(feedbackImages)
 */
function registerFeedbackIpc() {
  const { log } = S;
  const feedbackMeta = () => {
    let built = '';
    try {
      const b = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'build.json'), 'utf8'));
      built = new Date(b.builtAt).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
    } catch {}
    return { ver: app.getVersion(), built, os: `${process.platform} ${os.release()}` };
  };
  ipcMain.handle('feedback:info', () => { const m = feedbackMeta(); return { foot: `${m.ver}${m.built ? ` (${m.built})` : ''} · ${m.os}` }; });
  /**
   * 의견에 붙인 사진 확인(12-16 03:18) — 화면이 JPEG로 다시 만들어 base64로 줌. 화면을 믿지 않고 여기서 다시 봄:
   *   3장까지 · base64 글자만 · 장당 700KB까지 · JPEG 머리(FF D8 FF). 하나라도 어긋나면 null(보내지 않음).
   *   서버 함수 hub_feedback_add_v2가 같은 것을 또 검사함(앱을 거치지 않고 직접 보내는 경우까지).
   */
  const feedbackImages = (images) => {
    if (images == null) return [];
    if (!Array.isArray(images) || images.length > 3) return null;
    const out = [];
    for (const s of images) {
      if (typeof s !== 'string' || s.length < 300 || s.length > 950000 || !/^[A-Za-z0-9+/]+=*$/.test(s)) return null;
      const buf = Buffer.from(s, 'base64');
      if (buf.length > 700000 || buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) return null;
      out.push(buf.toString('base64'));   // 다시 만든 글(끝 채움까지 바른 꼴)로
    }
    return out;
  };
  // 안전: 실제로 밖에 보냄
  ipcMain.handle('feedback:send', async (_e, text, images) => {
    const body = String(text || '').trim().slice(0, 4000);
    if (!body) return { ok: false, why: 'empty' };
    const imgs = feedbackImages(images);
    if (!imgs) return { ok: false, why: 'img' };
    try {
      const c = JSON.parse(fs.readFileSync(defaultConfigPath(ROOT), 'utf8'));
      if (!c.url || !c.key) return { ok: false, why: 'nostore' };
      const m = feedbackMeta();
      // 사진이 없으면 전과 같은 함수, 있으면 사진을 함께 받는 함수(v2)
      const fn = imgs.length ? 'hub_feedback_add_v2' : 'hub_feedback_add';
      const res = await net.fetch(`${c.url}/rest/v1/rpc/${fn}`, {
        method: 'POST', headers: { apikey: c.key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_body: body, p_ver: m.ver, p_built: m.built, p_os: m.os, ...(imgs.length ? { p_images: imgs } : {}) }),
        signal: AbortSignal.timeout(imgs.length ? 45000 : 15000),
      });
      if (!res.ok) {
        log.warn('[의견] 보내기 실패', res.status, imgs.length ? `사진 ${imgs.length}` : '');
        return { ok: false, why: res.status === 400 ? (imgs.length ? 'img' : 'busy') : 'http' };
      }
      log.info('[의견] 보냄', body.length, imgs.length ? `사진 ${imgs.length}` : '');
      return { ok: true };
    } catch (e) { log.warn('[의견] 보내기 실패', e.message); return { ok: false, why: 'net' }; }
  });
}

module.exports = { registerFeedbackIpc };
