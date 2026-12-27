#!/usr/bin/env python3
"""v3 · 70차 — 2026-12-27 13:00 공계 정기 확인 (2026-12-27 00:00 ~ 13:20 KST)

공식 X 연결 61편(고유 52계정) 전수 확인(xsearch 52계정 1패스 + 0건 36계정 2패스 + 0건 35계정 3패스)
→ 신규 1건: 〈인트라 무로스〉 공식 X @mbz_company 12/27 13:15 게시 2건
   · 「캐릭터 북 증정 위크 안내 (리샤르 VER.)」(https://x.com/mbz_company/status/2137039537679565311 · 이미지 판독)
     12/29(화)~1/3(일) · 매표소에서 티켓 수령 시 유료 티켓 1매당 캐릭터 북 1권 증정 · claimable true
   · 「미니 달력 엽서 증정 위크 안내」(https://x.com/mbz_company/status/2137039676674560198 · 이미지 판독)
     12/29(화)~1/3(일) · 매표소에서 티켓 수령 시 유료 티켓 1매당 미니 달력 엽서 1세트 증정 · claimable true
   → 이벤트 2건 추가 (회차 추가 없음)

기반영 확인(추가 없음): 라라라 송년음악회 강병훈 불참(ev-lalala-castchange1 · v3·68차) ·
바닷마을 다이어리 3차 티켓오픈(ev-sea-open3 · 예하 v3·51차) · 하트비트 굿바이 카드(ev-hb-goodbyecard) ·
도둑맞은 책 소설 판매(ev-book-novel · v3·64차) · WBB 3차 캐스팅 변경(v3·64차)

제외/비이벤트: FATED 당일 할인(12/27 14:00) · 두 번째 아이 당일 할인(12/27) · 바닷마을 다이어리 당일 할인(12/27) ·
마하고니 지연 입장 불가(12/27 18:00) · 여신님이 보고 계셔 포토카드 홀더 소진 안내(10:00) ·
식스 SBS 모닝와이드 출연 안내(12:00) · 너를 들고 간다 TODAY'S CAST(12:00) · 미드나잇 단체사진 2건 ·
나르치스 페어 첫공 인사 · 로미오와 줄리엣 프로그램북 품절 안내 · 브로드웨이 블루스 After Christmas Party 사진 2건

사용: python3 scripts/apply-v3-70.py
"""
import datetime
import io
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'catalog', 'shows.json')
STAMP = '2026-12-27T04:30:00.000Z'

X_INTRA_CBOOK = 'https://x.com/mbz_company/status/2137039537679565311'
X_INTRA_MINCAL = 'https://x.com/mbz_company/status/2137039676674560198'

INTRA_ID = 'show_cat_intra'


def dlist(start, end):
    a = datetime.date.fromisoformat(start)
    b = datetime.date.fromisoformat(end)
    out = []
    while a <= b:
        out.append(a.isoformat())
        a += datetime.timedelta(days=1)
    return out


def ev(eid, title, place, time_text, desc, url, dates, claimable):
    if isinstance(dates, str):
        if '~' in dates:
            s, e = dates.split('~')
            dates = dlist(s, e)
        else:
            dates = [dates]
    return {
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
        'claimable': claimable,
    }


INTRA_EVENTS = [
    ev('ev-intra-cbook-richard',
       '캐릭터 북 증정 위크 (리샤르 VER.)',
       '충무아트센터 중극장 블랙 매표소',
       '12/29(화)~1/3(일)',
       '매표소에서 티켓 수령 시 유료 티켓 1매당 인트라 무로스 캐릭터 북 1권 증정(리샤르 VER.) · 매표소 운영 시간 동안 수령 가능',
       X_INTRA_CBOOK, '2026-12-29~2027-01-03', True),
    ev('ev-intra-minical',
       '미니 달력 엽서 증정 위크',
       '충무아트센터 중극장 블랙 매표소',
       '12/29(화)~1/3(일)',
       '매표소에서 티켓 수령 시 유료 티켓 1매당 미니 달력 엽서 1세트 증정 · 매표소 운영 시간 동안 수령 가능',
       X_INTRA_MINCAL, '2026-12-29~2027-01-03', True),
]


def add_events(show, rows):
    ids = {e.get('id') for e in show.get('events', [])}
    titles = {e.get('title') for e in show.get('events', [])}
    added = 0
    for row in rows:
        assert row['id'] not in ids, row['id']
        assert row['title'] not in titles, row['title']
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
    before_srcurl = sum(1 for s in data['shows'] for e in s.get('events', []) if e.get('sourceUrl'))

    intra = shows[INTRA_ID]
    assert intra['title'] == '인트라 무로스'
    n_ev = add_events(intra, INTRA_EVENTS)
    intra['updatedAt'] = STAMP

    after_events = sum(len(s.get('events', [])) for s in data['shows'])
    after_claim = sum(1 for s in data['shows'] for e in s.get('events', []) if 'claimable' in e)
    after_perf = sum(len(s.get('performances', [])) for s in data['shows'])
    after_srcurl = sum(1 for s in data['shows'] for e in s.get('events', []) if e.get('sourceUrl'))
    assert after_events == before_events + n_ev, (before_events, after_events)
    assert after_claim == before_claim + n_ev, (before_claim, after_claim)
    assert after_perf == before_perf, (before_perf, after_perf)
    assert after_srcurl == before_srcurl + n_ev, (before_srcurl, after_srcurl)

    with io.open(P, 'w', encoding='utf-8') as fh:
        json.dump(data, fh, ensure_ascii=False, indent=2)
        fh.write('\n')

    print('v3 · 70차 반영 완료 — 〈인트라 무로스〉 신규 이벤트', n_ev)
    print(' events', before_events, '→', after_events, '| claimable 태그', before_claim, '→', after_claim,
          '| sourceUrl', before_srcurl, '→', after_srcurl, '| 회차', before_perf, '→', after_perf)


if __name__ == '__main__':
    main()
