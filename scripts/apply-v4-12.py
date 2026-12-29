#!/usr/bin/env python3
"""v4 · 12차 — 2026-12-29 16:00 KST 정기 공계 확인

- 공식 X 연결 공연중·공연예정 54계정 + 준공식 3계정(@MJ_Starfish · @showplay_act · @kwaksunyoung511) = 57계정
  · xsearch pass1(6계정 묶음 9배치 성공 → 배치 10에서 energy_exhausted 중단) 54계정 확인
  · 미확인 3계정 + 교차 확인 fxtwitter 프로필 타임라인(무료) — 37계정 응답(새 글 0) · 3계정 최신 글 12/28 이전(기준 이후 0)
  · 기준 시각 2026-12-29 13:15 KST(04:15 UTC) 이후 게시물 22건
- 반영 13건(신규 이벤트 13 · 갱신 0):
  1) 〈인간실격: 사양 편〉 @arthus_initium 12/29 13:45 「1월 이벤트 캘린더」+ 상세 이미지 4장(2137771844577218935)
     → ev-hs-bookmark-0105 (자수 책갈피 증정 1/5~1/10 · claimable true)
       ev-hs-photoletter-0112 (공연사진 엽서 증정 1/12~1/17 · claimable true)
       ev-hs-double-stamp-0112 (더블 적립 1/12~1/17 · claimable false)
       ev-hs-polaroid-0119 (폴라로이드 사진 증정 1/19~1/24 · claimable true)
  2) 〈미드나잇: 액터뮤지션 THE FINAL〉 @Midnight_M2017 12/29 14:00 「마지막 공연 무대 인사 안내」(2137775619085619652)
     → ev-mn-finalgreet (1/2 19:00 김보미 · 1/3 14:00 박선영·김소정 · 1/3 18:00 임강성·한재원·이상아)
  3) 〈두 번째 아이〉 @mbz_numerodeux 12/29 14:00 「4차 티켓 오픈 안내」(2137775621443039676)
     → ev-2nd-ticket-open4 (오픈 1/5 14:00 · 오픈 회차 2/3~2/21)
  4) 〈FATED〉 @Knowerscompany 12/29 14:30 「1월 이벤트 캘린더」+ 상세 이미지 3장(2137783170544321017)
     → ev-fat-specialcc-0105 (스페셜 커튼콜 위크 1/5~1/10 · 9회차 장면·캐스팅)
       ev-fat-hightouch-0112 (하이터치회 1/12~1/17 · 세부 추후 공지)
       ev-fat-curtainweek-0119 (커튼콜 위크 1/19~1/24)
       ev-fat-finalgreet-0123 (막공 무대 인사 1/23~1/24 · 4회차 참여 배우)
  5) 〈하트셉수트〉 @gleam__company 12/29 15:00 「굿바이 2026 타임세일」(2137790720341606493)
     → ev-hs-goodbye2026-sale (전석 50% · 예매 12/29 15:00~12/31 23:59 · 적용 12/29~1/10)
  6) 〈얼음나무 숲〉 @beautifulway21 12/29 16:00 「스페셜 커튼콜 #1」(2137805820897148975)
     → ev-ice-specialcc1 (1/5~1/10 · 9회차 장면·캐스팅)
  7) 〈포쉬〉 @doublek_ent 12/29 16:00 「앵콜 스페셜 장면 시연」(2137805828048531925)
     → ev-pos-scenedemo (1/5~1/10 · 1/14 · 8회차 장면·캐스팅 · 1/8 제외)
- 제외/비이벤트: @m_mahagonny 마지막 티켓 오픈 임박 재안내(기반영 ev-mah-lastopen) · @jd_theater 〈밤에 먹는 무화과〉 캐스트 공개 7건(기반영 castRoles 9역과 동일)
  · @NTCK_ 국립청년극단 단원 모집 · @drdolittle2026 퀴즈 · @nepcontents 〈범도〉 쇼케이스 지연입장 불가 안내(운영 안내)
  · @ntok_ 송년판소리 후기·송년음악회 홍보 2건 · @od_musical 스위니토드 인터뷰 · fxtwitter 교차 확인 중 노출된 @nhn_ticketlink 연말 럭키드로우(작품 무관 예매처 행사)

사용: python3 scripts/apply-v4-12.py
"""
import io
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'catalog', 'shows.json')
INDEX = os.path.join(ROOT, 'index.html')
GUIDE = os.path.join(ROOT, 'guide.html')
SW = os.path.join(ROOT, 'sw.js')
APP = os.path.join(ROOT, 'js', 'app.js')
STAMP = '2026-12-29T07:25:00.000Z'

