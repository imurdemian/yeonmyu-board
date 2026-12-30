#!/usr/bin/env python3
"""v4 · 16차 — 2026-12-30 13:00 KST 정기 공계 확인

- 공식 X 연결 공연중·공연예정 54계정 + 준공식 2계정(@nhn_ticketlink · @culture9uide) = 56계정
  · 2026-12-30 10:28 KST(2026-12-30 01:28 UTC) 이후 게시물 확인
  · xsearch 2패스(56/56계정 × 2 · pass1 13:06~13:16 · pass2 13:16~13:18 KST) + 0건 24계정 무필터 최신글 교차
  · api.fxtwitter.com으로 후보 10건 원문·첨부 이미지 17장 판독
  · 전관 키워드(피처링 티켓오픈·그래이공·슈가데이·링크스페셜데이) 검색 → 신규 전관 공지 없음
- 반영 8건(신규 이벤트 6 · 갱신 2 · 회차 +21):
  1) 〈풍월주〉 3차 티켓오픈 (1/26~2/14) (공식 X @companyrang 12/30 11:00 · 2138092943991046414 · 스케줄 2138092946096570727)
     → ev-pw-open3 (오픈 2027-01-05 11:00 · 예스24·티켓링크 · 조기예매 R,S석 20% · 2/10~2/12 전관 미오픈)
     → performances 1/26~2/14 21회차 추가(전관 2/10·2/11·2/12 3회차 제외 · 50→71회차)
  2) 〈피장파장의 오류〉 개인 폴라로이드 증정 위크 상세 (공식 X @kontentz 12/30 11:03 · 2138093558183891317)
     → ev-pp-photoweek desc 보강(배우 지정·수령 시간·미수령 티켓 처리 규칙)
  3) 〈로미오와 줄리엣〉 웰컴 2027 타임 세일 — 전석 30% (공식 X @musical_rnj 12/30 11:12 · 2138095803671757197)
     → ev-rnj-welcome2027sale (판매 12/30~1/4 · 적용 12/31~1/24 · 1인 4매 · claimable false)
  4) 〈얼음나무 숲〉 더블 적립 위크 (1/9~1/17) (공식 X @beautifulway21 12/30 11:17 · 2138097013011181873)
     → ev-ice-double-0109 (claimable false)
  5) 〈리플리〉 스페셜 커튼콜 위크 상세 1/12~1/17 8회차 (공식 X @nepcontents 12/30 11:17 · 2138097192862904599)
     → ev-rep-specialcc desc·timeText 보강(회차별 장면·캐스팅·촬영 규칙)
  6) 〈인트라 무로스〉 캐릭터 북 증정 위크 (쟌느 VER.) 1/5~1/10 (공식 X @mbz_company 12/30 13:00 · 2138122962134090056)
     → ev-intra-cbook-janne (claimable true)
  7) 〈엠. 버터플라이〉 재관람카드 7회 적립 혜택 미니 실황 OST 수령 안내 (공식 X @thebestplays 12/30 13:00 · 2138122914960433369)
     → ev-297794-31 (12/30~2027-01-31 · 윌삼 MD부스 수령 · claimable true)
  8) 〈마하고니〉 더블 적립 위크 1/5~1/10 (공식 X @m_mahagonny 12/30 13:08 · 2138125058115858890)
     → ev-mah-double-0105 (claimable false)
- 제외(비이벤트): 〈돌아온다〉 김종국 축하 영상 · 스위니토드 RT 2건 · 〈수레바퀴 아래서〉 GOOD BYE 마울브론 ·
  〈리턴 투 햄릿〉 D-6 캐스팅 · 〈닥터 두리틀〉 티저 · 〈인트라 무로스〉 기존 확인분 · 〈밤에 먹는 무화과〉 1차 티켓오픈(ev-nfig-open1 기반영) ·
  〈피장파장의 오류〉 3차 티켓오픈 D-day(ev-pp-open3 기반영) · 혜공 풍월주 단관 결제 재안내(ev-pw-dangwan 기반영) ·
  〈범도〉 쇼케이스 단체사진 · 〈언더 문보우〉 공연 사진 3건 · 〈마하고니〉 마이크 테스트

사용: python3 scripts/apply-v4-16.py
"""
import io
import json
import os
from datetime import date, timedelta

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'catalog', 'shows.json')
INDEX = os.path.join(ROOT, 'index.html')
GUIDE = os.path.join(ROOT, 'guide.html')
SW = os.path.join(ROOT, 'sw.js')
APP = os.path.join(ROOT, 'js', 'app.js')
STAMP = '2026-12-30T04:35:00.000Z'

