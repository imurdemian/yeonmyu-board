#!/usr/bin/env python3
"""v4 · 42차 — 2027-01-01 16:00 KST 정기 공계 확인 + IG 전용 순환 offset 50~74

- 공식 X 연결 54계정 + 준공식 5계정(@nhn_ticketlink · @culture9uide · @MJ_Starfish ·
  @showplay_act · @kwaksunyoung511) + 예매처 @_Timeticket = 60계정
  · 2027-01-01 12:24:26 KST(03:24:26 UTC) 이후 게시물 확인 · xsearch 2패스(pass1 0회전/5계정 ·
    pass2 30회전/5계정 · since 2026-12-31) + 0건 29계정 무필터 재확인 + 전관 키워드 4종
    → 합집합 기준 이후 7건: 갱신 1건(〈하트셉수트〉 팝업 운영 방식 변경) · 신규 1건(〈사춘기〉
    재관람 폴라로이드 소진 안내) · 나머지 5건 제외(김준수 음원 · 시카고 EBS 방송 · 워더링하이츠
    커플 스토리 필름 2건)
- IG 전용 순환 offset 50~74(25편 · 인스타그램 로그인 없음): 종료·종연 9편 제외 · 진행·예정 16편
  NOL 상품 상세 공지 이미지·castingInfo·casting-schedule API(15편) + 공개 web_search 대조
  1) 〈썸데이〉 1/14(목) 19:30 김연수 역 도은하 → 조재경 (공지 이미지 12/31 00:50 · ev-someday-cast0114 · 회차 1건 수정)
  2) 〈썸데이〉 12/28(월) 19:30 썸데이 역 김가현 → 엄대 (NOL casting API 현재값 · 지난 회차 1건 정정)
  3) 〈썸데이〉 2월 NOL 티켓오픈 1/5(화) 09:00 → ev-someday-open-feb + 2월 34회차 캐스팅 반영(2/2~2/28)
  4) 〈오백에 삼십〉 1월 공지(12/31 16:32) → 1월 관람후기·현장선물·포토타임 3건 신규(ev-ob-*-jan)
  5) 〈오페라의 유령〉 40주년 스페셜 세리머니 → ev-ph-ceremony (12/25 공지 · 12/31 19:30 · 1/1 14:00·19:00)
  6) 〈오페라의 유령〉 베라 한남점 시즌 한정 콜라보 메뉴 → ev-ph-vera-collab (12/31 17:03 공지)

사용: python3 scripts/apply-v4-42.py
"""
import io
import json
import os
import subprocess
import sys
from datetime import date, timedelta

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'catalog', 'shows.json')
INDEX = os.path.join(ROOT, 'index.html')
GUIDE = os.path.join(ROOT, 'guide.html')
SW = os.path.join(ROOT, 'sw.js')
APP = os.path.join(ROOT, 'js', 'app.js')
STAMP = '2027-01-01T08:45:00.000Z'

HS_ID = 'show_cat_k-pf306851'
SCH_ID = 'show_cat_sachungi'
SM_ID = 'show_cat_k-pf236674'
OB_ID = 'show_cat_k-pf235344'
PH_ID = 'show_cat_k-pf302842'

X_HS_POPUP = 'https://x.com/gleam__company/status/2138866005514620952'
X_SCH_MANIA = 'https://x.com/welcomefunny_/status/2138867550348022120'
NOL_SM = 'https://nol.yanolja.com/ticket/products/24007874'
NOL_OB = 'https://nol.yanolja.com/ticket/products/24001916'
NOL_PH = 'https://nol.yanolja.com/ticket/products/26013995'


def daterange(a, b):
    d0 = date.fromisoformat(a)
    d1 = date.fromisoformat(b)
    out = []
    while d0 <= d1:
        out.append(d0.isoformat())
        d0 += timedelta(days=1)
    return out


# ── 1) 공식 X — 〈하트셉수트〉 팝업 운영 방식 변경 (기존 ev-hs-popup 갱신) ──
HS_POPUP_ADD = (
    ' · 1/1(금) 14:12 운영 방식 변경 안내 — 럭키드로우 응모를 위한 음료 구매 시 1인당 최대 2잔 주문 가능 · '
    '장제전 벽돌 카드는 음료 픽업대 옆 테이블에 비치되어 있으며 자유롭게 작성·부착 가능 '
    '(공식 X @gleam__company 2027-01-01 14:12 · 2138866005514620952 · 동일 내용 2건 게시)'
)

