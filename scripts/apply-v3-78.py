#!/usr/bin/env python3
"""v3 · 78차 — 2026-12-27 19:00 공식 계정 이벤트·티켓오픈 확인

- 공식 X 연결 공연중·공연예정 61편(고유 52계정 + 준공식 3계정) 확인:
  2026-12-27 16:15 KST(= 07:15 UTC) 이후 게시물 8건 (xsearch --since 2026-12-26 회전 2패스 교차 확인)
  → 신규 2건 · 갱신 2건:
  1) 〈나르치스와 골드문트〉 공식 X @sum_navi 16:31 「커튼콜 데이 안내」 (2137089020203282863 · 이미지 판독)
     12/29(화)~1/3(일) 총 10회차 · 위 기간 공연에 한해 커튼콜 사진 및 영상 촬영 가능 ·
     촬영을 위한 이동·삼각대 설치는 제한 · 과도한 연속 촬영과 플래시 자제
     → 이벤트 1건 추가 ev-nar-curtainday (claimable false)
  2) 〈브로큰 넘버스〉 공식 X @nangman_b20 16:57 「캐스팅 변경 안내」 (2137095427006570894 · 이미지 판독)
     12/27(일) 18:00 공연 21역 박선영 → 안상은 (배우 개인 사정) ·
     금일 미수령 티켓 일괄 취소/환불 예정 · 캐스팅 변경 취소·환불은 고객센터 통해 수수료 없이 가능
     → performances 2026-12-27 18:00 캐스트 박선영→안상은 교체 ·
        ev-bn-featuring-1227 desc 출연 표기 갱신 · 캐스팅 변경 이벤트 1건 추가 ev-bn-cast1227
  3) 〈로미오와 줄리엣〉 공식 X @musical_rnj 18:00 「마지막 캐스팅 스케줄 안내」 (2137111244058316866 · SCHEDULE 이미지 판독)
     1/19(화)~1/31(일) 15회차 캐스팅 추가 반영(41→56회차) · schedule.published/note 갱신
     → ev-rnj-lastopen 에 scheduleUrl 추가(티켓오픈 공지와 별도 게시물)
- 제외/비이벤트 4건:
  · @Knowerscompany 17:04 — 〈FATED〉 12/27 18:00 지연 입장 불가 안내 → 운영 안내(이벤트 아님, 12/26 마하고니 선례)
  · @HJCULTURE 17:30 — 〈앨런 튜링〉 MD 〈틴케이스SET〉 일시 품절 및 재입고 안내 → MD 소진/재입고 비이벤트
  · @Midnight_M2017 17:41 — 〈미드나잇: 액터뮤지션 THE FINAL〉 오늘의 단체사진 공개 → 비이벤트
  · @kwaksunyoung511 18:34·18:35 — 곽선영 인스타그램 스토리·게시글 → 준공식 개인 계정 비이벤트

사용: python3 scripts/apply-v3-78.py
"""
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'catalog', 'shows.json')
STAMP = '2026-12-27T10:20:00.000Z'

X_NAR = 'https://x.com/sum_navi/status/2137089020203282863'
X_BN = 'https://x.com/nangman_b20/status/2137095427006570894'
X_RNJ = 'https://x.com/musical_rnj/status/2137111244058316866'

NAR_ID = 'show_cat_narcissus'
BN_ID = 'show_cat_k-pf303594'
RNJ_ID = 'show_cat_k-pf305670'

NAR_EVENT = {
    'id': 'ev-nar-curtainday',
    'title': '커튼콜 데이',
    'place': '예스24 스테이지 1관',
    'timeText': '12/29(화)~1/3(일) · 10회차',
    'desc': '위 기간 공연에 한해 커튼콜 사진 및 영상 촬영 가능 · 촬영을 위한 이동·삼각대 설치는 제한 · 과도한 연속 촬영과 플래시 사용 자제 (공식 X @sum_navi 12/27 16:31 게시 이미지 판독)',
    'url': X_NAR,
    'sourceUrl': X_NAR,
    'dates': ['2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'],
    'dateStart': '2026-12-29',
    'dateEnd': '2027-01-03',
    'claimable': False,
}

BN_EVENT = {
    'id': 'ev-bn-cast1227',
    'title': '캐스팅 변경 — 12/27 18:00 21역 (박선영→안상은)',
    'place': '링크더스페이스 1관',
    'timeText': '12/27(일) 18:00',
    'desc': '배우 개인 사정으로 12/27(일) 18:00 공연 캐스팅 변경 — 21역 박선영 → 안상은 · 금일 미수령 티켓은 일괄 취소·환불 예정 · 캐스팅 변경으로 인한 취소·환불은 고객센터를 통해 수수료 없이 가능(웹·앱 직접 취소 시 수수료 부과) (공식 X @nangman_b20 12/27 16:57 게시 이미지 판독)',
    'url': X_BN,
    'sourceUrl': X_BN,
    'dates': ['2026-12-27'],
    'dateStart': '2026-12-27',
    'dateEnd': '2026-12-27',
    'session': 'evening',
    'times': ['18:00'],
    'claimable': False,
}

