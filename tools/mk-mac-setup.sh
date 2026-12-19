#!/bin/bash
# tools/mk-mac-setup.sh — 맥 설치 앱('PitwAll Installer.app' — 12-19 영문 이름) 만들기. 맥에서만(osacompile).
#   쓰는 법: bash tools/mk-mac-setup.sh "<만들 .app 경로>"   — 그 .app을 PitwAll-Mac.zip 과 같은 폴더에 두면 됨
#   맥에서 직접 만들면 인터넷에서 받은 표시(격리)가 없어 '확인되지 않은 개발자' 창 없이 열림. 다른 맥으로 옮기면 처음 한 번 우클릭 › 열기.
set -e
HERE="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${1:?만들 .app 경로를 주세요}"
rm -rf "$OUT"
osacompile -o "$OUT" "$HERE/build_res/installer/mac/installer.applescript"
cp "$HERE/build_res/installer/mac/install-steps.sh" "$OUT/Contents/Resources/install-steps.sh"
chmod +x "$OUT/Contents/Resources/install-steps.sh"
# 설치 앱 아이콘도 PitwAll 아이콘으로(12-19 — tools/logo/build.py가 만든 build_res/pitwail.icns). osacompile 기본 아이콘(applet.icns)을 덮어씀
[ -f "$HERE/build_res/pitwail.icns" ] && cp "$HERE/build_res/pitwail.icns" "$OUT/Contents/Resources/applet.icns"
# 새 맥의 osacompile은 아이콘을 Assets.car(CFBundleIconName)에서 먼저 찾아 applet.icns를 무시함 → 그 둘을 빼서 applet.icns가 쓰이게
if [ -f "$OUT/Contents/Resources/applet.icns" ]; then
  /usr/libexec/PlistBuddy -c "Delete :CFBundleIconName" "$OUT/Contents/Info.plist" 2>/dev/null || true
  rm -f "$OUT/Contents/Resources/Assets.car"
fi
xattr -cr "$OUT" 2>/dev/null || true   # OneDrive 안에서 만들면 붙는 속성이 있으면 서명이 실패함(12-19)
codesign --force --deep --sign - "$OUT" >/dev/null 2>&1 || true   # 파일을 더했으니 이 맥 전용 임시 서명을 다시
echo "만듦: $OUT"
