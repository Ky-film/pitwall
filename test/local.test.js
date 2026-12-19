'use strict';
// 터미널 대화(Claude Code·Codex) 읽기 — 가짜 홈 폴더로 시험 (제목·시각만 읽는지, 칸에 맞게 붙는지)
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const L = require('../src/local-sessions');

let n = 0;
const ok = async (name, fn) => { await fn(); n++; };

(async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-local-'));
  const proj = path.join(home, '.claude', 'projects', '-work-app');
  fs.mkdirSync(proj, { recursive: true });
  const SECRET = '비밀 대화 내용 — 이 글은 결과 어디에도 나오면 안 됨';
  fs.writeFileSync(path.join(proj, '11111111-aaaa-bbbb-cccc-000000000001.jsonl'), [
    JSON.stringify({ type: 'user', cwd: 'C:\\work\\my app', entrypoint: 'cli', message: { content: SECRET } }),
    JSON.stringify({ type: 'ai-title', aiTitle: '처음 제목', sessionId: 'x' }),
    JSON.stringify({ type: 'assistant', message: { content: SECRET + ' "type":"ai-title" 흉내' } }),
    JSON.stringify({ type: 'ai-title', aiTitle: '로그인 화면 고치기', sessionId: 'x' }),
  ].join('\n') + '\n');
  fs.writeFileSync(path.join(proj, '11111111-aaaa-bbbb-cccc-000000000002.jsonl'),
    JSON.stringify({ type: 'user', cwd: '/home/me/site', entrypoint: 'claude-desktop', message: { content: SECRET } }) + '\n');
  const old = path.join(proj, '11111111-aaaa-bbbb-cccc-000000000003.jsonl');
  fs.writeFileSync(old, JSON.stringify({ type: 'ai-title', aiTitle: '오래된 대화' }) + '\n');
  const past = new Date(Date.now() - 5 * 86400000); fs.utimesSync(old, past, past);
  fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify({ oauthAccount: { emailAddress: 'a@b.c', organizationUuid: '0a1b2c3d-1111-2222-3333-444455556666' } }));
  const d = new Date(); const p2 = (v) => String(v).padStart(2, '0');
  const cdx = path.join(home, '.codex', 'sessions', String(d.getFullYear()), p2(d.getMonth() + 1), p2(d.getDate()));
  fs.mkdirSync(cdx, { recursive: true });
  fs.writeFileSync(path.join(cdx, 'rollout-2026-12-13T10-00-00-22222222-aaaa-bbbb-cccc-000000000009.jsonl'),
    JSON.stringify({ type: 'session_meta', payload: { id: 'z', cwd: '/home/me/tool', originator: 'codex_vscode' } }) + '\n' + JSON.stringify({ type: 'msg', text: SECRET }) + '\n');

  const r = await L.readLocalSessions({ home, hours: 24, host: 'PC-A' });

  await ok('Claude Code: 제목은 마지막 제목 줄, 폴더는 cwd, 오래된 것은 뺌', () => {
    assert.strictEqual(r.claude.length, 2);
    const a = r.claude.find(s => s.id.endsWith('0001'));
    assert.strictEqual(a.title, '로그인 화면 고치기');
    assert.strictEqual(a.projectName, 'my app');
    assert.strictEqual(a.kind, 'local'); assert.strictEqual(a.state, 'stopped'); assert.strictEqual(a.noGo, true); assert.strictEqual(a.host, 'PC-A');
    const b = r.claude.find(s => s.id.endsWith('0002'));
    assert.strictEqual(b.title, '(제목 없음)'); assert.strictEqual(b.projectName, 'site');
    assert.strictEqual(a.via, 'cli'); assert.strictEqual(b.via, 'app');   // 터미널 / 데스크톱 앱
  });
  await ok('Codex: 폴더 이름이 제목', () => {
    assert.strictEqual(r.codex.length, 1);
    assert.strictEqual(r.codex[0].title, 'tool (Codex)');
    assert.strictEqual(r.codex[0].via, 'ide');
    assert.strictEqual(L.viaOf('codex_cli_rs'), 'cli'); assert.strictEqual(L.viaOf('remote_cowork'), 'app'); assert.strictEqual(L.viaOf(''), '');
  });
  await ok('대화 내용·이메일은 결과에 없음, 조직 id만 읽음', () => {
    const all = JSON.stringify(r);
    assert.ok(!all.includes('비밀 대화')); assert.ok(!all.includes('a@b.c'));
    assert.strictEqual(r.claudeOrg, '0a1b2c3d-1111-2222-3333-444455556666');
  });
  await ok('칸에 붙이기: 조직이 맞는 Claude 칸, Codex는 ChatGPT 칸, 숨긴 칸은 건너뜀', () => {
    const accounts = [
      { id: 'h', service: 'claude', orgId: null, hidden: true },
      { id: 'c1', service: 'claude', orgId: 'other' },
      { id: 'c2', service: 'claude', orgId: '0a1b2c3d-1111-2222-3333-444455556666' },
      { id: 'g', service: 'chatgpt', orgId: null },
    ];
    const m = L.assignLocal(accounts, r, []);
    assert.strictEqual(m.get('c2').length, 2); assert.ok(!m.has('c1')); assert.strictEqual(m.get('g').length, 1);
    // 조직을 모르면 첫 Claude 칸. ChatGPT 칸이 없으면 Codex 대화는 붙지 않음
    const m2 = L.assignLocal(accounts.slice(0, 2), { ...r, claudeOrg: '' }, []);
    assert.strictEqual(m2.get('c1').length, 2); assert.strictEqual(m2.size, 1);
  });
  await ok('다른 컴퓨터 것: 그 컴퓨터가 직접 읽은 것만, 내 컴퓨터·되돌아온 것은 뺌', () => {
    const now = Date.now();
    const boards = [
      { source: 'PC-B', payload: { source: 'PC-B', accounts: [{ key: 'other', service: 'claude', sessions: [
        { id: 'lc:PC-B:1', kind: 'local', title: 'B의 대화', at: now, local: true, host: 'PC-B', projectName: 'x' },
        { id: 'lc:PC-A:9', kind: 'local', title: '되돌아온 것', at: now, local: true, host: 'PC-A' },
        { id: 'web1', kind: 'chat', title: '웹 대화', at: now },
        { id: 'lc:PC-B:2', kind: 'local', title: '오래됨', at: now - 9 * 86400000, local: true, host: 'PC-B' },
      ] }] } },
      { source: 'PC-A', payload: { source: 'PC-A', accounts: [{ key: 'k', sessions: [{ id: 'lc:PC-A:1', title: '내 것', at: now, local: true, host: 'PC-A' }] }] } },
    ];
    const list = L.pickRemoteLocal(boards, 'PC-A', now - 86400000);
    assert.strictEqual(list.length, 1); assert.strictEqual(list[0].sessions.length, 1);
    assert.strictEqual(list[0].sessions[0].title, 'B의 대화'); assert.strictEqual(list[0].sessions[0].remote, true);
    const m = L.assignLocal([{ id: 'c1', service: 'claude', orgId: 'other' }], null, list);
    assert.strictEqual(m.get('c1')[0].host, 'PC-B');
  });
  fs.rmSync(home, { recursive: true, force: true });
  console.log(`local.test.js: ${n}개 통과`);
})().catch((e) => { console.error('✗ local.test.js', e); process.exit(1); });

