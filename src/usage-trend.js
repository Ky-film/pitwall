'use strict';
/**
 * src/usage-trend.js — 정한 시간(N분) 동안 늘어난 사용량 · API 금액
 *
 * ▣ 기록: 상태를 받을 때마다(3분쯤마다) 계정별로 [시각, 값]을 쌓음 — 25시간치만(최근 사용량 구간이 24시간까지라), <저장 폴더>/usage-trend.json
 *    값: session·weekly·fable = 사용률 %, api = 콘솔 '이번 달' 쓴 금액(센트)
 *
 * ▣ 늘어난 양 = 창(지금-N분 ~ 지금) 안에서 '올라간 만큼만' 더함 — 리셋으로 떨어진 것은 빼지 않음
 *    (예: 1시간 안에 5시간 한도가 90%→리셋 0%→12%면 늘어난 양은 그 전 오름 + 12%)
 *    창 시작 전 마지막 기록이 있으면 그것부터 셈(full) · 없으면 처음 기록부터(앱을 켠 지 N분이 안 됨 → covered분만큼)
 *
 * ▣ API 쓰는 중 = N분 안에 금액이 늘었음. 콘솔 금액은 늦게 반영되므로 '최근 N분 안에 씀'의 뜻.
 *
 * ▣ 추가 API '최근 사용량' 줄(1~4줄, 12-15 01:24 ·)
 *    = 줄마다 정한 구간 동안 '이번 달' 금액이 늘어난 만큼.
 *    콘솔에 '최근 N분 비용'을 묻던 줄은 집계가 늦어 늘 $0이라 뺌(같은 때 "최근1시간은 빼고").
 *
 * 순수 계산(grow)은 test/trend.test.js 에서 시험.
 *
 * 누가 부르나: main.js(createUsageTrend — 켤 때 한 번) · src/main/status.js(상태를 받을 때마다 기록 · 화면에 늘어난 양).
 * 조심할 것: 기록은 25시간치만 — 늘리면 파일이 커진다. 리셋으로 떨어진 값은 빼지 않는다(grow 주석).
 */
const fs = require('fs');
const path = require('path');

const MIN = 60 * 1000;
const KEEP_MS = 25 * 60 * MIN;
const KEYS = ['session', 'weekly', 'fable'];

/**
 * 기록 [[t, v], …](시각 순)에서 [now-mins, now] 동안 오른 양
 * @returns {{ d:number, covered:number, full:boolean } | null}  기록이 둘 미만이면 null
 */
function grow(list, mins, now) {
  if (!Array.isArray(list) || !list.length) return null;
  const from = now - mins * MIN;
  let anchor = null; const inside = [];
  for (const s of list) {
    if (s[0] <= from) anchor = s;
    else if (s[0] <= now) inside.push(s);
  }
  const seq = anchor ? [anchor, ...inside] : inside;
  if (seq.length < 2) return seq.length && anchor ? { d: 0, covered: mins, full: true } : null;
  let d = 0;
  for (let i = 1; i < seq.length; i++) { const x = seq[i][1] - seq[i - 1][1]; if (x > 0) d += x; }
  const covered = anchor ? mins : Math.max(1, Math.round((now - seq[0][0]) / MIN));
  return { d: Math.round(d * 100) / 100, covered, full: !!anchor };
}

/**
 * 사용량 기록기를 만든다 — dir(usage-trend.json 자리) · clock(시험용).
 *   돌려주는 것: { grow, flush(), … } — 아래 return의 메서드마다 주석.
 */
function createUsageTrend({ dir, clock = Date.now }) {
  const file = path.join(dir, 'usage-trend.json');
  let hist = {};
  try {
    // 모양이 맞는 것만 받음({ '계정:칸': [[시각, 값], …] }) — 파일이 깨졌어도 오류 없이 빈 기록에서 시작(12-12 검수)
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      for (const [k, l] of Object.entries(raw)) {
        if (!Array.isArray(l)) continue;
        const ok = l.filter((s) => Array.isArray(s) && Number.isFinite(s[0]) && Number.isFinite(s[1]));
        if (ok.length) hist[k] = ok;
      }
    }
  } catch { hist = {}; }
  let saveTimer = null;
  const save = () => { saveTimer = null; try { const tmp = `${file}.tmp`; fs.writeFileSync(tmp, JSON.stringify(hist)); fs.renameSync(tmp, file); } catch {} };

  function push(key, now, v) {
    if (!Number.isFinite(v)) return;
    const l = hist[key] || (hist[key] = []);
    const last = l[l.length - 1];
    // 같은 값이 이어지면 마지막 시각만 늦춤(기록이 쌓이지 않게) — 단 앞 기록과의 사이를 잃지 않게 두 개는 남김
    if (last && last[1] === v && l.length >= 2 && l[l.length - 2][1] === v) last[0] = now;
    else l.push([now, v]);
    while (l.length && now - l[0][0] > KEEP_MS) l.shift();
  }

  return {
    grow,
    /** 끝낼 때: 미뤄 둔 저장을 바로 */
    flush() { if (saveTimer) { clearTimeout(saveTimer); save(); } },
    /** 상태를 받을 때마다 */
    update(state) {
      const now = clock();
      for (const a of state?.accounts || []) {
        const u = a.usage || {};
        for (const k of KEYS) if (u[k]?.state === 'ok') push(`${a.id}:${k}`, now, Math.round(Number(u[k].percent) * 10) / 10);
        if (a.api?.state === 'ok' && Number.isFinite(a.api.monthCents)) push(`${a.id}:api`, now, a.api.monthCents);
      }
      // 없어진 계정 기록 정리
      const ids = new Set((state?.accounts || []).map((a) => String(a.id)));
      for (const k of Object.keys(hist)) if (!ids.has(k.split(':')[0])) delete hist[k];
      if (!saveTimer) saveTimer = setTimeout(save, 3000);
    },
    /**
     * 화면에 줄 값: { mins, acc: { id: { session, weekly, fable, api } }, recent: [{ mins, acc: { id: grow 결과 } }] }
     *   mins: 막대의 '늘어난 사용량' 구간(0 = 끔 → acc 비움) · spans: 추가 API '최근 사용량' 줄마다 구간(분)
     */
    info(mins, spans = []) {
      const now = clock(), acc = {};
      if (mins > 0) {
        for (const k of Object.keys(hist)) {
          const [id, key] = k.split(':');
          const g = grow(hist[k], mins, now);
          if (g) (acc[id] || (acc[id] = {}))[key] = g;
        }
      }
      const recent = (Array.isArray(spans) ? spans : []).filter((m) => m > 0).map((m) => {
        const a = {};
        for (const k of Object.keys(hist)) {
          const [id, key] = k.split(':');
          if (key !== 'api') continue;
          const g = grow(hist[k], m, now);
          if (g) a[id] = g;
        }
        return { mins: m, acc: a };
      });
      return { mins: mins > 0 ? mins : 0, acc, recent };
    },
  };
}

module.exports = { createUsageTrend, grow };
