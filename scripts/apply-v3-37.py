#!/usr/bin/env python3
"""v3 · 37차 — 2026-12-26 04시 공계 정기 확인 (2026-12-25 13:00 ~ 12-26 04:00 KST)

공식 X 연결 61편(고유 52계정) 전수 확인(로그인 X 검색 13계정×4배치 + 5계정 검증 배치, 합집합)
→ 신규 이벤트 9건 + 갱신 1건 + 캐스팅 변경 performances 3회차 갱신.

사용: python3 scripts/apply-v3-37.py
"""
import datetime
import io
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'catalog', 'shows.json')
STAMP = '2026-12-25T19:30:00.000Z'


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


X = 'https://x.com/'
NEW = {
    'show_cat_surewheel': [  # 수레바퀴 아래서
        ev('ev-swl-awards-sale', '한국뮤지컬어워즈 노미네이트 기념 타임세일 — 전석 30%', 'SH아트홀',
           '할인예매 12/26(토) 11:00~12/28(월) 23:59 · 할인공연 12/26(토)~2027-01-03(일)',
           '제11회 한국뮤지컬어워즈 청새치 작품상(400석 미만) 노미네이트 기념 타임세일 · 전석 30% 할인 · 권종명: 제11회 한국뮤지컬어워즈 청새치 노미네이트 기념 타임세일 · 할인 공연기간 2026-12-26~2027-01-03',
           X + 'nepcontents/status/2136378939883028481', '2026-12-26~2026-12-28', False),
    ],
    'show_cat_k-pf306847': [  # 리플리
        ev('ev-rep-awards-sale', '한국뮤지컬어워즈 노미네이트 기념 타임세일 — 전석 30%', '홍익대 대학로 아트센터 (소극장)',
           '할인예매 12/26(토) 11:00~12/28(월) 23:59 · 할인공연 12/29(화)~2027-01-17(일)',
           '제11회 한국뮤지컬어워즈 청새치 작품상(400석 미만) 노미네이트 기념 타임세일 · 전석 30% 할인 · 권종명: 제11회 한국뮤지컬어워즈 청새치 노미네이트 기념 타임세일 · 할인 공연기간 2026-12-29~2027-01-17',
           X + 'nepcontents/status/2136378939883028481', '2026-12-26~2026-12-28', False),
        ev('ev-rep-curtainweek', '커튼콜 위크 (12/29~1/3)', '홍익대 대학로 아트센터 (소극장)',
           '12/29(화)~1/3(일)',
           '리플리 EVENT CALENDAR 공지 — 커튼콜 위크 기간 (세부 내용 추후 공지)',
           X + 'nepcontents/status/2136427205039403503', '2026-12-29~2027-01-03', False),
        ev('ev-rep-doubleweek', '더블적립 위크 (1/5~1/10)', '홍익대 대학로 아트센터 (소극장)',
           '1/5(화)~1/10(일)',
           '리플리 EVENT CALENDAR 공지 — 더블적립 위크 기간 (세부 내용 추후 공지)',
           X + 'nepcontents/status/2136427205039403503', '2027-01-05~2027-01-10', False),
        ev('ev-rep-specialcc', '스페셜 커튼콜 위크 (1/12~1/17)', '홍익대 대학로 아트센터 (소극장)',
           '1/12(화)~1/17(일)',
           '리플리 EVENT CALENDAR 공지 — 스페셜 커튼콜 위크 기간 (세부 내용 추후 공지)',
           X + 'nepcontents/status/2136427205039403503', '2027-01-12~2027-01-17', False),
    ],
    'show_cat_k-pf302924': [  # 포쉬
        ev('ev-pos-md-badge', 'MD 판매 안내 — 25-26 시즌 샹들리에 뱃지 (9,000원)', '더굿씨어터',
           '12/25(금) 공지 · MD 부스',
           '2025-26 시즌 MD — 샹들리에 뱃지 9,000원 · MD 구매는 카드 결제만 가능(현금·계좌이체 불가)',
           X + 'doublek_ent/status/2136368657957818547', '2026-12-25~2027-01-24', False),
    ],
    'show_cat_k-pf304068': [  # 앨런 튜링
        ev('ev-al-md-pouch', 'MD 재입고 안내 — 벨벳 파우치', '예스24아트원 1관 MD부스',
           '12/25(금) 18시 공연부터',
           'MD 상품 〈벨벳 파우치〉 재입고 · 12/25(금) 18시 공연부터 MD 부스에서 구매 가능',
           X + 'HJCULTURE/status/2136405477454172539', '2026-12-25~2027-03-14', False),
    ],
    'show_cat_k-pf304574': [  # 인간실격: 사양 편
        ev('ev-hs-timechange', '공연 시간 변경 안내 — 12/25(금) 14:00 → 14:40', '예스24스테이지 3관',
           '12/25(금) 14:00 공연 → 14:40 시작',
           '공연 전 시스템 점검 과정에서 음향기기 오류가 발견되어 12/25(금) 14시 공연 시작 시간이 14시 40분으로 변경 · 관람을 원하지 않는 분은 티켓 미수령 또는 반환 시 전액 환불 · 관람하는 분에게는 본 공연 50% 할인(별도 할인권 증정 없음 — [사양 일기 50% 할인권] 권종으로 예매 후 해당 회차(12/25 14:00) 티켓을 증빙으로 사용)',
           X + 'arthus_initium/status/2136321523669663798', ['2026-12-25'], False,
           session='matinee', times=['14:00']),
    ],
    'show_cat_k-pf305670': [  # 로미오와 줄리엣
        ev('ev-rnj-cast1226', '캐스팅 변경 — 12/26~12/27 로렌스 신부 役 (신재희↔박상돈)', '한전아트센터',
           '12/26(토) 14:00·18:30 · 12/27(일) 14:00',
           '배우 건강상의 이유로 로렌스 신부 役 캐스팅 스케줄 변경 · 12/26(토) 14:00 신재희 → 박상돈 · 12/26(토) 18:30 신재희 → 박상돈 · 12/27(일) 14:00 박상돈 → 신재희',
           X + 'musical_rnj/status/2136337288686653851', ['2026-12-26', '2026-12-27'], False,
           times=['14:00', '18:30']),
    ],
}

