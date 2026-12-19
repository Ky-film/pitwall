// 바꿔 끼우는 스크립트의 차례 시험 — src/updater.js MAC_SH를 가짜 설치 폴더 · 가짜 명령(open · pkill · pgrep · ditto · xattr · codesign · cp)으로 실제로 돌림.
//   보는 것: 잘 켜지면 새것 · 새 버전이 안 켜지면 보관한 것으로 되돌림 · 보관 · 복사를 못 하면 아무것도 안 바꿈 · 앱이 안 꺼졌거나 앱이 포기했으면 손대지 않음.
//   윈도우 스크립트(WIN_PS1)는 같은 차례를 PowerShell로 쓴 것 — 여기서는 돌릴 수 없어(PowerShell 없음) 글에 그 차례가 있는지만 봄.
//   sh가 없는 곳(윈도우)에서는 건너뜀.
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { spawnSync } = require('child_process');
const { MAC_SH, WIN_PS1 } = require('../src/updater');
let n = 0;

{ // 윈도우 스크립트: 글에 같은 차례가 있는지(돌려 보지는 못함)
  const at = (s) => { const i = WIN_PS1.indexOf(s); assert.ok(i >= 0, `윈도우 스크립트에 없음: ${s}`); return i; };
  assert.ok(at("'update-started'") < at('Wait-Process') && at('Wait-Process') < at("'update-cancel'") && at("'update-cancel'") < at("'app-running'"));
  assert.ok(at("'app-running'") < at('Copy-Item -LiteralPath $Asar -Destination $bak'));                 // 앱이 꺼진 뒤에만 건드림
  assert.ok(at('Copy-Item -LiteralPath $Asar -Destination $bak') < at('Copy-Item -LiteralPath $Pkg -Destination $Asar'));   // 보관이 먼저
  assert.ok(at("Result 'failed' $why") < at("'update-ok') -Force"));                                      // 바꾸기 전에 실패하면 결과를 쓰고 옛 것을 켬
  assert.ok(at("Result 'ok' ''") < at('rolling back') && at('rolling back') < at("Result 'rolledback' 'no-start'"));
  assert.ok(WIN_PS1.trim().endsWith('StartApp'));                                                          // 되돌린 뒤 결과를 쓰고 나서 켬
  assert.ok(!/Stop-Process[^\n]*\$AppPid/.test(WIN_PS1));                                                   // 쓰고 있는 앱을 억지로 끄지 않음
  n++; console.log('  통과: 윈도우 스크립트에 같은 차례(시작 표시 → 기다림 → 보관 → 바꾸기 → 잘 켜짐 기다림 → 되돌리기)');
}

if (process.platform === 'win32' || spawnSync('/bin/sh', ['-c', 'true']).status !== 0) { console.log(`updater-script.test.js: ${n}개 통과(sh가 없어 스크립트 돌리기는 건너뜀)`); process.exit(0); }

/** 가짜 세상 하나: 설치 폴더(AIHub.app) · 받은 파일 · 표시 폴더 · 가짜 명령들. mode = 새 버전이 켜지나('good') 안 켜지나('bad') */
function world({ kind = 'asar', mode = 'good', cpFail = '', cancel = false, alivePid = false } = {}) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'upsh-'));
  const app = path.join(d, 'AIHub.app'), res = path.join(app, 'Contents', 'Resources'), state = path.join(d, 'state'), bin = path.join(d, 'bin');
  for (const x of [res, state, bin]) fs.mkdirSync(x, { recursive: true });
  const asar = path.join(res, 'app.asar'), file = path.join(d, 'new.bin');
  fs.writeFileSync(asar, 'OLD'); fs.writeFileSync(file, 'NEW');
  const sh = (name, body) => fs.writeFileSync(path.join(bin, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  // open = 앱 켜기: 켜진 앱이 '잘 켜짐' 표시를 남김. 새 버전(NEW)이고 mode가 bad면 아무것도 안 남김(켜지지 않는 새 버전)
  sh('open', `echo "open $(cat "$1/Contents/Resources/app.asar")" >> "${d}/calls.log"\nif [ "$(cat "$1/Contents/Resources/app.asar")" = NEW ] && [ "$FAKE_MODE" = bad ]; then exit 0; fi\n: > "${state}/update-ok"`);
  sh('pkill', `echo "pkill $*" >> "${d}/calls.log"; exit 0`);
  sh('pgrep', 'exit 1');   // 켜진 앱 없음(가짜 open은 프로세스를 남기지 않음)
  sh('xattr', 'exit 0'); sh('codesign', 'exit 0');
  sh('ditto', 'mkdir -p "$4/AIHub.app/Contents/Resources" && /bin/cp "$3" "$4/AIHub.app/Contents/Resources/app.asar"');   // ditto -x -k <zip> <폴더>
  sh('cp', 'case "$*" in *"$FAKE_CP_FAIL"*) [ -n "$FAKE_CP_FAIL" ] && exit 1;; esac\nexec /bin/cp "$@"');
  if (cancel) fs.writeFileSync(path.join(state, 'update-cancel'), '1');
  const script = path.join(d, 'apply.sh'); fs.writeFileSync(script, MAC_SH, { mode: 0o755 });
  const r = spawnSync('/bin/sh', [script, alivePid ? String(process.pid) : '999999', kind, file, app, state, '1797000000000', '3', '2'], {
    env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, TMPDIR: d, FAKE_MODE: mode, FAKE_CP_FAIL: cpFail }, encoding: 'utf8', timeout: 60000,
  });
  const read = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return null; } };
  const result = (() => { try { return JSON.parse(read(path.join(state, 'update-result.json'))); } catch { return null; } })();
  return { code: r.status, asar: read(asar), bak: read(`${asar}.bak`), result, calls: (read(path.join(d, 'calls.log')) || '').trim().split('\n').filter(Boolean), fileLeft: fs.existsSync(file), started: fs.existsSync(path.join(state, 'update-started')), log: read(path.join(d, 'aihub_update.log')) || '', err: r.stderr };
}
const opens = (w) => w.calls.filter((c) => c.startsWith('open')).map((c) => c.slice(5));
const ok = (name, fn) => { fn(); n++; console.log('  통과:', name); };

