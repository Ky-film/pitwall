#!/bin/bash
# 경우의 수 훑기 — 화면 크기(다섯) × 상태 조합(씨앗마다) × 아무 차례의 동작. 리눅스(xvfb)에서: bash test/fuzz-layout.sh
#   동작 하나가 끝날 때마다 재는 것: 화면 오류 · 칸 겹침 · 밖으로 나감 · 글 넘침 · 칸 수와 상태 · 방 화면 자리 · 창이 화면 안 · 0.5초 뒤에도 같은지.
#   결과: 맨 끝 '걸린 경우: 0'이어야 함. 걸리면 그 줄의 '화면:씨앗@동작 번호'로 다시 낸다:
#     bash test/fuzz-layout.sh --one 1280x720:1003 --steps 17 --shot-all      # 17째 동작까지만 같은 차례로, 동작마다 사진
#   자주 쓰는 것:
#     bash test/fuzz-layout.sh                         # 모두(화면 5 × 씨앗 20 × 동작 50 = 5,000개 — 둘씩 같이 돌려 50분쯤)
#     bash test/fuzz-layout.sh --seeds 4 --steps 40    # 빨리(800개 — 9분쯤)
#     bash test/fuzz-layout.sh --pins                  # Higgsfield 칸 자리 전수 검사(실제 화면에서 — 6분쯤). 규칙만 빨리: node test/board-place.test.js
#     FUZZ_OUT=<폴더> …                                # 결과 폴더(기본 /tmp/fuzz-layout)
#   자세한 인자 · 상태 조합을 정하는 법은 test/fuzz-run.js, 동작 목록과 재는 규칙은 test/fuzz-driver.js · test/fuzz-probe.js 머리 주석.
cd "$(dirname "$0")/.."
exec node test/fuzz-run.js --out "${FUZZ_OUT:-/tmp/fuzz-layout}" "$@"
