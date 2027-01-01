#!/usr/bin/env python3
"""v4 · 43차 — 오픈런 제외 빈 출연진 전수 보강 · 배치 2·3 (2027 공연중·예정).

배치 2 (2026년 폐막 · 회차 전부 빈 33편 308회차) 조사 결과 — 채울 공식 자료 없음:
  · 전 33편 NOL 상품 페이지 확인(캐스팅 캘린더 미사용 32편 · 〈조각: 사라진 기억〉만 캐스팅 캘린더 사용이나
    2022년 개막 장기상설(오픈런)이라 제외) · NOL 상세 castingInfo·캐스팅표 이미지 없음
  · 뮤연(muyeon.com) 33편 전부 미등재 · 공식 SNS 4편은 공연 종료 후 캐스팅표 게시 확인 불가
  → 추측 채우기 없이 cast [] 유지.

배치 3 (2027 공연중·예정 · 회차 전부 빈 46편 중 채울 수 있는 3편 68회차):
  1) 〈만리향〉 show_cat_k-pf309530 — 12회차 전부 (2027-01-13~01-24)
     · NOL 26017850 casting-schedule API(2027-01-01 조회) 12회차 · 7역(엄마·첫째·아내·둘째·셋째·여자·악사) 14명
     · roles·castRoles·cast 를 NOL 공식 캐스팅으로 채움
  2) 〈일어나라 팔복아〉 show_cat_k-pf309078 — 21회차 (2027-01-01~01-17)
     · NOL 26017730 상세 '캐스팅 스케줄' 이미지(260177302026/12/28/76a05d40.jpg) 판독 — 5역(한상섭·마대철·임숙균·박만수·김운지)
     · 1/5(화)·1/12(화) 휴연 · 1/18~2/1 17회차는 캐스팅 미공개 → cast [] 유지
  3) 〈꽃본듯이〉 show_cat_k-pf307143 — 35회차 전부 (2027-01-08~02-07)
     · 뮤연(muyeon.com/show/PF307143) 캐스팅 일정 35회차 — 전 회차 동일 8인(박정자·박호빈·장재승·임소영·최홍준·황성대·권로·안성채)
     · NOL 상품 P0004947 공식 출연진 8인(응두잇 NOL 원문) · 박정자 35회 전 회차 출연(2026-11-16 언론 보도자료) 일치
     · show.cast 에 빠져 있던 안성채 추가

버전 — index.html 푸터 `v4 · 43차 수정` + `?v=ymv4-v43` 2곳 · js/app.js settle-png import `?v=ymv4-v43`
  · guide.html 푸터 `v4 · 43차 수정` · sw.js `CACHE_VERSION 'ymv4-v43'` + 주석 1줄

사용: python3 scripts/apply-v4-43.py
"""
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'catalog', 'shows.json')
INDEX = os.path.join(ROOT, 'index.html')
GUIDE = os.path.join(ROOT, 'guide.html')
SW = os.path.join(ROOT, 'sw.js')
APP = os.path.join(ROOT, 'js', 'app.js')
STAMP = '2027-01-01T09:20:00.000Z'

MAN_ID = 'show_cat_k-pf309530'
IL_ID = 'show_cat_k-pf309078'
KK_ID = 'show_cat_k-pf307143'

# ── 〈만리향〉 NOL 26017850 casting-schedule API 12회차 ──
MAN_ROLES = ['엄마', '첫째', '아내', '둘째', '셋째', '여자', '악사']
MAN_ROWS = [
    ('2027-01-13', '19:30', ['김은현', '성노진', '정서연', '이교엽', '현혜선', '이진경', '김관주']),
    ('2027-01-14', '19:30', ['김은현', '박신후', '서지유', '김동건', '현혜선', '이진경', '박기순']),
    ('2027-01-15', '19:30', ['김은현', '성노진', '정서연', '이교엽', '박인서', '송영주', '김관주']),
    ('2027-01-16', '15:00', ['김은현', '박신후', '정서연', '이교엽', '현혜선', '송영주', '박기순']),
    ('2027-01-17', '15:00', ['김은현', '성노진', '서지유', '김동건', '박인서', '이진경', '김관주']),
    ('2027-01-18', '19:30', ['이성순', '성노진', '정서연', '이교엽', '현혜선', '이진경', '박기순']),
    ('2027-01-19', '19:30', ['이성순', '박신후', '서지유', '이교엽', '현혜선', '송영주', '김관주']),
    ('2027-01-20', '19:30', ['김은현', '성노진', '서지유', '김동건', '박인서', '송영주', '박기순']),
    ('2027-01-21', '19:30', ['이성순', '박신후', '정서연', '김동건', '박인서', '이진경', '김관주']),
    ('2027-01-22', '19:30', ['김은현', '박신후', '서지유', '이교엽', '박인서', '송영주', '박기순']),
    ('2027-01-23', '15:00', ['김은현', '성노진', '정서연', '김동건', '현혜선', '이진경', '김관주']),
    ('2027-01-24', '15:00', ['김은현', '박신후', '서지유', '김동건', '박인서', '송영주', '박기순']),
]
MAN_CAST_ROLES = {
    '엄마': ['김은현', '이성순'], '첫째': ['성노진', '박신후'], '아내': ['정서연', '서지유'],
    '둘째': ['이교엽', '김동건'], '셋째': ['현혜선', '박인서'], '여자': ['이진경', '송영주'], '악사': ['김관주', '박기순'],
}

