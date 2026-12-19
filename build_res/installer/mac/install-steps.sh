#!/bin/bash
# build_res/installer/mac/install-steps.sh — 맥 설치 앱('PitwAll Installer.app', 옛 이름 PitwAll 설치.app · AI 허브 설치.app)이 한 단계씩 부르는 일. 12-19
#   전 설치_맥.command(터미널 창)와 하는 일은 같음: 옛 판 끄기 → 압축 풀기 → /Applications(쓸 수 없으면 ~/Applications)의 AIHub.app 바꾸기
#   → 맥 보안 표시(격리) 지우고 이 맥 전용 임시 서명 → 키체인 안내가 필요한지 → 켜기.
#   쓰는 법: install-steps.sh <단계> <설치 앱이 있는 폴더> [ko|en]   — 셋째는 설치 앱에서 고른 언어(12-19 영어판, 없으면 ko). 실패하면 사람이 읽을 까닭을 stderr에 쓰고 1로 끝남(설치 앱이 알림 창으로 보여 줌)
#   로그인 정보는 ~/Library/Application Support/ClaudeUsage 에 따로 있어 그대로 남음.
STEP="$1"; DIR="$2"; LNG="${3:-ko}"
SRC="$DIR/PitwAll-Mac.zip"; [ -f "$SRC" ] || SRC="$DIR/PitwAll_맥.zip"; [ -f "$SRC" ] || SRC="$DIR/AI허브_맥.zip"   # 12-19 영문 이름 — 옛 이름 zip도 받음
T="/tmp/aihub_install_$(id -u)"
DEST_DIR="/Applications"; [ -w "$DEST_DIR" ] || DEST_DIR="$HOME/Applications"
APP="$DEST_DIR/AIHub.app"                 # 파일 이름은 영문 — 한글 이름이면 켜자마자 꺼졌음(12-15). Finder에는 'PitwAll'로 보임(ko.lproj — 12-19 이름 바꿈). 키체인 항목 이름(SAFE_ITEM)은 속 이름이라 그대로
OLD_APP="$DEST_DIR/AI 허브.app"
SAFE_ITEM="AI 허브 Safe Storage"           # 앱(크로미움)이 로그인 쿠키를 잠그는 키체인 항목
die() { echo "$1" >&2; exit 1; }
# 알림 글 두 벌 — msg <한국어> <영어>: 고른 언어 쪽
msg() { if [ "$LNG" = en ]; then echo "$2"; else echo "$1"; fi; }

