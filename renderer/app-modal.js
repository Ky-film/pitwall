'use strict';
/**
 * renderer/app-modal.js — 작은 창(openModal · closeModal)과 그 창을 쓰는 일: 의견 보내기(사진 첨부 포함) · 업데이트 알림/창 ·
 *   원본 응답 보기 · 계정 지우기 확인 · 위젯으로 바꾸기.
 * 실리는 곳: index.html <script> 24개 가운데 23째(앞 app-menu.js · 뒤 app-init.js)
 * 전역으로 내놓는 이름(함수): openModal · feedbackImage · openFeedback · closeModal · buildText · renderUpdate · fillUpdateModal · openUpdateModal · showRaw
 *   confirmRemove · toWidget
 * 전역으로 내놓는 이름(값): modalOpen · FB_IMG_MAX · FB_IMG_BYTES · FB_IMG_TYPES · updState · updNoticeShown · updModalOpen
 * 조심할 것:
 *   · // 안전: 의견 '보내기' · '지금 업데이트'는 실제로 밖에 보내는 동작 — 사용자가 누를 때만, 시험에서 부르지 않는다.
 *   · // 안전: 첨부 사진은 파일을 그대로 보내지 않고 다시 그려 JPEG로 만든다(feedbackImage) — 사진이 아닌 파일 · 숨긴 것 · 위치 정보가 빠짐.
 *   · 작은 창이 열려 있는 동안 방 화면은 숨긴다(setRoomsHidden — panes-sync.js).
 */

// ─────────────────────────────────────────────────────────────
// 작은 창 (원본 보기 · 확인) — 열려 있는 동안 방 화면은 숨김(방 화면이 맨 위에 얹혀 가리므로)
// ─────────────────────────────────────────────────────────────
let modalOpen = false;
/**
 * 작은 창(#modal)을 엶 — title · body(글자만) · actions(버튼 요소 배열, 마지막 버튼에 초점) · raw=true면 원본 응답용 모양(.raw). 처음 열릴 때만 방 화면을 가림(setRoomsHidden +1 —
 *   closeModal이 -1)
 */
function openModal(title, body, actions = [], { raw = false } = {}) {
  $('#modal-title').textContent = title;
  const b = $('#modal-body');
  b.textContent = body;
  b.classList.toggle('raw', raw);
  $('#modal-actions').replaceChildren(...actions);
  $('#modal').hidden = false;
  if (!modalOpen) { modalOpen = true; setRoomsHidden(+1); }
  const box = $('.modal-box');
  box.animate([{ opacity: 0, transform: 'translateY(6px) scale(.985)' }, { opacity: 1, transform: 'none' }], { duration: 160, easing: EASE_OUT });
  (actions[actions.length - 1] || $('#modal-close')).focus();
}
/**
 * 의견 보내기(12-15 20:38 · 20:42) — 글을 적고 '보내기'를 누르면 개발자 저장소에 쌓임(main feedback:send). 메일·계정 정보는 쓰지 않음.
 *   함께 가는 것은 버전·만든 시각·운영체제 한 줄뿐 — 창에 그대로 보여 줌.
 *
 * 사진 첨부(12-16 03:18) — 3장까지: 버튼 · 붙여넣기(Ctrl+V) · 끌어다 놓기.
 *   ▣ 파일을 그대로 보내지 않는다: 사진으로 풀어(createImageBitmap) 캔버스에 다시 그린 뒤 JPEG로 만들어 보냄(feedbackImage).
 *       → 사진이 아닌 파일은 풀리지 않아 못 들어가고, 파일 안에 숨긴 것 · 위치 정보(EXIF)는 다시 그리면서 빠짐. 긴 변 1600px · 장당 650KB 안쪽으로 줄임.
 *   ▣ main이 한 번 더(개수 · 크기 · JPEG 머리) 보고, 서버 함수 hub_feedback_add_v2가 또 봄(앱을 거치지 않고 보내는 것까지) — 검사는 세 곳.
 *   ▣ 사진에 찍힌 내용은 그대로 가므로 창에 안내를 둠.
 */