# ── 〈일어나라 팔복아〉 NOL 26017730 상세 캐스팅 스케줄 이미지(1/1~1/17 21회차) ──
IL_ROLES = ['한상섭', '마대철', '임숙균', '박만수', '김운지']
IL_ROWS = [
    ('2027-01-01', '18:00', ['조춘호', '한훈', '서주연', '박휘범', '정인영']),
    ('2027-01-02', '15:00', ['조춘호', '한훈', '신서진', '강태우', '조영주']),
    ('2027-01-02', '18:00', ['김권', '심지환', '서주연', '박휘범', '정인영']),
    ('2027-01-03', '15:00', ['조춘호', '심지환', '서주연', '김다엘', '조영주']),
    ('2027-01-03', '18:00', ['김권', '한훈', '신서진', '김다엘', '조영주']),
    ('2027-01-04', '19:30', ['김권', '심지환', '신서진', '강태우', '정인영']),
    ('2027-01-06', '19:30', ['조춘호', '심지환', '신서진', '강태우', '조영주']),
    ('2027-01-07', '19:30', ['김권', '심지환', '신서진', '김다엘', '조영주']),
    ('2027-01-08', '19:30', ['김권', '장건우', '서주연', '김다엘', '조영주']),
    ('2027-01-09', '15:00', ['조춘호', '심지환', '서주연', '김다엘', '조영주']),
    ('2027-01-09', '18:00', ['김권', '심지환', '신서진', '김다엘', '정인영']),
    ('2027-01-10', '15:00', ['김권', '심지환', '신서진', '강태우', '조영주']),
    ('2027-01-10', '18:00', ['조춘호', '한훈', '서주연', '박휘범', '조영주']),
    ('2027-01-11', '19:30', ['김권', '한훈', '서주연', '강태우', '조영주']),
    ('2027-01-13', '19:30', ['조춘호', '한훈', '서주연', '박휘범', '이수연']),
    ('2027-01-14', '19:30', ['한재웅', '심지환', '신서진', '박휘범', '유이수']),
    ('2027-01-15', '19:30', ['김권', '심지환', '이유경', '박휘범', '정인영']),
    ('2027-01-16', '15:00', ['조춘호', '장건우', '서주연', '김다엘', '조영주']),
    ('2027-01-16', '18:00', ['김권', '심지환', '신서진', '박휘범', '정인영']),
    ('2027-01-17', '15:00', ['김권', '장건우', '서주연', '김다엘', '조영주']),
    ('2027-01-17', '18:00', ['조춘호', '심지환', '신서진', '박휘범', '조영주']),
]
IL_CAST_ROLES = {
    '한상섭': ['조춘호', '김권', '한재웅'], '마대철': ['한훈', '심지환', '장건우'],
    '임숙균': ['서주연', '신서진', '이유경'], '박만수': ['박휘범', '강태우', '김다엘'],
    '김운지': ['정인영', '조영주', '이수연', '유이수'],
}

# ── 〈꽃본듯이〉 뮤연 캐스팅 일정 35회차 — 전 회차 동일 8인 ──
KK_CAST = ['박정자', '박호빈', '장재승', '임소영', '최홍준', '황성대', '권로', '안성채']


def read(path):
    with open(path, encoding='utf-8') as fh:
        return fh.read()


def write(path, text):
    with open(path, 'w', encoding='utf-8') as fh:
        fh.write(text)


def fill(show, rows):
    idx = {(p['date'], p['time']): p for p in show['performances']}
    n = 0
    for d, t, names in rows:
        p = idx[(d, t)]
        if p.get('cast'):
            assert p['cast'] == names, (d, t, p['cast'], names)
        else:
            p['cast'] = list(names)
            n += 1
    return n