# ── 2) 공식 X — 〈사춘기〉 재관람 혜택(마니아 카드 5회 개인 폴라로이드) 소진 안내 ──
SCH_MANIA = {
    'id': 'ev-sch-mania-0101',
    'title': '마니아 카드 5회 개인 폴라로이드 — 이승준 배우 폴라로이드 소진 안내',
    'place': 'MD 부스',
    'timeText': '2027-01-01(금) 공지 · 재입고 시 SNS 안내',
    'desc': '재관람카드(마니아 카드) 5회 관람 혜택 — 개인 폴라로이드 1매 · '
            '2027-01-01 공지 — ‘이승준 배우 개인 폴라로이드’ 소진 · '
            '안내 공지 이후부터는 폴라로이드 교환권으로 증정 예정 · 추후 재입고 시 SNS를 통해 안내 예정 · '
            '수령 시 참고 (공식 X @welcomefunny_ 2027-01-01 14:18 · 2138867550348022120)',
    'url': X_SCH_MANIA,
    'sourceUrl': X_SCH_MANIA,
    'dates': ['2027-01-01'],
    'dateStart': '2027-01-01',
    'dateEnd': '2027-01-01',
    'claimable': True,
}

# ── 3) IG 순환 — 〈썸데이〉 캐스팅 변경 + 2월 티켓오픈 ──
SM_CAST0114 = {
    'id': 'ev-someday-cast0114',
    'title': '캐스팅 변경 — 1/14(목) 19:30 김연수 역 (도은하→조재경)',
    'place': '무하아트센터',
    'timeText': '1/14(목) 19:30',
    'desc': '캐스팅 스케줄 변경 — 1/14(목) 19:30 김연수 役 도은하 → 조재경 · '
            '갑작스러운 캐스팅 변경으로 예매 및 관람에 불편을 드려 죄송합니다 · '
            'NOL 24007874 상품 공지(castingInfo) 이미지(게시 2026-12-31) 판독 · '
            'NOL casting-schedule API 현재값과 일치',
    'url': NOL_SM,
    'sourceUrl': NOL_SM,
    'dates': ['2027-01-14'],
    'dateStart': '2027-01-14',
    'dateEnd': '2027-01-14',
    'times': ['19:30'],
    'session': 'evening',
    'claimable': False,
}

SM_OPEN_FEB = {
    'id': 'ev-someday-open-feb',
    'title': '2월 티켓오픈 (2/2~2/28)',
    'place': 'NOL 티켓',
    'timeText': '오픈 2027-01-05(화) 09:00 · NOL',
    'desc': '2월 썸데이 예매 NOL 티켓 오픈 안내 · 오픈 2027-01-05(화) 09:00 · '
            '오픈 회차 2027-02-02(화)~02-28(일) · 예매처 NOL 24007874 · '
            '2월 휴관 2/1(월)·2/10(수)·2/15(월)·2/22(월) · '
            '2/8(월)·2/9(화) 14:00·16:20 2회차 · '
            '시즌 8 막공 특이회차 2/27(토)·2/28(일) 14:00·17:00 · '
            'NOL 24007874 공지 이미지(게시 2026-12-23) 판독 · '
            '2월 34회차 캐스팅은 NOL casting-schedule API에서 반영',
    'url': NOL_SM,
    'sourceUrl': NOL_SM,
    'openUrl': NOL_SM,
    'dates': ['2027-01-05'],
    'dateStart': '2027-01-05',
    'dateEnd': '2027-01-05',
    'claimable': False,
}

# ── 4) IG 순환 — 〈오백에 삼십〉 1월 공지 (12/31 16:32 게시) ──
OB_JAN_DATES = daterange('2027-01-01', '2027-01-31')

OB_REVIEW_JAN = {
    'id': 'ev-ob-review-jan',
    'title': '1월 관람후기 EVENT — 추첨 공연 초대권·홀리쉐포에센스 증정',
    'place': 'NOL 24001916',
    'timeText': '1/1 ~ 1/31 · 발표 2027-02-02',
    'desc': '1월 관람후기 EVENT · 공연 후기 작성 후 추첨을 통해 공연 초대권 또는 홀리쉐포에센스 증정 · '
            '기간 2027년 1월 1일(금)~1월 31일(일) · 당첨자 발표 2027년 2월 2일(화) · '
            'NOL 24001916 공지 이미지(게시 2026-12-31) 판독',
    'url': NOL_OB,
    'sourceUrl': NOL_OB,
    'dates': OB_JAN_DATES,
    'dateStart': '2027-01-01',
    'dateEnd': '2027-01-31',
    'claimable': False,
}