const FB_IMG_MAX = 3;              // 한 번에 붙일 수 있는 사진 수(main · 서버와 같게)
const FB_IMG_BYTES = 650 * 1024;   // 다시 만든 JPEG 한 장의 크기 한도(서버 한도 700KB보다 조금 작게)
const FB_IMG_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/bmp'];   // 고를 수 있는 종류(SVG · GIF 등은 받지 않음)
/** 사진 파일 → 다시 그린 JPEG { b64, url(미리보기용 data:), bytes }. 사진으로 풀리지 않으면 null */
async function feedbackImage(file) {
  if (!file || !FB_IMG_TYPES.includes(file.type) || file.size > 25 * 1024 * 1024) return null;
  let bmp;
  try { bmp = await createImageBitmap(file); } catch { return null; }
  try {
    for (const [side, q] of [[1600, 0.82], [1600, 0.68], [1280, 0.68], [1024, 0.6], [800, 0.55]]) {   // 한도에 들 때까지 크기 · 화질을 낮춤
      const k = Math.min(1, side / Math.max(bmp.width, bmp.height));
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(bmp.width * k)); cv.height = Math.max(1, Math.round(bmp.height * k));
      const cx = cv.getContext('2d');
      cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);   // 투명한 PNG는 흰 바탕으로
      cx.drawImage(bmp, 0, 0, cv.width, cv.height);
      const url = cv.toDataURL('image/jpeg', q);
      const b64 = url.slice(url.indexOf(',') + 1);
      const bytes = Math.floor(b64.length * 0.75);
      if (bytes <= FB_IMG_BYTES) return { b64, url, bytes };
    }
    return null;
  } finally { bmp.close?.(); }
}
/**
 * 의견 창 열기. attach(글)를 주면 본문 끝에 그 글을 넣어 둔다 — 설정 › 일반 › 고급 › 환경 점검의 '의견에 붙이기'(12-16 09:36, settings-tools.js initEnvCheck).
 *   버튼의 click으로 바로 불리면 첫 인자가 이벤트이므로 글일 때만 씀. 보내기는 늘 사용자가 누른다.
 */
