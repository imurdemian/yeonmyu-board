# -*- coding: utf-8 -*-
"""2027-01-02 19:00 정기 확인 반영 (v4 · 52차)

- X: 공식 @parkcompany1 2027-01-02 18:00:05 〈리턴 투 햄릿〉 마지막 티켓 오픈 출연일정 안내
  → 이미지 2장 판독 2/11~3/7 27회차 캐스팅 반영 + 1/29? no — 햄릿: ev-ham-lastopen.scheduleUrl ·
    ev-ham-curtainweek 3차(2/23~2/28) 확장 · 막공 배지 3/6 18:00·3/7 14:00 이동 · schedule 신설
- IG 순환 offset 0~24:
  · 〈늘근도둑이야기〉 NOL 22001159 할인정보 이미지(2026-12-31 17:29 게시) 새해맞이 할인 → ev-neuk-newyear-sale 신규
  · 〈2호선 세입자〉 NOL 26008423 공지 이미지(2026-12-31 11:09 게시) 1월 후기 이벤트 → ev-l2-review-jan 신규
  · 〈겨울왕국〉 NOL 26007416 casting-schedule API 2/2~3/1 34회차 신규 + 1/29 2회차 캐스팅 정정
기존 데이터(actorPhotos · seatMapImages · excludedPerformances · note · 기존 events/performances) 보존.
"""
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'catalog', 'shows.json')
d = json.load(open(P, encoding='utf-8'))
by = {s['slug']: s for s in d['shows']}
UPD = '2027-01-02T10:40:00.000Z'
log = []

# ─────────────────────────────────────────────────────────────
# 1) 〈리턴 투 햄릿〉 — 공식 X @parkcompany1 2027-01-02 18:00:05 (status/2139285590440825337)
#    마지막 티켓 오픈 출연일정표 이미지 2장(HbAT6mJbgAA9BGc / HbAT6mMbsAAgbVZ)
#    배역 순서 [민, 재영, 진우, 여일, 이연, 지욱, 도식, 소희] · 2/11~3/7 27회차
#    NOL 26016530 schedules API 64회차(1/5~3/7) = 이미지와 전 회차 일치
# ─────────────────────────────────────────────────────────────
HAM = {
    '2027-02-11': [('19:30', ['윤현민', '최정헌', '이철민', '소유진', '이연희', '김한결', '오문강', '윤가이'])],
    '2027-02-12': [('19:30', ['신성민', '이동하', '정웅인', '김경화', '이연희', '홍승균', '안두호', '박희정'])],
    '2027-02-13': [('14:00', ['윤현민', '이동하', '이철민', '소유진', '권슬아', '홍승균', '오문강', '윤가이']),
                   ('18:00', ['윤현민', '이동하', '이철민', '소유진', '권슬아', '홍승균', '오문강', '윤가이'])],
    '2027-02-14': [('14:00', ['신성민', '최정헌', '정웅인', '김경화', '권슬아', '홍승균', '안두호', '박희정']),
                   ('18:00', ['신성민', '최정헌', '정웅인', '김경화', '권슬아', '홍승균', '안두호', '박희정'])],
    '2027-02-16': [('19:30', ['윤현민', '이동하', '이철민', '소유진', '권슬아', '김한결', '오문강', '박희정'])],
    '2027-02-17': [('16:00', ['신성민', '이동하', '정웅인', '김경화', '권슬아', '김한결', '안두호', '박희정'])],
    '2027-02-18': [('19:30', ['윤현민', '최정헌', '이철민', '소유진', '이연희', '김한결', '오문강', '박희정'])],
    '2027-02-19': [('19:30', ['윤현민', '이동하', '이철민', '김경화', '이연희', '김한결', '오문강', '윤가이'])],
    '2027-02-20': [('14:00', ['신성민', '최정헌', '정웅인', '김경화', '이연희', '홍승균', '안두호', '윤가이']),
                   ('18:00', ['신성민', '최정헌', '정웅인', '김경화', '이연희', '홍승균', '안두호', '윤가이'])],
    '2027-02-21': [('14:00', ['윤현민', '이동하', '이철민', '소유진', '권슬아', '김한결', '오문강', '박희정'])],
    '2027-02-23': [('19:30', ['윤현민', '최정헌', '이철민', '김경화', '이연희', '김한결', '오문강', '윤가이'])],
    '2027-02-24': [('16:00', ['윤현민', '이동하', '정웅인', '소유진', '이연희', '김한결', '안두호', '윤가이'])],
    '2027-02-25': [('19:30', ['신성민', '최정헌', '이철민', '김경화', '권슬아', '홍승균', '오문강', '박희정'])],
    '2027-02-26': [('19:30', ['신성민', '이동하', '이철민', '김경화', '권슬아', '홍승균', '안두호', '박희정'])],
    '2027-02-27': [('14:00', ['윤현민', '최정헌', '정웅인', '소유진', '이연희', '김한결', '오문강', '윤가이']),
                   ('18:00', ['윤현민', '최정헌', '정웅인', '소유진', '이연희', '김한결', '오문강', '윤가이'])],
    '2027-02-28': [('14:00', ['신성민', '이동하', '이철민', '김경화', '권슬아', '홍승균', '안두호', '박희정'])],
    '2027-03-02': [('19:30', ['신성민', '이동하', '정웅인', '김경화', '권슬아', '김한결', '안두호', '윤가이'])],
    '2027-03-03': [('16:00', ['윤현민', '최정헌', '이철민', '김경화', '이연희', '홍승균', '안두호', '박희정'])],
    '2027-03-04': [('19:30', ['신성민', '최정헌', '이철민', '소유진', '권슬아', '김한결', '오문강', '윤가이'])],
    '2027-03-05': [('19:30', ['윤현민', '이동하', '이철민', '김경화', '권슬아', '김한결', '오문강', '윤가이'])],
    '2027-03-06': [('14:00', ['신성민', '최정헌', '정웅인', '소유진', '이연희', '홍승균', '안두호', '박희정']),
                   ('18:00', ['신성민', '이동하', '정웅인', '소유진', '이연희', '홍승균', '안두호', '박희정'])],
    '2027-03-07': [('14:00', ['윤현민', '최정헌', '이철민', '김경화', '권슬아', '김한결', '오문강', '윤가이'])],
}
HAM_BADGE = {('2027-03-06', '18:00'): '막공', ('2027-03-07', '14:00'): '막공'}

