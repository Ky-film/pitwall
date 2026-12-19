#!/usr/bin/env python3
"""test/perf-geomdiff.py — test/perf.sh geom 이 남긴 두 로그(perf_geom.log)를 견줘 다른 곳만 보여 준다(12-16 w_성능).
   python3 test/perf-geomdiff.py <전 폴더> <후 폴더>   — 끝 줄 '다른 경우: 0'이면 칸 자리·크기·자리 높이·세션 줄 수가 모두 같음.
   'text'(칸 안 글자 수)는 'n분 전' 같은 글이 재는 때에 따라 한두 자 달라질 수 있어 따로 셈(자리·크기가 같으면 문제 아님)."""
import json, re, sys
def load(d):
    out = {}
    for l in open(d + '/perf_geom.log', encoding='utf-8'):
        m = re.match(r'\[허브 JS\] GEOM (\S+) (.*)$', l)
        if m: out[m.group(1)] = json.loads(m.group(2))
    return out
a, b = load(sys.argv[1]), load(sys.argv[2])
bad = text_only = 0
for k in a:
    if k not in b: print('없음', k); bad += 1; continue
    x, y = a[k], b[k]
    if x == y: continue
    diffs = []
    if x['win'] != y['win']: diffs.append(('창', x['win'], y['win']))
    if x['board'] != y['board']: diffs.append(('판', {q: (x['board'][q], y['board'][q]) for q in x['board'] if x['board'][q] != y['board'][q]}))
    if len(x['cols']) != len(y['cols']): diffs.append(('칸 수', len(x['cols']), len(y['cols'])))
    only_text = not diffs
    for c1, c2 in zip(x['cols'], y['cols']):
        d = {q: (c1[q], c2[q]) for q in c1 if c1[q] != c2[q]}
        if not d: continue
        if set(d) != {'text'}: only_text = False
        diffs.append((c1['id'], d))
    if only_text: text_only += 1; continue
    bad += 1
    print(k, json.dumps(diffs, ensure_ascii=False)[:900])
print(f'견준 경우: {len(a)} · 글자 수만 다른 경우: {text_only} · 다른 경우: {bad}')
