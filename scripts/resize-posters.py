#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""포스터 내려받기 + 가로 480px JPEG 로 줄이기 (KOPIS 카탈로그용)

`sync-kopis.mjs` 가 만든 작업 목록(JSON)을 읽어, 각 포스터를 내려받아
`catalog/posters/` 아래 작은 JPEG 로 저장한다. 결과는 JSON 으로 돌려준다.

    python3 scripts/resize-posters.py worklist.json

worklist.json = [{"slug": "k-pf303594", "url": "https://kopis.or.kr/upload/...", "out": "catalog/posters/k-pf303594.jpg"}]

Pillow 가 없으면 아무것도 하지 않고 exit 3 — 부르는 쪽이 원격 주소를 그대로 쓴다.
"""
import json
import os
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor

try:
    from PIL import Image
except Exception:  # Pillow 없음
    print(json.dumps({"ok": False, "reason": "no-pillow", "results": {}}))
    sys.exit(3)

UA = "yeonmyu-board-catalog/1.0 (+https://github.com/imurdemian/yeonmyu-board)"
MAX_W = 480
QUALITY = 72
MAX_BYTES = 400 * 1024
WORKERS = 4  # 사이트에 부담을 주지 않는 선에서 몇 장씩


def fetch(url, timeout=40):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "image/*,*/*"})
    with urllib.request.urlopen(req, timeout=timeout) as res:
        return res.read(), res.headers.get("Content-Type", "")


def convert(raw, out):
    from io import BytesIO
    im = Image.open(BytesIO(raw))
    im.seek(0)  # GIF/애니메이션은 첫 장만
    im = im.convert("RGB")
    w, h = im.size
    if w > MAX_W:
        im = im.resize((MAX_W, max(1, round(h * MAX_W / w))), Image.LANCZOS)
    quality = QUALITY
    tmp = out + ".tmp"
    while True:
        im.save(tmp, "JPEG", quality=quality, optimize=True, progressive=True)
        size = os.path.getsize(tmp)
        if size <= MAX_BYTES or quality <= 45:
            break
        quality -= 10
    os.replace(tmp, out)
    return size, im.size


def do_one(item):
    slug = item.get("slug")
    url = item.get("url")
    out = item.get("out")
    if not (slug and url and out):
        return None, None
    if os.path.exists(out) and os.path.getsize(out) > 2048:
        return slug, {"ok": True, "cached": True, "bytes": os.path.getsize(out)}
    try:
        raw, ctype = fetch(url)
        if not raw or len(raw) < 512:
            raise ValueError("빈 응답")
        size, dim = convert(raw, out)
        return slug, {"ok": True, "bytes": size, "w": dim[0], "h": dim[1], "src": ctype}
    except Exception as exc:  # 한 장 실패는 전체를 멈추지 않는다
        return slug, {"ok": False, "error": f"{type(exc).__name__}: {exc}"}


def main():
    if len(sys.argv) < 2:
        print(json.dumps({"ok": False, "reason": "no-worklist", "results": {}}))
        return 2
    with open(sys.argv[1], "r", encoding="utf-8") as fh:
        work = json.load(fh)
    results = {}
    with ThreadPoolExecutor(max_workers=WORKERS) as pool:
        for slug, res in pool.map(do_one, work):
            if slug:
                results[slug] = res
            time.sleep(0.05)  # 사이트에 부담을 주지 않도록
    ok = sum(1 for r in results.values() if r.get("ok"))
    print(json.dumps({"ok": True, "count": len(results), "converted": ok, "results": results}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
