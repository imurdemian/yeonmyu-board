#!/usr/bin/env python3
"""v4 · 28차 — 2026-12-31 16:00 KST 정기 공계 확인

- 공식 X 연결 공연중·공연예정 54계정 + 준공식 5계정(@nhn_ticketlink · @culture9uide ·
  @MJ_Starfish · @showplay_act · @kwaksunyoung511) = 59계정
  · 2026-12-31 13:00:03 KST(2026-12-31 04:00:03 UTC) 이후 게시물 확인
  · xsearch 2패스(pass1 0회전/6계정 · pass2 4회전/5계정 · since 2026-12-30) + 오류 1배치(5계정) 재확인
    + 0건 27계정 무필터 재확인 → 합집합 기준 이후 26건 (최신 07:13:34 UTC = 16:13:34 KST @mhicon_musical)
  · api.fxtwitter.com status API 로 후보 원문·이미지 판독
  · 전관 키워드(피처링 티켓오픈·그래이공·슈가데이·링크스페셜데이) 검색 → 신규 전관 공지 없음
- 반영 7건(신규 이벤트 5 · 갱신 이벤트 2 · 캐스팅 1회차 수정 · 회차 변동 0):
  신규
   1) 〈하트셉수트〉 새해맞이 배웅회 12/31~1/3 (ev-hs-newyear-greet)
   2) 〈윌리엄과 윌리엄의 윌리엄들〉 3차 티켓오픈 1/7 15:00 · 1/26~2/14 (ev-ws-open3)
   3) 〈피장파장의 오류〉 캐스팅 변경 — 12/31 20:00 우소금 역 신은호→송정훈 (ev-pp-cast1231) + performances 1회차 캐스팅 수정
   4) 〈B사감: 악당의 러브레터〉 트레일러 영상 공유 이벤트 ~1/10 (ev-bsagam-trailer)
   5) 〈미안해 아빠〉 3차 티켓오픈 12/31 14:00 · 2/2~3/1 (ev-ma-open3) — IG 전용 순환(offset 25~49) NOL 상품 상세 오픈예정 안내 확인
  갱신
   6) 〈도둑맞은 책〉 재관람 카드 입고 및 변경 안내 (ev-book-stamp-card)
   7) 〈포쉬〉 크리스마스 소원트리 이벤트 당첨자 발표 일정 변경 1/6 (ev-pos-xmastree)
- 제외(비이벤트·기준 제외): 〈슛 더 크로우〉 N과 S 영상 · 국립국악관현악단 2027 신년음악회(카탈로그 외) ·
  국립정동극장 〈철물이굿〉(카탈로그 외) · EMK 멤버십 3기(상시) · 〈얼음나무 숲〉 외부 계단·폭설 안내 ·
  티켓링크 YEAR-END-PARTY 럭키드로우 시간 변경(예매처 행사) · 〈윌리엄과 윌리엄의 윌리엄들〉 공연 사진 공개 3건 ·
  〈워더링하이츠〉 모션 포스터 4건 · 〈미드나잇〉 MIDNIGHT DAY 공연 시간 안내 · 〈B사감〉 트레일러 영상 공개 ·
  〈꽃의 비밀〉 교통 통제 안내

사용: python3 scripts/apply-v4-28.py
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
STAMP = '2026-12-31T07:50:00.000Z'

HS_ID = 'show_cat_k-pf306851'
WS_ID = 'show_cat_wilsam'
PP_ID = 'show_cat_k-pf305019'
BS_ID = 'show_cat_bsagam'
MA_ID = 'show_cat_k-pf304403'
BOOK_ID = 'show_cat_k-pf306492'
POS_ID = 'show_cat_k-pf302924'

X_HS_GREET = 'https://x.com/gleam__company/status/2138494423759778265'
X_WS_OPEN3 = 'https://x.com/thebestplays/status/2138515497415000436'
X_WS_SEAT = 'https://x.com/thebestplays/status/2138515499067506837'
X_PP_CAST = 'https://x.com/kontentz/status/2138530617721803226'
X_BS_TRAILER = 'https://x.com/mbz_company/status/2138533526140031068'
X_BOOK_CARD = 'https://x.com/mhicon_musical/status/2138534010372685909'
X_POS_TREE = 'https://x.com/doublek_ent/status/2138500396876206084'
NOL_MA = 'https://nol.yanolja.com/ticket/products/26015035'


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


HS_NEWYEAR_GREET = {
    'id': 'ev-hs-newyear-greet',
    'title': '새해맞이 배웅회 (12/31~1/3)',
    'place': '예스24아트원 2관',
    'timeText': '진행 회차 12/31(목)~1/3(일) · 공연 종료 후',
    'desc': '하트셉수트와 아문의 깜짝 새해맞이 배웅회 — 2026년의 마지막과 2027년의 시작을 기념해 공연 종료 후 함께 따뜻한 인사를 나누는 시간 · 진행 회차 12/31(목)~1/3(일) · 이벤트 참여를 원하시는 분은 공연 종료 후 객석에서 대기, 스태프 안내에 따라 객석 2층에서 객석 1층 순으로 뒷열부터 순차적으로 퇴장하며 진행 · 사진/영상 촬영 및 녹음 가능(원활한 이동 동선 확보를 위해 로비 및 계단에서의 대기 불가) · 배웅회 진행 시 출연진에게 직접 선물 및 편지 등 물품 전달 불가 — 선물·편지는 MD부스를 통해 전달 · 원활한 이벤트 진행을 위해 공연 종료 후 엘리베이터 이용 불가(거동이 불편하신 분은 스태프가 별도로 퇴장을 도움) · MD부스는 이벤트 진행과 상관없이 공연 종료 후 10분간 진행 · 모두의 안전을 위해 현장 스태프의 안내에 따라 질서 유지에 협조, 당일 현장 상황에 따라 운영 방식이 변경될 수 있음 (공식 X @gleam__company 12/31 13:36 게시 이미지 판독)',
    'url': X_HS_GREET,
    'sourceUrl': X_HS_GREET,
    **daterange(days('2026-12-31', '2027-01-03')),
    'claimable': False,
}

WS_OPEN3 = {
    'id': 'ev-ws-open3',
    'title': '3차 티켓오픈 (1/26~2/14)',
    'place': '예스24티켓·티켓링크·연극열전 홈페이지',
    'timeText': '2027-01-07(목) 15:00 오픈 · 오픈 회차 2027-01-26(화)~02-14(일)',
    'desc': '3rd TICKET OPEN — 오픈 2027-01-07(목) 15:00 · 오픈 회차 2027-01-26(화)~02-14(일) · 예매처 예스24티켓·티켓링크·연극열전 홈페이지(네이버 예약 및 각 예매처 글로벌 페이지에서도 구매 가능 · 네이버 예약은 예스24티켓 좌석과 연동 판매) · 1/26(화)·1/27(수) 20:00 공연은 전관 행사로 인해 추후 별도 오픈 예정 · 좌석배치도 별도 공지(판매보류석 A열 1·20번 · Q열 6~10번 — 추후 극장 리허설을 통해 시야 확인 후 오픈될 수 있음 · 예매처별 배정석 수시 변동) · R석 70,000원 / S석 50,000원 · 만 10세 이상(2027년 기준 2017년생부터 관람 가능) · 러닝타임 약 100분(인터미션 없음) · 문의 (주)연극열전 02-766-6007 (공식 X @thebestplays 12/31 15:00 게시 이미지 2장·좌석배치도 판독)',
    'url': X_WS_OPEN3,
    'sourceUrl': X_WS_OPEN3,
    'openUrl': X_WS_OPEN3,
    **daterange(['2027-01-07']),
    'claimable': False,
}

PP_CAST1231 = {
    'id': 'ev-pp-cast1231',
    'title': '캐스팅 변경 — 12/31 20:00 우소금 역 (신은호→송정훈)',
    'place': '브릭스씨어터',
    'timeText': '12/31(목) 20:00 회차',
    'desc': '12/31(목) 20:00 공연 캐스팅 변경 — 우소금 역 신은호 배우의 건강상의 사유로 송정훈 배우로 변경 · 캐스팅 변경으로 인한 취소 및 환불을 원하시는 경우 예매처 고객센터를 통해 공연 시작 전까지 수수료 없이 취소 가능 · 12/31(목) 공연의 미수령 티켓에 한하여 취소 수수료 없이 일괄 취소 처리 예정 · 예매페이지에서 직접 취소하실 경우 수수료가 부과될 수 있으니 유의 · 스페셜 스탬프의 경우 기존 캐스트와 함께 변경된 캐스트 배우 도장으로도 지정하여 날인 가능 (공식 X @kontentz 12/31 16:00 게시 이미지 판독)',
    'url': X_PP_CAST,
    'sourceUrl': X_PP_CAST,
    **daterange(['2026-12-31']),
    'times': ['20:00'],
    'session': 'evening',
    'claimable': False,
}

BS_TRAILER = {
    'id': 'ev-bsagam-trailer',
    'title': '트레일러 영상 공유 이벤트 (~1/10)',
    'place': '엠비제트컴퍼니 공식 X (@mbz_company)',
    'timeText': '이벤트 기간 ~1/10(일) · 당첨자 발표 1/12(화)',
    'desc': '뮤지컬 <B사감: 악당의 러브레터> 트레일러 영상을 SNS에 공유해 주신 분들 중 추첨을 통해 7분께 배우 친필 엽서 1장과 프로필 촬영장 폴라로이드 2종 세트(캐릭터 별 1종씩 구성)를 선물 · 참여 방법: ① 엠비제트컴퍼니 공식 X(@mbz_company) 팔로우 ② 공연 트레일러 영상 리트윗 후 본 게시물에 응원 메시지 남기기 · 공개 계정으로만 참여 가능 · 당첨자는 개별 안내 · 엽서 및 폴라로이드는 전체 출연진 중 랜덤으로 증정 (공식 X @mbz_company 12/31 16:11 게시 이미지 판독)',
    'url': X_BS_TRAILER,
    'sourceUrl': X_BS_TRAILER,
    **daterange(days('2026-12-31', '2027-01-10')),
    'claimable': False,
}

MA_OPEN3 = {
    'id': 'ev-ma-open3',
    'title': '3차 티켓오픈 (2/2~3/1)',
    'place': 'NOL 티켓',
    'timeText': '2026-12-31(목) 14:00 오픈 · 오픈 회차 2027-02-02(화)~03-01(월)',
    'desc': '3차 티켓오픈 — 오픈 2026-12-31(목) 14:00 · 오픈 회차 2027-02-02(화)~03-01(월) · 예매처 NOL 티켓 26015035 상품 상세 오픈예정 안내 (캐스팅 스케줄 미공개)',
    'url': NOL_MA,
    'sourceUrl': NOL_MA,
    **daterange(['2026-12-31']),
    'claimable': False,
}

BOOK_CARD_ADD = ' · 12/31 재관람 카드 신규 입고 안내 — 기존에 소지하고 계신 재관람 카드를 MD부스에 제출해 주시면 누적 적립 내역을 반영하여 신규 재관람 카드로 교환해 드립니다 · 원활한 교환을 위해 기존 재관람 카드를 반드시 지참해 주시기 바라며, 교환 시 제출해주신 기존 재관람 카드는 폐기됩니다 (공식 X @mhicon_musical 12/31 16:13 게시 이미지 판독)'

POS_TREE_ADD = ' · 12/31 당첨자 발표 일정 변경 안내 — 12/30(수) 공연 취소로 인해 예정되어 있던 당첨자 추첨이 진행되지 못해 당첨자 발표가 1월 6일(수)로 연기 (공식 X @doublek_ent 12/31 14:00 게시 이미지 판독)'

CHANGELOG = (
    '   v4 · 28차 수정 — 🎭 2026-12-31 16시 공계 정기 확인(12/31 13:00:03 KST 이후 · 59계정 확인 · xsearch 2패스): 신규 이벤트 5건·갱신 2건·캐스팅 1회차 수정 — '
    '〈하트셉수트〉 새해맞이 배웅회 12/31~1/3(ev-hs-newyear-greet) · '
    '〈윌리엄과 윌리엄의 윌리엄들〉 3차 티켓오픈 1/7 15:00·오픈 회차 1/26~2/14(ev-ws-open3 · 1/26·1/27 20:00 전관 별도 오픈) · '
    '〈피장파장의 오류〉 캐스팅 변경 12/31 20:00 우소금 역 신은호→송정훈(ev-pp-cast1231 · 회차 캐스팅 수정) · '
    '〈B사감: 악당의 러브레터〉 트레일러 영상 공유 이벤트 ~1/10(ev-bsagam-trailer) · '
    '〈미안해 아빠〉 3차 티켓오픈 12/31 14:00·2/2~3/1(ev-ma-open3 · IG 전용 순환 NOL 상품 상세 확인) · '
    '갱신 — 〈도둑맞은 책〉 재관람 카드 입고·교환 안내(ev-book-stamp-card) · 〈포쉬〉 크리스마스 소원트리 당첨자 발표 1/6 연기(ev-pos-xmastree) · sw ymv4-v28\n'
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
    assert before_events == 5236, before_events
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

    add(HS_ID, '하트셉수트', [HS_NEWYEAR_GREET])
    add(WS_ID, '윌리엄과 윌리엄의 윌리엄들', [WS_OPEN3])
    add(PP_ID, '피장파장의 오류', [PP_CAST1231])
    add(BS_ID, 'B사감: 악당의 러브레터', [BS_TRAILER])
    add(MA_ID, '미안해 아빠', [MA_OPEN3])

    # 갱신 1 — 도둑맞은 책 재관람 적립 카드
    sh = shows[BOOK_ID]
    assert sh['title'] == '도둑맞은 책'
    e = find(BOOK_ID, 'ev-book-stamp-card')
    assert '재관람 카드 신규 입고' not in e['desc']
    e['desc'] = e['desc'] + BOOK_CARD_ADD
    e['url'] = X_BOOK_CARD
    e['sourceUrl'] = X_BOOK_CARD
    sh['updatedAt'] = STAMP

    # 갱신 2 — 포쉬 크리스마스 소원트리 당첨자 발표 연기
    sh = shows[POS_ID]
    assert sh['title'] == '포쉬'
    e = find(POS_ID, 'ev-pos-xmastree')
    assert '당첨자 발표 12/31(목)' in e['timeText']
    e['timeText'] = e['timeText'].replace('당첨자 발표 12/31(목)', '당첨자 발표 1/6(수)')
    assert '당첨자 발표 일정 변경' not in e['desc']
    e['desc'] = e['desc'] + POS_TREE_ADD
    e['url'] = X_POS_TREE
    e['sourceUrl'] = X_POS_TREE
    sh['updatedAt'] = STAMP

    # performances 캐스팅 수정 — 피장파장의 오류 12/31 20:00 우소금 역 신은호 → 송정훈
    sh = shows[PP_ID]
    assert sh['title'] == '피장파장의 오류'
    hit = 0
    for p in sh['performances']:
        if p['date'] == '2026-12-31' and p['time'] == '20:00':
            assert p['cast'] == ['박준형', '신은호', '장준영', '남도윤'], p['cast']
            p['cast'] = ['박준형', '송정훈', '장준영', '남도윤']
            hit += 1
    assert hit == 1, hit
    sch = sh.get('schedule') or {}
    assert '12/31 20:00 우소금 역' not in (sch.get('note') or '')
    sch['note'] = (sch.get('note') or '') + ' · 12/31 16:00 캐스팅 변경 공지(공식 X @kontentz 2138530617721803226) — 12/31(목) 20:00 우소금 역 신은호→송정훈 (performances 반영)'
    sh['schedule'] = sch

    # 미안해 아빠 schedule.note — 3차 티켓오픈 안내
    sh = shows[MA_ID]
    sch = sh.get('schedule') or {}
    assert '3차 티켓오픈' not in (sch.get('note') or '')
    sch['note'] = (sch.get('note') or '') + ' · 12/31 14:00 3차 티켓오픈(2027-02-02~03-01) NOL 26015035 오픈예정 안내 확인 — 캐스팅 스케줄 미공개(performances 12/15~1/31 유지)'
    sh['schedule'] = sch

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

    # ---------- notice-index 재생성 ----------
    r = subprocess.run([sys.executable, os.path.join(ROOT, 'scripts', 'build-notice-index.py')],
                       cwd=ROOT, capture_output=True, text=True)
    print(r.stdout.strip())
    if r.returncode != 0:
        print(r.stderr.strip())
        raise SystemExit(r.returncode)

    # ---------- 버전 v4 · 28차 ----------
    guide = read(GUIDE)
    old_foot = '<span class="ver">연뮤 정산판 v4 · 27차 수정</span>'
    assert guide.count(old_foot) == 1, guide.count(old_foot)
    guide = guide.replace(old_foot, '<span class="ver">연뮤 정산판 v4 · 28차 수정</span>')
    write(GUIDE, guide)

    index = read(INDEX)
    assert index.count('연뮤 정산판 v4 · 27차 수정') == 1, index.count('연뮤 정산판 v4 · 27차 수정')
    assert index.count('?v=ymv4-v27') == 2, index.count('?v=ymv4-v27')
    index = index.replace('연뮤 정산판 v4 · 27차 수정', '연뮤 정산판 v4 · 28차 수정').replace('?v=ymv4-v27', '?v=ymv4-v28')
    write(INDEX, index)

    app = read(APP)
    assert app.count('./settle-png.js?v=ymv4-v27') == 1, app.count('./settle-png.js?v=ymv4-v27')
    app = app.replace('./settle-png.js?v=ymv4-v27', './settle-png.js?v=ymv4-v28')
    write(APP, app)

    swf = read(SW)
    assert swf.count("const CACHE_VERSION = 'ymv4-v27';") == 1
    swf = swf.replace("const CACHE_VERSION = 'ymv4-v27';", "const CACHE_VERSION = 'ymv4-v28';")
    anchor = '   v4 · 27차 수정 — 🎁'
    assert swf.count(anchor) == 1, swf.count(anchor)
    swf = swf.replace(anchor, CHANGELOG + anchor, 1)
    write(SW, swf)

    print('v4 · 28차 반영 완료 — 신규 이벤트 5 · 갱신 2 · 캐스팅 1회차 수정 · 회차 변동 0')
    print(' events', before_events, '→', after_events, '| claimable 태그', before_claim, '→', after_claim,
          '| 회차', before_perf, '→', after_perf)


if __name__ == '__main__':
    main()
