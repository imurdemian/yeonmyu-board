#!/usr/bin/env python3
"""v4 · 17차 — 2026-12-30 13시 공계 정기 확인 보강 (IG 전용 순환 offset 0~24)

- IG 전용 96편 중 offset 0~24(25편) 공개 web_search·예매처·KOPIS 대조(인스타그램 로그인 없음)
- 발견: 〈내가 하면 로맨스〉 공식 Threads(인스타그램 @romance_theplay 동일 핸들) 캐스팅 변경 공지 (2026-12-29 · '1d')
  · 상우 役: 1/10(일) 한상효 → 오하성 · 1/15(금) 오하성 → 한상효
  · 유경 役: 1/14(목) 도은 → 하린 · 1/15(금) 하린 → 도은
  · 2027년 공연 2008년생부터 관람 가능 · 1/2(토) 소은 막공 · 1/6(수) 한상훈 첫공 · 1/8(금) 도은 첫공 · 1/13(수) 유나 첫공
  → performances 3회차(1/10 15:00 · 1/14 19:00 · 1/15 19:00) 캐스트 갱신 + ev-roma-cast1230 신규(claimable false)

사용: python3 scripts/apply-v4-17.py
"""
import io
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'catalog', 'shows.json')
INDEX = os.path.join(ROOT, 'index.html')
GUIDE = os.path.join(ROOT, 'guide.html')
SW = os.path.join(ROOT, 'sw.js')
APP = os.path.join(ROOT, 'js', 'app.js')
STAMP = '2026-12-30T04:50:00.000Z'

ROMA_ID = 'show_cat_k-pf288040'
X_THREADS_CAST = 'https://www.threads.com/@romance_theplay/post/DhestpSjyb0'

ROMA_CAST = {
    'id': 'ev-roma-cast1230',
    'title': '캐스팅 변경 — 1/10·1/14·1/15 (상우 한상효·오하성 / 유경 도은·하린)',
    'place': '하마씨어터',
    'timeText': '1/10(일) 15:00 · 1/14(목) 19:00 · 1/15(금) 19:00',
    'desc': '공식 캐스팅 변경 — 상우 役: 1/10(일) 15:00 한상효→오하성 · 1/15(금) 19:00 오하성→한상효 / 유경 役: 1/14(목) 19:00 도은→하린 · 1/15(금) 19:00 하린→도은 · 2027년 공연은 2008년생부터 관람 가능 · 1/2(토) 소은 막공 · 1/6(수) 한상훈 첫공 · 1/8(금) 도은 첫공 · 1/13(수) 유나 첫공 (공식 Threads·인스타그램 @romance_theplay 공지 2026-12-29 게시)',
    'url': X_THREADS_CAST,
    'sourceUrl': X_THREADS_CAST,
    'dates': ['2027-01-10', '2027-01-14', '2027-01-15'],
    'dateStart': '2027-01-10',
    'dateEnd': '2027-01-15',
    'claimable': False,
}

SCHED_NOTE_ADD = (
    ' · 2026-12-30 보강(v4 · 17차): 공식 Threads·인스타그램 @romance_theplay 캐스팅 변경 공지(2026-12-29 게시) 판독 — '
    '상우 役 1/10(일) 15:00 한상효→오하성 · 1/15(금) 19:00 오하성→한상효 / 유경 役 1/14(목) 19:00 도은→하린 · 1/15(금) 19:00 하린→도은 (3회차 갱신) · '
    '1/2(토) 소은 막공 · 1/6(수) 한상훈 첫공 · 1/8(금) 도은 첫공 · 1/13(수) 유나 첫공 확인 · 2027년 공연 2008년생부터 관람 가능 · 인스타그램 로그인 없이 공개 Threads로 확인'
)

