/**
 * tools/logo/render.js — 필터가 든 SVG(아스팔트 결 · 깎은 빛)를 PNG로 굳힌다. cairosvg는 SVG 필터를 못 그려서 일렉트론(크롬)으로 그림.
 *   움직이는 그림은 2.5초 순간(점 다섯이 다 켜지고 원이 초록)으로 멈춰 찍는다.
 * 돌리는 법: npx electron --no-sandbox tools/logo/render.js <jobs.json>   (jobs = [{svg, w, h, out}])
 * 누가 부르나: tools/logo/build.py build_big
 */
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
app.whenReady().then(async () => {
  const jobs = JSON.parse(fs.readFileSync(process.argv[process.argv.length - 1], 'utf8'));
  // 창은 하나만 만들어 크기만 바꿔 씀 — 창을 여럿 만들었다 닫으면 둘째 창부터 data: 주소를 못 여는 일이 있었음(12-19)
  const win = new BrowserWindow({ width: 400, height: 400, show: false, useContentSize: true, webPreferences: { offscreen: true } });
  await win.loadURL('data:text/html,' + encodeURIComponent('<body style="margin:0;overflow:hidden;background:transparent"></body>'));
  for (const j of jobs) {
    win.setContentSize(j.w, j.h);
    const svg = fs.readFileSync(j.svg, 'utf8');
    await win.webContents.executeJavaScript(`{document.body.innerHTML=${JSON.stringify(svg)};const s=document.querySelector('svg');s.setAttribute('width','${j.w}');s.setAttribute('height','${j.h}');s.style.display='block'};1`);
    await new Promise((r) => setTimeout(r, 1200));
    await win.webContents.executeJavaScript(`{document.getAnimations().forEach(a=>{a.pause();a.currentTime=2500});const s=document.querySelector('svg');if(s.pauseAnimations){s.pauseAnimations();s.setCurrentTime(2.0)}};1`);
    await new Promise((r) => setTimeout(r, 500));
    const img = await win.webContents.capturePage({ x: 0, y: 0, width: j.w, height: j.h });
    const sz = img.getSize();
    if (sz.width !== j.w || sz.height !== j.h) throw new Error(`크기가 다름 ${j.out}: ${sz.width}x${sz.height}`);
    fs.writeFileSync(j.out, img.toPNG());
  }
  app.quit();
}).catch((e) => { console.error(e); app.exit(1); });
