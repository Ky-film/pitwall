'use strict';
/**
 * src/services/cli-env.js — 명령줄 도구(openclaw · agy)를 돌릴 환경: 사용자 PATH · 흔한 설치 폴더 · 명령 자리 찾기 · 못 돌린 까닭.
 *
 * 누가 부르나: antigravity.js · openclaw.js · src/env-check.js(src/services.js 입구로 받은 것) · 시험 test/local.test.js · test/env-check.test.js.
 * 조심할 것: 사용자 PATH는 한 번만 묻는다(5초 제한, userPathPromise에 담아 둠). 셸 rc 파일이 찍는 다른 글은 표시(__AIHUB_P__) 사이만 읽어 거른다.
 *
 * ▣ 사용자의 설치 방식이 무엇이든 '터미널에서 되면 허브에서도 되게'
 *   (12-16 맥북: OpenClaw 본체인데 칸이 '게이트웨이 주소가 필요해요' — 맥에서 Dock · Finder로 켠 앱은 PATH가 짧아(/usr/bin:/bin:…)
 *    `#!/usr/bin/env node` 스크립트인 openclaw가 node를 못 찾고 "env: node: No such file or directory"로 끝났음)
 *   차례: ① 사용자의 로그인 셸이 아는 PATH를 한 번 물어 와 그대로 씀(Homebrew · nvm · volta · asdf · mise · fnm · pnpm … 무엇이든)
 *         ② 셸이 답하지 않으면 흔한 설치 폴더 목록 ③ 윈도우는 레지스트리의 지금 PATH(허브를 켠 뒤에 깐 것도 보이게) + 흔한 폴더.
 *   어느 폴더에서 찾았는지 · 왜 못 돌렸는지는 로그와 칸의 글에 남긴다(cliWhy).
 */

