# tools/logo/glyphs.py — 글자를 도형(SVG path)으로: 어디서 열어도 같은 모양이 되게(글꼴 Archivo — fonts/OFL.txt, SIL Open Font License)
#   WM = 900 기울임(PitwAll 글자) · LB = 700 바로(AGENTS · 작은 글자) · B800 = 800 바로(설치 그림 AGENTS, 12-19 "AGENTS 800")
# 누가 부르나: f6parts.py · build.py
import os
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
F=os.path.join(os.path.dirname(os.path.abspath(__file__)),'fonts')+os.sep
ACC='#e2402d'; GRN='#2fbf71'; YEL='#f5c518'; ORG='#f0a03c'
def font(n):
    f=TTFont(F+n); return f, f.getGlyphSet(), f.getBestCmap(), f['head'].unitsPerEm, f['hmtx']
WM=font('archivo-latin-900-italic.woff2'); LB=font('archivo-latin-700-normal.woff2'); B800=font('archivo-latin-800-normal.woff2')   # AGENTS · 아이콘 글자 굵기 700 (12-19 경일 "700으로")

def text(fnt, s, size, x, y, anchor='start', spacing=0.0):
    """글자줄 → [(글자, path d, 시작 x, 너비)] · 전체 너비. 커닝은 넣지 않음(시안 화면과 같음)"""
    f, gs, cmap, upm, hmtx = fnt; k=size/upm
    adv=[hmtx[cmap[ord(c)]][0]*k for c in s]
    total=sum(adv)+spacing*(len(s)-1)
    x0 = x - (total/2 if anchor=='middle' else 0)
    out=[]; cx=x0
    for c,a in zip(s,adv):
        g=cmap[ord(c)]; pen=SVGPathPen(gs)
        gs[g].draw(TransformPen(pen,(k,0,0,-k,cx,y)))
        out.append((c,pen.getCommands(),cx,a)); cx+=a+spacing
    return out,total
def ascent(fnt): f=fnt[0]; return f['hhea'].ascent/fnt[3]

