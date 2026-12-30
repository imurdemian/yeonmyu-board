#!/usr/bin/env python3
"""v4 · 18차 — 2026-12-30 16:00 KST 정기 공계 확인

- 공식 X 연결 공연중·공연예정 54계정 + 준공식 5계정(@nhn_ticketlink · @culture9uide ·
  @MJ_Starfish · @showplay_act · @kwaksunyoung511) = 59계정
  · 2026-12-30 13:20 KST(2026-12-30 04:20 UTC) 이후 게시물 확인
  · xsearch 3패스(59계정 × 3 · pass1 0회전/6계정 · pass2 4회전/5계정 · pass3 2회전/6계정 · since 2026-12-29)
  · 0건 24계정 무필터 재확인 + api.fxtwitter.com으로 후보 15건 원문·첨부 이미지 22장 판독
  · api.fxtwitter.com 프로필 타임라인 교차 확인은 대부분 500/404(레이트리밋)로 불가 — 5계정만 응답, 새 글 0
  · 전관 키워드(피처링 티켓오픈·그래이공·슈가데이·링크스페셜데이) 검색 → 신규 전관 공지 없음
- 반영 6건(신규 이벤트 5 · 갱신 1 · 회차 변동 0):
  1) 〈여신님이 보고 계셔〉 매진 기념 할인 (12/30 20시 매진 · 전석 45%) (공식 X @thegoddess_yw 12/30 14:00 · 2138138012584435880)
     → ev-gd-soldoutsale2 (예매 12/30 14:00~1/17 · 적용 12/31~1/17 · NOL · claimable false)
  2) 〈신과 함께: 저승편〉 스팟 영상 응원 댓글 이벤트 (공식 X @seoulart 12/30 14:15 · 2138142008820875559)
     → ev-gwi-spotcomment (12/30~1/6 · 발표 1/7 · 초대권 5명(1인 2매) · 1/26 19:30 · 유튜브 댓글)
  3) 〈얼음나무 숲〉 바옐의 귀국 연주회 초대장 (공식 X @beautifulway21 12/30 15:17 · 2138157418555265259)
     → ev-ice-concertinvite (신청 12/30~1/3 · 초대권 1매 총 200명 · 사용 1/5~1/8 · 발표 1/4)
  4) 〈앨런 튜링〉 스페셜 커튼콜 데이 (공식 X @HJCULTURE 12/30 16:00 · 2138168208938914007)
     → ev-al-specialcc (1/19~1/24 8회차 · 회차별 넘버·캐스팅 판독)
  5) 〈로미오와 줄리엣〉 WELCOME 2027 커튼콜 데이 (공식 X @musical_rnj 12/30 16:00 · 2138168365059567773)
     → ev-rnj-nycc (1/1~1/2 총 3회차 · 커튼콜 촬영 규칙)
  6) 〈마하고니〉 마니아 카드 혜택 재입고 안내 (공식 X @m_mahagonny 12/30 13:40 · 2138132973899968560)
     → ev-mah-mania 갱신 (선한국 배우 폴라로이드 재입고 · 5도장 카드 또는 교환권 지참 후 MD부스 · url 교체)
- 제외(비이벤트·중복): 〈닥터 두리틀〉 영상 · 국립극단 시즌단원 작별 · 〈모차르트!〉 앙상블 프로필 3건 ·
  〈신과 함께_저승편〉 뉴 캐스트 페어 포스터(2027 회차 미등록 · 공연 정보 범위) · 〈리플리〉 스페셜 커튼콜 위크 재게시(동일 내용) ·
  〈꽃본듯이〉 다이닝 혜택 재게시(동일 내용) · 〈미드나잇〉 오늘의 단체사진

사용: python3 scripts/apply-v4-18.py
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
STAMP = '2026-12-30T07:55:00.000Z'

GD_ID = 'show_cat_k-pf303673'
GWI_ID = 'show_cat_k-pf290251'
ICE_ID = 'show_cat_k-pf305999'
AL_ID = 'show_cat_k-pf304068'
RNJ_ID = 'show_cat_k-pf305670'
MAH_ID = 'show_cat_mahagoni'

X_GD_SOLDOUT2 = 'https://x.com/thegoddess_yw/status/2138138012584435880'
X_GWI_SPOT = 'https://x.com/seoulart/status/2138142008820875559'
X_ICE_CONCERT = 'https://x.com/beautifulway21/status/2138157418555265259'
X_AL_CC = 'https://x.com/HJCULTURE/status/2138168208938914007'
X_RNJ_NYCC = 'https://x.com/musical_rnj/status/2138168365059567773'
X_MAH_MANIA = 'https://x.com/m_mahagonny/status/2138132973899968560'


def days(a, b):
    d0 = date.fromisoformat(a)
    d1 = date.fromisoformat(b)
    out = []
    cur = d0
    while cur <= d1:
        out.append(cur.isoformat())
        cur += timedelta(days=1)
    return out


GD_SOLDOUT2 = {
    'id': 'ev-gd-soldoutsale2',
    'title': '매진 기념 할인 — 전석 45% (12/30 20시 매진)',
    'place': 'NOL 티켓',
    'timeText': '예매 12/30(수) 14:00~1/17(일) · 적용 12/31(목)~1/17(일)',
    'desc': '12/30(수) 20시 공연 매진 기념 — 해당 회차를 관람하는 유료 예매자 대상 할인 이벤트 · 전석 45% · 예매가능기간 12/30(수) 14:00~1/17(일) · 적용회차 12/31(목)~1/17(일) · 예매처 NOL (공식 X @thegoddess_yw 12/30 14:00)',
    'url': X_GD_SOLDOUT2,
    'sourceUrl': X_GD_SOLDOUT2,
    'dates': days('2026-12-30', '2027-01-17'),
    'dateStart': '2026-12-30',
    'dateEnd': '2027-01-17',
    'claimable': False,
}

GWI_SPOTCOMMENT = {
    'id': 'ev-gwi-spotcomment',
    'title': '스팟 영상 응원 댓글 이벤트 — 공연 초대권 추첨 (12/30~1/6)',
    'place': '서울예술단 유튜브',
    'timeText': '이벤트 12/30(수)~1/6(수) · 발표 1/7(목)',
    'desc': '서울예술단 유튜브에 공개된 스팟영상을 감상하고 응원의 댓글을 남기면 추첨을 통해 당첨된 5명에게 <신과 함께_저승편> 공연 초대권 증정(1인 2매) · 초대 관람: 2027-01-26(화) 19:30 · 이벤트 기간 2026-12-30(수)~2027-01-06(수) · 당첨자 발표 2027-01-07(목) 해당 영상 유튜브 댓글란 · 응원 댓글 이벤트는 유튜브에 한하여 진행 (공식 X @seoulart 12/30 14:15 게시 이미지 2장 판독)',
    'url': X_GWI_SPOT,
    'sourceUrl': X_GWI_SPOT,
    'dates': days('2026-12-30', '2027-01-06'),
    'dateStart': '2026-12-30',
    'dateEnd': '2027-01-06',
    'claimable': False,
}

ICE_CONCERTINVITE = {
    'id': 'ev-ice-concertinvite',
    'title': '바옐의 귀국 연주회 초대장 — 친구 초대 이벤트 (12/30~1/3)',
    'place': '구글 폼 신청',
    'timeText': '신청 12/30(수)~1/3(일) · 발표 1/4(월)',
    'desc': '사전 예매 관람객 대상 친구 초대 이벤트 — 구글 폼 초대 신청서(https://forms.gle/b1ZXuNwjpbYB4UKAA)로 공연을 함께 보고 싶은 친구를 초대 · 신청 기간 12/30(수)~1/3(일) · 당첨 선물: 1/5(화)~1/8(금) 기간 내 사용 가능한 초대권 1매 (총 200명) · 당첨자 발표 1/4(월) 개별 연락 · 12/23(수)~1/3(일) 회차 유료 예매 관람자를 대상으로 진행되는 초대 이벤트 · 초대장은 좌석 지정 불가, 당일 극장에서 좌석 확인 가능 · 신청서 제출 후에는 관람 취소 및 관람일 변경 불가 (공식 X @beautifulway21 12/30 15:17 게시 이미지 판독)',
    'url': X_ICE_CONCERT,
    'sourceUrl': X_ICE_CONCERT,
    'dates': days('2026-12-30', '2027-01-03'),
    'dateStart': '2026-12-30',
    'dateEnd': '2027-01-03',
    'claimable': False,
}

AL_SPECIALCC = {
    'id': 'ev-al-specialcc',
    'title': '스페셜 커튼콜 데이 (1/19~1/24)',
    'place': '예스24아트원 1관',
    'timeText': '1/19(화)~1/24(일) 8회차',
    'desc': '스페셜 커튼콜 데이 — 1/19(화)~1/24(일) 8회차 · 회차별 넘버·캐스팅: 1/19(화) 20:00 M09. 18시간의 사냥 주민진·곽민수 / 1/20(수) 20:00 M09. 18시간의 사냥 박규원·조훈 / 1/21(목) 20:00 M09. 18시간의 사냥 유승현·박두호 / 1/22(금) 20:00 M09. 18시간의 사냥 주민진·조성윤 / 1/23(토) 15:00 M07. 별들의 수학 유승현·곽민수 / 1/23(토) 19:00 M01. 꽂겨진 보고서 유승현·조훈 / 1/24(일) 14:00 M07. 별들의 수학 주민진·박두호 / 1/24(일) 18:00 M07. 별들의 수학 박규원·조성윤 · 커튼콜 종료 후 스페셜 커튼콜이 진행되며, 기존 커튼콜은 촬영 불가 · 공연 중 퇴장 시 재입장 불가 · 촬영을 위한 좌석 이동 불가(본 좌석에 착석) · 삼각대를 포함한 모든 촬영 보조 도구 사용 및 보조광을 사용하지 않은 사진 및 영상 촬영 가능 (공식 X @HJCULTURE 12/30 16:00 게시 이미지 판독)',
    'url': X_AL_CC,
    'sourceUrl': X_AL_CC,
    'dates': days('2027-01-19', '2027-01-24'),
    'dateStart': '2027-01-19',
    'dateEnd': '2027-01-24',
    'claimable': False,
}

RNJ_NYCC = {
    'id': 'ev-rnj-nycc',
    'title': 'WELCOME 2027 커튼콜 데이 (1/1~1/2)',
    'place': '한전아트센터',
    'timeText': '1/1(금)~1/2(토) 총 3회차',
    'desc': 'WELCOME 2027 커튼콜 데이 — 1/1(금)~1/2(토) 총 3회차(1/1 18:30 · 1/2 14:00·18:30) · 공연 종료 후 커튼콜 시 플래시를 사용하지 않는 사진·영상 촬영만 가능 · 커튼콜 진행 시 촬영을 위한 좌석 이동과 삼각대 설치는 제한 · 해당 회차를 제외한 나머지 회차는 기존과 동일하게 커튼콜 포함 모든 객석 내 촬영 불가 (공식 X @musical_rnj 12/30 16:00 게시 이미지 판독)',
    'url': X_RNJ_NYCC,
    'sourceUrl': X_RNJ_NYCC,
    'dates': days('2027-01-01', '2027-01-02'),
    'dateStart': '2027-01-01',
    'dateEnd': '2027-01-02',
    'claimable': False,
}

MAH_MANIA_ADD = (
    ' · 12/30 재입고 안내 — 마니아 카드 혜택 중 선한국 배우의 폴라로이드가 재입고 · '
    '5개의 도장이 날인된 마니아 카드 또는 해당 배우 폴라로이드 교환권 지참 후 MD부스로 방문 · '
    'MD부스 운영시간: 공연 시작 1시간 전~10분 전 / 공연 종료 후 10분간 '
    '(공식 X @m_mahagonny 12/30 13:40 게시 이미지 판독 · 2138132973899968560)'
)

CHANGELOG = (
    '   v4 · 18차 수정 — 🎭 2026-12-30 16시 공계 정기 확인(12/30 13:20 KST 이후 · 59계정 확인 · xsearch 3패스): 신규 이벤트 5건·갱신 1건 — '
    '〈여신님이 보고 계셔〉 매진 기념 할인 2차 전석 45%(ev-gd-soldoutsale2 · 예매 12/30 14:00~1/17 · 적용 12/31~1/17 · NOL) · '
    '〈신과 함께: 저승편〉 스팟 영상 응원 댓글 이벤트 12/30~1/6(ev-gwi-spotcomment · 초대권 5명 1인 2매 · 1/26 19:30 · 발표 1/7) · '
    '〈얼음나무 숲〉 바옐의 귀국 연주회 초대장 12/30~1/3(ev-ice-concertinvite · 초대권 1매 총 200명 · 발표 1/4) · '
    '〈앨런 튜링〉 스페셜 커튼콜 데이 1/19~1/24 8회차(ev-al-specialcc) · '
    '〈로미오와 줄리엣〉 WELCOME 2027 커튼콜 데이 1/1~1/2 3회차(ev-rnj-nycc) · '
    '갱신 — 〈마하고니〉 마니아 카드 혜택 재입고 안내(ev-mah-mania · 선한국 배우 폴라로이드 재입고) · sw ymv4-v18\n'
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

    # ---------- 1) 〈여신님이 보고 계셔〉 매진 기념 할인 (12/30 20시 매진) ----------
    gd = shows[GD_ID]
    assert gd['title'] == '여신님이 보고 계셔', gd['title']
    assert not any(e.get('id') == GD_SOLDOUT2['id'] for e in gd['events'])
    assert not any('12/30 20시 매진' in (e.get('title') or '') for e in gd['events'])
    gd['events'].append(GD_SOLDOUT2)
    gd['updatedAt'] = STAMP

    # ---------- 2) 〈신과 함께: 저승편〉 스팟 영상 응원 댓글 이벤트 ----------
    gwi = shows[GWI_ID]
    assert gwi['title'] == '신과 함께: 저승편', gwi['title']
    assert not any(e.get('id') == GWI_SPOTCOMMENT['id'] for e in gwi['events'])
    assert not any('응원 댓글' in (e.get('title') or '') for e in gwi['events'])
    gwi['events'].append(GWI_SPOTCOMMENT)
    gwi['updatedAt'] = STAMP

    # ---------- 3) 〈얼음나무 숲〉 바옐의 귀국 연주회 초대장 ----------
    ice = shows[ICE_ID]
    assert ice['title'] == '얼음나무 숲', ice['title']
    assert not any(e.get('id') == ICE_CONCERTINVITE['id'] for e in ice['events'])
    assert not any('귀국 연주회' in (e.get('title') or '') for e in ice['events'])
    ice['events'].append(ICE_CONCERTINVITE)
    ice['updatedAt'] = STAMP

    # ---------- 4) 〈앨런 튜링〉 스페셜 커튼콜 데이 ----------
    al = shows[AL_ID]
    assert al['title'] == '앨런 튜링', al['title']
    assert not any(e.get('id') == AL_SPECIALCC['id'] for e in al['events'])
    assert not any('스페셜 커튼콜 데이' in (e.get('title') or '') for e in al['events'])
    al['events'].append(AL_SPECIALCC)
    al['updatedAt'] = STAMP

    # ---------- 5) 〈로미오와 줄리엣〉 WELCOME 2027 커튼콜 데이 ----------
    rnj = shows[RNJ_ID]
    assert rnj['title'] == '로미오와 줄리엣', rnj['title']
    assert not any(e.get('id') == RNJ_NYCC['id'] for e in rnj['events'])
    assert not any('WELCOME 2027 커튼콜' in (e.get('title') or '') for e in rnj['events'])
    rnj['events'].append(RNJ_NYCC)
    rnj['updatedAt'] = STAMP

    # ---------- 6) 〈마하고니〉 마니아 카드 혜택 재입고 안내 (ev-mah-mania 갱신) ----------
    mah = shows[MAH_ID]
    assert mah['title'] == '마하고니', mah['title']
    mae = next(e for e in mah['events'] if e['id'] == 'ev-mah-mania')
    assert '2138132973899968560' not in mae['desc']
    mae['desc'] = mae['desc'] + MAH_MANIA_ADD
    mae['url'] = X_MAH_MANIA
    mae['sourceUrl'] = X_MAH_MANIA
    mah['updatedAt'] = STAMP

    # ---------- 검증 ----------
    after_events = sum(len(s.get('events', [])) for s in data['shows'])
    after_claim = sum(1 for s in data['shows'] for e in s.get('events', []) if 'claimable' in e)
    after_perf = sum(len(s.get('performances', [])) for s in data['shows'])
    assert after_events == before_events + 5, (before_events, after_events)
    assert after_claim == before_claim + 5, (before_claim, after_claim)
    assert after_perf == before_perf, (before_perf, after_perf)

    data['updatedAt'] = STAMP
    with open(P, 'w', encoding='utf-8') as fh:
        json.dump(data, fh, ensure_ascii=False, indent=2)
        fh.write('\n')

    # ---------- 버전 v4 · 18차 ----------
    guide = read(GUIDE)
    old_foot = '<span class="ver">연뮤 정산판 v4 · 17차 수정</span>'
    assert guide.count(old_foot) == 1, guide.count(old_foot)
    guide = guide.replace(old_foot, '<span class="ver">연뮤 정산판 v4 · 18차 수정</span>')
    write(GUIDE, guide)

    index = read(INDEX)
    assert index.count('연뮤 정산판 v4 · 17차 수정') == 1, index.count('연뮤 정산판 v4 · 17차 수정')
    assert index.count('?v=ymv4-v17') == 2, index.count('?v=ymv4-v17')
    index = index.replace('연뮤 정산판 v4 · 17차 수정', '연뮤 정산판 v4 · 18차 수정').replace('?v=ymv4-v17', '?v=ymv4-v18')
    write(INDEX, index)

    app = read(APP)
    assert app.count('./settle-png.js?v=ymv4-v17') == 1, app.count('./settle-png.js?v=ymv4-v17')
    app = app.replace('./settle-png.js?v=ymv4-v17', './settle-png.js?v=ymv4-v18')
    write(APP, app)

    swf = read(SW)
    assert swf.count("const CACHE_VERSION = 'ymv4-v17';") == 1
    swf = swf.replace("const CACHE_VERSION = 'ymv4-v17';", "const CACHE_VERSION = 'ymv4-v18';")
    anchor = '   v4 · 17차 수정 — 🎭 2026-12-30 13시 공계 정기 확인 보강'
    assert swf.count(anchor) == 1, swf.count(anchor)
    swf = swf.replace(anchor, CHANGELOG + anchor, 1)
    write(SW, swf)

    print('v4 · 18차 반영 완료 — 신규 이벤트 5 · 갱신 1 · 회차 변동 0')
    print(' events', before_events, '→', after_events, '| claimable 태그', before_claim, '→', after_claim,
          '| 회차', before_perf, '→', after_perf)


if __name__ == '__main__':
    main()
