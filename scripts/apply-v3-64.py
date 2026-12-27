#!/usr/bin/env python3
"""v3 · 64차 — 2026-12-27 10:00 공계 정기 확인 (2026-12-26 19:00 ~ 12-27 10:06 KST)

공식 X 연결 61편(고유 52계정) 전수 확인(xsearch 52계정 1패스 + 0건 24계정 2패스 + 주요 8계정 최신글 시점 확인)
→ 신규 1건: 〈WBB: We Borrowed Brokenness〉 공식 X @tank_of_fire 12/27 09:00
   「3차 캐스팅 스케줄 변경 안내」(https://x.com/tank_of_fire/status/2136975346868330707 · 이미지 2장 판독)
   · 3차 SCHEDULE 이미지로 1/19~2/14 33회차 캐스팅 반영(2차 42회차 → 75회차)
   · 캐스팅 변경 이벤트 1건 + 3차 스케줄 표기 위크 이벤트 5건(트리플 적립 & 스페셜 어서 · 관객과의 대화 ·
     스페셜 커튼콜 · 지정폴라위크 · 생명나눔 기부 위크 & 제레미 커튼콜)

같은 구간 교차 확인(12-26 19:00 KST 이후)에서 미반영 누락 2건 보완:
   · 〈피장파장의 오류〉 혜공 X YES24 그래이공 DAY #48(1/15~1/16 전관) — 공식 @culture9uide 12/18 게시 · YES24 공지 19009
     → 이벤트 1건 + 전관 3회차 performances 추가(note '혜공 X YES24 그래이공DAY #48 전관 회차')
   · 〈도둑맞은 책〉 소설 판매 안내(16,200원 · MD부스) — 공식 @mhicon_musical 12/26 14:04 게시 · 13:00 회차 이후 누락분
     → 이벤트 1건 추가

제외/비이벤트: 마하고니 지연 입장 불가(12/27 18:00) · 두 번째 아이 당일 할인(12/27) · FATED 당일 할인(12/27) ·
브로드웨이 블루스 After Christmas Party 사진 2건 · 여신님이 보고 계셔 포토카드 홀더 소진 안내(10:00)

사용: python3 scripts/apply-v3-64.py
"""
import datetime
import io
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'catalog', 'shows.json')
STAMP = '2026-12-27T01:40:00.000Z'

X_WBB = 'https://x.com/tank_of_fire/status/2136975346868330707'
X_PP = 'https://x.com/culture9uide/status/2133804731101594020'
X_BOOK = 'https://x.com/mhicon_musical/status/2136689576806903883'

WBB_ID = 'show_cat_k-pf306732'
PP_ID = 'show_cat_k-pf305019'
BOOK_ID = 'show_cat_k-pf306492'

WBB_CAST = {
    '이형훈': '헨리', '이석준': '헨리', '장태민': '헨리',
    '강찬': '데릭', '김바다': '데릭', '유희제': '데릭',
    '김서연': '크리스탈', '전혜주': '크리스탈', '김보정': '크리스탈',
    '이예지': '트리샤', '강하나': '트리샤', '허순미': '트리샤',
    '심우성': '후퍼', '이정수': '후퍼', '정명군': '후퍼',
    '정단비': '제레미', '문성일': '제레미', '도예준': '제레미',
}


def dlist(start, end):
    a = datetime.date.fromisoformat(start)
    b = datetime.date.fromisoformat(end)
    out = []
    while a <= b:
        out.append(a.isoformat())
        a += datetime.timedelta(days=1)
    return out


def ev(eid, title, place, time_text, desc, url, dates, claimable, session=None, times=None):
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
    return row


