#!/usr/bin/env python3
"""v3 · 45차 — 2026-12-26 13시 공계 정기 확인 (2026-12-25 18:00 ~ 12-26 13:03 KST)

공식 X 연결 61편(고유 52계정) 전수 확인(xsearch 개별 52회)
→ 신규 이벤트 4건(〈앨런 튜링〉 3차 티켓오픈 + 이벤트 3건) + 〈인트라 무로스〉 마지막 티켓오픈 scheduleUrl 보강
→ performances 추가: 〈앨런 튜링〉 1/26~2/9 18회차(45→63) · 〈인트라 무로스〉 1/26~2/14 24회차(99→123)

〈바닷마을 다이어리〉 3차 티켓오픈 게시글 2건(13:01)은 게시 직후 삭제 확인(fxtwitter 404 · x.com 404 · 프로필 미노출 · 재검색 0건) → 미반영.

사용: python3 scripts/apply-v3-45.py
"""
import datetime
import io
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'catalog', 'shows.json')
STAMP = '2026-12-26T04:25:00.000Z'


def dlist(start, end):
    a = datetime.date.fromisoformat(start)
    b = datetime.date.fromisoformat(end)
    out = []
    while a <= b:
        out.append(a.isoformat())
        a += datetime.timedelta(days=1)
    return out


def ev(eid, title, place, time_text, desc, url, dates, claimable, session=None, times=None, extra=None):
    if isinstance(dates, str):
        if '~' in dates:
            s, e = dates.split('~')
            dates = dlist(s, e)
        else:
            dates = [dates]
    row = {
        'id': eid,
        'title': title,
        'place': place,
        'timeText': time_text,
        'desc': desc,
        'url': url,
        'sourceUrl': url,
        'dates': dates,
        'dateStart': dates[0],
        'dateEnd': dates[-1],
    }
    if session:
        row['session'] = session
    if times:
        row['times'] = times
    row['claimable'] = claimable
    for k, v in (extra or {}).items():
        row[k] = v
    return row


X = 'https://x.com/'
TURING_OPEN = X + 'HJCULTURE/status/2136659699202506914'
INTRA_SCHED = X + 'mbz_company/status/2136643219513655630'
INTRA_OPEN = X + 'mbz_company/status/2135964143563976803'

NEW = {
    'show_cat_k-pf304068': [  # 앨런 튜링
        ev('ev-al-open3', '3차 티켓오픈 (1/26~2/9)', '예스24·놀티켓',
           '12/29(화) 선예매 12:00~14:00 (예스24 단독) · 일반예매 16:00',
           '3차 티켓오픈 안내 · 오픈 회차 2027-01-26(화)~02-09(화) · 선예매 12/29(화) 12:00~14:00 예스24 단독(14:00부터 15:59까지 예매 작업시간으로 인해 모바일 예매 마감) · 일반예매 12/29(화) 16:00 예스24·놀티켓 · 조기예매 할인 25% · 무통장 입금 예매 제한 12/29(화) 12:00~12/31(목) 23:59 · 네이버 예약은 티켓오픈 후 시스템 적용까지 1일 정도 소요',
           TURING_OPEN, ['2026-12-29'], False),
        ev('ev-al-stamp-double3', '스페셜 스탬프 + 더블적립 (1/26~1/31)', '예스24아트원 1관',
           '1/26(화)~1/31(일)',
           '재관람 카드 적립 시 존 도장과 당일 출연배우의 스페셜 도장 중 선택하여 적립 가능(HJ멤버십 초대권은 재관람 적립 불가) · 적립부스 운영시간에 한해 적립 가능, 동일 회차 중복 날인 불가',
           TURING_OPEN, '2027-01-26~2027-01-31', False),
        ev('ev-al-blessley-card', '블레즐리파크 출입증 카드 증정 (2/2~2/6)', '예스24아트원 1관',
           '2/2(화)~2/6(토)',
           '유료 예매자 및 HJ멤버십 초대권 예매자에 한해 티켓 1매당 블레즐리파크 출입증 1개 증정',
           TURING_OPEN, '2027-02-02~2027-02-06', True),
        ev('ev-al-polaroid-0208', '폴라데이 (2/8~2/9)', '예스24아트원 1관',
           '2/8(월)~2/9(화)',
           '해당 회차 유료 예매자 및 HJ멤버십 초대권 예매자에 한해 티켓 1매당 폴라로이드 1매 증정 · 폴라로이드 사진은 당일 회차 출연진 중 랜덤 배정(배우 지정·선택·교환 불가) · 티켓 뒷면에 확인 도장',
           TURING_OPEN, '2027-02-08~2027-02-09', True),
    ],
}

