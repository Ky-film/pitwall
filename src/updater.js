/**
 * src/updater.js — 앱 업데이트: 새 판 확인 · 내려받기 · 바꿔 끼우기 (12-15 16:10)
 *
 * ▣ 흐름
 *   1) check(): 공개 주소의 판 정보(v.json)를 읽어 이 앱의 판(assets/build.json)보다 새로우면 'available'
 *   2) start(): 이 컴퓨터에 맞는 설치 파일(zip)을 임시 폴더에 내려받으며 sha256을 셈 → 판 정보의 값과 같아야 함
 *   3) 바꿔 끼우기: 작은 스크립트(윈도우 PowerShell · 맥 sh)를 임시 폴더에 쓰고 떼어서 돌린 뒤 앱을 끔.
 *      스크립트가 앱이 꺼지길 기다렸다가 → 지금 것을 보관하고 → 새것으로 바꾸고 → 다시 켬 → 잘 켜졌는지 기다림 → 안 켜지면 보관한 것으로 되돌림.
 *
 * ▣ 판 정보(v.json) — 판 만들 때 tools\판만들기 가 씀
 *   { "version": "0.7.14", "builtAt": 1797320000000, "notes": "바뀐 것 한두 줄", "notes_en": "(선택) 영어 요약",
 *     "asar": { "electron": "45.7.0", "sha256": "…64자", "size": 69117339,
 *               "parts": [ { "url": "https://github.com/…/releases/download/<꼬리표>/p00", "size": 10000000 }, … ] },
 *     "win": { "url": "…/w.zip", "sha256": "…", "size": 214404582 },   ← 있을 때만(앱 전체)
 *     "mac": { "url": "…/m.zip", "sha256": "…", "size": 186479720 } }
 *
 * ▣ 받는 길 둘 (12-15 17:32 — 올리는 쪽이 한 번에 10MB까지만 올릴 수 있어 조각으로)
 *   ① 알맹이만(asar): 앱의 코드·그림 묶음(resources/app.asar, 70MB쯤)만 조각(10MB씩)으로 받아 이어 붙임 — 윈도우·맥 같은 파일.
 *      바탕(Electron) 판이 판 정보의 것과 같을 때만. 대부분의 업데이트가 이 길.
 *   ② 앱 전체(win·mac zip): 바탕 판이 바뀌었을 때. 판 정보에 없으면 '설치 파일로 다시 설치' 안내만.
 *
 * ▣ 지키는 것
 *   - 내려받는 주소는 ALLOWED_PREFIXES(저장소 두 자리) 가운데 하나로 시작할 때만(판 정보가 바뀌어도 다른 곳에서 받지 않음) · sha256이 다르면 버림
 *   - 사용자가 '지금 업데이트'를 눌러야 받음(저절로 바꾸지 않음). 자동으로 하는 것은 '확인'뿐(설정 autoUpdateCheck)
 *   - 묶이지 않은 실행(개발·시험)과 판 표시(build.json)가 없는 판에서는 아무것도 하지 않음
 *   - 로그인 정보·설정은 설치 폴더 밖(userData)에 있어 그대로 남음
 *
 * ▣ 실패했을 때 (12-16 05:30 시안 7 다)
 *   (a) 받다가 IDLE_MS(2분) 동안 한 바이트도 안 오면 끊고 '받지 못했어요' — 상태는 'available'로 돌아가 '다시 시도'를 누를 수 있음
 *   (b) 바꿔 끼우는 스크립트를 못 띄웠거나(PowerShell이 막힘 등) 띄웠는데 돌기 시작하지 않으면 앱을 끄지 않고 알림.
 *       스크립트는 첫 줄에서 '시작함' 표시(update-started)를 남기고, 앱은 그 표시를 본 뒤에만 꺼짐.
 *       앱이 포기했으면 '그만' 표시(update-cancel)를 남김 — 늦게 깨어난 스크립트는 그 표시를 보고 아무것도 건드리지 않음.
 *   (c) 스크립트는 끝난 결과를 update-result.json에 남기고, 다음에 켜진 앱이 읽어 한 번 알림(notice).
 *   (d) 되돌리기: 스크립트는 바꾸기 전에 지금 것을 보관(app.asar.bak · 앱 전체는 임시 폴더). 새 앱을 켠 뒤 '잘 켜짐' 표시(update-ok —
 *       새 앱의 허브 화면이 상태를 처음 물을 때 markAlive가 남김)를 WAIT_SEC(40초) 기다림. 없으면 새 앱을 끄고 보관한 것으로 되돌려 다시 켬.
 *       되돌린 판은 '건너뛸 판'(update-skip.json)으로 기억해 자동 확인이 곧바로 다시 권하지 않음 — 더 새 판이 나오거나 사용자가 '새 버전 확인'을 누르면 다시 권함.
 *   보관을 못 했거나(설치 폴더에 쓸 수 없음) 앱이 안 꺼졌으면(파일 잠김) 아무것도 바꾸지 않고 옛 판을 다시 켬 — 못 켜지는 상태로 남지 않게.
 *
 * ▣ 표시 파일(모두 stateDir = userData 폴더, 이름은 update-…)
 *   update-pending.json  앱이 스크립트를 띄우기 전에 { target: 새 판의 만든 시각, kind, at }
 *   update-started       스크립트가 돌기 시작함          update-cancel  앱이 포기함(스크립트는 손대지 말 것)
 *   update-ok            새 앱이 잘 켜짐                  update-result.json  스크립트의 결과 { status: ok|failed|rolledback, why, target }
 *   update-skip.json     되돌린 판 { builtAt } — 자동 확인에서 건너뜀
 *
 * 누가 부르나: src/main/ipc/update.js(new Updater — 설정 autoUpdateCheck · 화면의 '새 버전 확인' · '지금 업데이트') · 시험 test/updater.test.js · updater-script.test.js.
 * 조심할 것: 안전: 실제로 받는 동작(start)은 시험에서 부르지 않는다. ALLOWED_PREFIX · sha256 확인 · '시작함' 표시를 본 뒤에만 끄기를 줄이지 않는다.
 */