X_HUMAN_CAL = 'https://x.com/arthus_initium/status/2137771844577218935'
X_MN_GREET = 'https://x.com/Midnight_M2017/status/2137775619085619652'
X_2ND_OPEN4 = 'https://x.com/mbz_numerodeux/status/2137775621443039676'
X_FAT_CAL = 'https://x.com/Knowerscompany/status/2137783170544321017'
X_HATSHEP_SALE = 'https://x.com/gleam__company/status/2137790720341606493'
X_ICE_CC1 = 'https://x.com/beautifulway21/status/2137805820897148975'
X_POSH_DEMO = 'https://x.com/doublek_ent/status/2137805828048531925'

HUMAN_ID = 'show_cat_k-pf304574'
MN_ID = 'show_cat_k-pf306377'
TWO_ID = 'show_cat_k-pf305728'
FAT_ID = 'show_cat_k-pf301565'
HATSHEP_ID = 'show_cat_k-pf306851'
ICE_ID = 'show_cat_k-pf305999'
POSH_ID = 'show_cat_k-pf302924'


def days(a, b):
    from datetime import date, timedelta
    d0 = date.fromisoformat(a)
    d1 = date.fromisoformat(b)
    out = []
    while d0 <= d1:
        out.append(d0.isoformat())
        d0 += timedelta(days=1)
    return out


HUMAN_EVENTS = [
    {
        'id': 'ev-hs-bookmark-0105',
        'title': '자수 책갈피 증정 (1/5~1/10)',
        'place': '예스24스테이지 3관 매표소',
        'timeText': '1/5(화)~1/10(일)',
        'desc': '1월 이벤트 캘린더 — YES24 자수 책갈피 증정 · 진행 기간 1/5(화)~1/10(일) · 해당 증정품은 예스24 티켓에서 구매하신 관객분들을 대상으로 증정 · 매표소에서 티켓 수령 시 유료 티켓 1매당 1개의 책갈피가 증정됩니다 (공식 X @arthus_initium 12/29 13:45 게시 1월 이벤트 캘린더·상세 이미지 판독)',
        'url': X_HUMAN_CAL,
        'sourceUrl': X_HUMAN_CAL,
        'dates': days('2027-01-05', '2027-01-10'),
        'dateStart': '2027-01-05',
        'dateEnd': '2027-01-10',
        'claimable': True,
    },
    {
        'id': 'ev-hs-photoletter-0112',
        'title': '공연사진 엽서 증정 (1/12~1/17)',
        'place': '예스24스테이지 3관 매표소',
        'timeText': '1/12(화)~1/17(일)',
        'desc': '1월 이벤트 캘린더 — 공연사진 엽서 증정 · 진행 기간 1/12(화)~1/17(일) · 유료 티켓 1매당 공연사진 엽서 1set(당일캐스트 3종)가 증정됩니다 · 매표소에서 티켓 수령 시 증정됩니다 (공식 X @arthus_initium 12/29 13:45 게시 1월 이벤트 캘린더·상세 이미지 판독)',
        'url': X_HUMAN_CAL,
        'sourceUrl': X_HUMAN_CAL,
        'dates': days('2027-01-12', '2027-01-17'),
        'dateStart': '2027-01-12',
        'dateEnd': '2027-01-17',
        'claimable': True,
    },
    {
        'id': 'ev-hs-double-stamp-0112',
        'title': '더블 적립 (1/12~1/17)',
        'place': '예스24스테이지 3관 MD부스',
        'timeText': '1/12(화)~1/17(일)',
        'desc': '1월 이벤트 캘린더 — 더블 적립 · 해당 기간에 한해 유료 티켓 1매당 도장 2개를 적립 · 더블 적립은 여러 개의 카드에 분할 적립 불가(단, 7번째 적립을 하는 경우 새로운 카드에 이어 적립) · 해당 회차 MD부스 운영시간 내에만 가능(MD부스 운영 시간: 공연 시작 1시간 전~10분 전 / 공연 종료 후 약 10분) (공식 X @arthus_initium 12/29 13:45 게시 1월 이벤트 캘린더·상세 이미지 판독)',
        'url': X_HUMAN_CAL,
        'sourceUrl': X_HUMAN_CAL,
        'dates': days('2027-01-12', '2027-01-17'),
        'dateStart': '2027-01-12',
        'dateEnd': '2027-01-17',
        'claimable': False,
    },
    {
        'id': 'ev-hs-polaroid-0119',
        'title': '폴라로이드 사진 증정 (1/19~1/24)',
        'place': '예스24스테이지 3관 MD부스',
        'timeText': '1/19(화)~1/24(일)',
        'desc': '1월 이벤트 캘린더 — 폴라로이드 사진 증정 · 해당 기간 동안 MD부스에서 유료 예매자 대상으로 폴라로이드 사진 1매가 증정됩니다 · 당일 회차 유료 티켓 1매당 1회 참여 가능하며 티켓 뒷면에 확인 표시 · 폴라로이드 사진은 당일 캐스트 중 랜덤으로 증정되며 배우 지정 및 교환 불가 · 해당 회차 MD부스 운영시간 내에만 수령 가능(MD부스 운영 시간: 공연 시작 1시간 전~10분 전 / 공연 종료 후 약 10분) (공식 X @arthus_initium 12/29 13:45 게시 1월 이벤트 캘린더·상세 이미지 판독)',
        'url': X_HUMAN_CAL,
        'sourceUrl': X_HUMAN_CAL,
        'dates': days('2027-01-19', '2027-01-24'),
        'dateStart': '2027-01-19',
        'dateEnd': '2027-01-24',
        'claimable': True,
    },
]