# 3차 SCHEDULE (공식 X 2136975346868330707 이미지 2장 · 12/27 09:00 게시 · 변경 취소선 반영 후 값)
WBB_PERFS = [
    ('2027-01-19', '20:00', ['이형훈', '강찬', '김서연', '이예지', '심우성', '정단비']),
    ('2027-01-20', '20:00', ['이석준', '유희제', '전혜주', '허순미', '정명군', '정단비']),
    ('2027-01-21', '20:00', ['이형훈', '김바다', '김보정', '강하나', '이정수', '문성일']),
    ('2027-01-22', '20:00', ['장태민', '유희제', '전혜주', '허순미', '이정수', '문성일']),
    ('2027-01-23', '15:00', ['이석준', '강찬', '김보정', '이예지', '정명군', '도예준']),
    ('2027-01-23', '19:00', ['이석준', '강찬', '김보정', '이예지', '정명군', '도예준']),
    ('2027-01-24', '14:00', ['장태민', '유희제', '김보정', '강하나', '심우성', '정단비']),
    ('2027-01-24', '18:00', ['장태민', '김바다', '김서연', '강하나', '심우성', '정단비']),
    ('2027-01-26', '20:00', ['이형훈', '김바다', '김보정', '허순미', '정명군', '문성일']),
    ('2027-01-27', '20:00', ['이형훈', '강찬', '전혜주', '이예지', '이정수', '도예준']),
    ('2027-01-28', '20:00', ['장태민', '유희제', '김서연', '강하나', '이정수', '문성일']),
    ('2027-01-29', '20:00', ['이석준', '유희제', '전혜주', '이예지', '심우성', '문성일']),
    ('2027-01-30', '15:00', ['장태민', '강찬', '김서연', '강하나', '정명군', '정단비']),
    ('2027-01-30', '19:00', ['이형훈', '강찬', '김서연', '강하나', '이정수', '도예준']),
    ('2027-01-31', '14:00', ['이석준', '김바다', '김보정', '이예지', '심우성', '정단비']),
    ('2027-01-31', '18:00', ['이석준', '김바다', '전혜주', '허순미', '정명군', '도예준']),
    ('2027-02-02', '20:00', ['장태민', '유희제', '김보정', '강하나', '정명군', '도예준']),
    ('2027-02-03', '20:00', ['장태민', '강찬', '김보정', '강하나', '이정수', '도예준']),
    ('2027-02-04', '20:00', ['이형훈', '김바다', '전혜주', '이예지', '심우성', '문성일']),
    ('2027-02-05', '20:00', ['이석준', '유희제', '김서연', '허순미', '이정수', '도예준']),
    ('2027-02-06', '14:00', ['이석준', '강찬', '전혜주', '강하나', '정명군', '문성일']),
    ('2027-02-06', '18:00', ['장태민', '강찬', '전혜주', '허순미', '심우성', '정단비']),
    ('2027-02-07', '14:00', ['이형훈', '유희제', '김서연', '이예지', '이정수', '도예준']),
    ('2027-02-07', '18:00', ['이형훈', '김바다', '김보정', '허순미', '심우성', '도예준']),
    ('2027-02-09', '14:00', ['이석준', '유희제', '전혜주', '이예지', '이정수', '문성일']),
    ('2027-02-09', '18:00', ['이형훈', '유희제', '전혜주', '허순미', '정명군', '정단비']),
    ('2027-02-10', '20:00', ['장태민', '강찬', '김보정', '이예지', '이정수', '문성일']),
    ('2027-02-11', '20:00', ['이석준', '김바다', '김보정', '허순미', '정명군', '정단비']),
    ('2027-02-12', '20:00', ['이석준', '유희제', '김서연', '강하나', '이정수', '정단비']),
    ('2027-02-13', '15:00', ['이형훈', '김바다', '전혜주', '허순미', '심우성', '도예준']),
    ('2027-02-13', '19:00', ['이형훈', '김바다', '김서연', '강하나', '이정수', '문성일']),
    ('2027-02-14', '14:00', ['장태민', '강찬', '김보정', '이예지', '심우성', '도예준']),
    ('2027-02-14', '18:00', ['장태민', '강찬', '김보정', '허순미', '이정수', '도예준']),
]

