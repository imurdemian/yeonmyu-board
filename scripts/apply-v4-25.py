#!/usr/bin/env python3
"""v4 · 25차 — 2026-12-31 10:00 KST 정기 공계 확인

- 공식 X 연결 공연중·공연예정 54계정 + 준공식 5계정(@nhn_ticketlink · @culture9uide ·
  @MJ_Starfish · @showplay_act · @kwaksunyoung511) = 59계정
  · 2026-12-30 19:16 KST(2026-12-30 10:16:02 UTC) 이후 게시물 확인 (23:00 회차 건너뜀 → 2회분)
  · xsearch 5패스(pass1 0회전/6계정 · pass2 4회전/5계정 · pass3 0건 34계정 · pass4 since 2026-12-31 ·
    pass5 3회전/6계정 · since 2026-12-30) + 0건 계정 31개 무필터 재확인(14개 개별) → 합집합 30건
  · api.fxtwitter.com status API로 후보 30건 원문·첨부 이미지 10장 판독
  · 전관 키워드(피처링 티켓오픈·그래이공·슈가데이·링크스페셜데이) 검색 → 신규 전관 공지 없음
- 반영 13건(신규 이벤트 13 · 회차 변동 0):
  1) 〈얼음나무 숲〉 2026-2027 타임세일 (공식 X @beautifulway21 12/31 10:00 · 2138439997564891323)
     → ev-ice-nytimesale (전석 40% · 판매 12/31 10:00~1/3 23:59 · 적용 12/31~1/17)
  2) 〈식스 더 뮤지컬〉 HELLO 2027 타임세일 (공식 X @Im_culture 12/31 10:00 · 2138440007421768113)
     → ev-six-hello2027 (전석 40% · 판매 12/31 10:00~1/4 23:59 · 적용 12/31~1/24 · 1인 4매)
  3) 〈인트라 무로스〉 HAPPY NEW YEAR TIME SALE (공식 X @mbz_company 12/31 10:00 · 2138440111197212974)
     → ev-intra-ny-timesale (전석 50% · 판매 12/31 10:00~각 회차 마감 · 적용 1/1~1/3 · 1인 2매)
  4) 〈두 번째 아이〉 웰컴 2027 타임세일 (공식 X @mbz_numerodeux 12/31 10:00 · 2138440009044955218)
     → ev-2nd-welcome2027 (일반석 50% · 예매 12/31 10:00~1/1 23:59 · 적용 1/1~1/17 · 1인 4매)
  5) 〈리턴 투 햄릿〉 마지막 티켓오픈 (공식 X @parkcompany1 12/31 10:00 · 2138440004925882717)
     → ev-ham-lastopen (오픈 1/5 11:00 · 오픈 회차 2/11~3/7 · NOL · openUrl)
  6) 〈리턴 투 햄릿〉 개막 기념 타임세일 (공식 X @parkcompany1 12/31 10:01 · 2138440249508340125)
     → ev-ham-opensale (R석 30% · S석 35% · 판매 12/31~1/6 · 적용 1/5~1/22 · 국립극장·NOL)
  7) 〈스위니토드〉 HAPPY NEW YEAR 2인 패키지 (공식 X @od_musical 12/31 10:06 · 2138441525394854291)
     → ev-sw-ny-package (전석 20% 2매 단위 · 12/31 10:00~ · 적용 1/13~1/31 14회차)
  8) 〈하트셉수트〉 EVENT CALENDAR (공식 X @gleam__company 12/30 22:10 · 2138261344805847264)
     → ev-hs-specialcc-0112(스페셜 커튼콜 1/12) · ev-hs-150th(150회 기념 무대인사+배웅회 1/13 16:00) ·
       ev-hs-specialcc-jan(스페셜한 스페셜 커튼콜 1/13 20:00·1/16~1/17) · ev-hs-crosscc(크로스 커튼콜
       1/19~1/20·1/26~1/27) · ev-hs-singalong-hard(싱어롱위크 [HARD VERSION] 1/20~1/24) ·
       ev-hs-polaroid(폴라로이드 증정 1/19~1/24·1/26~1/27 · claimable true)
- 제외(비이벤트·기준 제외): 〈풍월주〉 MD 안내 · 〈미드나잇: 액터뮤지션〉 오늘의 단체사진 ·
  티켓링크 YEAR-END-PARTY in 댕로(예매처 행사) · 〈닥터두리틀〉 아리랑TV 방영 · 〈하트비트〉 당일 공연
  현장 할인 · 〈언더 문보우〉 굿바이 2026 당일 할인 · 〈인트라 무로스〉 당일 공연 할인(12/31 8시) ·
  〈설강화〉 조명 관련 사과문 · 〈식스〉 포스터 · 〈오셀로와 이아고〉 컨셉 프로필 10건 ·
  〈스위니토드〉 광고 문구 · 〈나르치스와 골드문트〉 Happy 5th Year 당일 예매 할인(제외 기준)

사용: python3 scripts/apply-v4-25.py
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
STAMP = '2026-12-31T01:35:00.000Z'

ICE_ID = 'show_cat_k-pf305999'
SIX_ID = 'show_cat_k-pf302744'
INTRA_ID = 'show_cat_intra'
N2_ID = 'show_cat_k-pf305728'
HAM_ID = 'show_cat_k-pf306600'
SWEENEY_ID = 'show_cat_sweeney'
HS_ID = 'show_cat_k-pf306851'

X_ICE_NY = 'https://x.com/beautifulway21/status/2138439997564891323'
X_SIX_HELLO = 'https://x.com/Im_culture/status/2138440007421768113'
X_INTRA_NY = 'https://x.com/mbz_company/status/2138440111197212974'
X_N2_WELCOME = 'https://x.com/mbz_numerodeux/status/2138440009044955218'
X_HAM_LASTOPEN = 'https://x.com/parkcompany1/status/2138440004925882717'
X_HAM_OPENSALE = 'https://x.com/parkcompany1/status/2138440249508340125'
X_SW_NYPKG = 'https://x.com/od_musical/status/2138441525394854291'
X_HS_CAL = 'https://x.com/gleam__company/status/2138261344805847264'


def days(a, b):
    d0 = date.fromisoformat(a)
    d1 = date.fromisoformat(b)
    out = []
    cur = d0
    while cur <= d1:
        out.append(cur.isoformat())
        cur += timedelta(days=1)
    return out


def daterange(dates):
    return {'dates': dates, 'dateStart': dates[0], 'dateEnd': dates[-1]}


ICE_NYTIMESALE = {
    'id': 'ev-ice-nytimesale',
    'title': '2026-2027 타임세일 — 전석 40%',
    'place': '티켓링크·예스24티켓',
    'timeText': '판매 12/31(목) 10:00~1/3(일) 23:59 · 적용 12/31(목)~1/17(일) 전 회차',
    'desc': '2026-2027 타임세일 · 전석 40% · 진행기간 12/31(목) 10:00~1/3(일) 23:59 · 적용 회차 12/31(목)~1/17(일) 전 회차 · 예매처 티켓링크·예스24 · 권종 [종말의 전야에도 우리는 연주하리] 선택 후 예매 시 적용 (공식 X @beautifulway21 12/31 10:00 게시 이미지 판독)',
    'url': X_ICE_NY,
    'sourceUrl': X_ICE_NY,
    **daterange(days('2026-12-31', '2027-01-03')),
    'claimable': False,
}

SIX_HELLO2027 = {
    'id': 'ev-six-hello2027',
    'title': 'HELLO 2027 타임세일 — 전석 40%',
    'place': '예매처',
    'timeText': '판매 12/31(목) 10:00~1/4(월) 23:59 · 적용 12/31(목)~1/24(일)',
    'desc': 'HELLO 2027 타임세일 · 전석 40% · 예매 기간 12/31(목) 10:00~1/4(월) 23:59 · 적용 회차 12/31(목)~1/24(일) · 매수 제한 1인 4매 · 할인 중복 적용 불가 · 예매 시 ‘HELLO 2027 타임세일’ 권종 선택 (공식 X @Im_culture 12/31 10:00 게시 이미지 판독)',
    'url': X_SIX_HELLO,
    'sourceUrl': X_SIX_HELLO,
    **daterange(days('2026-12-31', '2027-01-04')),
    'claimable': False,
}

INTRA_NYTIMESALE = {
    'id': 'ev-intra-ny-timesale',
    'title': 'HAPPY NEW YEAR TIME SALE — 전석 50%',
    'place': '예스24티켓·NOL',
    'timeText': '판매 12/31(목) 10:00~각 회차 예매처 마감 시간까지 · 적용 1/1(금)~1/3(일)',
    'desc': 'HAPPY NEW YEAR TIME SALE · 전석 50% · 적용 회차 1/1(금)~1/3(일) 전 회차 · 판매 기간 12/31(목) 10:00~각 회차 예매처 마감 시간까지 · 매수 제한 1인 2매 · 예매처 예스24티켓·NOL · 온라인 예매 시 [좋습니다. 2027년, 시작해 볼까요.] 권종 선택 후 할인 적용(해당 권종명으로 발권) · 온라인 예매 시에만 가능, 현장 구매 불가 (공식 X @mbz_company 12/31 10:00 게시 이미지 판독 · 본문 게시문의 12/30(목)은 이미지 기준 12/31(목)로 확인)',
    'url': X_INTRA_NY,
    'sourceUrl': X_INTRA_NY,
    **daterange(days('2026-12-31', '2027-01-03')),
    'claimable': False,
}

N2_WELCOME2027 = {
    'id': 'ev-2nd-welcome2027',
    'title': '웰컴 2027 타임세일 — 일반석 50%',
    'place': '예매처(온라인)',
    'timeText': '예매 12/31(목) 10:00~1/1(금) 23:59 · 적용 1/1(금)~1/17(일)',
    'desc': '웰컴 2027 타임세일 · 일반석 50% · 예매 기간 12/31(목) 10:00~1/1(금) 23:59 · 적용 회차 1/1(금)~1/17(일) · 매수 제한 1인 4매 · 할인 중복 적용 불가 · 예매 시 ‘해피뉴이어 애아빠’ 권종 선택 · 온라인 예매 권종으로 현장 구매 불가 (공식 X @mbz_numerodeux 12/31 10:00 게시 이미지 판독)',
    'url': X_N2_WELCOME,
    'sourceUrl': X_N2_WELCOME,
    **daterange(days('2026-12-31', '2027-01-01')),
    'claimable': False,
}

HAM_LASTOPEN = {
    'id': 'ev-ham-lastopen',
    'title': '마지막 티켓오픈 (2/11~3/7)',
    'place': 'NOL 티켓',
    'timeText': '오픈 2027-01-05(화) 11:00 · 오픈 회차 2027-02-11(목)~03-07(일)',
    'desc': '마지막 티켓 오픈 — 오픈일시 2027-01-05(화) 오전 11시 · 오픈 회차 2027-02-11(목)~03-07(일) · 예매처 NOL · 국립극장에서는 현재 전 회차 예매 가능 · 마지막 조기예매 할인 20%(예매 1/5~1/17 · 적용 2/11~3/5 회차 · 1인 4매) 동시 안내 (공식 X @parkcompany1 12/31 10:00 게시 이미지 2장 판독)',
    'url': X_HAM_LASTOPEN,
    'sourceUrl': X_HAM_LASTOPEN,
    'openUrl': X_HAM_LASTOPEN,
    **daterange(['2027-01-05']),
    'claimable': False,
}

HAM_OPENSALE = {
    'id': 'ev-ham-opensale',
    'title': '개막 기념 타임세일 — R석 30% · S석 35%',
    'place': '국립극장·NOL',
    'timeText': '판매 12/31(목)~1/6(수) · 적용 1/5(화)~1/22(금)',
    'desc': '개막 기념 타임세일 · R석 30% · S석 35% · 1인 4매 · 예매처 국립극장, NOL · 예매 시 [개막기념 타임세일] 권종 선택 시 할인 적용 (공식 X @parkcompany1 12/31 10:01 게시 이미지 판독)',
    'url': X_HAM_OPENSALE,
    'sourceUrl': X_HAM_OPENSALE,
    **daterange(days('2026-12-31', '2027-01-06')),
    'claimable': False,
}

SW_NY_PACKAGE = {
    'id': 'ev-sw-ny-package',
    'title': 'HAPPY NEW YEAR 2인 패키지 — 전석 20%',
    'place': '티켓링크·NOL티켓',
    'timeText': '진행 12/31(목) 10:00~ · 적용 1/13(수)~1/31(일) 14회차',
    'desc': 'HAPPY NEW YEAR 2인 패키지 · 전석 20% 할인(2매 단위 예매 시) · 진행일시 12/31(목) 오전 10시~ · 예매처 티켓링크·NOL티켓 · 예매 시 ‘해피뉴이어 2인 패키지 할인’ 권종 선택 후 예매(2매 단위 예매 시) · 적용공연 14회차: 1/13(수) 19:30 · 1/14(목) 19:30 · 1/16(토) 14:00 · 1/16(토) 19:00 · 1/20(수) 14:30 · 1/21(목) 19:30 · 1/23(토) 14:00 · 1/24(일) 13:00 · 1/27(수) 14:30 · 1/27(수) 19:30 · 1/29(금) 19:30 · 1/30(토) 14:00 · 1/31(일) 13:00 · 1/31(일) 18:00 (공식 X @od_musical 12/31 10:06 게시 이미지 판독)',
    'url': X_SW_NYPKG,
    'sourceUrl': X_SW_NYPKG,
    **daterange(['2027-01-13', '2027-01-14', '2027-01-16', '2027-01-20', '2027-01-21', '2027-01-23',
                 '2027-01-24', '2027-01-27', '2027-01-29', '2027-01-30', '2027-01-31']),
    'claimable': False,
}

HS_CAL_NOTE = ('EVENT CALENDAR 표기 — 세부 내용은 글림컴퍼니 공식 SNS 별도 공지 예정 · '
               '이벤트는 배우 및 제작사 사정에 따라 사전 공지 없이 변경될 수 있음 '
               '(공식 X @gleam__company 12/30 22:10 게시 EVENT CALENDAR 이미지 판독)')

HS_SPECIALCC_0112 = {
    'id': 'ev-hs-specialcc-0112',
    'title': '스페셜 커튼콜 (1/12)',
    'place': '예스24아트원 2관',
    'timeText': '1/12(화) 20:00 회차',
    'desc': '스페셜 커튼콜 — 1/12(화) 20:00 회차 · ' + HS_CAL_NOTE,
    'url': X_HS_CAL,
    'sourceUrl': X_HS_CAL,
    **daterange(['2027-01-12']),
    'times': ['20:00'],
    'session': 'evening',
    'claimable': False,
}

HS_150TH = {
    'id': 'ev-hs-150th',
    'title': '150회 기념 무대인사+배웅회 (1/13 16:00)',
    'place': '예스24아트원 2관',
    'timeText': '1/13(수) 16:00 회차',
    'desc': '150회 기념 무대인사+배웅회 — 1/13(수) 16:00 회차 · ' + HS_CAL_NOTE,
    'url': X_HS_CAL,
    'sourceUrl': X_HS_CAL,
    **daterange(['2027-01-13']),
    'times': ['16:00'],
    'session': 'matinee',
    'claimable': False,
}

HS_SPECIALCC_JAN = {
    'id': 'ev-hs-specialcc-jan',
    'title': '스페셜한 스페셜 커튼콜 (1/13 20:00 · 1/16~1/17)',
    'place': '예스24아트원 2관',
    'timeText': '1/13(수) 20:00 회차 · 1/16(토)~1/17(일)',
    'desc': '스페셜한 스페셜 커튼콜 — 1/13(수) 20:00 회차 · 1/16(토)~1/17(일) · ' + HS_CAL_NOTE,
    'url': X_HS_CAL,
    'sourceUrl': X_HS_CAL,
    **daterange(['2027-01-13', '2027-01-16', '2027-01-17']),
    'claimable': False,
}

HS_CROSSCC = {
    'id': 'ev-hs-crosscc',
    'title': '크로스 커튼콜 (1/19~1/20 · 1/26~1/27)',
    'place': '예스24아트원 2관',
    'timeText': '1/19(화)~1/20(수) · 1/26(화)~1/27(수) 16:00 회차까지',
    'desc': '크로스 커튼콜 — 1/19(화)~1/20(수) · 1/26(화)~1/27(수) · 1/27(수) 16:00 회차까지 진행되며 1/27(수) 20:00 회차에는 진행되지 않음 · ' + HS_CAL_NOTE,
    'url': X_HS_CAL,
    'sourceUrl': X_HS_CAL,
    **daterange(['2027-01-19', '2027-01-20', '2027-01-26', '2027-01-27']),
    'claimable': False,
}

HS_SINGALONG_HARD = {
    'id': 'ev-hs-singalong-hard',
    'title': '싱어롱위크 [HARD VERSION] (1/20~1/24)',
    'place': '예스24아트원 2관',
    'timeText': '1/20(수)~1/24(일)',
    'desc': '싱어롱위크 [HARD VERSION] — 1/20(수)~1/24(일) · ' + HS_CAL_NOTE,
    'url': X_HS_CAL,
    'sourceUrl': X_HS_CAL,
    **daterange(days('2027-01-20', '2027-01-24')),
    'claimable': False,
}

HS_POLAROID = {
    'id': 'ev-hs-polaroid',
    'title': '폴라로이드 증정 (1/19~1/24 · 1/26~1/27)',
    'place': '예스24아트원 2관',
    'timeText': '1/19(화)~1/24(일) · 1/26(화)~1/27(수) 16:00 회차까지',
    'desc': '폴라로이드 증정 — 1/19(화)~1/24(일) · 1/26(화)~1/27(수) · 1/27(수) 16:00 회차까지 진행되며 1/27(수) 20:00 회차에는 진행되지 않음 · ' + HS_CAL_NOTE,
    'url': X_HS_CAL,
    'sourceUrl': X_HS_CAL,
    **daterange(['2027-01-19', '2027-01-20', '2027-01-21', '2027-01-22', '2027-01-23', '2027-01-24',
                 '2027-01-26', '2027-01-27']),
    'claimable': True,
}

CHANGELOG = (
    '   v4 · 25차 수정 — 🎭 2026-12-31 10시 공계 정기 확인(12/30 19:16 KST 이후 · 59계정 확인 · xsearch 5패스): 신규 이벤트 13건 — '
    '〈얼음나무 숲〉 2026-2027 타임세일 40%(ev-ice-nytimesale · 12/31 10:00~1/3 · 적용 12/31~1/17) · '
    '〈식스〉 HELLO 2027 타임세일 40%(ev-six-hello2027 · 12/31~1/4 · 적용 12/31~1/24) · '
    '〈인트라 무로스〉 HAPPY NEW YEAR TIME SALE 50%(ev-intra-ny-timesale · 12/31~각 회차 마감 · 적용 1/1~1/3) · '
    '〈두 번째 아이〉 웰컴 2027 타임세일 50%(ev-2nd-welcome2027 · 12/31~1/1 · 적용 1/1~1/17) · '
    '〈리턴 투 햄릿〉 마지막 티켓오픈 1/5 11:00(ev-ham-lastopen · 2/11~3/7 · NOL · openUrl) · 개막 기념 타임세일(ev-ham-opensale · R 30%·S 35% · 12/31~1/6 · 적용 1/5~1/22) · '
    '〈스위니토드〉 HAPPY NEW YEAR 2인 패키지 20%(ev-sw-ny-package · 적용 1/13~1/31 14회차) · '
    '〈하트셉수트〉 EVENT CALENDAR 6건(ev-hs-specialcc-0112 · ev-hs-150th 1/13 16:00 · ev-hs-specialcc-jan 1/13 20:00·1/16~17 · ev-hs-crosscc 1/19~20·1/26~27 · ev-hs-singalong-hard 1/20~24 · ev-hs-polaroid 1/19~24·1/26~27) · sw ymv4-v25\n'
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
    assert before_events == 5215, before_events
    assert before_perf == 22617, before_perf

    all_ids = {e['id'] for s in data['shows'] for e in s.get('events', [])}

    def add(show_id, title, evs):
        sh = shows[show_id]
        assert sh['title'] == title, (sh['title'], title)
        for ev in evs:
            assert ev['id'] not in all_ids, ev['id']
            assert not any(e.get('id') == ev['id'] for e in sh['events'])
            all_ids.add(ev['id'])
            sh['events'].append(ev)
        sh['updatedAt'] = STAMP

    add(ICE_ID, '얼음나무 숲', [ICE_NYTIMESALE])
    add(SIX_ID, '식스 더 뮤지컬 (SIX THE MUSICAL)', [SIX_HELLO2027])
    add(INTRA_ID, '인트라 무로스', [INTRA_NYTIMESALE])
    add(N2_ID, '두 번째 아이', [N2_WELCOME2027])
    add(HAM_ID, '리턴 투 햄릿', [HAM_LASTOPEN, HAM_OPENSALE])
    add(SWEENEY_ID, '스위니토드', [SW_NY_PACKAGE])
    add(HS_ID, '하트셉수트', [HS_SPECIALCC_0112, HS_150TH, HS_SPECIALCC_JAN, HS_CROSSCC,
                          HS_SINGALONG_HARD, HS_POLAROID])

    after_events = sum(len(s.get('events', [])) for s in data['shows'])
    after_claim = sum(1 for s in data['shows'] for e in s.get('events', []) if 'claimable' in e)
    after_perf = sum(len(s.get('performances', [])) for s in data['shows'])
    assert after_events == before_events + 13, (before_events, after_events)
    assert after_claim == before_claim + 13, (before_claim, after_claim)
    assert after_perf == before_perf, (before_perf, after_perf)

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

    # ---------- 버전 v4 · 25차 ----------
    guide = read(GUIDE)
    old_foot = '<span class="ver">연뮤 정산판 v4 · 24차 수정</span>'
    assert guide.count(old_foot) == 1, guide.count(old_foot)
    guide = guide.replace(old_foot, '<span class="ver">연뮤 정산판 v4 · 25차 수정</span>')
    write(GUIDE, guide)

    index = read(INDEX)
    assert index.count('연뮤 정산판 v4 · 24차 수정') == 1, index.count('연뮤 정산판 v4 · 24차 수정')
    assert index.count('?v=ymv4-v24') == 2, index.count('?v=ymv4-v24')
    index = index.replace('연뮤 정산판 v4 · 24차 수정', '연뮤 정산판 v4 · 25차 수정').replace('?v=ymv4-v24', '?v=ymv4-v25')
    write(INDEX, index)

    app = read(APP)
    assert app.count('./settle-png.js?v=ymv4-v24') == 1, app.count('./settle-png.js?v=ymv4-v24')
    app = app.replace('./settle-png.js?v=ymv4-v24', './settle-png.js?v=ymv4-v25')
    write(APP, app)

    swf = read(SW)
    assert swf.count("const CACHE_VERSION = 'ymv4-v24';") == 1
    swf = swf.replace("const CACHE_VERSION = 'ymv4-v24';", "const CACHE_VERSION = 'ymv4-v25';")
    anchor = '   v4 · 24차 수정 — 🎭'
    assert swf.count(anchor) == 1, swf.count(anchor)
    swf = swf.replace(anchor, CHANGELOG + anchor, 1)
    write(SW, swf)

    print('v4 · 25차 반영 완료 — 신규 이벤트 13 · 회차 변동 0')
    print(' events', before_events, '→', after_events, '| claimable 태그', before_claim, '→', after_claim,
          '| 회차', before_perf, '→', after_perf)


if __name__ == '__main__':
    main()
