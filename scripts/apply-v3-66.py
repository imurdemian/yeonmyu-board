#!/usr/bin/env python3
"""v3 · 66차 — 〈풍월주〉 전관 미오픈 빈 회차 2회차(2027-01-14 20:00 · 2027-01-15 20:00) 반영

해나님 요청: "풍월주 현재 빈 회차의 전관 정보 구글링해서 수집되면 채워넣어"

확인 경로·증거:
  · 티켓링크 공지 66860 「[피처링_트랙 62] 뮤지컬 <풍월주> 티켓오픈 안내」(등록 2026-12-20 21:32)
    https://www.ticketlink.co.kr/help/notice/66860
    — 공연기간 2027-01-14(목)~01-15(금) 20:00 · 티켓오픈 2026-12-28(월) 14:00 ·
      피처링 할인 R·S석 40%(시야제한석 제외) · 회차당 1인 2매 · 무통장 입금 제한
  · 티켓링크 상품 67870 「[피처링_트랙 62] 뮤지컬 <풍월주>」 (2027.01.14~01.15 목·금 20시 · 예매 오픈 전)
    https://www.ticketlink.co.kr/product/67870
  · 티켓링크 공식 X @nhn_ticketlink 2026-12-21 게시(제작사 @companyrang 리포스트)
    https://x.com/nhn_ticketlink/status/2134884450605637978
    — "피처링_트랙 62 / 나에게 딱 맞는 전관데이!" · CAST 1/14(목) 20:00 임태현, 최하람, 이경미,
      최영우, 신창주 / 1/15(금) 20:00 황건우, 윤석호, 송문선, 전재홍, 황인욱 · TICKET OPEN 12/28(월) 14:00
  · 티켓링크 공지 66759 「뮤지컬 <풍월주> 2차 티켓오픈 안내」
    — "1/14(목) 20시, 1/15(금) 20시 공연은 전관 행사 예정으로 미오픈 됩니다."
  · YES24 60967 캐스팅표(60967_sc1223.jpg)에 1/14·1/15 "전관" 표시(187차 판독) · 뮤연·리티켓 캐스팅
    (1/14 임태현·최하람·이경미·최영우·신창주 / 1/15 황건우·윤석호·송문선·전재홍·황인욱)이 공식 X 표와 일치
  · 그 외 빈 회차 없음 — 오픈된 1/5~1/24 22회차 + 12/15~1/3 26회차 = 48회차 전부 존재.
    1/26~3/1 회차는 아직 미오픈(3차 티켓오픈 공지 없음 · 공지 66860/66759 외 추가 공지 없음) — 건드리지 않음.

반영:
  · performances 2회차 추가(1/14 20:00 · 1/15 20:00), note '티켓링크 피처링_트랙 62 전관데이'
  · events 1건 추가 ev-pw-featuring62 (티켓링크 피처링_트랙 62 전관데이 · 1/14~1/15)
  · schedule.note 끝에 66차 보강 문구 추가 · show.updatedAt 갱신 · 그 밖의 필드 무변경

사용: python3 scripts/apply-v3-66.py
"""
import io
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'catalog', 'shows.json')
STAMP = '2026-12-27T02:20:00.000Z'

SHOW_ID = 'show_cat_k-pf305499'
NOTE = '티켓링크 피처링_트랙 62 전관데이'

URL_NOTICE = 'https://www.ticketlink.co.kr/help/notice/66860'
URL_X = 'https://x.com/nhn_ticketlink/status/2134884450605637978'

# 1/14(목) 20:00 · 1/15(금) 20:00 — 열·사담·진성여왕·운장·궁곰 (기존 회차와 같이 5역만)
PW_PERFS = [
    ('2027-01-14', '20:00', ['임태현', '최하람', '이경미', '최영우', '신창주'], NOTE),
    ('2027-01-15', '20:00', ['황건우', '윤석호', '송문선', '전재홍', '황인욱'], NOTE),
]

PW_EVENTS = [
    {
        'id': 'ev-pw-featuring62',
        'title': '티켓링크 피처링_트랙 62 전관데이 (1/14~1/15)',
        'place': '티켓링크',
        'timeText': '티켓오픈 12/28(월) 14:00 · 공연 1/14(목)·1/15(금) 20:00',
        'desc': '티켓링크 단독 전관데이 — 피처링 40% 할인(R·S석, 시야제한석 제외) · 회차당 1인 2매 · 무통장 입금 불가 · '
                '1/14(목) 20:00 임태현·최하람·이경미·최영우·신창주 / 1/15(금) 20:00 황건우·윤석호·송문선·전재홍·황인욱 · '
                '티켓링크 공지 66860(등록 2026-12-20) · 공식 @nhn_ticketlink 12/21 게시(제작사 @companyrang 리포스트)',
        'url': URL_NOTICE,
        'sourceUrl': URL_NOTICE,
        'dates': ['2027-01-14', '2027-01-15'],
        'dateStart': '2027-01-14',
        'dateEnd': '2027-01-15',
        'times': ['20:00'],
        'claimable': False,
    },
]