s = by['k-pf306600']
assert s['title'] == '리턴 투 햄릿'
roles = s['roles']
cr = s['castRoles']
assert roles == ['민', '재영', '진우', '여일', '이연', '지욱', '도식', '소희'], roles
existing = s['performances']
have = {(p['date'], p['time']) for p in existing}
assert len(existing) == 37, len(existing)
new = []
for dte in sorted(HAM):
    for t, cast in HAM[dte]:
        assert len(cast) == len(roles), (dte, t)
        for name, role in zip(cast, roles):
            assert name in cr[role], (dte, t, name, role)
        assert (dte, t) not in have, (dte, t)
        row = {'date': dte, 'time': t, 'cast': cast}
        if (dte, t) in HAM_BADGE:
            row['badge'] = HAM_BADGE[(dte, t)]
        new.append(row)
assert len(new) == 27, len(new)
# 기존 2/9 14:00 막공 배지 해제(3/7 14:00 막공 확정)
for p in existing:
    if p['date'] == '2027-02-09' and p['time'] == '14:00' and p.get('badge') == '막공':
        del p['badge']
        break
else:
    raise AssertionError('2/9 막공 배지 없음')
s['performances'] = sorted(existing + new, key=lambda p: (p['date'], p['time']))
assert len(s['performances']) == 64

# schedule 신설
s['schedule'] = {
    'published': '2027.01.05 ~ 2027.03.07',
    'note': (
        '2027-01-02 19:00 정기 확인: 공식 X @parkcompany1 마지막 티켓 오픈 출연일정 안내(18:00:05 · 이미지 2장) 판독 — '
        '2/11(목)~3/7(일) 27회차 캐스팅 신규 반영(기존 1/5~2/9 37회차 + 27회차 = 64회차) · '
        '배역 순서 [민, 재영, 진우, 여일, 이연, 지욱, 도식, 소희] · 8역 16인 기존 castRoles와 전 회차 일치 · '
        'NOL 26016530 schedules API 64회차(1/5~3/7) = 이미지 전 회차 일치 · 월 공연 없음 · '
        '이미지 막공 표시: 3/6(토) 18:00 · 3/7(일) 14:00 (기존 2/9 막공 표시는 3/7 막공 확정에 따라 해제) · '
        '이미지 세로 띠 CURTAIN CALL WEEK 표시: 2/23(화)~2/28(일) 7회차(3차) · '
        '빈 캐스팅 0/64'
    ),
    'sourceLabel': '공식 X @parkcompany1 마지막 티켓 오픈 출연일정표 (2027-01-02) · NOL 26016530',
    'sourceUrl': 'https://x.com/parkcompany1/status/2139285590440825337',
}
s['updatedAt'] = UPD
log.append(f"리턴 투 햄릿 +27회차 → {len(s['performances'])}회차 · 막공 3/6 18:00·3/7 14:00 · schedule 신설")

