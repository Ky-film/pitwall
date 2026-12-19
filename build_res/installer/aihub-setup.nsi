; ============================================================================
; build_res/installer/aihub-setup.nsi — PitwAll(옛 이름 AI 허브) 윈도우 설치 프로그램(마법사형)
;   12-19 이름 · 로고 바꿈: 보이는 이름 PitwAll · 왼쪽 세로 그림 side.bmp · 아이콘 pitwail.ico · 서명 by KY_Film (그림은 tools/logo/build.py)
;     설치 폴더(%LOCALAPPDATA%\Programs\AI 허브)와 실행 파일 이름(AIHub.exe) · 앱 목록 열쇠(AIHub)는 속 이름이라 그대로 — 업데이트 · MCP 등록이 이 경로를 씀
;   12-19 · 고른 꼴: 마법사형(다음 → 설치 → 마침)
;   전에는 원드라이브의 설치.cmd(검은 창)가 zip을 풀어 robocopy로 덮었음. 하는 일은 같게:
;     켜져 있는 앱 끄기 → 설치 폴더를 비우고 새 판 넣기 → 시작 메뉴 · 바탕화면 바로가기 → 켜기
;   + 윈도우 '앱 목록'에서 지울 수 있게 지우기 프로그램과 등록 정보를 남김.
;   설치 자리는 전과 같은 %LOCALAPPDATA%\Programs\AI 허브(관리자 권한 없이). 로그인 정보는 %APPDATA%\ClaudeUsage에 따로 있어 그대로.
;
; 만드는 법(리눅스에서도 됨 — electron-builder의 nsis 대상은 지우기 프로그램을 만들 때 wine이 필요해 이 파일을 따로 씀):
;   makensis -DSRC=<win-unpacked 폴더> -DOUT=<만들 exe> -DVER=1.0.0 build_res/installer/aihub-setup.nsi
;   (tools/mk-win-setup.sh가 부름)
;   12-19 영어판: 처음에 언어를 고름(한국어 · English) — 설치 화면 글이 그 언어로, 고른 언어는 앱 설정 폴더의
;     install-lang.txt('ko' · 'en')에 남겨 앱이 처음 켤 때 설정 언어로 옮김(src/main/lang.js). 글은 아래 LangString 두 벌.
; 조심할 것: 이 파일은 UTF-8(BOM 없음)로 저장. 설치 폴더를 통째로 비우므로 InstallDir은 고정(폴더 고르는 화면 없음).
; ============================================================================
Unicode true
!include "MUI2.nsh"
!include "LogicLib.nsh"

!ifndef SRC
  !error "SRC(win-unpacked 폴더)를 -DSRC=로 주세요"
!endif
!ifndef OUT
  !define OUT "PitwAll-Setup.exe"   ; 12-19 릴리스 파일 이름을 영문으로(깃허브가 빈칸 · 글자를 바꿔 올리는 일을 피함)
!endif
!ifndef RES   ; 아이콘 · 세로 그림이 있는 폴더(절대 경로 — 상대 경로로는 makensis가 아이콘을 못 엶, 12-19). tools/mk-win-setup.sh가 줌
  !define RES "${__FILEDIR__}"
!endif
!ifndef VER
  !define VER "1.0.0"
!endif

!define APPNAME "PitwAll"
!define UNINST "PitwAll 지우기.exe"
!define EXE "AIHub.exe"
!define UNKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\AIHub"

Name "${APPNAME}"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\AI 허브"
RequestExecutionLevel user
ManifestDPIAware true   ; 화면 배율(150% 등)에서 창을 통째로 늘려 글씨가 흐리던 것(12-19 시험) → 글씨를 배율대로 또렷하게
SetCompressor /SOLID lzma
BrandingText "PitwAll ${VER} · by KY_Film"   ; 설치 창 아래쪽 줄 — 서명(12-19)
VIProductVersion "${VER}.0"
VIAddVersionKey /LANG=1042 "ProductName" "${APPNAME}"
VIAddVersionKey /LANG=1042 "FileDescription" "PitwAll 설치"
VIAddVersionKey /LANG=1042 "FileVersion" "${VER}"
VIAddVersionKey /LANG=1042 "CompanyName" "KY_Film"
VIAddVersionKey /LANG=1042 "LegalCopyright" "KY_Film"

