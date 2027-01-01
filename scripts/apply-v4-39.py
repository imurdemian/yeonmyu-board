#!/usr/bin/env python3
"""v4 · 39차 — 2027-01-01 13:00 KST 정기 공계 확인 + IG 전용 순환 offset 25~49

- 공식 X 연결 54계정 + 준공식 5계정(@nhn_ticketlink · @culture9uide · @MJ_Starfish ·
  @showplay_act · @kwaksunyoung511) + 예매처 @_Timeticket = 60계정
  · 2027-01-01 10:06:00 KST(01:06:00 UTC) 이후 게시물 확인 · xsearch 2패스(pass1 0회전/5계정 ·
    pass2 30회전/5계정 · since 2026-12-31) + 0건 29계정 무필터 재확인 + 전관 키워드 4종
    → 합집합 기준 이후 16건 · 신규 이벤트 1건(〈설강화〉 캐스팅 보드 증정)
- IG 전용 순환 offset 25~49(25편 · 인스타그램 로그인 없음): NOL 상품 공지·casting API ·
  티켓링크 상품 공지사항·할인정보 이미지 대조
  1) 〈미세스 다웃파이어〉 1/1(금) 14:00·19:00 미란다 박혜나 → 장은아 (ev-mmd-cast0101 · 회차 2건 수정)
  2) 〈미세스 다웃파이어〉 해피 뉴 이어 타임세일 — R/S/A석 40% (ev-mmd-nytimesale)
  3) 〈미안해 아빠〉 1/23(토) 14:00·17:00 방씨 엄대 → 이재원 (누락분 회차 2건 정정)
  4) 〈라이어 1탄 (1관)〉 1월 캐스팅 변경 공지 → schedule.note 기록(1월 회차 미반영 유지)

사용: python3 scripts/apply-v4-39.py
"""
import io
import json
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'catalog', 'shows.json')
INDEX = os.path.join(ROOT, 'index.html')
GUIDE = os.path.join(ROOT, 'guide.html')
SW = os.path.join(ROOT, 'sw.js')
APP = os.path.join(ROOT, 'js', 'app.js')
STAMP = '2027-01-01T04:30:00.000Z'

SGH_ID = 'show_cat_k-pf304882'
MMD_ID = 'show_cat_k-pf302677'
APA_ID = 'show_cat_k-pf304403'
LIAR_ID = 'show_cat_k-pf255313'

X_SGH_CASTBOARD = 'https://x.com/pj_deboun/status/2138832605344628847'
NOL_MMD = 'https://nol.yanolja.com/ticket/products/26014015'
TL_MMD = 'https://www.ticketlink.co.kr/product/66039'

SGH_CASTBOARD = {
    'id': 'ev-sgh-castboard',
    'title': '캐스팅 보드 증정 — 배우별 마지막 공연 무대 인사 추첨',
    'place': '큐씨어터',
    'timeText': '1/3(일) 14:00·18:00 · 1/9(토) 15:00·19:00 · 1/10(일) 14:00·18:00 회차',
    'desc': '각 배우의 마지막 공연 무대 인사 중 추첨을 통해 유료 예매자 대상으로 캐스팅 보드 증정 · '
            '진행 회차·해당 배우: 1/3(일) 14:00 조우겸 · 1/3(일) 18:00 임지수 · '
            '1/9(토) 15:00 서윤지·신수진·서지우 · 1/9(토) 19:00 김준우·박예은·이주원 · '
            '1/10(일) 14:00 곽민주·강유희·우지한·서원 · 1/10(일) 18:00 차유진·주이진·권혁·유희재·장윤석 · '
            '한유현·미유키·아키라 역의 배우는 2종, 리쿠·마코토 역의 배우는 1종으로 증정 · '
            '당첨자는 공연 종료 후 적립 부스에서 수령 가능 · 당첨자가 현장에 없을 경우 재추첨 · '
            '배우별 마지막 공연 회차는 공연 종료 후 5분간만 캐스팅 보드 촬영 가능(그 이후에는 게시 불가) · '
            '(공식 X @pj_deboun 2027-01-01 12:00 게시 이미지 판독)',
    'url': X_SGH_CASTBOARD,
    'sourceUrl': X_SGH_CASTBOARD,
    'dates': ['2027-01-03', '2027-01-09', '2027-01-10'],
    'dateStart': '2027-01-03',
    'dateEnd': '2027-01-10',
    'times': ['14:00', '15:00', '18:00', '19:00'],
    'claimable': True,
}