PW_ID = 'show_cat_k-pf305499'
PP_ID = 'show_cat_k-pf305019'
RNJ_ID = 'show_cat_k-pf305670'
ICE_ID = 'show_cat_k-pf305999'
REP_ID = 'show_cat_k-pf306847'
INTRA_ID = 'show_cat_intra'
MBF_ID = 'show_cat_k-pf297794'
MAH_ID = 'show_cat_mahagoni'

X_PW_OPEN = 'https://x.com/companyrang/status/2138092943991046414'
X_PW_SCHED = 'https://x.com/companyrang/status/2138092946096570727'
X_PP_PHOTO = 'https://x.com/kontentz/status/2138093558183891317'
X_RNJ_SALE = 'https://x.com/musical_rnj/status/2138095803671757197'
X_ICE_DOUBLE = 'https://x.com/beautifulway21/status/2138097013011181873'
X_REP_CC = 'https://x.com/nepcontents/status/2138097192862904599'
X_OST = 'https://x.com/thebestplays/status/2138122914960433369'
X_INTRA_JANNE = 'https://x.com/mbz_company/status/2138122962134090056'
X_MAH_DOUBLE = 'https://x.com/m_mahagonny/status/2138125058115858890'


def days(a, b):
    d0 = date.fromisoformat(a)
    d1 = date.fromisoformat(b)
    out = []
    cur = d0
    while cur <= d1:
        out.append(cur.isoformat())
        cur += timedelta(days=1)
    return out


PW_OPEN3 = {
    'id': 'ev-pw-open3',
    'title': '3차 티켓오픈 (1/26~2/14)',
    'place': '예스24 티켓·티켓링크',
    'timeText': '오픈 2027-01-05(화) 11:00 · 오픈 회차 1/26(화)~2/14(일)',
    'desc': '세 번째 티켓오픈 — 오픈 2027-01-05(화) 오전 11:00 · 오픈 회차 2027-01-26(화)~02-14(일) · 예매처 예스24 티켓·티켓링크 · 네이버 예약 티켓 예매는 1/5(화) 16:00부터 잔여석에 한해 가능 · 3차 조기예매 할인 R,S석 20%(1/5~1/14 예매 시 1/26~2/14 공연 적용) · 재관람 할인 R,S석 25% · 풍월주인 카드 50% 할인쿠폰 소지자 R,S석 50%(1인 1매) · 청소년 할인 S석 50%(2009~2014년생) · 국가유공자·장애인 할인 R,S석 50% · 2/10(수) 20:00·2/11(목) 20:00·2/12(금) 20:00 공연은 전관 행사 예정으로 미오픈 · 막공 2/14(일) 14:00·18:00 · 공연 기간 2026.12.09~2027.03.01 (공식 X @companyrang 12/30 11:00 게시 이미지 2장 판독 · 티켓링크 공지 66916 · YES24 공지 19050)',
    'url': X_PW_OPEN,
    'sourceUrl': X_PW_OPEN,
    'openUrl': X_PW_OPEN,
    'scheduleUrl': X_PW_SCHED,
    'dates': ['2027-01-05'],
    'dateStart': '2027-01-05',
    'dateEnd': '2027-01-05',
    'claimable': False,
}

