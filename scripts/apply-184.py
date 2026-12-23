#!/usr/bin/env python3
"""184차 — 폐막작 빈 회차 26건 일괄 반영 (공식·검증 19건 채움 + 관객 제보 3건 채움 + 유령 회차 3건 삭제 + 아나키스트 note 보강 1건)

근거: /workspace/work-tmp/gap-8shows/found.json · /workspace/exports/2026-12-23-폐막작-빈회차-8편-구글링.md (2026-12-23)

 1. 벙커 트릴로지 (show_cat_k-pf277515) — 프리뷰 12회차 캐스팅 + note '프리뷰'
 2. 미드나잇: 앤틀러스 (show_cat_k-pf299169) — 프리뷰 4회차 캐스팅 (미확인 note 제거)
 3. 유리동물원 (show_cat_k-pf298502) — 개막 주말 2회차 캐스팅
 4. 카즈오 (show_cat_k-pf306547) — 12/4 19:30 캐스팅
 5. 난쟁이들 (show_cat_k-pf275203) — 그래이공DAY 전관 3회차 캐스팅 + note에 '그래이공DAY 전관 · 관객 포토타임 제보 기준' 명시(기존 note 보존)
 6. 미드나잇: 액터뮤지션 THE CHOICE (show_cat_k-pf296139) — 존재하지 않는 유령 회차 3건 삭제 (153 → 150)
 7. 아나키스트 (show_cat_k-pf298593) — 10/14 13:00 note 보강 (cast [] 유지)
 8. 빌리 엘리어트 (show_cat_k-pf284081) — 건드리지 않음 (기존 상태 유지)

벙커 트릴로지 SOLDIER 4 배우명: found.json 초안은 '정연'으로 적었으나 카탈로그의
NOL castCredits 표기·castRoles·actorPhotos·기존 60회차가 모두 '정언'이므로 '정언'으로 반영한다.

사용: python3 scripts/apply-184.py
"""
import copy
import hashlib
import io
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'catalog', 'shows.json')
STAMP = '2026-12-23T11:45:00.000Z'

# ── 1. 벙커 트릴로지 프리뷰 12회차 (SOLDIER 1·2·3·4)
BUNKER = [
    ('2025-12-17', '19:30', ['이석준', '이동하', '문태유', '이진희']),
    ('2025-12-17', '21:10', ['이석준', '이동하', '문태유', '이진희']),
    ('2025-12-18', '19:30', ['최재웅', '신성민', '김시유', '정언']),
    ('2025-12-18', '21:10', ['최재웅', '신성민', '김시유', '정언']),
    ('2025-12-19', '19:30', ['박훈', '박정복', '김바다', '정운선']),
    ('2025-12-19', '21:10', ['박훈', '박정복', '김바다', '정운선']),
    ('2025-12-20', '15:00', ['이석준', '신성민', '김시유', '이진희']),
    ('2025-12-20', '17:00', ['이석준', '신성민', '김시유', '이진희']),
    ('2025-12-20', '19:30', ['이석준', '신성민', '김시유', '이진희']),
    ('2025-12-21', '15:00', ['최재웅', '박정복', '문태유', '정언']),
    ('2025-12-21', '17:00', ['최재웅', '박정복', '문태유', '정언']),
    ('2025-12-21', '19:30', ['최재웅', '박정복', '문태유', '정언']),
]

# ── 2. 미드나잇: 앤틀러스 프리뷰 4회차 (비지터·맨·우먼·멀티 플레이어1·2)
ANTLERS = [
    ('2026-10-05', '18:00', ['김종구', '이창용', '박시인', '정종환', '방가희']),
    ('2026-10-06', '20:00', ['장보람', '박유덕', '여은', '강대운', '송정은']),
    ('2026-10-07', '16:00', ['고상호', '신수빈', '박시인', '정종환', '송정은']),
    ('2026-10-07', '20:00', ['장보람', '이창용', '김리', '정종환', '송정은']),
]

# ── 3. 유리동물원 개막 주말 2회차 (아만다 윙필드·톰 윙필드·로라 윙필드·짐 오코너)
GLASS = [
    ('2026-10-17', '19:00', ['김성령', '장승조', '정운선', '최정우']),
    ('2026-10-18', '15:00', ['최정원', '권율', '임세미', '문유강']),
]

# ── 4. 카즈오 12/4 19:30 (A·B)
KAZUO = [
    ('2026-12-04', '19:30', ['이지하', '최나라']),
]

# ── 5. 난쟁이들 그래이공DAY 전관 3회차 (찰리·빅·인어공주·백설공주·왕자1·왕자2/신데렐라·왕자3)
DWARFS = [
    ('2026-01-13', '20:00', ['기세중', '류제윤', '박슬기', '안상은', '김세진', '김도하', '이건희']),
    ('2026-01-14', '20:00', ['신주협', '장민수', '박새힘', '박시인', '이경욱', '서동진', '신창주']),
    ('2026-01-15', '20:00', ['최민우', '조풍래', '박슬기', '안상은', '선한국', '남민우', '이건희']),
]
DWARF_NOTE_ADD = ' · 그래이공DAY 전관 · 관객 포토타임 제보 기준'

