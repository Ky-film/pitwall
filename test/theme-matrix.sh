#!/bin/bash
# 테마 검수: 두 테마(기본 · 유리 — 윈도우 · 맥은 12-16에 뺌) × 어둡게·밝게 × 칸 크기(자동·60%)를 칸만 띄우기로 찍고, 칸 밖으로 나간 글·같은 줄 칸의 아래 끝 어긋남을 센다
#   (12-16 02:01부터 없는 자리를 비워 두지 않아 자리 윗선은 서비스마다 다름 — 대신 세션을 편 칸끼리 아래 끝이 맞는지 봄. 빈 자리 표시가 남아 있어도 셈)
#   쓰는 법: bash test/theme-matrix.sh [소스 폴더]  →  mx_auto.png · mx_60.png 와 줄마다 '테마 모드 배율 [칸 밖으로 나간 수, 아래 끝이 어긋난 줄 수] pop [보기 판이 윗줄 밖이면 1, …]'
T=${MATRIX_OUT:-/tmp/hub-theme-matrix}; SRC=${1:-$(cd "$(dirname "$0")/.." && pwd)}; mkdir -p $T/cfg/ClaudeUsage; cd $SRC
JS="document.body.classList.remove('away','bar-collapsed');var cols=[...document.querySelectorAll('#board > .col')];var out=0;cols.forEach(function(c){var r=c.getBoundingClientRect();c.querySelectorAll('*').forEach(function(e){var q=e.getBoundingClientRect();if(q.width>0&&q.height>0&&(q.right>r.right+1.5||q.left<r.left-1.5))out++})});var ok=cols.filter(function(c){var s=c.querySelector(':scope > [data-slot=sess]');return c.querySelector(':scope > [data-slot=gauges]')&&!c.classList.contains('no-eq')&&!c.classList.contains('is-open')&&s&&!s.classList.contains('folded')});var mis=document.querySelectorAll('.slot-pad').length;var rows={};ok.forEach(function(c){(rows[c.offsetTop]=rows[c.offsetTop]||[]).push(c.offsetTop+c.offsetHeight)});Object.keys(rows).forEach(function(k){var t=rows[k];if(t.length>1&&Math.max.apply(null,t)-Math.min.apply(null,t)>2)mis++});JSON.stringify([out,mis])"
JS2="document.querySelector('#btn-view').click();var p=document.querySelector('#view-pop').getBoundingClientRect();var b=document.querySelector('#btn-view').getBoundingClientRect();var bar=document.querySelector('#bar').getBoundingClientRect();'pop '+JSON.stringify([(p.right>bar.right+2||p.left<bar.left-2||p.width<50)?1:0, Math.round(p.left-b.left), Math.round(b.right-p.right)])"
for sc in auto 0.6; do for look in basic glass; do for mode in dark light; do
  cs=$([ $sc = auto ] && echo '"auto"' || echo $sc)
  echo "{\"windowSize\":{\"w\":1000,\"h\":700},\"onboarded\":true,\"perRow\":5,\"floatFrame\":true,\"look\":\"$look\",\"mode\":\"$mode\",\"cardScale\":$cs}" > $T/cfg/ClaudeUsage/settings.json
  r=$(CU_SIM_GEMINI=${GEM:-} XDG_CONFIG_HOME=$T/cfg CU_FEED=1 CU_WAIT=500 CU_SHOT=$T/end.png CU_WIDGET="$(printf '%s\n' wait2300 "hsize:1000,560" wait1200 "hjs:$JS" wait300 "shotH:${look}_${mode}_$sc" "hjs:$JS2")" timeout 45 xvfb-run -a -s "-screen 0 1920x1080x24" npx electron --no-sandbox . 2>&1 | grep -E "허브 JS|Uncaught" | sed 's/\[허브 JS\] //' | tr '\n' ' ')
  echo "$look $mode $sc $r"
done; done; done
cd $T; python3 - <<'PY'
from PIL import Image, ImageDraw
for sc in ['auto','0.6']:
    ims=[]
    for look in ['basic','glass']:
        for mode in ['dark','light']:
            ims.append(Image.open(f'{look}_{mode}_{sc}.png').convert('RGBA'))
    w=1000; h=430
    bg=Image.new('RGBA',(w*2,h*2),(120,84,52,255)); d=ImageDraw.Draw(bg)
    for x in range(0,w*2,90): d.rectangle((x,0,x+40,h*2),fill=(70,110,170,255))
    for k,i in enumerate(ims): bg.alpha_composite(i.crop((0,0,min(w,i.width),min(h,i.height))),((k%2)*w,(k//2)*h))
    bg.convert('RGB').save(f"mx_{'auto' if sc=='auto' else '60'}.png")
PY