# 변경 6건(공식 안내 이미지 1장): 제레미 1/20 도예준→정단비 · 1/28 도예준→문성일 · 1/31 정단비→도예준 ·
# 2/3 문성일→도예준 · 2/7 정단비→도예준 / 후퍼 1/28 정명군→이정수
WBB_EVENTS = [
    ev('ev-wbb-castchange3',
       '캐스팅 변경 — 1/20·1/28·1/31·2/3·2/7 (3차 스케줄)',
       '링크 더 스페이스 2관',
       '1/20(수) 20:00 · 1/28(목) 20:00 · 1/31(일) 18:00 · 2/3(수) 20:00 · 2/7(일) 18:00',
       '3차 캐스팅 스케줄 변경 안내 — 〈제레미〉 1/20 20:00 도예준 → 정단비 · 1/28 20:00 도예준 → 문성일 · '
       '1/31 18:00 정단비 → 도예준 · 2/3 20:00 문성일 → 도예준 · 2/7 18:00 정단비 → 도예준 · '
       '〈후퍼〉 1/28 20:00 정명군 → 이정수',
       X_WBB, ['2027-01-20', '2027-01-28', '2027-01-31', '2027-02-03', '2027-02-07'],
       False, session='evening', times=['18:00', '20:00']),
    ev('ev-wbb-triple3',
       '트리플 적립 & 스페셜 어서 (1/19~1/24)',
       '링크 더 스페이스 2관',
       '1/19(화)~1/24(일) · 1/19 20:00 · 1/20 20:00 · 1/21 20:00 · 1/22 20:00 · 1/23 15:00 · 1/24 14:00',
       '3차 스케줄 표기 위크 이벤트 — 트리플 적립 & 스페셜 어서 · 대상 회차 1/19 20:00 · 1/20 20:00 · '
       '1/21 20:00 · 1/22 20:00 · 1/23 15:00 · 1/24 14:00 (세부 내용은 추후 공지)',
       X_WBB, '2027-01-19~2027-01-24', False, times=['14:00', '15:00', '20:00']),
    ev('ev-wbb-talk3',
       '관객과의 대화 — 1/23 19:00 · 1/24 18:00',
       '링크 더 스페이스 2관',
       '1/23(토) 19:00 · 1/24(일) 18:00 공연 후',
       '3차 스케줄 표기 관객과의 대화 — 1/23(토) 19:00(이석준·강찬·김보정·이예지·정명군·도예준) · '
       '1/24(일) 18:00(장태민·김바다·김서연·강하나·심우성·정단비) · 세부 진행·사전 질문 방식은 추후 공지',
       X_WBB, ['2027-01-23', '2027-01-24'], False, session='evening', times=['18:00', '19:00']),
    ev('ev-wbb-specialcall3',
       '스페셜 커튼콜 — 1/26~1/31',
       '링크 더 스페이스 2관',
       '1/26(화)~1/31(일) · 1/26 20:00 · 1/27 20:00 · 1/28 20:00 · 1/29 20:00 · 1/30 15:00·19:00 · 1/31 14:00·18:00',
       '3차 스케줄 표기 스페셜 커튼콜 위크 — 대상 회차 1/26 20:00 · 1/27 20:00 · 1/28 20:00 · 1/29 20:00 · '
       '1/30 15:00·19:00 · 1/31 14:00·18:00 (세부 내용은 추후 공지)',
       X_WBB, '2027-01-26~2027-01-31', False, times=['14:00', '15:00', '18:00', '19:00', '20:00']),
    ev('ev-wbb-polarweek3',
       '지정폴라위크 — 2/6~2/9',
       '링크 더 스페이스 2관',
       '2/6(토)~2/9(화) · 2/6 14:00·18:00 · 2/7 14:00·18:00 · 2/9 14:00·18:00',
       '3차 스케줄 표기 지정폴라위크 — 대상 회차 2/6 14:00·18:00 · 2/7 14:00·18:00 · 2/9 14:00·18:00 · '
       '지정 폴라로이드 증정 위크 (세부 내용은 추후 공지)',
       X_WBB, ['2027-02-06', '2027-02-07', '2027-02-09'], True, times=['14:00', '18:00']),
    ev('ev-wbb-donation3',
       '생명나눔 기부 위크 & 제레미 커튼콜 — 2/10~2/14',
       '링크 더 스페이스 2관',
       '2/10(수)~2/14(일) · 2/10 20:00 · 2/11 20:00 · 2/12 20:00 · 2/13 15:00·19:00 · 2/14 14:00·18:00',
       '3차 스케줄 표기 생명나눔 기부 위크 & 제레미 커튼콜 — 대상 회차 2/10 20:00 · 2/11 20:00 · 2/12 20:00 · '
       '2/13 15:00·19:00 · 2/14 14:00·18:00 (세부 내용은 추후 공지)',
       X_WBB, '2027-02-10~2027-02-14', True, times=['14:00', '15:00', '18:00', '19:00', '20:00']),
]

