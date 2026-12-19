'use strict';
/**
 * src/main/ipc/agy.js — IPC 갈래 '안티그래비티 명령줄 도구(agy) 설치 · 로그인'
 *   (12-12 22:56·22:57 "안깔려잇는 사람이나 로그인안되어잇는사람은 … 편하게 로그인까지 … 설치도되도록")
 *
 * 맡은 일: 보이는 PowerShell 창(맥은 터미널 창)을 띄워 사용자가 직접 설치 · 로그인하게 하고, 허브는 몇 초마다 다시 읽어 끝난 것을 알아챈다.
 * 누가 부르나: ipc/index.js registerIpc. 화면 쪽 이름은 preload.js agyInstall · agyLogin.
 * 조심할 것:
 *   - 안전: 허브는 agy의 로그인 정보를 만지지 않는다. 설치는 구글 공식 설치 스크립트(antigravity.google/cli/install.ps1) — 화면에서 확인을 받은 뒤에만.
 *   - 명령은 -EncodedCommand(UTF-16LE base64)로 넘긴다 — 따옴표 · 한글이 깨지지 않게(아래 openPowerShell 주석의 지난 사정).
 */
const { T } = require('../../../renderer/i18n');   // 화면 글 언어(한국어 · 영어) — renderer/i18n.js
const { ipcMain } = require('electron');
const S = require('../state');
const { IS_MAC, IS_WIN } = require('../common');

/**
 * 안전: Antigravity(agy) IPC 등록 — agy:install(구글 공식 설치 스크립트를 화면에서 확인받은 뒤 실행) · agy:login. agy의 로그인 정보는 만지지 않음. agyWatch 타이머가 정상으로 읽힐 때까지 제한 시간 안에서 그
 *   계정을 다시 읽음
 */
function registerAgyIpc() {
  const { poller } = S;
  const acc = (id) => S.store.accounts.find(a => a.id === id);
  const agyWatch = new Map();   // 계정 id → 다시 읽기 타이머
  const watchAgy = (id, ms, until) => {
    clearInterval(agyWatch.get(id));
    const t0 = Date.now();
    const t = setInterval(async () => {
      const a = acc(id);
      if (!a || Date.now() - t0 > until) { clearInterval(t); agyWatch.delete(id); return; }
      await poller.pollOne(id);
      const st = poller.state().accounts.find((x) => x.id === id);
      if (st?.status === 'ok') { clearInterval(t); agyWatch.delete(id); }
    }, ms);
    agyWatch.set(id, t);
  };
  // 맥: 터미널 앱에 명령을 넘겨 새 창으로 (12-13 맥 검수) — 글은 echo로, 따옴표는 AppleScript 문자열에 맞게
  const openMacTerminal = (lines) => {
    const { execFile } = require('child_process');
    const sh = lines.join('; ');
    const as = `tell application "Terminal"\n activate\n do script "${sh.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"\nend tell`;
    return new Promise((resolve) => execFile('osascript', ['-e', as], (err) => {
      if (err) {
        console.warn('[안티그래비티] 터미널 창 실패', err.message);
        resolve({ ok: false, reason: T('터미널을 열지 못했어요. 시스템 설정 › 개인정보 보호 및 보안 › 자동화에서 PitwAll이 터미널을 제어하도록 허용해 주세요') });
      } else resolve({ ok: true });
    }));
  };
  const openPowerShell = (title, script, mac) => {
    if (IS_MAC && mac) return openMacTerminal(mac);
    if (!IS_WIN) return { ok: false, reason: T('이 운영체제에서는 직접 설치해 주세요: curl -fsSL https://antigravity.google/cli/install.sh | bash') };
    const { spawn } = require('child_process');
    // 새 콘솔 창은 cmd의 start로 띄움 — 명령은 -EncodedCommand(UTF-16LE base64)로 넘겨 따옴표·한글이 깨질 일이 없게.
    //   (12-13 10:08 노트북: 'cmd /c start "제목" …'을 Node가 따옴표를 \"로 바꿔 넘겨 "'명령줄'을(를) 찾을 수 없습니다"
    //    → 10:16 PowerShell을 detached로 바로 띄웠더니 창 없이(콘솔 없이) 돌아 "아무 창도 안 떠" — 그래서 start + 인코딩)
    const head = `$Host.UI.RawUI.WindowTitle = '${String(title).replace(/'/g, "''")}'; `;
    const b64 = Buffer.from(head + script, 'utf16le').toString('base64');
    const p = spawn('cmd.exe', ['/d', '/c', `start "" powershell.exe -NoExit -NoProfile -ExecutionPolicy Bypass -EncodedCommand ${b64}`],
      { detached: true, stdio: 'ignore', windowsHide: true, shell: false, windowsVerbatimArguments: true });
    p.on('error', (e) => console.warn('[안티그래비티] PowerShell 창 실패', e.message));
    p.unref();
    return { ok: true };
  };
  ipcMain.handle('agy:install', async (_e, id) => {
    console.log('[안티그래비티] 설치 창 띄움');
    const r = await openPowerShell(T('Antigravity 명령줄 도구 설치'),
      T('Write-Host \'Antigravity 명령줄 도구(agy)를 설치해요 — Google 공식 설치 스크립트\' -ForegroundColor Cyan; ') +
      'irm https://antigravity.google/cli/install.ps1 | iex; ' +
      T('Write-Host \'\'; Write-Host \'설치가 끝났어요. 이 창을 닫으세요. PitwAll이 로그인 단계로 넘어가요.\' -ForegroundColor Green'),
      [T('echo \'Antigravity 명령줄 도구(agy)를 설치해요 — Google 공식 설치 스크립트\''), 'curl -fsSL https://antigravity.google/cli/install.sh | bash',
        "echo ''", T('echo \'설치가 끝났어요. 이 창을 닫으세요. PitwAll이 로그인 단계로 넘어가요.\'')]);
    if (r.ok && id) watchAgy(id, 5000, 10 * 60000);
    return r;
  });
  ipcMain.handle('agy:login', async (_e, id) => {
    const bin = require('../../services').agyCandidates()[0];
    console.log('[안티그래비티] 로그인 창 띄움');
    const r = await openPowerShell(T('Antigravity 로그인'),
      T('Write-Host \'Antigravity 로그인 — 처음 질문은 Enter로 넘기고, 로그인 방법은 Google 계정(OAuth)을 골라 주세요.\' -ForegroundColor Cyan; ') +
      T('Write-Host \'로그인 후 입력 줄(>)이 나오면 /exit 를 입력해 나오세요. PitwAll이 몇 초 안에 확인해요.\' -ForegroundColor Cyan; Write-Host \'\'; ') +
      `& '${String(bin).replace(/'/g, "''")}'`,
      [T('echo \'Antigravity 로그인 — 처음 질문은 Enter로 넘기고, 로그인 방법은 Google 계정(OAuth)을 골라 주세요.\''),
        T('echo \'로그인 후 입력 줄(>)이 나오면 /exit 를 입력해 나오세요. PitwAll이 몇 초 안에 확인해요.\''), "echo ''",
        `'${String(bin).replace(/'/g, "'\\''")}'`]);
    if (r.ok && id) watchAgy(id, 6000, 15 * 60000);
    return r;
  });
}

module.exports = { registerAgyIpc };