# 갱신 — 기존 이벤트 내용 보강(desc 만 추가, 기존 필드 유지)
UPDATE_APPEND = {
    'ev-mah-mania': ' · 12/25 공지 — 마니아 카드 혜택 중 선한국 배우의 폴라로이드 소진 · 해당 배우 폴라로이드 수령을 원하는 경우 교환권 수령 · 재입고 시 SNS를 통해 안내 예정(공식 X 2136420233447674243)',
}

# 캐스팅 변경 — performances 갱신 (date, time, 배역 index, before, after)
CAST_PATCH = [
    ('show_cat_k-pf305670', '2026-12-26', '14:00', 6, '신재희', '박상돈'),  # 로렌스 신부
    ('show_cat_k-pf305670', '2026-12-26', '18:30', 6, '신재희', '박상돈'),  # 로렌스 신부
    ('show_cat_k-pf305670', '2026-12-27', '14:00', 6, '박상돈', '신재희'),  # 로렌스 신부
]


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
        ids = set()
        for e in s.get('events', []):
            ids.add(e['id'])
        for row in rows:
            assert row['id'] not in ids, row['id']
            s.setdefault('events', []).append(row)
            ids.add(row['id'])
            added += 1
        s['updatedAt'] = STAMP

    for eid, extra in UPDATE_APPEND.items():
        hit = 0
        for s in data['shows']:
            for e in s.get('events', []):
                if e['id'] == eid:
                    assert extra.strip() not in (e.get('desc') or ''), eid
                    e['desc'] = (e.get('desc') or '') + extra
                    s['updatedAt'] = STAMP
                    hit += 1
        assert hit == 1, eid

    for sid, date, tm, idx, before, after in CAST_PATCH:
        s = shows[sid]
        hit = 0
        for p in s.get('performances', []):
            if p['date'] == date and p['time'] == tm:
                assert p['cast'][idx] == before, (sid, p['cast'][idx])
                p['cast'][idx] = after
                hit += 1
        assert hit == 1, (sid, date, tm)
        s['updatedAt'] = STAMP

    after_events = sum(len(s.get('events', [])) for s in data['shows'])
    after_claim = sum(1 for s in data['shows'] for e in s.get('events', []) if 'claimable' in e)
    after_perf = sum(len(s.get('performances', [])) for s in data['shows'])
    assert after_events == before_events + added, (before_events, after_events)
    assert after_claim == before_claim + added, (before_claim, after_claim)
    assert after_perf == before_perf

    with io.open(P, 'w', encoding='utf-8') as fh:
        json.dump(data, fh, ensure_ascii=False, indent=2)
        fh.write('\n')

    print('v3 · 37차 반영 완료 — 신규', added, '건 · 갱신', len(UPDATE_APPEND), '건 · 캐스팅 변경', len(CAST_PATCH), '건')
    print(' events', before_events, '→', after_events, '| claimable 태그', before_claim, '→', after_claim,
          '| 회차', before_perf, '→', after_perf)


if __name__ == '__main__':
    main()