async function openFeedback(attach) {
  const info = await api.feedbackInfo?.().catch(() => null) || { foot: '' };
  const ta = el('textarea', { class: 'fb-text', rows: '6', maxlength: '4000', placeholder: T('불편한 점이나 필요한 기능을 적어 주세요.'), 'aria-label': T('의견 내용') });
  const msg = el('span', { class: 'set-msg' });
  const say = (t) => { msg.textContent = t; msg.classList.add('show'); };
  const WHY = {
    empty: T('내용을 적어 주세요'), busy: T('지금은 받을 수 없어요. 잠시 뒤 다시 보내 주세요'), nostore: T('보낼 곳이 설정되지 않았어요'),
    http: T('보내지 못했어요. 잠시 뒤 다시 보내 주세요'), net: T('보내지 못했어요. 인터넷 연결을 확인해 주세요'), img: T('사진을 보내지 못했어요. 사진을 빼고 다시 보내 주세요'),
  };
  // 사진
  let imgs = [];   // [{ b64, url, bytes }]
  const thumbs = el('div', { class: 'fb-thumbs' });
  const pick = el('input', { type: 'file', accept: FB_IMG_TYPES.join(','), multiple: true, hidden: true, 'aria-hidden': 'true', tabindex: '-1' });
  const addBtn = el('button', { class: 'btn ghost small', type: 'button', text: T('사진 첨부'), title: T('사진 {0}장까지 첨부 (붙여넣기 Ctrl+V · 끌어다 놓기)', [FB_IMG_MAX]), onclick: () => pick.click() });
  const drawThumbs = () => {
    thumbs.replaceChildren(...imgs.map((m, i) => el('span', { class: 'fb-thumb' }, [
      el('img', { src: m.url, alt: T('첨부 사진 {0}', [i + 1]) }),
      el('button', { class: 'fb-thumb-x', type: 'button', title: T('이 사진 빼기'), 'aria-label': T('첨부 사진 {0} 빼기', [i + 1]), onclick: () => { imgs.splice(i, 1); drawThumbs(); } }, [icon(ICON.close, 10)]),
    ])));
    thumbs.hidden = !imgs.length;
    addBtn.disabled = imgs.length >= FB_IMG_MAX;
    addBtn.textContent = imgs.length ? T('사진 첨부 ({0}/{1})', [imgs.length, FB_IMG_MAX]) : T('사진 첨부');
  };
  const addFiles = async (files) => {
    const list = [...files].filter((f) => f && String(f.type).startsWith('image/'));
    if (!list.length) return;
    let bad = 0;
    for (const f of list) {
      if (imgs.length >= FB_IMG_MAX) { say(T('사진은 {0}장까지 첨부할 수 있어요', [FB_IMG_MAX])); break; }
      const m = await feedbackImage(f);
      if (m) imgs.push(m); else bad++;
    }
    if (bad) say(T('PNG · JPG · WebP 사진만 첨부할 수 있어요'));
    drawThumbs();
  };
  pick.addEventListener('change', () => { addFiles(pick.files); pick.value = ''; });
  ta.addEventListener('paste', (e) => { const fs = [...(e.clipboardData?.files || [])]; if (fs.some((f) => String(f.type).startsWith('image/'))) { e.preventDefault(); addFiles(fs); } });
  const cancel = el('button', { class: 'btn ghost small', type: 'button', text: T('닫기'), onclick: closeModal });
  const send = el('button', { class: 'btn primary small', type: 'button', text: T('보내기'), onclick: async () => {
    if (!ta.value.trim()) { say(WHY.empty); ta.focus(); return; }
    send.disabled = true; say(T('보내는 중…'));
    const r = await api.feedbackSend?.(ta.value, imgs.map((m) => m.b64)).catch(() => ({ ok: false, why: 'net' })) || { ok: false, why: 'net' };
    if (r.ok) { say(T('의견을 보내 주셔서 고마워요')); ta.value = ''; imgs = []; drawThumbs(); setTimeout(closeModal, 1200); }
    else { say(WHY[r.why] || WHY.http); send.disabled = false; }
  } });
  openModal(T('의견 보내기'), '', [msg, cancel, send]);
  const body = $('#modal-body');
  body.replaceChildren(
    ta,
    el('div', { class: 'fb-attach' }, [addBtn, pick, thumbs]),
    el('p', { class: 'fb-note', text: T('함께 보내는 정보: {0}', [info.foot]) }),
    // 문구(12-16 03:23) — 앱이 무엇을 안 보내는지 대신, 사용자가 조심할 것을 말함
    el('p', { class: 'fb-note', text: T('사진에 계정 이름·이메일·대화 내용 같은 개인 정보가 보이지 않게 조심해 주세요.') }),
  );
  // 끌어다 놓기(창 안 어디든) — 파일이 떨어져도 페이지가 그 파일로 바뀌지 않게 기본 동작을 막음
  body.ondragover = (e) => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } };
  body.ondrop = (e) => { if (e.dataTransfer?.files?.length) { e.preventDefault(); addFiles(e.dataTransfer.files); } };
  drawThumbs();
  ta.focus();
  // 붙일 글: 빈 두 줄 아래에 넣고 커서는 맨 앞에(위에 하고 싶은 말을 적게). 본문 한도(4,000자) 안으로
  if (typeof attach === 'string' && attach) { ta.rows = 12; ta.value = `\n\n${attach}`.slice(0, 4000); ta.setSelectionRange(0, 0); ta.scrollTop = 0; }
}
/** 작은 창을 닫음 — 업데이트 창 표시(updModalOpen)도 끄고, 열려 있었으면 방 화면 가림을 풂(setRoomsHidden -1). 열려 있지 않으면 그 밖에는 아무것도 안 함 */
function closeModal() {
  updModalOpen = false;
  if (!modalOpen) return;
  $('#modal').hidden = true;
  modalOpen = false;
  setRoomsHidden(-1);
}

