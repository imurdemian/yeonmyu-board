# -*- coding: utf-8 -*-
"""2027-01-02 23:00 대행 공계 확인 반영 (v4 · 60차)

- X(잔여 50계정 · 기준 2027-01-02 19:05:40 KST @parkcompany1 2139302094675059170 이후):
  · 공식 @nangman_b20 2027-01-02 22:00:02 게시 〈브로큰 넘버스〉 "스페셜 굿즈 증정 이벤트 위크"
    상세 공지(status/2139345975961604189 · 이미지 판독) → 기존 ev-bn-goods-week(1/5~1/10 · "세부 내용 추후 공지")
    갱신: 스페셜 굿즈 = 핸드타월 · 유료 티켓 수령 시 매표소에서 함께 수령
  · 나머지 게시물(하트비트 막공 페어컷 공개 · Junsu_PALMTREE RT 2건)은 비이벤트 제외
- IG 전용 순환 offset 25~49(25편 · 종료 11편 제외 · 진행·예정 14편):
  NOL 상품 상세 공지·할인정보·castingInfo 이미지(2027-01 신규 게시 이미지 0) + casting-schedule/schedules API 대조
  → 신규·변경 0건 (미세스 다웃파이어·미안해 아빠 캐스팅 API 1월 구간 카탈로그와 일치 · 기존 완다 미반영 건 유지)
기존 데이터(actorPhotos · seatMapImages · excludedPerformances · note · 기존 events/performances) 보존.
"""
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'catalog', 'shows.json')
d = json.load(open(P, encoding='utf-8'))
by = {s['slug']: s for s in d['shows']}
UPD = '2027-01-02T14:35:00.000Z'
log = []

# ─────────────────────────────────────────────────────────────
# 1) 〈브로큰 넘버스〉 — 공식 X @nangman_b20 2027-01-02 22:00:02 (status/2139345975961604189)
#    "스페셜 굿즈 증정 이벤트 위크" 상세 공지(이미지 HbBj-szbgAAMEil 판독)
#    1/5(화)~1/10(일) · 스페셜 굿즈 — 핸드타월 · 유료 티켓 수령 시 매표소에서 함께 수령
# ─────────────────────────────────────────────────────────────
s = by['k-pf303594']
assert '브로큰 넘버스' in s['title']
ev = next(e for e in s['events'] if e['id'] == 'ev-bn-goods-week')
assert ev['dates'] == ['2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08', '2027-01-09', '2027-01-10'], ev['dates']
assert ev['claimable'] is True
ev['title'] = '스페셜 굿즈 증정 이벤트 위크 — 핸드타월'
ev['timeText'] = '1/5(화)~1/10(일)'
ev['desc'] = (
    '이 기간에만 받을 수 있는 스페셜 굿즈 증정 이벤트 · '
    '스페셜 굿즈: 핸드타월(BROKEN NUMBERS 자수) · '
    '진행 기간 1/5(화)~1/10(일) · '
    '유료 티켓 수령 시 매표소에서 함께 수령 · '
    '공식 X @nangman_b20 2027-01-02 22:00 게시 상세 공지 이미지 판독'
)
ev['url'] = 'https://x.com/nangman_b20/status/2139345975961604189'
ev['sourceUrl'] = 'https://x.com/nangman_b20/status/2139345975961604189'
s['updatedAt'] = UPD
log.append('브로큰 넘버스 ev-bn-goods-week 갱신 — 스페셜 굿즈 핸드타월 상세(1/5~1/10 · 매표소 수령)')

json.dump(d, open(P, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
open(P, 'a', encoding='utf-8').write('\n')
print('\n'.join(log))
print('shows', len(d['shows']),
      'perf', sum(len(x.get('performances') or []) for x in d['shows']),
      'events', sum(len(x.get('events') or []) for x in d['shows']))