ok('알맹이: 새 버전이 잘 켜짐 → 새것으로 · 결과 ok · 받은 파일 치움 · 옛것은 .bak에', () => {
  const w = world();
  assert.strictEqual(w.asar, 'NEW'); assert.strictEqual(w.bak, 'OLD');
  assert.deepStrictEqual(w.result, { status: 'ok', why: '', target: 1797000000000 });
  assert.deepStrictEqual(opens(w), ['NEW']); assert.strictEqual(w.fileLeft, false); assert.ok(w.started);
});
ok('알맹이: 새 버전이 켜지지 않음 → 보관한 것으로 되돌리고 옛 버전을 켬 · 결과 rolledback', () => {
  const w = world({ mode: 'bad' });
  assert.strictEqual(w.asar, 'OLD');
  assert.deepStrictEqual(w.result, { status: 'rolledback', why: 'no-start', target: 1797000000000 });
  assert.deepStrictEqual(opens(w), ['NEW', 'OLD']);
  assert.ok(/rolling back/.test(w.log));
});
ok('알맹이: 보관을 못 함(설치 폴더에 쓸 수 없음) → 아무것도 안 바꾸고 옛 버전을 켬 · 결과 failed backup', () => {
  const w = world({ cpFail: 'app.asar.bak' });
  assert.strictEqual(w.asar, 'OLD'); assert.deepStrictEqual(opens(w), ['OLD']);
  assert.strictEqual(w.result.status, 'failed'); assert.strictEqual(w.result.why, 'backup');
});
ok('알맹이: 새것을 못 씀 → 보관한 것 그대로 · 결과 failed copy', () => {
  const w = world({ cpFail: 'new.bin' });
  assert.strictEqual(w.asar, 'OLD'); assert.deepStrictEqual(opens(w), ['OLD']);
  assert.strictEqual(w.result.why, 'copy');
});
ok('앱이 포기함(그만 표시) → 아무것도 안 함', () => {
  const w = world({ cancel: true });
  assert.strictEqual(w.asar, 'OLD'); assert.strictEqual(w.result, null); assert.deepStrictEqual(w.calls, []); assert.strictEqual(w.bak, null);
});
ok('앱이 꺼지지 않음 → 끄지도 바꾸지도 않음 · 결과 failed app-running', () => {
  const w = world({ alivePid: true });
  assert.strictEqual(w.asar, 'OLD'); assert.deepStrictEqual(w.calls, []);   // pkill도 부르지 않음
  assert.strictEqual(w.result.why, 'app-running');
});
ok('앱 전체: 잘 켜짐 → 새 앱 · 안 켜짐 → 옛 앱을 제자리로 되돌림', () => {
  const good = world({ kind: 'full' });
  assert.strictEqual(good.asar, 'NEW'); assert.strictEqual(good.result.status, 'ok');
  const bad = world({ kind: 'full', mode: 'bad' });
  assert.strictEqual(bad.asar, 'OLD'); assert.strictEqual(bad.result.status, 'rolledback'); assert.deepStrictEqual(opens(bad), ['NEW', 'OLD']);
});
console.log(`updater-script.test.js: ${n}개 통과`);
