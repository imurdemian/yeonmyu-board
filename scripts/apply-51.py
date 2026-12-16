#!/usr/bin/env python3
"""51차 — 브로큰 넘버스 12/23 20:00 · 12/27 18:00 전관(피처링) 회차 보강.

출처(공식만)
  · 제작사 공식 X @nangman_b20 피처링_트랙 61 공지
    https://x.com/nangman_b20/status/2127269369432707529
    ‣ 12/23(수) 20:00 박주혁 노혜성 안상은 이선주 이현재
    ‣ 12/27(일) 18:00 류찬열 김준식 박선영 최수현 장민수
  · 티켓링크 상품 67490 [피처링_트랙 61] 공연시간 정보 — "수 20시 / 일 18시",
    기간 2026.12.23 ~ 12.27 (12/23·12/27 두 날짜만 선택 가능)
  · 티켓링크 상품 66282 공연시간 정보 — "화·목·금 20시 / 수 16시·20시 /
    토 15시·19시 / 일·공휴일 14시·18시 (월 공연 없음)",
    "* 12/23(수) 20시, 12/27(일) 18시 회차는 전관 회차로 별도 페이지에서 오픈"
  · 전관 회차 캐스팅 보드(3차 티켓오픈 공지 이미지)로 12/29~1/17 회차 전수 대조

바꾸는 것
  1) `performances` 에 2026-12-23 20:00 · 2026-12-27 18:00 두 회차 추가
  2) `ev-bn-featuring`(12/23~12/27 로 이어진 띠) → 회차별 이벤트 2건으로 분리
     (달력에서 12/24~26 에 띠가 이어지거나 `12.23 ~ 12.27` 로 보이던 문제)
"""
import json
from datetime import date, datetime

PATH = 'catalog/shows.json'
SHOW_ID = 'show_cat_k-pf303594'
ROLES = ['1', '23', '21', '408', '130']
X = 'https://x.com/nangman_b20/status/'

data = json.load(open(PATH, encoding='utf-8'))
show = next(s for s in data['shows'] if s.get('id') == SHOW_ID)

# ── 1) 빠진 전관 회차 2건 ──────────────────────────────────────────
# 배역 순서(1 · 23 · 21 · 408 · 130)는 카탈로그 `roles` 와 같다.
NEW_PERFS = [
    {'date': '2026-12-23', 'time': '20:00',
     'cast': ['박주혁', '노혜성', '안상은', '이선주', '이현재']},
    {'date': '2026-12-27', 'time': '18:00',
     'cast': ['류찬열', '김준식', '박선영', '최수현', '장민수']},
]

# 배우가 그 자리 배역의 배우인지 확인(다른 배역 이름이 섞이면 멈춘다)
pool = {}
for p in show['performances']:
    for i, name in enumerate(p.get('cast') or []):
        if i < len(ROLES):
            pool.setdefault(ROLES[i], set()).add(name)
for row in NEW_PERFS:
    for i, name in enumerate(row['cast']):
        assert name in pool[ROLES[i]], f"{row['date']} {name} 은(는) 배역 {ROLES[i]} 배우가 아님"

have = {(p['date'], p['time']) for p in show['performances']}
for row in NEW_PERFS:
    if (row['date'], row['time']) in have:
        print('이미 있음:', row['date'], row['time'])
        continue
    show['performances'].append(dict(row))
    print('회차 추가:', row['date'], row['time'], ' / '.join(row['cast']))
show['performances'].sort(key=lambda p: (p['date'], p['time']))

# ── 2) 피처링 트랙 61 — 이어지는 띠 → 회차별 이벤트 2건 ────────────
FEATURING = [
    {'id': 'ev-bn-featuring-1223',
     'title': '티켓링크 전관데이 피처링 트랙 61 · 12/23 20:00',
     'timeText': '티켓오픈 12/3(목) 15:00 · 12/23(수) 20:00',
     'desc': '피처링 할인 회차 · 기억석 30,000 · 기록석 25,000 · 존재석 20,000원 · '
             '출연 박주혁 · 노혜성 · 안상은 · 이선주 · 이현재',
     'dates': ['2026-12-23']},
    {'id': 'ev-bn-featuring-1227',
     'title': '티켓링크 전관데이 피처링 트랙 61 · 12/27 18:00',
     'timeText': '티켓오픈 12/3(목) 15:00 · 12/27(일) 18:00',
     'desc': '피처링 할인 회차 · 기억석 30,000 · 기록석 25,000 · 존재석 20,000원 · '
             '출연 류찬열 · 김준식 · 박선영 · 최수현 · 장민수',
     'dates': ['2026-12-27']},
]
events = show['events']
idx = next((i for i, ev in enumerate(events) if ev.get('id') == 'ev-bn-featuring'), None)
if idx is None:
    print('ev-bn-featuring 없음 — 이미 분리된 상태로 본다')
else:
    new = []
    for f in FEATURING:
        new.append({
            'id': f['id'],
            'title': f['title'],
            'place': '티켓링크',
            'timeText': f['timeText'],
            'desc': f['desc'],
            'url': X + '2127269369432707529',
            'dates': f['dates'],
            'dateStart': f['dates'][0],
            'dateEnd': f['dates'][-1],
        })
    events[idx:idx + 1] = new
    print('이벤트 분리:', ', '.join(f['id'] for f in FEATURING))

show['updatedAt'] = datetime.utcnow().strftime('%Y-%m-%dT%H:%M:%S.000Z')

with open(PATH, 'w', encoding='utf-8') as fh:
    json.dump(data, fh, ensure_ascii=False, indent=2)
    fh.write('\n')
print('저장 완료 · 회차', len(show['performances']), '건 · 이벤트', len(events), '건')
