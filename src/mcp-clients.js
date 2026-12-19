'use strict';
/**
 * mcp-clients.js — 클라이언트(AI 앱)마다 '연결 방법' 글을 만든다. 설정 › MCP 연결의 '연결 방법 복사'가 쓴다.
 *
 * ▣ 근거: 2026-12-16에 각 공식 문서를 다시 읽고 정한 꼴(출처 · 날짜는 par/w_mcp/보고.md 1절 표).
 *   클라이언트의 설정 꼴은 자주 바뀐다 — 안 붙으면 먼저 그 클라이언트의 지금 문서와 이 표를 맞춰 볼 것.
 *
 * ▣ 길
 *   stdio — 클라이언트가 허브 실행 파일을 '--mcp-stdio'로 띄움. 글에 토큰이 없다(다리가 <저장 폴더>/mcp.json을 읽음).
 *   http  — http://127.0.0.1:<포트>/mcp + 'Authorization: Bearer <토큰>'. 글에 토큰이 들어 있다 → 화면에만, 로그에는 안 남김.
 *   none  — 웹 · 폰 앱(claude.ai · chatgpt.com · Gemini 앱)은 클라이언트가 회사 서버에서 붙기 때문에 이 컴퓨터의 127.0.0.1에 닿지 못함.
 *           이번 버전은 바깥에 여는 서버를 짓지 않음(보고서 '원격 서버 설계안').
 *
 * 화면 문구는 해요체 · 간결하게(공통 브리프 4절).
 *
 * 누가 부르나: src/mcp-host.js(connect · info) · 시험 test/mcp.test.js.
 * 조심할 것: 안전: http 연결 글에는 토큰이 들어 있다 — 화면에만 보이고 로그에 남기지 않는다.
 */

const { T, K } = require('../renderer/i18n');   // 화면 글 언어(한국어 · 영어) — renderer/i18n.js
const NAME = 'ai-hub';          // 클라이언트 설정에 들어갈 서버 이름(대부분 '-' 허용)
const NAME_U = 'ai_hub';        // '-'를 피하는 곳(Codex TOML 표 이름 · Hermes 도구 이름 앞붙이)

/**
 * 클라이언트 목록 — 차례 = 설정 화면의 고르기 차례
 *   via: 권하는 길 · note: 화면에 한 줄로 보일 조건
 */
const CLIENTS = [
  { id: 'claude_desktop', label: K('Claude 데스크톱'), via: 'stdio' },
  { id: 'claude_code', label: 'Claude Code', via: 'http' },
  { id: 'codex', label: K('ChatGPT 데스크톱 · Codex'), via: 'http' },
  { id: 'gemini_cli', label: 'Gemini CLI', via: 'http' },
  { id: 'antigravity', label: 'Antigravity', via: 'http' },
  { id: 'openclaw', label: 'OpenClaw', via: 'http', note: K('게이트웨이가 이 컴퓨터에서 돌 때만 연결돼요') },
  { id: 'hermes', label: 'Hermes Agent', via: 'http', note: K('이 컴퓨터에서 돌 때만 연결돼요 · 검증 전') },
  { id: 'web', label: K('claude.ai · ChatGPT 웹 · Gemini 앱'), via: 'none', note: K('지금은 연결할 수 없어요 · 원격 MCP는 추가할 예정이에요') },
];

const q = (s) => `"${String(s).replace(/"/g, '\\"')}"`;   // 명령 줄에 넣을 큰따옴표 글

/**
 * 연결 글 만들기
 *   o: { exe: 실행 파일 경로, exeArgs: 앞에 붙일 인자(개발 실행이면 [앱 폴더]), url, token, platform }
 *   돌려줌: { id, label, via, where, text, steps[], note } — text는 그대로 복사할 글(http면 토큰이 들어 있음)
 */