const { T, K } = require('../renderer/i18n');   // 화면 글 언어(한국어 · 영어) — renderer/i18n.js
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const childProcess = require('child_process');

// 저장소 자리 — 12-19에 개인 계정에서 깃허브 조직 Ky-film으로 옮김.
//   옛 자리(개인 계정)는 12-19 확인 때 깃허브가 새 자리로 넘겨줘서(301) 목록에서 뺌 — 옛 판은 저마다 아는 주소로 계속 받음.
//   목록은 배열로 둠: 자리를 다시 옮길 때 새 자리 · 옛 자리를 함께 넣어 차례로 읽게(내려받는 주소도 이 목록 안이어야만 받는 안전장치는 그대로)
// 12-19 ai-hub 저장소 이름을 pitwall로 바꿔 한 저장소로 합침 — 새 이름 먼저, 옛 이름(깃허브가 넘겨줌)은 뒤에
const REPOS = ['https://github.com/Ky-film/pitwall', 'https://github.com/Ky-film/ai-hub'];
const REPO = REPOS[0];
const FEED_URLS = REPOS.map((r) => `${r}/releases/latest/download/v.json`);
const FEED_URL = FEED_URLS[0];
const ALLOWED_PREFIXES = REPOS.map((r) => `${r}/releases/download/`);
const ALLOWED_PREFIX = ALLOWED_PREFIXES[0];
/** 안전: 받아도 되는 주소인가 — 저장소 두 자리의 릴리스 내려받기 주소로 시작할 때만 */
const allowedUrl = (u) => typeof u === 'string' && ALLOWED_PREFIXES.some((p) => u.startsWith(p));
const CHECK_EVERY_MS = 6 * 3600000;   // 켜 둔 채로 6시간마다
const FIRST_CHECK_MS = 25000;         // 켠 뒤 25초(처음 읽기와 겹치지 않게)
const IDLE_MS = 120000;               // 받다가 이만큼 아무것도 안 오면 끊음(12-16)
const START_WAIT_MS = 20000;          // 스크립트의 '시작함' 표시를 기다리는 시간(PowerShell이 처음 뜰 때 느린 PC를 봐서 넉넉히)
const WAIT_SEC = 40;                  // 스크립트가 새 앱의 '잘 켜짐' 표시를 기다리는 시간(초) — 평소 켜지는 데 2~5초

/** 스크립트가 남긴 실패 까닭 → 화면 글 */
const WHY_TEXT = {
  'app-running': K('앱이 꺼지지 않아 바꾸지 못했어요.'),
  backup: K('설치 폴더에 쓸 수 없었어요.'),
  copy: K('설치 폴더에 쓸 수 없었어요.'),
  move: K('설치 폴더에 쓸 수 없었어요.'),
  unzip: K('받은 파일을 풀지 못했어요.'),
};

/** 판 정보 한 덩어리가 쓸 만한지 — 주소·sha·크기 */
function validAsset(a) {
  return !!a && allowedUrl(a.url) && /^[0-9a-f]{64}$/i.test(String(a.sha256 || '')) && Number(a.size) > 0;
}
/** 판 정보가 이 앱보다 새로운가 — 만든 시각으로 견줌(판 번호는 같은 채로 다시 만들 때가 많음). 1분 안쪽 차이는 같은 판 */
function isNewer(feed, own) {
  return !!feed && !!own && Number(feed.builtAt) > Number(own.builtAt) + 60000;
}
/** 이 컴퓨터에 맞는 설치 파일 — 윈도우 x64 · 맥 애플 실리콘. 그 밖은 null(알림만, 직접 설치) */
function assetFor(feed, platform = process.platform, arch = process.arch) {
  const a = platform === 'win32' ? feed?.win : platform === 'darwin' && arch === 'arm64' ? feed?.mac : null;
  return validAsset(a) ? a : null;
}
/** 알맹이(asar) 묶음이 쓸 만한지 — 조각 주소가 모두 정해진 저장소의 릴리스 · 조각 크기 합 = 전체 크기 · sha256 */
function validAsar(a) {
  if (!a || !/^[0-9a-f]{64}$/i.test(String(a.sha256 || '')) || !(Number(a.size) > 0) || !Array.isArray(a.parts) || !a.parts.length || a.parts.length > 64) return false;
  if (!a.parts.every((p) => p && allowedUrl(p.url) && Number(p.size) > 0)) return false;
  return a.parts.reduce((n, p) => n + Number(p.size), 0) === Number(a.size);
}
/**
 * 어느 길로 받을지 — { kind: 'asar' | 'full', size, … } 또는 null(이 컴퓨터에서는 받을 수 없음)
 *   알맹이만: 윈도우·맥이고 바탕(Electron) 판이 같을 때. 아니면 앱 전체.
 */