MMD_CAST0101 = {
    'id': 'ev-mmd-cast0101',
    'title': '캐스팅 변경 — 1/1(금) 14:00·19:00 미란다 (박혜나→장은아)',
    'place': 'GS아트센터',
    'timeText': '1/1(금) 14:00 · 19:00',
    'desc': '미란다 役 박혜나 배우의 건강상의 이유로 캐스팅 변경 — '
            '1/1(금) 14:00 박혜나 → 장은아 · 1/1(금) 19:00 박혜나 → 장은아 · '
            '캐스팅 변경으로 인한 예매 취소·환불은 기예매자 대상 안내 문자 발송 시점 이후부터 1/1(금) 11:00까지 수수료 없이 가능'
            '(12/31(목) 오후 2시 이전 예매자에 한함) · 해당 일시 이후에는 환불 불가 · '
            'NOL 26014015 상품 공지(castingInfo) · 티켓링크 66039 상품 공지사항 (2027-01-01 확인)',
    'url': NOL_MMD,
    'sourceUrl': NOL_MMD,
    'dates': ['2027-01-01'],
    'dateStart': '2027-01-01',
    'dateEnd': '2027-01-01',
    'times': ['14:00', '19:00'],
    'claimable': False,
}

MMD_NYTS = {
    'id': 'ev-mmd-nytimesale',
    'title': '해피 뉴 이어 타임세일 — R/S/A석 40%',
    'place': 'GS아트센터',
    'timeText': '판매 12/28(월) 10:00~1/4(월) 23:59 · 적용 1/1(금)~1/10(일) 저녁 공연',
    'desc': '해피 뉴 이어 타임세일 — R/S/A석 40% 할인 · '
            '진행 기간 2026.12.28(월) 10:00~2027.1.4(월) 23:59 · '
            '적용 공연 2027.1.1(금)~1.10(일) (단, 기간 내 저녁 공연에 한함) · '
            '예매 시 「해피 뉴 이어 타임세일」 권종 선택 · 잔여석에 한함(1인 4매) · '
            '티켓링크 66039 할인정보 이미지(2026-12-28 게시) · NOL 26014015 (2027-01-01 확인)',
    'url': TL_MMD,
    'sourceUrl': TL_MMD,
    'dates': ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31',
              '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04'],
    'dateStart': '2026-12-28',
    'dateEnd': '2027-01-04',
    'session': 'evening',
    'times': ['19:00', '19:30'],
    'claimable': False,
}

