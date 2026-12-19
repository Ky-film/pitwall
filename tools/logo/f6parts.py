# tools/logo/f6parts.py — PitwAll 큰 로고(F6)의 재료: 아스팔트 · 깎은 글자 · I 위 원 · 신호등 · 모니터 벽 · 움직임(CSS)
#   12-19 경일이 고른 F6(로고 시안 6차)를 만든 함수들만 옮겨 옴. 좌표는 640×360 판 기준.
#   SVG 필터(아스팔트 결 · 깎은 빛)를 쓰므로 그림 파일로 굳힐 때는 일렉트론으로 그린다(render.js). cairosvg는 필터를 못 그림.
# 누가 부르나: tools/logo/build.py
from glyphs import text, ascent, WM, LB
ACC='#e2402d'; GRN='#2fbf71'; YEL='#f5c518'; ORG='#f0a03c'
def wm_geo(size=100, x=320, y=140):
    """글자 도형: ink(Pitw·l) · red(A·I) path d, 원 자리"""
    g,_=text(WM,'PitwAIl',size,x,y,'middle'); s=size/72
    ink=' '.join(d for c,d,_,_ in g if c not in 'AI'); red=' '.join(d for c,d,_,_ in g if c in 'AI')
    c,d,gx,ga=g[5]; cx=gx+ga*.5+9*s; cy=y-ascent(WM)*size-7*s
    return dict(ink=ink, red=red, cx=cx, cy=cy, r=8*s, s=s)

def agents_d(size, x, y, sp):
    g,_=text(LB,'AGENTS',size,x,y,'middle',spacing=sp); return ' '.join(d for _,d,_,_ in g)

def label_d(t, size, x, y, sp=0):
    g,_=text(LB,t,size,x,y,'middle',spacing=sp); return ' '.join(d for _,d,_,_ in g)

ON=[6,14,22,30,38]; OFF=[92,84,76,68,60]; LC=[ACC,ACC,ACC,YEL,GRN]

ON=[6,14,22,30,38]; OFF=[92,84,76,68,60]; LC=[ACC,ACC,ACC,YEL,GRN]

ON=[6,14,22,30,38]; OFF=[92,84,76,68,60]; LC=[ACC,ACC,ACC,YEL,GRN]

def anim_css(p, off):
    o=''.join(f'@keyframes {p}l{k}{{0%,{ON[k]-.1}%{{fill:{off}}}{ON[k]}%,{OFF[k]-.1}%{{fill:{LC[k]}}}{OFF[k]}%,100%{{fill:{off}}}}}.{p}l{k}{{animation:{p}l{k} 5s infinite}}' for k in range(5))
    o+=f'@keyframes {p}c{{0%,5.9%{{fill:{off}}}6%,29.9%{{fill:{ACC}}}30%,37.9%{{fill:{YEL}}}38%,59.9%{{fill:{GRN}}}60%,67.9%{{fill:{YEL}}}68%,91.9%{{fill:{ACC}}}92%,100%{{fill:{off}}}}}.{p}c{{animation:{p}c 5s infinite}}'
    # 켜진 불의 번짐(glow)도 같은 박자로 — opacity
    o+=''.join(f'@keyframes {p}g{k}{{0%,{ON[k]-.1}%{{opacity:0}}{ON[k]}%,{OFF[k]-.1}%{{opacity:1}}{OFF[k]}%,100%{{opacity:0}}}}.{p}g{k}{{animation:{p}g{k} 5s infinite}}' for k in range(5))
    o+=f'@keyframes {p}cg{{0%,5.9%{{opacity:0}}6%,91.9%{{opacity:1}}92%,100%{{opacity:0}}}}.{p}cg{{animation:{p}cg 5s infinite}}'
    o+=f'@media (prefers-reduced-motion:reduce){{[class^="{p}"]{{animation:none!important}}.{p}c{{fill:{GRN}}}'+''.join(f'.{p}l{k}{{fill:{LC[k]}}}' for k in range(5))+f'[class^="{p}g"],.{p}cg{{opacity:1}}}}'
    return o

