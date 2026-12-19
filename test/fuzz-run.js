'use strict';
/**
 * test/fuzz-run.js — 경우의 수 훑기를 띄우고 모으는 쪽(test/fuzz-layout.sh가 부름). 실제로 동작을 돌리고 재는 것은 test/fuzz-driver.js(앱 안).
 *
 *   한 번 띄우기 = (화면 크기 · 씨앗) 하나. 씨앗에서 그 실행의 상태 조합(계정 수 · Higgsfield · 한 줄 칸 수 · 칸만 띄우기 · 메뉴바 자동 숨김 ·
 *     창 높이 자동 맞춤 · 세션 쌓는 방향 · 테마 · 처음 창 크기)을 정하고(caseOf — 같은 씨앗이면 늘 같은 조합), 그 씨앗으로 동작 차례도 정해진다.
 *   화면 크기는 xvfb의 화면 크기로 만든다. '1920x1080@1.25'처럼 @배율을 붙이면 그 배율(윈도우 125% 같은 것)로 띄운다.
 *
 *   쓰는 법(보통은 fuzz-layout.sh로):
 *     node test/fuzz-run.js                                  화면 크기 다섯 × 씨앗 20 × 동작 50 (= 5,000개, 둘씩 같이 돌려 50분쯤)
 *     node test/fuzz-run.js --seeds 4 --steps 40             빨리 한 번(15분쯤)
 *     node test/fuzz-run.js --one 1280x720:1003 --steps 17   걸린 씨앗을 17째 동작까지만 다시(같은 차례가 나옴). --shot-all 이면 동작마다 사진
 *     node test/fuzz-run.js --pins                           Higgsfield 칸 자리 전수 검사(한 줄 칸 수 1~8 × 가로 1~3 × 모든 줄 · 칸, 계정 2 · 4 · 7 · 12개 — 6분쯤)
 *     --end-js "<JS>"   (--one과 함께) 다 돈 뒤 허브 화면에서 돌려 볼 JS — 결과가 터미널에 찍힘
 *     --screens 1280x720,1366x768   --jobs 2   --out <폴더>(기본 /tmp/fuzz-layout)   --only openSide,fold,…(이 동작들만)
 *   결과: <out>/<화면>_s<씨앗>/log.jsonl · result.json · bad_*.png, <out>/summary.json, 터미널에 표. 걸린 것이 있으면 끝 코드 1.
 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.join(__dirname, '..');
const arg = (name, def) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? def : (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true); };
const SCREENS = String(arg('screens', '1280x720,1366x768,1536x864,1920x1080,2560x1440')).split(',');
const SEEDS = Number(arg('seeds', 20)), STEPS = Number(arg('steps', 50)), JOBS = Number(arg('jobs', 2));
const OUT = path.resolve(String(arg('out', '/tmp/fuzz-layout')));
const ONLY = arg('only', '') ? String(arg('only')).split(',') : null;

/** 씨앗 있는 난수(fuzz-driver.js와 같은 것) */
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/**
 * 씨앗 → 그 실행의 상태 조합. 계정 수 · Higgsfield는 씨앗 끝자리로 고르게 돌리고(씨앗 10개면 5 × 2가 한 번씩), 나머지는 난수로.
 *   화면 [w, h]는 '처음 창 크기' 후보를 정할 때만 씀.
 */
