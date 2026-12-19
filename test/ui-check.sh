#!/bin/bash
# 넘침 검사를 꼴(기본·유리)·밝기(둘)·창 폭(셋)·설정 갈래(열셋 — 아래 UI_TABS 기본값)마다 돌림(156가지) — 리눅스(xvfb)에서: bash test/ui-check.sh
#   결과: 걸린 곳 수와 목록. 0이어야 함. (12-12 06:25)
#   한 갈래만 다시 볼 때: UI_TABS="win" bash test/ui-check.sh (여러 개는 띄어서)
#   설정 갈래 열쇠(12-16 05:30 구성): acct 계정 · look 화면 · read 세션 · svc 서비스 · alert 알림 · widget 위젯 · phone 폰·웹 · win 일반
#     서비스 탭은 고르는 줄의 항목마다 잼: svc-api · svc-code · svc-higgs · svc-openclaw (서비스를 더하면 여기에도 svc-<열쇠>를 더할 것)
#     미리보기(preview-preload)에는 Higgsfield · OpenClaw 계정이 없어, 서비스 항목을 잴 때는 숨긴 시험 계정 셋(Higgsfield 둘 · OpenClaw 하나)을 상태에 끼워 넣음(칸 판에는 안 그려짐)
#       Higgsfield가 둘인 까닭: 설정 › 서비스 › Higgsfield의 '전체 기본' 묶음은 계정이 둘 이상일 때만 보임(12-16 10:55) — 그 묶음까지 재려고
#       (Higgsfield 모델 줄은 비어 있음 — 모델 줄까지 채운 넘침 검사는 CU_FEED=1 CU_SIM_HIGGS=1 CU_SIM_OPENCLAW=1로 따로)
#   ※ 소스 폴더 경로에 한글이 있고 로캘이 UTF-8이 아니면(LANG 없음 · POSIX) 미리보기의 preload(test/preview-preload.js)가 안 실려
#     가짜 계정 없이 빈 화면을 재고 '0'이 나왔음(12-16에 찾음) → 아래에서 로캘을 UTF-8로 잡고, 그래도 가짜 계정이 안 실렸으면 걸린 것으로 침
case "$(locale charmap 2>/dev/null)" in UTF-8) ;; *) export LC_ALL=C.UTF-8 ;; esac
cd "$(dirname "$0")/.."
JS=$(cat test/ui-overflow.js)
OUT=${UI_OUT:-/tmp/ui-check}; mkdir -p "$OUT"
total=0
for look in basic glass; do for mode in dark light; do for w in 700 1100 1600; do
  for tab in ${UI_TABS:-none acct look read svc-api svc-code svc-higgs svc-openclaw alert widget phone mcp win}; do
    # 탭(서비스 탭은 항목까지)을 열고 0.45초 뒤에 넘침을 셈. 그 탭 · 항목이 실제로 열리지 않았으면(열쇠가 바뀜 등) 걸린 것으로 침 — 엉뚱한 탭을 재고 통과하지 않게
    DEAD="JSON.stringify({n:1,items:['미리보기에 가짜 계정이 안 실림(preload 실패) — 로캘 · 경로를 볼 것'], dead:1})"
    if [ "$tab" = none ]; then PJS="(!state||!state.accounts.length)?$DEAD:$JS"; else PJS="(()=>{if(!state||!state.accounts.length)return $DEAD;toggleSettings(true);var sv='$tab'.indexOf('svc-')===0?'$tab'.slice(4):'';if(sv){state.accounts=state.accounts.concat([{id:'zh',name:'Higgsfield 시험',service:'higgsfield',status:'ok',hidden:true},{id:'zh2',name:'Higgsfield 시험 2',service:'higgsfield',status:'ok',hidden:true},{id:'zo',name:'OpenClaw 시험 계정',service:'openclaw',status:'ok',hidden:true,gatewayUrl:'http://openclaw-main.tailnet-example.ts.net:18789'}]);renderSettings(state);setTab('svc');setSvc(sv);}else setTab('$tab');return new Promise(r=>setTimeout(()=>{var on=document.querySelector('.set-nav .on').dataset.tab,sp=(document.querySelector('#svc-pick .on')||{dataset:{}}).dataset.v;r((sv?(on==='svc'&&sp===sv):on==='$tab')?$JS:JSON.stringify({n:1,items:['설정 탭 $tab 이 열리지 않음']}))},450))})()"; fi
    res=$(PREVIEW_SIZE=$w,820 PREVIEW_SETTINGS="{\"look\":\"$look\",\"mode\":\"$mode\",\"cardScale\":1.45}" PREVIEW_OUT=$OUT/${look}_${mode}_${w}_${tab}.png PREVIEW_WAIT=200 PREVIEW_JS="$PJS" \
      timeout 40 xvfb-run -a npx electron --no-sandbox test/preview-main.js 2>/dev/null | grep '^JS:' | sed 's/^JS: //')
    n=$(echo "$res" | python3 -c 'import sys,json;
try: print(json.loads(sys.stdin.read())["n"])
except Exception: print("?")')
    if [ "$n" != "0" ]; then echo "[$look $mode $w $tab] $n  $res" | cut -c1-900; total=$((total+1)); fi
  done
done; done; done
echo "걸린 경우: $total"