def bulb(p, cx, cy, r, cls, glowcls, off='#2a2d33', housing=True):
    """유리 전구: 금속 테 · 유리 · 안쪽 빛 · 번짐 · 반사점"""
    o=''
    if housing:
        o+=f'<circle cx="{cx}" cy="{cy}" r="{r*1.55:.1f}" fill="url(#{p}ring)"/><circle cx="{cx}" cy="{cy}" r="{r*1.28:.1f}" fill="#0b0c0e"/>'
    o+=f'<circle class="{glowcls}" cx="{cx}" cy="{cy}" r="{r*2.6:.1f}" fill="url(#{p}bloom)" style="mix-blend-mode:screen"/>' if glowcls else ''
    o+=(f'<circle class="{cls}" cx="{cx}" cy="{cy}" r="{r:.1f}" fill="{off}"/>'
        f'<circle cx="{cx}" cy="{cy}" r="{r:.1f}" fill="url(#{p}lens)"/>'
        f'<ellipse cx="{cx-r*.32:.1f}" cy="{cy-r*.42:.1f}" rx="{r*.42:.1f}" ry="{r*.26:.1f}" fill="#fff" opacity=".75"/>')
    return o

def bulb_defs(p):
    return (f'<radialGradient id="{p}lens" cx=".4" cy=".35" r=".75"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".45"/></radialGradient>'
            f'<radialGradient id="{p}bloom"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".35" stop-color="#ffd9b0" stop-opacity=".22"/><stop offset="1" stop-color="#ffd9b0" stop-opacity="0"/></radialGradient>'
            f'<linearGradient id="{p}ring" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d9dde3"/><stop offset=".45" stop-color="#6b7078"/><stop offset=".55" stop-color="#3a3e45"/><stop offset="1" stop-color="#9aa0a8"/></linearGradient>')

def lights_row(p, y, r=7.5, gap=30, x=320, pod=True):
    o=''
    if pod:  # 신호등 받침대: 검은 몸통 + 위쪽 빛 반사
        o+=f'<rect x="{x-2.5*gap-6}" y="{y-r*2.1:.1f}" width="{5*gap+12}" height="{r*4.2:.1f}" rx="{r*1.2:.1f}" fill="url(#{p}pod)"/><rect x="{x-2.5*gap-4}" y="{y-r*2.1+1:.1f}" width="{5*gap+8}" height="2" rx="1" fill="#fff" opacity=".12"/>'
    for k in range(5):
        o+=bulb(p, x-2*gap+k*gap, y, r, f'{p}l{k}', f'{p}g{k}')
    return o

def pod_defs(p):
    return f'<linearGradient id="{p}pod" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b2e34"/><stop offset=".5" stop-color="#111316"/><stop offset="1" stop-color="#050506"/></linearGradient>'

def monitor(p, x, y, w, h, lv, bezel='bez'):
    col=GRN if lv>.6 else ORG if lv>.3 else ACC; bw=(w-22)*lv
    return (f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="6" fill="url(#{p}{bezel})"/>'
            f'<rect x="{x+4}" y="{y+4}" width="{w-8}" height="{h-8}" rx="3" fill="url(#{p}scr)"/>'
            f'<rect x="{x+11}" y="{y+12}" width="{w-22}" height="6" rx="3" fill="#2a2e35"/>'
            f'<rect x="{x+11}" y="{y+12}" width="{bw:.1f}" height="6" rx="3" fill="{col}" filter="url(#{p}barglow)">'
            f'<animate attributeName="width" values="0;{bw:.1f};{bw:.1f}" keyTimes="0;.6;1" dur="2.4s" repeatCount="indefinite"/></rect>'
            f'<rect x="{x+11}" y="{y+24}" width="{(w-22)*.6:.1f}" height="3" rx="1.5" fill="#3a3f48"/><rect x="{x+11}" y="{y+31}" width="{(w-22)*.4:.1f}" height="3" rx="1.5" fill="#3a3f48"/>'
            f'<path d="M{x+4} {y+4} h{(w-8)*.55:.1f} l-{(w-8)*.3:.1f} {h-8} h-{(w-8)*.25:.1f} z" fill="url(#{p}glare)"/>')

def monitor_defs(p):
    return (f'<linearGradient id="{p}bez" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4a4f58"/><stop offset=".08" stop-color="#2a2d33"/><stop offset=".9" stop-color="#16181c"/><stop offset="1" stop-color="#000"/></linearGradient>'
            f'<linearGradient id="{p}scr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b2027"/><stop offset="1" stop-color="#0c0e12"/></linearGradient>'
            f'<linearGradient id="{p}glare" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".13"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/></linearGradient>'
            f'<filter id="{p}barglow" x="-20%" y="-200%" width="140%" height="500%"><feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>')