function caseOf(seed, [sw, sh]) {
  const r = rng(seed * 7919 + 13), pick = (a) => a[Math.floor(r() * a.length)], k = seed % 1000;
  const accounts = [1, 2, 4, 7, 12][k % 5], higgs = Math.floor(k / 5) % 2 === 1, mix = r() < 0.4;
  const [look, mode] = pick([['basic', 'dark'], ['basic', 'dark'], ['basic', 'light'], ['basic', 'light'], ['glass', 'dark'], ['glass', 'light']]);
  const win = pick([null, [1100, 760], [1100, 760], [700, 520], [460, 620], [sw, sh], [Math.round(sw * 0.6), Math.round(sh * 0.6)]]);
  const settings = {
    onboarded: true, look, mode, mono: r() < 0.1, perRow: pick([5, 5, 5, 3, 1, 10, 2]), sessRows: pick([5, 5, 5, 2, 10]), cardScale: pick(['auto', 'auto', 'auto', 0.8, 1.3]),
    floatFrame: r() < 0.25, floatClear: r() < 0.7, autoHideBar: r() < 0.25, fitHeight: r() >= 0.25, roomStack: r() < 0.4 ? 'v' : 'h',
    ...(win ? { windowSize: { w: Math.min(win[0], sw), h: Math.min(win[1], sh) } } : {}),
  };
  const env = { CU_FEED: '1', CU_SIM_COUNT: String(accounts), ...(accounts > 4 ? { CU_SIM_MANY: String(accounts + 2) } : {}), ...(higgs ? { CU_SIM_HIGGS: '1' } : {}), ...(mix ? { CU_SIM_MIX: '1' } : {}) };
  const label = `계정 ${accounts}${higgs ? ' +Higgsfield' : ''}${mix ? ' 섞음' : ''} · ${look} ${mode}${settings.mono ? ' 흑백' : ''} · 한 줄 ${settings.perRow}칸 · 칸 ${settings.cardScale} · 세션 ${settings.sessRows}줄`
    + ` · 쌓기 ${settings.roomStack}${settings.floatFrame ? ' · 칸만 띄우기' : ''}${settings.autoHideBar ? ' · 메뉴바 숨김' : ''}${settings.fitHeight ? '' : ' · 높이 맞춤 끔'} · 처음 창 ${win ? `${settings.windowSize.w}x${settings.windowSize.h}` : '정한 적 없음'}`;
  return { settings, env, label, axes: { accounts, higgs, mix, look, mode, perRow: settings.perRow, float: settings.floatFrame, autoHide: settings.autoHideBar, fitHeight: settings.fitHeight, stack: settings.roomStack, win: win ? 'set' : 'none' } };
}

/** 화면 글('1920x1080' · '1920x1080@1.25') → { xvfb 화면, 배율, 앱이 보는 크기 } */
function screenOf(spec) {
  const m = /^(\d+)x(\d+)(?:@([\d.]+))?$/.exec(spec);
  if (!m) throw new Error(`화면 크기를 읽지 못함: ${spec}`);
  const scale = Number(m[3]) || 1;
  return { spec, w: Number(m[1]), h: Number(m[2]), scale, dip: [Math.round(Number(m[1]) / scale), Math.round(Number(m[2]) / scale)] };
}

/** Higgsfield 칸 자리 전수 검사(--pins) 한 번의 상태: 계정 n개(Higgsfield 포함) · 큰 창 · 창 높이 맞춤 끔 */
function pinCaseOf(accounts) {
  return { settings: { onboarded: true, perRow: 5, fitHeight: false, windowSize: { w: 2300, h: 1300 } }, label: `Higgsfield 자리 전수 — 계정 ${accounts}`, axes: { accounts },
    env: { CU_FEED: '1', CU_SIM_HIGGS: '1', CU_SIM_COUNT: String(accounts), ...(accounts > 4 ? { CU_SIM_MANY: String(accounts + 2) } : {}) } };
}

