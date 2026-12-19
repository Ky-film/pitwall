# tools/logo/build.py — PitwAll 로고 · 아이콘 파일을 한 번에 만든다 (12-19 경일이 1~3차 시안에서 고른 것)
#
# ▣ 이름 쓰는 법(12-19 경일 "그냥 글자에 쓸때는 i를 l로 써서 pitwall로 검색되게 하자")
#   로고 그림 속 글자 = PitwAIl(대문자 I — A·I 빨강, I 위에 원) · 글자로 쓰는 이름(창 제목 · 파일 이름 · README · alt) = PitwAll(소문자 l 둘)
#   그래서 이 파일의 word(...) · text(WM, ...)에 넘기는 글자만 'PitwAIl'이고 나머지는 모두 'PitwAll'
# ▣ 고른 것(그대로 옮김)
#   큰 로고 = F6("f6으로") · 앱 아이콘 = "PitwAll 전체 한 줄 — 각 크기에 맞게 따로 제작"
#     256 이상 · 128 = 글자 + 원 + 불빛 줄("128 이상은 불빛 줄 있음") · 64 · 48 = 글자만(크기마다 굵기 다름)
#     32 · 24 · 16 = "전체 글자 그대로(크기마다 굵게)"
#   트레이 = 상자 넷(글자 없이) · 설치 세로 그림 = "글자 + 신호등 + 모니터 넷 + AGENTS", AGENTS 800 · 가운데
#   메뉴바 = 글자 로고(원 깜빡임) · 설정 창 = 글자 + 점 다섯 + AGENTS · 위젯 = 글자 로고
#   링크 미리보기 = F6만(2:1) · 폰 · 웹 아이콘 = 앱 아이콘과 같게
#
# ▣ 나오는 것 (저장소 안 경로)
#   assets/icon.png(256) · assets/pitwail.ico(16~256, 크기마다 다른 그림) · assets/tray.png · assets/trayTemplate(@2x).png
#   build_res/pitwail.icns(맥 — 둘레 여백 있는 꼴) · build_res/installer/side.bmp(164×314) · build_res/installer/pitwail.ico
#   renderer/logo-art.js(메뉴바 · 설정 · 위젯이 쓰는 글자 로고 — <style> 없는 SVG, 움직임은 renderer/css/12-logo.css)
#   docs/brand/ — pitwail.svg(README 맨 위, 움직임) · pitwail.png · social.png(1280×640) · web/(폰 · 웹 아이콘)
#
# ▣ 돌리는 법: python3 tools/logo/build.py   (필요: fonttools brotli cairosvg pillow · 필터 그림은 일렉트론: npx electron tools/logo/render.js)
# 조심할 것: 앱 속 이름 'AI 허브'(package.json productName)는 맥 로그인 열쇠 이름이라 바꾸지 않는다 — 보이는 이름만 PitwAll.
import os, sys, io, json, subprocess, shutil
HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
ROOT=os.path.dirname(os.path.dirname(HERE))
import cairosvg
from PIL import Image
from glyphs import text, ascent, WM, LB, B800, ACC, GRN, YEL
import f6parts as M
IVORY='#f1efe9'; BG='#1d2025'
def p(*a): q=os.path.join(ROOT,*a); os.makedirs(os.path.dirname(q), exist_ok=True); return q
def wr(path, s): open(path,'w',encoding='utf8').write(s)

# ═════ 앱 아이콘 — 100×100 판, 크기마다 따로 ═══════════════════
def word(s, size, cx, y, thick=0.0, ink=IVORY):
    """글자 도형. thick>0 = 같은 색 테로 굵게(작은 크기에서 획이 사라지지 않게)"""
    g,_=text(WM,s,size,cx,y,'middle'); o=''
    for c,d,_,_ in g:
        col=ACC if c in 'AI' else ink
        o+=f'<path d="{d}" fill="{col}"'+(f' stroke="{col}" stroke-width="{thick}" stroke-linejoin="round"' if thick else '')+'/>'
    return o,g
def idot(g, size, y):
    """대문자 I 위 원 자리(로고와 같은 셈: I 글자칸 가운데 + 9/72, 글자칸 위 − 7/72)"""
    c,d,gx,ga=[x for x in g if x[0]=='I'][0]
    return gx+ga*.5+9*size/72, y-ascent(WM)*size-7*size/72