# ── 6. CHOICE 유령 회차 3건 삭제
CHOICE_DELETE = [
    ('2026-08-18', '20:00'),
    ('2026-10-06', '20:00'),
    ('2026-10-07', '16:00'),
]

# ── 7. 아나키스트 note 보강
ANARCHIST = ('2026-10-14', '13:00')
ANARCHIST_NOTE_ADD = (' · 기업 전관 비공개 (공식 X 2차 티켓오픈 안내 @mbz_anarchist '
                      '2095725859877552542 · 10/14 1시 기업 전관 판매 마감)')

SCHED_ADD = {
    'show_cat_k-pf277515': (' · 184차 보강: 프리뷰 12회차(12/17~12/21) 캐스팅 반영 — 공식 SCHEDULE 그래픽 팬 캡처'
                            '(@In_Yeons 2002067702471643615: 12/18·12/20, @hj_always 2007014594305491364: 12/18·12/21)와 '
                            '관객 후기(@Seokjun_useless 2001283272735891495: 12/17, @VraspberryW 2001952692894351607·'
                            '@plingpreen 2001981184226869685: 12/19, @cypress_seoul 2002690970362802565: 12/21) 기준, '
                            '12/17 21:10은 같은 날 19:30과 동일조 적용(SOLDIER 4 배우명은 NOL castCredits 표기 정언) '
                            '→ 프리뷰 12회차 전부 채움(미확인 0)'),
    'show_cat_k-pf299169': (' · 184차 보강: 프리뷰 4회차(10/5 18:00·10/6 20:00·10/7 16:00·10/7 20:00) 캐스팅 반영 — '
                            'NOL 상품 상세 CAST SCHEDULE 이미지(26012145-03·04)와 뮤연·플앱 캐스팅 캘린더 일치, '
                            '공식 X 첫공연 사진(2107057311928005050·2107449570502524960) 부분 일치 → 미확인 0회차'),
    'show_cat_k-pf296139': (' · 184차 보강: NOL 공식 CAST SCHEDULE 이미지(26010167-03: 8/18 공연없음, '
                            '26010167-07: 10/6 공연없음·10/7 20:00만 편성) + 유니플렉스 2026 연간 일정 8월 휴무'
                            '(18·24·31)·뮤연·플앱 150회차 일치 → 존재하지 않는 유령 회차 3건(8/18 20:00·10/6 20:00·'
                            '10/7 16:00) 삭제 → 153→150회차'),
    'show_cat_k-pf275203': (' · 184차 보강: 그래이공DAY #31 전관 3회차(1/13~1/15 20:00) 캐스팅 반영 — '
                            '공식 X 공지(2010980129531707670, 캐스팅 미기재)와 관객 포토타임 제보(@haesol_26·'
                            '@kikimu9090·@raram1201·@w1nterwest·@blue_moon_OOO 등) 기준(각 회차 note에 출처 명시) '
                            '→ 미확인 0회차'),
    'show_cat_k-pf298502': (' · 184차 보강: 개막 주말 2회차(10/17 19:00 첫공·10/18 15:00) 캐스팅 반영 — '
                            '뮤연·커티 캐스팅 캘린더(역할별 일치) + 중앙일보 개막 리뷰(25470937)·관객 후기'
                            '(2111764285651325317·2112112422412812558) 일치 → 전 회차 미확인 0 · 38회차'),
    'show_cat_k-pf298593': (' · 184차 보강: 10/14 13:00 기업 전관 회차 공식 X 2차 티켓오픈 안내(@mbz_anarchist '
                            '2095725859877552542·2097867730187940092: 10/14 1시 회차는 기업 전관으로 판매 마감)로 확인 '
                            '— cast [] 유지 · note에 근거 보강 · 111회차'),
    'show_cat_k-pf306547': (' · 184차 보강: 12/4 19:30 캐스팅 반영 — 한국소극장협회 2026 야간공연관람권·서울연극협회 '
                            '제작사 공고·아트피플 보도자료(메인 캐스트 이지하·최나라, 대학로티켓닷컴 단독 야간공연관람권 '
                            '10,000원) → 전 회차 미확인 0 · 12회차'),
}

MODIFIED = set(SCHED_ADD) | {'show_cat_k-pf284081'}


def sha(obj):
    return hashlib.sha256(json.dumps(obj, ensure_ascii=False, sort_keys=True).encode()).hexdigest()


def perf_map(s):
    return {(p['date'], p['time']): p for p in s['performances']}


