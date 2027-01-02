# -*- coding: utf-8 -*-
"""2027-01-02 13:00 정기 확인 반영 (v4 · 49차)
- 공식 X 〈설강화〉 하이터치회 이벤트 상세 안내 → ev-sgh-hightouch 갱신
- 공식 X 〈렛미플라이〉 Good-bye MD 할인(LED 키캡키링 3종) → ev-lmf-md-sale 신규
- NOL 상품 공지(2027-01-02 게시) 설앤수컴퍼니 인스타 스토리 후기 이벤트(4개 공연) →
  〈오마이갓〉 ev-omg-story · 〈핫식스〉 ev-hot-story · 〈너의 목소리가 들려〉 ev-vox-instastory 갱신
  + 〈더 벙커〉 ev-bunker-instastory 신규
"""
import json
import os
from datetime import date, timedelta

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'catalog/shows.json')
d = json.load(open(P, encoding='utf-8'))
by = {s['slug']: s for s in d['shows']}
UPD = '2027-01-02T04:30:00.000Z'


def daterange(a, b):
    x = date.fromisoformat(a)
    y = date.fromisoformat(b)
    out = []
    while x <= y:
        out.append(x.isoformat())
        x += timedelta(days=1)
    return out


# ---------------- 1. 설강화 (k-pf304882) 하이터치회 상세 공지 → ev-sgh-hightouch 갱신 ----------------
s = by['k-pf304882']
ev = next(e for e in s['events'] if e['id'] == 'ev-sgh-hightouch')
ev['desc'] = (
    '연장 이벤트 캘린더(01/04~01/10) — 하이터치회 진행 (공식 X @pj_deboun 12/29 13:02 게시 연장 이벤트 캘린더 이미지 판독) · '
    '2027-01-02 12:00 하이터치회 이벤트 안내 이미지 판독 — 진행 기간 1/4(월)~1/8(금) · '
    '공연 종료 후 로비에서 당일 캐스트 배우들의 하이터치 배웅회가 진행됨 · '
    '참여를 희망하는 관객은 안내에 따라 객석에서 잠시 대기 후 객석 2층 → 객석 1층 순으로 순차 퇴장 · '
    '원활한 진행을 위해 사진·영상 촬영 및 배우에게 직접 편지·선물 전달 불가 · '
    '극장 로비·장소가 협소하므로 안전을 위해 현장 스태프 안내에 협조 · '
    '해당 이벤트 기간(1/4~1/8) 동안 공연 종료 후에는 적립 및 MD 부스 미운영 '
    '(적립 부스 운영 시간: 공연 시작 1시간 전 ~ 20분 전만 운영) · '
    '이벤트는 사정에 따라 변경될 수 있음'
)
ev['url'] = 'https://x.com/pj_deboun/status/2139194984297595086'
ev['sourceUrl'] = 'https://x.com/pj_deboun/status/2139194984297595086'
s['updatedAt'] = UPD
print('설강화 ev-sgh-hightouch 갱신 — desc·url(2027-01-02 12:00 공지) · dates/times 유지')

# ---------------- 2. 렛미플라이 (k-pf299346) Good-bye MD 할인 → ev-lmf-md-sale 신규 ----------------
s = by['k-pf299346']
assert not any(e['id'] == 'ev-lmf-md-sale' for e in s['events'])
s['events'].append({
    'id': 'ev-lmf-md-sale',
    'title': 'Good-bye MD 할인 — LED 키캡키링 3종 (2개 15,000원 · 3개 18,000원)',
    'place': '두산아트센터 연강홀 MD부스',
    'timeText': '1/2(토)부터 · 공연 종료(1/3)까지 · MD부스 공연 시작 1시간 전~10분 전 / 공연 종료 후 10분간',
    'desc': (
        'Good-bye 렛미플라이 MD 특별 할인 — LED 키캡키링 3종(컵케이크·라디오·달) · '
        '1개 구매 12,000원 · 2개 구매 24,000→15,000원 · 3개 구매 36,000→18,000원 · '
        '3종 중 원하는 상품 자유롭게 선택 가능(동일 상품 중복 가능) · '
        '1/2(토)부터 MD부스에서 할인 구매 가능 · 카드 결제만 가능(현금 결제 불가) · '
        '할인 종료일 미표기(막공 1/3 기준으로 기재) · '
        '공식 X @letmefly_m 2027-01-02 11:18 게시 이미지 판독'
    ),
    'url': 'https://x.com/letmefly_m/status/2139184530145874176',
    'sourceUrl': 'https://x.com/letmefly_m/status/2139184530145874176',
    'dates': ['2027-01-02', '2027-01-03'],
    'dateStart': '2027-01-02',
    'dateEnd': '2027-01-03',
    'claimable': False,
})
s['updatedAt'] = UPD
print('렛미플라이 ev-lmf-md-sale 신규 — Good-bye MD 할인(LED 키캡키링 3종 · 1/2~1/3)')