MN_FINALGREET = {
    'id': 'ev-mn-finalgreet',
    'title': '마지막 공연 무대 인사 (1/2~1/3)',
    'place': 'NOL 유니플렉스 3관',
    'timeText': '1/2(토) 19:00 · 1/3(일) 14:00·18:00 공연 종료 후',
    'desc': '마지막 공연 무대 인사 · 아래 회차 종료 후 각 배우의 마지막 공연 무대 인사가 진행됩니다 — 1/2(토) 19:00 김보미 / 1/3(일) 14:00 박선영·김소정 / 1/3(일) 18:00 임강성·한재원·이상아 · 무대 인사는 본 공연 커튼콜 종료 후 진행 · 무대 인사 진행 중에는 사진 및 영상 촬영이 제한되며, 촬영은 별도의 포토타임 시에만 허용 · 촬영을 위한 좌석 이동 및 삼각대 설치는 제한되며, 과도한 연사와 플래시 사용은 자제 · 중간 퇴장 시 재입장 불가 (공식 X @Midnight_M2017 12/29 14:00 게시 이미지 판독)',
    'url': X_MN_GREET,
    'sourceUrl': X_MN_GREET,
    'dates': ['2027-01-02', '2027-01-03'],
    'dateStart': '2027-01-02',
    'dateEnd': '2027-01-03',
    'times': ['14:00', '18:00', '19:00'],
    'claimable': False,
}

TWO_OPEN4 = {
    'id': 'ev-2nd-ticket-open4',
    'title': '4차 티켓오픈 (2/3~2/21)',
    'place': 'LG아트센터 서울·NOL·예스24티켓·티켓링크',
    'timeText': '오픈 1/5(화) 14:00 · 오픈 회차 2027-02-03(수)~02-21(일)',
    'desc': '4th TICKET OPEN — 오픈 일시 1/5(화) 14:00 · 오픈 회차 2027-02-03(수)~02-21(일) · 예매처 LG아트센터 서울·NOL·예스24티켓·티켓링크 · 4차 조기예매 할인 30%(예매 1/5(화) 14:00~1/11(일) 23:59 · 적용 2/10(수)~2/21(일)) · 프리뷰 할인 50%(2/3~2/8) · 마티네 30%(평일 16시 공연) · 재관람 30%(1인 1매) · 청년 30% · 엠비제트컴퍼니 20%(1인 2매) · 재관람카드 40%·50% 할인권 소지자 40%·50%(1인 1매) · 예술인 20% · 공연예술전문가 20% · 장애인 50% · 국가유공자 50% · 단체 20인 이상 · 2차 공연 2027.02.03~03.28(1차 12.08~1.31) · 공연시간 화·목·금 20:00 / 수 16:00·20:00 / 토 15:00·19:00 / 일·공휴일 14:00·18:00(월 공연 없음) · 무대석 77,000원 / 일반석 66,000원 / 발코니석 40,000원 · 14세 이상 · 러닝타임 110분(인터미션 없음 / 캐스트별 상이) · 4차 캐스팅 스케줄은 미공개 (공식 X @mbz_numerodeux 12/29 14:00 게시 이미지 5장 판독)',
    'url': X_2ND_OPEN4,
    'sourceUrl': X_2ND_OPEN4,
    'openUrl': X_2ND_OPEN4,
    'dates': ['2027-01-05'],
    'dateStart': '2027-01-05',
    'dateEnd': '2027-01-05',
    'claimable': False,
}