// ── 명령줄 도구를 돌릴 환경(12-16) — 사용자의 설치 방식이 달라도 찾게 ──
{
  const assert = require('assert');
  const sv = require('../src/services');
  // 셸의 rc 파일이 다른 글을 찍어도 표시 사이만
  assert.strictEqual(sv.pathBetweenMarks('Welcome!\n__AIHUB_P__/Users/a/.nvm/versions/node/v22.1.0/bin:/usr/bin__AIHUB_P__\nbye'), '/Users/a/.nvm/versions/node/v22.1.0/bin:/usr/bin');
  assert.strictEqual(sv.pathBetweenMarks('아무 글'), '');
  // 윈도우 레지스트리 글 — %이름%을 풂
  assert.strictEqual(sv.pathFromRegText('\r\nHKEY_CURRENT_USER\\Environment\r\n    Path    REG_EXPAND_SZ    %USERPROFILE%\\AppData\\Roaming\\npm;C:\\tools\r\n', { USERPROFILE: 'C:\\Users\\a' }), 'C:\\Users\\a\\AppData\\Roaming\\npm;C:\\tools');
  assert.strictEqual(sv.pathFromRegText('ERROR: The system was unable to find the specified registry key or value.'), '');
  // 못 돌린 까닭
  assert.ok(/Node\.js/.test(sv.cliWhy('\nenv: node: No such file or directory\n')));
  assert.ok(/찾지 못/.test(sv.cliWhy("'openclaw' is not recognized as an internal or external command")));
  assert.strictEqual(sv.cliWhy('{"ok":true}'), '');
  // 환경: 그 파일의 폴더가 PATH 맨 앞에, 겹치는 것 없이
  (async () => {
    const path = require('path');
    const fake = path.join(path.sep === '\\' ? 'C:\\x' : '/x', 'bin', 'openclaw');
    const env = await sv.cliEnv(fake);
    const key = Object.keys(env).find((k) => k.toUpperCase() === 'PATH');
    const parts = env[key].split(path.delimiter);
    assert.strictEqual(parts[0], path.dirname(fake));
    assert.strictEqual(new Set(parts).size, parts.length);
    assert.strictEqual(env.NO_COLOR, '1');
    console.log('  통과: 명령 환경(셸 PATH 표시 · 레지스트리 글 · 까닭 · PATH 앞에 그 파일의 폴더)');
  })().catch((e) => { console.error(e); process.exit(1); });
}
