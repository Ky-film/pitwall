'use strict';
// API 사용량(OpenAI 플랫폼 · 구글 AI 스튜디오) 표 읽기 — 12-13 크롬에서 본 화면의 줄 모양으로 시험
const assert = require('assert');
const A = require('../src/api-usage');
let n = 0; const ok = (name, fn) => { fn(); n++; };

ok('금액 글: 달러·원, 천 단위 줄임', () => {
  assert.deepStrictEqual(A.parseMoney('US$1,234.50'), { cur: '$', n: 1234.5 });
  assert.deepStrictEqual(A.parseMoney('₩1.01K'), { cur: '₩', n: 1010 });
  assert.strictEqual(A.parseMoney('설정되지 않음'), null);
  assert.strictEqual(A.tidyMoney('US$0.00'), '$0.00');
  assert.strictEqual(A.fmtMoney(A.sumMoney(['₩1.01K', '₩0.00'])), '₩1,010');
  assert.strictEqual(A.sumMoney(['$1.00', '₩5']), null);   // 통화가 섞이면 더하지 않음
});
ok('OpenAI 지출 표: 줄 = 프로젝트 | 추이 | 고른 기간 | 이번 달 | 한도', () => {
  const rows = [['프로젝트', '추이', '선택 기간 지출 : 오름차순 정렬', '월간 지출액', '한도'], ['Default project', '', 'US$0.00', 'US$3.20', '설정되지 않음'], ['words', '', 'US$1.00', 'US$10.00', 'US$50.00']];
  const r = A.tableResult('openai', 'OpenAI 플랫폼', JSON.stringify({ rows }), A.parseOpenaiRows);
  assert.strictEqual(r.state, 'ok'); assert.strictEqual(r.totalText, '$13.20');
  assert.deepStrictEqual(r.projects.map((p) => [p.name, p.monthText, p.limitText]), [['Default project', '$3.20', ''], ['words', '$10.00', '$50.00']]);
  // 아직 불러오는 중(금액 칸이 빔)이면 기다림
  assert.strictEqual(A.tableResult('openai', '', JSON.stringify({ rows: [rows[0], ['Default project', '', '', '', '']] }), A.parseOpenaiRows), null);
  assert.deepStrictEqual(A.tableResult('openai', '', 'LOGIN', A.parseOpenaiRows), { state: 'login', kind: 'openai' });
});
ok('AI 스튜디오 프로젝트 표: 줄 = 이름·id | 키 | 만든 날 | 이번 달 | 등급', () => {
  const rows = [['프로젝트', '키', '생성일', '월별 지출', '결제 등급', '상태', ''],
    ['openclaw\ngen-lang-client-0000000001', '키 1개', '2026. 11. 26.', '₩1.01K', 'My Billing Account\nTier 1', '', 'content_copy'],
    ['YEONG\ngen-lang-client-0000000002', '키 2개', '2026. 11. 19.', '₩0.00', 'My Billing Account\nTier 1', '', '']];
  const r = A.tableResult('google', 'AI 스튜디오', JSON.stringify({ rows }), A.parseGoogleRows);
  assert.strictEqual(r.totalText, '₩1,010');
  assert.deepStrictEqual(r.projects.map((p) => [p.id, p.name, p.monthText]), [['gen-lang-client-0000000001', 'openclaw', '₩1,010'], ['gen-lang-client-0000000002', 'YEONG', '₩0']]);
});
ok('Claude 콘솔: 워크스페이스별 묶기(기본 워크스페이스는 id 없음)', () => {
  const { costByWorkspace } = require('../src/extras');
  const m = costByWorkspace({ data: [{ group: { workspace_id: null }, cost: { amount: '100.5' } }, { group: { workspace_id: 'wrkspc_1' }, cost: { amount: '20' } }, { group: { workspace_id: null }, cost: { amount: '1.5' } }] });
  assert.strictEqual(m.get(''), 102); assert.strictEqual(m.get('wrkspc_1'), 20);
});
console.log(`api-usage.test.js: ${n}개 통과`);
