#!/usr/bin/env python3
"""v4 · 15차 — 2026-12-30 10:00 KST 정기 공계 확인

- 공식 X 연결 공연중·공연예정 54계정 + 준공식 2계정(@nhn_ticketlink · @culture9uide) = 56계정
  · 2026-12-30 00:28 KST(2026-12-29 15:28 UTC) 이후 게시물 확인
  · xsearch 4패스(pass1 10:06~10:08 · pass2 10:10~10:12 · pass3 10:13~10:15 · pass4 10:19~10:21 KST · 56/56계정 × 4)
  · zero-result 30계정 무필터 최신글 교차 확인 → 기간 내 신규 게시 없음(real_wildwild만 0건 노출)
  · api.fxtwitter.com으로 후보 7건 원문·첨부 이미지 6장 판독
  · 전관 키워드(피처링 티켓오픈·그래이공·슈가데이·링크스페셜데이) 검색 → 신규 전관 공지 없음
- 반영 2건(신규 이벤트 2 · 갱신 0 · 회차 변경 0):
  1) 〈스위니토드〉 WISH PIE 댓글 이벤트 (공식 X @od_musical 12/30 10:00 · 2138077639504281765)
     → ev-sw-wishpie (12/30~1/5 · 발표 1/8 · MD 스트레스볼 10명 추첨 · 공연장 수령 · claimable false)
  2) 〈모차르트!〉 2027 EMK MUSICAL LINE UP 기대평 이벤트 (공식 X @emk_musical 12/30 09:02 · 2138063169201557949)
     → ev-mzr-lineup-review (12/30~2027-01-06 · 발표 1/8 · 플랫폼별 4명(작품별 1명) · 관람권 1인 2매 · claimable false)
- 제외 5건:
  · 〈수레바퀴 아래서〉 당일 할인 안내(@nepcontents 12/30 09:01 · 2138062969556828552 · 12/31 20:00·1/1 18:00 전석 50%) → 당일 할인 제외
  · 〈인트라 무로스〉 LAST TICKET OPEN D-day(@mbz_company 12/30 10:02 · 2138078250266149167) → ev-intra-lastopen 기반영(선예매 12/30 11:00 · 일반 12/31 13:00 · 무통장 입금 제한 기재)
  · 2027 EMK MUSICAL LINE UP 공개(@emk_musical 12/30 09:00 · 2138062542920667301) → 비이벤트(라인업 발표)
  · 〈닥터 두리틀〉 코믹 영상(@drdolittle2026 12/30 10:00 · 2138077620910579728) → 비이벤트

사용: python3 scripts/apply-v4-15.py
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
STAMP = '2026-12-30T01:35:00.000Z'

SWEENEY_ID = 'show_cat_sweeney'
MOZART_ID = 'show_cat_k-pf308634'

X_SW_WISHPIE = 'https://x.com/od_musical/status/2138077639504281765'
X_MZR_LINEUP = 'https://x.com/emk_musical/status/2138063169201557949'


def days(a, b):
    d0 = date.fromisoformat(a)
    d1 = date.fromisoformat(b)
    out = []
    cur = d0
    while cur <= d1:
        out.append(cur.isoformat())
        cur += timedelta(days=1)
    return out


SW_WISHPIE = {
    'id': 'ev-sw-wishpie',
    'title': 'WISH PIE 댓글 이벤트 — MD 스트레스볼 추첨 (10명)',
    'place': '온라인 (X·인스타그램)',
    'timeText': '12/30(수)~1/5(화) · 당첨자 발표 1/8(금)',
    'desc': '2027년에 이루고자 하는 목표와 소망을 파이 이름으로 지어 나만의 WISH PIE를 댓글로 주문하는 댓글 이벤트 · 추첨을 통해 총 10명에게 선물 증정 · 이벤트 일정 12/30(수)~1/5(화) · 당첨자 발표 1/8(금) · 당첨자 선물 26-27 뮤지컬 <스위니토드> MD 스트레스볼(10명) · 수령 방법 공연장 수령 · 인스타그램과 X 공동 진행 · 당첨자는 개별 DM 발송 예정 (공식 X @od_musical 12/30 10:00 게시 이미지 2장 판독)',
    'url': X_SW_WISHPIE,
    'sourceUrl': X_SW_WISHPIE,
    'dates': days('2026-12-30', '2027-01-05'),
    'dateStart': '2026-12-30',
    'dateEnd': '2027-01-05',
    'claimable': False,
}

MZR_LINEUP = {
    'id': 'ev-mzr-lineup-review',
    'title': '2027 EMK MUSICAL LINE UP 기대평 이벤트 — 관람권 추첨',
    'place': '온라인 (X·인스타그램)',
    'timeText': '12/30(수)~1/6(수) · 당첨자 발표 1/8(금)',
    'desc': '2027 EMK 뮤지컬 라인업 <모차르트!>·<프랑켄슈타인>·<몬테크리스토>·<벤허> 중 가장 기대되는 작품의 기대평을 인용 RT로 남기는 이벤트 · X·인스타그램 공동 진행 · 이벤트 기간 2026-12-30(수)~2027-01-06(수) · 당첨 인원 4명(작품별 1명 · 플랫폼별 인스타그램 4명·X 4명) · 당첨자 발표 2027-01-08(금) DM 개별 공지 · 당첨 경품 기대평을 작성한 2027 EMK 라인업 작품 공연 관람권(1인 2매) · 당첨된 작품의 관람권 제공(타 작품 변경 불가) · <모차르트!>는 아직 티켓이 오픈되지 않은 회차 중 관람 일정 선택 가능 · 중복 참여 시 아이디당 1회 응모 · 비공개 계정 제외 (공식 X @emk_musical 12/30 09:02 게시 이미지 판독)',
    'url': X_MZR_LINEUP,
    'sourceUrl': X_MZR_LINEUP,
    'dates': days('2026-12-30', '2027-01-06'),
    'dateStart': '2026-12-30',
    'dateEnd': '2027-01-06',
    'claimable': False,
}

CHANGELOG = (
    '   v4 · 15차 수정 — 🎭 2026-12-30 10시 공계 정기 확인(12/30 00:28 KST 이후 · 56계정 전원 확인 · xsearch 4패스): 신규 이벤트 2건 — '
    '〈스위니토드〉 WISH PIE 댓글 이벤트(ev-sw-wishpie · 12/30~1/5 · 발표 1/8 · MD 스트레스볼 10명 추첨 · 공연장 수령 · X·인스타그램 공동 · claimable false) · '
    '〈모차르트!〉 2027 EMK MUSICAL LINE UP 기대평 이벤트(ev-mzr-lineup-review · 12/30~1/6 · 발표 1/8 · 플랫폼별 4명(작품별 1명) · 2027 EMK 라인업 관람권 1인 2매 · claimable false) · '
    '제외 — 〈수레바퀴 아래서〉 당일 할인(12/31 20:00·1/1 18:00 전석 50%) · 〈인트라 무로스〉 LAST TICKET OPEN D-day(ev-intra-lastopen 기반영) · EMK 2027 라인업 공개 · 닥터 두리틀 코믹 영상 · sw ymv4-v15\n'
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

    # ---------- 1) 〈스위니토드〉 WISH PIE 댓글 이벤트 ----------
    sw = shows[SWEENEY_ID]
    assert sw['title'] == '스위니토드', sw['title']
    assert not any(e.get('id') == SW_WISHPIE['id'] for e in sw['events'])
    assert not any('WISH PIE' in (e.get('title') or '') for e in sw['events'])
    idx = next(i for i, e in enumerate(sw['events']) if e['id'] == 'ev-sw-jihyun')
    sw['events'].insert(idx, SW_WISHPIE)
    sw['updatedAt'] = STAMP

    # ---------- 2) 〈모차르트!〉 2027 EMK MUSICAL LINE UP 기대평 이벤트 ----------
    mzr = shows[MOZART_ID]
    assert mzr['title'] == '모차르트!', mzr['title']
    assert not any(e.get('id') == MZR_LINEUP['id'] for e in mzr['events'])
    assert not any('LINE UP' in (e.get('title') or '') for e in mzr['events'])
    mzr.setdefault('events', []).append(MZR_LINEUP)
    mzr['updatedAt'] = STAMP

    # ---------- 검증 ----------
    after_events = sum(len(s.get('events', [])) for s in data['shows'])
    after_claim = sum(1 for s in data['shows'] for e in s.get('events', []) if 'claimable' in e)
    after_perf = sum(len(s.get('performances', [])) for s in data['shows'])
    assert after_events == before_events + 2, (before_events, after_events)
    assert after_claim == before_claim + 2, (before_claim, after_claim)
    assert after_perf == before_perf, (before_perf, after_perf)

    data['updatedAt'] = STAMP
    with open(P, 'w', encoding='utf-8') as fh:
        json.dump(data, fh, ensure_ascii=False, indent=2)
        fh.write('\n')

    # ---------- 버전 v4 · 15차 ----------
    guide = read(GUIDE)
    old_foot = '<span class="ver">연뮤 정산판 v4 · 14차 수정</span>'
    assert guide.count(old_foot) == 1, guide.count(old_foot)
    guide = guide.replace(old_foot, '<span class="ver">연뮤 정산판 v4 · 15차 수정</span>')
    write(GUIDE, guide)

    index = read(INDEX)
    assert index.count('연뮤 정산판 v4 · 14차 수정') == 1, index.count('연뮤 정산판 v4 · 14차 수정')
    assert index.count('?v=ymv4-v14') == 2, index.count('?v=ymv4-v14')
    index = index.replace('연뮤 정산판 v4 · 14차 수정', '연뮤 정산판 v4 · 15차 수정').replace('?v=ymv4-v14', '?v=ymv4-v15')
    write(INDEX, index)

    app = read(APP)
    assert app.count('./settle-png.js?v=ymv4-v14') == 1, app.count('./settle-png.js?v=ymv4-v14')
    app = app.replace('./settle-png.js?v=ymv4-v14', './settle-png.js?v=ymv4-v15')
    write(APP, app)

    swf = read(SW)
    assert swf.count("const CACHE_VERSION = 'ymv4-v14';") == 1
    swf = swf.replace("const CACHE_VERSION = 'ymv4-v14';", "const CACHE_VERSION = 'ymv4-v15';")
    anchor = '   v4 · 14차 수정 — 🎭 2026-12-29 19·23시 미실행 보충 공계 확인'
    assert swf.count(anchor) == 1
    swf = swf.replace(anchor, CHANGELOG + anchor, 1)
    write(SW, swf)

    print('v4 · 15차 반영 완료 — 신규 이벤트 2 (ev-sw-wishpie · ev-mzr-lineup-review) · 회차 변경 0')
    print(' events', before_events, '→', after_events, '| claimable 태그', before_claim, '→', after_claim,
          '| 회차', before_perf, '→', after_perf)


if __name__ == '__main__':
    main()
