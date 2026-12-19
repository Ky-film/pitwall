'use strict';
/**
 * src/alert-log.js — 온 알림을 쌓아 두는 기록(12-17)
 *
 * 맡은 일: 실제로 내보낸 알림(위젯 화면 · 바탕 화면 알림으로 나간 사건, 새 버전 알림)을 차례대로 모아 둔다.
 *   허브 윗줄의 '알림' 단추가 이 목록을 보여 준다(renderer/alerts.js). 앱을 껐다 켜도 남게 userData/alert-log.json에 적는다.
 * 누가 부르나: main.js(createAlertLog — 켤 때 한 번) · feed-watch.js(알림을 낼 때 record) · ipc/update.js(새 버전) · ipc/alerts.js(화면의 요청).
 * 조심할 것:
 *   - 쌓는 것은 '나간 알림'뿐 — 설정에서 끈 종류 · 끈 계정은 feed-watch가 거르므로 여기 오지 않는다(알림을 꺼 두면 쌓이지도 않음).
 *   - 적는 것은 알림에 보인 글 그대로(제목 · 내용 · 계정 이름 · 시각). 사용량 값이나 세션 내용을 따로 더 적지 않는다.
 *   - 개수 · 기간에 한도(MAX · KEEP_MS) — 넘으면 오래된 것부터 버림. 파일이 깨졌으면 비우고 다시 시작.
 */
const { T } = require('../renderer/i18n');   // 화면 글 언어(한국어 · 영어) — renderer/i18n.js
const fs = require('fs');
const path = require('path');

const MAX = 100;                          // 이만큼만 남김
const KEEP_MS = 7 * 24 * 60 * 60 * 1000;  // 이보다 오래된 것은 버림(7일)
const SAVE_DELAY = 1500;

/** 사건 종류 → 급한 정도(점 색) — urgent 빨강 · caution 주황 · notice 파랑 · info 회색. 모르는 종류는 notice */
const LEVEL_OF = Object.freeze({
  limit: 'urgent', 'login-lost': 'urgent',
  'usage-warn': 'caution', 'credits-low': 'caution', 'renew-soon': 'caution', stale: 'caution', stuck: 'caution',
  reset: 'notice', reply: 'notice', 'idle-waste': 'notice', update: 'notice',
  'usage-info': 'info',
});

/**
 * 알림 기록을 만든다.
 * @param {{dir:string, onChange?:Function, clock?:Function}} o dir = 기록 파일 폴더(userData) · onChange = 바뀔 때마다 부름(화면에 알리기)
 * @returns {{add:Function, list:Function, markRead:Function, clear:Function, flush:Function}}
 */
function createAlertLog({ dir, onChange = () => {}, clock = Date.now }) {
  const file = path.join(dir, 'alert-log.json');
  let items = read();   // 오래된 것 → 새것 차례
  let saveTimer = null;

  function read() {
    try {
      const a = JSON.parse(fs.readFileSync(file, 'utf8'));
      return Array.isArray(a) ? a.filter((x) => x && typeof x.id === 'string' && Number.isFinite(x.at)).slice(-MAX) : [];
    } catch { return []; }
  }
  function save() {
    clearTimeout(saveTimer); saveTimer = null;
    try { const tmp = `${file}.tmp`; fs.writeFileSync(tmp, JSON.stringify(items), 'utf8'); fs.renameSync(tmp, file); } catch { /* 다음에 */ }
  }
  function changed() {
    if (!saveTimer) saveTimer = setTimeout(save, SAVE_DELAY);
    try { onChange(list()); } catch { /* 화면이 없을 때 */ }
  }
  /** 오래된 것 · 넘치는 것 버리기 */
  function trim(now) {
    items = items.filter((x) => now - x.at < KEEP_MS);
    if (items.length > MAX) items = items.slice(-MAX);
  }

  /**
   * 알림 하나를 쌓는다. 같은 id가 이미 있으면 다시 쌓지 않는다.
   * @param {{id?:string, type?:string, acc?:string, name?:string}} ev 사건(feed-watch의 것 그대로) — id · 종류 · 계정 id · 계정 이름만 씀
   * @param {{title?:string, body?:string}} text 알림에 보인 글
   */
  function add(ev, text) {
    const now = clock();
    const id = String((ev && ev.id) || `${(ev && ev.type) || 'note'}:${now}`);
    if (items.some((x) => x.id === id)) return;
    const type = String((ev && ev.type) || 'note');
    items.push({
      id, type, level: LEVEL_OF[type] || 'notice',
      acc: (ev && ev.acc) || '', name: (ev && ev.name) || '',
      title: String((text && text.title) || T('알림')).slice(0, 200), body: String((text && text.body) || '').slice(0, 400),
      at: now, read: false,
    });
    trim(now);
    changed();
  }
  /** 화면에 줄 것: 새것부터 · 안 읽은 수 */
  function list() {
    trim(clock());
    return { items: items.slice().reverse(), unread: items.filter((x) => !x.read).length };
  }
  /** 모두 읽음으로 */
  function markRead() {
    if (!items.some((x) => !x.read)) return list();
    for (const x of items) x.read = true;
    changed();
    return list();
  }
  /** 모두 지우기 */
  function clear() {
    if (!items.length) return list();
    items = [];
    changed();
    return list();
  }
  /** 끌 때: 미뤄 둔 저장을 바로 */
  function flush() { if (saveTimer) save(); }

  return { add, list, markRead, clear, flush };
}

module.exports = { createAlertLog, LEVEL_OF, MAX, KEEP_MS };