# ev-ham-lastopen — scheduleUrl 추가 + desc 보강
lastopen = next(e for e in s['events'] if e['id'] == 'ev-ham-lastopen')
assert 'scheduleUrl' not in lastopen
lastopen['scheduleUrl'] = 'https://x.com/parkcompany1/status/2139285590440825337'
lastopen['desc'] = lastopen['desc'] + (
    ' · 2027-01-02 18:00 출연일정(2/11~3/7 27회차) 별도 게시물(출연일정표 이미지 2장) 공개 → scheduleUrl · '
    '2/11~3/7 27회차 캐스팅 반영 · 막공 3/6 18:00·3/7 14:00'
)
# ev-ham-curtainweek — 3차 2/23~2/28 확장
ccw = next(e for e in s['events'] if e['id'] == 'ev-ham-curtainweek')
assert ccw['dateEnd'] == '2027-02-09'
ccw['title'] = 'CURTAIN CALL WEEK — 1차 1/12~1/17 · 2차 2/2~2/9 · 3차 2/23~2/28'
ccw['timeText'] = '1차 1/12(화)~1/17(일) 7회차 · 2차 2/2(화)~2/9(화) 9회차 · 3차 2/23(화)~2/28(일) 7회차'
for x in ('2027-02-23', '2027-02-24', '2027-02-25', '2027-02-26', '2027-02-27', '2027-02-28'):
    assert x not in ccw['dates']
    ccw['dates'].append(x)
ccw['dates'] = sorted(ccw['dates'])
ccw['dateEnd'] = '2027-02-28'
ccw['desc'] = ccw['desc'] + (
    ' · 3차 회차: 2/23 19:30 · 2/24 16:00 · 2/25 19:30 · 2/26 19:30 · 2/27 14:00·18:00 · 2/28 14:00'
    ' (2027-01-02 마지막 티켓 오픈 출연일정표 이미지의 CURTAIN CALL WEEK 띠 표시 판독 — 3차 공지 원문은 미확인)'
)
log.append('리턴 투 햄릿 ev-ham-lastopen.scheduleUrl · ev-ham-curtainweek 3차(2/23~2/28 7회차) 확장')

# ─────────────────────────────────────────────────────────────
# 2) 〈늘근도둑이야기〉 — NOL 22001159 할인정보 이미지 2026123117295295.jpg (게시 2026-12-31 17:29)
#    "새해맞이 할인" 평일 15,000원 / 주말·공휴일 18,000원 · 예매 1/1~1/10 · 적용 1/1~1/17
# ─────────────────────────────────────────────────────────────
s = by['k-pf186819']
assert s['title'] == '늘근도둑이야기' or '늘근도둑이야기' in s['title']
assert not any(e['id'] == 'ev-neuk-newyear-sale' for e in s['events'])
apply_dates = sorted({p['date'] for p in s['performances']
                      if '2027-01-01' <= p['date'] <= '2027-01-17'})
assert apply_dates[0] == '2027-01-01' and apply_dates[-1] == '2027-01-17', apply_dates
s['events'].append({
    'id': 'ev-neuk-newyear-sale',
    'title': '새해맞이 특가 — 평일 15,000원 · 주말·공휴일 18,000원 (1/1~1/10 예매)',
    'place': 'NOL 22001159',
    'timeText': '예매 1/1(금)~1/10(일) · 적용 회차 1/1(금)~1/17(일)',
    'desc': (
        '새해맞이 할인 · 평일 15,000원 / 주말·공휴일 18,000원 · '
        '예매 기간 1/1(금)~1/10(일) · 적용 회차 1/1(금)~1/17(일) · '
        '모바일·웹 예매 시 구매 가능(1인 4매까지 적용) · 토요일 3시 공연 제외 · '
        'NOL 22001159 할인정보 이미지(게시 2026-12-31 17:29) 판독'
    ),
    'url': 'https://nol.yanolja.com/ticket/products/22001159',
    'sourceUrl': 'https://nol.yanolja.com/ticket/products/22001159',
    'dates': apply_dates,
    'dateStart': apply_dates[0],
    'dateEnd': apply_dates[-1],
    'claimable': False,
})
s['updatedAt'] = UPD
log.append(f"늘근도둑이야기 ev-neuk-newyear-sale 신규 · {apply_dates[0]}~{apply_dates[-1]} ({len(apply_dates)}일)")