EXTRA = (' · 2026-12-27 보강(v3 · 66차): 전관 미오픈 빈 회차 2회차(1/14(목)·1/15(금) 20:00) 추가 — '
         '티켓링크 피처링_트랙 62 전관데이(공지 66860 · 티켓오픈 12/28(월) 14:00 · R·S석 40% · 회차당 1인 2매 · '
         '무통장 불가 · 상품 67870) · 공식 @nhn_ticketlink 12/21 게시(2134884450605637978 · 제작사 @companyrang 리포스트) '
         '캐스팅 1/14 임태현·최하람·이경미·최영우·신창주 / 1/15 황건우·윤석호·송문선·전재홍·황인욱, '
         'YES24 60967 캐스팅표(\'전관\' 표시)·뮤연·리티켓 캐스팅과 일치 · '
         '각 회차 note "' + NOTE + '" · 48→50회차(12/15~1/24 오픈 회차 빈 0) · '
         '1/26~3/1 회차는 아직 미오픈(3차 티켓오픈 공지 없음)')


def add_perfs(show, rows):
    perfs = show.setdefault('performances', [])
    have = {(p['date'], p['time']) for p in perfs}
    added = 0
    for d, tm, cast, note in rows:
        assert (d, tm) not in have, (show['id'], d, tm)
        assert cast
        row = {'date': d, 'time': tm, 'cast': cast}
        if note:
            row['note'] = note
        perfs.append(row)
        have.add((d, tm))
        added += 1
    perfs.sort(key=lambda p: (p['date'], p['time']))
    return added


def add_events(show, rows):
    ids = {e.get('id') for e in show.get('events', [])}
    added = 0
    for row in rows:
        assert row['id'] not in ids, row['id']
        show.setdefault('events', []).append(row)
        ids.add(row['id'])
        added += 1
    return added


def main():
    with open(P, encoding='utf-8') as fh:
        data = json.load(fh)
    shows = {s['id']: s for s in data['shows']}

    before_events = sum(len(s.get('events', [])) for s in data['shows'])
    before_claim = sum(1 for s in data['shows'] for e in s.get('events', []) if 'claimable' in e)
    before_perf = sum(len(s.get('performances', [])) for s in data['shows'])
    before_notes = sum(1 for s in data['shows'] for p in s.get('performances', []) if 'note' in p)

    pw = shows[SHOW_ID]
    assert pw['title'] == '풍월주'
    assert set(pw['cast']) >= {n for _, _, c, _ in PW_PERFS for n in c}
    n_perf = add_perfs(pw, PW_PERFS)
    n_ev = add_events(pw, PW_EVENTS)
    sch = pw['schedule']
    assert EXTRA.strip() not in (sch.get('note') or '')
    sch['note'] = (sch.get('note') or '') + EXTRA
    pw['updatedAt'] = STAMP

    after_events = sum(len(s.get('events', [])) for s in data['shows'])
    after_claim = sum(1 for s in data['shows'] for e in s.get('events', []) if 'claimable' in e)
    after_perf = sum(len(s.get('performances', [])) for s in data['shows'])
    after_notes = sum(1 for s in data['shows'] for p in s.get('performances', []) if 'note' in p)
    assert after_events == before_events + n_ev, (before_events, after_events)
    assert after_claim == before_claim + n_ev, (before_claim, after_claim)
    assert after_perf == before_perf + n_perf, (before_perf, after_perf)
    assert after_notes == before_notes + n_perf, (before_notes, after_notes)

    with io.open(P, 'w', encoding='utf-8') as fh:
        json.dump(data, fh, ensure_ascii=False, indent=2)
        fh.write('\n')

    print('v3 · 66차 반영 완료 — 〈풍월주〉 회차 +%d(48→%d) · 이벤트 +%d' % (n_perf, len(pw['performances']), n_ev))
    print(' events %d → %d | claimable 태그 %d → %d | 회차 %d → %d | note 보유 회차 %d → %d'
          % (before_events, after_events, before_claim, after_claim, before_perf, after_perf,
             before_notes, after_notes))


if __name__ == '__main__':
    main()