function planFor(feed, { platform = process.platform, arch = process.arch, electron = process.versions.electron } = {}) {
  const supported = platform === 'win32' || (platform === 'darwin' && arch === 'arm64');
  if (supported && validAsar(feed?.asar) && String(feed.asar.electron || '') === String(electron || '')) {
    return { kind: 'asar', size: Number(feed.asar.size), sha256: feed.asar.sha256, parts: feed.asar.parts };
  }
  const a = assetFor(feed, platform, arch);
  return a ? { kind: 'full', size: Number(a.size), sha256: a.sha256, parts: [{ url: a.url, size: Number(a.size) }] } : null;
}

/**
 * 윈도우 바꿔 끼우기 스크립트(글자는 ASCII만 — 한글 경로는 인자로 받음). 차례는 맥 스크립트(MAC_SH)와 같음:
 *   시작 표시 → 앱이 꺼지길 기다림(안 꺼지면 아무것도 안 함) → 보관 → 바꾸기(실패하면 보관한 것으로) → 새 앱 켬 →
 *   '잘 켜짐' 표시를 기다림 → 없으면 새 앱을 끄고 보관한 것으로 되돌려 다시 켬. 결과는 update-result.json에(까닭은 정해 둔 낱말만 — 운영체제 오류 글은 넣지 않음).
 *   실패한 길에서는 결과를 먼저 쓰고 앱을 켬(켜진 앱이 결과를 읽을 수 있게).
 */
const WIN_PS1 = String.raw`param([int]$AppPid, [string]$Kind, [string]$Pkg, [string]$Dest, [string]$Exe, [string]$Asar, [string]$State, [string]$Target = '0', [int]$WaitSec = 40)
$log = Join-Path $env:TEMP 'aihub_update.log'
function Say($m) { try { Add-Content -LiteralPath $log -Value ("{0} {1}" -f (Get-Date -Format s), $m) -Encoding UTF8 } catch {} }
function Result($s, $w) {
  try { Set-Content -LiteralPath (Join-Path $State 'update-result.json') -Value ('{"status":"' + $s + '","why":"' + $w + '","target":' + $Target + '}') -Encoding ASCII } catch {}
  Say "result $s $w"
}
function StartApp() { $env:ELECTRON_NO_ATTACH_CONSOLE = '1'; try { Start-Process -FilePath $Exe -WorkingDirectory $Dest } catch { Say ("start fail: " + $_) } }
function AppRunning() { return [bool](Get-Process -Name AIHub -ErrorAction SilentlyContinue) }
function StopApp() { Get-Process -Name AIHub -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue; Start-Sleep -Milliseconds 800 }
function Robo($from, $to) { robocopy $from $to /E /R:3 /W:1 /NFL /NDL /NJH /NJS /NP | Out-Null; return ($LASTEXITCODE -lt 8) }
if ($Target -notmatch '^[0-9]+$') { $Target = '0' }
try { Set-Content -LiteralPath (Join-Path $State 'update-started') -Value '1' -Encoding ASCII } catch {}
Say "start pid=$AppPid kind=$Kind"
try { Wait-Process -Id $AppPid -Timeout 60 -ErrorAction Stop } catch {}
if (Test-Path -LiteralPath (Join-Path $State 'update-cancel')) { Say 'cancelled by app'; exit 0 }
if (Get-Process -Id $AppPid -ErrorAction SilentlyContinue) { Result 'failed' 'app-running'; exit 0 }
for ($i = 0; $i -lt 20 -and (AppRunning); $i++) { Start-Sleep -Milliseconds 500 }
StopApp
$bak = "$Asar.bak"
$bakDir = Join-Path $env:TEMP 'aihub_update_bak'
$tmp = Join-Path $env:TEMP 'aihub_update_x'
$swapped = ''
$why = 'backup'
try {
  if ($Kind -eq 'asar') {
    Copy-Item -LiteralPath $Asar -Destination $bak -Force -ErrorAction Stop
    if (!(Test-Path -LiteralPath $bak)) { throw 'no backup' }
    $why = 'copy'
    $ok = $false
    for ($i = 0; $i -lt 10 -and -not $ok; $i++) {
      try { Copy-Item -LiteralPath $Pkg -Destination $Asar -Force -ErrorAction Stop; $ok = $true } catch { Start-Sleep -Milliseconds 700 }
    }
    if (-not $ok) { Copy-Item -LiteralPath $bak -Destination $Asar -Force -ErrorAction SilentlyContinue; throw 'asar copy' }
    $swapped = 'asar'
  } else {
    $why = 'unzip'
    if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Recurse -Force }
    Expand-Archive -LiteralPath $Pkg -DestinationPath $tmp -Force -ErrorAction Stop
    if (!(Test-Path -LiteralPath (Join-Path $tmp 'app\AIHub.exe'))) { throw 'no app in zip' }
    $why = 'backup'
    if (Test-Path -LiteralPath $bakDir) { Remove-Item -LiteralPath $bakDir -Recurse -Force }
    if (-not (Robo $Dest $bakDir)) { throw 'backup copy' }
    $why = 'copy'
    if (-not (Robo (Join-Path $tmp 'app') $Dest)) { Robo $bakDir $Dest | Out-Null; throw 'app copy' }
    $swapped = 'full'
  }
} catch {
  Say ("fail before start: " + $_)
  Result 'failed' $why
  StartApp
  exit 0
}
Remove-Item -LiteralPath (Join-Path $State 'update-ok') -Force -ErrorAction SilentlyContinue
StartApp
$ok = $false
$gone = 0
for ($i = 1; $i -le $WaitSec; $i++) {
  Start-Sleep -Seconds 1
  if (Test-Path -LiteralPath (Join-Path $State 'update-ok')) { $ok = $true; break }
  if ($i -ge 8) { if (AppRunning) { $gone = 0 } else { $gone++ } }
  if ($gone -ge 6) { break }
}
if ($ok) {
  Remove-Item -LiteralPath $Pkg -Force -ErrorAction SilentlyContinue
  if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue }
  if (Test-Path -LiteralPath $bakDir) { Remove-Item -LiteralPath $bakDir -Recurse -Force -ErrorAction SilentlyContinue }
  Result 'ok' ''
  exit 0
}
Say 'new version did not start - rolling back'
StopApp
$back = $false
if ($swapped -eq 'asar') {
  for ($i = 0; $i -lt 10 -and -not $back; $i++) {
    try { Copy-Item -LiteralPath $bak -Destination $Asar -Force -ErrorAction Stop; $back = $true } catch { Start-Sleep -Milliseconds 700 }
  }
} else {
  $back = Robo $bakDir $Dest
}
if ($back) { Result 'rolledback' 'no-start' } else { Result 'failed' 'rollback' }
StartApp
`;