# ─────────────────────────────────────────────────────────────
# 3) 〈2호선 세입자〉 — NOL 26008423 공지 이미지 2026123111090961.jpg (게시 2026-12-31 11:09)
#    Yumeal 유밀 × 2호선세입자 후기 이벤트 · 1/1~1/31 · 3명 · 발표 2027-02-03
# ─────────────────────────────────────────────────────────────
s = by['k-pf293705']
assert '2호선' in s['title']
assert not any(e['id'] == 'ev-l2-review-jan' for e in s['events'])
jan_days = ['2027-01-%02d' % i for i in range(1, 32)]
s['events'].append({
    'id': 'ev-l2-review-jan',
    'title': '1월 후기 이벤트 — 유밀(Yumeal) 콜라보 득템 (두유 그래놀라 쉐이크·유룡칩, 3명 추첨)',
    'place': '온라인',
    'timeText': '1/1(금)~1/31(일) · 당첨자 발표 2027-02-03(수)',
    'desc': (
        '2호선세입자 × 유밀(Yumeal) 콜라보 후기 이벤트 · '
        '상품: 유밀 두유 그래놀라 쉐이크 & 유룡칩(곤약현미칩) · '
        '기간 1/1(금)~1/31(일) · 당첨 인원 3명 · 당첨자 발표 2027-02-03(수) · '
        '본 이벤트는 사전 공지 없이 변경될 수 있음 · NOL 26008423 공지 이미지(게시 2026-12-31 11:09) 판독'
    ),
    'url': 'https://nol.yanolja.com/ticket/products/26008423',
    'sourceUrl': 'https://nol.yanolja.com/ticket/products/26008423',
    'dates': jan_days,
    'dateStart': '2027-01-01',
    'dateEnd': '2027-01-31',
    'claimable': False,
})
s['schedule']['note'] = s['schedule']['note'] + (
    ' · 2027-01-02 IG 순환 누락분 보충: NOL 26008423 공지 이미지(2026-12-31 11:09 게시) '
    '유밀(Yumeal) 콜라보 1월 후기 이벤트(1/1~1/31 · 3명 · 발표 2027-02-03) → ev-l2-review-jan 신규'
    ' (12월 후기 이벤트 ev-l2-review는 그대로 유지)'
)
s['updatedAt'] = UPD
log.append('2호선 세입자 ev-l2-review-jan 신규 (1/1~1/31 후기 이벤트)')

# ─────────────────────────────────────────────────────────────
# 4) 〈겨울왕국〉 — NOL 26007416 casting-schedule API 73회차(1/1~3/1)
#    2/2~3/1 34회차 신규 반영 · 1/29 14:30·19:30 2회차 정정(차윤해 / 황건하)
# ─────────────────────────────────────────────────────────────
s = by['k-pf292160']
assert s['title'] == '겨울왕국'
api = json.load(open('/workspace/scratch/x-check-0102-1900/nol_casting.json', encoding='utf-8'))['26007416']['content']
rows = {}
for x in api:
    k = (x['playDate'], x['playTime'])
    cast = [m['manName'] for m in x['castingList']]
    assert len(cast) == 6, (k, cast)
    rows[k] = cast
roles = s['roles']
cr = s['castRoles']
for k, cast in rows.items():
    for name, role in zip(cast, roles):
        assert name in cr[role], (k, name, role)

existing = s['performances']
have = {(p['date'], p['time']): p for p in existing}
# 1/29 2회차 정정
fixed = 0
for k in (('2027-01-29', '14:30'), ('2027-01-29', '19:30')):
    p = have[k]
    if p['cast'] != rows[k]:
        p['cast'] = rows[k]
        fixed += 1
assert fixed == 2, fixed
new = []
for (dte, t), cast in sorted(rows.items()):
    if dte >= '2027-02-01':
        assert (dte, t) not in have, (dte, t)
        new.append({'date': dte, 'time': t, 'cast': cast})
assert len(new) == 34, len(new)
s['performances'] = sorted(existing + new, key=lambda p: (p['date'], p['time']))
assert len(s['performances']) == 94
s['schedule']['published'] = '2026.12.15 ~ 2027.03.01'
s['schedule']['note'] = s['schedule']['note'] + (
    ' · 2027-01-02 IG 순환 확인: NOL 26007416 casting-schedule API가 73회차(1/1~3/1)까지 제공 → '
    '2/2~3/1 34회차(2/2(화) 19:30 시작 · 3/1(월) 15:00 막회차 · 2/10·2/15·2/22 공연 없음) '
    '캐스팅 신규 반영(60→94회차) · 6역 기존 castRoles와 전 회차 일치 · '
    '1/29(금) 14:30·19:30 2회차 정정 — NOL API·뮤지컬 모아보기·너겟·리티켓 모두 크리스토프 차윤해 · 한스 황건하로 일치'
    '(카탈로그 종전 값 신재범·김원빈 → API 기준 정정 · 별도 변경 공지 없음 · 1/2(토) 크리스토프 차윤해→신재범 공지와 별개) · '
    '빈 캐스팅 0/94'
)
s['updatedAt'] = UPD
log.append('겨울왕국 +34회차(2/2~3/1) → 94회차 · 1/29 2회차 정정 · schedule.published 2027.03.01')

json.dump(d, open(P, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
open(P, 'a', encoding='utf-8').write('\n')
print('\n'.join(log))
print('shows', len(d['shows']),
      'perf', sum(len(x.get('performances') or []) for x in d['shows']),
      'events', sum(len(x.get('events') or []) for x in d['shows']))
