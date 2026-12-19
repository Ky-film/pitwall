/**
 * tools/set-exe-icon.mjs — 윈도우 실행 파일(AIHub.exe)의 아이콘을 PitwAll 아이콘(.ico, 16~256 크기마다 따로)으로 바꾼다.
 *   electron-builder는 exe를 고치려면 wine이 필요한데 이 빌드 자리(리눅스)에서는 wine이 죽어서(12-19), 순수 JS 도구 resedit로 바꿈.
 *   바탕화면 · 시작 메뉴 바로가기와 작업 표시줄 고정 아이콘이 이 그림을 씀.
 * 쓰는 법: node tools/set-exe-icon.mjs <exe> <ico>   (resedit · pe-library 필요 — npm i --no-save resedit@2 pe-library@1)
 * 누가 부르나: 빌드 스크립트(mkbuild.sh) — 서명은 하지 않음(전과 같음)
 */
import fs from 'node:fs';
import * as ResEdit from 'resedit';
import * as PE from 'pe-library';

const [exePath, icoPath] = process.argv.slice(2);
const exe = PE.NtExecutable.from(fs.readFileSync(exePath));
const res = PE.NtExecutableResource.from(exe);
const ico = ResEdit.Data.IconFile.from(fs.readFileSync(icoPath));
// 일렉트론 exe의 기본 아이콘 묶음(첫 IconGroup)을 같은 번호 · 같은 언어로 바꿔 끼움
const groups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
if (!groups.length) throw new Error('exe 안에 아이콘 묶음이 없어요');
const g = groups[0];
ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, g.id, g.lang, ico.icons.map((i) => i.data));
res.outputResource(exe);
fs.writeFileSync(exePath, Buffer.from(exe.generate()));
console.log(`아이콘 바꿈: ${exePath} (${ico.icons.length}개 크기, 묶음 ${g.id})`);
