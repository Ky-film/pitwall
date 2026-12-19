'use strict';
/**
 * characters.js — 캐릭터 위젯 그림 정보 (12-12 총지휘 '캐릭터 위젯 틀')
 *
 * 자산 꼴 (총지휘가 같은 자리에 표정별 그림을 덮어씀):
 *   assets/characters/<id>/<mood>.png     mood = normal · warn · limit · login · blink(눈 감은 깜빡임) (없으면 normal로 대체)
 *   assets/characters/<id>/<mood>@f.png   보는 방향(12-12): 이름 그대로 = r(화면 왼쪽을 조금 향함) · @f 정면 · @l 화면 오른쪽을 조금 향함
 *   assets/characters/<id>/<mood>_glow.png 빛날 부분만 흰색·나머지 투명, 그림과 같은 크기 (방향은 <mood>@f_glow.png)
 *                                           (없으면 같은 방향 normal_glow, 그것도 없으면 빛 없음)
 *   assets/characters/<id>/screen.json    { "w":그림폭, "h":그림높이, "quad":[[x,y]×4 위왼·위오·아래오·아래왼],
 *                                           "hot": { "lamps":[[x,y]…], "fold":[x,y], "dial":[x,y] } (선택),
 *                                           "crop": {x,y,w,h} (선택 — 없으면 그림의 불투명한 곳을 재서 정함 · 모든 방향 그림의 합),
 *                                           "views": { "f":{quad,hot}, "l":{quad,hot}, "rf"·"fl"(사이 각도) } (선택 — 방향 그림의 화면 칸·누름 자리) }
 *
 * 화면(widget.js)은 file:// 에서 JSON을 fetch로 못 읽고(크롬 규칙) 그림 픽셀도 못 읽어서(캔버스 오염),
 *   main이 여기서 읽어 { w, h, quad, crop, hot, moods:{키: 상대 주소}, glows:{키: 상대 주소}, views:{r,f?,l?:{quad,hot}} } 로 건넨다.
 *   키 = mood + (방향이 r가 아니면 '@f'·'@l'). 방향은 screen.json views에 칸 자리가 있고 normal@방향 그림이 있을 때만 views에 넣는다.
 *   crop = 그림의 알파 경계(투명 여백 제거) + 아래쪽만 6% 여백(그림자 자리). 화면은 crop만 보이게 놓고
 *   quad·hot·빛 가림판도 같은 좌표계라 같은 만큼 옮겨 맞춘다(widget-character.js).
 *
 * 누가 부르나: src/widget/ipc.js(widget:character — 위젯 창이 캐릭터 정보를 화면에 넘김).
 * 조심할 것: 그림 파일 이름 꼴(<mood>@f.png · _glow)은 총지휘가 덮어쓰는 약속 — 바꾸면 그림이 안 뜬다. 좌표는 renderer/widget-character.js와 같은 계를 쓴다.
 */
const fs = require('fs');
const path = require('path');

/** 고를 수 있는 캐릭터 — 배터리 하나(12-16 00:31. 텔레비전은 뺌 — 그림 · 소스 백업: 개발일지 작업 1.66. 그 앞 12-15: 젤리·모래시계 뺌) — 넘기기 축(axis)은 화면 쪽 표(widget-character.js CHAR_META)에 */
const CHARACTERS = [
  { id: 'battery', label: '배터리' },
];
const CHAR_IDS = CHARACTERS.map((c) => c.id);
const MOODS = ['normal', 'warn', 'limit', 'login', 'blink',
  // 12-12 07:2x 상황별 새 표정: 집중(일하는 중) · 기쁨(답 옴·충전) · 놀람(50~70%) · 졸림(10분 조용)
  'focus', 'happy', 'surprised', 'sleepy',
  // 중간 그림(r 방향만): 뜬 눈을 반쯤 감은 모습 — 표정이 바뀔 때 A → A-half → B-half → B로 거쳐 감
  'normal-half', 'warn-half', 'surprised-half', 'focus-half', 'sleepy-half'];
// rf·fl = 사이 각도(12-13 04:40) — 돌 때 r → rf → f → fl → l 로 거쳐 감(평소 표정·깜빡임만 있음)
const VIEWS = ['r', 'rf', 'f', 'fl', 'l'];
const sfx = (v) => (v === 'r' ? '' : `@${v}`);
const ALPHA_MIN = 24;   // 이보다 진한 픽셀까지를 그림으로 봄(아주 옅은 그림자 끝은 잘림)
const BODY_ALPHA = 200;  // 몸 상자: 이보다 진한 곳만(그림자는 옅어서 빠짐)
const CROP_SIDE = 2;    // 옆·위 여백(px)
const CROP_BOTTOM = 0.06;   // 아래 여백 = 잘라 낸 높이의 6% (그림자)

const cache = new Map();   // id → { key, info }

const num = (v) => Number.isFinite(Number(v)) ? Number(v) : null;
const point = (p) => (Array.isArray(p) && num(p[0]) !== null && num(p[1]) !== null ? [num(p[0]), num(p[1])] : null);

/** hot 자리 검사 — 모르는 이름도 점이면 넘겨 줌(화면이 아는 것만 씀) */
function cleanHot(hot) {
  if (!hot || typeof hot !== 'object') return {};
  const out = {};
  for (const [k, v] of Object.entries(hot)) {
    if (point(v)) out[k] = point(v);
    else if (Array.isArray(v)) { const pts = v.map(point).filter(Boolean); if (pts.length) out[k] = pts; }
  }
  return out;
}