FAT_EVENTS = [
    {
        'id': 'ev-fat-specialcc-0105',
        'title': '스페셜 커튼콜 위크 (1/5~1/10)',
        'place': '링크아트센터드림 드림2관',
        'timeText': '1/5(화)~1/10(일) 9회차',
        'desc': '1월 이벤트 캘린더 — 스페셜 커튼콜 위크(1/5~1/10) · 회차별 장면·캐스팅: 1/5(화) 20:00 맹세해 신주협·김재한·신수빈 / 1/6(수) 16:00 파트로클로스의 죽음 반정모·조민호 / 1/6(수) 20:00 FATED 박규원·김재한·이동수 / 1/7(목) 20:00 FATED 박준형·조은성·신수빈 / 1/8(금) 20:00 예언을 칼로 베어내고 박규원 / 1/9(토) 15:00 너의 영원속에 나를 피워줘 박준형·김재한 / 1/9(토) 19:00 노래하라! 아킬레우스의 분노를 박규원·반정모·신수빈 / 1/10(일) 14:00 헥토르의 죽음 신주협·이동수 / 1/10(일) 18:00 노래하라! 아킬레우스의 분노를 신주협·김재한·조민호 · 본 공연 및 커튼콜 종료 후 무대 정리가 끝난 뒤 스페셜 커튼콜 무대가 이어집니다 · 본 공연 기존 커튼콜 촬영 불가, 스페셜 커튼콜만 촬영 가능 · 플래시 없는 사진 및 영상 촬영만 가능, 촬영을 위한 좌석 이동 및 삼각대 설치 불가 · 공연 종료 후 무대 정리 시간에만 퇴장 및 재입장 가능, 스페셜 커튼콜 시작 후 재입장 불가 (공식 X @Knowerscompany 12/29 14:30 게시 1월 이벤트 캘린더·상세 이미지 판독)',
        'url': X_FAT_CAL,
        'sourceUrl': X_FAT_CAL,
        'dates': days('2027-01-05', '2027-01-10'),
        'dateStart': '2027-01-05',
        'dateEnd': '2027-01-10',
        'claimable': False,
    },
    {
        'id': 'ev-fat-hightouch-0112',
        'title': '하이터치회 (1/12~1/17)',
        'place': '링크아트센터드림 드림2관',
        'timeText': '1/12(화)~1/17(일)',
        'desc': '1월 이벤트 캘린더 — 하이터치회(1/12~1/17) · 세부 내용은 추후 별도 공지 예정 · 이벤트는 사정에 따라 변경될 수 있음 (공식 X @Knowerscompany 12/29 14:30 게시 1월 이벤트 캘린더 이미지 판독)',
        'url': X_FAT_CAL,
        'sourceUrl': X_FAT_CAL,
        'dates': days('2027-01-12', '2027-01-17'),
        'dateStart': '2027-01-12',
        'dateEnd': '2027-01-17',
        'claimable': False,
    },
    {
        'id': 'ev-fat-curtainweek-0119',
        'title': '커튼콜 위크 (1/19~1/24)',
        'place': '링크아트센터드림 드림2관',
        'timeText': '1/19(화)~1/24(일)',
        'desc': '1월 이벤트 캘린더 — 커튼콜 위크(1/19~1/24) · 본 공연 종료 후, 커튼콜 중 플래시 없이 사진 및 영상 촬영이 가능합니다 · 타관객에게 방해가 될 수 있는 과도한 연속촬영은 자제 · 좌석 이동 및 삼각대 설치는 불가 · 중도 퇴장 시 재입장 불가 (공식 X @Knowerscompany 12/29 14:30 게시 1월 이벤트 캘린더·상세 이미지 판독)',
        'url': X_FAT_CAL,
        'sourceUrl': X_FAT_CAL,
        'dates': days('2027-01-19', '2027-01-24'),
        'dateStart': '2027-01-19',
        'dateEnd': '2027-01-24',
        'claimable': False,
    },
    {
        'id': 'ev-fat-finalgreet-0123',
        'title': '막공 무대 인사 (1/23~1/24)',
        'place': '링크아트센터드림 드림2관',
        'timeText': '1/23(토) 15:00·19:00 · 1/24(일) 14:00·18:00 공연 종료 후',
        'desc': '1월 이벤트 캘린더 — 막공 무대 인사(1/23~1/24) · 회차별 참여 배우: 1/23(토) 15:00 박준형 / 1/23(토) 19:00 박규원·김재한·조민호 / 1/24(일) 14:00 조은성·이동수 / 1/24(일) 18:00 신주협·반정모·신수빈 · 본 공연 종료 후 무대 인사 진행 · 무대 인사 시 플래시 없는 사진 및 영상 촬영 가능 · 타관객에게 방해가 될 수 있는 촬영은 자제 · 무대 인사 중 중도 퇴장 시 재입장 불가 (공식 X @Knowerscompany 12/29 14:30 게시 1월 이벤트 캘린더·상세 이미지 판독)',
        'url': X_FAT_CAL,
        'sourceUrl': X_FAT_CAL,
        'dates': ['2027-01-23', '2027-01-24'],
        'dateStart': '2027-01-23',
        'dateEnd': '2027-01-24',
        'times': ['14:00', '15:00', '18:00', '19:00'],
        'claimable': False,
    },
]