/**
 * 맥 바꿔 끼우기 스크립트 — 옛 앱은 지우지 않고 임시 폴더로 옮김 · 격리 표시를 지우고 서명.
 *   서명은 이 맥 전용 인증서 'PitwAll Local Signing'(설치 앱이 처음 만듦)이 있으면 그것으로 — 판이 바뀌어도 서명이 같아 키체인을 다시 묻지 않음(12-19). 없으면 임시 서명(-).
 *   인자: 앱 pid · 종류(asar|full) · 받은 파일 · 앱 자리(…/AIHub.app) · 표시 폴더 · 새 판의 만든 시각 · '잘 켜짐'을 기다릴 초 · (시험용) 앱이 꺼지길 기다릴 횟수(0.5초씩, 기본 120 = 1분)
 *   명령은 이름으로 부름(open · pkill · pgrep · ditto · xattr · codesign — 모두 /usr/bin) — 시험에서는 가짜 명령을 PATH 앞에 둬 차례만 돌려 봄(test/updater-script.test.js)
 */
const MAC_SH = `#!/bin/sh
PID="$1"; KIND="$2"; FILE="$3"; APP="$4"; STATE="$5"; TARGET="$6"; WAIT="\${7:-40}"; QUITWAIT="\${8:-120}"
PATH="$PATH:/usr/bin:/bin:/usr/sbin:/sbin"
LOG="\${TMPDIR:-/tmp}/aihub_update.log"
case "$TARGET" in ''|*[!0-9]*) TARGET=0;; esac
say() { echo "$(date '+%Y-%m-%dT%H:%M:%S') $1" >> "$LOG"; }
result() { printf '{"status":"%s","why":"%s","target":%s}\\n' "$1" "$2" "$TARGET" > "$STATE/update-result.json"; say "result $1 $2"; }
sign() { xattr -cr "$APP" 2>/dev/null; codesign --force --deep --sign "PitwAll Local Signing" "$APP" >/dev/null 2>&1 || codesign --force --deep --sign - "$APP" >/dev/null 2>&1; }
: > "$STATE/update-started"
say "start pid=$PID kind=$KIND"
i=0; while kill -0 "$PID" 2>/dev/null && [ $i -lt "$QUITWAIT" ]; do sleep 0.5; i=$((i+1)); done
if [ -f "$STATE/update-cancel" ]; then say "cancelled by app"; exit 0; fi
if kill -0 "$PID" 2>/dev/null; then result failed app-running; exit 0; fi
pkill -x AIHub 2>/dev/null; sleep 1
A="$APP/Contents/Resources/app.asar"
TMPX=""
if [ "$KIND" = "asar" ]; then
  if ! cp -f "$A" "$A.bak"; then result failed backup; open "$APP"; exit 0; fi
  if ! cp -f "$FILE" "$A"; then cp -f "$A.bak" "$A"; sign; result failed copy; open "$APP"; exit 0; fi
  sign
else
  TMPX="$(mktemp -d)"
  if ! ditto -x -k "$FILE" "$TMPX" || [ ! -d "$TMPX/AIHub.app" ]; then result failed unzip; open "$APP"; exit 0; fi
  if ! mv "$APP" "$TMPX/old.app"; then result failed move; open "$APP"; exit 0; fi
  if ! mv "$TMPX/AIHub.app" "$APP"; then mv "$TMPX/old.app" "$APP"; result failed move; open "$APP"; exit 0; fi
  sign
fi
rm -f "$STATE/update-ok"
open "$APP"
i=0; gone=0; ok=""
while [ $i -lt "$WAIT" ]; do
  sleep 1; i=$((i+1))
  if [ -f "$STATE/update-ok" ]; then ok=1; break; fi
  if [ $i -ge 8 ]; then if pgrep -x AIHub >/dev/null 2>&1; then gone=0; else gone=$((gone+1)); fi; fi
  if [ $gone -ge 6 ]; then break; fi
done
if [ -n "$ok" ]; then
  rm -f "$FILE"
  if [ -n "$TMPX" ]; then rm -rf "$TMPX"; fi
  result ok ""
  exit 0
fi
say "new version did not start - rolling back"
pkill -x AIHub 2>/dev/null; sleep 1; pkill -9 -x AIHub 2>/dev/null
if [ "$KIND" = "asar" ]; then
  if cp -f "$A.bak" "$A"; then sign; result rolledback no-start; else result failed rollback; fi
else
  if mv "$APP" "$TMPX/bad.app" && mv "$TMPX/old.app" "$APP"; then result rolledback no-start; else result failed rollback; fi
fi
open "$APP"
`;