/**
 * PNG의 불투명한 곳 상자(그림 좌표). nativeImage BGRA 비트맵으로 잼
 *   min: 이보다 진한 픽셀만 · pad: 여백을 붙일지(crop은 붙임, 몸 상자는 안 붙임)
 */
function alphaBox(file, w, h, min = ALPHA_MIN, pad = true) {
  try {
    const { nativeImage } = require('electron');
    const img = nativeImage.createFromPath(file);
    if (img.isEmpty()) return null;
    const { width, height } = img.getSize();
    const bmp = img.toBitmap();
    let x0 = width, y0 = height, x1 = -1, y1 = -1;
    for (let y = 0; y < height; y++) {
      const row = y * width * 4;
      for (let x = 0; x < width; x++) {
        if (bmp[row + x * 4 + 3] > min) {
          if (x < x0) x0 = x; if (x > x1) x1 = x;
          if (y < y0) y0 = y; if (y > y1) y1 = y;
        }
      }
    }
    if (x1 < 0) return null;
    const sx = w / width, sy = h / height;   // 그림 크기가 screen.json의 w·h와 다르면 그 좌표로
    if (!pad) return { x: x0 * sx, y: y0 * sy, w: (x1 + 1 - x0) * sx, h: (y1 + 1 - y0) * sy };
    const bx = Math.max(0, x0 - CROP_SIDE), by = Math.max(0, y0 - CROP_SIDE);
    const ex = Math.min(width, x1 + 1 + CROP_SIDE), ey = Math.min(height, y1 + 1 + Math.round((y1 - y0) * CROP_BOTTOM));
    return { x: bx * sx, y: by * sy, w: (ex - bx) * sx, h: (ey - by) * sy };
  } catch { return null; }
}

/** 캐릭터 하나의 정보. 그림이 없으면 null(화면은 목록 모양으로 돌아감) */
function characterInfo(assetsDir, id) {
  if (!CHAR_IDS.includes(id)) id = 'battery';
  const dir = path.join(assetsDir, 'characters', id);
  let meta;
  try { meta = JSON.parse(fs.readFileSync(path.join(dir, 'screen.json'), 'utf8')); } catch { return null; }
  const w = num(meta.w), h = num(meta.h);
  const quad = Array.isArray(meta.quad) ? meta.quad.map(point) : [];
  if (!w || !h || quad.length !== 4 || quad.some((p) => !p)) return null;

  const moods = {}, glows = {};
  let key = fs.statSync(path.join(dir, 'screen.json')).mtimeMs;
  const rel = (name) => {
    try { return `../assets/characters/${id}/${name}?v=${Math.round(fs.statSync(path.join(dir, name)).mtimeMs)}`; }   // 덮어쓰면 새 그림으로
    catch { return null; }
  };
  for (const v of VIEWS) {
    for (const m of MOODS) {
      const k = m + sfx(v);
      const u = rel(`${k}.png`);
      if (u) moods[k] = u;           // 없는 표정은 normal로, 없는 방향은 r로(화면 쪽에서)
      const g = rel(`${k}_glow.png`);
      if (g) glows[k] = g;           // 없는 빛 가림판은 같은 방향 normal_glow로(그것도 없으면 빛 없음)
      key += `|${u}|${g}`;
    }
  }
  if (!moods.normal) return null;
  const quadOf = (q) => (Array.isArray(q) ? q.map(point) : []);
  const views = { r: { quad, hot: cleanHot(meta.hot) } };
  for (const v of ['rf', 'f', 'fl', 'l']) {
    const vq = quadOf(meta.views?.[v]?.quad);
    if (vq.length === 4 && !vq.some((p) => !p) && moods[`normal${sfx(v)}`]) views[v] = { quad: vq, hot: cleanHot(meta.views[v].hot) };
  }

  const hit = cache.get(id);
  if (hit && hit.key === key) return hit.info;
  const c = meta.crop && num(meta.crop.w) ? { x: num(meta.crop.x) || 0, y: num(meta.crop.y) || 0, w: num(meta.crop.w), h: num(meta.crop.h) || h } : null;
  const crop = c || alphaBox(path.join(dir, 'normal.png'), w, h) || { x: 0, y: 0, w, h };
  // 몸 상자: 바닥 그림자(옅음)를 뺀 진한 곳 — 모든 방향의 합. 위젯을 화면 모서리에 붙일 때 이것만 화면 안에 두고
  //   투명한 여백·그림자는 화면 밖으로 나가도 됨 (12-12 06:32)
  let body = null;
  for (const v of VIEWS) {
    const b = alphaBox(path.join(dir, `normal${sfx(v)}.png`), w, h, BODY_ALPHA, false);
    if (!b) continue;
    if (!body) body = { ...b };
    else {
      const x1 = Math.max(body.x + body.w, b.x + b.w), y1 = Math.max(body.y + body.h, b.y + b.h);
      body.x = Math.min(body.x, b.x); body.y = Math.min(body.y, b.y); body.w = x1 - body.x; body.h = y1 - body.y;
    }
  }
  const info = { id, w, h, quad, crop, body: body || crop, hot: views.r.hot, moods, glows, views };
  cache.set(id, { key, info });
  return info;
}

module.exports = { CHARACTERS, CHAR_IDS, MOODS, VIEWS, characterInfo };