# 공식 X @musical_rnj 2026-12-27 18:00 「마지막 캐스팅 스케줄 안내」 SCHEDULE 이미지 판독
# 배역 순서 [로미오, 줄리엣, 벤볼리오, 머큐시오, 티볼트, 영주, 로렌스 신부, 캐퓰릿 부인, 몬테규 부인, 캐퓰릿 경, 유모]
RNJ_PERFS = [
    ('2027-01-19', '19:30', ['남우현', '이루원', '김재한', '박민성', '곽동현', '김준현', '김형묵', '정영아', '류비', '주성중', '김명희']),
    ('2027-01-20', '15:00', ['남우현', '김수', '김재한', '원혁', '선율', '김법래', '김형묵', '정영아', '안유진', '주성중', '김명희']),
    ('2027-01-20', '19:30', ['김희재', '이루원', '김재한', '원혁', '곽동현', '최수형', '박상돈', '정영아', '안유진', '주성중', '김명희']),
    ('2027-01-21', '19:30', ['하성운', '김보라', '유슬기', '원혁', '양희웅', '김준현', '신재희', '백주연', '류비', '김민수', '장예원']),
    ('2027-01-22', '19:30', ['김희재', '김수', '김승훈', '원혁', '양희웅', '김준현', '신재희', '정영아', '안유진', '김민수', '김명희']),
    ('2027-01-23', '14:00', ['라키', '김보라', '유슬기', '박민성', '곽동현', '김법래', '김형묵', '백주연', '류비', '주성중', '장예원']),
    ('2027-01-23', '18:30', ['이경윤', '이루원', '김승훈', '원혁', '양희웅', '김법래', '김형묵', '백주연', '류비', '주성중', '장예원']),
    ('2027-01-24', '14:00', ['라키', '이루원', '유슬기', '이재진', '곽동현', '최수형', '신재희', '정영아', '안유진', '김민수', '김명희']),
    ('2027-01-26', '19:30', ['하성운', '김보라', '김승훈', '원혁', '선율', '김법래', '김형묵', '백주연', '류비', '김민수', '김명희']),
    ('2027-01-27', '19:30', ['남우현', '이루원', '유슬기', '이재진', '곽동현', '김준현', '김형묵', '정영아', '류비', '주성중', '장예원']),
    ('2027-01-28', '19:30', ['김희재', '김수', '유슬기', '이재진', '선율', '최수형', '박상돈', '백주연', '류비', '김민수', '김명희']),
    ('2027-01-29', '19:30', ['남우현', '이루원', '김승훈', '원혁', '선율', '최수형', '신재희', '정영아', '안유진', '김민수', '장예원']),
    ('2027-01-30', '14:00', ['하성운', '김보라', '유슬기', '이재진', '곽동현', '김법래', '김형묵', '백주연', '류비', '주성중', '김명희']),
    ('2027-01-30', '18:30', ['남우현', '이루원', '유슬기', '원혁', '양희웅', '김법래', '신재희', '백주연', '류비', '주성중', '김명희']),
    ('2027-01-31', '14:00', ['김희재', '김수', '김승훈', '원혁', '곽동현', '김준현', '박상돈', '정영아', '안유진', '주성중', '장예원']),
]

RNJ_NOTE_EXTRA = (
    ' · 마지막 SCHEDULE 이미지(공식 X @musical_rnj 2026-12-27 18:00 게시 「마지막 캐스팅 스케줄 안내」 · 2137111244058316866 판독)로 '
    '1/19~1/31 15회차 캐스팅 추가 반영(41→56회차 · 1/25 휴무) — 이미지 내 변경 표시: '
    '1/20 19:30 벤볼리오 김재한 · 1/23 14:00 머큐시오 박민성 · 1/23 18:30 로미오 이경윤 · 1/24 14:00 로미오 라키 · '
    '1/29 19:30 티볼트 선율·영주 최수형·캐퓰릿 경 김민수 · '
    '1/30 14:00 로미오 하성운·줄리엣 김보라·머큐시오 이재진·로렌스 신부 김형묵 · '
    '1/30 18:30 로미오 남우현·줄리엣 이루원·티볼트 양희웅·영주 김법래·로렌스 신부 신재희·캐퓰릿 부인 백주연·캐퓰릿 경 주성중·유모 김명희 · '
    '1/31 14:00 전 배역(김희재·김수·김승훈·원혁·곽동현·김준현·박상돈·정영아·안유진·주성중·장예원)'
)


def add_events(show, rows, after_id=None):
    evs = show.setdefault('events', [])
    ids = {e.get('id') for e in evs}
    added = 0
    for row in rows:
        assert row['id'] not in ids, row['id']
        if after_id:
            idx = next((i for i, e in enumerate(evs) if e.get('id') == after_id), None)
            assert idx is not None, after_id
            evs.insert(idx + 1, row)
            after_id = row['id']
        else:
            evs.append(row)
        ids.add(row['id'])
        added += 1
    return added