def ring_dot(cx,cy,r):
    return (f'<circle cx="{cx:.2f}" cy="{cy:.2f}" r="{r*1.55:.2f}" fill="{IVORY}"/><circle cx="{cx:.2f}" cy="{cy:.2f}" r="{r*1.2:.2f}" fill="#0b0c0e"/>'
            f'<circle cx="{cx:.2f}" cy="{cy:.2f}" r="{r:.2f}" fill="{GRN}"/><circle cx="{cx-r*.33:.2f}" cy="{cy-r*.38:.2f}" r="{r*.32:.2f}" fill="#fff" opacity=".7"/>')
def solid_dot(cx,cy,r): return f'<circle cx="{cx:.2f}" cy="{cy:.2f}" r="{r:.2f}" fill="{GRN}"/>'
def lights(y, r, gap, cx=50):
    return ''.join(f'<circle cx="{cx+(k-2)*gap:.2f}" cy="{y}" r="{r}" fill="{c}"/>' for k,c in enumerate([ACC,ACC,ACC,YEL,GRN]))
def frame(body, rx=22, hl=True, pad=0.0):
    """pad: 맥 아이콘처럼 둘레를 비울 비율(0.0~). rx=0이면 네모 꽉(폰 홈 화면 — 폰이 알아서 둥글게 깎음)"""
    h=('<linearGradient id="hl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".09"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/></linearGradient>'
       f'<rect width="100" height="100" rx="{rx}" fill="url(#hl)"/>') if hl else ''
    inner=f'<rect width="100" height="100" rx="{rx}" fill="{BG}"/>{h}{body}'
    if pad:
        k=1-2*pad; inner=f'<g transform="translate({50-50*k:.2f} {50-50*k:.2f}) scale({k:.4f})">{inner}</g>'
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><title>PitwAll</title>{inner}</svg>'
def icon_for(px, rx=None, pad=0.0):
    """크기 px에 맞는 아이콘 SVG — 3차 시안 그대로(256↑ · 128 · 64 · 48 · 32~16)"""
    if px>=192:
        s=21.6; y=55; o,g=word('PitwAIl',s,50,y); cx,cy=idot(g,s,y); body=o+ring_dot(cx,cy,2.6)+lights(68,3,8); r=22; hl=True
    elif px>=96:
        s=23; y=56; o,g=word('PitwAIl',s,50,y,thick=.3); cx,cy=idot(g,s,y); body=o+ring_dot(cx,cy,3)+lights(70,3.6,9); r=22; hl=True
    elif px>=56:
        s=24.4; y=64; o,g=word('PitwAIl',s,50,y,thick=.9); cx,cy=idot(g,s,y); body=o+ring_dot(cx,cy+1,3.6); r=20; hl=True
    elif px>=40:
        s=24.8; y=64; o,g=word('PitwAIl',s,50,y,thick=1.6); cx,cy=idot(g,s,y); body=o+solid_dot(cx,cy+1,5.2); r=20; hl=False
    else:
        t={32:2.2,24:2.8}.get(px,3.4); s=25.4; y=65; o,g=word('PitwAIl',s,50,y,thick=t); cx,cy=idot(g,s,y); body=o+solid_dot(cx,cy+1,6.5); r=18; hl=False
    return frame(body, r if rx is None else rx, hl, pad)
def png(svg, px):
    return Image.open(io.BytesIO(cairosvg.svg2png(bytestring=svg.encode(), output_width=px, output_height=px))).convert('RGBA')