# 앨런 튜링 — 3차 티켓오픈 CASTING SCHEDULE 이미지(1/26~2/9 · 2/1·2/7 공연 없음) 18회차
# cast 순서 [앨런 튜링, 존 그레이]
AL_PERFS = [
    ('2027-01-26', '20:00', ['주민진', '조훈']),
    ('2027-01-27', '20:00', ['유승현', '곽민수']),
    ('2027-01-28', '20:00', ['박규원', '조성윤']),
    ('2027-01-29', '20:00', ['유승현', '박두호']),
    ('2027-01-30', '15:00', ['주민진', '곽민수']),
    ('2027-01-30', '19:00', ['주민진', '조성윤']),
    ('2027-01-31', '14:00', ['박규원', '박두호']),
    ('2027-01-31', '18:00', ['유승현', '조훈']),
    ('2027-02-02', '20:00', ['유승현', '조성윤']),
    ('2027-02-03', '20:00', ['박규원', '조훈']),
    ('2027-02-04', '20:00', ['주민진', '박두호']),
    ('2027-02-05', '20:00', ['박규원', '곽민수']),
    ('2027-02-06', '14:00', ['유승현', '박두호']),
    ('2027-02-06', '18:00', ['유승현', '조훈']),
    ('2027-02-08', '14:00', ['주민진', '조성윤']),
    ('2027-02-08', '18:00', ['주민진', '조훈']),
    ('2027-02-09', '14:00', ['박규원', '박두호']),
    ('2027-02-09', '18:00', ['유승현', '곽민수']),
]

# 인트라 무로스 — 마지막 티켓오픈 CAST SCHEDULE 이미지(1/26~2/14 · 2/1·2/7·2/8 공연 없음) 24회차
# cast 순서 [앙쥬, 케빈, 알리스, 리샤르, 쟌느]
INTRA_PERFS = [
    ('2027-01-26', '20:00', ['오대석', '박두호', '이정화', '김재범', '이서현'], None),
    ('2027-01-27', '20:00', ['이석준', '정재환', '유낙원', '안창용', '한수림'], None),
    ('2027-01-28', '20:00', ['김도빈', '박두호', '이정화', '김재범', '오유민'], None),
    ('2027-01-29', '20:00', ['오대석', '최석진', '유낙원', '오정택', '한수림'], None),
    ('2027-01-30', '15:00', ['이석준', '정재환', '이정화', '김재범', '이서현'], None),
    ('2027-01-30', '19:00', ['이석준', '정재환', '이정화', '오정택', '이서현'], None),
    ('2027-01-31', '14:00', ['김도빈', '최석진', '유낙원', '안창용', '오유민'], None),
    ('2027-01-31', '18:00', ['김도빈', '최석진', '유낙원', '안창용', '오유민'], None),
    ('2027-02-02', '20:00', ['오대석', '박두호', '유낙원', '김재범', '한수림'], None),
    ('2027-02-03', '16:00', ['이석준', '최석진', '이정화', '오정택', '오유민'], None),
    ('2027-02-03', '20:00', ['김도빈', '박두호', '이정화', '안창용', '오유민'], None),
    ('2027-02-04', '20:00', ['이석준', '정재환', '유낙원', '김재범', '이서현'], None),
    ('2027-02-05', '20:00', ['김도빈', '최석진', '이정화', '오정택', '오유민'], None),
    ('2027-02-06', '15:00', ['오대석', '정재환', '유낙원', '안창용', '한수림'], None),
    ('2027-02-06', '19:00', ['오대석', '정재환', '유낙원', '김재범', '이서현'], None),
    ('2027-02-09', '14:00', ['오대석', '최석진', '이정화', '안창용', '오유민'], None),
    ('2027-02-09', '18:00', ['오대석', '최석진', '이정화', '안창용', '한수림'], None),
    ('2027-02-10', '20:00', ['이석준', '정재환', '유낙원', '김재범', '오유민'], None),
    ('2027-02-11', '20:00', ['김도빈', '박두호', '이정화', '오정택', '이서현'], None),
    ('2027-02-12', '20:00', ['오대석', '정재환', '유낙원', '김재범', '한수림'], None),
    ('2027-02-13', '15:00', ['이석준', '박두호', '이정화', '안창용', '이서현'], None),
    ('2027-02-13', '19:00', ['오대석', '최석진', '유낙원', '안창용', '오유민'], '막공'),
    ('2027-02-14', '14:00', ['이석준', '박두호', '이정화', '김재범', '한수림'], '막공'),
    ('2027-02-14', '18:00', ['김도빈', '정재환', '유낙원', '오정택', '이서현'], '막공'),
]

