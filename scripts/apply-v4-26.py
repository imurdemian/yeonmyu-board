#!/usr/bin/env python3
"""v4 · 26차 — 2026-12-31 13:00 KST 정기 공계 확인

- 공식 X 연결 공연중·공연예정 54계정 + 준공식 5계정(@nhn_ticketlink · @culture9uide ·
  @MJ_Starfish · @showplay_act · @kwaksunyoung511) = 59계정
  · 2026-12-31 10:13 KST(2026-12-31 01:13:42 UTC) 이후 게시물 확인
  · xsearch 2패스(pass1 0회전/6계정 · pass2 4회전/5계정 · since 2026-12-30) + 0건 26계정
    무필터 재확인 → 합집합 기준 이후 22건
  · api.fxtwitter.com status API 로 후보 원문·이미지 판독
  · 전관 키워드(피처링 티켓오픈·그래이공·슈가데이·링크스페셜데이) 검색 → 신규 전관 공지 없음
- 반영 11건(신규 이벤트 8 · 갱신 이벤트 3 · 회차 변동 0):
  신규
   1) 〈윌리엄과 윌리엄의 윌리엄들〉 2027년 맞이 타임세일 — 전석 50% (ev-ws-ny2027sale)
   2) 〈포쉬〉 스페셜 만찬회 1/8·1/15·1/22 (ev-pos-dinner)
   3) 〈포쉬〉 더블 적립 위크 1/12~1/17 (ev-pos-doublestamp)
   4) 〈포쉬〉 럭키 드로우 1/19~1/21·1/23 15:00 (ev-pos-luckydraw)
   5) 〈포쉬〉 마지막 공연 무대인사 1/23 19:00~1/24 (ev-pos-finalgreet)
   6) 〈사춘기〉 라이브 콘서트 사전 질문 모집 12/31~1/6 (ev-sch-liveconcert-qna)
   7) 〈설강화〉 막공 무대 인사 및 감사 인사 1/1~1/3 (ev-sgh-finalgreet-0101)
   8) 〈미드나잇: 액터뮤지션 THE FINAL〉 연장 공연 안내 (~3/7) (ev-mn-extend)
  갱신
   9) 〈얼음나무 숲〉 할인권 증정 위크 — 증정 연장 1/10·적용 회차 1/31 (ev-ice-coupon)
  10) 〈앨런 튜링〉 그래이공 DAY 혜택·선물 공개 (ev-al-gay)
  11) 〈하트셉수트〉 스페셜 데이 티켓오픈 무통장 입금 제한 안내 (ev-hs-specialday-open)
- 제외(비이벤트·기준 제외): 〈마하고니〉 당일 공연 특별 할인(12/31 8시) · 〈수레바퀴 아래서〉
  GOOD BYE 마울브론(배우 인사 카드) · 〈하트비트〉 콘서트 TODAY(기반영) · 〈인트라 무로스〉
  LAST TICKET OPEN(기반영) · 〈리턴 투 햄릿〉 D-5 캐릭터·새해 추천 에디토리얼 · 〈슛 더 크로우〉
  배우 영상 · 〈신과 함께〉 홍보촬영 비하인드 · 〈윌리엄과 윌리엄의 윌리엄들〉(외) 〈판소리 긴긴밤〉 SPOT 영상

사용: python3 scripts/apply-v4-26.py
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
STAMP = '2026-12-31T04:30:00.000Z'

WS_ID = 'show_cat_wilsam'
POS_ID = 'show_cat_k-pf302924'
SCH_ID = 'show_cat_sachungi'
SGH_ID = 'show_cat_k-pf304882'
MN_ID = 'show_cat_k-pf306377'
ICE_ID = 'show_cat_k-pf305999'
AL_ID = 'show_cat_k-pf304068'
HS_ID = 'show_cat_k-pf306851'

X_WS_NY = 'https://x.com/thebestplays/status/2138455101190864990'
X_POS_CAL = 'https://x.com/doublek_ent/status/2138470329270128963'
X_SCH_QNA = 'https://x.com/welcomefunny_/status/2138463772570464266'
X_SGH_BYE = 'https://x.com/pj_deboun/status/2138470205949149389'
X_MN_EXT = 'https://x.com/Midnight_M2017/status/2138470211380449694'
X_ICE_COUPON = 'https://x.com/beautifulway21/status/2138455964852638205'
X_AL_GAY = 'https://x.com/HJCULTURE/status/2138455101446803838'
X_HS_SDAY = 'https://x.com/gleam__company/status/2138485306928013823'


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


WS_NY2027SALE = {
    'id': 'ev-ws-ny2027sale',
    'title': '2027년 맞이 타임세일 — 전석 50%',
    'place': '예스24티켓·티켓링크·연극열전 홈페이지',
    'timeText': '진행 12/31(목) 11:00~1/1(금) 23:59 · 적용 공연 12/31(목)~1/17(일)',
    'desc': '2027년 맞이 타임세일 · 전석 50% · 진행 기간 12/31(목) 11:00~1/1(금) 23:59 · 적용 공연 12/31(목)~1/17(일) · 매수 제한 1인 4매 · 예매 시 [여기서부터 다른 세상이야] 권종 선택 · 예매처 예스24티켓·티켓링크·연극열전 홈페이지 · 전 예매처에서 예매 가능하며 12/31(목)·1/1(금) 공연 현장 구매 시에도 적용 (공식 X @thebestplays 12/31 11:00 게시 이미지 판독)',
    'url': X_WS_NY,
    'sourceUrl': X_WS_NY,
    **daterange(days('2026-12-31', '2027-01-01')),
    'claimable': False,
}

POS_CAL_NOTE = '이벤트 캘린더 표기 — 세부 진행 내용은 추후 공식 SNS를 통해 안내 예정 · 이벤트는 사정에 따라 변경될 수 있음 (공식 X @doublek_ent 12/31 12:00 게시 이벤트 캘린더 이미지 판독)'

POS_DINNER = {
    'id': 'ev-pos-dinner',
    'title': '스페셜 만찬회 (1/8 · 1/15 · 1/22)',
    'place': '더굿씨어터',
    'timeText': '1/8(금)·1/15(금)·1/22(금) 20:00 회차',
    'desc': '스페셜 만찬회 — ' + POS_CAL_NOTE,
    'url': X_POS_CAL,
    'sourceUrl': X_POS_CAL,
    **daterange(['2027-01-08', '2027-01-15', '2027-01-22']),
    'times': ['20:00'],
    'session': 'evening',
    'claimable': False,
}

POS_DOUBLESTAMP = {
    'id': 'ev-pos-doublestamp',
    'title': '더블 적립 위크 (1/12~1/17)',
    'place': '더굿씨어터',
    'timeText': '1/12(화)~1/17(일) 전 회차',
    'desc': '더블 적립 위크 — ' + POS_CAL_NOTE,
    'url': X_POS_CAL,
    'sourceUrl': X_POS_CAL,
    **daterange(days('2027-01-12', '2027-01-17')),
    'claimable': False,
}

POS_LUCKY = {
    'id': 'ev-pos-luckydraw',
    'title': '럭키 드로우 (1/19~1/21 · 1/23 15:00)',
    'place': '더굿씨어터',
    'timeText': '1/19(화)~1/21(목) · 1/23(토) 15:00 회차',
    'desc': '럭키 드로우 — 1/19(화)~1/21(목) · 1/23(토) 15:00 회차 · ' + POS_CAL_NOTE,
    'url': X_POS_CAL,
    'sourceUrl': X_POS_CAL,
    **daterange(['2027-01-19', '2027-01-20', '2027-01-21', '2027-01-23']),
    'claimable': False,
}

POS_FINALGREET = {
    'id': 'ev-pos-finalgreet',
    'title': '마지막 공연 무대인사 (1/23 19:00~1/24)',
    'place': '더굿씨어터',
    'timeText': '1/23(토) 19:00 · 1/24(일) 14:00·18:00 회차',
    'desc': '마지막 공연 무대인사 — 1/23(토) 19:00 회차부터 1/24(일) 마지막 공연까지 · ' + POS_CAL_NOTE,
    'url': X_POS_CAL,
    'sourceUrl': X_POS_CAL,
    **daterange(['2027-01-23', '2027-01-24']),
    'times': ['14:00', '18:00', '19:00'],
    'claimable': False,
}

SCH_QNA = {
    'id': 'ev-sch-liveconcert-qna',
    'title': '사춘기 라이브 콘서트 사전 질문 모집 (12/31~1/6)',
    'place': '예그린씨어터',
    'timeText': '접수 12/31(목)~1/6(수) · 1/11(월) 사춘기 라이브 콘서트 배우 Q&A',
    'desc': '1/11(월) 사춘기 라이브 콘서트 사전 질문 모집 — 접수 기간 12/31(목)~1/6(수) · 뮤지컬 <사춘기>의 임찬민·전하영 배우에게 작품에 관해 평소 궁금했던 점을 자유롭게 남겨주시면 선정된 질문에 직접 답변 · 1/11(월) 라이브 콘서트에서 배우 Q&A 시간 예정 · 접수는 공지 이미지의 QR코드로 (공식 X @welcomefunny_ 12/31 11:34 게시 이미지 판독)',
    'url': X_SCH_QNA,
    'sourceUrl': X_SCH_QNA,
    **daterange(days('2026-12-31', '2027-01-06')),
    'claimable': False,
}

SGH_FINALGREET_0101 = {
    'id': 'ev-sgh-finalgreet-0101',
    'title': '막공 무대 인사 및 감사 인사 (1/1~1/3)',
    'place': '큐씨어터',
    'timeText': '1/1(금) 18:00 · 1/2(토) 15:00·19:00 · 1/3(일) 14:00·18:00 회차',
    'desc': '본 공연 커튼콜 종료 후 막공 무대 인사 및 감사 인사 진행 · 공연 중 퇴장 시 재입장 불가 · 연장 공연에 참여하지 않는 배우는 막공 무대인사, 그 외 배우는 관객 여러분께 짧은 감사 인사를 전할 예정 · 참여 배우: 1/1(금) 18:00 강유희 / 1/2(토) 15:00 곽민주·우지한·서지우 / 1/2(토) 19:00 김준우·박예은·이주원 / 1/3(일) 14:00 서윤지·신수진·권혁·서원·조우겸 / 1/3(일) 18:00 차유진·주이진·임지수·유희재·장윤석 · 플래시 없는 사진 및 영상 촬영 가능 · 촬영을 위한 좌석 이동, 삼각대, 보조광 등 촬영 보조도구 설치 불가 · 과도한 연속촬영 자제 (공식 X @pj_deboun 12/31 12:00 게시 이미지 판독)',
    'url': X_SGH_BYE,
    'sourceUrl': X_SGH_BYE,
    **daterange(['2027-01-01', '2027-01-02', '2027-01-03']),
    'times': ['14:00', '18:00', '19:00'],
    'claimable': False,
}

MN_EXTEND = {
    'id': 'ev-mn-extend',
    'title': 'THE FINAL 연장 공연 안내 (2027-03-07까지)',
    'place': 'NOL유니플렉스 3관',
    'timeText': '연장 공연 2027-03-07(일)까지 · 연장 회차 일정은 추후 공지',
    'desc': 'THE FINAL 연장 공연 안내 — 공연 기간 2026.12.01 ~ 2027.03.07 · 연장 공연 캐스팅: 비지터 이승현·홍륜희·남민우·선주연 / 맨 조현우·이승준·최하람 / 우먼 랑연·박혜민·유소리 / 플레이어1 김솔·양정현 / 플레이어2 김소진·정우림 / 플레이어3 강현동·박영훈 / 플레이어4 김준·신은규 / 피아니스트 조재철·김동빈·임지은 · 연장 회차 캐스팅 스케줄·티켓오픈 일정은 추후 공지 (공식 X @Midnight_M2017 12/31 12:00~12:03 게시 이미지·캐스팅 공개 판독)',
    'url': X_MN_EXT,
    'sourceUrl': X_MN_EXT,
    **daterange(['2026-12-31']),
    'claimable': False,
}

ICE_COUPON_TITLE = '할인권 증정 위크 (50%) — 증정 기간 연장'
ICE_COUPON_TIMETEXT = '증정 12/29(화)~1/10(일) · 적용 회차 12/29(화)~1/31(일)'
ICE_COUPON_DESC = "할인권 증정 위크(기간 연장) — 증정 기간 12/29(화)~1/10(일) · 적용 회차 12/29(화)~1/31(일) · 매표소에서 티켓 수령 시 유료 티켓 1매당 전석 50% 할인권 2매 증정 · 할인권은 온라인·오프라인 예매 건에 관계없이 사용 가능 · 온라인 예매 시 '50% 할인권 소지자 할인' 권종 선택 후 적용 가능 · 티켓 수령 시 매표소에서 할인권 실물 제시해야 할인 가능 · 할인권 1매당 티켓 1매에 한해 사용 가능하며 재사용 불가(뒷면 확인 도장 날인) · 할인권에 기재된 적용 회차와 관계없이 기존에 수령한 할인권을 포함한 모든 할인권은 1/31(일) 공연까지 사용 가능 (공식 X @beautifulway21 12/31 11:03 게시 이미지 판독)"

AL_GAY_DESC = '혜화로운 공연생활 전관 이벤트 · 1/9(토)~1/10(일) 4회 · 35% 할인(1인 4매) · 예매 12/18(금) 15:00 오픈(예스24 단독) · 그래이공 DAY 혜택: 「그래이공DAY」 예매 시 전석 35% 할인 · 유료 예매자 대상 특별한 선물 — ① 카드형 USB(8GB · 뮤지컬 <앨런 튜링> 미공개 하이라이트 영상 포함) ② 예스24 티켓 3,000원 할인 쿠폰 증정 · 앨런 & 존과 함께하는 특별한 이벤트: 무대인사 & 미니 럭키드로우 & 포토타임 (공식 X @HJCULTURE 12/31 11:00 게시 이미지 2장 판독)'

HS_SDAY_OPEN_ADD = ' · 스페셜 데이 티켓오픈 당일 안내(12/31 13:00) — 오픈 12/31(목) 14:00 · 오픈 공연 1/14(목)~1/15(금) · 예매처 예스24티켓·티켓링크 · 12/31(목) 14:00~1/2(토) 23:59까지 무통장 입금 결제 제한 (공식 X @gleam__company 12/31 13:00 게시 이미지 판독)'

CHANGELOG = (
    '   v4 · 26차 수정 — 🎭 2026-12-31 13시 공계 정기 확인(12/31 10:13 KST 이후 · 59계정 확인 · xsearch 2패스): 신규 이벤트 8건·갱신 3건 — '
    '〈윌리엄과 윌리엄의 윌리엄들〉 2027년 맞이 타임세일 50%(ev-ws-ny2027sale · 12/31 11:00~1/1 · 적용 12/31~1/17 · 1인 4매) · '
    '〈포쉬〉 이벤트 캘린더 — 스페셜 만찬회 1/8·1/15·1/22(ev-pos-dinner) · 더블 적립 위크 1/12~1/17(ev-pos-doublestamp) · 럭키 드로우 1/19~1/21·1/23 15:00(ev-pos-luckydraw) · 마지막 공연 무대인사 1/23 19:00~1/24(ev-pos-finalgreet) · '
    '〈사춘기〉 라이브 콘서트 사전 질문 모집 12/31~1/6(ev-sch-liveconcert-qna) · '
    '〈설강화〉 막공 무대 인사 및 감사 인사 1/1~1/3(ev-sgh-finalgreet-0101) · '
    '〈미드나잇: 액터뮤지션 THE FINAL〉 연장 공연 안내 ~3/7(ev-mn-extend) · '
    '갱신 — 〈얼음나무 숲〉 할인권 증정 위크 연장 1/10·적용 1/31(ev-ice-coupon) · 〈앨런 튜링〉 그래이공 DAY 혜택·선물 공개(ev-al-gay) · 〈하트셉수트〉 스페셜 데이 무통장 입금 제한(ev-hs-specialday-open) · sw ymv4-v26\n'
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
    assert before_events == 5228, before_events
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

    def find(show_id, ev_id):
        sh = shows[show_id]
        for e in sh['events']:
            if e.get('id') == ev_id:
                return e
        raise AssertionError((show_id, ev_id))

    add(WS_ID, '윌리엄과 윌리엄의 윌리엄들', [WS_NY2027SALE])
    add(POS_ID, '포쉬', [POS_DINNER, POS_DOUBLESTAMP, POS_LUCKY, POS_FINALGREET])
    add(SCH_ID, '사춘기', [SCH_QNA])
    add(SGH_ID, '설강화', [SGH_FINALGREET_0101])
    add(MN_ID, '미드나잇: 액터뮤지션 THE FINAL', [MN_EXTEND])

    # 갱신 1 — 얼음나무 숲 할인권 증정 위크
    sh = shows[ICE_ID]
    assert sh['title'] == '얼음나무 숲'
    e = find(ICE_ID, 'ev-ice-coupon')
    e['title'] = ICE_COUPON_TITLE
    e['timeText'] = ICE_COUPON_TIMETEXT
    e['desc'] = ICE_COUPON_DESC
    e['url'] = X_ICE_COUPON
    e['sourceUrl'] = X_ICE_COUPON
    e.update(daterange(days('2026-12-29', '2027-01-10')))
    e['claimable'] = True
    sh['updatedAt'] = STAMP

    # 갱신 2 — 앨런 튜링 그래이공 DAY
    sh = shows[AL_ID]
    assert sh['title'] == '앨런 튜링'
    e = find(AL_ID, 'ev-al-gay')
    e['desc'] = AL_GAY_DESC
    e['url'] = X_AL_GAY
    e['sourceUrl'] = X_AL_GAY
    sh['updatedAt'] = STAMP

    # 갱신 3 — 하트셉수트 스페셜 데이 티켓오픈
    sh = shows[HS_ID]
    assert sh['title'] == '하트셉수트'
    e = find(HS_ID, 'ev-hs-specialday-open')
    assert '무통장 입금 결제 제한' not in e['desc']
    e['desc'] = e['desc'] + HS_SDAY_OPEN_ADD
    sh['updatedAt'] = STAMP

    # 미드나잇 schedule.note 보강 (연장 공연 안내)
    sh = shows[MN_ID]
    sch = sh.get('schedule') or {}
    assert '연장 공연 안내' not in (sch.get('note') or '')
    sch['note'] = (sch.get('note') or '') + ' · 12/31 연장 공연 안내 게시(2027-03-07까지) — 연장 회차·캐스팅 스케줄은 추후 공지'
    sh['schedule'] = sch

    after_events = sum(len(s.get('events', [])) for s in data['shows'])
    after_claim = sum(1 for s in data['shows'] for e in s.get('events', []) if 'claimable' in e)
    after_perf = sum(len(s.get('performances', [])) for s in data['shows'])
    assert after_events == before_events + 8, (before_events, after_events)
    assert after_claim == before_claim + 8, (before_claim, after_claim)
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

    # ---------- 버전 v4 · 26차 ----------
    guide = read(GUIDE)
    old_foot = '<span class="ver">연뮤 정산판 v4 · 25차 수정</span>'
    assert guide.count(old_foot) == 1, guide.count(old_foot)
    guide = guide.replace(old_foot, '<span class="ver">연뮤 정산판 v4 · 26차 수정</span>')
    write(GUIDE, guide)

    index = read(INDEX)
    assert index.count('연뮤 정산판 v4 · 25차 수정') == 1, index.count('연뮤 정산판 v4 · 25차 수정')
    assert index.count('?v=ymv4-v25') == 2, index.count('?v=ymv4-v25')
    index = index.replace('연뮤 정산판 v4 · 25차 수정', '연뮤 정산판 v4 · 26차 수정').replace('?v=ymv4-v25', '?v=ymv4-v26')
    write(INDEX, index)

    app = read(APP)
    assert app.count('./settle-png.js?v=ymv4-v25') == 1, app.count('./settle-png.js?v=ymv4-v25')
    app = app.replace('./settle-png.js?v=ymv4-v25', './settle-png.js?v=ymv4-v26')
    write(APP, app)

    swf = read(SW)
    assert swf.count("const CACHE_VERSION = 'ymv4-v25';") == 1
    swf = swf.replace("const CACHE_VERSION = 'ymv4-v25';", "const CACHE_VERSION = 'ymv4-v26';")
    anchor = '   v4 · 25차 수정 — 🎭'
    assert swf.count(anchor) == 1, swf.count(anchor)
    swf = swf.replace(anchor, CHANGELOG + anchor, 1)
    write(SW, swf)

    print('v4 · 26차 반영 완료 — 신규 이벤트 8 · 갱신 3 · 회차 변동 0')
    print(' events', before_events, '→', after_events, '| claimable 태그', before_claim, '→', after_claim,
          '| 회차', before_perf, '→', after_perf)


if __name__ == '__main__':
    main()
