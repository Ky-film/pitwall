'use strict';
/**
 * src/main/session-url.js — 세션 → 열 주소.
 *
 * 맡은 일: 화면이 고른 세션(id · kind)을 실제로 열 https 주소로 바꾼다. 허브가 아는 주소만 — 화면이 보낸 주소는 믿지 않는다.
 * 누가 부르나: rooms.js(같은 창 안의 방) · ipc/rooms.js(session:open — 따로 창 · session:openExternal — 평소 브라우저).
 * 조심할 것:
 *   - 안전: 모르는 세션이면 null(열지 않음). OpenClaw는 그 칸의 게이트웨이 주소로 시작할 때만, Gemini는 gemini.google.com/app/ 일 때만.
 *   - 시험(CU_FUZZ)에서만 시험 도구가 띄운 이 컴퓨터 안의 빈 쪽 주소를 준다(global.__fuzzRoomUrl — test/fuzz-driver.js).
 */
const S = require('./state');

/**
 * 세션 → 열 주소. Claude: 대화 /chat/{uuid}, 코드 세션 /code/session_… (목록의 id는 'cse_…')
 *   OpenClaw(12-15 15:11): 허브가 읽어 둔 세션 목록에서 같은 id의 주소를 찾음 — 화면이 보낸 주소는 믿지 않고,
 *   그 칸의 게이트웨이 주소로 시작할 때만 엶. 못 찾으면 null(열지 않음).
 */
function sessionUrl(session, account = null) {
  const { poller, higgsPrices } = S;
  // 시험(CU_FUZZ — test/fuzz-layout.sh): 가짜 계정의 세션을 진짜 방 길(room:open → roomLayout → roomToWindow → roomWindowToPane)로 돌려 보려고,
  //   바깥 사이트 대신 시험 도구가 이 컴퓨터 안에 띄운 빈 쪽 주소를 줌. 환경 변수가 없으면 이 줄은 아무 일도 하지 않음
  if (process.env.CU_FUZZ && typeof global.__fuzzRoomUrl === 'function') return global.__fuzzRoomUrl(session, account);
  // Gemini(12-15 15:33): 같은 방식 — 허브가 읽어 둔 최근 대화의 주소가 gemini.google.com/app/ 일 때만
  if (session.kind === 'gemini') {
    const a = poller && account ? poller.state().accounts.find((x) => x.id === account.id) : null;
    const hit = (a?.sessions || []).find((x) => x.id === session.id);
    return hit?.url && hit.url.startsWith('https://gemini.google.com/app/') ? hit.url : null;
  }
  // Higgsfield 생성물(12-15 22:46): 에셋 상세 주소 — id가 에셋 id 모양일 때만
  if (session.kind === 'higgsfield') {
    // 바로가기(12-15 23:41) — 정해 둔 주소만
    const fixed = {
      'hfs:assets': 'https://higgsfield.ai/asset/all', 'hfs:cinema': 'https://higgsfield.ai/generate', 'hfs:super': 'https://higgsfield.ai/supercomputer',
      'hfs:video': 'https://higgsfield.ai/ai/video', 'hfs:image': 'https://higgsfield.ai/ai/image',
    }[String(session.id || '')];
    if (fixed) return fixed;
    // 모델의 만들기 화면(12-16 00:19): hfm:<video|image>:<모델 이름> — 값 표에 있는 모델만.
    //   주소의 model 값은 값을 읽을 때 배운 것(slug). 아직 못 배웠으면 이름을 소문자-줄표로 바꾼 값 — 틀리면 사이트가 기본 모델로 엶.
    const hm = /^hfm:(video|image):(.{1,60})$/.exec(String(session.id || ''));
    if (hm) {
      const mod = (higgsPrices?.table?.models || []).find((x) => x.name === hm[2] && (x.kind || 'video') === hm[1]);
      if (!mod) return null;
      const slug = mod.slug || mod.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      return `https://higgsfield.ai/ai/${hm[1]}?model=${encodeURIComponent(slug)}`;
    }
    const m = /^hfg:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(String(session.id || ''));
    return m ? `https://higgsfield.ai/asset/all/${m[1]}` : null;
  }
  if (session.kind === 'openclaw') {
    const base = account && require('../services').normalizeGatewayUrl(account.gatewayUrl);
    const a = poller && account ? poller.state().accounts.find((x) => x.id === account.id) : null;
    const hit = (a?.sessions || []).find((x) => x.id === session.id);
    return base && hit?.url && hit.url.startsWith(`${base}/`) ? hit.url : null;
  }
  return session.kind === 'chat'
    ? `https://claude.ai/chat/${encodeURIComponent(session.id)}`
    : `https://claude.ai/code/${encodeURIComponent(String(session.id).replace(/^cse_/, 'session_'))}`;
}

module.exports = { sessionUrl };