def bevel_filter(p, name, depth=2.2, spec=28, elev=48, az=235, light='#ffffff', amt=.9):
    """테두리를 깎은 입체(빛이 왼쪽 위에서) — 알파를 흐려 높이로 쓰고 반사광을 얹음"""
    return (f'<filter id="{p}{name}" x="-5%" y="-10%" width="110%" height="125%">'
            f'<feGaussianBlur in="SourceAlpha" stdDeviation="{depth}" result="h"/>'
            f'<feSpecularLighting in="h" surfaceScale="4" specularConstant="{amt}" specularExponent="{spec}" lighting-color="{light}" result="sp"><feDistantLight azimuth="{az}" elevation="{elev}"/></feSpecularLighting>'
            f'<feComposite in="sp" in2="SourceAlpha" operator="in" result="sp2"/>'
            f'<feDiffuseLighting in="h" surfaceScale="3" diffuseConstant="1" lighting-color="#fff" result="df"><feDistantLight azimuth="{az}" elevation="{elev+10}"/></feDiffuseLighting>'
            f'<feComposite in="df" in2="SourceAlpha" operator="in" result="df2"/>'
            f'<feBlend in="SourceGraphic" in2="df2" mode="multiply" result="sh"/>'
            f'<feComposite in="sh" in2="sp2" operator="arithmetic" k2="1" k3="1"/></filter>')

def extrude(d, n, dx, dy, c_back, c_front, cls=''):
    """뒤로 밀어낸 두께: 같은 도형을 조금씩 밀며 쌓음(뒤 → 앞으로 갈수록 밝게)"""
    o=''
    for i in range(n, 0, -1):
        t=i/n; col=mix(c_front, c_back, t)
        o+=f'<path d="{d}" transform="translate({dx*i:.2f} {dy*i:.2f})" fill="{col}"/>'
    return o

def mix(a, b, t):
    a=[int(a[i:i+2],16) for i in (1,3,5)]; b=[int(b[i:i+2],16) for i in (1,3,5)]
    return '#'+''.join(f'{round(x+(y-x)*t):02x}' for x,y in zip(a,b))

def dot_parts(p, G, off):
    return bulb(p, G['cx'], G['cy'], G['r']*1.25, f'{p}c', f'{p}cg')

#   이외도 글씨를 살리는 버전하고 박스까지 살리는버전 / 그리고 저 빨흰빨흰막대도 같이살린버전 / 등등여러개"
def asphalt_defs(p):
    return (f'<filter id="{p}asph" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="3" seed="11" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 .24  0 0 0 0 .25  0 0 0 0 .27  0 0 0 1.4 -.45" result="g"/><feComposite in="g" in2="SourceGraphic" operator="in" result="gg"/><feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="gg"/></feMerge></filter>'
            f'<filter id="{p}worn" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".55" numOctaves="2" seed="3" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -3.2 2.3" result="m"/><feComposite in="SourceGraphic" in2="m" operator="in"/></filter>'
            f'<filter id="{p}skid"><feGaussianBlur stdDeviation="2.6"/></filter>'
            f'<filter id="{p}sh" x="-10%" y="-20%" width="120%" height="160%"><feGaussianBlur stdDeviation="6"/></filter>')