/** 업데이트 손잡이 — check() · start() · 상태(state())를 화면에 알림(onState). 메서드마다 주석 */
class Updater {
  /**
   * @param {object} o
   * @param {Electron.App} o.app
   * @param {Electron.Net} o.net            electron.net (fetch)
   * @param {string} o.assetsDir            assets 폴더(build.json을 읽음)
   * @param {() => boolean} o.autoCheck     설정 '새 판 자동 확인'
   * @param {(state) => void} o.onState     상태가 바뀔 때(화면에 알림)
   * @param {() => void} o.quit             앱 끝내기(진짜 끝내기 표시를 세우고 app.quit)
   * @param {(...a) => void} [o.log]
   * @param {string} [o.stateDir]           표시 파일을 둘 폴더(기본: userData)
   * 아래는 시험에서 바꿔 끼우는 값: spawn(스크립트 띄우기) · idleMs · startWaitMs · platform
   */
  constructor({ app, net, assetsDir, autoCheck, onState, quit, log, stateDir, spawn, idleMs, startWaitMs, platform }) {
    this.app = app; this.net = net; this.autoCheck = autoCheck; this.onState = onState; this.quit = quit;
    this.log = log || (() => {});
    this.spawn = spawn || childProcess.spawn;
    this.idleMs = idleMs || IDLE_MS; this.startWaitMs = startWaitMs || START_WAIT_MS;
    this.platform = platform || process.platform;
    this.stateDir = stateDir || null;
    if (!this.stateDir) { try { this.stateDir = app.getPath('userData'); } catch { /* 시험: 폴더 없음 */ } }
    this.own = null;
    try { this.own = JSON.parse(fs.readFileSync(path.join(assetsDir, 'build.json'), 'utf8')); } catch { /* 판 표시 없음 = 업데이트 안 함 */ }
    // status: off(이 실행에선 안 함) · idle · checking · latest · skipped(되돌린 판이라 건너뜀) · available · downloading · applying · error
    // notice: 지난 업데이트가 실패했거나 되돌렸을 때 한 번 보일 글(화면이 보고 ackNotice로 지움)
    this.s = {
      status: this.enabled() ? 'idle' : 'off', own: this.own ? { version: this.own.version, builtAt: this.own.builtAt } : null,
      feed: null, canInstall: false, progress: 0, error: '', notice: '', checkedAt: null,
    };
    this.timer = null; this.busy = false; this.alive = false;
    this.skip = 0;   // 되돌린 판의 만든 시각 — 자동 확인에서 건너뜀
    this.readOutcome();
  }

  /** 이 실행에서 업데이트를 할 수 있나(묶인 실행 + 판 표시가 있음) */
  enabled() { return !!this.own && Number(this.own.builtAt) > 0 && this.app.isPackaged; }
  /** 화면에 줄 상태(복사본) */
  state() { return { ...this.s }; }
  /** 상태를 고치고 화면에 알림 */
  set(patch) { this.s = { ...this.s, ...patch }; try { this.onState(this.state()); } catch { /* 화면 없음 */ } }

  // ── 표시 파일 ──
  /** 표시 파일(update-…) 자리 · 읽기 · 쓰기 · 지우기 — 실패는 조용히(null · false) */
  mark(name) { return this.stateDir ? path.join(this.stateDir, `update-${name}`) : null; }
  readMark(name) { try { return JSON.parse(fs.readFileSync(this.mark(name), 'utf8').replace(/^﻿/, '')); } catch { return null; } }
  writeMark(name, data) { try { fs.writeFileSync(this.mark(name), typeof data === 'string' ? data : JSON.stringify(data)); return true; } catch { return false; } }
  dropMark(...names) { for (const n of names) { try { fs.rmSync(this.mark(n), { force: true }); } catch { /* 없음 */ } } }