CHANGELOG = (
    '   v4 · 39차 수정 — 🎭 2027-01-01 13시 공계 정기 확인(01-01 10:06 KST 이후 · 60계정 · xsearch 2패스) + '
    'IG 전용 순환 offset 25~49: 신규 이벤트 3건·캐스팅 4회차 수정 — '
    '〈설강화〉 캐스팅 보드 증정(ev-sgh-castboard · 1/3·1/9·1/10 마지막 공연 무대 인사 추첨 · claimable) · '
    '〈미세스 다웃파이어〉 1/1 14:00·19:00 미란다 캐스팅 변경(ev-mmd-cast0101 · 박혜나→장은아 · 회차 2건 수정) · '
    '해피 뉴 이어 타임세일 R/S/A석 40%(ev-mmd-nytimesale · 판매 12/28~1/4 · 적용 1/1~1/10 저녁 공연 · IG 순환 티켓링크 66039 할인정보) · '
    '〈미안해 아빠〉 1/23 14:00·17:00 방씨 엄대→이재원(누락분 회차 2건 정정) · 〈라이어 1탄 (1관)〉 1월 캐스팅 변경 공지 schedule.note 기록 · sw ymv4-v39\n'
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
    assert before_events == 3781, before_events
    assert before_perf == 22634, before_perf

    all_ids = {e['id'] for s in data['shows'] for e in s.get('events', [])}
    for ev in (SGH_CASTBOARD, MMD_CAST0101, MMD_NYTS):
        assert ev['id'] not in all_ids, ev['id']
        all_ids.add(ev['id'])

    # ── 1) 〈설강화〉 캐스팅 보드 증정 ──
    sgh = shows[SGH_ID]
    assert sgh['title'] == '설강화', sgh['title']
    perf_keys = {(p['date'], p['time']): p for p in sgh['performances']}
    for dt, tm, names in (
        ('2027-01-03', '14:00', ['조우겸']),
        ('2027-01-03', '18:00', ['임지수']),
        ('2027-01-09', '15:00', ['서윤지', '신수진', '서지우']),
        ('2027-01-09', '19:00', ['김준우', '박예은', '이주원']),
        ('2027-01-10', '14:00', ['곽민주', '강유희', '우지한', '서원']),
        ('2027-01-10', '18:00', ['차유진', '주이진', '권혁', '유희재', '장윤석']),
    ):
        p = perf_keys.get((dt, tm))
        assert p is not None, (dt, tm)
        for n in names:
            assert n in p['cast'], (dt, tm, n, p['cast'])
    sgh['events'].append(SGH_CASTBOARD)
    sch = sgh.get('schedule') or {}
    assert '캐스팅 보드 증정' not in (sch.get('note') or '')
    sch['note'] = (sch.get('note') or '') + \
        ' · 1/1(금) 12:00 캐스팅 보드 증정 공지(공식 X @pj_deboun) — 배우별 마지막 공연 무대 인사 추첨 · 1/3·1/9·1/10 6회차(이미지 배우가 전 회차 performances 캐스트와 일치 확인)'
    sgh['schedule'] = sch
    sgh['updatedAt'] = STAMP

    # ── 2) 〈미세스 다웃파이어〉 1/1 14:00·19:00 미란다 박혜나 → 장은아 ──
    mmd = shows[MMD_ID]
    assert mmd['title'] == '미세스 다웃파이어', mmd['title']
    assert '장은아' in mmd['castRoles']['미란다']
    hit = 0
    for p in mmd['performances']:
        if p['date'] == '2027-01-01' and p.get('time') in ('14:00', '19:00'):
            cast = p['cast']
            assert cast[1] == '박혜나', cast
            cast[1] = '장은아'
            hit += 1
    assert hit == 2, hit
    mmd['events'].append(MMD_CAST0101)
    mmd['events'].append(MMD_NYTS)
    sch = mmd.get('schedule') or {}
    assert '박혜나→장은아' not in (sch.get('note') or '')
    sch['note'] = (sch.get('note') or '') + \
        ' · 1/1(금) 14:00·19:00 미란다 캐스팅 변경(박혜나→장은아, 배우 건강상 사유 — NOL 26014015·티켓링크 66039 상품 공지) · ' \
        '티켓링크 66039 할인정보 「해피 뉴 이어 타임세일」(R/S/A석 40% · 판매 2026.12.28 10:00~2027.1.4 23:59 · 적용 1/1~1/10 저녁 공연 · 잔여석 한함 1인 4매) 반영 · ' \
        '완다 역 1/2 19:00·1/6 19:30·1/10 14:00 은 티켓링크 출연 일정(김아영)과 NOL casting API(윤사봉) 표기가 달라 공지가 없어 기존값 유지(2027-01-01 확인)'
    mmd['schedule'] = sch
    mmd['updatedAt'] = STAMP

    # ── 3) 〈미안해 아빠〉 1/23 14:00·17:00 방씨 엄대 → 이재원 ──
    apa = shows[APA_ID]
    assert apa['title'] == '미안해 아빠', apa['title']
    assert '이재원' in apa['castRoles']['방씨']
    hit = 0
    for p in apa['performances']:
        if p['date'] == '2027-01-23' and p.get('time') in ('14:00', '17:00'):
            cast = p['cast']
            assert cast[4] == '엄대', cast
            cast[4] = '이재원'
            hit += 1
    assert hit == 2, hit
    sch = apa.get('schedule') or {}
    assert '1/23(토) 14:00·17:00 방씨' not in (sch.get('note') or '')
    sch['note'] = (sch.get('note') or '') + \
        ' · 2027-01-01 재확인: NOL 26015035 캐스팅 변경 공지 누락분 반영 — 1/23(토) 14:00·17:00 방씨 엄대→이재원(공지·NOL casting API 일치)'
    apa['schedule'] = sch
    apa['updatedAt'] = STAMP

    # ── 4) 〈라이어 1탄 (1관)〉 1월 캐스팅 변경 공지 → schedule.note ──
    liar = shows[LIAR_ID]
    assert liar['title'] == '라이어 1탄 (1관)', liar['title']
    sch = liar.get('schedule') or {}
    assert '1/2(토) 16:30·19:00 바비' not in (sch.get('note') or '')
    sch['note'] = (sch.get('note') or '') + \
        ' · 2027-01-01 확인: NOL 24017527 캐스팅 변경 공지(castingInfo) — 1/2(토) 16:30·19:00 바비 손준표→문진성 · ' \
        '1/8(금) 16:30·19:30 스탠리 윤지용→권오율 · 1/8(금) 16:30 메리 정명기→문서윤 · 1/21(목) 16:30 메리 문서윤→정명기 · ' \
        '1/16(토) 14:00 바바라 김결이→이미선 · 1/17(일) 13:30·16:00 바바라 이미선→김결이 · 1/22(금) 16:30·19:30 바바라 김결이→이미선 · ' \
        '1/29(금) 16:30·19:30 바바라 이미선→김결이 (카탈로그 1월 회차 미반영 유지 — performances 는 12/15~12/31)'
    liar['schedule'] = sch
    liar['updatedAt'] = STAMP

    after_events = sum(len(s.get('events', [])) for s in data['shows'])
    after_claim = sum(1 for s in data['shows'] for e in s.get('events', []) if 'claimable' in e)
    after_perf = sum(len(s.get('performances', [])) for s in data['shows'])
    assert after_events == before_events + 3, (before_events, after_events)
    assert after_claim == before_claim + 3, (before_claim, after_claim)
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

    # ---------- 버전 v4 · 39차 ----------
    guide = read(GUIDE)
    old_foot = '<span class="ver">연뮤 정산판 v4 · 38차 수정</span>'
    assert guide.count(old_foot) == 1, guide.count(old_foot)
    guide = guide.replace(old_foot, '<span class="ver">연뮤 정산판 v4 · 39차 수정</span>')
    write(GUIDE, guide)

    index = read(INDEX)
    assert index.count('연뮤 정산판 v4 · 38차 수정') == 1, index.count('연뮤 정산판 v4 · 38차 수정')
    assert index.count('?v=ymv4-v38') == 2, index.count('?v=ymv4-v38')
    index = index.replace('연뮤 정산판 v4 · 38차 수정', '연뮤 정산판 v4 · 39차 수정').replace('?v=ymv4-v38', '?v=ymv4-v39')
    write(INDEX, index)

    app = read(APP)
    assert app.count('./settle-png.js?v=ymv4-v38') == 1, app.count('./settle-png.js?v=ymv4-v38')
    app = app.replace('./settle-png.js?v=ymv4-v38', './settle-png.js?v=ymv4-v39')
    write(APP, app)

    swf = read(SW)
    assert swf.count("const CACHE_VERSION = 'ymv4-v38';") == 1
    swf = swf.replace("const CACHE_VERSION = 'ymv4-v38';", "const CACHE_VERSION = 'ymv4-v39';")
    anchor = '   v4 · 38차 수정 — 🎭'
    assert swf.count(anchor) == 1, swf.count(anchor)
    swf = swf.replace(anchor, CHANGELOG + anchor, 1)
    write(SW, swf)

    print('v4 · 39차 반영 완료 — 신규 이벤트 3 · 캐스팅 4회차 수정 · 회차 변동 0')
    print(' events', before_events, '→', after_events, '| claimable 태그', before_claim, '→', after_claim,
          '| 회차', before_perf, '→', after_perf)


if __name__ == '__main__':
    main()