def add_perfs(show, rows):
    perfs = show.setdefault('performances', [])
    have = {(p['date'], p['time']) for p in perfs}
    added = 0
    for d, tm, cast in rows:
        assert (d, tm) not in have, (show['id'], d, tm)
        assert cast, (d, tm)
        perfs.append({'date': d, 'time': tm, 'cast': cast})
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

    # 1) 〈나르치스와 골드문트〉 커튼콜 데이
    nar = shows[NAR_ID]
    assert nar['title'] == '나르치스와 골드문트'
    assert 'ev-nar-curtainday' not in {e['id'] for e in nar['events']}
    n_nar_ev = add_events(nar, [NAR_EVENT], after_id='ev-nar-open2')
    nar['updatedAt'] = STAMP

    # 2) 〈브로큰 넘버스〉 12/27 18:00 캐스팅 변경
    bn = shows[BN_ID]
    assert bn['title'] == '브로큰 넘버스 (BROKEN NUMBERS)'
    perf = next(p for p in bn['performances'] if p['date'] == '2026-12-27' and p['time'] == '18:00')
    assert perf['cast'] == ['류찬열', '김준식', '박선영', '최수현', '장민수'], perf['cast']
    perf['cast'][2] = '안상은'
    feat = next(e for e in bn['events'] if e['id'] == 'ev-bn-featuring-1227')
    old_seg = '출연 류찬열 · 김준식 · 박선영 · 최수현 · 장민수'
    assert old_seg in feat['desc'], feat['desc']
    feat['desc'] = feat['desc'].replace(
        old_seg, '출연 류찬열 · 김준식 · 안상은 · 최수현 · 장민수(12/27 당일 캐스팅 변경 — 21역 박선영 → 안상은 · 공식 X 2137095427006570894)')
    n_bn_ev = add_events(bn, [BN_EVENT])
    bsch = bn['schedule']
    b_extra = ' · 12/27(일) 18:00 21역 당일 캐스팅 변경(박선영→안상은 · 공식 X 2137095427006570894) 반영'
    assert b_extra.strip() not in (bsch.get('note') or '')
    bsch['note'] = (bsch.get('note') or '') + b_extra
    bn['updatedAt'] = STAMP

    # 3) 〈로미오와 줄리엣〉 마지막 캐스팅 스케줄(1/19~1/31)
    rnj = shows[RNJ_ID]
    assert rnj['title'] == '로미오와 줄리엣'
    roles = rnj['roles']
    cast_set = set(rnj['cast'])
    role_ok = {}
    for p in rnj['performances']:
        for r, n in zip(roles, p['cast']):
            role_ok.setdefault(r, set()).add(n)
    for d, tm, c in RNJ_PERFS:
        assert len(c) == len(roles), (d, tm)
        for r, n in zip(roles, c):
            assert n in cast_set, n
            assert n in role_ok[r], (d, tm, r, n)
    n_rnj_perf = add_perfs(rnj, RNJ_PERFS)
    rsch = rnj['schedule']
    assert rsch['published'] == '2026.12.15 ~ 2027.01.17', rsch['published']
    rsch['published'] = '2026.12.15 ~ 2027.01.31'
    assert RNJ_NOTE_EXTRA.strip() not in (rsch.get('note') or '')
    rsch['note'] = (rsch.get('note') or '') + RNJ_NOTE_EXTRA
    lastopen = next(e for e in rnj['events'] if e['id'] == 'ev-rnj-lastopen')
    assert not lastopen.get('scheduleUrl')
    lastopen['scheduleUrl'] = X_RNJ
    lastopen['desc'] = (lastopen.get('desc') or '') + ' · 12/27 18:00 마지막 캐스팅 스케줄 별도 공개(1/19~1/31 15회차)'
    rnj['updatedAt'] = STAMP

    added_ev = n_nar_ev + n_bn_ev
    after_events = sum(len(s.get('events', [])) for s in data['shows'])
    after_claim = sum(1 for s in data['shows'] for e in s.get('events', []) if 'claimable' in e)
    after_perf = sum(len(s.get('performances', [])) for s in data['shows'])
    assert after_events == before_events + added_ev, (before_events, after_events)
    assert after_claim == before_claim + added_ev, (before_claim, after_claim)
    assert after_perf == before_perf + n_rnj_perf, (before_perf, after_perf)

    with open(P, 'w', encoding='utf-8') as fh:
        json.dump(data, fh, ensure_ascii=False, indent=2)
        fh.write('\n')

    print('v3 · 78차 반영 완료 — 신규 이벤트', added_ev, '(나르치스', n_nar_ev, '· 브로큰 넘버스', n_bn_ev, ')')
    print(' 회차 +', n_rnj_perf, '(로미오와 줄리엣 1/19~1/31) · 갱신 2(BN 12/27 18:00 캐스트·ev-bn-featuring-1227 desc · RNJ ev-rnj-lastopen scheduleUrl)')
    print(' events', before_events, '→', after_events, '| claimable 태그', before_claim, '→', after_claim,
          '| 회차', before_perf, '→', after_perf)


if __name__ == '__main__':
    main()
