#!/usr/bin/env python3
"""same-screen-compare.py — 같은 화면 시험의 견주는 쪽. 부르는 곳: test/same-screen.sh.
   python3 test/same-screen-compare.py <정리 전 사진 폴더> <정리 뒤 사진 폴더> <결과 폴더>
   같은 이름의 사진끼리 픽셀을 견준다. 끝 줄 '다른 사진: N'(0이어야 함).
   - '다름' = 밝기 차이가 8을 넘는 픽셀이 40개를 넘음 [출발값]. 차이 그림(diff_이름.png — 다른 픽셀을 빨갛게)을 남긴다.
   - '잔떨림' = 그보다 작은 차이. 같은 소스를 두 번 찍어도 글자 · 둥근 모서리의 가장자리(안티에일리어싱)가 몇 픽셀씩 달라져서(12-16 잼:
     같은 소스끼리 240장 가운데 25장, 다른 픽셀 5~27개 · 차이 대부분 1~2, 가장 큰 것 46이 11픽셀) 다름으로 세지 않고 줄 수만 적는다.
     글자가 한 칸 밀리거나 색이 바뀌는 정리 실수는 수백~수천 픽셀이라 '다름'으로 잡힌다.
   한쪽에만 있는 사진도 다른 것으로 센다(장면이 안 찍힘 = 무언가 깨짐)."""
import os, sys
from PIL import Image, ImageChops

LEVEL, COUNT = 8, 40   # [출발값]
a, b, out = sys.argv[1:4]
names = sorted(n for n in set(os.listdir(a)) | set(os.listdir(b)) if n.endswith('.png'))
bad = jitter = 0
for n in names:
    pa, pb = os.path.join(a, n), os.path.join(b, n)
    if not (os.path.exists(pa) and os.path.exists(pb)):
        print('한쪽에만 있음', n); bad += 1; continue
    ia, ib = Image.open(pa).convert('RGB'), Image.open(pb).convert('RGB')
    if ia.size != ib.size:
        print('크기 다름', n, ia.size, ib.size); bad += 1; continue
    d = ImageChops.difference(ia, ib).convert('L')
    box = d.getbbox()
    if not box:
        continue
    data = d.tobytes()
    big = sum(1 for v in data if v > LEVEL)
    if big > COUNT:
        print('다름', n, '자리', box, '차이 큰 픽셀', big); bad += 1
        mask = d.point(lambda v: 255 if v > LEVEL else 0)
        Image.composite(Image.new('RGB', ia.size, (255, 0, 0)), ia.point(lambda v: v // 3), mask).save(os.path.join(out, 'diff_' + n))
    else:
        jitter += 1
print('사진', len(names), '· 잔떨림', jitter, '· 다른 사진:', bad)
