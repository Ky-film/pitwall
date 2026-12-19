#!/bin/bash
# 성능 재기(12-16 w_성능) — 가짜 계정으로 허브를 띄워 켜는 시간 · 다시 그리기 비용 · 움직임의 떨어진 틀 · 가만히 있을 때 CPU를 잰다.
#   쓰는 법: PERF_OUT=<폴더> bash test/perf.sh [소스 폴더] [무엇: boot|render|motion|idle|geom|reuse|all]   (geom · reuse는 all에 안 들어감 — 고치기 전·후 화면 견주기 · 낡은 칸 검사)
#   표로 보기: node test/perf-report.js <폴더> [견줄 폴더]
#   결과: <폴더>/perf_<무엇>.log — '[PERF] 이름 {…}'(test/perf-main.js) · '[허브 JS] {…}'(test/perf-probe.js) 줄
#   LC_ALL=C.UTF-8: 리눅스 POSIX 로케일에서 설정 폴더 경로에 한글(w_성능)이 있으면 localStorage 열기가 4초 멈춤(환경 탓 — 12-16 잼). 그래서 UTF-8 로케일로 띄움.
#   xvfb(소프트웨어 그리기)라 절대값은 실제 윈도우와 다름 — 고치기 전·후를 같은 기계에서 견줄 것.
T=${PERF_OUT:-/tmp/hub-perf}; SRC=${1:-$(cd "$(dirname "$0")/.." && pwd)}; WHAT=${2:-all}; mkdir -p $T/cfg/ClaudeUsage; cd $SRC
PROBE=$(tr '\n' ' ' < test/perf-probe.js)
run() {   # run <로그> <설정 JSON> <차례(줄마다)> [환경 변수…]
  local log=$1 cfg=$2 steps=$3; shift 3
  rm -rf $T/cfg/ClaudeUsage; mkdir -p $T/cfg/ClaudeUsage; echo "$cfg" > $T/cfg/ClaudeUsage/settings.json
  env "$@" LANG=C.UTF-8 LC_ALL=C.UTF-8 XDG_CONFIG_HOME=$T/cfg CU_FEED=1 CU_WAIT=300 CU_SHOT=$T/end.png CU_WIDGET="$steps" \
    timeout 150 xvfb-run -a -s "-screen 0 1920x1200x24" ./node_modules/.bin/electron --no-sandbox test/perf-main.js 2>&1 \
    | grep -E "^\[PERF\]|^\[허브 JS\]|Uncaught|is not defined" >> $log
}
CFG() { echo "{\"windowSize\":{\"w\":${W:-1300},\"h\":${H:-800}},\"onboarded\":true,\"perRow\":5,\"floatFrame\":${FLOAT:-false},\"look\":\"${LOOK:-basic}\",\"mode\":\"dark\",\"autoHideBar\":${AHB:-false}}"; }
J() { printf 'hjs:(async()=>JSON.stringify((%s)))()' "$1"; }   # hjs 한 줄: 식의 결과를 JSON으로

# ① 켜는 시간 — 다섯 번
if [ $WHAT = boot ] || [ $WHAT = all ]; then
  L=$T/perf_boot.log; : > $L
  for i in 1 2 3 4 5; do run $L "$(CFG)" "$(printf '%s\n' wait1500 "hjs:console.log('__PERF__boot'),1" wait500)" CU_SIM_HIGGS=1; done
fi

# ② 상태가 올 때 다시 그리기 — 계정 4(Higgsfield 하나) · 6(섞임) · 12(섞임 ×2)
if [ $WHAT = render ] || [ $WHAT = all ]; then
  L=$T/perf_render.log; : > $L
  for v in "4 CU_SIM_HIGGS=1" "6 CU_SIM_MIX=1" "12 CU_SIM_MIX=1 CU_SIM_MANY=12"; do
    set -- $v; n=$1; shift
    echo "=== 계정 $n" >> $L
    run $L "$(CFG)" "$(printf '%s\n' wait2000 "hjs:$PROBE" "$(J "await __P.mark('r0'),await __P.bench(20)")" "$(J "await __P.mark('r1'),'mark'")" \
      "$(J "(__P.reads(true),await __P.bench(5),__P.reads(false))")" "$(J "['split',await __P.split(10)]")" "$(J "['all',await __P.bench(10,true)]")" "$(J "await __P.ipc(20)")" "$(J "__P.geom()")")" "$@"
  done
fi

