#!/bin/bash
# tools/mk-win-setup.sh — 윈도우 설치 프로그램(PitwAll-Setup.exe — 12-19 영문 이름) 만들기. electron-builder --win dir 로 만든 dist/win-unpacked 를 묶음.
#   쓰는 법: bash tools/mk-win-setup.sh [win-unpacked 폴더] [만들 exe]   (makensis 필요 — 우분투: apt install nsis)
set -e
cd "$(dirname "$0")/.."
SRC="$(readlink -f "${1:-dist/win-unpacked}")"
OUT="$(readlink -f -m "${2:-dist/PitwAll-Setup.exe}")"
VER="$(node -p "require('./package.json').version")"
[ -f "$SRC/AIHub.exe" ] || { echo "win-unpacked가 없어요: $SRC"; exit 1; }
LC_ALL=C.UTF-8 LANG=C.UTF-8 makensis -V2 -DSRC="$SRC" -DOUT="$OUT" -DVER="$VER" -DRES="$(pwd)/build_res/installer" build_res/installer/aihub-setup.nsi
ls -la "$OUT"