HATSHEP_SALE = {
    'id': 'ev-hs-goodbye2026-sale',
    'title': '굿바이 2026 타임세일 — 전석 50%',
    'place': '예스24티켓·티켓링크',
    'timeText': '예매 12/29(화) 15:00~12/31(목) 23:59 · 적용 12/29(화)~1/10(일)',
    'desc': '굿바이 2026 타임세일 · 전석 50% · 예매 기간 12/29(화) 15:00~12/31(목) 23:59 · 적용 회차 12/29(화)~1/10(일) · 매수 제한 1인 4매 · 예매처 예스24티켓·티켓링크 · 권종명 [준비는 끝났어 박차고 나가 더 멀리로] · 예매 시 [준비는 끝났어 박차고 나가 더 멀리로] 권종 선택 · 할인 중복 적용 불가 · 공연 당일 현장 구매 시에도 할인 적용 가능하며 동일한 권종명으로 발권 (공식 X @gleam__company 12/29 15:00 게시 이미지 판독)',
    'url': X_HATSHEP_SALE,
    'sourceUrl': X_HATSHEP_SALE,
    'dates': ['2026-12-29', '2026-12-30', '2026-12-31'],
    'dateStart': '2026-12-29',
    'dateEnd': '2026-12-31',
    'claimable': False,
}

ICE_CC1 = {
    'id': 'ev-ice-specialcc1',
    'title': '스페셜 커튼콜 #1 (1/5~1/10)',
    'place': '동덕여대공연예술센터 코튼홀',
    'timeText': '1/5(화)~1/10(일) 9회차',
    'desc': '스페셜 커튼콜 #1 · 1/5(화)~1/10(일) 공연 내 진행 · 회차별 장면·캐스팅: 1/5(화) 20:00 끝까지 듣고 있으게 김종구·박선영 / 1/6(수) 16:00 한 조각만 기세중·정민·장준우 / 1/6(수) 20:00 끝까지 듣고 있으게 홍승안·박정혁 / 1/7(목) 20:00 한 조각만 김종구·박정혁·장준우 / 1/8(금) 20:00 끝까지 듣고 있으게 기세중·정민 / 1/9(토) 15:00 한 조각만 홍승안·박선영·장준우 / 1/9(토) 19:00 단 하나의 청중 기세중·박정혁·장준환 / 1/10(일) 14:00 단 하나의 청중 김종구·정민·장준우 / 1/10(일) 18:00 단 하나의 청중 홍승안·박선영·장준환 · 기존 커튼콜 종료 후 잠시 무대를 정리한 뒤 스페셜 커튼콜 진행 · 촬영을 위한 좌석 이동 및 삼각대 설치 불가 · 과도한 연속 촬영과 플래시 사용 자제 · 중도 퇴장 시 재입장 불가 (공식 X @beautifulway21 12/29 16:00 게시 이미지 판독)',
    'url': X_ICE_CC1,
    'sourceUrl': X_ICE_CC1,
    'dates': days('2027-01-05', '2027-01-10'),
    'dateStart': '2027-01-05',
    'dateEnd': '2027-01-10',
    'claimable': False,
}