// ─────────────────────────────────────────────────────────────
// 업데이트 (12-15 16:10) — 상태는 main의 src/updater.js가 밀어 줌
//   윗줄 단추: 새 판이 있을 때만. 누르면 창(새 판 · 현재 판 · 바뀐 것 · 지금 업데이트).
//   설치는 사용자가 누를 때만 — 받은 뒤 앱이 꺼졌다 새 판으로 다시 켜짐(로그인·설정은 그대로)
// ─────────────────────────────────────────────────────────────
let updState = null;        // { status, own, feed, canInstall, progress, error, notice, checkedAt }
let updNoticeShown = false; // 지난 업데이트의 실패 · 되돌림 알림을 이번 실행에서 보였나
let updModalOpen = false;
/** 판 표시: '0.7.14 · 12/15 16:40' */
function buildText(b) {
  if (!b || !b.builtAt) return '–';
  const d = new Date(b.builtAt), p2 = (n) => String(n).padStart(2, '0');
  return `${b.version ? `${b.version} · ` : ''}${d.getMonth() + 1}/${d.getDate()} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
}
/** main이 밀어 준 업데이트 상태 u를 화면에 반영 — 윗줄 업데이트 단추(새 판이 있거나 받는 중일 때만 보임 · 실패하면 '다시 시도' 문구) · 설정 › 정보의 줄 · 열려 있는 업데이트 창. 알릴 글(u.notice)은 한 번만 창으로 띄움 */
function renderUpdate(u) {
  if (!u) return;
  updState = u;
  const busy = u.status === 'downloading' || u.status === 'applying';
  const btn = $('#btn-update');
  btn.hidden = !(u.status === 'available' || busy);
  // 받다가 · 바꿔 끼우다 실패하면(12-16 시안 7 다) 버튼에 실패가 보이고, 누르면 까닭과 '다시 시도'가 나옴
  const failed = u.status === 'available' && !!u.error;
  $('#update-label').textContent = u.status === 'downloading' ? T('받는 중 {0}%', [Math.round((u.progress || 0) * 100)]) : u.status === 'applying' ? T('다시 시작 중') : failed ? T('업데이트 실패') : T('업데이트');
  btn.title = failed ? T('{0} (눌러서 다시 시도)', [u.error]) : u.feed ? T('새 버전 {0} — 눌러서 업데이트', [buildText(u.feed)]) : T('업데이트');
  // 설정 › 정보
  const own = $('#upd-own'); if (own) own.textContent = u.own ? buildText(u.own) : T('개발용 실행(업데이트 안 함)');
  const go = $('#upd-go'); if (go) { go.hidden = !(u.status === 'available' && u.canInstall); }
  const chk = $('#upd-check'); if (chk) chk.disabled = u.status === 'off' || u.status === 'checking' || busy;
  const msg = $('#upd-msg');
  if (msg) {
    const t = u.error ? u.error
      : u.status === 'checking' ? T('확인 중…')
      : u.status === 'latest' ? T('최신 버전이에요')
      : u.status === 'skipped' ? T('새 버전 {0} — 이 컴퓨터에서 실행되지 않아 건너뛰었어요. 다시 받으려면 \'업데이트 확인\'을 누르세요.', [buildText(u.feed)])
      : u.status === 'available' ? (u.canInstall ? T('새 버전 {0}', [buildText(u.feed)]) : T('새 버전 {0} — 이 컴퓨터용 설치 파일이 없어요', [buildText(u.feed)]))
      : u.status === 'downloading' ? T('받는 중 {0}%', [Math.round((u.progress || 0) * 100)])
      : u.status === 'applying' ? T('다시 시작 중…') : '';
    msg.textContent = t; msg.classList.toggle('show', !!t);
  }
  if (updModalOpen) fillUpdateModal();
  // 지난 업데이트가 실패했거나 새 버전이 켜지지 않아 되돌렸으면 켠 뒤 한 번 알림(main이 스크립트의 결과를 읽어 notice에 담음)
  if (u.notice && !updNoticeShown) {
    updNoticeShown = true;
    openModal(T('업데이트'), u.notice, [el('button', { class: 'btn primary small', type: 'button', text: T('확인'), onclick: closeModal })]);
    api.updateNoticeSeen?.();
  }
}
/** 업데이트 창 본문을 지금 상태(updState)로 채움 — 새·현재 버전 · 바뀐 것 · 상태 문구(받는 중 % · 설치 중 · 설치 파일 없음 등). 상태가 바뀔 때마다 renderUpdate가 다시 부름 */
function fillUpdateModal() {
  const u = updState; if (!u) return;
  const busy = u.status === 'downloading' || u.status === 'applying';
  const mb = (n) => (n ? ` · ${Math.round(n / 1048576)}MB` : '');
  const lines = [
    T('새 버전: {0}{1}', [buildText(u.feed), mb(u.feed?.size)]),
    T('현재 버전: {0}', [buildText(u.own)]),
    ...((I18N.lang === 'en' && u.feed?.notes_en) || u.feed?.notes ? ['', (I18N.lang === 'en' && u.feed?.notes_en) || u.feed.notes] : []),   // 영어판은 notes_en이 있으면 그것
    '',
    u.error ? u.error
      : u.status === 'downloading' ? T('받는 중 {0}% — 창을 닫아도 계속 받아요', [Math.round((u.progress || 0) * 100)])
      : u.status === 'applying' ? T('설치 중 — 앱이 곧 다시 시작돼요')
      : u.canInstall ? T('업데이트하면 앱이 다시 시작돼요. 로그인과 설정은 유지돼요.')
      : T('이 컴퓨터용 설치 파일이 없어요. 설치 파일을 새로 받아 설치해 주세요.'),
  ];
  const later = el('button', { class: 'btn ghost small', type: 'button', text: busy ? T('닫기') : T('나중에'), onclick: () => { updModalOpen = false; closeModal(); } });
  const go = el('button', {
    class: 'btn primary small', type: 'button', text: u.error && u.status === 'available' ? T('다시 시도') : T('지금 업데이트'),
    disabled: busy || !u.canInstall || u.status !== 'available', onclick: () => api.updateStart(),
  });
  $('#modal-title').textContent = T('업데이트');
  $('#modal-body').textContent = lines.join('\n');
  $('#modal-body').classList.remove('raw');
  $('#modal-actions').replaceChildren(later, ...(u.canInstall ? [go] : []));
}
/** 윗줄 업데이트 단추를 눌렀을 때 — 빈 창을 열고 updModalOpen을 켠 뒤 fillUpdateModal로 채움(이후 상태 변화는 renderUpdate가 이어서 갱신). 상태를 아직 못 받았으면(updState 없음) 열지 않음 */
function openUpdateModal() {
  if (!updState) return;
  openModal(T('업데이트'), '', []);
  updModalOpen = true;
  fillUpdateModal();
}

/** 칸 ⋯ 메뉴 '원본 응답 보기(진단용)' — api.raw(id)로 main이 마지막에 읽은 응답 글을 받아 원본용 모양(raw) 작은 창에 띄움 */
async function showRaw(a) {
  openModal(T('{0} — 원본 응답', [a.name]), await api.raw(a.id), [], { raw: true });
}

/** 안전: 계정 지우기 확인 창 — '지우기'를 눌러야 api.remove(a.id)를 부름(허브에 저장된 로그인 정보까지 지워짐 · 서비스의 계정은 그대로). 칸 ⋯ 메뉴 '이 계정 지우기'가 엶 */
function confirmRemove(a) {
  openModal(T('\'{0}\' 계정을 허브에서 지울까요?', [a.name]),
    T('이 칸과 허브에 저장된 로그인 정보가 지워지고, 이 계정으로 열어 둔 세션도 닫혀요. 플랫폼의 계정은 그대로예요. 다시 보려면 \'계정 추가\'에서 로그인하세요.'),
    [
      el('button', { text: T('취소'), onclick: closeModal }),
      el('button', { text: T('지우기'), class: 'danger', onclick: async () => { closeModal(); await api.remove(a.id); } }),
    ]);
}

/** 위젯으로 바꾸기 — 모션은 main이(허브를 찍어 오른쪽 아래 위젯 자리로 줄이며 옮김). 메뉴·작은 창은 닫고 */
function toWidget() {
  closeMenu(); closeModal();
  api.toWidget?.({ reduced: reduceMotion.matches });
}