def letters(p, G, style):
    """글자 꼴: clean(3차 그대로 · 바닥 그림자) / acrylic(A2) / paint(B2 닳은 페인트) / metal(A1 돌출) / carbon(B1)"""
    d=''; b=''
    both=f'{G["ink"]} {G["red"]}'
    if style=='clean':
        d+=bevel_filter(p,'bv',1.5,40,amt=.6)
        b+=f'<g filter="url(#{p}sh)" opacity=".75"><path d="{both}" transform="translate(6 12)" fill="#000"/></g>'
        b+=f'<path d="{G["ink"]}" fill="#f1efe9" filter="url(#{p}bv)"/><path d="{G["red"]}" fill="{ACC}" filter="url(#{p}bv)"/>'
    elif style=='acrylic':
        d+=bevel_filter(p,'bv',1.6,60,amt=1.3)
        d+=(f'<linearGradient id="{p}acr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity=".95"/><stop offset=".5" stop-color="#e9edf2" stop-opacity=".72"/><stop offset="1" stop-color="#c8d0da" stop-opacity=".55"/></linearGradient>'
            f'<linearGradient id="{p}acrr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff8a6e" stop-opacity=".98"/><stop offset=".55" stop-color="#e2402d" stop-opacity=".85"/><stop offset="1" stop-color="#b42d1d" stop-opacity=".8"/></linearGradient>'
            f'<filter id="{p}inner" x="-10%" y="-20%" width="120%" height="140%"><feMorphology in="SourceAlpha" operator="erode" radius="2.2" result="e"/><feGaussianBlur in="e" stdDeviation="2.5" result="eb"/><feComposite in="SourceGraphic" in2="eb" operator="out" result="edge"/><feGaussianBlur in="edge" stdDeviation=".6" result="edge2"/><feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="edge2"/><feMergeNode in="edge2"/></feMerge></filter>'
            f'<filter id="{p}glow" x="-20%" y="-40%" width="140%" height="180%"><feGaussianBlur in="SourceGraphic" stdDeviation="9" result="g"/><feMerge><feMergeNode in="g"/><feMergeNode in="SourceGraphic"/></feMerge></filter>')
        b+=f'<g filter="url(#{p}sh)" opacity=".6"><path d="{both}" transform="translate(6 24)" fill="#000"/></g>'
        for i in range(10,0,-1):
            b+=f'<path d="{G["ink"]}" transform="translate({.5*i:.1f} {.8*i:.1f})" fill="#dfe6ee" opacity="{.05+.02*(10-i):.2f}"/><path d="{G["red"]}" transform="translate({.5*i:.1f} {.8*i:.1f})" fill="#ff6a4f" opacity="{.08+.03*(10-i):.2f}"/>'
        b+=f'<path d="{G["red"]}" fill="#ff5a3c" filter="url(#{p}glow)" opacity=".55"/><path d="{G["ink"]}" fill="url(#{p}acr)" filter="url(#{p}inner)"/><path d="{G["red"]}" fill="url(#{p}acrr)" filter="url(#{p}inner)"/>'
        b+=f'<path d="{both}" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width=".8"/>'
    elif style=='paint':
        b+=f'<path d="{G["ink"]}" fill="#f1efe9" filter="url(#{p}worn)"/><path d="{G["red"]}" fill="{ACC}" filter="url(#{p}worn)"/>'
    elif style=='metal':
        d+=bevel_filter(p,'bv',2.4,30)+bevel_filter(p,'bvr',2.4,40,light='#ffe0d8')
        d+=(f'<linearGradient id="{p}ink" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".42" stop-color="#d8d4cc"/><stop offset=".5" stop-color="#8f8b85"/><stop offset=".58" stop-color="#e9e5dd"/><stop offset="1" stop-color="#a6a29b"/></linearGradient>'
            f'<linearGradient id="{p}red" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff7a5e"/><stop offset=".45" stop-color="#e2402d"/><stop offset=".52" stop-color="#9e2216"/><stop offset=".6" stop-color="#d63a27"/><stop offset="1" stop-color="#a82b1c"/></linearGradient>')
        b+=f'<g filter="url(#{p}sh)" opacity=".7"><path d="{both}" transform="translate(14 22)" fill="#000"/></g>'
        b+=extrude(G['ink'],16,.55,.85,'#1a1918','#6e6a64')+extrude(G['red'],16,.55,.85,'#3d0c06','#7a1d12')
        b+=f'<path d="{G["ink"]}" fill="url(#{p}ink)" filter="url(#{p}bv)"/><path d="{G["red"]}" fill="url(#{p}red)" filter="url(#{p}bvr)"/>'
    elif style=='carbon':
        d+=(f'<pattern id="{p}cf" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="8" fill="#15171a"/><rect width="4" height="8" fill="url(#{p}cfa)"/><rect x="4" width="4" height="8" fill="url(#{p}cfb)"/><rect y="4" width="4" height="4" fill="url(#{p}cfb)"/><rect x="4" y="4" width="4" height="4" fill="url(#{p}cfa)"/></pattern>'
            f'<linearGradient id="{p}cfa" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#1b1d21"/><stop offset=".5" stop-color="#3c4048"/><stop offset="1" stop-color="#1b1d21"/></linearGradient>'
            f'<linearGradient id="{p}cfb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#121417"/><stop offset=".5" stop-color="#2a2d33"/><stop offset="1" stop-color="#121417"/></linearGradient>'
            f'<linearGradient id="{p}clear" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".45"/><stop offset=".35" stop-color="#fff" stop-opacity=".08"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset=".85" stop-color="#fff" stop-opacity=".12"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>'
            f'<filter id="{p}flake" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="2.2" numOctaves="1" seed="7" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 1  0 0 0 0 .9  0 0 0 0 .85  0 0 0 2.2 -1.1" result="f"/><feComposite in="f" in2="SourceAlpha" operator="in" result="fl"/><feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="fl"/></feMerge></filter>'
            f'<linearGradient id="{p}cr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff6b52"/><stop offset=".5" stop-color="#d8331f"/><stop offset="1" stop-color="#8f1b10"/></linearGradient>')
        b+=f'<g filter="url(#{p}sh)" opacity=".75"><path d="{both}" transform="translate(6 12)" fill="#000"/></g>'
        b+=f'<path d="{G["ink"]}" fill="url(#{p}cf)"/><path d="{G["red"]}" fill="url(#{p}cr)" filter="url(#{p}flake)"/><path d="{both}" fill="url(#{p}clear)"/><path d="{G["ink"]}" fill="none" stroke="#c7ccd3" stroke-width="1.3" stroke-opacity=".9"/>'
    return d, b

