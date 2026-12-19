/**
 * 처음 설치 때 모니터 크기를 보고 고르는 기본값 — 지금은 '칸 크기'(설정 cardScale) 하나.
 * 무엇을 하나: 앱이 보는 화면 크기(배율을 뺀 논리 크기 — Electron display.size)에 맞는 칸 크기를 돌려준다.
 * 왜 있나: 12-17 '기본 설정 맞추기' 시안에서 흔한 모니터 열다섯 가지마다 칸 크기를 직접 골라 저장함(아래 표가 그 값 그대로).
 * 누가 부르나: main.js — 설정 파일이 없던 새 설치(store.fresh)에서 한 번만. 이미 쓰던 PC의 칸 크기는 건드리지 않는다.
 * 조심할 것: 처음 한 번만 고른다. 그 뒤 창을 다른 모니터로 옮겨도 다시 고르지 않는다(칸 크기는 설정 하나 — 모니터마다 따로 두려면 설정 꼴부터 바꿔야 함).
 */
/** 고른 값: '가로x세로'(논리 크기) → 칸 크기. 'auto' = 자동 */
const SCALE_BY_SIZE = Object.freeze({
  '1280x720': 0.7,    // 13.3인치 FHD 150%
  '1280x800': 0.85,   // 14인치 FHD+ 150%
  '1440x900': 0.7,    // 맥북 에어 13
  '1512x982': 0.7,    // 맥북 프로 14
  '1536x864': 0.85,   // 15.6인치 FHD 125%
  '1707x1067': 'auto', // 16인치 QHD+ 150%
  '1728x1117': 0.85,  // 맥북 프로 16
  '1920x1080': 1,     // 15.6 · 24 · 27인치 FHD 100%
  '2048x1280': 1.15,  // 17인치 QHD+ 125%
  '2560x1440': 1.3,   // 27 · 32인치 QHD 100% · 4K 150%
  '3072x1728': 1.3,   // 32 · 43인치 4K 125%
  '3440x1440': 1.3,   // 34인치 울트라와이드
  '3840x2160': 1.5,   // 43인치 4K 100%
  '5120x1440': 1.3,   // 49인치 슈퍼 울트라와이드
  '1440x2560': 0.9,   // 27인치 4K 세로 150%
});
/**
 * 그 화면 크기의 칸 크기 — 표에 있으면 그 값, 없으면 가로 · 세로가 가장 가까운 줄의 값.
 * @param {{width:number,height:number}} size 논리 화면 크기
 * @returns {number|'auto'}
 */
function firstCardScale(size) {
  const w = Math.round(Number(size?.width) || 0), h = Math.round(Number(size?.height) || 0);
  if (!(w > 0 && h > 0)) return 'auto';
  const hit = SCALE_BY_SIZE[`${w}x${h}`];
  if (hit !== undefined) return hit;
  let best = 'auto', bestD = Infinity;
  for (const [k, v] of Object.entries(SCALE_BY_SIZE)) {
    const [kw, kh] = k.split('x').map(Number);
    const d = (kw - w) ** 2 + (kh - h) ** 2;
    if (d < bestD) { bestD = d; best = v; }
  }
  return best;
}
module.exports = { firstCardScale, SCALE_BY_SIZE };