/** 흔한 설치 폴더(있는 것만) — 셸 PATH를 못 얻었을 때와, 셸 PATH에 덧붙일 때 */
const { T } = require('../../renderer/i18n');   // 화면 글 언어(한국어 · 영어) — renderer/i18n.js
function commonBinDirs() {
  const path = require('path'), fs = require('fs');
  const home = process.env.HOME || process.env.USERPROFILE || require('os').homedir();
  const out = [];
  if (process.platform === 'win32') {
    const e = process.env;
    out.push(e.APPDATA && path.join(e.APPDATA, 'npm'), e.LOCALAPPDATA && path.join(e.LOCALAPPDATA, 'pnpm'),
      e.LOCALAPPDATA && path.join(e.LOCALAPPDATA, 'Volta', 'bin'), e.NVM_SYMLINK, e.ProgramFiles && path.join(e.ProgramFiles, 'nodejs'),
      path.join(home, 'scoop', 'shims'), path.join(home, '.bun', 'bin'), e.LOCALAPPDATA && path.join(e.LOCALAPPDATA, 'agy', 'bin'));
  } else {
    out.push('/opt/homebrew/bin', '/usr/local/bin', path.join(home, '.local', 'bin'), path.join(home, 'bin'), path.join(home, '.npm-global', 'bin'),
      path.join(home, '.volta', 'bin'), path.join(home, '.asdf', 'shims'), path.join(home, '.local', 'share', 'mise', 'shims'),
      path.join(home, 'Library', 'pnpm'), path.join(home, '.local', 'share', 'pnpm'), path.join(home, '.bun', 'bin'),
      path.join(home, 'Library', 'Application Support', 'fnm', 'aliases', 'default', 'bin'), path.join(home, '.local', 'share', 'fnm', 'aliases', 'default', 'bin'),
      '/opt/local/bin', path.join(home, '.nix-profile', 'bin'), '/run/current-system/sw/bin');
    // nvm: 버전 폴더 가운데 가장 새 것(숫자 차례)
    try {
      const base = path.join(home, '.nvm', 'versions', 'node');
      const vs = fs.readdirSync(base).filter((n) => /^v\d/.test(n)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      if (vs.length) out.push(path.join(base, vs[vs.length - 1], 'bin'));
    } catch { /* nvm 없음 */ }
  }
  return [...new Set(out.filter(Boolean))].filter((d) => { try { return fs.statSync(d).isDirectory(); } catch { return false; } });
}
/** 셸 · 레지스트리가 내놓은 글에서 PATH만 — 표시 사이의 글(rc 파일이 찍는 다른 글을 걸러 냄). 시험: test/local.test.js */
function pathBetweenMarks(text) { const m = /__AIHUB_P__([\s\S]*?)__AIHUB_P__/.exec(String(text || '')); return m ? m[1].trim() : ''; }
/** 윈도우 `reg query … /v Path` 글 → 값(REG_SZ · REG_EXPAND_SZ) — %이름%은 지금 환경 값으로 풂 */
function pathFromRegText(text, env = process.env) {
  const m = /^\s*Path\s+REG_(?:EXPAND_)?SZ\s+(.*)$/mi.exec(String(text || ''));
  return m ? m[1].trim().replace(/%([^%]+)%/g, (all, k) => env[k] ?? env[k.toUpperCase()] ?? all) : '';
}
let userPathPromise = null;
/** 사용자의 PATH(한 번만 물음, 5초 제한) — 맥 · 리눅스: 로그인 셸 / 윈도우: 레지스트리(사용자 + 컴퓨터). 못 얻으면 '' */
function userPath() {
  if (userPathPromise) return userPathPromise;
  const { execFile } = require('child_process');
  const run = (bin, args) => new Promise((resolve) => {
    try { execFile(bin, args, { timeout: 5000, windowsHide: true, maxBuffer: 1 << 20, env: { ...process.env, TERM: 'dumb' } }, (_e, out) => resolve(String(out || ''))); }
    catch { resolve(''); }
  });
  userPathPromise = (async () => {
    if (process.platform === 'win32') {
      const [u, m] = await Promise.all([
        run('reg', ['query', 'HKCU\\Environment', '/v', 'Path']),
        run('reg', ['query', 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment', '/v', 'Path']),
      ]);
      return [pathFromRegText(m), pathFromRegText(u)].filter(Boolean).join(';');
    }
    const shell = process.env.SHELL || (process.platform === 'darwin' ? '/bin/zsh' : '/bin/bash');
    // -i -l: 로그인 + 대화형 — .zprofile · .zshrc · .bash_profile 어느 쪽에 PATH를 넣었든 읽힘(nvm은 보통 .zshrc)
    let p = pathBetweenMarks(await run(shell, ['-ilc', 'printf "__AIHUB_P__%s__AIHUB_P__" "$PATH"']));
    if (!p) p = pathBetweenMarks(await run(shell, ['-lc', 'printf "__AIHUB_P__%s__AIHUB_P__" "$PATH"']));
    return p;
  })().then((p) => { console.log('[명령 환경] 사용자 PATH', p ? `${p.split(require('path').delimiter).length}곳` : '못 얻음 — 흔한 설치 폴더만 씀'); return p; }).catch(() => '');
  return userPathPromise;
}
/** 명령을 돌릴 환경 — 그 파일의 폴더 + 사용자 PATH + 흔한 설치 폴더 + 지금 PATH */
async function cliEnv(bin) {
  const path = require('path');
  const env = { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0', TERM: 'dumb' };
  const sep = path.delimiter;
  const key = Object.keys(env).find((k) => k.toUpperCase() === 'PATH') || 'PATH';   // 윈도우는 'Path'
  const parts = [path.isAbsolute(bin) ? path.dirname(bin) : '', ...String(await userPath()).split(sep), ...commonBinDirs(), ...String(env[key] || '').split(sep)];
  env[key] = [...new Set(parts.map((x) => x.trim()).filter(Boolean))].join(sep);
  return env;
}
/** 명령 이름이 있을 만한 자리(있는 파일만, 사용자 PATH 차례 먼저) — names: 맥 · 리눅스 ['openclaw'] / 윈도우 ['openclaw.cmd', 'openclaw.exe'] */
async function findCli(names) {
  const path = require('path'), fs = require('fs');
  const dirs = [...String(await userPath()).split(path.delimiter), ...commonBinDirs()].map((x) => x.trim()).filter(Boolean);
  const out = [];
  for (const d of [...new Set(dirs)]) for (const n of names) { const p = path.join(d, n); try { if (fs.statSync(p).isFile()) out.push(p); } catch { /* 없음 */ } }
  return [...new Set(out)];
}
/** 명령이 낸 글에서 '왜 못 돌렸나' 한 줄(없으면 '') — 칸에 그대로 보임 */
function cliWhy(text) {
  const t = String(text || '');
  if (/env: node: No such file|node: (command )?not found|'node'.{0,40}(인식|recognized)/i.test(t)) return T('Node.js가 PATH에 없어요');
  if (/permission denied|EACCES|액세스가 거부/i.test(t)) return T('실행 권한이 없어요');
  if (/command not found|No such file or directory|ENOENT|인식되지 않습니다|is not recognized/i.test(t)) return T('명령을 찾지 못했어요');
  return '';
}

module.exports = { commonBinDirs, pathBetweenMarks, pathFromRegText, userPath, cliEnv, findCli, cliWhy };