# ---------------- 3~6. 설앤수컴퍼니 인스타 스토리 후기 이벤트 (NOL 2027-01-02 게시) ----------------
STORY_NEW = (
    '2027-01-02 재게시 공지 이미지 판독 — 설앤수컴퍼니 4개 공연(연극 오마이갓·핫식스·너의 목소리가 들려·더 벙커) 증정 행사 · '
    '① 공연 인증사진 촬영 후 ② 설앤수컴퍼니 인스타그램 팔로우 ③ 계정 태그해서 스토리 업로드 → '
    '추첨을 통해 올리브영 5만원 기프티콘 증정 · 당첨자 발표 매월 15일'
)

# 3. 오마이갓 (k-pf216355) ev-omg-story
s = by['k-pf216355']
ev = next(e for e in s['events'] if e['id'] == 'ev-omg-story')
ev['timeText'] = '매월 15일 발표 · 게시 2027-01-02'
ev['desc'] = ev['desc'] + ' · ' + STORY_NEW + ' · NOL 23004562 공지 이미지(2027010211551279, 게시 2027-01-02 11:55)'
ev['dates'] = daterange('2026-12-15', '2027-01-31')
ev['dateEnd'] = '2027-01-31'
s['updatedAt'] = UPD
print('오마이갓 ev-omg-story 갱신 — 4개 공연 확대 · dates 2026-12-15~2027-01-31')

# 4. 핫식스 (k-pf215020) ev-hot-story
s = by['k-pf215020']
ev = next(e for e in s['events'] if e['id'] == 'ev-hot-story')
ev['timeText'] = '매월 15일 발표 · 게시 2027-01-02'
ev['desc'] = ev['desc'] + ' · ' + STORY_NEW + ' · NOL 23003616 공지 이미지(2027010211520990, 게시 2027-01-02 11:52)'
ev['dates'] = daterange('2026-12-15', '2027-01-31')
ev['dateEnd'] = '2027-01-31'
s['updatedAt'] = UPD
print('핫식스 ev-hot-story 갱신 — 4개 공연 확대 · dates 2026-12-15~2027-01-31')

# 5. 너의 목소리가 들려 (k-pf214941) ev-vox-instastory
s = by['k-pf214941']
ev = next(e for e in s['events'] if e['id'] == 'ev-vox-instastory')
ev['timeText'] = '매월 15일 발표 (기간 미표기) · 게시 2027-01-02'
ev['desc'] = ev['desc'] + ' · ' + STORY_NEW + ' · NOL 23016780 공지 이미지(2027010211510933, 게시 2027-01-02 11:51)'
assert ev['dateEnd'] == '2027-01-31'
s['updatedAt'] = UPD
print('너의 목소리가 들려 ev-vox-instastory 갱신 — 4개 공연 확대 · dates 유지(2027-01-31)')

# 6. 더 벙커 (k-pf302413) ev-bunker-instastory 신규
s = by['k-pf302413']
assert not any(e['id'] == 'ev-bunker-instastory' for e in s['events'])
s['events'].append({
    'id': 'ev-bunker-instastory',
    'title': '인스타 스토리 후기 이벤트 — 공연 인증 스토리 업로드, 올리브영 기프티콘 5만원',
    'place': '인스타그램 @seolnsucom',
    'timeText': '매월 15일 발표 · 게시 2027-01-02',
    'desc': (
        '설앤수컴퍼니 4개 공연(오마이갓·핫식스·너의 목소리가 들려·더 벙커) · '
        '① 공연 인증사진 촬영 후 ② 설앤수컴퍼니 인스타그램 팔로우 ③ 계정 태그해서 스토리 업로드 → '
        '추첨을 통해 올리브영 5만원 기프티콘 증정 · 당첨자 발표 매월 15일 · '
        '종료일 미표기(공연 기간 1/31 기준으로 기재) · '
        'NOL 26013947 공지 이미지(2027010211530893, 게시 2027-01-02 11:53) 판독'
    ),
    'url': 'https://nol.yanolja.com/ticket/products/26013947',
    'sourceUrl': 'https://nol.yanolja.com/ticket/products/26013947',
    'dates': daterange('2027-01-02', '2027-01-31'),
    'dateStart': '2027-01-02',
    'dateEnd': '2027-01-31',
    'claimable': False,
})
s['updatedAt'] = UPD
print('더 벙커 ev-bunker-instastory 신규 — 인스타 스토리 후기 이벤트(1/2~1/31)')

json.dump(d, open(P, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
open(P, 'a', encoding='utf-8').write('\n')
print('saved catalog/shows.json')