function runOne(spec, seed, pins = 0) {
  const sc = screenOf(spec), c = pins ? pinCaseOf(pins) : caseOf(seed, sc.dip);
  const dir = path.join(OUT, pins ? `pins_${pins}` : `${spec.replace('@', 'x')}_s${seed}`);
  fs.rmSync(dir, { recursive: true, force: true });   // 지난 실행의 것(시험 결과 폴더 안)
  fs.mkdirSync(path.join(dir, 'cfg', 'ClaudeUsage'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'cfg', 'ClaudeUsage', 'settings.json'), JSON.stringify(c.settings));
  fs.writeFileSync(path.join(dir, 'case.json'), JSON.stringify({ screen: spec, seed, ...c }, null, 1));
  const cfg = { seed, steps: pins ? 400 : STEPS, out: dir, ...(pins ? { mode: 'pins' } : {}), ...(ONLY ? { only: ONLY } : {}), ...(arg('shot-all', false) ? { shotAll: true } : {}), ...(arg('end-js', '') ? { endJs: String(arg('end-js')) } : {}) };
  const electron = path.join(ROOT, 'node_modules', '.bin', 'electron');
  // --disable-backgrounding-occluded-windows: 따로 연 세션 창이 허브 창을 다 가리면 크로미엄이 허브 화면을 '안 보임'으로 쳐서 그리기 · 애니메이션을 멈춤
  //   (실제로도 그런데, 가려진 동안은 보이지 않으니 문제가 아님). 여기서는 창 관리자가 없어 새 창이 늘 허브 위에 겹쳐 뜨므로, 재는 동안 멈추지 않게 끔
  // --disable-component-update: 크로미엄이 스스로 바깥 서버에 묻는 것(부품 업데이트)을 끔 — 시험은 이 컴퓨터 밖으로 아무것도 보내지 않음
  const args = ['-a', '-s', `-screen 0 ${sc.w}x${sc.h}x24`, electron, '--no-sandbox', '--disable-component-update', '--disable-background-networking', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', ...(sc.scale !== 1 ? [`--force-device-scale-factor=${sc.scale}`] : []), '.'];
  return new Promise((resolve) => {
    const t0 = Date.now();
    const p = spawn('xvfb-run', args, { cwd: ROOT, env: { ...process.env, ...c.env, XDG_CONFIG_HOME: path.join(dir, 'cfg'), CU_FUZZ: JSON.stringify(cfg) }, stdio: ['ignore', 'pipe', 'pipe'] });
    let log = '';
    p.stdout.on('data', (d) => { log += d; }); p.stderr.on('data', (d) => { log += d; });
    const kill = setTimeout(() => { try { p.kill('SIGKILL'); } catch { /* 이미 끝남 */ } }, ((pins ? 400 : STEPS) * 6 + 120) * 1000);
    p.on('close', () => {
      clearTimeout(kill);
      fs.writeFileSync(path.join(dir, 'out.log'), log);
      for (const l of log.split('\n')) if (l.startsWith('[훑기 끝 JS]')) console.log(l);
      let res = null;
      try { res = JSON.parse(fs.readFileSync(path.join(dir, 'result.json'), 'utf8')); } catch { res = { steps: 0, bad: 1, codes: { 'E-오류': 1 }, first: { 'E-오류': { i: -1, msg: '결과 파일이 없음(앱이 뜨지 않았거나 죽음) — out.log를 볼 것' } }, acts: {}, metrics: {}, ended: '결과 없음' }; }
      resolve({ spec, seed, dir, label: c.label, axes: c.axes, sec: Math.round((Date.now() - t0) / 1000), ...res });
    });
  });
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  let jobs = [];
  const one = arg('one', '');
  if (arg('pins', false)) jobs = [2, 4, 7, 12].map((n) => ['2560x1440', 1, n]);   // Higgsfield 칸 자리 전수 검사: 계정 2 · 4 · 7 · 12개(7 · 12개에는 Higgsfield가 둘 · 셋)
  else if (one) { const [spec, seed] = String(one).split(':'); jobs = [[spec, Number(seed)]]; }
  else SCREENS.forEach((spec, si) => { for (let k = 1; k <= SEEDS; k++) jobs.push([spec, (si + 1) * 1000 + k]); });
  // 화면 크기를 번갈아 돌림(중간에 끊어도 모든 크기가 조금씩은 돌게)
  if (!one && !arg('pins', false)) jobs.sort((a, b) => (a[1] % 1000) - (b[1] % 1000) || a[1] - b[1]);
  const results = [];
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const [spec, seed, pins] = jobs[next++];
      const r = await runOne(spec, seed, pins);
      results.push(r);
      console.log(`${String(results.length).padStart(3)}/${jobs.length} ${spec} 씨앗 ${seed} — 동작 ${r.steps} 걸림 ${r.bad} ${JSON.stringify(r.codes)} ${r.ended !== 'ok' ? r.ended : ''} (${r.sec}초)  [${r.label}]`);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(JOBS, jobs.length)) }, (_, i) => new Promise((res) => setTimeout(res, i * 1500)).then(worker)));

  // ── 모으기: 화면 크기마다 · 코드마다 · 동작마다
  const sum = { runs: results.length, steps: 0, bad: 0, byScreen: {}, byCode: {}, acts: {}, axes: {}, known: {}, metrics: {} };
  for (const r of results) {
    sum.steps += r.steps; sum.bad += r.bad;
    const s = sum.byScreen[r.spec] || (sum.byScreen[r.spec] = { runs: 0, steps: 0, bad: 0, codes: {} });
    s.runs++; s.steps += r.steps; s.bad += r.bad;
    for (const [c, n] of Object.entries(r.codes || {})) { s.codes[c] = (s.codes[c] || 0) + n; const b = sum.byCode[c] || (sum.byCode[c] = { n: 0, runs: 0, where: [] }); b.n += n; b.runs++; if (b.where.length < 6) b.where.push(`${r.spec}:${r.seed}@${r.first[c]?.i} ${String(r.first[c]?.msg || '').slice(0, 200)}`); }
    for (const [a, n] of Object.entries(r.acts || {})) sum.acts[a] = (sum.acts[a] || 0) + n;
    for (const [k, n] of Object.entries(r.known || {})) sum.known[k] = (sum.known[k] || 0) + n;
    for (const [k, v] of Object.entries(r.axes || {})) { const ax = sum.axes[k] || (sum.axes[k] = {}); ax[v] = (ax[v] || 0) + 1; }
    const M = sum.metrics[r.spec] || (sum.metrics[r.spec] = { minRoomW: null, minRoomH: null, maxFillW: 0, maxFillH: 0 });
    for (const k of ['minRoomW', 'minRoomH']) if (r.metrics?.[k] != null && (M[k] == null || r.metrics[k] < M[k])) M[k] = r.metrics[k];
    for (const k of ['maxFillW', 'maxFillH']) M[k] = Math.max(M[k], r.metrics?.[k] || 0);
  }
  fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify({ ...sum, results: results.map(({ spec, seed, label, steps, bad, codes, first, ended, sec }) => ({ spec, seed, label, steps, bad, codes, first, ended, sec })) }, null, 1));
  console.log(`\n── 모음: 실행 ${sum.runs} · 동작 ${sum.steps} · 걸림 ${sum.bad}`);
  for (const [spec, s] of Object.entries(sum.byScreen)) console.log(`  ${spec.padEnd(16)} 실행 ${s.runs} · 동작 ${s.steps} · 걸림 ${s.bad} ${JSON.stringify(s.codes)}  가장 좁은 방 ${sum.metrics[spec].minRoomW}px · 가장 낮은 방 ${sum.metrics[spec].minRoomH}px`);
  for (const [c, b] of Object.entries(sum.byCode).sort((x, y) => y[1].n - x[1].n)) { console.log(`  ${c} × ${b.n} (실행 ${b.runs})`); for (const w of b.where.slice(0, 3)) console.log(`      ${w}`); }
  if (Object.keys(sum.known).length) console.log(`  알려 둔 것(걸림으로 세지 않음 — test/fuzz-driver.js '알려 둔 것'): ${JSON.stringify(sum.known)}`);
  console.log(`걸린 경우: ${sum.bad}`);
  process.exit(sum.bad ? 1 : 0);
}
main();