PP_PERFS = [
    ('2027-01-15', '20:00', ['김대현', '신은호', '김동준', '백찬혁'], '혜공 X YES24 그래이공DAY #48 전관 회차'),
    ('2027-01-16', '15:00', ['김기택', '송정훈', '장준영', '도정연'], '혜공 X YES24 그래이공DAY #48 전관 회차'),
    ('2027-01-16', '19:00', ['박준형', '류동휘', '정태영', '남도윤'], '혜공 X YES24 그래이공DAY #48 전관 회차'),
]

PP_EVENTS = [
    ev('ev-pp-graeyday48',
       '혜공 X YES24 그래이공 DAY #48 티켓오픈 (1/15~1/16 전관)',
       '브릭스씨어터 · YES24 티켓',
       '예매 12/22(화) 15:00 · 공연 1/15(금) 20:00 · 1/16(토) 15:00·19:00',
       '혜화로운 공연생활 X YES24티켓 그래이공 DAY #48 전관 — 전석 66,000원 → 36,300원(45% 할인) · '
       '회차당 1인 2매 · 혜택: 공연 종료 후 당일 출연 배우 무대인사와 럭키드로우(약 25분 내외 · 종료 전 짧은 포토타임만 촬영 가능) · '
       '예매자 전원 그래이공DAY 소소한 선물 + 예스24 티켓 3,000원 할인 쿠폰 증정 · '
       '예매 YES24 티켓 단독(그래이공 DAY 할인 권종 선택, 무통장 입금 불가) · YES24 공지 19009 · 공식 @culture9uide 12/18 게시',
       X_PP, ['2027-01-15', '2027-01-16'], False, times=['15:00', '19:00', '20:00']),
]

BOOK_EVENTS = [
    ev('ev-book-novel',
       'MD 판매 안내 — 도둑맞은 책 소설 (16,200원)',
       '링크더스토리 MD부스',
       '2026.12.19~2027.02.28 · MD부스 판매',
       '뮤지컬 〈도둑맞은 책〉 소설 16,200원 · MD부스에서 판매 진행 (공식 X @mhicon_musical 12/26 공지)',
       X_BOOK, '2026-12-19~2027-02-28', False),
]


def add_events(show, rows):
    ids = {e.get('id') for e in show.get('events', [])}
    added = 0
    for row in rows:
        assert row['id'] not in ids, row['id']
        show.setdefault('events', []).append(row)
        ids.add(row['id'])
        added += 1
    return added


def add_perfs(show, rows):
    perfs = show.setdefault('performances', [])
    have = {(p['date'], p['time']) for p in perfs}
    added = 0
    for r in rows:
        d, tm, cast = r[0], r[1], r[2]
        note = r[3] if len(r) > 3 else None
        assert (d, tm) not in have, (show['id'], d, tm)
        assert cast, (d, tm)
        row = {'date': d, 'time': tm, 'cast': cast}
        if note:
            row['note'] = note
        perfs.append(row)
        have.add((d, tm))
        added += 1
    perfs.sort(key=lambda p: (p['date'], p['time']))
    return added