function connectText(id, o) {
  const c = CLIENTS.find((x) => x.id === id);
  if (!c) return null;
  const win = o.platform === 'win32';
  const stdioArgs = [...(o.exeArgs || []), '--mcp-stdio'];
  const bearer = `Bearer ${o.token}`;
  const base = { id: c.id, label: T(c.label), via: c.via, note: c.note ? T(c.note) : '' };   // 표는 K(열쇠) — 내보낼 때 지금 언어로
  switch (id) {
    case 'claude_desktop':
      return {
        ...base,
        // 윈도우는 설치 방식에 따라 파일 자리가 다르다(스토어 · MSIX 설치본은 %LOCALAPPDATA%\\Packages\\…\\LocalCache\\Roaming\\Claude — 12-16 실물에서 확인).
        //   경로를 적으면 틀린 자리에 파일을 만들 수 있어, 앱의 '구성 편집' 버튼으로 열리는 파일이라고만 안내한다.
        where: win ? T('claude_desktop_config.json (Claude 데스크톱의 \'구성 편집\'으로 열리는 파일)') : '~/Library/Application Support/Claude/claude_desktop_config.json',
        text: JSON.stringify({ mcpServers: { [NAME]: { command: o.exe, args: stdioArgs } } }, null, 2),
        steps: [
          T('Claude 데스크톱에서 설정 › 개발자 › 구성 편집을 누르세요.'),
          T('열린 파일에 붙여 넣으세요. 이미 mcpServers가 있으면 그 안에 "ai-hub" 묶음만 넣으세요.'),
          T('Claude 데스크톱을 완전히 끄고 다시 켜세요.'),
        ],
      };
    case 'claude_code':
      return {
        ...base,
        where: T('터미널(명령 프롬프트)'),
        text: `claude mcp add --transport http --scope user ${NAME} ${o.url} --header ${q(`Authorization: ${bearer}`)}`,
        steps: [T('터미널에 붙여 넣고 실행하세요.'), T('Claude Code에서 /mcp 를 입력해 ai-hub가 연결됐는지 확인하세요.')],
      };
    case 'codex':
      return {
        ...base,
        where: win ? '%USERPROFILE%\\.codex\\config.toml' : '~/.codex/config.toml',
        text: `[mcp_servers.${NAME_U}]\nurl = ${q(o.url)}\nhttp_headers = { "Authorization" = ${q(bearer)} }\n`,
        steps: [
          T('config.toml 파일 맨 끝에 붙여 넣으세요(없으면 새로 만드세요). ChatGPT 데스크톱 · Codex CLI · IDE 확장이 이 파일을 함께 써요.'),
          T('ChatGPT 데스크톱(또는 Codex)을 다시 켜고 /mcp 로 연결을 확인하세요.'),
        ],
      };
    case 'gemini_cli':
      return {
        ...base,
        where: T('터미널(명령 프롬프트)'),
        text: `gemini mcp add --scope user --transport http --header ${q(`Authorization: ${bearer}`)} ${NAME} ${o.url}`,
        steps: [T('터미널에 붙여 넣고 실행하세요.'), T('Gemini CLI에서 /mcp 를 입력해 ai-hub가 보이는지 확인하세요.')],
      };
    case 'antigravity':
      return {
        ...base,
        where: win ? '%USERPROFILE%\\.gemini\\config\\mcp_config.json' : '~/.gemini/config/mcp_config.json',
        text: JSON.stringify({ mcpServers: { [NAME]: { serverUrl: o.url, headers: { Authorization: bearer } } } }, null, 2),
        steps: [
          T('Antigravity에서 에이전트 패널 › … › MCP Servers › Manage MCP Servers › View raw config를 여세요.'),
          T('열린 파일에 붙여 넣으세요. 이미 mcpServers가 있으면 그 안에 "ai-hub" 묶음만 넣으세요.'),
          T('저장한 뒤 MCP Servers 목록에서 ai-hub를 새로고침하세요.'),
        ],
      };
    case 'openclaw':
      return {
        ...base,
        where: T('OpenClaw 게이트웨이가 도는 컴퓨터의 터미널'),
        text: `openclaw mcp add ${NAME} --url ${o.url} --transport streamable-http --header ${q(`Authorization: ${bearer}`)}`,
        steps: [
          T('게이트웨이와 PitwAll이 같은 컴퓨터에 있어야 해요(127.0.0.1은 그 컴퓨터 자신이에요).'),
          T('터미널에 붙여 넣고 실행하세요.'),
          T('openclaw mcp doctor {0} --probe 로 연결을 확인하세요.', [NAME]),
        ],
      };
    case 'hermes':
      return {
        ...base,
        where: '~/.hermes/config.yaml',
        text: `mcp_servers:\n  ${NAME_U}:\n    url: ${q(o.url)}\n    headers:\n      Authorization: ${q(bearer)}\n`,
        steps: [
          T('Hermes와 PitwAll이 같은 컴퓨터에 있어야 해요. 윈도우의 WSL에서 돌면 127.0.0.1이 달라 연결되지 않을 수 있어요.'),
          T('config.yaml에 붙여 넣으세요. 이미 mcp_servers가 있으면 그 안에 ai_hub 묶음만 넣으세요.'),
          T('Hermes에서 /reload-mcp 를 입력하세요.'),
        ],
      };
    default:
      return {
        ...base,
        where: '',
        text: '',
        steps: [
          T('웹 · 폰 앱은 플랫폼 쪽 서버에서 연결해서 이 컴퓨터 안의 주소에 닿지 못해요.'),
          T('허브의 세션 칸에서 연 Claude · ChatGPT · Gemini 화면도 웹 앱이라 마찬가지예요.'),
          T('바깥에서 붙는 원격 MCP는 추가할 예정이에요.'),
        ],
      };
  }
}

module.exports = { CLIENTS, connectText, NAME, NAME_U };
