'use strict';
/**
 * space.test.js — phone-sync.js의 '자기 칸' 흐름 시험 (0.6.0). 진짜 저장소 대신 가짜 fetch.
 *   node test/space.test.js
 * 확인: 처음엔 열쇠 생성 → 등록 → 짧은 코드(알파벳1+숫자12) → 올리기 / 다시 켜도 같은 열쇠·코드 /
 *       개발자 PC(my-space.json을 넣어 둔 경우)는 그 열쇠 그대로 / 짧은 코드가 겹치면 새로 뽑음 / 내 저장소면 긴 코드
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const assert = require('assert');
const { PhoneSync } = require('../src/phone-sync');

const sha = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');

// ── 가짜 저장소: docs/supabase.sql 의 함수들과 같은 규칙 ──
function fakeStore({ takenShort = new Set() } = {}) {
  const spaces = []; const boards = new Map(); const calls = [];
  global.fetch = async (url, opt) => {
    const fn = url.split('/rpc/')[1]; const b = JSON.parse(opt.body); calls.push(fn);
    const ok = (v) => ({ ok: true, json: async () => v });
    const no = (m) => ({ ok: false, status: 400, json: async () => ({ message: m }) });
    if (fn === 'register_space') {
      if (b.p_write.length < 32 || b.p_read.length < 32) return no('bad keys');
      if (!spaces.some(s => s.w === sha(b.p_write))) spaces.push({ w: sha(b.p_write), r: sha(b.p_read), short: null });
      return ok(true);
    }
    if (fn === 'set_short_code') {
      const code = String(b.p_short).toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (!/^[A-Z][0-9]{12}$/.test(code)) return no('bad code');
      const s = spaces.find(x => x.w === sha(b.p_write)); if (!s) return no('forbidden');
      if (takenShort.has(code)) { takenShort.delete(code); return ok(false); }   // 한 번 겹치게
      s.short = sha(code); return ok(true);
    }
    if (fn === 'push_usage_v3') {
      const s = spaces.find(x => x.w === sha(b.p_write)); if (!s) return no('forbidden');
      boards.set(`${s.w}|${b.p_source}`, b.p_payload); return ok(new Date().toISOString());
    }
    return no('unknown');
  };
  return { spaces, boards, calls };
}

function tmpDir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'aihub-')); }
function cfg(dir) { const p = path.join(dir, 'cloud.json'); fs.writeFileSync(p, JSON.stringify({ url: 'https://x.supabase.co', key: 'pk', webUrl: 'https://w/' })); return p; }

(async () => {
  // 1) 새 PC
  {
    const st = fakeStore(); const d = tmpDir();
    const ps = new PhoneSync(cfg(d), d, () => ({}));
    const r = await ps.push([{ id: 'a', name: 'A', status: 'ok', usage: {} }], { appName: '내 허브' });
    assert.ok(r.ok, r.message);
    const space = JSON.parse(fs.readFileSync(path.join(d, 'space.json'), 'utf8'));
    assert.ok(space.writeKey.length >= 40 && space.readKey.length >= 40 && space.writeKey !== space.readKey);
    assert.match(space.shortCode, /^[A-Z][0-9]{12}$/);
    const c = await ps.webConnection();
    assert.match(c.code, /^[A-Z]-\d{4}-\d{4}-\d{4}$/);
    // 12-15 01:11 — 웹앱 링크는 주소만
    assert.strictEqual(c.link, 'https://w/');
    const payload = [...st.boards.values()][0];
    assert.strictEqual(payload.appName, '내 허브');
    // 다시 켜도 같은 열쇠·코드, 등록은 다시 안 함
    const before = st.calls.length;
    const ps2 = new PhoneSync(cfg(d), d, () => ({}));
    assert.strictEqual((await ps2.webConnection()).code, c.code);
    assert.strictEqual(st.calls.length, before);
    console.log('  통과: 새 PC — 열쇠·짧은 코드 만들고 올림, 다시 켜도 그대로');
  }
  // 2) 개발자 PC — 설치.cmd가 넣은 옛 열쇠
  {
    const st = fakeStore(); const d = tmpDir();
    const W = 'w'.repeat(43), R = 'r'.repeat(32);
    fs.writeFileSync(path.join(d, 'space.json'), JSON.stringify({ writeKey: W, readKey: R, appName: '경일 AI 허브' }));
    const ps = new PhoneSync(cfg(d), d, () => ({}));
    assert.strictEqual(ps.presetAppName, '경일 AI 허브');
    await ps.push([], {});
    assert.strictEqual(st.spaces[0].w, sha(W));   // 옛 열쇠 그대로 씀
    console.log('  통과: 샘플 PC — 옛 열쇠로 이어 씀, 이름 경일 AI 허브');
  }
  // 3) 짧은 코드가 겹치면 새로
  {
    const d = tmpDir();
    fs.writeFileSync(path.join(d, 'space.json'), JSON.stringify({ writeKey: 'a'.repeat(43), readKey: 'b'.repeat(43), shortCode: 'K382910475563' }));
    const st = fakeStore({ takenShort: new Set(['K382910475563']) });
    const ps = new PhoneSync(cfg(d), d, () => ({}));
    const c = await ps.webConnection();
    assert.notStrictEqual(c.code, 'K-3829-1047-5563');
    assert.ok(st.calls.filter(x => x === 'set_short_code').length >= 2);
    console.log('  통과: 짧은 코드가 겹치면 새로 뽑음');
  }
  // 4) 내 저장소 → 긴 코드(주소·공개 키 포함)
  {
    fakeStore(); const d = tmpDir();
    const ps = new PhoneSync(cfg(d), d, () => ({ storeUrl: 'https://mine.supabase.co/', storeKey: 'mykey' }));
    const c = await ps.webConnection();
    const o = JSON.parse(Buffer.from(c.code, 'base64').toString());
    assert.strictEqual(o.u, 'https://mine.supabase.co'); assert.strictEqual(o.k, 'mykey');
    console.log('  통과: 내 저장소 — 긴 연결 코드');
  }
  // 5) 저장소 정보가 없으면 조용히 꺼짐
  {
    const d = tmpDir();
    const ps = new PhoneSync(path.join(d, 'none.json'), d, () => ({}));
    assert.strictEqual(ps.available, false);
    assert.strictEqual(await ps.webConnection(), null);
    console.log('  통과: 저장소 정보 없음 — 꺼짐');
  }
  console.log('space.test 모두 통과');
})().catch((e) => { console.error('실패:', e); process.exit(1); });