  /**
   * 켤 때: 지난 업데이트가 어떻게 끝났는지 읽음(스크립트의 update-result.json · 앱이 남긴 update-pending.json).
   *   되돌렸음 → 그 판을 건너뛸 판으로 기억 + 알림 · 실패 → 알림(다시 시도할 수 있음) · 잘 됨 → 조용히 치움.
   *   결과 없이 '하던 중' 표시만 남았고 이 앱이 옛 판이면 스크립트가 끝까지 못 돈 것 → 실패로 알림.
   */
  readOutcome() {
    if (!this.stateDir || !this.own) return;
    const skip = this.readMark('skip.json');
    if (skip && Number(skip.builtAt) > 0) this.skip = Number(skip.builtAt);
    const pend = this.readMark('pending.json'), res = this.readMark('result.json');
    if (!pend && !res) return;
    const target = Number(res?.target) || Number(pend?.target) || 0;
    const isNew = target > 0 && Number(this.own.builtAt) >= target - 60000;   // 이 앱이 그 새 판인가(판 정보와 1분 안쪽 차이는 같은 판)
    this.dropMark('pending.json', 'result.json', 'started', 'cancel');
    if (res?.status === 'rolledback') {
      if (target) { this.skip = target; this.writeMark('skip.json', { builtAt: target }); }
      this.s.notice = T('새 버전이 제대로 켜지지 않아 이전 버전으로 되돌렸어요.');
      this.log('[업데이트] 지난번: 새 판이 켜지지 않아 되돌림');
    } else if (res?.status === 'failed' && res.why === 'rollback') {
      this.s.notice = T('새 버전이 제대로 켜지지 않았는데 이전 버전으로 되돌리지도 못했어요. 문제가 있으면 설치 파일로 다시 설치해 주세요.');
      this.log('[업데이트] 지난번: 되돌리기 실패');
    } else if (res?.status === 'failed' || (!isNew && !res)) {
      this.s.notice = T('업데이트하지 못했어요. {0} 메뉴바의 \'업데이트\'에서 다시 시도할 수 있어요.', [WHY_TEXT[res?.why] || '']).replace(/\s+/g, ' ');
      this.log(`[업데이트] 지난번: 실패(${res?.why || '스크립트가 끝나지 않음'})`);
    } else if (isNew && this.skip) { this.skip = 0; this.dropMark('skip.json'); }   // 새 판으로 잘 올라옴
  }
  /** 화면이 알림을 보였음 */
  ackNotice() { if (this.s.notice) this.s = { ...this.s, notice: '' }; return true; }
  /** 이 앱이 잘 켜졌음(허브 화면이 상태를 처음 물었을 때 main이 부름) — 바꿔 끼운 스크립트가 이 표시를 기다림. 한 실행에 한 번 */
  markAlive() {
    if (this.alive || !this.stateDir || !this.own) return;
    this.alive = true;
    this.writeMark('ok', String(this.own.builtAt || ''));
  }

  /** 켤 때 한 번 + 6시간마다(설정이 켜져 있을 때만) */
  startAuto() {
    if (!this.enabled()) return;
    const tick = () => { if (this.autoCheck()) this.check().catch(() => {}); };
    setTimeout(tick, FIRST_CHECK_MS);
    this.timer = setInterval(tick, CHECK_EVERY_MS);
  }
  /** 자동 확인 타이머를 멈춤(끝낼 때) */
  stop() { clearInterval(this.timer); }