OB_GIFT_JAN = {
    'id': 'ev-ob-gift-jan',
    'title': '1월 현장선물 EVENT — 매 공연 오프닝 추첨, 피부보습 수딩젤·건강검진권',
    'place': 'JTN 아트홀 3관',
    'timeText': '1/1 ~ 1/31 · 매 공연 오프닝',
    'desc': '1월 현장선물 EVENT · 매 공연 오프닝 시 추첨 · 1월 공연 전 회차 관람객 중 랜덤 추첨 · '
            '피부보습 수딩젤(30ml) 또는 건강검진권(13가지 항목 검진) 증정 · '
            '기간 2027년 1월 1일(금)~1월 31일(일) · NOL 24001916 공지 이미지(게시 2026-12-31) 판독',
    'url': NOL_OB,
    'sourceUrl': NOL_OB,
    'dates': OB_JAN_DATES,
    'dateStart': '2027-01-01',
    'dateEnd': '2027-01-31',
    'claimable': False,
}

OB_PHOTO_JAN = {
    'id': 'ev-ob-photo-jan',
    'title': '1월 포토타임 — 공연 종료 후 배우들과 사진 촬영',
    'place': 'JTN 아트홀 3관 4층',
    'timeText': '1/1 ~ 1/31 · 매 회차 공연 종료 후',
    'desc': '공연이 끝난 뒤 배우들과 함께 사진 촬영으로 추억 남기기 · 날짜: 매 회차 공연 종료 후 · '
            '장소: JTN 아트홀 3관 4층 · NOL 24001916 공지 이미지(게시 2026-12-31) 판독',
    'url': NOL_OB,
    'sourceUrl': NOL_OB,
    'dates': OB_JAN_DATES,
    'dateStart': '2027-01-01',
    'dateEnd': '2027-01-31',
    'claimable': False,
}

# ── 5) IG 순환 — 〈오페라의 유령〉 40주년 스페셜 세리머니 + 베라 한남점 콜라보 ──
PH_CEREMONY = {
    'id': 'ev-ph-ceremony',
    'title': '40주년 스페셜 세리머니 — 커튼콜 후 전 배우 단체 사진 촬영',
    'place': '블루스퀘어 우리은행홀',
    'timeText': '12/31(목) 19:30 · 1/1(금) 14:00·19:00',
    'desc': '오페라의 유령 40주년 스페셜 세리머니 · 해당 공연 12/31(목) 19:30 · 1/1(금) 14:00·19:00 · '
            '각 공연 커튼콜 종료 후 해당 회차의 전 배우와 함께 단체 사진 촬영이 진행됩니다 · '
            '안내에 따라 휴대폰 플래시를 켜주세요 · '
            '세리머니는 공식 기념 촬영으로 진행되며 객석 내 커튼콜을 포함한 사전 협의되지 않은 촬영은 불가 · '
            'NOL 26013995 공지 이미지(게시 2026-12-25) 판독',
    'url': NOL_PH,
    'sourceUrl': NOL_PH,
    'dates': ['2026-12-31', '2027-01-01'],
    'dateStart': '2026-12-31',
    'dateEnd': '2027-01-01',
    'times': ['14:00', '19:00', '19:30'],
    'claimable': False,
}

PH_VERA = {
    'id': 'ev-ph-vera-collab',
    'title': '시즌 한정 콜라보레이션 메뉴 — 베라 한남점 티켓 소지 혜택',
    'place': '베라 한남점 (서울 용산구 이태원로 272 3층)',
    'timeText': '시즌 한정 (공연 기간 12/22~2/28)',
    'desc': '오페라의 유령 40주년 스페셜 시즌 × VERA 시즌 한정 콜라보레이션 메뉴 출시 · '
            '<오페라의 유령> 티켓 소지 시 — 예약 고객 6만원 이상 식사 시 미니 모짜렐라&토마토 샐러드 증정 · '
            '워크인 고객 메인 식사 시 젤라또 증정 · 베라 한남점 서울 용산구 이태원로 272 3층 · '
            'NOL 26013995 공지 이미지(게시 2026-12-31) 판독',
    'url': NOL_PH,
    'sourceUrl': NOL_PH,
    'dates': daterange('2026-12-31', '2027-02-28'),
    'dateStart': '2026-12-31',
    'dateEnd': '2027-02-28',
    'claimable': False,
}