def main():
    data = json.load(open(P, encoding='utf-8'))
    shows = {s['id']: s for s in data['shows']}
    before_events = sum(len(s.get('events') or []) for s in data['shows'])
    before_perf = sum(len(s.get('performances') or []) for s in data['shows'])
    before_empty = sum(1 for s in data['shows'] for p in (s.get('performances') or []) if not p.get('cast'))

    # ── 1) 〈만리향〉 ──
    man = shows[MAN_ID]
    assert man['title'] == '만리향', man['title']
    assert fill(man, MAN_ROWS) == 12
    assert all(p.get('cast') for p in man['performances'])
    assert len(man['performances']) == 12
    man['roles'] = list(MAN_ROLES)
    man['castRoles'] = MAN_CAST_ROLES
    man['cast'] = [n for r in MAN_ROLES for n in MAN_CAST_ROLES[r]]
    man['castNote'] = (
        'NOL 26017850 casting-schedule API(2027-01-01 조회)의 2027-01-13~01-24 12회차 캐스팅을 그대로 옮겼습니다. '
        '7역(엄마·첫째·아내·둘째·셋째·여자·악사) 더블 캐스팅 14명입니다. '
        '종전에는 캐스팅 달력 응답이 비어 있었고 2027-01-01 재조회에서 12회차 전부가 제공됐습니다.'
    )
    man['schedule']['note'] = (
        'NOL 26017850 공연 일정 12회차(2027-01-13~01-24 · 화~토 19:30 · 토·일 15:00) · '
        '회차별 캐스팅은 NOL casting-schedule API 12회차 그대로 반영 · 100분 · 12세 이상 · 한성아트홀 1관'
    )
    man['updatedAt'] = STAMP

    # ── 2) 〈일어나라 팔복아〉 ──
    il = shows[IL_ID]
    assert il['title'] == '일어나라 팔복아', il['title']
    assert fill(il, IL_ROWS) == 21
    left = [(p['date'], p['time']) for p in il['performances'] if not p.get('cast')]
    assert len(left) == 17 and left[0] == ('2027-01-18', '19:30'), left[:3]
    assert len(il['performances']) == 38
    il['roles'] = list(IL_ROLES)
    il['castRoles'] = IL_CAST_ROLES
    il['cast'] = []
    for r in IL_ROLES:
        for n in IL_CAST_ROLES[r]:
            if n not in il['cast']:
                il['cast'].append(n)
    il['castNote'] = (
        '2027-01-01(v4·42차): NOL 26017730 상세 "캐스팅 스케줄" 이미지(2026-12-28 게시 · '
        'http://ticketimage.interpark.com/260177302026/12/28/76a05d40.jpg)를 판독해 2027-01-01~01-17 21회차의 '
        '5역(한상섭·마대철·임숙균·박만수·김운지) 캐스팅을 반영했습니다. 1/5(화)·1/12(화)는 휴연입니다. '
        '1/18~2/1 17회차는 아직 캐스팅표가 공개되지 않아 비워 두었습니다(공연기간은 2027-02-28까지).'
    )
    il['schedule']['note'] = (
        'NOL 26017730 공연 일정(schedules API)에서 2027-01-01~2027-01-17 21회차 확인 · 공연기간은 2027-02-28까지이나 '
        '현재 NOL 판매 오픈 회차는 2027-01-17까지 21회차(1/18 이후 회차는 추후 공지) · 회차별 캐스팅은 '
        'NOL 상세 캐스팅 스케줄 이미지(1/1~1/17 · 1/5·1/12 휴연)로 21회차 반영 · 80분 · 중학생 이상 · 미래아트홀 · 예매 NOL 26017730'
    )
    il['updatedAt'] = STAMP

    # ── 3) 〈꽃본듯이〉 ──
    kk = shows[KK_ID]
    assert kk['title'] == '꽃본듯이', kk['title']
    assert fill(kk, [(p['date'], p['time'], KK_CAST) for p in kk['performances']]) == 35
    assert all(p.get('cast') for p in kk['performances'])
    assert len(kk['performances']) == 35
    kk['cast'] = list(KK_CAST)
    kk['castNote'] = (
        '전 35회차 동일 캐스팅 8인(박정자·박호빈·장재승·임소영·최홍준·황성대·권로·안성채)입니다. '
        '뮤연(muyeon.com/show/PF307143) 회차별 캐스팅 일정표(캐스팅 마지막 확인 2026-12-31 03:35) 35회차가 '
        'NOL P0004947 공식 출연진 8인(NOL 원문 출연진 기준)과 일치하며, 2026-11-16 언론 보도자료의 '
        '"박정자 35회 전 회차 출연"과도 일치합니다. 회차별 교대 캐스팅은 없습니다.'
    )
    kk['schedule']['note'] = (
        'NOL P0004947 공연 일정 35회차(2027-01-08~02-07) · 회차별 캐스팅은 전 회차 동일 8인(뮤연 캐스팅 일정 · '
        'NOL 공식 출연진 일치) · NOL 상품 공지 "1월 14일(목) 7시 30분 / 1월 16일(토) 2시 공연은 전관 판매로 마감" '
        '안내(전관 판매 마감 — 전관 회차 아님) · 75분 · 13세 이상 관람가능 · 세종문화회관 S씨어터 · 예매 NOL P0004947·세종문화회관 37879'
    )
    kk['updatedAt'] = STAMP

    after_events = sum(len(s.get('events') or []) for s in data['shows'])
    after_perf = sum(len(s.get('performances') or []) for s in data['shows'])
    after_empty = sum(1 for s in data['shows'] for p in (s.get('performances') or []) if not p.get('cast'))
    assert after_events == before_events, (before_events, after_events)
    assert after_perf == before_perf, (before_perf, after_perf)

    data['updatedAt'] = STAMP
    with open(P, 'w', encoding='utf-8') as fh:
        json.dump(data, fh, ensure_ascii=False, indent=2)
        fh.write('\n')

    # ---------- 버전 v4 · 43차 ----------
    guide = read(GUIDE)
    old_foot = '<span class="ver">연뮤 정산판 v4 · 42차 수정</span>'
    assert guide.count(old_foot) == 1, guide.count(old_foot)
    guide = guide.replace(old_foot, '<span class="ver">연뮤 정산판 v4 · 43차 수정</span>')
    write(GUIDE, guide)

    index = read(INDEX)
    assert index.count('연뮤 정산판 v4 · 42차 수정') == 1, index.count('연뮤 정산판 v4 · 42차 수정')
    assert index.count('?v=ymv4-v42') == 2, index.count('?v=ymv4-v42')
    index = index.replace('연뮤 정산판 v4 · 42차 수정', '연뮤 정산판 v4 · 43차 수정').replace('?v=ymv4-v42', '?v=ymv4-v43')
    write(INDEX, index)

    app = read(APP)
    assert app.count('./settle-png.js?v=ymv4-v42') == 1, app.count('./settle-png.js?v=ymv4-v42')
    app = app.replace('./settle-png.js?v=ymv4-v42', './settle-png.js?v=ymv4-v43')
    write(APP, app)

    swf = read(SW)
    assert swf.count("const CACHE_VERSION = 'ymv4-v42';") == 1
    swf = swf.replace("const CACHE_VERSION = 'ymv4-v42';", "const CACHE_VERSION = 'ymv4-v43';")
    anchor = '   v4 · 42차 수정 — 🎭'
    assert swf.count(anchor) == 1, swf.count(anchor)
    swf = swf.replace(anchor, CHANGELOG + anchor, 1)
    write(SW, swf)

    print('v4 · 43차(배치 2·3) 반영 완료 — 캐스팅 채움 68회차(만리향 12 · 일어나라 팔복아 21 · 꽃본듯이 35)')
    print(' 배치 2(2026 폐막 전부 빈 33편) — 공식 캐스팅 자료 없음 → 변경 0')
    print(' 이벤트', before_events, '유지 | 회차', before_perf, '유지 | 전체 빈 cast', before_empty, '→', after_empty)