def build_icons():
    ICO=[16,24,32,48,64,128,256]
    imgs={px:png(icon_for(px),px) for px in ICO}
    imgs[256].save(p('assets','icon.png'))
    ico=p('assets','pitwail.ico')   # 크기마다 다른 그림을 넣음 — 윈도우가 작업 표시줄 · 알림에 맞는 크기를 골라 씀
    if shutil.which('icotool'):
        # 48 이하는 옛 BMP 방식, 64↑만 PNG로 — NSIS(설치 프로그램 아이콘)는 PNG로 든 작은 아이콘을 못 읽어 'can't open file'(12-19)
        tmp=os.path.join(HERE,'_ico'); os.makedirs(tmp, exist_ok=True); args=['icotool','-c','-o',ico]
        for x in ICO:
            f=os.path.join(tmp,f'{x}.png'); imgs[x].save(f); args+= (['-r',f] if x>=64 else [f])
        subprocess.run(args, check=True); shutil.rmtree(tmp)
    else:   # icotool이 없으면 Pillow(모두 PNG — 앱 · exe는 되지만 NSIS 아이콘은 안 됨)
        imgs[256].save(ico, sizes=[(x,x) for x in ICO], append_images=[imgs[x] for x in ICO if x!=256])
    shutil.copy(ico, p('build_res','installer','pitwail.ico'))
    # 맥: 둘레 여백(1024 판에 824 크기 — 다른 맥 앱 아이콘과 같은 덩치) · 크기마다 다른 그림
    mac={px:png(icon_for(px if px>=64 else px, pad=.098),px) for px in (16,32,64,128,256,512,1024)}
    mac[1024].save(p('build_res','pitwail.icns'), append_images=[mac[x] for x in (16,32,64,128,256,512)])
    mac[1024].save(p('build_res','icon_mac.png'))
    # 폰 · 웹: 홈 화면은 네모 꽉(폰이 둥글게 깎음), 탭은 작은 판
    for name,px,rx in [('icon-512.png',512,0),('icon-192.png',192,0),('apple-touch-icon.png',180,0),('favicon-32.png',32,None),('favicon-16.png',16,None)]:
        png(icon_for(px,rx=rx),px).save(p('docs','brand','web',name))
    # 안드로이드 '마스크' 아이콘: 폰이 동그랗게 · 둥근 네모로 깎아도 글자가 잘리지 않게 가운데 80% 안에만 그림(바탕은 끝까지)
    m=icon_for(512,rx=0,pad=.12).replace('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><title>PitwAll</title>',
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><title>PitwAll</title><rect width="100" height="100" fill="{BG}"/>',1)
    png(m,512).save(p('docs','brand','web','icon-maskable-512.png'))
    return imgs

# ═════ 트레이 — 상자 넷(글자 없이) ═══════════════════════════════
def tray_svg(template=False):
    lv=[.82,.45,.12,.95]; o='' if template else f'<rect width="100" height="100" rx="22" fill="{BG}"/>'
    for k,l in enumerate(lv):
        x=8+(k%2)*44; y=8+(k//2)*44
        if template:   # 맥 메뉴 막대용: 검정 + 투명만(맥이 밝기에 맞춰 색을 바꿈)
            o+=f'<rect x="{x}" y="{y}" width="40" height="40" rx="8" fill="none" stroke="#000" stroke-width="7"/><rect x="{x+11}" y="{y+16}" width="{18*l+1:.1f}" height="8" rx="3" fill="#000"/>'
        else:
            col=GRN if l>.6 else '#f0a03c' if l>.3 else ACC
            o+=f'<rect x="{x}" y="{y}" width="40" height="40" rx="7" fill="#2a2e35"/><rect x="{x+6}" y="{y+16}" width="28" height="8" rx="4" fill="#3a3e46"/><rect x="{x+6}" y="{y+16}" width="{28*l:.1f}" height="8" rx="4" fill="{col}"/>'
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">{o}</svg>'
def build_tray():
    png(tray_svg(),32).save(p('assets','tray.png'))
    png(tray_svg(True),16).save(p('assets','trayTemplate.png')); png(tray_svg(True),32).save(p('assets','trayTemplate@2x.png'))

# ═════ 화면 속 글자 로고 — <style> 없는 SVG(CSP: style-src 'self') ═════
def logo_art():
    """메뉴바 · 위젯 = 글자 로고 / 설정 창 = 글자 + 점 다섯 + AGENTS.
       검정 · 흰 글자색은 currentColor(테마를 따름), 꺼진 불빛은 CSS 변수 --logo-off, 움직임 클래스(lg-c · lg-l0~4)는 css/12-logo.css"""
    def wm(y=92, size=72, x=260):
        g,_=text(WM,'PitwAIl',size,x,y,'middle'); s=size/72
        o=''.join(f'<path d="{d}" fill="{ACC if c in "AI" else "currentColor"}"/>' for c,d,_,_ in g)
        c,d,gx,ga=g[5]; cx=gx+ga*.5+9*s; cy=y-ascent(WM)*size-7*s; r=8*s
        o+=f'<circle class="lg-c lg-glow" cx="{cx:.1f}" cy="{cy:.1f}" r="{r*1.9:.1f}"/><circle class="lg-c" cx="{cx:.1f}" cy="{cy:.1f}" r="{r:.1f}"/>'
        return o, cy-r*1.9
    w,top=wm()
    lights=''.join(f'<circle class="lg-l{k}" cx="{260-48+k*24}" cy="112" r="6"/>' for k in range(5))
    g,_=text(LB,'AGENTS',22,260,146,'middle',spacing=5); ag=''.join(f'<path d="{d}" fill="{ACC}"/>' for _,d,_,_ in g)
    t=int(top)-4
    word_svg=f'<svg class="pw-logo" xmlns="http://www.w3.org/2000/svg" viewBox="100 {t} 320 {104-t}" role="img" aria-label="PitwAll">{w}</svg>'
    sett_svg=f'<svg class="pw-logo" xmlns="http://www.w3.org/2000/svg" viewBox="60 {t} 400 {156-t}" role="img" aria-label="PitwAll">{w}{lights}{ag}</svg>'
    js=('/**\n * renderer/logo-art.js — PitwAll 글자 로고(SVG 글자열). tools/logo/build.py가 만든 파일 — 손으로 고치지 말고 build.py를 고쳐 다시 만든다.\n'
        ' *   word = 메뉴바 · 위젯(12-19 경일 "글자 로고 PitwAll (원 깜빡임)") · settings = 설정 창 일반 탭 위("글자 + 점 다섯 + AGENTS")\n'
        ' *   CSP(style-src \'self\') 때문에 SVG 안에 <style>을 넣지 않음 — 움직임은 css/12-logo.css. 글자색 = currentColor(테마)\n'
        ' * 누가 부르나: app.js renderBar · settings-render.js · widget.js(footEl)\n */\n'
        f"const LOGO_ART = Object.freeze({{\n  word: {json.dumps(word_svg)},\n  settings: {json.dumps(sett_svg)},\n}});\n"
        '\n/**\n * 로고를 넣은 뒤 부름 — 움직임을 시계(5초 한 바퀴)에 맞춤. 위젯처럼 자주 다시 그리는 곳에서 넣을 때마다 처음부터 다시 돌지 않게,\n'
        ' * 모든 로고가 같은 박자로 돌게 한다. CSP 때문에 style 속성 대신 CSSOM(el.style)으로.\n */\n'
        'function logoSync(root) {\n  const lag = `-${Date.now() % 5000}ms`;\n'
        "  for (const n of root.querySelectorAll('.lg-c, [class^=\"lg-l\"]')) n.style.animationDelay = lag;\n  return root;\n}\n")
    wr(p('renderer','logo-art.js'), js)
    # 움직임(5초 한 바퀴): 점 다섯(빨빨빨노초)이 하나씩 켜지고 거꾸로 하나씩 꺼짐 · 원은 마지막 켜진 점 색을 따라감(12-19 결정)
    ON=[6,14,22,30,38]; OFF=[92,84,76,68,60]; LC=[ACC,ACC,ACC,YEL,GRN]; OFFV='var(--logo-off, #3a3e46)'
    css=['/* css/12-logo.css — PitwAll 글자 로고의 움직임(tools/logo/build.py가 만듦 — 손으로 고치지 말 것).',
         '   점 다섯(빨빨빨노초)이 하나씩 켜졌다 거꾸로 꺼지고, I 위 원은 마지막 켜진 점 색을 따라감. 5초 한 바퀴.',
         '   꺼진 색은 --logo-off(테마마다 themes.css에서 바꿀 수 있음). 움직임 줄이기 설정이면 초록으로 멈춤. */',
         '.pw-logo { display: block; height: 100%; width: auto; overflow: visible; }',
         '.pw-logo .lg-c { fill: '+GRN+'; animation: lg-c 5s infinite; }',
         '.pw-logo .lg-glow { opacity: .18; }',
         '@keyframes lg-c { 0%,5.9% { fill: '+OFFV+'; } 6%,29.9% { fill: '+ACC+'; } 30%,37.9% { fill: '+YEL+'; } 38%,59.9% { fill: '+GRN+'; } 60%,67.9% { fill: '+YEL+'; } 68%,91.9% { fill: '+ACC+'; } 92%,100% { fill: '+OFFV+'; } }']
    for k in range(5):
        css.append(f'.pw-logo .lg-l{k} {{ fill: {LC[k]}; animation: lg-l{k} 5s infinite; }}')
        css.append(f'@keyframes lg-l{k} {{ 0%,{ON[k]-.1}% {{ fill: {OFFV}; }} {ON[k]}%,{OFF[k]-.1}% {{ fill: {LC[k]}; }} {OFF[k]}%,100% {{ fill: {OFFV}; }} }}')
    css.append('@media (prefers-reduced-motion: reduce) { .pw-logo .lg-c, .pw-logo [class^="lg-l"] { animation: none; } }')
    wr(p('renderer','css','12-logo.css'), '\n'.join(css)+'\n')

# ═════ F6로 만드는 큰 그림들(필터가 있어 일렉트론으로 굳힘) ═══════════
def f6_body(p_, wall=True):
    G=M.wm_geo(94,320,134); defs=M.bulb_defs(p_)+M.pod_defs(p_)+M.monitor_defs(p_)+M.asphalt_defs(p_)+M.wall_defs(p_)
    ld,lb=M.letters(p_,G,'clean'); defs+=ld
    body=lb+M.dot_matched(p_,G)+M.lights_row(p_,172,7,28); bottom=188
    if wall:
        wy=196; body+=f'<rect x="64" y="{wy+74}" width="512" height="26" rx="8" fill="#000" opacity=".55" filter="url(#{p_}sh)"/>'+M.wall_block(p_,wy)
        body+=f'<path d="{M.agents_d(22,320,wy+53,5)}" fill="{ACC}"/>'; bottom=wy+88
    return defs, body, G['cy']+2-G['r']*1.25*.66*1.6, bottom
def svgdoc(p_, w, h, defs, body, label):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" role="img" aria-label="{label}"><title>{label}</title><defs>{defs}</defs>'
            f'<style>{M.anim_css(p_,"#2a2d33")}@media (prefers-reduced-motion:reduce){{*{{animation:none!important}}}}</style>{body}</svg>')
def track(p_, w, h, lines, lw, skid):
    o=f'<rect width="{w}" height="{h}" fill="#2a2c30" filter="url(#{p_}asph)"/>'
    for dy in skid: o+=f'<path d="M-20 {dy} C {w*.22} {dy-20}, {w*.4} {dy+40}, {w*.65} {dy+10} S {w*.95} {dy-35}, {w+40} {dy-25}" fill="none" stroke="#0a0a0b" stroke-width="12" stroke-opacity=".5" filter="url(#{p_}skid)"/>'
    return o+''.join(f'<rect x="0" y="{ly}" width="{w}" height="{lw}" fill="#e9e6df" filter="url(#{p_}worn)"/>' for ly in lines)
def social_svg():   # Ⓑ 1280×640 — 2:1에 맞춰 다시 앉힘(잘리지 않게)
    defs,body,top,bottom=f6_body('sg'); k=.86; ch=(bottom-top)*k; cy=(16+300)/2
    g=f'<g transform="translate({320-320*k:.1f} {cy-ch/2-top*k:.1f}) scale({k})">{body}</g>'
    return svgdoc('sg',640,320,defs,track('sg',640,320,(10,304),6,(262,))+g,'PitwAll')
def side_svg():     # ⑦ 164×314 — AGENTS 800 · 두 줄 모니터 사이 한가운데 · 전체를 흰 선 사이 한가운데로
    W,H=164,314; p_='sd'; agsize=12
    defs=M.bulb_defs(p_)+M.pod_defs(p_)+M.monitor_defs(p_)+M.asphalt_defs(p_)+M.wall_defs(p_)
    G=M.wm_geo(94,320,134); ld,lb=M.letters(p_,G,'clean'); defs+=ld
    k=140/366; top_w=(G['cy']+2-G['r']*1.25*.66*1.6)*k; blk=122; gap=14
    grp=(172+9)*k-top_w; y0=(10+5+298)/2-(grp+gap+blk)/2; ty=y0-top_w; by=y0+grp+gap
    body=(f'<rect width="{W}" height="{H}" fill="#2a2c30" filter="url(#{p_}asph)"/>'
          f'<path d="M-20 262 C 40 242, 70 300, 110 270 S 160 240, 190 250" fill="none" stroke="#0a0a0b" stroke-width="12" stroke-opacity=".5" filter="url(#{p_}skid)"/>'
          + ''.join(f'<rect x="0" y="{ly}" width="{W}" height="5" fill="#e9e6df" filter="url(#{p_}worn)"/>' for ly in (10,298)))
    body+=f'<g transform="translate({82-320*k:.2f} {ty:.2f}) scale({k:.4f})">{lb}{M.dot_matched(p_,G)}{M.lights_row(p_,172,7,28)}</g>'
    body+=(f'<rect x="24" y="{by+8:.1f}" width="116" height="{blk}" rx="8" fill="#000" opacity=".5" filter="url(#{p_}sh)"/>'
           f'<rect x="22" y="{by:.1f}" width="120" height="{blk}" rx="8" fill="url(#{p_}wall)"/><rect x="22" y="{by:.1f}" width="120" height="1.5" fill="#fff" opacity=".18"/>')
    mh=60*.57; ag=agsize*.72+10; r1=by+(blk-(2*mh+ag))/2; r2=r1+mh+ag
    for (x,yy),l in zip([(30,r1),(86,r1),(30,r2),(86,r2)],[.82,.45,.12,.95]): body+=f'<g transform="translate({x} {yy:.2f}) scale(.57)">{M.monitor(p_,0,0,84,60,l)}</g>'
    g,_=text(B800,'AGENTS',agsize,82,(r1+mh+r2)/2+agsize*.72/2,'middle',spacing=2.2)
    body+=''.join(f'<path d="{d}" fill="{ACC}"/>' for _,d,_,_ in g)
    return svgdoc(p_,W,H,defs,body,'PitwAll 설치')
def build_big():
    hero=open(os.path.join(HERE,'f6.svg'),encoding='utf8').read()   # F6 원본(시안 6차 그대로)
    wr(p('docs','brand','pitwail.svg'), hero)
    jobs_dir=os.path.join(HERE,'_jobs'); os.makedirs(jobs_dir, exist_ok=True)
    wr(os.path.join(jobs_dir,'social.svg'), social_svg()); wr(os.path.join(jobs_dir,'side.svg'), side_svg())
    jobs=[dict(svg=p('docs','brand','pitwail.svg'), w=1920, h=1080, out=p('docs','brand','pitwail.png')),
          dict(svg=os.path.join(jobs_dir,'social.svg'), w=1280, h=640, out=p('docs','brand','social.png')),
          dict(svg=os.path.join(jobs_dir,'side.svg'), w=328, h=628, out=os.path.join(jobs_dir,'side.png'))]   # 설치 그림은 2배(화면 배율 대비)
    wr(os.path.join(jobs_dir,'jobs.json'), json.dumps(jobs))
    pre=['xvfb-run','-a','-s','-screen 0 2400x1400x24'] if (not os.environ.get('DISPLAY') and shutil.which('xvfb-run')) else []   # 리눅스(화면 없음)
    r=subprocess.run(pre+['npx','electron','--no-sandbox',os.path.join(HERE,'render.js'),os.path.join(jobs_dir,'jobs.json')],
                     cwd=ROOT, capture_output=True, text=True, timeout=180, env={**os.environ, 'ELECTRON_DISABLE_SECURITY_WARNINGS':'1'})
    if r.returncode: print(r.stdout[-800:], r.stderr[-2500:]); raise SystemExit('render.js 실패')
    Image.open(os.path.join(jobs_dir,'side.png')).convert('RGB').save(p('build_res','installer','side.bmp'))   # NSIS는 24비트 BMP만
    shutil.rmtree(jobs_dir)

if __name__=='__main__':
    build_icons(); build_tray(); logo_art()
    if '--no-render' not in sys.argv: build_big()
    print('ok')