POSH_DEMO = {
    'id': 'ev-pos-scenedemo',
    'title': '앵콜 스페셜 장면 시연 (1/5~1/10 · 1/14)',
    'place': '더굿씨어터',
    'timeText': '1/5(화)~1/10(일) · 1/14(목) 8회차 (1/8 제외)',
    'desc': '앵콜 스페셜 장면 시연 · 본 공연 및 커튼콜 종료 후 무대 정리가 완료되면 장면 시연 이벤트 진행 · 회차별 시연 장면·캐스팅: 1/5(화) 20:00 3장 텐버드 로스트 김평조·박서후·김아론·김리현·강은빈·지병현·정지우·민호준·이튼·윤여백·홍순기 / 1/6(수) 20:00 3장 텐버드 로스트 김평조·차현성·박좌헌·김경록·김준식·장원혁·조성필·민호준·김우진·김이준·김한빈 / 1/7(목) 20:00 4장 독백 박서후·박좌헌·김리현·강은빈·지병현·정지우·루카스·이튼·윤여백·김한빈 / 1/9(토) 15:00 3장 시냥송 차현성·박좌헌·김경록·김준식·지병현·조성필·민호준·이튼·윤여백·홍순기 / 1/9(토) 19:00 5장 폭행 김평조·박서후·김아론·김경록·김준식·장원혁·정지우·루카스·김우진·김이준·김한빈 / 1/10(일) 14:00 5장 폭행 송희정·이소영·이정민·이상경·이재은·조영화·이사계·이채원·박지예·류한나·표바하 / 1/10(일) 18:00 5장 폭행 김평조·박서후·박좌헌·김리현·강은빈·장원혁·조성필·민호준·김우진·김이준·홍순기 / 1/14(목) 20:00 2장 국가 송희정·이소영·이정민·이상경·이재은·조영화·이사계·이채원·박지예·류한나·표바하 · 1/8(금) 공연은 스페셜 만찬회로 인해 장면 시연 미진행 · 작품 특성상 무대 정리에 약 5분 이상 소요될 수 있음 · 장면 시연 시 일부 무대 세트 및 소품은 본 공연과 상이할 수 있음 · 본 공연 및 기존 커튼콜 촬영 불가 · 중간 퇴장 시 장면 시연 이벤트 촬영을 위한 재입장 불가 · 촬영을 위한 좌석 이동 및 삼각대 설치, 플래시 사용 제한 · 주변 관객에게 방해가 되는 과도한 연사 촬영은 자제 (공식 X @doublek_ent 12/29 16:00 게시 이미지 판독)',
    'url': X_POSH_DEMO,
    'sourceUrl': X_POSH_DEMO,
    'dates': ['2027-01-05', '2027-01-06', '2027-01-07', '2027-01-09', '2027-01-10', '2027-01-14'],
    'dateStart': '2027-01-05',
    'dateEnd': '2027-01-14',
    'claimable': False,
}