def main():
    with open(P, encoding='utf-8') as fh:
        data = json.load(fh)
    shows = {s['id']: s for s in data['shows']}

    before_events = sum(len(s.get('events', [])) for s in data['shows'])
    before_claim = sum(1 for s in data['shows'] for e in s.get('events', []) if 'claimable' in e)
    before_perf = sum(len(s.get('performances', [])) for s in data['shows'])

    wbb = shows[WBB_ID]
    assert wbb['title'] == 'WBB: We Borrowed Brokenness'
    cast_set = set(wbb['cast'])
    for d, tm, c in WBB_PERFS:
        assert len(c) == 6
        for n in c:
            assert n in cast_set, n
            assert n in WBB_CAST, n
    # 배역 순서(헨리·데릭·크리스탈·트리샤·후퍼·제레미) 확인
    roles = wbb['roles']
    for d, tm, c in WBB_PERFS:
        for n, role in zip(c, roles):
            assert WBB_CAST[n] == role, (d, tm, n, role)
    n_wbb_perf = add_perfs(wbb, WBB_PERFS)
    n_wbb_ev = add_events(wbb, WBB_EVENTS)
    sch = wbb['schedule']
    assert sch['published'] == '2026.12.16 ~ 2027.01.17', sch['published']
    sch['published'] = '2026.12.16 ~ 2027.02.14'
    extra = (' · 3차 SCHEDULE 이미지(공식 X 2136975346868330707 · 12/27 09:00 캐스팅 스케줄 변경 안내)로 '
             '1/19~2/14 33회차 캐스팅 추가 반영(2/1·2/8 휴무 · 1/20 제레미 정단비 · 1/28 후퍼 이정수·제레미 문성일 · '
             '1/31 18:00 제레미 도예준 · 2/3 제레미 도예준 · 2/7 18:00 제레미 도예준 변경 반영 · 42→75회차) · '
             '3차 스케줄 표기 위크 이벤트 5건(트리플 적립 & 스페셜 어서 1/19~1/24 · 관객과의 대화 1/23·1/24 · '
             '스페셜 커튼콜 1/26~1/31 · 지정폴라위크 2/6~2/9 · 생명나눔 기부 위크 & 제레미 커튼콜 2/10~2/14) 추가 · '
             '12/24 3차 티켓 오픈 공지(2136008985174024486)는 공연 시간 변경 공지(2136018584010961398)로 ev-wbb-open3 반영 유지')
    assert extra.strip() not in (sch.get('note') or '')
    sch['note'] = (sch.get('note') or '') + extra
    wbb['updatedAt'] = STAMP

    pp = shows[PP_ID]
    assert pp['title'] == '피장파장의 오류'
    assert set(pp['cast']) >= {n for _, _, c, _ in PP_PERFS for n in c}
    n_pp_perf = add_perfs(pp, PP_PERFS)
    n_pp_ev = add_events(pp, PP_EVENTS)
    sch = pp['schedule']
    extra = (' · 혜공 X YES24 그래이공DAY #48 전관 3회차(1/15 20:00 · 1/16 15:00·19:00) 추가 — 공식 @culture9uide '
             '2026-12-18 게시 · YES24 공지 19009(그래이공 DAY 이미지 3장 판독) · 각 회차 note "혜공 X YES24 그래이공DAY #48 전관 회차"')
    assert extra.strip() not in (sch.get('note') or '')
    sch['note'] = (sch.get('note') or '') + extra
    pp['updatedAt'] = STAMP

    book = shows[BOOK_ID]
    assert book['title'] == '도둑맞은 책'
    n_book_ev = add_events(book, BOOK_EVENTS)
    book['updatedAt'] = STAMP

    added_ev = n_wbb_ev + n_pp_ev + n_book_ev
    added_perf = n_wbb_perf + n_pp_perf
    after_events = sum(len(s.get('events', [])) for s in data['shows'])
    after_claim = sum(1 for s in data['shows'] for e in s.get('events', []) if 'claimable' in e)
    after_perf = sum(len(s.get('performances', [])) for s in data['shows'])
    assert after_events == before_events + added_ev, (before_events, after_events)
    assert after_claim == before_claim + added_ev, (before_claim, after_claim)
    assert after_perf == before_perf + added_perf, (before_perf, after_perf)

    with io.open(P, 'w', encoding='utf-8') as fh:
        json.dump(data, fh, ensure_ascii=False, indent=2)
        fh.write('\n')

    print('v3 · 64차 반영 완료 — 신규 이벤트', added_ev, '(WBB', n_wbb_ev, '· 피장파장', n_pp_ev, '· 도둑맞은 책', n_book_ev, ')')
    print(' 회차 +', added_perf, '(WBB', n_wbb_perf, '· 피장파장', n_pp_perf, ')')
    print(' events', before_events, '→', after_events, '| claimable 태그', before_claim, '→', after_claim,
          '| 회차', before_perf, '→', after_perf)


if __name__ == '__main__':
    main()