SCHED_UPDATE = {
    'show_cat_k-pf304068': (
        '2026.12.16 ~ 2027.02.09',
        ' · 3차 티켓오픈 CASTING SCHEDULE 이미지(공식 X 2136659699202506914, 2장)로 1/26~2/9 18회차 캐스팅 추가 반영(2/1·2/7 공연 없음 · 45→63회차)',
    ),
    'show_cat_intra': (
        '2026.11.10 ~ 2027.02.14',
        ' · 마지막 티켓오픈 CAST SCHEDULE 이미지(공식 X 2136643219513655630)로 1/26~2/14 24회차 캐스팅 추가 반영(2/1·2/7·2/8 공연 없음 · 2/13 19:00·2/14 14:00·2/14 18:00 막공 표시 · 99→123회차)',
    ),
}


def main():
    with io.open(P, encoding='utf-8') as fh:
        data = json.load(fh)
    shows = {s['id']: s for s in data['shows']}

    before_events = sum(len(s.get('events', [])) for s in data['shows'])
    before_claim = sum(1 for s in data['shows'] for e in s.get('events', []) if 'claimable' in e)
    before_perf = sum(len(s.get('performances', [])) for s in data['shows'])

    added = 0
    for sid, rows in NEW.items():
        s = shows[sid]
        ids = {e['id'] for e in s.get('events', [])}
        for row in rows:
            assert row['id'] not in ids, row['id']
            s.setdefault('events', []).append(row)
            ids.add(row['id'])
            added += 1
        s['updatedAt'] = STAMP

    # 인트라 무로스 마지막 티켓오픈 — 오픈 공지(sourceUrl)와 캐스팅 스케줄 공지(scheduleUrl) 분리 기록
    e = next(x for x in shows['show_cat_intra']['events'] if x['id'] == 'ev-intra-lastopen')
    assert e.get('sourceUrl') == INTRA_OPEN, e.get('sourceUrl')
    assert 'scheduleUrl' not in e
    e['openUrl'] = INTRA_OPEN
    e['scheduleUrl'] = INTRA_SCHED
    e['desc'] = (e.get('desc') or '') + ' · 캐스팅 스케줄 별도 공지(12/26, x.com/mbz_company/status/2136643219513655630)'
    shows['show_cat_intra']['updatedAt'] = STAMP

    # performances 추가
    for sid, rows, n_before in (
        ('show_cat_k-pf304068', AL_PERFS, 45),
        ('show_cat_intra', INTRA_PERFS, 99),
    ):
        s = shows[sid]
        perfs = s.setdefault('performances', [])
        assert len(perfs) == n_before, (sid, len(perfs))
        have = {(p['date'], p['time']) for p in perfs}
        for r in rows:
            d, tm, cast = r[0], r[1], r[2]
            badge = r[3] if len(r) > 3 else None
            assert (d, tm) not in have, (sid, d, tm)
            row = {'date': d, 'time': tm, 'cast': cast}
            if badge:
                row['badge'] = badge
            perfs.append(row)
            have.add((d, tm))
        perfs.sort(key=lambda p: (p['date'], p['time']))
        s['updatedAt'] = STAMP

    for sid, (pub, extra) in SCHED_UPDATE.items():
        sch = shows[sid]['schedule']
        assert extra.strip() not in (sch.get('note') or '')
        sch['published'] = pub
        sch['note'] = (sch.get('note') or '') + extra

    after_events = sum(len(s.get('events', [])) for s in data['shows'])
    after_claim = sum(1 for s in data['shows'] for e in s.get('events', []) if 'claimable' in e)
    after_perf = sum(len(s.get('performances', [])) for s in data['shows'])
    assert after_events == before_events + added
    assert after_claim == before_claim + added
    assert after_perf == before_perf + 18 + 24

    with io.open(P, 'w', encoding='utf-8') as fh:
        json.dump(data, fh, ensure_ascii=False, indent=2)
        fh.write('\n')

    print('v3 · 45차 반영 완료 — 신규', added, '건 · 티켓오픈 링크 보강 1건')
    print(' events', before_events, '→', after_events, '| claimable 태그', before_claim, '→', after_claim,
          '| 회차', before_perf, '→', after_perf)


if __name__ == '__main__':
    main()