CHANGELOG = (
    '   v4 · 12차 수정 — 🎭 2026-12-29 16시 공계 정기 확인: 신규 이벤트 13건 — '
    '〈인간실격: 사양 편〉 1월 이벤트 캘린더 — 자수 책갈피 증정 1/5~1/10(ev-hs-bookmark-0105 · claimable) · 공연사진 엽서 증정 1/12~1/17(ev-hs-photoletter-0112 · claimable) · 더블 적립 1/12~1/17(ev-hs-double-stamp-0112) · 폴라로이드 사진 증정 1/19~1/24(ev-hs-polaroid-0119 · claimable) · '
    '〈미드나잇: 액터뮤지션 THE FINAL〉 마지막 공연 무대 인사 1/2 19:00·1/3 14:00·18:00(ev-mn-finalgreet) · '
    '〈두 번째 아이〉 4차 티켓오픈 1/5 14:00 · 오픈 회차 2/3~2/21(ev-2nd-ticket-open4) · '
    '〈FATED〉 1월 이벤트 캘린더 — 스페셜 커튼콜 위크 1/5~1/10 9회차(ev-fat-specialcc-0105) · 하이터치회 1/12~1/17(ev-fat-hightouch-0112) · 커튼콜 위크 1/19~1/24(ev-fat-curtainweek-0119) · 막공 무대 인사 1/23~1/24(ev-fat-finalgreet-0123) · '
    '〈하트셉수트〉 굿바이 2026 타임세일 전석 50% · 12/29 15:00~12/31 23:59(ev-hs-goodbye2026-sale) · '
    '〈얼음나무 숲〉 스페셜 커튼콜 #1 1/5~1/10 9회차(ev-ice-specialcc1) · '
    '〈포쉬〉 앵콜 스페셜 장면 시연 1/5~1/10·1/14 8회차(ev-pos-scenedemo) · sw ymv4-v12\n'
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

    # ---------- 1) 〈인간실격: 사양 편〉 1월 이벤트 캘린더 ----------
    human = shows[HUMAN_ID]
    assert human['title'] == '인간실격: 사양 편', human['title']
    hp = {p['date'] for p in human['performances']}
    for ev in HUMAN_EVENTS:
        assert not any(e.get('id') == ev['id'] for e in human['events']), ev['id']
        for d in ev['dates']:
            assert d in hp, (ev['id'], d)
    human['events'].extend(HUMAN_EVENTS)
    human['updatedAt'] = STAMP

    # ---------- 2) 〈미드나잇: 액터뮤지션 THE FINAL〉 마지막 공연 무대 인사 ----------
    mn = shows[MN_ID]
    assert mn['title'] == '미드나잇: 액터뮤지션 THE FINAL', mn['title']
    assert not any(e.get('id') == 'ev-mn-finalgreet' for e in mn['events'])
    mp = {(p['date'], p['time']): p.get('cast') or [] for p in mn['performances']}
    assert '김보미' in mp[('2027-01-02', '19:00')]
    assert '박선영' in mp[('2027-01-03', '14:00')] and '김소정' in mp[('2027-01-03', '14:00')]
    for n in ('임강성', '한재원', '이상아'):
        assert n in mp[('2027-01-03', '18:00')], n
    oidx = next(i for i, e in enumerate(mn['events']) if e['id'] == 'ev-mn-open3')
    mn['events'].insert(oidx, MN_FINALGREET)
    mn['updatedAt'] = STAMP

    # ---------- 3) 〈두 번째 아이〉 4차 티켓 오픈 ----------
    two = shows[TWO_ID]
    assert two['title'] == '두 번째 아이', two['title']
    assert not any(e.get('id') == 'ev-2nd-ticket-open4' for e in two['events'])
    didx = next(i for i, e in enumerate(two['events']) if e['id'] == 'ev-2nd-doubleweek')
    two['events'].insert(didx, TWO_OPEN4)
    two['updatedAt'] = STAMP

    # ---------- 4) 〈FATED〉 1월 이벤트 캘린더 ----------
    fat = shows[FAT_ID]
    assert fat['title'] == 'FATED', fat['title']
    for ev in FAT_EVENTS:
        assert not any(e.get('id') == ev['id'] for e in fat['events']), ev['id']
    fat['events'].extend(FAT_EVENTS)
    fat['updatedAt'] = STAMP

    # ---------- 5) 〈하트셉수트〉 굿바이 2026 타임세일 ----------
    hs = shows[HATSHEP_ID]
    assert hs['title'] == '하트셉수트', hs['title']
    assert not any(e.get('id') == 'ev-hs-goodbye2026-sale' for e in hs['events'])
    hsp = {p['date'] for p in hs['performances']}
    for d in HATSHEP_SALE['dates']:
        assert d in hsp, d
    sidx = next(i for i, e in enumerate(hs['events']) if e['id'] == 'ev-hs-specialday-open')
    hs['events'].insert(sidx, HATSHEP_SALE)
    hs['updatedAt'] = STAMP

    # ---------- 6) 〈얼음나무 숲〉 스페셜 커튼콜 #1 ----------
    ice = shows[ICE_ID]
    assert ice['title'] == '얼음나무 숲', ice['title']
    assert not any(e.get('id') == 'ev-ice-specialcc1' for e in ice['events'])
    ip = {(p['date'], p['time']): p.get('cast') or [] for p in ice['performances']}
    for dt, want in [
        ('2027-01-05 20:00', ['김종구', '박선영']),
        ('2027-01-06 16:00', ['기세중', '정민', '장준우']),
        ('2027-01-06 20:00', ['홍승안', '박정혁']),
        ('2027-01-07 20:00', ['김종구', '박정혁', '장준우']),
        ('2027-01-08 20:00', ['기세중', '정민']),
        ('2027-01-09 15:00', ['홍승안', '박선영', '장준우']),
        ('2027-01-09 19:00', ['기세중', '박정혁', '장준환']),
        ('2027-01-10 14:00', ['김종구', '정민', '장준우']),
        ('2027-01-10 18:00', ['홍승안', '박선영', '장준환']),
    ]:
        d, t = dt.split(' ')
        cast = ip[(d, t)]
        for n in want:
            assert n in cast, (dt, n, cast)
    ice['events'].append(ICE_CC1)
    ice['updatedAt'] = STAMP

    # ---------- 7) 〈포쉬〉 앵콜 스페셜 장면 시연 ----------
    posh = shows[POSH_ID]
    assert posh['title'] == '포쉬', posh['title']
    assert not any(e.get('id') == 'ev-pos-scenedemo' for e in posh['events'])
    pp = {(p['date'], p['time']): p.get('cast') or [] for p in posh['performances']}
    for dt, want in [
        ('2027-01-05 20:00', ['김평조', '박서후', '홍순기']),
        ('2027-01-06 20:00', ['김평조', '차현성', '김한빈']),
        ('2027-01-07 20:00', ['박서후', '박좌헌', '김한빈']),
        ('2027-01-09 15:00', ['차현성', '홍순기']),
        ('2027-01-09 19:00', ['김평조', '루카스']),
        ('2027-01-10 14:00', ['송희정', '표바하']),
        ('2027-01-10 18:00', ['김평조', '홍순기']),
        ('2027-01-14 20:00', ['송희정', '표바하']),
    ]:
        d, t = dt.split(' ')
        cast = pp.get((d, t))
        assert cast is not None, dt
        for n in want:
            assert n in cast, (dt, n, cast)
    assert ('2027-01-08', '20:00') in pp  # 1/8 은 장면 시연 미진행 주석용
    posh['events'].append(POSH_DEMO)
    posh['updatedAt'] = STAMP

    # ---------- 검증 ----------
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

    # ---------- 버전 v4 · 12차 ----------
    guide = read(GUIDE)
    old_foot = '<span class="ver">연뮤 정산판 v4 · 11차 수정</span>'
    assert guide.count(old_foot) == 1, guide.count(old_foot)
    guide = guide.replace(old_foot, '<span class="ver">연뮤 정산판 v4 · 12차 수정</span>')
    write(GUIDE, guide)

    index = read(INDEX)
    assert index.count('연뮤 정산판 v4 · 11차 수정') == 1, index.count('연뮤 정산판 v4 · 11차 수정')
    assert index.count('?v=ymv4-v11') == 2, index.count('?v=ymv4-v11')
    index = index.replace('연뮤 정산판 v4 · 11차 수정', '연뮤 정산판 v4 · 12차 수정').replace('?v=ymv4-v11', '?v=ymv4-v12')
    write(INDEX, index)

    app = read(APP)
    assert app.count('./settle-png.js?v=ymv4-v11') == 1, app.count('./settle-png.js?v=ymv4-v11')
    app = app.replace('./settle-png.js?v=ymv4-v11', './settle-png.js?v=ymv4-v12')
    write(APP, app)

    sw = read(SW)
    assert sw.count("const CACHE_VERSION = 'ymv4-v11';") == 1
    sw = sw.replace("const CACHE_VERSION = 'ymv4-v11';", "const CACHE_VERSION = 'ymv4-v12';")
    anchor = '   v4 · 11차 수정 — 🎭 좌석표 정산 이미지 배우 카드 얼굴 무가림'
    assert sw.count(anchor) == 1
    sw = sw.replace(anchor, CHANGELOG + anchor, 1)
    write(SW, sw)

    print('v4 · 12차 반영 완료 — 신규 이벤트 13 (인간실격 4 · 미드나잇 1 · 두 번째 아이 1 · FATED 4 · 하트셉수트 1 · 얼음나무 숲 1 · 포쉬 1)')
    print(' events', before_events, '→', after_events, '| claimable 태그', before_claim, '→', after_claim,
          '| 회차', before_perf, '→', after_perf)


if __name__ == '__main__':
    main()