  /** 새 판 확인 — manual: 사용자가 누른 것(실패 까닭을 보임 · 건너뛰던 판도 다시 권함) */
  async check({ manual = false } = {}) {
    if (!this.enabled()) return this.state();
    if (this.busy || this.s.status === 'downloading' || this.s.status === 'applying') return this.state();
    this.busy = true;
    if (manual) this.set({ status: 'checking', error: '' });
    try {
      // 새 자리부터 — 못 읽으면(아직 옮기기 전 · 404) 옛 자리
      let res = null;
      for (const url of FEED_URLS) {
        res = await this.net.fetch(`${url}?t=${Date.now()}`, { cache: 'no-store' }).catch((e) => ({ ok: false, status: String(e.message || e).slice(0, 60) }));
        if (res.ok) break;
      }
      if (!res.ok) throw new Error(`버전 정보를 읽지 못함 (${res.status})`);
      const feed = await res.json();
      if (!feed || !(Number(feed.builtAt) > 0)) throw new Error('버전 정보 형식이 올바르지 않음');
      const info = { version: String(feed.version || ''), builtAt: Number(feed.builtAt), notes: String(feed.notes || '').slice(0, 300), notes_en: String(feed.notes_en || '').slice(0, 300) };   // notes_en: 영어판 화면에 띄울 요약(없으면 notes)
      if (isNewer(feed, this.own)) {
        if (manual && this.skip) { this.skip = 0; this.dropMark('skip.json'); }   // 직접 확인하면 되돌렸던 판도 다시 권함
        const plan = planFor(feed);
        this.plan = plan;
        if (this.skip && info.builtAt === this.skip) {   // 이 컴퓨터에서 켜지지 않아 되돌린 판 — 더 새 판이 나올 때까지 권하지 않음
          this.set({ status: 'skipped', feed: { ...info, size: plan ? plan.size : null }, canInstall: false, error: '', checkedAt: Date.now() });
        } else {
          if (this.s.status !== 'available' || this.s.feed?.builtAt !== info.builtAt) {
            this.log(`[업데이트] 새 판 있음: ${info.version} · ${new Date(info.builtAt).toISOString()} · ${plan ? (plan.kind === 'asar' ? '알맹이만' : '앱 전체') : '이 컴퓨터용 설치 파일 없음'}`);
          }
          // 같은 판을 받다 실패해 '다시 시도'를 기다리는 중이면 그 실패 글을 자동 확인이 지우지 않음
          const keepErr = !manual && this.s.status === 'available' && this.s.feed?.builtAt === info.builtAt ? this.s.error : '';
          this.set({ status: 'available', feed: { ...info, size: plan ? plan.size : null }, canInstall: !!plan, error: keepErr, checkedAt: Date.now() });
        }
      } else {
        this.set({ status: 'latest', feed: info, canInstall: false, error: '', checkedAt: Date.now() });
      }
    } catch (e) {
      this.log(`[업데이트] 확인 실패: ${String(e.message || e).slice(0, 160)}`);
      // 저절로 한 확인이 실패하면 조용히(알림 없이) — 이미 찾은 새 판 표시는 그대로 둠
      if (manual) this.set({ status: this.s.status === 'checking' ? 'error' : this.s.status, error: T('새 버전을 확인하지 못했어요. 인터넷 연결을 확인해 주세요'), checkedAt: Date.now() });
    } finally { this.busy = false; }
    return this.state();
  }

  /** 내려받고(조각이면 차례로 이어 붙임) → 맞는지 보고 → 바꿔 끼우기 시작(앱이 꺼졌다 다시 켜짐). 실패하면 'available'로 돌아가 다시 누를 수 있음 */
  async start() {
    if (!this.enabled() || this.s.status !== 'available' || !this.plan) return this.state();
    const plan = this.plan;
    const dir = path.join(this.app.getPath('temp'), 'aihub-update');
    const file = path.join(dir, `${this.s.feed.builtAt}.${plan.kind === 'asar' ? 'bin' : 'zip'}`);   // 알맹이는 .asar로 두지 않음(그 이름은 Electron이 묶음으로 읽으려 함)
    this.set({ status: 'downloading', progress: 0, error: '' });
    let out = null, idle = null;
    try {
      fs.mkdirSync(dir, { recursive: true });
      const hash = crypto.createHash('sha256');
      let ofs = fs; try { ofs = require('original-fs'); } catch { /* Electron 밖(시험) */ }
      out = ofs.createWriteStream(file);
      // 받다가 멈춤: 응답 머리든 몸통이든 idleMs 동안 아무것도 안 오면 끊음(전에는 시간 제한이 없어 영영 '받는 중'으로 남았음 — 12-16 검수)
      const ac = new AbortController();
      let stalled = false;
      const kick = () => { clearTimeout(idle); idle = setTimeout(() => { stalled = true; ac.abort(); }, this.idleMs); };
      const STALL = () => Object.assign(new Error(T('새 버전을 받지 못했어요. 한동안 진행이 없었어요')), { plain: true });   // plain: 화면 글 그대로(앞머리를 붙이지 않음)
      const orStall = (p) => p.catch((e) => { throw stalled ? STALL() : e; });
      let got = 0, shown = 0;
      for (const part of plan.parts) {
        kick();
        const res = await orStall(this.net.fetch(part.url, { signal: ac.signal }));
        if (!res.ok || !res.body) throw new Error(T('받지 못했어요 ({0})', [res.status]));
        const reader = res.body.getReader();
        // 가짜 · 옛 fetch는 signal을 몸통 읽기에 잇지 않을 수 있어, 멈추면 읽기를 직접 끊음
        const onAbort = () => { try { reader.cancel(); } catch { /* 이미 끝남 */ } };
        ac.signal.addEventListener('abort', onAbort, { once: true });
        let partGot = 0;
        for (;;) {
          const { done, value } = await orStall(reader.read());
          if (stalled) throw STALL();
          if (done) break;
          kick();
          hash.update(value); got += value.length; partGot += value.length;
          if (!out.write(value)) await new Promise((r) => out.once('drain', r));
          const p = Math.min(0.99, got / plan.size);
          if (p - shown >= 0.01) { shown = p; this.set({ progress: p }); }
        }
        ac.signal.removeEventListener('abort', onAbort);
        if (partGot !== Number(part.size)) throw new Error(T('받은 파일 크기가 버전 정보와 달라요'));
      }
      clearTimeout(idle);
      await new Promise((r, j) => out.end((e) => (e ? j(e) : r())));
      out = null;
      if (hash.digest('hex').toLowerCase() !== String(plan.sha256).toLowerCase()) {
        try { fs.renameSync(file, `${file}.bad`); } catch { /* 그대로 둠 */ }
        throw new Error(T('받은 파일이 버전 정보와 달라요'));
      }
      this.set({ status: 'applying', progress: 1 });
      await this.apply(plan.kind, file, dir);
    } catch (e) {
      clearTimeout(idle);
      if (out) { try { out.destroy(); } catch { /* 닫힘 */ } }
      this.log(`[업데이트] 실패: ${String(e.message || e).slice(0, 200)}`);
      this.set({ status: 'available', progress: 0, error: e && e.plain ? e.message : T('업데이트하지 못했어요 — {0}', [String(e.message || e).slice(0, 80)]) });
    }
    return this.state();
  }