RNJ_SALE = {
    'id': 'ev-rnj-welcome2027sale',
    'title': '웰컴 2027 타임 세일 — 전석 30%',
    'place': '한전아트센터',
    'timeText': '판매 12/30(수)~1/4(월) · 적용 회차 12/31(목)~1/24(일)',
    'desc': '웰컴 2027 타임 세일 — 전석 30% · 할인 기간 12/30(수)~1/4(월) · 적용 회차 12/31(목)~1/24(일) · 1인 4매 · 예매 시 해당 권종 선택 시 할인 적용 (공식 X @musical_rnj 12/30 11:12 게시 이미지 판독)',
    'url': X_RNJ_SALE,
    'sourceUrl': X_RNJ_SALE,
    'dates': days('2026-12-30', '2027-01-04'),
    'dateStart': '2026-12-30',
    'dateEnd': '2027-01-04',
    'claimable': False,
}

ICE_DOUBLE = {
    'id': 'ev-ice-double-0109',
    'title': '더블 적립 위크 (1/9~1/17)',
    'place': '동덕여대공연예술센터 코튼홀 MD부스',
    'timeText': '1/9(토)~1/17(일)',
    'desc': '더블 적립 위크 — 해당 기간에 한해 유료 티켓 1매당 도장 2개 날인 · 1개의 카드에는 최대 2개의 도장까지만 날인 가능(새로운 카드 발급도 가능) · 당일 회차 공연에 한해 적립, 확인을 위해 티켓 뒷면에는 도장을 두 번 찍어드림 · MD부스 운영시간: 공연 시작 1시간 전~10분 전 / 공연 종료 후 10분간 (공식 X @beautifulway21 12/30 11:17 게시 이미지 판독)',
    'url': X_ICE_DOUBLE,
    'sourceUrl': X_ICE_DOUBLE,
    'dates': days('2027-01-09', '2027-01-17'),
    'dateStart': '2027-01-09',
    'dateEnd': '2027-01-17',
    'claimable': False,
}

INTRA_JANNE = {
    'id': 'ev-intra-cbook-janne',
    'title': '캐릭터 북 증정 위크 (쟌느 VER.)',
    'place': '충무아트센터 중극장 블랙 매표소',
    'timeText': '1/5(화)~1/10(일)',
    'desc': '매표소에서 티켓 수령 시 유료 티켓 1매당 인트라 무로스 캐릭터 북 1권 증정(쟌느 VER.) · 매표소 운영 시간 동안 수령 가능 (공식 X @mbz_company 12/30 13:00 게시 이미지 판독)',
    'url': X_INTRA_JANNE,
    'sourceUrl': X_INTRA_JANNE,
    'dates': days('2027-01-05', '2027-01-10'),
    'dateStart': '2027-01-05',
    'dateEnd': '2027-01-10',
    'claimable': True,
}

OST_PICKUP = {
    'id': 'ev-297794-31',
    'title': '재관람카드 7회 적립 혜택 — 미니 실황 OST 수령 안내',
    'place': '뮤지컬 〈윌리엄과 윌리엄의 윌리엄들〉 MD 부스 (대학로 TOM 1관 지하 1층)',
    'timeText': '12/30(수)~2027-01-31(일) · MD부스 운영시간 내',
    'desc': '뮤지컬 <엠. 버터플라이> 재관람카드 7회 적립 혜택 미니 실황 OST 수령 안내 · 12/30(수)부터 <윌리엄과 윌리엄의 윌리엄들> MD 부스를 통해 수령 가능 · 수령 장소: 뮤지컬 <윌리엄과 윌리엄의 윌리엄들> MD 부스(대학로 TOM 1관: 서울특별시 종로구 대학로8가길 85, 지하 1층) · 수령 기간: ~2027-01-31(일)까지 · 수령 시간: MD 부스 운영 시간 내(공연 시작 1시간 전~10분 전 / 종료 후 10분까지 · 화·목·금 8시·수 4시·8시·토 3시·7시·일 2시·6시, 1월 1일(금)은 3시 공연만) · 월요일은 MD부스 미운영 · 수령 방법: <엠. 버터플라이> OST 교환권 지참 후 MD 부스에서 수령(실물 교환권 반드시 지참) (공식 X @thebestplays 12/30 13:00 게시 이미지 판독)',
    'url': X_OST,
    'sourceUrl': X_OST,
    'dates': days('2026-12-30', '2027-01-31'),
    'dateStart': '2026-12-30',
    'dateEnd': '2027-01-31',
    'claimable': True,
}

