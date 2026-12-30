#!/usr/bin/env python3
"""v4 · 24차 수정 — 〈사춘기〉 정보 업데이트 (해나님 승인분 · 미리보기 초안 반영)

공식 출처
  · 티켓링크 상품 65623 상세 「캐스트 스케줄」 이미지 `sa_sche_12161536.jpg`
    (게시 2026-12-16 15:36, 마지막 티켓오픈 당일) — 12/15~1/31 전 회차 표
  · 티켓링크 예매 달력 실확인(2026-12-30 18:5x): 1/8 16:00 임찬민·전하영,
    1/31 14:00 송영미·이서영 / 18:00 임찬민·전하영 판매 중
  · 마지막 티켓오픈 공지(티켓링크 공지 66742 / 공식 X 12/9 · 12/16 리마인드)
    오픈 회차 = 1/8(금) 16시, 1/12(화)~1/31(일)

변경 요약
  · catalog/shows.json 〈사춘기〉 performances +31 (84→115 · 전체 22,586→22,617)
      1/8(금) 16:00 기존 누락분 + 1/12~1/31 막공 전 회차 캐스팅
      1/29~31 5회차 note '막공 무대인사' · 1/31 18:00 badge '막공'
  · officialLinks: X @welcomefunny_(sns) + 티켓링크 65623 · 출연 일정 + NOL 티켓 26013198 · 예매 (너겟 제거)
  · schedule: published 2026.11.09 ~ 2027.01.31 · sourceLabel · sourceUrl 티켓링크 65623
      (기존 "캐스팅 공개 전" 메모 삭제)
  · ev-sch-lastopen.scheduleUrl = 티켓링크 65623
  · catalog/notice-index.json 재생성 (scripts/build-notice-index.py)
  · 버전 — index.html 푸터 `v4 · 24차 수정` + ?v=ymv4-v24 2곳 · js/app.js settle-png import
    ?v=ymv4-v24 · guide.html 푸터 `v4 · 24차 수정` · sw.js CACHE_VERSION 'ymv4-v24' + 주석 1줄
  · 다른 작품·기존 이벤트·actorPhotos·seatMapImages·assets·worker·notes.md 무변경

사용: python3 scripts/apply-v4-24.py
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

SHOW_ID = 'show_cat_sachungi'
STAMP = '2026-12-30T10:00:00.000Z'
TL = 'https://www.ticketlink.co.kr/product/65623'
NOL = 'https://nol.yanolja.com/ticket/products/26013198'

# (날짜, 시각, A, B, note)  — A 먼저, B 다음 (카탈로그 기존 표기 순서)
NEW_PERFS = [
    ('2027-01-08', '16:00', '임찬민', '전하영', ''),
    ('2027-01-12', '20:00', '송영미', '이서영', ''),
    ('2027-01-13', '16:00', '김이담', '김시유', ''),
    ('2027-01-13', '20:00', '이승준', '동현', ''),
    ('2027-01-14', '20:00', '임찬민', '이서영', ''),
    ('2027-01-15', '16:00', '송영미', '전하영', ''),
    ('2027-01-15', '20:00', '이승준', '김시유', ''),
    ('2027-01-16', '15:00', '김담현', '김찰리', ''),
    ('2027-01-16', '19:00', '임찬민', '전하영', ''),
    ('2027-01-17', '14:00', '이승준', '동현', ''),
    ('2027-01-17', '18:00', '송영미', '이서영', ''),
    ('2027-01-19', '20:00', '이승준', '김시유', ''),
    ('2027-01-20', '16:00', '김담현', '동현', ''),
    ('2027-01-20', '20:00', '송영미', '이서영', ''),
    ('2027-01-21', '20:00', '이승준', '김찰리', ''),
    ('2027-01-22', '16:00', '임찬민', '전하영', ''),
    ('2027-01-22', '20:00', '김이담', '김시유', ''),
    ('2027-01-23', '15:00', '이승준', '동현', ''),
    ('2027-01-23', '19:00', '김이담', '김찰리', ''),
    ('2027-01-24', '14:00', '송영미', '전하영', ''),
    ('2027-01-24', '18:00', '임찬민', '이서영', ''),
    ('2027-01-26', '20:00', '이승준', '김시유', ''),
    ('2027-01-27', '16:00', '김이담', '김찰리', ''),
    ('2027-01-27', '20:00', '송영미', '전하영', ''),
    ('2027-01-28', '20:00', '임찬민', '이서영', ''),
    ('2027-01-29', '16:00', '이승준', '동현', ''),
    ('2027-01-29', '20:00', '김담현', '김시유', '막공 무대인사'),
    ('2027-01-30', '15:00', '김이담', '동현', '막공 무대인사'),
    ('2027-01-30', '19:00', '이승준', '김찰리', '막공 무대인사'),
    ('2027-01-31', '14:00', '송영미', '이서영', '막공 무대인사'),
    ('2027-01-31', '18:00', '임찬민', '전하영', '막공 무대인사'),
]

OFFICIAL_LINKS = [
    {'label': 'X @welcomefunny_', 'kind': 'sns', 'url': 'https://x.com/welcomefunny_'},
    {'label': '티켓링크 65623 · 출연 일정', 'kind': 'ticket', 'url': TL},
    {'label': 'NOL 티켓 26013198 · 예매', 'kind': 'ticket', 'url': NOL},
]

SCHEDULE = {
    'published': '2026.11.09 ~ 2027.01.31',
    'note': (
        '마지막 티켓오픈(2026-12-16 15:00) 당일 게시된 예매처 캐스트 스케줄 반영 — '
        '1/8 16:00 회차 + 1/12~1/31 30회차 (빈 캐스팅 0) · 1/29~1/31 막공 무대인사 표시'
    ),
    'sourceLabel': '티켓링크 상품 상세 캐스트 스케줄(2026-12-16 15:36) · NOL 캐스팅 일정',
    'sourceUrl': TL,
}

CHANGELOG = (
    '   v4 · 24차 수정 — 🎭 〈사춘기〉 정보 업데이트(해나님 승인): '
    '① catalog/shows.json 〈사춘기〉 performances +31 (84→115): 1/8(금) 16:00 기존 누락분 + 1/12~1/31 막공 전 30회차 캐스팅 · '
    '1/29~31 5회차 note `막공 무대인사` · 1/31 18:00 badge `막공` → 전체 회차 22,586→22,617 '
    '② officialLinks — `X @welcomefunny_`(sns) + `티켓링크 65623 · 출연 일정` + `NOL 티켓 26013198 · 예매` (너겟 제거) '
    '③ schedule — published `2026.11.09 ~ 2027.01.31` · sourceLabel `티켓링크 상품 상세 캐스트 스케줄(2026-12-16 15:36) · NOL 캐스팅 일정` · sourceUrl 티켓링크 65623 (기존 "캐스팅 공개 전" 메모 삭제) '
    '④ ev-sch-lastopen scheduleUrl = 티켓링크 65623 '
    '⑤ catalog/notice-index.json 재생성(scripts/build-notice-index.py) '
    '⑥ index.html 푸터 v4 · 24차 수정 + ?v=ymv4-v24 2곳 · js/app.js settle-png import ?v=ymv4-v24 · guide.html 푸터 v4 · 24차 수정 · sw ymv4-v24 '
    '⑦ 다른 작품·기존 이벤트·actorPhotos·seatMapImages·assets·worker·notes.md 무변경\n'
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

    before_perf_all = sum(len(s.get('performances', [])) for s in data['shows'])
    before_events = sum(len(s.get('events', [])) for s in data['shows'])
    show = next(s for s in data['shows'] if s.get('id') == SHOW_ID)
    assert show.get('title') == '사춘기', show.get('title')

    before_perf = len(show['performances'])
    have = {(p['date'], p['time']) for p in show['performances']}
    added = 0
    for date, time, a, b, note in NEW_PERFS:
        if (date, time) in have:
            continue
        p = {'date': date, 'time': time, 'cast': [a, b]}
        if note:
            p['note'] = note
        show['performances'].append(p)
        added += 1
    assert added == 31, added
    show['performances'].sort(key=lambda p: (p['date'], p['time']))

    # 마지막 회차(1/31 18:00)에 막공 배지
    last = show['performances'][-1]
    assert (last['date'], last['time']) == ('2027-01-31', '18:00'), (last['date'], last['time'])
    last['badge'] = '막공'

    show['officialLinks'] = OFFICIAL_LINKS
    show['schedule'] = SCHEDULE
    lastopen = [ev for ev in show.get('events', []) if ev.get('id') == 'ev-sch-lastopen']
    assert len(lastopen) == 1, len(lastopen)
    lastopen[0]['scheduleUrl'] = TL
    show['updatedAt'] = STAMP

    after_perf = len(show['performances'])
    after_perf_all = sum(len(s.get('performances', [])) for s in data['shows'])
    after_events = sum(len(s.get('events', [])) for s in data['shows'])
    assert before_perf == 84 and after_perf == 115, (before_perf, after_perf)
    assert before_perf_all == 22586 and after_perf_all == 22617, (before_perf_all, after_perf_all)
    assert before_events == after_events, (before_events, after_events)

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

    # ---------- 버전 v4 · 24차 ----------
    guide = read(GUIDE)
    old_foot = '<span class="ver">연뮤 정산판 v4 · 23차 수정</span>'
    assert guide.count(old_foot) == 1, guide.count(old_foot)
    guide = guide.replace(old_foot, '<span class="ver">연뮤 정산판 v4 · 24차 수정</span>')
    write(GUIDE, guide)

    index = read(INDEX)
    assert index.count('연뮤 정산판 v4 · 23차 수정') == 1, index.count('연뮤 정산판 v4 · 23차 수정')
    assert index.count('?v=ymv4-v23') == 2, index.count('?v=ymv4-v23')
    index = index.replace('연뮤 정산판 v4 · 23차 수정', '연뮤 정산판 v4 · 24차 수정').replace('?v=ymv4-v23', '?v=ymv4-v24')
    write(INDEX, index)

    app = read(APP)
    assert app.count('./settle-png.js?v=ymv4-v23') == 1, app.count('./settle-png.js?v=ymv4-v23')
    app = app.replace('./settle-png.js?v=ymv4-v23', './settle-png.js?v=ymv4-v24')
    write(APP, app)

    swf = read(SW)
    assert swf.count("const CACHE_VERSION = 'ymv4-v23';") == 1
    swf = swf.replace("const CACHE_VERSION = 'ymv4-v23';", "const CACHE_VERSION = 'ymv4-v24';")
    anchor = '   v4 · 23차 수정 — 🪑'
    assert swf.count(anchor) == 1, swf.count(anchor)
    swf = swf.replace(anchor, CHANGELOG + anchor, 1)
    write(SW, swf)

    print(f'v4 · 24차 반영 완료 — 〈사춘기〉 performances {before_perf} → {after_perf} (+{added})')
    print(f' 전체 회차 {before_perf_all} → {after_perf_all} · 이벤트 {before_events} → {after_events}')
    print(' officialLinks:', [l['label'] for l in show['officialLinks']])


if __name__ == '__main__':
    main()