  /**
   * 스크립트를 쓰고 떼어서 돌린 뒤 앱을 끔. kind: 'asar'(알맹이만 바꿈) · 'full'(앱 전체)
   *   스크립트가 실제로 돌기 시작한 것(update-started)을 본 뒤에만 끔 — 못 띄웠거나 돌지 않으면 던짐(start가 받아 화면에 알림, 앱은 그대로).
   */
  async apply(kind, file, dir) {
    const exe = process.execPath;
    const target = String(Number(this.s.feed?.builtAt) || 0);
    if (!this.stateDir) throw new Error(T('저장 폴더를 찾지 못했어요'));
    let child;
    this.dropMark('started', 'cancel', 'result.json');
    if (!this.writeMark('pending.json', { target: Number(target), kind, at: Date.now() })) throw new Error(T('저장 폴더에 쓸 수 없어요'));
    try {
      if (this.platform === 'win32') {
        const dest = path.dirname(exe);
        const ps1 = path.join(dir, 'apply.ps1');
        fs.writeFileSync(ps1, WIN_PS1, 'utf8');
        child = this.spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', ps1,
          '-AppPid', String(process.pid), '-Kind', kind, '-Pkg', file, '-Dest', dest, '-Exe', exe, '-Asar', path.join(process.resourcesPath || '', 'app.asar'),
          '-State', this.stateDir, '-Target', target, '-WaitSec', String(WAIT_SEC)],
          { detached: true, stdio: 'ignore', windowsHide: true });
      } else {
        const appDir = path.resolve(exe, '..', '..', '..');   // …/AIHub.app/Contents/MacOS/AIHub → …/AIHub.app
        if (this.platform === 'darwin' && (!/\.app$/.test(appDir) || /AppTranslocation/.test(appDir))) throw new Error(T('앱 위치를 찾지 못했어요. 설치 파일로 다시 설치해 주세요'));
        const sh = path.join(dir, 'apply.sh');
        fs.writeFileSync(sh, MAC_SH, { mode: 0o755 });
        child = this.spawn('/bin/sh', [sh, String(process.pid), kind, file, appDir, this.stateDir, target, String(WAIT_SEC)], { detached: true, stdio: 'ignore' });
      }
      // ① 띄워졌나(명령이 없거나 막히면 'error') ② 돌기 시작했나(스크립트의 첫 줄이 표시를 남김 — 정책 · 백신이 막으면 표시 없이 끝남)
      let exited = null, failed = null;
      child.once('error', (e) => { failed = e; });
      child.once('exit', (code) => { exited = code; });
      const t0 = Date.now();
      while (!fs.existsSync(this.mark('started'))) {
        if (failed) throw new Error(T('업데이트 스크립트를 실행하지 못했어요 ({0})', [String(failed.code || failed.message).slice(0, 40)]));
        if (exited !== null) throw new Error(T('업데이트 스크립트가 바로 끝났어요. 이 컴퓨터에서 스크립트 실행이 막혀 있을 수 있어요'));
        if (Date.now() - t0 > this.startWaitMs) throw new Error(T('업데이트 스크립트가 시작되지 않았어요'));
        await new Promise((r) => setTimeout(r, 150));
      }
      child.unref?.();
    } catch (e) {
      // 포기: 늦게 깨어난 스크립트가 앱을 건드리지 않게 '그만' 표시를 남기고, 띄운 것이 있으면 끔
      this.writeMark('cancel', '1');
      this.dropMark('pending.json');
      try { child?.kill?.(); } catch { /* 이미 끝남 */ }
      throw e;
    }
    this.log(`[업데이트] 바꿔 끼우기 시작(${kind === 'asar' ? '알맹이만' : '앱 전체'}) — 앱을 껐다 다시 켬`);
    setTimeout(() => this.quit(), 300);
    // 앱이 끝내 꺼지지 않으면(끝내기를 막는 확인 창이 떠 있음 등) 스크립트는 1분 뒤 아무것도 바꾸지 않고 물러남(app-running)
    //   → 화면이 '다시 시작 중'에 멈춰 있지 않게 다시 시도할 수 있는 상태로 되돌림
    const stuck = setTimeout(() => {
      this.dropMark('pending.json', 'result.json');
      this.set({ status: 'available', progress: 0, error: T('앱이 꺼지지 않아 업데이트하지 못했어요') });
    }, 75000);
    stuck.unref?.();
  }
}

module.exports = { Updater, isNewer, assetFor, validAsset, validAsar, planFor, FEED_URL, FEED_URLS, ALLOWED_PREFIX, ALLOWED_PREFIXES, WIN_PS1, MAC_SH, IDLE_MS, WAIT_SEC };