CHANGELOG = (
    '   v4 · 42차 수정 — 🎭 2027-01-01 16시 공계 정기 확인(01-01 12:24 KST 이후 · 60계정 · xsearch 2패스) + '
    'IG 전용 순환 offset 50~74: 신규 이벤트 8건·갱신 1건·회차 +34·캐스팅 2회차 수정 — '
    '〈하트셉수트〉 팝업 운영 방식 변경(ev-hs-popup 갱신 · 럭키드로우 음료 1인 최대 2잔 · 벽돌 카드 픽업대 옆 비치) · '
    '〈사춘기〉 마니아 카드 5회 개인 폴라로이드 소진 안내(ev-sch-mania-0101 · 이승준 배우 소진 → 교환권 증정) · '
    '〈썸데이〉 1/14 19:30 김연수 도은하→조재경(ev-someday-cast0114 · 회차 수정) · 12/28 19:30 썸데이 김가현→엄대(NOL API) · '
    '〈썸데이〉 2월 티켓오픈 1/5 09:00(ev-someday-open-feb) + 2월 34회차 캐스팅(2/2~2/28 · 시즌8 막공 2/27~28) · '
    '〈오백에 삼십〉 1월 관람후기·현장선물·포토타임(ev-ob-review-jan·ev-ob-gift-jan·ev-ob-photo-jan) · '
    '〈오페라의 유령〉 40주년 스페셜 세리머니(ev-ph-ceremony · 12/31 19:30·1/1 14:00·19:00) · '
    '베라 한남점 시즌 한정 콜라보 메뉴(ev-ph-vera-collab) · sw ymv4-v42\n'
)


def read(path):
    with io.open(path, encoding='utf-8') as fh:
        return fh.read()


def write(path, text):
    with io.open(path, 'w', encoding='utf-8', newline='') as fh:
        fh.write(text)


