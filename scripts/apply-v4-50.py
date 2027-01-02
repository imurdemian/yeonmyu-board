# -*- coding: utf-8 -*-
"""2027-01-02 16:00 정기 확인 반영 (v4 · 50차)
- NOL 26016599 〈해수면 8천미터 지평선에서〉 공지 이미지(2027-01-02 게시) — 공연실황 촬영 안내
  (1/12(화) 19:30 회차) → ev-307000-filming 신규 (claimable false · times 19:30 · session evening)
"""
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'catalog', 'shows.json')
d = json.load(open(P, encoding='utf-8'))
by = {s['slug']: s for s in d['shows']}
UPD = '2027-01-02T07:40:00.000Z'

# ---------------- 해수면 8천미터 지평선에서 — 공연실황 촬영 안내 (1/12 19:30) ----------------
# slug 확인: 제목으로 찾는다 (k-pf307000 계열)
cands = [s for s in d['shows'] if s['title'] == '해수면 8천미터 지평선에서']
assert len(cands) == 1, [s['slug'] for s in cands]
s = cands[0]
assert s['venue'] == '우란2경', s['venue']
assert not any(e['id'] == 'ev-307000-filming' for e in s.get('events') or [])
perf = [p for p in s['performances'] if p['date'] == '2027-01-12' and p['time'] == '19:30']
assert len(perf) == 1, perf

s.setdefault('events', []).append({
    'id': 'ev-307000-filming',
    'title': '공연실황 촬영 안내 (1/12 19:30)',
    'place': '우란2경',
    'timeText': '1/12(화) 19:30 회차',
    'desc': (
        '1/12(화) 19:30 공연에 공연실황 촬영이 진행됩니다 · '
        '관객 여러분들의 불편이 없도록 최선을 다하겠습니다 · '
        'NOL 26016599 공지 이미지(938bc99c.jpg, 게시 2027-01-02) 판독'
    ),
    'url': 'https://nol.yanolja.com/ticket/products/26016599',
    'sourceUrl': 'https://nol.yanolja.com/ticket/products/26016599',
    'dates': ['2027-01-12'],
    'dateStart': '2027-01-12',
    'dateEnd': '2027-01-12',
    'claimable': False,
    'times': ['19:30'],
    'session': 'evening',
})
s['updatedAt'] = UPD
print('해수면 8천미터 지평선에서 ev-307000-filming 신규 — 공연실황 촬영 안내(1/12 19:30)')

json.dump(d, open(P, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
open(P, 'a', encoding='utf-8').write('\n')
print('saved catalog/shows.json')