CHANGELOG = """   v4 · 43차 수정 — 🎭 오픈런 제외 빈 출연진 전수 보강 배치 2·3: 배치 2(2026 폐막 전부 빈 33편 308회차)는 NOL 캐스팅 캘린더·상세 캐스팅표·뮤연 모두 없고 〈조각: 사라진 기억〉만 캘린더가 있으나 2022년 개막 장기상설(오픈런)이라 제외 → 공식 자료 없음으로 cast [] 유지(추측 채우기 없음) · 배치 3(2027 공연중·예정) 채움 3편 68회차: 〈만리향〉 12회차(NOL 26017850 casting-schedule API 12회차·7역 14명 · roles·castRoles·cast 보강) · 〈일어나라 팔복아〉 21회차(NOL 26017730 상세 캐스팅 스케줄 이미지 1/1~01/17 · 5역 · 1/5·1/12 휴연 · 1/18~02/01 17회차 미공개 유지 · roles·castRoles·cast 보강) · 〈꽃본듯이〉 35회차 전부(뮤연 캐스팅 일정 35회차 = 전 회차 동일 8인 · NOL P0004947 공식 출연진·언론 보도 "박정자 35회 전 회차 출연" 일치 · cast 에 안성채 추가) · catalog/shows.json castNote·schedule·updatedAt 갱신(이벤트 0·회차 0 변동) · sw ymv4-v43
"""


if __name__ == '__main__':
    main()