case "$STEP" in
  check)
    # 깃허브에서 Safari로 받으면 zip이 저절로 풀려 AIHub.app만 남음(12-19) — 그것도 받음
    [ -f "$SRC" ] || [ -d "$DIR/AIHub.app" ] || die "$(msg "같은 폴더에 설치 파일(PitwAll-Mac.zip)이 없어요. OneDrive가 아직 내려받는 중일 수 있어요. 잠시 뒤 다시 해 주세요." "The install file (PitwAll-Mac.zip) isn't in the same folder. OneDrive may still be downloading it. Please try again in a moment.")" ;;
  stop)
    # 켜져 있는 옛 판을 끔. osascript로 '끝내기'를 보내면 이 설치 앱이 'AI 허브를 제어하려 함' 허락을 물어서 신호(TERM)로 끔 — 앱은 정상 종료함
    if pgrep -x AIHub >/dev/null; then
      pkill -TERM -x AIHub
      for i in 1 2 3 4 5 6; do pgrep -x AIHub >/dev/null || break; sleep 1; done
      pkill -KILL -x AIHub 2>/dev/null; sleep 1
    fi ;;
  unzip)
    rm -rf "$T"; mkdir -p "$T" || die "$(msg "임시 폴더를 만들지 못했어요." "Couldn't create a temporary folder.")"
    if [ ! -f "$SRC" ] && [ -d "$DIR/AIHub.app" ]; then ditto "$DIR/AIHub.app" "$T/AIHub.app" || die "$(msg "풀린 앱을 옮기지 못했어요." "Couldn't copy the unzipped app.")"
    else unzip -q "$SRC" -d "$T" || die "$(msg "압축을 풀지 못했어요. 설치 파일이 다 내려받아졌는지 확인해 주세요." "Couldn't unzip the file. Make sure the install file has finished downloading.")"; fi
    [ -n "$(find "$T" -maxdepth 2 -name '*.app' -type d | head -1)" ] || die "$(msg "압축 안에 앱이 없어요." "There's no app inside the zip file.")" ;;
  move)
    NEW="$(find "$T" -maxdepth 2 -name '*.app' -type d | head -1)"
    [ -n "$NEW" ] || die "$(msg "풀어 둔 앱을 찾지 못했어요. 다시 해 주세요." "Couldn't find the unzipped app. Please try again.")"
    mkdir -p "$DEST_DIR" || die "$(msg "설치 폴더를 만들지 못했어요: $DEST_DIR" "Couldn't create the install folder: $DEST_DIR")"
    rm -rf "$APP"
    # 옛 한글 이름 앱이 있으면 지우지 않고 휴지통으로
    [ -d "$OLD_APP" ] && mv "$OLD_APP" "$HOME/.Trash/AI 허브 (옛 판 $(date +%m%d-%H%M%S)).app" 2>/dev/null
    mv "$NEW" "$APP" || die "$(msg "응용 프로그램 폴더에 넣지 못했어요. PitwAll이 아직 켜져 있으면 메뉴 막대 아이콘 › 끝내기 후 다시 해 주세요." "Couldn't move the app to Applications. If PitwAll is still running, quit it from the menu bar icon and try again.")"
    rm -rf "$T" ;;
  sign)
    xattr -cr "$APP" 2>/dev/null
    # 서명: 이 맥 전용 인증서 'PitwAll Local Signing'으로(12-19).
    #   임시 서명(-)은 판마다 서명이 달라 맥이 키체인 'AI 허브 Safe Storage'를 판마다 다시 물었음 → 늘 같은 인증서로 서명하면 처음 한 번만 물음.
    #   인증서가 없으면 여기서 한 번 만듦(이 맥의 로그인 키체인에만 — 개인 키는 밖으로 안 나감, 임시 파일은 바로 지움).
    #   이 설치 앱은 사용자 화면 세션에서 돌아 키체인에 넣을 수 있음(ssh로는 'User interaction is not allowed'로 막힘).
    #   만들기 · 서명이 안 되면 전처럼 임시 서명으로(설치는 멈추지 않음). 앱 안 업데이트(src/updater.js MAC_SH sign)도 같은 이름을 먼저 씀
    ID="PitwAll Local Signing"
    if ! security find-certificate -c "$ID" >/dev/null 2>&1; then
      W="$(mktemp -d "${TMPDIR:-/tmp}/pwsign.XXXX")"
      printf '[req]\ndistinguished_name=dn\nx509_extensions=ext\nprompt=no\n[dn]\nCN=%s\nO=KY_Film\n[ext]\nbasicConstraints=critical,CA:false\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=critical,codeSigning\nsubjectKeyIdentifier=hash\n' "$ID" > "$W/c.cnf"
      P="$(openssl rand -hex 16)"
      openssl req -x509 -newkey rsa:2048 -nodes -keyout "$W/k.pem" -out "$W/c.pem" -days 7300 -config "$W/c.cnf" >/dev/null 2>&1 \
        && openssl pkcs12 -export -inkey "$W/k.pem" -in "$W/c.pem" -name "$ID" -out "$W/id.p12" -passout "pass:$P" >/dev/null 2>&1 \
        && security import "$W/id.p12" -k "$HOME/Library/Keychains/login.keychain-db" -P "$P" -T /usr/bin/codesign >/dev/null 2>&1
      rm -rf "$W"
    fi
    if codesign --force --deep --sign "$ID" "$APP" >/dev/null 2>&1; then echo "signed-local"
    else codesign --force --deep --sign - "$APP" >/dev/null 2>&1 || echo "nosign"; fi ;;
  lang)
    # 고른 언어를 앱에 알림 — 설정 폴더의 쪽지. 앱이 처음 켤 때 읽어 설정 언어로 옮기고 지움(src/main/lang.js)
    SUP="$HOME/Library/Application Support/ClaudeUsage"
    mkdir -p "$SUP" && printf '%s' "$LNG" > "$SUP/install-lang.txt" ;;
  space)
    #  맥 — 윈도우에서 쓰던 폰·웹 칸을 이어 쓰도록 열쇠 파일을 처음 한 번만(이미 있으면 그대로)
    SUP="$HOME/Library/Application Support/ClaudeUsage"
    if [ -f "$DIR/my-space.json" ] && [ ! -f "$SUP/space.json" ]; then mkdir -p "$SUP" && cp "$DIR/my-space.json" "$SUP/space.json"; fi ;;
  keychain)
    # 이 맥에서 쓴 적이 있어 키체인 항목이 있으면, 켜자마자 키체인 암호 창이 두 번 뜸(본체 · 도우미) → 설치 앱이 먼저 알림
    security find-generic-password -s "$SAFE_ITEM" >/dev/null 2>&1 && echo yes || echo no ;;
  open)
    open "$APP" ;;
  *) die "모르는 단계: $STEP" ;;
esac
