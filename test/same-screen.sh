#!/bin/bash
# 같은 화면 시험 — 코드를 정리한 뒤 화면이 한 픽셀도 달라지지 않았는지 본다(리눅스 xvfb).
#   bash test/same-screen.sh <정리 전 소스 폴더> <정리 뒤 소스 폴더> [결과 폴더]
#   두 소스를 같은 시각 · 같은 가짜 상태 · 움직임 끔으로 찍고(test/same-screen-main.js) 사진을 픽셀 단위로 견줌(test/same-screen-compare.py).
#   찍는 조건: 테마 기본 · 유리 × 어둡게 · 밝게 (+ 기본 어둡게 흑백) × 창 폭 700 · 1100 · 1600 × 장면 16(칸 판 · 설정 갈래 12 · 보기 판 · 칸 메뉴 · 테마 메뉴)
#   결과 끝 줄 '다른 사진: 0'이어야 함. 다르면 그 사진 둘과 차이 그림(diff_*.png)이 결과 폴더에 남음.
#   ※ 찍는 쪽(이 폴더의 same-screen-main.js · preview-preload.js)은 늘 이 스크립트가 있는 소스의 것을 씀 — 두 소스에 같은 가짜 상태를 주려고.
#   ※ 로캘이 UTF-8이 아니면 한글 경로의 preload가 안 실림 → 아래에서 잡음. 소스 폴더는 ASCII 경로를 권함.
case "$(locale charmap 2>/dev/null)" in UTF-8) ;; *) export LC_ALL=C.UTF-8 ;; esac
HERE="$(cd "$(dirname "$0")" && pwd)"
A="$(cd "$1" && pwd)"; B="$(cd "$2" && pwd)"; OUT="${3:-/tmp/same-screen}"
rm -rf "$OUT"; mkdir -p "$OUT/a" "$OUT/b"
run() {   # $1 = 소스, $2 = 사진 폴더
  for combo in "basic dark 0" "basic light 0" "glass dark 0" "glass light 0" "basic dark 1"; do
    set -- "$1" "$2" $combo
    for w in 700 1100 1600; do
      SAME_APP="$1" SAME_OUT="$2" SAME_LOOK=$3 SAME_MODE=$4 SAME_MONO=$5 SAME_W=$w SAME_H=820 SAME_NOW=1797300000000 PREVIEW_NOW=1797300000000 \
        PREVIEW_SETTINGS="{\"look\":\"$3\",\"mode\":\"$4\",\"mono\":$([ "$5" = 1 ] && echo true || echo false),\"cardScale\":1.45}" \
        timeout 120 xvfb-run -a -s "-screen 0 1920x1200x24" "$HERE/../node_modules/.bin/electron" --no-sandbox "$HERE/same-screen-main.js" 2>/dev/null | grep -E '찍음|장면|화면 오류\]' | head -5
    done
  done
}
echo "== 정리 전: $A"; run "$A" "$OUT/a"
echo "== 정리 뒤: $B"; run "$B" "$OUT/b"
python3 "$HERE/same-screen-compare.py" "$OUT/a" "$OUT/b" "$OUT"