# ③ 움직임 — 기본 · 유리 · 칸만 띄우기(유리)에서 접고 펴기 · 칸 수 바뀜(FLIP) · 끌기 · 메뉴 · 설정 판 · 옆 칸
if [ $WHAT = motion ] || [ $WHAT = all ]; then
  L=$T/perf_motion.log; : > $L
  FOLD="async()=>{document.querySelector('#board > .col [data-slot=sess] > .block-head').click();await new Promise(r=>setTimeout(r,500));document.querySelector('#board > .col [data-slot=sess] > .block-head').click();}"
  FLIP="async()=>{state.settings.perRow=3;updateGrid(true);await new Promise(r=>setTimeout(r,450));state.settings.perRow=5;updateGrid(true);}"
  DRAG="async()=>{const h=document.querySelector('#board > .col:not([data-pin]) .col-head');const r=h.getBoundingClientRect();const x=r.left+30,y=r.top+10;const o={bubbles:true,pointerId:1,button:0,isPrimary:true};h.dispatchEvent(new PointerEvent('pointerdown',{...o,clientX:x,clientY:y}));for(let i=1;i<=40;i++){await new Promise(q=>requestAnimationFrame(q));window.dispatchEvent(new PointerEvent('pointermove',{...o,clientX:x+i*12,clientY:y+i*2}));}window.dispatchEvent(new PointerEvent('pointerup',{...o,clientX:x+480,clientY:y+80}));}"
  MENU="async()=>{document.querySelector('#btn-theme').click();await new Promise(r=>setTimeout(r,500));closeMenu();}"
  SET="async()=>{toggleSettings(true);setTab('look');await new Promise(r=>setTimeout(r,700));toggleSettings(false);}"
  SIDE="async()=>{placeRoom({kind:'room',id:'t1',title:'방 1',account:'계정 1',sid:'a3',accountId:'a',w:1},'side');renderPanes();}"
  for th in "basic false" "glass false" "glass true"; do
    set -- $th
    echo "=== $1 float=$2" >> $L
    st=("wait2000" "hjs:$PROBE")
    for a in FOLD FLIP DRAG MENU SET SIDE; do st+=("$(J "['$a',await __P.mark('m0_$a'),await __P.fps(${!a},900),await __P.mark('m1_$a')]")"); done
    LOOK=$1 FLOAT=$2 run $L "$(LOOK=$1 FLOAT=$2 CFG)" "$(printf '%s\n' "${st[@]}")" CU_SIM_MIX=1
  done
fi

# ④ 가만히 있을 때 — 20초 동안 프로세스별 CPU(가짜 상태라 실제 읽기는 없음) · 칸만 띄우기 · 윗줄 자동 숨김
if [ $WHAT = idle ] || [ $WHAT = all ]; then
  L=$T/perf_idle.log; : > $L
  for th in "basic false false" "glass true true"; do
    set -- $th
    echo "=== $1 float=$2 autoHideBar=$3" >> $L
    LOOK=$1 FLOAT=$2 AHB=$3 run $L "$(LOOK=$1 FLOAT=$2 AHB=$3 CFG)" "$(printf '%s\n' wait3000 "hjs:console.log('__PERF__i0'),1" wait20000 "hjs:console.log('__PERF__i1'),1" wait400)" CU_SIM_MIX=1
  done
  # 위젯 모드(허브 창은 숨김): 프로세스 · 창 수, 그리고 숨은 동안 상태가 세 번 올 때 허브 화면이 하는 일(i1 → i2의 레이아웃 횟수)
  echo "=== 위젯 모드(허브 숨김)" >> $L
  run $L "$(CFG)" "$(printf '%s\n' wait3000 enter wait2500 "hjs:console.log('__PERF__i0'),1" wait20000 "hjs:console.log('__PERF__i1'),1" wait400 sim:base sim:reply sim:info sim:warn wait1500 "hjs:console.log('__PERF__i2'),1" wait400)" CU_SIM_MIX=1
fi
# ⑤ 화면 견주기 — 고치기 전·후에 같은 가짜 상태·같은 창 크기에서 칸 자리·크기·자리 높이·세션 줄 수를 뽑음(__P.geomFull) + 사진.
#    두 소스로 각각 돌린 뒤 diff <(grep GEOM 전/perf_geom.log) <(grep GEOM 후/perf_geom.log) — 한 줄도 다르지 않아야 함.
#    차례: 처음 → 세션 접기 → 펴기 → 더보기 → 한 줄 3칸 → 5칸(보기 조절 판의 − / + 를 실제로 누름). 테마는 배열에 영향이 없지만 유리도 한 번 봄.
#    같은 소스로 두 번 돌려도 한 줄도 다르지 않은지 먼저 볼 것(재는 때에 따라 흔들리는 값이 있으면 견줄 수 없음).
if [ $WHAT = geom ]; then
  L=$T/perf_geom.log; : > $L
  G() { printf 'hjs:(async()=>"GEOM %s "+__P.geomFull())()' "$1"; }
  K() { printf 'hjs:(async()=>{%s;await new Promise(r=>setTimeout(r,1200));return 1})()' "$1"; }   # 움직임(0.3초) · 창 높이 맞춤이 다 끝난 뒤에 잼
  i=0
  for v in "basic 1300 800 CU_SIM_HIGGS=1" "basic 1300 800 CU_SIM_MIX=1" "basic 1300 800 CU_SIM_MIX=1 CU_SIM_MANY=12" "basic 900 700 CU_SIM_MIX=1" "basic 560 900 CU_SIM_MIX=1" "basic 700 600 CU_SIM_HIGGS=1" "glass 1100 760 CU_SIM_MIX=1 CU_SIM_MANY=9" "basic 1300 800 CU_SIM_GEMINI=2" "basic 1500 900 CU_SIM_OPENCLAW=1"; do
    set -- $v; look=$1; W=$2; H=$3; shift 3; i=$((i+1)); tag="c$i"
    echo "=== $tag $look ${W}x${H} $*" >> $L
    W=$W H=$H LOOK=$look run $L "$(W=$W H=$H LOOK=$look CFG)" "$(printf '%s\n' wait2200 "hjs:$PROBE" "$(G "$tag:처음")" "shotH:${tag}_0" \
      "$(K "document.querySelector('#board > .col [data-slot=sess] > .block-head').click()")" "$(G "$tag:접음")" "shotH:${tag}_1" \
      "$(K "document.querySelector('#board > .col [data-slot=sess] > .block-head').click()")" "$(G "$tag:폄")" \
      "$(K "(document.querySelector('#board .more-btn:not([hidden])')||{click(){}}).click()")" "$(G "$tag:더보기")" "shotH:${tag}_2" \
      "$(K "document.querySelector('#row-dec').click();document.querySelector('#row-dec').click()")" "$(G "$tag:3칸")" "shotH:${tag}_3" \
      "$(K "document.querySelector('#row-inc').click();document.querySelector('#row-inc').click()")" "$(G "$tag:5칸")")" "$@"
  done