!define MUI_ABORTWARNING
; 아이콘 · 왼쪽 세로 그림(164×314, 첫 · 마지막 화면) — 12-19, AGENTS 800 · 가운데
!define MUI_ICON "${RES}/pitwail.ico"
!define MUI_UNICON "${RES}/pitwail.ico"
!define MUI_WELCOMEFINISHPAGE_BITMAP "${RES}/side.bmp"   ; 328×628(2배) — NSIS가 칸 크기에 맞춰 줄여 넣음
!define MUI_WELCOMEPAGE_TITLE "$(T_WELCOME_TITLE)"
!define MUI_WELCOMEPAGE_TEXT "$(T_WELCOME_TEXT)"
!define MUI_COMPONENTSPAGE_NODESC
!define MUI_FINISHPAGE_TITLE "$(T_FINISH_TITLE)"
!define MUI_FINISHPAGE_TEXT "$(T_FINISH_TEXT)"
!define MUI_FINISHPAGE_RUN "$INSTDIR\${EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "$(T_RUN)"
; 처음 언어 고르는 작은 창 — 늘 보임(컴퓨터 언어가 먼저 골라져 있음). 고른 것은 지우기 프로그램도 씀
!define MUI_LANGDLL_ALWAYSSHOW
!define MUI_LANGDLL_WINDOWTITLE "Language / 언어"
!define MUI_LANGDLL_INFO "Choose a language for PitwAll.$\r$\nPitwAll에 쓸 언어를 골라 주세요."
!define MUI_LANGDLL_REGISTRY_ROOT "HKCU"
!define MUI_LANGDLL_REGISTRY_KEY "Software\PitwAll"
!define MUI_LANGDLL_REGISTRY_VALUENAME "InstallerLanguage"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Korean"    ; 첫째가 기본
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_RESERVEFILE_LANGDLL

; ── 설치 화면 글 두 벌(한국어 · 영어) ─────────────────────────────
LangString T_WELCOME_TITLE ${LANG_KOREAN} "PitwAll 설치"
LangString T_WELCOME_TITLE ${LANG_ENGLISH} "Install PitwAll"
LangString T_WELCOME_TEXT ${LANG_KOREAN} "PitwAll을 이 PC에 설치하거나 새 판으로 바꿔요.$\r$\n$\r$\n· 켜져 있는 PitwAll은 설치하는 동안 잠깐 꺼져요.$\r$\n· 로그인해 둔 계정과 설정은 그대로 남아요.$\r$\n$\r$\n'다음'을 눌러 주세요.$\r$\n$\r$\n$\r$\nby KY_Film"
LangString T_WELCOME_TEXT ${LANG_ENGLISH} "This installs PitwAll on this PC, or updates it to the new version.$\r$\n$\r$\n· If PitwAll is running, it closes briefly during setup.$\r$\n· Your signed-in accounts and settings stay as they are.$\r$\n$\r$\nClick Next to continue.$\r$\n$\r$\n$\r$\nby KY_Film"
LangString T_FINISH_TITLE ${LANG_KOREAN} "다 됐어요"
LangString T_FINISH_TITLE ${LANG_ENGLISH} "All set"
LangString T_FINISH_TEXT ${LANG_KOREAN} "PitwAll을 설치했어요. 다음부터는 시작 메뉴나 바탕화면의 'PitwAll'로 켜면 돼요."
LangString T_FINISH_TEXT ${LANG_ENGLISH} "PitwAll is installed. From now on, open it from PitwAll in the Start menu or on the desktop."
LangString T_RUN ${LANG_KOREAN} "PitwAll 바로 켜기"
LangString T_RUN ${LANG_ENGLISH} "Open PitwAll now"
LangString T_SEC_APP ${LANG_KOREAN} "PitwAll (꼭 필요)"
LangString T_SEC_APP ${LANG_ENGLISH} "PitwAll (required)"
LangString T_SEC_DESK ${LANG_KOREAN} "바탕화면 바로가기"
LangString T_SEC_DESK ${LANG_ENGLISH} "Desktop shortcut"
LangString T_STOPPING ${LANG_KOREAN} "켜져 있는 PitwAll을 끄는 중..."
LangString T_STOPPING ${LANG_ENGLISH} "Closing PitwAll..."
LangString T_CLEANING ${LANG_KOREAN} "앞 판 지우는 중..."
LangString T_CLEANING ${LANG_ENGLISH} "Removing the previous version..."