MAH_DOUBLE = {
    'id': 'ev-mah-double-0105',
    'title': '더블 적립 위크 (1/5~1/10)',
    'place': '링크아트센터 페이코홀 MD부스',
    'timeText': '1/5(화)~1/10(일)',
    'desc': '더블 적립 위크 — 해당 기간에 한해 유료 티켓 1매당 도장 2개 날인 · 1개의 카드에는 최대 2개의 도장까지만 날인 가능(새로운 카드 발급도 가능) · 당일 회차 공연에 한해 적립, 확인을 위해 티켓 뒷면에는 도장을 두 번 찍어드림 · MD부스 운영시간: 공연 시작 1시간 전~10분 전 / 공연 종료 후 10분간 (공식 X @m_mahagonny 12/30 13:08 게시 이미지 판독)',
    'url': X_MAH_DOUBLE,
    'sourceUrl': X_MAH_DOUBLE,
    'dates': days('2027-01-05', '2027-01-10'),
    'dateStart': '2027-01-05',
    'dateEnd': '2027-01-10',
    'claimable': False,
}

# 〈풍월주〉 3차 티켓오픈 캐스팅 스케줄 (2027-01-26~02-14 · 전관 2/10·2/11·2/12 3회차 제외 21회차)
PW_NEW_PERFS = [
    ('2027-01-26', '20:00', ['임태현', '황재하', '송문선', '전재홍', '신창주']),
    ('2027-01-27', '20:00', ['황건우', '최하람', '이경미', '최영우', '황인욱']),
    ('2027-01-28', '20:00', ['홍성민', '윤석호', '송문선', '최영우', '황인욱']),
    ('2027-01-29', '20:00', ['임태현', '윤석호', '이경미', '전재홍', '신창주']),
    ('2027-01-30', '15:00', ['홍성민', '황재하', '송문선', '최영우', '황인욱']),
    ('2027-01-30', '19:00', ['임태현', '최하람', '송문선', '최영우', '황인욱']),
    ('2027-01-31', '14:00', ['황건우', '윤석호', '이경미', '전재홍', '신창주']),
    ('2027-01-31', '18:00', ['홍성민', '최하람', '이경미', '전재홍', '신창주']),
    ('2027-02-02', '20:00', ['임태현', '최하람', '송문선', '전재홍', '황인욱']),
    ('2027-02-03', '20:00', ['홍성민', '윤석호', '이경미', '최영우', '신창주']),
    ('2027-02-04', '20:00', ['황건우', '황재하', '이경미', '전재홍', '신창주']),
    ('2027-02-05', '20:00', ['임태현', '윤석호', '이경미', '최영우', '신창주']),
    ('2027-02-06', '15:00', ['홍성민', '황재하', '송문선', '전재홍', '황인욱']),
    ('2027-02-06', '19:00', ['황건우', '최하람', '송문선', '전재홍', '황인욱']),
    ('2027-02-08', '18:00', ['황건우', '윤석호', '이경미', '최영우', '신창주']),
    ('2027-02-09', '14:00', ['홍성민', '황재하', '송문선', '전재홍', '신창주']),
    ('2027-02-09', '18:00', ['임태현', '최하람', '송문선', '전재홍', '신창주']),
    ('2027-02-13', '15:00', ['황건우', '윤석호', '송문선', '전재홍', '황인욱']),
    ('2027-02-13', '19:00', ['홍성민', '최하람', '송문선', '전재홍', '황인욱']),
    ('2027-02-14', '14:00', ['황건우', '황재하', '이경미', '최영우', '신창주']),
    ('2027-02-14', '18:00', ['임태현', '윤석호', '이경미', '최영우', '신창주']),
]
PW_SCHED_NOTE_ADD = (
    ' · 2026-12-30 보강(v4 · 16차): 3차 티켓오픈(오픈 2027-01-05 11:00 · 기간 1/26~2/14) 캐스팅 스케줄 판독 — '
    '공식 @companyrang 12/30 11:00 게시 공연일정 이미지 3장(2138092946096570727) · '
    '1/26~2/14 24회차 중 전관 행사 예정 미오픈 3회차(2/10(수)·2/11(목)·2/12(금) 20:00 · 티켓링크 공지 66916) 제외 21회차 추가 → 50→71회차 · '
    '1/26~2/14 빈 회차 0 · 열 임태현·황건우·홍성민 / 사담 윤석호·황재하·최하람 / 진성여왕 송문선·이경미 / 운장 전재홍·최영우 / 궁곰 신창주·황인욱(5역 기준, 진부인·여부인 원캐스트) · '
    '설 연휴 2/6(토) 15:00·19:00 · 2/7(일) 공연 없음 · 2/8(월) 18:00 · 2/9(화) 14:00·18:00 · 2/10~2/12 전관 · 2/14(일) 14:00·18:00 막공(3차 오픈분 기준)'
)