def main():
    with open(P, encoding='utf-8') as fh:
        data = json.load(fh)
    shows = {s['id']: s for s in data['shows']}

    before_events = sum(len(s.get('events', [])) for s in data['shows'])
    before_claim = sum(1 for s in data['shows'] for e in s.get('events', []) if 'claimable' in e)
    before_perf = sum(len(s.get('performances', [])) for s in data['shows'])
    if before_events != 3784 or before_perf != 22634:
        raise AssertionError((before_events, before_perf))

    all_ids = {e['id'] for s in data['shows'] for e in s.get('events', [])}
    new_events = [SCH_MANIA, SM_CAST0114, SM_OPEN_FEB, OB_REVIEW_JAN, OB_GIFT_JAN,
                  OB_PHOTO_JAN, PH_CEREMONY, PH_VERA]
    for ev in new_events:
        assert ev['id'] not in all_ids, ev['id']
        all_ids.add(ev['id'])

    # ── 1) 〈하트셉수트〉 ev-hs-popup 갱신 ──
    hs = shows[HS_ID]
    assert hs['title'] == '하트셉수트', hs['title']
    popup = [e for e in hs['events'] if e['id'] == 'ev-hs-popup'][0]
    assert '운영 방식 변경' not in popup['desc']
    popup['desc'] = popup['desc'] + HS_POPUP_ADD
    popup['url'] = X_HS_POPUP
    popup['sourceUrl'] = X_HS_POPUP
    sch = hs.get('schedule') or {}
    sch['note'] = (sch.get('note') or '') + \
        ' · 1/1(금) 14:12 팝업 운영 방식 변경 공지(공식 X @gleam__company 2138866005514620952) — 럭키드로우 응모 음료 구매 1인당 최대 2잔 · 장제전 벽돌 카드 픽업대 옆 테이블 비치·자유 작성·부착'
    hs['schedule'] = sch
    hs['updatedAt'] = STAMP

    # ── 2) 〈사춘기〉 재관람 폴라로이드 소진 안내 ──
    schungi = shows[SCH_ID]
    assert schungi['title'] == '사춘기', schungi['title']
    schungi['events'].append(SCH_MANIA)
    sch = schungi.get('schedule') or {}
    sch['note'] = (sch.get('note') or '') + \
        ' · 1/1(금) 14:18 재관람 혜택 소진 공지(공식 X @welcomefunny_ 2138867550348022120) — ‘이승준 배우 개인 폴라로이드’ 소진 · 폴라로이드 교환권으로 증정 예정 · 재입고 시 SNS 안내'
    schungi['schedule'] = sch
    schungi['updatedAt'] = STAMP

    # ── 3) 〈썸데이〉 캐스팅 변경 · 2월 티켓오픈 · 2월 34회차 ──
    sm = shows[SM_ID]
    assert sm['title'] == '썸데이', sm['title']
    assert '조재경' in sm['castRoles']['김연수'] and '엄대' in sm['castRoles']['썸데이']
    hit14 = hit28 = 0
    for p in sm['performances']:
        if p['date'] == '2027-01-14' and p['time'] == '19:30':
            assert p['cast'][2] == '도은하', p['cast']
            p['cast'][2] = '조재경'
            hit14 += 1
        if p['date'] == '2026-12-28' and p['time'] == '19:30':
            assert p['cast'][4] == '김가현', p['cast']
            p['cast'][4] = '엄대'
            hit28 += 1
    assert hit14 == 1 and hit28 == 1, (hit14, hit28)

    with open('/workspace/scratch/x-check-0101-1600/nol_casting.json', encoding='utf-8') as fh:
        feb_rounds = json.load(fh)['24007874']['content']
    feb = [x for x in feb_rounds if x['playDate'] >= '2027-02-01']
    assert len(feb) == 34, len(feb)
    existing_keys = {(p['date'], p['time']) for p in sm['performances']}
    added = 0
    for x in feb:
        dt, tm = x['playDate'], x['playTime'][:5]
        assert (dt, tm) not in existing_keys, (dt, tm)
        roles = [y['characterName'].strip() for y in x['castingList']]
        names = [y['manName'].strip() for y in x['castingList']]
        assert roles == ['유지해', '김이암', '김연수', '우연희', '썸데이'], roles
        for r, n in zip(roles, names):
            assert n in sm['castRoles'][r], (r, n)
        p = {'date': dt, 'time': tm, 'cast': names}
        if dt in ('2027-02-27', '2027-02-28'):
            p['note'] = '시즌 8 막공'
        sm['performances'].append(p)
        existing_keys.add((dt, tm))
        added += 1
    assert added == 34, added
    sm['performances'].sort(key=lambda p: (p['date'], p['time']))
    sm['events'].append(SM_CAST0114)
    sm['events'].append(SM_OPEN_FEB)
    sch = sm.get('schedule') or {}
    sch['published'] = '2026.12.15 ~ 2027.02.28'
    sch['note'] = (sch.get('note') or '') + \
        ' · 2027-01-01 확인: NOL 24007874 castingInfo 이미지(게시 2026-12-31) — 1/14(목) 19:30 김연수 役 도은하→조재경(casting API 일치) · ' \
        '12/28(월) 19:30 썸데이 役 김가현→엄대(NOL casting-schedule API 현재값 · 별도 공지 이미지 없음) · ' \
        '12/23 2월 NOL 티켓오픈 공지(1/5(화) 09:00 오픈 · 2/2~2/28) → 2월 34회차 캐스팅 반영(NOL casting-schedule API · ' \
        '2월 휴관 2/1·2/10·2/15·2/22 · 2/27~28 시즌 8 막공 · 2/8~9 14:00·16:20) · ' \
        '카탈로그 periodEnd 는 KOPIS 기준 2027-01-31 유지(NOL 판매기간 2027-02-28)'
    sm['schedule'] = sch
    sm['updatedAt'] = STAMP

    # ── 4) 〈오백에 삼십〉 1월 관람후기·현장선물·포토타임 ──
    ob = shows[OB_ID]
    assert ob['title'] == '오백에 삼십', ob['title']
    ob['events'].append(OB_REVIEW_JAN)
    ob['events'].append(OB_GIFT_JAN)
    ob['events'].append(OB_PHOTO_JAN)
    sch = ob.get('schedule') or {}
    sch['note'] = (sch.get('note') or '') + \
        ' · 2027-01-01 확인: NOL 24001916 1월 공지 이미지(게시 2026-12-31) — 1월 관람후기 EVENT(1/1~1/31 · 발표 2/2) · ' \
        '1월 현장선물 EVENT(매 공연 오프닝 추첨 · 1월 전 회차 관람객) · 포토타임(JTN아트홀 3관 4층 · 매 회차 종료 후) 반영 · ' \
        '1월 할인정보(기본·SNS·직장인·학생·임주자석·제휴·복지·문화누리·문화의날)는 상시·대상 할인으로 제외'
    ob['schedule'] = sch
    ob['updatedAt'] = STAMP

    # ── 5) 〈오페라의 유령〉 세리머니 · 베라 콜라보 ──
    ph = shows[PH_ID]
    assert ph['title'].startswith('오페라의 유령'), ph['title']
    perf_keys = {(p['date'], p['time']): p for p in ph['performances']}
    for k in (('2026-12-31', '19:30'), ('2027-01-01', '14:00'), ('2027-01-01', '19:00')):
        assert k in perf_keys, k
    ph['events'].append(PH_CEREMONY)
    ph['events'].append(PH_VERA)
    sch = ph.get('schedule') or {}
    sch['note'] = (sch.get('note') or '') + \
        ' · 2027-01-01 확인: NOL 26013995 공지 이미지 — 40주년 스페셜 세리머니(12/31 19:30 · 1/1 14:00·19:00 · 커튼콜 후 전 배우 단체 사진 촬영) · ' \
        '베라 한남점 시즌 한정 콜라보레이션 메뉴(티켓 소지 시 예약 6만원 이상 샐러드·워크인 젤라또 증정)'
    ph['schedule'] = sch
    ph['updatedAt'] = STAMP

    after_events = sum(len(s.get('events', [])) for s in data['shows'])
    after_claim = sum(1 for s in data['shows'] for e in s.get('events', []) if 'claimable' in e)
    after_perf = sum(len(s.get('performances', [])) for s in data['shows'])
    assert after_events == before_events + 8, (before_events, after_events)
    assert after_claim == before_claim + 8, (before_claim, after_claim)
    assert after_perf == before_perf + 34, (before_perf, after_perf)

    data['updatedAt'] = STAMP
    with open(P, 'w', encoding='utf-8') as fh:
        json.dump(data, fh, ensure_ascii=False, indent=2)
        fh.write('\n')

    # ---------- notice-index 재생성 ----------
    r = subprocess.run([sys.executable, os.path.join(ROOT, 'scripts', 'build-notice-index.py')],
                       cwd=ROOT, capture_output=True, text=True)
    print(r.stdout.strip())
    if r.returncode != 0:
        print(r.stderr.strip())
        raise SystemExit(r.returncode)

    # ---------- 버전 v4 · 42차 ----------
    guide = read(GUIDE)
    old_foot = '<span class="ver">연뮤 정산판 v4 · 41차 수정</span>'
    assert guide.count(old_foot) == 1, guide.count(old_foot)
    guide = guide.replace(old_foot, '<span class="ver">연뮤 정산판 v4 · 42차 수정</span>')
    write(GUIDE, guide)

    index = read(INDEX)
    assert index.count('연뮤 정산판 v4 · 41차 수정') == 1, index.count('연뮤 정산판 v4 · 41차 수정')
    assert index.count('?v=ymv4-v41') == 2, index.count('?v=ymv4-v41')
    index = index.replace('연뮤 정산판 v4 · 41차 수정', '연뮤 정산판 v4 · 42차 수정').replace('?v=ymv4-v41', '?v=ymv4-v42')
    write(INDEX, index)

    app = read(APP)
    assert app.count('./settle-png.js?v=ymv4-v41') == 1, app.count('./settle-png.js?v=ymv4-v41')
    app = app.replace('./settle-png.js?v=ymv4-v41', './settle-png.js?v=ymv4-v42')
    write(APP, app)

    swf = read(SW)
    assert swf.count("const CACHE_VERSION = 'ymv4-v41';") == 1
    swf = swf.replace("const CACHE_VERSION = 'ymv4-v41';", "const CACHE_VERSION = 'ymv4-v42';")
    anchor = '   v4 · 41차 수정 — 🎭'
    assert swf.count(anchor) == 1, swf.count(anchor)
    swf = swf.replace(anchor, CHANGELOG + anchor, 1)
    write(SW, swf)

    print('v4 · 42차 반영 완료 — 신규 이벤트 8 · 갱신 1 · 회차 +34 · 캐스팅 2회차 수정')
    print(' events', before_events, '→', after_events, '| claimable 태그', before_claim, '→', after_claim,
          '| 회차', before_perf, '→', after_perf)


if __name__ == '__main__':
    main()