def wall_block(p, y, glass=False):
    o=''
    if glass:
        o+=f'<rect x="58" y="{y}" width="524" height="88" rx="12" fill="#ffffff" fill-opacity=".07" stroke="#fff" stroke-opacity=".25"/><rect x="62" y="{y+4}" width="516" height="30" rx="9" fill="#fff" opacity=".05"/>'
    else:
        o+=f'<rect x="60" y="{y+10}" width="520" height="88" rx="10" fill="#000" opacity=".55" filter="url(#{p}sh)"/>'
        o+=f'<rect x="58" y="{y}" width="524" height="88" rx="10" fill="url(#{p}wall)"/><rect x="58" y="{y}" width="524" height="2" rx="1" fill="#fff" opacity=".18"/>'
    for x,l in zip([72,166,390,484],[.82,.45,.12,.95]): o+=monitor(p,x,y+14,84,60,l)
    return o

def wall_defs(p):
    return f'<linearGradient id="{p}wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a3e46"/><stop offset=".06" stop-color="#22252b"/><stop offset="1" stop-color="#0d0e11"/></linearGradient>'

#   그리고 깜빡이는 원 살짝 줄이고 글자랑 맞는 질감을 넣어줘"
def dot_matched(p, G, scale=.66):   # 0.82 → 0.66 (12-19 "원크기 i랑 어울리게 좀만더 줄여")
    """원: 조금 작게(0.82) + 글자와 같은 아이보리 도장 테(깎은 빛) · 바닥 그림자 · 안쪽 검은 홈 · 유리 렌즈"""
    cx,cy=G['cx'],G['cy']+2; r=G['r']*1.25*scale
    o=f'<g filter="url(#{p}sh)" opacity=".7"><circle cx="{cx+6:.1f}" cy="{cy+12:.1f}" r="{r*1.6:.1f}" fill="#000"/></g>'
    o+=f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r*1.6:.1f}" fill="#f1efe9" filter="url(#{p}bv)"/>'          # 글자와 같은 칠 · 같은 깎은 빛
    o+=f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r*1.22:.1f}" fill="#0b0c0e"/><circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r*1.22:.1f}" fill="none" stroke="#000" stroke-opacity=".6" stroke-width="1.2"/>'
    o+=f'<circle class="{p}cg" cx="{cx:.1f}" cy="{cy:.1f}" r="{r*2.1:.1f}" fill="url(#{p}bloom)" style="mix-blend-mode:screen"/>'
    o+=(f'<circle class="{p}c" cx="{cx:.1f}" cy="{cy:.1f}" r="{r:.1f}" fill="#2a2d33"/>'
        f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r:.1f}" fill="url(#{p}lens)"/>'
        f'<ellipse cx="{cx-r*.32:.1f}" cy="{cy-r*.42:.1f}" rx="{r*.42:.1f}" ry="{r*.26:.1f}" fill="#fff" opacity=".75"/>')
    return o