REP_SCHED = (
    '스페셜 커튼콜 위크 — 1/12(화)~1/17(일) 8회차 · 회차별 스페셜 커튼콜 장면·캐스팅: '
    '1/12(화) 20:00 M11 객관적 상관물 이준우·한상훈 / 1/13(수) 20:00 M8 새로운 세상에 눈을 떠 현석준·김수호 / '
    '1/14(목) 20:00 M5 세상 소풍 현석준·한상훈 / 1/15(금) 20:00 M11 객관적 상관물 안지환·김수호 / '
    '1/16(토) 15:00 M5 세상 소풍 이준우·황휘 / 1/16(토) 19:00 M8 새로운 세상에 눈을 떠 이준우·한상훈 / '
    '1/17(일) 14:00 M11 객관적 상관물 현석준·황휘 / 1/17(일) 18:00 M5 세상 소풍 안지환·김수호 · '
    '커튼콜 종료 후 무대 정리 후에 스페셜 커튼콜 진행 · 스페셜 커튼콜 장면에 한해 사진 및 영상 촬영 가능 · '
    '플래시·과도한 연속 촬영·좌석 이동 및 삼각대 설치는 불가 · 중도 퇴장 시 재입장 불가 '
    '(공식 X @nepcontents 12/30 11:17 게시 이미지 판독 · 2138097192862904599)'
)

PP_PHOTO_ADD = (
    '해당 기간(1/5(화)~1/10(일)) 회차 관람 시 당일 출연진 중 원하는 배우 1인의 개인 폴라로이드 사진 1매 증정 · '
    '유료 예매자에 한해 진행 · MD 부스에서 유료 티켓 1매당 증정, 배우 지정 가능(티켓 뒷면에 수령 확인 표시) · '
    '로비 혼잡 관계로 원활한 증정 및 동선 확보를 위해 MD부스 방문 전 수령을 원하는 배우를 미리 선택 · '
    '폴라로이드 특성상 빛·색감 차이, 약간의 흔들림·벗겨짐·미세 스크래치, 포즈·표정·구도 차이로 인한 교환 어려움 · '
    '공연 시작 1시간 전~공연 시작 5분 전까지 수령 가능 · 공연 시작 후 미수령 티켓을 수령하는 경우 1/10(일)까지 MD 부스 운영 시간 내 해당 미수령 티켓 공연 회차 출연 배우에 한해 지정 수령 가능 · '
    '1/12(화)부터 미수령 티켓을 수령하는 경우 해당 회차 출연진의 폴라로이드 사진이 랜덤으로 티켓 봉투에 동봉되며 배우 변경 및 교환 불가 · '
    '당일 사진 잔여 수량 부족으로 수령이 어려울 경우 이후 공연 기간 내 교환이 가능한 교환권 지급 예정 '
    '(티켓링크 66613 EVENT CALENDAR 판독 · 공식 X @kontentz 12/30 11:03 게시 이미지 판독 · 2138093558183891317)'
)