def set_cast(s, rows, new_note=None, append_note=None, expect_len=None):
    m = perf_map(s)
    cast_known = set(s['cast'])
    for d, t, c in rows:
        p = m[(d, t)]
        assert expect_len is None or len(c) == expect_len, f'{s["title"]} {d} {t} 길이 {len(c)}'
        assert p['cast'] == [], f'{s["title"]} {d} {t} 기존 cast 비어있지 않음 {p["cast"]}'
        for role, name in zip(s['roles'], c):
            assert name in cast_known, f'{s["title"]} {name} cast 밖'
            assert name in s['castRoles'][role], f'{s["title"]} {d} {t} {name} {role} castRoles 밖'
        p['cast'] = list(c)
        if new_note is not None:
            p['note'] = new_note
        elif append_note is not None:
            old = p.get('note', '')
            p['note'] = (old + append_note) if old else append_note


def main():
    with io.open(P, encoding='utf-8') as fh:
        data = json.load(fh)
    before = copy.deepcopy(data)
    shows = {s['id']: s for s in data['shows']}
    before_shows = {s['id']: s for s in before['shows']}

    # 기준 상태 확인
    note_count_before = sum(1 for s in data['shows'] for p in s.get('performances', []) if p.get('note'))
    claim_before = sum(1 for s in data['shows'] for e in s.get('events', []) if isinstance(e, dict) and 'claimable' in e)
    events_hash_before = sha([s.get('events', []) for s in data['shows']])
    assert note_count_before == 215, note_count_before
    assert claim_before == 5051, claim_before

    # 1. 벙커 트릴로지 — 프리뷰 12회차, note '프리뷰'
    s = shows['show_cat_k-pf277515']
    assert s['roles'] == ['SOLDIER 1', 'SOLDIER 2', 'SOLDIER 3', 'SOLDIER 4']
    set_cast(s, BUNKER, expect_len=4)
    for d, t, _ in BUNKER:
        p = perf_map(s)[(d, t)]
        assert p['note'].startswith('캐스팅 미확인'), p['note']
        p['note'] = '프리뷰'
    s['schedule']['note'] += SCHED_ADD['show_cat_k-pf277515']
    s['updatedAt'] = STAMP

    # 2. 앤틀러스 — 프리뷰 4회차 (미확인 note 제거)
    s = shows['show_cat_k-pf299169']
    assert s['roles'] == ['비지터', '맨', '우먼', '멀티 플레이어1', '멀티 플레이어2']
    set_cast(s, ANTLERS, expect_len=5)
    for d, t, _ in ANTLERS:
        p = perf_map(s)[(d, t)]
        assert p['note'].startswith('캐스팅 미확인'), p['note']
        del p['note']
    s['schedule']['note'] += SCHED_ADD['show_cat_k-pf299169']
    s['updatedAt'] = STAMP

    # 3. 유리동물원 — 2회차
    s = shows['show_cat_k-pf298502']
    assert s['roles'] == ['아만다 윙필드', '톰 윙필드', '로라 윙필드', '짐 오코너']
    set_cast(s, GLASS, expect_len=4)
    s['schedule']['note'] += SCHED_ADD['show_cat_k-pf298502']
    s['updatedAt'] = STAMP

    # 4. 카즈오 — 1회차
    s = shows['show_cat_k-pf306547']
    assert s['roles'] == ['A', 'B']
    set_cast(s, KAZUO, expect_len=2)
    s['schedule']['note'] += SCHED_ADD['show_cat_k-pf306547']
    s['updatedAt'] = STAMP

    # 5. 난쟁이들 — 3회차 + note에 출처 명시 (기존 note 보존)
    s = shows['show_cat_k-pf275203']
    assert s['roles'] == ['찰리', '빅', '인어공주', '백설공주', '왕자1', '왕자2/신데렐라', '왕자3']
    set_cast(s, DWARFS, append_note=DWARF_NOTE_ADD, expect_len=7)
    for d, t, _ in DWARFS:
        p = perf_map(s)[(d, t)]
        assert '그래이공DAY 전관 · 관객 포토타임 제보 기준' in p['note'], p['note']
        assert p.get('badge') == '그래이공 데이', p.get('badge')
    s['schedule']['note'] += SCHED_ADD['show_cat_k-pf275203']
    s['updatedAt'] = STAMP

    # 6. CHOICE — 유령 회차 3건 삭제
    s = shows['show_cat_k-pf296139']
    n0 = len(s['performances'])
    assert n0 == 153, n0
    keys = [(p['date'], p['time']) for p in s['performances']]
    for k in CHOICE_DELETE:
        assert k in keys, k
    s['performances'] = [p for p in s['performances'] if (p['date'], p['time']) not in CHOICE_DELETE]
    assert len(s['performances']) == 150, len(s['performances'])
    assert ('2026-10-07', '20:00') in [(p['date'], p['time']) for p in s['performances']]
    s['schedule']['note'] += SCHED_ADD['show_cat_k-pf296139']
    s['updatedAt'] = STAMP

    # 7. 아나키스트 — note 보강 (cast [] 유지)
    s = shows['show_cat_k-pf298593']
    p = perf_map(s)[ANARCHIST]
    assert p['cast'] == [], p['cast']
    assert p['note'] == '기업 전관 회차 (공식 캐스팅 스케줄 비공개)', p['note']
    p['note'] += ANARCHIST_NOTE_ADD
    s['schedule']['note'] += SCHED_ADD['show_cat_k-pf298593']
    s['updatedAt'] = STAMP

    # ── 정합성: 수정 대상 외 작품(빌리 포함) 완전 불변
    assert data['shows'][0] is not None
    changed_ids = set()
    for sid, bs in before_shows.items():
        if bs != shows[sid]:
            changed_ids.add(sid)
    assert changed_ids == set(SCHED_ADD), changed_ids
    assert before_shows['show_cat_k-pf284081'] == shows['show_cat_k-pf284081'], '빌리 엘리어트 변경됨'

    # ── 이벤트·claimable 완전 불변
    assert sha([s.get('events', []) for s in data['shows']]) == events_hash_before
    claim_after = sum(1 for s in data['shows'] for e in s.get('events', []) if isinstance(e, dict) and 'claimable' in e)
    assert claim_after == 5051, claim_after

    # ── note 유실 0 검증: 기존 215건의 처리 내역을 열거
    after_notes = sum(1 for s in data['shows'] for p in s.get('performances', []) if p.get('note'))
    after_map = {s['id']: perf_map(s) for s in data['shows']}
    unchanged = replaced = extended = removed = deleted = 0
    for sid, bs in before_shows.items():
        am = after_map[sid]
        for p in bs.get('performances', []):
            if not p.get('note'):
                continue
            k = (p['date'], p['time'])
            q = am.get(k)
            if q is None:
                deleted += 1
                assert sid == 'show_cat_k-pf296139' and k in CHOICE_DELETE, (sid, k)
            elif q.get('note') == p['note']:
                unchanged += 1
            elif q.get('note', '').startswith(p['note']):
                extended += 1
                assert sid in ('show_cat_k-pf275203', 'show_cat_k-pf298593'), (sid, k)
            elif p['note'] == '캐스팅 미확인 (프리뷰 회차 공식 캐스팅표 미게시)' and q.get('note') == '프리뷰':
                replaced += 1
                assert sid == 'show_cat_k-pf277515', sid
            elif p['note'] == '캐스팅 미확인 (프리뷰 기간 공식 캐스팅표 미게시)' and 'note' not in q:
                removed += 1
                assert sid == 'show_cat_k-pf299169', sid
            else:
                raise AssertionError(f'예상 밖 note 변경 {sid} {k}: {p["note"]!r} → {q.get("note")!r}')
    assert unchanged + replaced + extended + removed + deleted == 215
    assert (replaced, extended, removed, deleted) == (12, 4, 4, 3), (replaced, extended, removed, deleted)
    assert after_notes == 215 - 4 - 3, after_notes

    # ── 회차 수 검증
    counts = {sid: len(shows[sid]['performances']) for sid in SCHED_ADD}
    assert counts['show_cat_k-pf296139'] == 150
    assert len(shows['show_cat_k-pf277515']['performances']) == 195
    assert len(shows['show_cat_k-pf275203']['performances']) == 152
    assert len(shows['show_cat_k-pf298502']['performances']) == 38
    assert len(shows['show_cat_k-pf298593']['performances']) == 111
    assert len(shows['show_cat_k-pf306547']['performances']) == 12
    assert len(shows['show_cat_k-pf299169']['performances']) == 63
    # 전 작품 회차 중복 없음
    for s in data['shows']:
        ks = [(p['date'], p['time']) for p in s.get('performances', [])]
        assert len(ks) == len(set(ks)), s['id']

    with io.open(P, 'w', encoding='utf-8') as fh:
        json.dump(data, fh, ensure_ascii=False, indent=2)
        fh.write('\n')

    print('184차 반영 완료')
    print(' note: before', note_count_before, '→ after', after_notes,
          f'(유지 {unchanged} · 프리뷰 교체 {replaced} · 출처 이어붙임 {extended} · 미확인 제거 {removed} · 회차 삭제 {deleted})')
    print(' claimable:', claim_after, '· events 불변 OK')
    print(' 회차수:', counts, '(CHOICE 153→150)')
    print(' 변경 작품:', sorted(changed_ids))
    for sid in SCHED_ADD:
        print('  ', sid, shows[sid]['title'], len(shows[sid]['performances']), '회차')


if __name__ == '__main__':
    main()
