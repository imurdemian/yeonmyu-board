#!/usr/bin/env python3
"""74차 — 〈연의 편지〉(show_cat_k-pf298163) 출연진 12명을 작품 전용 '교복 캐릭터 프로필'로 교체.

  왜: 배우 필터 칩이 다른 작품과 공유하는 일반 프로필(actor-*.webp, wilsam-*, broken-*)을
      쓰고 있어, 이 작품의 공식 캐릭터(교복) 프로필과 달랐다.
  출처: 수컴퍼니 공식 홈페이지 작품 페이지 http://www.su-company.com/43
        · CAST 1) 이소리·정호연  https://cdn.imweb.me/thumbnail/20260826/989e2cd9f720c.jpg (950×3259)
        · CAST 2) 박동순·안승규  https://cdn.imweb.me/thumbnail/20260826/77dc3719fa118.jpg (950×1699)
  방법: 원본에서 인물 사진 칸(흰 스탬프 테두리 안쪽)만 잘라 내고,
        얼굴이 가운데 오도록 180×180 정사각 크롭 → 144×144 WebP(품질 90).
        기존 `assets/actors/actor-*.webp` 등 다른 작품과 공유하는 파일은 건드리지 않고
        작품 전용 이름 `show-pf298163-NN.webp` 로 새로 만든다.

  사용: python3 scripts/apply-74.py   (저장소 루트, 이미지 파일은 미리 만들어 두었다고 가정)
"""
import json
import os
import io

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'catalog', 'shows.json')
FACES = os.path.join(ROOT, 'assets', 'actors', 'faces.json')
SHOW_ID = 'show_cat_k-pf298163'

# 배우 → (원본 이미지, 사진 칸 x0,x1 / y0,y1, 얼굴 중심 x, 머리 꼭대기 y)
#   좌표는 원본 픽셀. 칸 안쪽 232×302 을 잘라 낸 뒤 180×180 으로 크롭했다.
CROPS = [
    ('전혜주', '989e2cd9f720c.jpg', 62, 294, 2331, 2634, 115, 25),
    ('이아진', '989e2cd9f720c.jpg', 353, 583, 2331, 2634, 105, 22),
    ('김단이', '989e2cd9f720c.jpg', 643, 874, 2331, 2634, 130, 18),
    ('정욱진', '989e2cd9f720c.jpg', 62, 294, 2863, 3166, 120, 28),
    ('이진우', '989e2cd9f720c.jpg', 353, 583, 2863, 3166, 115, 30),
    ('류찬열', '989e2cd9f720c.jpg', 643, 874, 2863, 3166, 145, 25),
    ('이동수', '77dc3719fa118.jpg', 62, 294, 143, 445, 115, 30),
    ('김준식', '77dc3719fa118.jpg', 353, 583, 143, 445, 125, 30),
    ('박상혁', '77dc3719fa118.jpg', 643, 874, 143, 445, 105, 28),
    ('정백선', '77dc3719fa118.jpg', 62, 294, 674, 977, 135, 28),
    ('이주찬', '77dc3719fa118.jpg', 353, 583, 674, 977, 135, 25),
    ('최기정', '77dc3719fa118.jpg', 643, 874, 674, 977, 140, 25),
]
SIDE = 180          # 정사각 크롭 한 변(원본 픽셀)
OUT = 144           # 저장 크기
FACE_TOP_PAD = 16   # 머리 꼭대기 위 여백


def thumb_name(i):
    return f'show-pf298163-{i:02d}.webp'


def build_thumbs(src_dir):
    """원본 두 장에서 12명 썸네일을 다시 만든다(이미 만들어 둔 파일을 덮어쓴다)."""
    from PIL import Image
    srcs = {}
    for _, fn, *_ in CROPS:
        if fn not in srcs:
            srcs[fn] = Image.open(os.path.join(src_dir, fn)).convert('RGB')
    for i, (name, fn, x0, x1, y0, y1, cx, head_top) in enumerate(CROPS, 1):
        tile = srcs[fn].crop((x0, y0, x1, y1))
        w, h = tile.size
        sx = max(0, min(w - SIDE, cx - SIDE // 2))
        sy = max(0, min(h - SIDE, head_top - FACE_TOP_PAD))
        out = tile.crop((sx, sy, sx + SIDE, sy + SIDE)).resize((OUT, OUT), Image.LANCZOS)
        out.save(os.path.join(ROOT, 'assets', 'actors', thumb_name(i)), 'WEBP', quality=90, method=6)
        print('썸네일', name, thumb_name(i))


def main():
    with io.open(P, encoding='utf-8') as fh:
        data = json.load(fh)
    shows = data['shows']
    idx = next(i for i, s in enumerate(shows) if s['id'] == SHOW_ID)
    show = shows[idx]

    # 1) actorPhotos — 12명 전부 작품 전용 캐릭터 프로필로 교체
    photos = show.get('actorPhotos') or {}
    for i, (name, *_rest) in enumerate(CROPS, 1):
        photos[name] = f'./assets/actors/{thumb_name(i)}'
    show['actorPhotos'] = photos
    show['updatedAt'] = '2026-12-18T06:30:00.000Z'
    shows[idx] = show
    data['shows'] = shows
    with io.open(P, 'w', encoding='utf-8') as fh:
        json.dump(data, fh, ensure_ascii=False, indent=1)

    # 2) faces.json — 정산표 카드가 얼굴을 가운데 두고 자를 수 있게 얼굴 박스 기록
    with io.open(FACES, encoding='utf-8') as fh:
        faces = json.load(fh)
    for i, (name, fn, x0, x1, y0, y1, cx, head_top) in enumerate(CROPS, 1):
        w, h = x1 - x0, y1 - y0
        sx = max(0, min(w - SIDE, cx - SIDE // 2))
        sy = max(0, min(h - SIDE, head_top - FACE_TOP_PAD))
        faces[thumb_name(i)] = [
            round((cx - sx) / SIDE, 3),
            round((head_top + 68 - sy) / SIDE, 3),
            round(140 / SIDE, 3),
        ]
    with io.open(FACES, 'w', encoding='utf-8') as fh:
        json.dump(faces, fh, ensure_ascii=False, separators=(',', ':'))

    print(f'연의 편지 — 배우 사진 {len(photos)}명 · 새 썸네일 {len(CROPS)}장')


if __name__ == '__main__':
    import sys
    if len(sys.argv) > 1:      # python3 scripts/apply-74.py <원본이미지폴더>
        build_thumbs(sys.argv[1])
    main()