CHANGELOG = (
    '   v4 · 16차 수정 — 🎭 2026-12-30 13시 공계 정기 확인(12/30 10:28 KST 이후 · 56계정 전원 확인 · xsearch 2패스): 신규 이벤트 6건·갱신 2건·회차 +21 — '
    '〈풍월주〉 3차 티켓오픈 1/26~2/14(ev-pw-open3 · 오픈 2027-01-05 11:00 · 예스24·티켓링크 · 조기예매 R,S석 20% · openUrl·scheduleUrl · 회차 50→71 · 전관 2/10~2/12 3회차 제외) · '
    '〈로미오와 줄리엣〉 웰컴 2027 타임 세일 — 전석 30%(ev-rnj-welcome2027sale · 판매 12/30~1/4 · 적용 12/31~1/24) · '
    '〈얼음나무 숲〉 더블 적립 위크 1/9~1/17(ev-ice-double-0109) · '
    '〈인트라 무로스〉 캐릭터 북 증정 위크 쟌느 VER. 1/5~1/10(ev-intra-cbook-janne · claimable true) · '
    '〈엠. 버터플라이〉 재관람카드 7회 적립 혜택 미니 실황 OST 수령 12/30~2027-01-31 윌삼 MD부스(ev-297794-31 · claimable true) · '
    '〈마하고니〉 더블 적립 위크 1/5~1/10(ev-mah-double-0105) · '
    '갱신 — 〈피장파장의 오류〉 개인 폴라로이드 증정 위크 상세(ev-pp-photoweek) · 〈리플리〉 스페셜 커튼콜 위크 상세 8회차(ev-rep-specialcc) · sw ymv4-v16\n'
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

    # ---------- 1) 〈풍월주〉 3차 티켓오픈 + 회차 21 ----------
    pw = shows[PW_ID]
    assert pw['title'] == '풍월주', pw['title']
    assert not any(e.get('id') == PW_OPEN3['id'] for e in pw['events'])
    assert not any('세 번째 티켓오픈' in (e.get('title') or '') for e in pw['events'])
    pw['events'].append(PW_OPEN3)
    have = {(p['date'], p['time']) for p in pw['performances']}
    for d, t, cast in PW_NEW_PERFS:
        assert (d, t) not in have, (d, t)
        pw['performances'].append({'date': d, 'time': t, 'cast': cast})
    pw['performances'].sort(key=lambda p: (p['date'], p['time']))
    pw['schedule']['note'] = pw['schedule']['note'] + PW_SCHED_NOTE_ADD
    pw['updatedAt'] = STAMP

    # ---------- 2) 〈피장파장의 오류〉 개인 폴라로이드 증정 위크 상세 ----------
    pp = shows[PP_ID]
    assert pp['title'] == '피장파장의 오류', pp['title']
    ppe = next(e for e in pp['events'] if e['id'] == 'ev-pp-photoweek')
    assert '2138093558183891317' not in ppe['desc']
    ppe['desc'] = PP_PHOTO_ADD
    pp['updatedAt'] = STAMP

    # ---------- 3) 〈로미오와 줄리엣〉 웰컴 2027 타임 세일 ----------
    rnj = shows[RNJ_ID]
    assert rnj['title'] == '로미오와 줄리엣', rnj['title']
    assert not any(e.get('id') == RNJ_SALE['id'] for e in rnj['events'])
    rnj['events'].append(RNJ_SALE)
    rnj['updatedAt'] = STAMP

    # ---------- 4) 〈얼음나무 숲〉 더블 적립 위크 ----------
    ice = shows[ICE_ID]
    assert ice['title'] == '얼음나무 숲', ice['title']
    assert not any(e.get('id') == ICE_DOUBLE['id'] for e in ice['events'])
    ice['events'].append(ICE_DOUBLE)
    ice['updatedAt'] = STAMP

    # ---------- 5) 〈리플리〉 스페셜 커튼콜 위크 상세 ----------
    rep = shows[REP_ID]
    assert rep['title'] == '리플리', rep['title']
    repe = next(e for e in rep['events'] if e['id'] == 'ev-rep-specialcc')
    assert '2138097192862904599' not in repe['desc']
    repe['timeText'] = '1/12(화)~1/17(일) 8회차'
    repe['desc'] = REP_SCHED
    rep['updatedAt'] = STAMP

    # ---------- 6) 〈인트라 무로스〉 캐릭터 북 증정 위크 (쟌느 VER.) ----------
    intra = shows[INTRA_ID]
    assert intra['title'] == '인트라 무로스', intra['title']
    assert not any(e.get('id') == INTRA_JANNE['id'] for e in intra['events'])
    assert not any('쟌느 VER' in (e.get('title') or '') for e in intra['events'])
    intra['events'].append(INTRA_JANNE)
    intra['updatedAt'] = STAMP

    # ---------- 7) 〈엠. 버터플라이〉 미니 실황 OST 수령 안내 ----------
    mbf = shows[MBF_ID]
    assert mbf['title'] == '엠. 버터플라이', mbf['title']
    assert not any(e.get('id') == OST_PICKUP['id'] for e in mbf['events'])
    assert not any('OST 수령' in (e.get('title') or '') for e in mbf['events'])
    mbf['events'].append(OST_PICKUP)
    mbf['updatedAt'] = STAMP

    # ---------- 8) 〈마하고니〉 더블 적립 위크 ----------
    mah = shows[MAH_ID]
    assert mah['title'] == '마하고니', mah['title']
    assert not any(e.get('id') == MAH_DOUBLE['id'] for e in mah['events'])
    mah['events'].append(MAH_DOUBLE)
    mah['updatedAt'] = STAMP

    # ---------- 검증 ----------
    after_events = sum(len(s.get('events', [])) for s in data['shows'])
    after_claim = sum(1 for s in data['shows'] for e in s.get('events', []) if 'claimable' in e)
    after_perf = sum(len(s.get('performances', [])) for s in data['shows'])
    assert after_events == before_events + 6, (before_events, after_events)
    assert after_claim == before_claim + 6, (before_claim, after_claim)
    assert after_perf == before_perf + 21, (before_perf, after_perf)
    assert len(pw['performances']) == 71, len(pw['performances'])

    data['updatedAt'] = STAMP
    with open(P, 'w', encoding='utf-8') as fh:
        json.dump(data, fh, ensure_ascii=False, indent=2)
        fh.write('\n')

    # ---------- 버전 v4 · 16차 ----------
    guide = read(GUIDE)
    old_foot = '<span class="ver">연뮤 정산판 v4 · 15차 수정</span>'
    assert guide.count(old_foot) == 1, guide.count(old_foot)
    guide = guide.replace(old_foot, '<span class="ver">연뮤 정산판 v4 · 16차 수정</span>')
    write(GUIDE, guide)

    index = read(INDEX)
    assert index.count('연뮤 정산판 v4 · 15차 수정') == 1, index.count('연뮤 정산판 v4 · 15차 수정')
    assert index.count('?v=ymv4-v15') == 2, index.count('?v=ymv4-v15')
    index = index.replace('연뮤 정산판 v4 · 15차 수정', '연뮤 정산판 v4 · 16차 수정').replace('?v=ymv4-v15', '?v=ymv4-v16')
    write(INDEX, index)

    app = read(APP)
    assert app.count('./settle-png.js?v=ymv4-v15') == 1, app.count('./settle-png.js?v=ymv4-v15')
    app = app.replace('./settle-png.js?v=ymv4-v15', './settle-png.js?v=ymv4-v16')
    write(APP, app)

    swf = read(SW)
    assert swf.count("const CACHE_VERSION = 'ymv4-v15';") == 1
    swf = swf.replace("const CACHE_VERSION = 'ymv4-v15';", "const CACHE_VERSION = 'ymv4-v16';")
    anchor = '   v4 · 15차 수정 — 🎭 2026-12-30 10시 공계 정기 확인'
    assert swf.count(anchor) == 1
    swf = swf.replace(anchor, CHANGELOG + anchor, 1)
    write(SW, swf)

    print('v4 · 16차 반영 완료 — 신규 이벤트 6 · 갱신 2 · 회차 +21')
    print(' events', before_events, '→', after_events, '| claimable 태그', before_claim, '→', after_claim,
          '| 회차', before_perf, '→', after_perf)


if __name__ == '__main__':
    main()