fi
# ⑥ 낡은 칸 검사 — '바뀐 칸만 새로 짓기'(app.js patchBoard)가 바뀐 칸을 빠뜨리지 않는지.
#    (설정 바꾸기에는 Higgsfield 전체 기본 higgsDays · higgsRecentG도 — 12-16 10:55에 생긴 키. 칸이 읽는 설정을 늘리면 여기에도 한 줄)
#    가짜 상태 단계 · 설정 바꾸기 · 접기 · 더보기 · 이름 고치다 그만두기를 차례로 하고, 그때마다 판의 칸을 새로 지은 칸과 견줌(__P.reuseCheck) — 줄마다 '[]'(다른 칸 없음)여야 함.
if [ $WHAT = reuse ]; then
  L=$T/perf_reuse.log; : > $L
  C() { printf 'hjs:(async()=>{await new Promise(r=>setTimeout(r,250));return "REUSE %s "+JSON.stringify(__P.reuseCheck())})()' "$1"; }
  K() { printf 'hjs:(async()=>{%s;await new Promise(r=>setTimeout(r,300));return 1})()' "$1"; }
  for sim in "CU_SIM_HIGGS=1" "CU_SIM_MIX=1" "CU_SIM_MIX=1 CU_SIM_MANY=12" "CU_SIM_GEMINI=2" "CU_SIM_OPENCLAW=1"; do
    echo "=== $sim" >> $L
    st=("wait2000" "hjs:$PROBE" "$(C 처음)")
    for step in base reply info warn limit reset login; do st+=("sim:$step" "$(C "sim:$step")"); done
    for set in '{"meterStyle":"bar"}' '{"meterStyle":"ring"}' '{"sessRows":3}' '{"sessRows":5}' '{"hideParts":{"a:wk":true}}' '{"hideParts":{}}' '{"foldBlocks":{"b:sess":true}}' '{"foldBlocks":{}}' '{"acctOpts":{"a":{"span":2}}}' '{"acctOpts":{}}' '{"sessStyle":"plain"}' '{"sessStyle":"box"}' '{"mono":true}' '{"mono":false}' '{"sessionWindowHours":72}' '{"higgsDays":7}' '{"higgsRecentG":[5,30]}' '{"higgsDays":1,"higgsRecentG":[15]}'; do n=$((${n:-0}+1)); st+=("set:$set" "$(C "설정$n")"); done; n=0
    st+=("$(K "document.querySelector('#board > .col [data-slot=sess] > .block-head').click()")" "$(C 접음)" "$(K "document.querySelector('#board > .col [data-slot=sess] > .block-head').click()")" "$(C 폄)")
    st+=("$(K "(document.querySelector('#board .more-btn:not([hidden])')||{click(){}}).click()")" "$(C 더보기)" "$(K "(document.querySelector('#board .fold-btn')||{click(){}}).click()")" "$(C 더보기접음)")
    st+=("$(K "startRename(state.accounts[0].id,document.querySelector('#board .col .col-name'));await new Promise(r=>setTimeout(r,150));document.querySelector('#board .name-input').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))")" "$(C 이름고치다그만둠)" "hjs:document.querySelectorAll('#board input').length")
    st+=("$(K "api.move(state.accounts[0].id,1)")" "$(C 차례바꿈)" "$(K "api.hideAccount(state.accounts[1].id,true)")" "$(C 숨김)" "$(K "(h=>h&&api.hideAccount(h.id,false))(state.accounts.find(a=>a.hidden))")" "$(C 다시보임)")
    run $L "$(CFG)" "$(printf '%s\n' "${st[@]}")" $sim
  done
fi
echo "끝: $T"