Function .onInit
  !insertmacro MUI_LANGDLL_DISPLAY
FunctionEnd
Function un.onInit
  !insertmacro MUI_UNGETLANGUAGE
FunctionEnd

; 켜져 있는 AI 허브(옛 이름 AIUsage · ClaudeUsage 포함)를 끔 — 파일이 잠겨 덮어쓰지 못하는 것을 막음
!macro StopApp
  nsExec::Exec 'taskkill /F /IM AIHub.exe'
  Pop $0
  nsExec::Exec 'taskkill /F /IM AIUsage.exe'
  Pop $0
  nsExec::Exec 'taskkill /F /IM ClaudeUsage.exe'
  Pop $0
  Sleep 1500
!macroend

Section "$(T_SEC_APP)" SecApp
  SectionIn RO
  DetailPrint "$(T_STOPPING)"
  !insertmacro StopApp
  ; 앞 판 파일을 지우고 새로 넣음(전 설치.cmd의 robocopy /MIR와 같은 결과 — 옛 판에만 있던 파일이 남지 않게)
  ${If} ${FileExists} "$INSTDIR\${EXE}"
    DetailPrint "$(T_CLEANING)"
    RMDir /r "$INSTDIR"
  ${EndIf}
  SetOutPath "$INSTDIR"
  File /r "${SRC}\*.*"
  WriteUninstaller "$INSTDIR\${UNINST}"

  ; 고른 언어를 앱에 알림 — 설정 폴더(%APPDATA%\ClaudeUsage)의 쪽지. 앱이 처음 켤 때 읽어 설정 언어로 옮기고 지움(src/main/lang.js)
  CreateDirectory "$APPDATA\ClaudeUsage"
  FileOpen $1 "$APPDATA\ClaudeUsage\install-lang.txt" w
  ${If} $LANGUAGE == ${LANG_KOREAN}
    FileWrite $1 "ko"
  ${Else}
    FileWrite $1 "en"
  ${EndIf}
  FileClose $1

  ; 시작 메뉴 — 이름을 PitwAll로(12-19). 앞 설치가 만든 옛 이름 바로가기는 지워 둘이 겹치지 않게
  Delete "$SMPROGRAMS\AI 허브.lnk"
  Delete "$SMPROGRAMS\경일 AI 허브.lnk"
  CreateShortcut "$SMPROGRAMS\${APPNAME}.lnk" "$INSTDIR\${EXE}"

  ; 윈도우 설정 › 앱 목록에 보이게
  WriteRegStr HKCU "${UNKEY}" "DisplayName" "${APPNAME}"
  WriteRegStr HKCU "${UNKEY}" "DisplayVersion" "${VER}"
  WriteRegStr HKCU "${UNKEY}" "Publisher" "KY_Film"
  WriteRegStr HKCU "${UNKEY}" "DisplayIcon" "$INSTDIR\${EXE}"
  WriteRegStr HKCU "${UNKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNKEY}" "UninstallString" '"$INSTDIR\${UNINST}"'
  WriteRegDWORD HKCU "${UNKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNKEY}" "NoRepair" 1
SectionEnd

Section "$(T_SEC_DESK)" SecDesk
  Delete "$DESKTOP\AI 허브.lnk"          ; 앞 설치가 만든 옛 이름 바로가기
  Delete "$DESKTOP\경일 AI 허브.lnk"
  CreateShortcut "$DESKTOP\${APPNAME}.lnk" "$INSTDIR\${EXE}"
SectionEnd

; 지우기: 프로그램 · 바로가기 · 앱 목록 등록만. 로그인 정보 · 설정(%APPDATA%\ClaudeUsage)은 남김 — 다시 깔면 그대로 이어 씀
Section "Uninstall"
  !insertmacro StopApp
  Delete "$SMPROGRAMS\${APPNAME}.lnk"
  Delete "$DESKTOP\${APPNAME}.lnk"
  Delete "$SMPROGRAMS\AI 허브.lnk"
  Delete "$SMPROGRAMS\경일 AI 허브.lnk"
  Delete "$DESKTOP\AI 허브.lnk"
  Delete "$DESKTOP\경일 AI 허브.lnk"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "${UNKEY}"
SectionEnd
