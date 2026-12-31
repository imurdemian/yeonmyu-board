#!/usr/bin/env python3
"""v4 · 29차 — 2026-12-31 19:00 KST 정기 공계 확인

- 공식 X 연결 공연중·공연예정 54계정 + 준공식 5계정(@nhn_ticketlink · @culture9uide ·
  @MJ_Starfish · @showplay_act · @kwaksunyoung511) = 59계정
  · 2026-12-31 16:13:34 KST(2026-12-31 07:13:34 UTC) 이후 게시물 확인
  · xsearch 2패스(pass1 0회전/6계정 · pass2 4회전/5계정 · since 2026-12-30) + 0건 25계정 무필터 재확인
    → 합집합 기준 이후 20건 (최신 10:09:58 UTC = 19:09:58 KST @i_seensee)
  · api.fxtwitter.com status API 로 후보 원문·이미지 판독
  · 전관 키워드(피처링 티켓오픈·그래이공·슈가데이·링크스페셜데이) 검색 → 신규 전관 공지 없음
- 반영 3건(신규 이벤트 3 · 회차 변동 0):
  신규
   1) 〈도둑맞은 책〉 신년 타임세일 — VIP석 4만원 · R석 50% (ev-book-nytimesale)
   2) 〈돌아온다〉 신년 기념 타임세일 — 전석 40% (ev-dol-nytimesale)
   3) 〈하트비트: 심폐소생일지〉 7회 관람 혜택 — 대본집 수령 안내 (ev-hb-rewatch7-script)
- 제외(비이벤트·기준 제외): 〈두 번째 아이〉 MD 파우치 판매 안내 · 〈너를 들고 간다〉 TODAY'S CAST ·
  〈브로큰 넘버스〉 12/31 20:00 지연 입장 불가 안내 · 〈스위니토드〉 SBS 라디오 출연 ·
  〈풍월주〉 SHORTS 5건 · 〈식스 더 뮤지컬〉 연습실 사진 공개 8건 · 〈시카고〉 라디오 출연

사용: python3 scripts/apply-v4-29.py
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
STAMP = '2026-12-31T10:20:00.000Z'

BOOK_ID = 'show_cat_k-pf306492'
DOL_ID = 'show_cat_k-pf306822'
HB_ID = 'show_cat_k-pf301308'

X_BOOK_NY = 'https://x.com/mhicon_musical/status/2138537797233639598'
X_DOL_NY = 'https://x.com/doublek_ent/status/2138560795801948547'
X_HB_REWATCH = 'https://x.com/nangman_b20/status/2138553747756417451'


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


BOOK_NYTIMESALE = {
    'id': 'ev-book-nytimesale',
    'title': '신년 타임세일 — VIP석 4만원 · R석 50%',
    'place': '티켓링크·NOL 티켓·현장',
    'timeText': '판매 12/31(목) 17:00~1/3(일) 23:59 · 적용 12/31(목)~1/7(목) (1/3 18:00 제외)',
    'desc': '신년 타임세일 — VIP석 4만원 · R석 50% · 할인 예매기간 12/31(목) 17시~1/3(일) 23:59 · 할인 공연기간 12/31(목)~1/7(목) 공연 한정, 단 1/3(일) 18시 회차 제외 · 판매처 티켓링크·NOL · 온라인 예매 및 현장 구매 시 사용 가능 · 온라인 예매 시「새해 복 많이 받으세요」권종 선택 시 적용 (공식 X @mhicon_musical 12/31 16:28 게시 이미지 판독)',
    'url': X_BOOK_NY,
    'sourceUrl': X_BOOK_NY,
    **daterange(days('2026-12-31', '2027-01-03')),
    'claimable': False,
}

DOL_NYTIMESALE = {
    'id': 'ev-dol-nytimesale',
    'title': '신년 기념 타임세일 — 전석 40%',
    'place': 'NOL 티켓·티켓링크',
    'timeText': '판매 12/31(목) 18:00~1/3(일) 23:59 · 적용 1/1(금)~1/17(일)',
    'desc': '신년 기념 타임세일 — 전석 40% 할인 · 할인 적용 회차 2027년 1/1(금)~1/17(일) 공연 한정 · 온라인 예매 할인 기간 12/31(목) 18:00~1/3(일) 23:59 · 예매처 NOL 티켓·티켓링크 · 예매 시 [신년 타임세일] 권종 선택 (공식 X @doublek_ent 12/31 18:00 게시 이미지 판독)',
    'url': X_DOL_NY,
    'sourceUrl': X_DOL_NY,
    **daterange(days('2026-12-31', '2027-01-03')),
    'claimable': False,
}

HB_REWATCH_SCRIPT = {
    'id': 'ev-hb-rewatch7-script',
    'title': '7회 관람 혜택 — 대본집 수령 안내 (12/31~1/10)',
    'place': '링크아트센터드림 드림3관 MD/적립부스',
    'timeText': '수령 12/31(목)~1/10(일) (1/4(월)·1/7(목) 제외) · 12/31(목) 16시 공연 종료 후부터',
    'desc': '뮤지컬 <하트비트: 심폐소생일지> 7회 관람 혜택 — 7회 관람 시 증정되는 대본집 입고, 12/31(목) 16시 공연 종료 후부터 수령 가능 · 7회차 혜택 대본집 교환권을 지참하여 MD/적립부스 방문 · 수령 가능 일정 12/31(목)~1/10(일), 1/4(월)·1/7(목) 제외 · 수령 장소 뮤지컬 <하트비트: 심폐소생일지> MD/적립부스(링크아트센터드림 드림3관) · 적립부스 운영시간: 공연 시작 1시간 전~10분 전, 공연 종료 후 10분간 · 1/8(금) 18~20시, 1/9(토) 13~19시, 1/10(일) 12~18시 · 이후 수령 시간 및 장소는 추후 추가 공지 예정 · 실황 OST는 입고 후 공지 예정 (공식 X @nangman_b20 12/31 17:32 게시 이미지 판독)',
    'url': X_HB_REWATCH,
    'sourceUrl': X_HB_REWATCH,
    **daterange([d for d in days('2026-12-31', '2027-01-10') if d not in ('2027-01-04', '2027-01-07')]),
    'claimable': True,
}

CHANGELOG = (
    '   v4 · 29차 수정 — 🎭 2026-12-31 19시 공계 정기 확인(12/31 16:13:34 KST 이후 · 59계정 확인 · xsearch 2패스): 신규 이벤트 3건 — '
    '〈도둑맞은 책〉 신년 타임세일 VIP석 4만원·R석 50% 12/31 17:00~1/3(ev-book-nytimesale · 적용 12/31~1/7, 1/3 18:00 제외) · '
    '〈돌아온다〉 신년 기념 타임세일 전석 40% 12/31 18:00~1/3(ev-dol-nytimesale · 적용 1/1~1/17) · '
    '〈하트비트: 심폐소생일지〉 7회 관람 혜택 대본집 수령 안내 12/31~1/10(ev-hb-rewatch7-script · 1/4·1/7 제외 · claimable) · sw ymv4-v29\n'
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
    assert before_events == 5241, before_events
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

    add(BOOK_ID, '도둑맞은 책', [BOOK_NYTIMESALE])
    add(DOL_ID, '돌아온다', [DOL_NYTIMESALE])
    add(HB_ID, '하트비트: 심폐소생일지', [HB_REWATCH_SCRIPT])

    # 〈하트비트〉 schedule.note — 대본집 입고 안내
    sh = shows[HB_ID]
    sch = sh.get('schedule') or {}
    assert '대본집 입고' not in (sch.get('note') or '')
    sch['note'] = (sch.get('note') or '') + ' · 12/31 17:32 7회 관람 혜택 대본집 입고·수령 안내(공식 X @nangman_b20 2138553747756417451) — 12/31(목) 16시 공연 종료 후부터 수령, 12/31~1/10(1/4·1/7 제외), MD/적립부스, 1/8 18~20시·1/9 13~19시·1/10 12~18시'
    sh['schedule'] = sch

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

    # ---------- 버전 v4 · 29차 ----------
    guide = read(GUIDE)
    old_foot = '<span class="ver">연뮤 정산판 v4 · 28차 수정</span>'
    assert guide.count(old_foot) == 1, guide.count(old_foot)
    guide = guide.replace(old_foot, '<span class="ver">연뮤 정산판 v4 · 29차 수정</span>')
    write(GUIDE, guide)

    index = read(INDEX)
    assert index.count('연뮤 정산판 v4 · 28차 수정') == 1, index.count('연뮤 정산판 v4 · 28차 수정')
    assert index.count('?v=ymv4-v28') == 2, index.count('?v=ymv4-v28')
    index = index.replace('연뮤 정산판 v4 · 28차 수정', '연뮤 정산판 v4 · 29차 수정').replace('?v=ymv4-v28', '?v=ymv4-v29')
    write(INDEX, index)

    app = read(APP)
    assert app.count('./settle-png.js?v=ymv4-v28') == 1, app.count('./settle-png.js?v=ymv4-v28')
    app = app.replace('./settle-png.js?v=ymv4-v28', './settle-png.js?v=ymv4-v29')
    write(APP, app)

    swf = read(SW)
    assert swf.count("const CACHE_VERSION = 'ymv4-v28';") == 1
    swf = swf.replace("const CACHE_VERSION = 'ymv4-v28';", "const CACHE_VERSION = 'ymv4-v29';")
    anchor = '   v4 · 28차 수정 — 🎭'
    assert swf.count(anchor) == 1, swf.count(anchor)
    swf = swf.replace(anchor, CHANGELOG + anchor, 1)
    write(SW, swf)

    print('v4 · 29차 반영 완료 — 신규 이벤트 3 · 회차 변동 0')
    print(' events', before_events, '→', after_events, '| claimable 태그', before_claim, '→', after_claim,
          '| 회차', before_perf, '→', after_perf)


if __name__ == '__main__':
    main()