CHANGELOG = (
    '   v4 · 17차 수정 — 🎭 2026-12-30 13시 공계 정기 확인 보강(IG 전용 순환 offset 0~24 25편 · 인스타그램 로그인 없음): '
    '〈내가 하면 로맨스〉 캐스팅 변경(공식 Threads·IG @romance_theplay 12/29 공지 판독) → ev-roma-cast1230 신규(claimable false · 1/10 한상효→오하성 · 1/14 도은→하린 · 1/15 오하성→한상효·하린→도은) + '
    'performances 3회차(1/10 15:00 · 1/14 19:00 · 1/15 19:00) 캐스트 갱신 + schedule.note 보강 · sw ymv4-v17\n'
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

    roma = shows[ROMA_ID]
    assert roma['title'] == '내가 하면 로맨스', roma['title']
    assert not any(e.get('id') == ROMA_CAST['id'] for e in roma['events'])
    roma['events'].append(ROMA_CAST)

    # 캐스팅 변경 반영 (상우 0번, 유경 3번)
    want = {
        ('2027-01-10', '15:00'): ['오하성', '수지', '민도윤', '도은'],
        ('2027-01-14', '19:00'): ['한상훈', '유나', '이원기', '하린'],
        ('2027-01-15', '19:00'): ['한상효', '가연', '민도윤', '도은'],
    }
    seen = set()
    for p in roma['performances']:
        k = (p['date'], p['time'])
        if k in want:
            p['cast'] = want[k]
            seen.add(k)
    assert seen == set(want), seen

    roma['schedule']['note'] = roma['schedule']['note'] + SCHED_NOTE_ADD
    roma['updatedAt'] = STAMP

    after_events = sum(len(s.get('events', [])) for s in data['shows'])
    after_claim = sum(1 for s in data['shows'] for e in s.get('events', []) if 'claimable' in e)
    after_perf = sum(len(s.get('performances', [])) for s in data['shows'])
    assert after_events == before_events + 1, (before_events, after_events)
    assert after_claim == before_claim + 1, (before_claim, after_claim)
    assert after_perf == before_perf, (before_perf, after_perf)

    data['updatedAt'] = STAMP
    with open(P, 'w', encoding='utf-8') as fh:
        json.dump(data, fh, ensure_ascii=False, indent=2)
        fh.write('\n')

    guide = read(GUIDE)
    old_foot = '<span class="ver">연뮤 정산판 v4 · 16차 수정</span>'
    assert guide.count(old_foot) == 1, guide.count(old_foot)
    guide = guide.replace(old_foot, '<span class="ver">연뮤 정산판 v4 · 17차 수정</span>')
    write(GUIDE, guide)

    index = read(INDEX)
    assert index.count('연뮤 정산판 v4 · 16차 수정') == 1, index.count('연뮤 정산판 v4 · 16차 수정')
    assert index.count('?v=ymv4-v16') == 2, index.count('?v=ymv4-v16')
    index = index.replace('연뮤 정산판 v4 · 16차 수정', '연뮤 정산판 v4 · 17차 수정').replace('?v=ymv4-v16', '?v=ymv4-v17')
    write(INDEX, index)

    app = read(APP)
    assert app.count('./settle-png.js?v=ymv4-v16') == 1, app.count('./settle-png.js?v=ymv4-v16')
    app = app.replace('./settle-png.js?v=ymv4-v16', './settle-png.js?v=ymv4-v17')
    write(APP, app)

    swf = read(SW)
    assert swf.count("const CACHE_VERSION = 'ymv4-v16';") == 1
    swf = swf.replace("const CACHE_VERSION = 'ymv4-v16';", "const CACHE_VERSION = 'ymv4-v17';")
    anchor = '   v4 · 16차 수정 — 🎭 2026-12-30 13시 공계 정기 확인'
    assert swf.count(anchor) == 1
    swf = swf.replace(anchor, CHANGELOG + anchor, 1)
    write(SW, swf)

    print('v4 · 17차 반영 완료 — 신규 이벤트 1(ev-roma-cast1230) · 회차 캐스트 3건 갱신')
    print(' events', before_events, '→', after_events, '| claimable 태그', before_claim, '→', after_claim,
          '| 회차', before_perf, '→', after_perf)


if __name__ == '__main__':
    main()
