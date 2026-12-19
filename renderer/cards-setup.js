'use strict';
/**
 * renderer/cards-setup.js — 처음 준비가 필요한 칸의 안내 상자: OpenClaw 연결(openclawSetupBox) · 안티그래비티 설치/로그인(agySetupBox) ·
 *   설치 묻기(agyInstallAsk — 설정 › 계정도 같이 씀). 칸 짜기(cards.js column)가 로그인/오류 띠 자리에 넣는다.
 * 실리는 곳: index.html <script> 24개 가운데 4째(앞 cards-meters.js · 뒤 cards-higgs.js)
 * 전역으로 내놓는 이름(함수): openclawSetupBox · agySetupBox · agyInstallAsk
 * 조심할 것: // 안전: 설치는 바깥 스크립트(구글 공식 설치 스크립트)를 돌리므로 늘 한 번 묻고(agyInstallAsk) 실행한다.
 */

/** OpenClaw 연결 안내(아직 연결 전·주소 없음) — 본체면 명령으로, 다른 컴퓨터면 웹 화면 페어링 (12-14) */
function openclawSetupBox(a) {
  const step = (n, title, text, on) => el('div', { class: `agy-step${on ? ' on' : ''}` }, [
    el('span', { class: 'agy-n', text: String(n) }),
    el('div', {}, [el('b', { text: title }), el('span', { class: 'muted', text })]),
  ]);
  const noUrl = !a.gatewayUrl;
  const scope = /권한 부족|missing scope|insufficient scope/i.test(a.error || '');   // 게이트웨이가 돌려주는 글(한 · 영)
  return el('div', { class: 'notice agy-setup' }, [
    el('b', { text: T('OpenClaw 연결') }),
    step(1, T('게이트웨이 주소'), noUrl ? T('없음 (이 컴퓨터가 본체가 아닐 때만 입력)') : a.gatewayUrl, noUrl),
    step(2, T('이 컴퓨터 페어링'), T('웹 화면의 \'이 브라우저 페어링\' → 본체 터미널에서 openclaw pair 코드'), !noUrl && !scope),
    // 페어링은 됐는데 비용을 읽을 권한이 없을 때(12-15 12:04) — 받은 편지함의 '제한된 접근'에서 관리자 권한 요청 → 본체에서 승인
    ...(scope ? [step(3, T('관리자 권한 승인'), T('연결하기 창 › 받은 편지함 › 시스템 › 제한된 접근 › 관리자 요청 → 본체 터미널에서 openclaw devices approve 요청 ID'), true)] : []),
    el('div', { class: 'agy-row' }, [
      el('button', { class: 'btn primary small', text: T('연결하기'), onclick: () => openclawAddressModal(a.gatewayUrl || '', (url) => api.openclawConnect(a.id, url)) }),
      el('button', { class: 'btn small ghost', text: T('다시 확인'), onclick: () => api.refresh() }),
    ]),
  ]);
}
/**
 * 안티그래비티 처음 준비 — ① 설치(없을 때) ② 로그인 (12-12 22:56·22:57 "편하게 로그인까지 … 설치도되도록")
 *   단추를 누르면 PowerShell 창이 뜨고, 허브가 몇 초마다 다시 읽어 끝나면 저절로 다음 단계·숫자로 바뀜.
 */
function agySetupBox(a) {
  const missing = a.errorCode === 'AGY_MISSING';
  const step = (n, title, text, on) => el('div', { class: `agy-step${on ? ' on' : ''}` }, [
    el('span', { class: 'agy-n', text: String(n) }),
    el('div', {}, [el('b', { text: title }), el('span', { class: 'muted', text })]),
  ]);
  const msg = el('span', { class: 'muted agy-msg' });
  const btn = el('button', { class: 'btn primary small', text: missing ? T('설치하기') : T('로그인하기') });
  const go = async () => {
    btn.disabled = true;
    const r = await (missing ? api.agyInstall(a.id) : api.agyLogin(a.id));
    msg.textContent = r?.ok ? (missing ? T('설치 창을 열었어요. 설치가 끝나면 로그인 단계로 넘어가요.') : T('로그인 창을 열었어요. 로그인하면 사용량이 표시돼요.')) : T('실패했어요: {0}', [r?.reason || '']);
    setTimeout(() => { btn.disabled = false; }, 4000);
  };
  // 설치는 한 번 묻고(바깥 스크립트를 돌리므로) · 로그인은 바로
  btn.addEventListener('click', () => (!missing ? go() : agyInstallAsk(a, go)));
  return el('div', { class: 'notice agy-setup' }, [
    el('b', { text: T('Antigravity 준비') }),
    step(1, T('명령줄 도구 설치'), missing ? T('설치 안 됨') : T('완료'), missing),
    step(2, T('Google 계정 로그인'), missing ? T('설치 후') : T('Antigravity 앱에 로그인돼 있으면 바로 연결돼요'), !missing),
    el('div', { class: 'agy-row' }, [btn, el('button', { class: 'btn small ghost', text: T('다시 확인'), onclick: () => api.refresh() })]),
    msg,
  ]);
}

/** 안티그래비티 명령줄 도구 설치 — 한 번 묻고 실행 (칸·설정 › 계정이 같이 씀). go가 없으면 바로 설치 */
function agyInstallAsk(a, go = () => api.agyInstall(a.id)) {
  openModal(T('Antigravity 명령줄 도구를 설치할까요?'),
    state?.platform === 'darwin'
      ? T('Google 공식 설치 스크립트(antigravity.google/cli/install.sh)를 터미널 창에서 실행해요. 1분쯤 걸리고, 관리자 암호는 필요 없어요. 처음 한 번 \'PitwAll이 터미널을 제어하려고 함\' 창이 뜨면 \'허용\'을 누르세요. 끝나면 이 칸이 로그인 단계로 넘어가요.')
      : T('Google 공식 설치 스크립트(antigravity.google/cli/install.ps1)를 PowerShell 창에서 실행해요. 1분쯤 걸리고, 관리자 권한은 필요 없어요. 끝나면 이 칸이 로그인 단계로 넘어가요.'),
    [el('button', { text: T('취소'), onclick: closeModal }), el('button', { text: T('설치'), class: 'primary', onclick: () => { closeModal(); go(); } })]);
}
