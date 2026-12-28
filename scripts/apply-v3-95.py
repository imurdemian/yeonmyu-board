#!/usr/bin/env python3
"""v3 · 95차 — 2026-12-28 19:00 공식 계정 이벤트·티켓오픈 확인 (부분 스캔 — xsearch 크레딧 소진)

- 공식 X 연결 공연중·공연예정 54계정 + 준공식 3계정 = 57계정 중
  xsearch 1패스(0회전·6계정 묶음) 4배치(24계정) + fxtwitter 프로필 타임라인 보충 성공 15계정 = 39계정 확인,
  18계정은 xsearch 크레딧 소진(energy_exhausted)·fxtwitter 500/404 로 미확인
- 2026-12-28 16:16 KST(= 07:16 UTC) 이후 확인된 게시물 12건 → 반영 2건(신규 이벤트 1 · 갱신 2필드+캐스팅 2 · 회차 29):
  1) 〈하트셉수트〉 공식 X @gleam__company 12/28 17:00 「스페셜데이 티켓 오픈」(2137458535025999964 · 이미지 5장 판독)
     오픈 12/31(목) 14:00 · 예매처 예스24티켓·티켓링크 · 대상 1/14(목)~1/15(금) 20:00 스페셜 데이 2회차
     · 1/14 20:00 「태양을 지키는 달」(아문 콘서트 · 여은·주다온·장보람·최수현·유소리·박소은)
     · 1/15 20:00 「달을 지키는 태양」(하트셉수트 콘서트 · 신의정·최수진·전성민·제이민·이효은)
     · 스페셜 데이 할인 전석 30% 특가 · 스페셜 기프트(응원봉 + 실루엣 포토카드 세트 · 티켓 수령 시 증정)
     · 포토타임&Q&A · 배우 럭키드로우
     → ev-hs-specialday-open 신규(openUrl) · ev-hs-specialday 갱신(desc·title·claimable true·url) ·
       1/14·1/15 performances 캐스팅 채움 + note · schedule.note 갱신
  2) 〈언더 문보우〉 공식 X @gleam__company 12/28 19:03 「3RD CASTING SCHEDULE」(2137489592114917436 · 이미지 3장 판독)
     오픈 12/30(수) 14:00 · 1/19(화)~2/9(화) · NOL·티켓링크 · 1/30(토)~1/31(일) 4회차는 전관 회차로 추후 별도 오픈
     → ev-um-open3 scheduleUrl 추가 · CASTING SCHEDULE 1/19~2/9 29회차 추가(49→78회차 · 1/30·1/31 4회차 note 전관) ·
       schedule.published 2027.02.09 · note 갱신
- 제외/비이벤트 10건:
  · @i_seensee 17:00·18:00 시카고 X 잇츠라이브 영상 · Goodbye 콰이어 오브 맨 편지
  · @companyrang 18:00 〈풍월주〉 영상 공개 3건 · @drdolittle2026 18:00 〈닥터 두리틀〉 이미지 안내
  · @gleam__company 19:00 〈하트셉수트〉 오늘의 이집트 소식 · 19:03 부연 트윗(이미지 확인 안내)
  · @nangman_b20 18:48 〈하트비트: 심폐소생일지〉 분실물 안내
  · @t_t_c_c__ 19:13 〈브로드웨이 블루스〉 x After 크리스마스 파티 사진

사용: python3 scripts/apply-v3-95.py
"""
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'catalog', 'shows.json')
STAMP = '2026-12-28T10:30:00.000Z'

X_HS = 'https://x.com/gleam__company/status/2137458535025999964'
X_UM_CAST = 'https://x.com/gleam__company/status/2137489592114917436'

HS_ID = 'show_cat_k-pf306851'
UM_ID = 'show_cat_k-pf305850'

HS_SPECIALDAY_OPEN = {
    'id': 'ev-hs-specialday-open',
    'title': '스페셜 데이 티켓오픈 (1/14~1/15)',
    'place': '예스24티켓·티켓링크',
    'timeText': '12/31(목) 14:00 오픈 · 대상 2027-01-14(목)~01-15(금) 20:00',
    'desc': "SPECIAL DAY TICKET OPEN — 오픈 12/31(목) 14:00 · 예매처 예스24티켓·티켓링크 · 대상 1/14(목)·1/15(금) 20:00 스페셜 데이 2회차 · 1/14(목) 20:00 「태양을 지키는 달」(아문이 한 자리에 모이는 특별한 콘서트 · 여은·주다온·장보람·최수현·유소리·박소은) · 1/15(금) 20:00 「달을 지키는 태양」(하트셉수트가 한 자리에 모이는 특별한 콘서트 · 신의정·최수진·전성민·제이민·이효은) · 스페셜 데이 할인 전석 30% 특가 · 스페셜 기프트: 스페셜 데이 응원봉 + 공연 당일 캐스트의 실루엣 포토카드 세트 증정(응원봉 양일 상이 · 티켓 수령 시 기프트 증정) · 스페셜 이벤트: ① 어디에서도 볼 수 없는 특별한 포토타임과 Q&A 세션 ② 배우들이 직접 추첨하는 럭키드로우(폴라로이드·배우 애장품 등 증정) · 캐스팅 스케줄은 제작사 및 배우 사정에 의해 사전 공지 없이 변경될 수 있음 (공식 X @gleam__company 12/28 게시 이미지 5장 판독)",
    'url': X_HS,
    'sourceUrl': X_HS,
    'openUrl': X_HS,
    'dates': ['2026-12-31'],
    'dateStart': '2026-12-31',
    'dateEnd': '2026-12-31',
    'claimable': False,
}

# 공식 X @gleam__company 2026-12-28 19:03 「3RD CASTING SCHEDULE」 CASTING SCHEDULE 이미지 3장 판독 (1/19~2/9)
# 배역 순서 [최인하, 길모현, 백경감, 이창환, 코러스(남), 코러스(여)]
# 1/30(토)~1/31(일) 4회차는 이미지에 회색 음영 + '전관 회차로 추후 별도로 오픈될 예정'
UM_PERFS = [
    ('2027-01-19', '20:00', ['이주순', '이진혁', '안유진', '조현우', '김병영', '박혜원'], None),
    ('2027-01-20', '16:00', ['윤지성', '이시강', '홍륜희', '김태오', '서예준', '유지윤'], None),
    ('2027-01-20', '20:00', ['김우석', '강찬', '홍륜희', '김태오', '서예준', '유지윤'], None),
    ('2027-01-21', '20:00', ['차서원', '김우진', '안유진', '김태오', '서예준', '유지윤'], None),
    ('2027-01-22', '20:00', ['윤지성', '강찬', '홍륜희', '조현우', '김병영', '박혜원'], None),
    ('2027-01-23', '14:00', ['이주순', '김우진', '안유진', '김태오', '김병영', '박혜원'], None),
    ('2027-01-23', '18:00', ['김우석', '이진혁', '안유진', '김태오', '김병영', '박혜원'], None),
    ('2027-01-24', '14:00', ['차서원', '김우진', '홍륜희', '김태오', '서예준', '유지윤'], None),
    ('2027-01-24', '18:00', ['이주순', '이시강', '홍륜희', '김태오', '서예준', '유지윤'], None),
    ('2027-01-26', '20:00', ['차서원', '김우진', '홍륜희', '조현우', '서예준', '유지윤'], None),
    ('2027-01-27', '16:00', ['김우석', '이진혁', '안유진', '조현우', '김병영', '박혜원'], None),
    ('2027-01-27', '20:00', ['차서원', '김우진', '안유진', '조현우', '김병영', '박혜원'], None),
    ('2027-01-28', '20:00', ['이주순', '강찬', '안유진', '김태오', '김병영', '박혜원'], None),
    ('2027-01-29', '20:00', ['윤지성', '이진혁', '홍륜희', '조현우', '서예준', '유지윤'], None),
    ('2027-01-30', '14:00', ['차서원', '이시강', '안유진', '김태오', '김병영', '유지윤'], '전관 회차 (추후 별도 오픈 예정)'),
    ('2027-01-30', '18:00', ['김우석', '김우진', '안유진', '김태오', '김병영', '유지윤'], '전관 회차 (추후 별도 오픈 예정)'),
    ('2027-01-31', '14:00', ['이주순', '이진혁', '홍륜희', '조현우', '서예준', '박혜원'], '전관 회차 (추후 별도 오픈 예정)'),
    ('2027-01-31', '18:00', ['윤지성', '강찬', '홍륜희', '조현우', '서예준', '박혜원'], '전관 회차 (추후 별도 오픈 예정)'),
    ('2027-02-02', '20:00', ['이주순', '김우진', '홍륜희', '조현우', '김병영', '유지윤'], None),
    ('2027-02-03', '16:00', ['김우석', '이진혁', '안유진', '김태오', '서예준', '박혜원'], None),
    ('2027-02-03', '20:00', ['이주순', '김우진', '안유진', '김태오', '서예준', '박혜원'], None),
    ('2027-02-04', '20:00', ['차서원', '이진혁', '홍륜희', '조현우', '김병영', '박혜원'], None),
    ('2027-02-05', '20:00', ['윤지성', '강찬', '안유진', '김태오', '김병영', '유지윤'], None),
    ('2027-02-06', '14:00', ['차서원', '이진혁', '홍륜희', '조현우', '서예준', '박혜원'], None),
    ('2027-02-06', '18:00', ['윤지성', '김우진', '홍륜희', '조현우', '서예준', '유지윤'], None),
    ('2027-02-08', '14:00', ['이주순', '이시강', '안유진', '김태오', '김병영', '유지윤'], None),
    ('2027-02-08', '18:00', ['김우석', '강찬', '안유진', '김태오', '김병영', '유지윤'], None),
    ('2027-02-09', '14:00', ['윤지성', '김우진', '홍륜희', '조현우', '서예준', '유지윤'], None),
    ('2027-02-09', '18:00', ['차서원', '이진혁', '홍륜희', '조현우', '서예준', '박혜원'], None),
]

HS_SPECIALDAY = {
    '2027-01-14': ('여은·주다온·장보람·최수현·유소리·박소은', ['여은', '주다온', '장보람', '최수현', '유소리', '박소은'],
                   '아문 콘서트 「태양을 지키는 달」'),
    '2027-01-15': ('신의정·최수진·전성민·제이민·이효은', ['신의정', '최수진', '전성민', '제이민', '이효은'],
                   '하트셉수트 콘서트 「달을 지키는 태양」'),
}


def main():
    with open(P, encoding='utf-8') as fh:
        data = json.load(fh)
    shows = {s['id']: s for s in data['shows']}

    before_events = sum(len(s.get('events', [])) for s in data['shows'])
    before_claim = sum(1 for s in data['shows'] for e in s.get('events', []) if 'claimable' in e)
    before_perf = sum(len(s.get('performances', [])) for s in data['shows'])

    # ---------- 1) 〈하트셉수트〉 스페셜 데이 티켓오픈 + 스페셜 데이 2회차 캐스팅 ----------
    hs = shows[HS_ID]
    assert hs['title'] == '하트셉수트'
    evs = hs['events']
    assert not any(e.get('id') == 'ev-hs-specialday-open' for e in evs)
    sd = next(e for e in evs if e.get('id') == 'ev-hs-specialday')
    assert sd['title'] == '스페셜 데이 (1/14·1/15 20:00)', sd['title']
    assert sd['claimable'] is False
    # 신규 티켓오픈 이벤트를 ev-hs-specialday 뒤에 삽입
    idx = evs.index(sd)
    evs.insert(idx + 1, HS_SPECIALDAY_OPEN)
    # 기존 스페셜 데이 이벤트 갱신 (스페셜 기프트 = 당일 유료 티켓 소지자 현장 수령 실물 → claimable true)
    sd['title'] = '스페셜 데이 「태양을 지키는 달」·「달을 지키는 태양」 — 전석 30% 특가 · 응원봉+포토카드 증정'
    sd['timeText'] = '1/14(목) 20:00 · 1/15(금) 20:00 (티켓오픈 12/31(목) 14:00)'
    sd['desc'] = (
        "스페셜 데이 — 1/14(목) 20:00 「태양을 지키는 달」(아문이 한 자리에 모이는 특별한 콘서트 · 여은·주다온·장보람·최수현·유소리·박소은) · "
        "1/15(금) 20:00 「달을 지키는 태양」(하트셉수트가 한 자리에 모이는 특별한 콘서트 · 신의정·최수진·전성민·제이민·이효은) · "
        '스페셜 데이 할인 전석 30% 특가 · 스페셜 기프트: 스페셜 데이 응원봉 + 공연 당일 캐스트의 실루엣 포토카드 세트 증정(응원봉 양일 상이 · 티켓 수령 시 기프트 증정) · '
        '스페셜 이벤트: ① 어디에서도 볼 수 없는 특별한 포토타임과 Q&A 세션 ② 배우들이 직접 추첨하는 럭키드로우(폴라로이드·배우 애장품 등 증정) · '
        '스페셜 데이 티켓오픈 12/31(목) 14:00(예스24티켓·티켓링크) · 캐스팅 스케줄은 제작사 및 배우 사정에 의해 사전 공지 없이 변경될 수 있음 '
        '(공식 X @gleam__company 12/28 게시 이미지 5장 판독)'
    )
    sd['url'] = X_HS
    sd['sourceUrl'] = X_HS
    sd['claimable'] = True

    # 1/14·1/15 20:00 performances 캐스팅 채움
    for d, (_, cast, note) in HS_SPECIALDAY.items():
        p = next(x for x in hs['performances'] if x['date'] == d and x['time'] == '20:00')
        assert p.get('cast') == [], (d, p)
        assert p.get('badge') == '스페셜 데이', p
        p['cast'] = cast
        p['note'] = note
        # castRoles 그룹과 일치 확인
        role = '아문' if d == '2027-01-14' else '하트셉수트'
        group = set(hs['castRoles'][role])
        assert set(cast) <= group, (d, role, set(cast) - group)

    sch = hs['schedule']
    tail = '→ 빈 캐스팅 회차 2/57 유지'
    assert sch['note'].endswith(tail), sch['note'][-60:]
    sch['note'] += (
        ' · 12/28 17:00 스페셜 데이 티켓 오픈 공지(공식 X @gleam__company 2137458535025999964 · 이미지 5장 판독)로 '
        '스페셜 데이 2회차 캐스팅 공개 — 1/14(목) 20:00 「태양을 지키는 달」 아문 6인(여은·주다온·장보람·최수현·유소리·박소은) / '
        '1/15(금) 20:00 「달을 지키는 태양」 하트셉수트 5인(신의정·최수진·전성민·제이민·이효은) · '
        '빈 캐스팅 회차 0/57 (스페셜 데이 티켓오픈 12/31(목) 14:00 · 예스24티켓·티켓링크)'
    )
    hs['updatedAt'] = STAMP

    # ---------- 2) 〈언더 문보우〉 3RD CASTING SCHEDULE — 1/19~2/9 29회차 + scheduleUrl ----------
    um = shows[UM_ID]
    assert um['title'] == '언더 문보우 (UNDER MOONBOW)'
    op = next(e for e in um['events'] if e.get('id') == 'ev-um-open3')
    assert 'scheduleUrl' not in op
    op['scheduleUrl'] = X_UM_CAST
    op['desc'] += (
        ' · 3RD CASTING SCHEDULE(12/28 19:03 게시 · 공식 X @gleam__company): 1/19~2/9 29회차 캐스팅 공개 · '
        '1/30(토)~1/31(일) 4회차는 전관 회차로 추후 별도 오픈 예정'
    )
    assert len(um['performances']) == 49, len(um['performances'])
    have = {(p['date'], p['time']) for p in um['performances']}
    roles = um['roles']
    assert roles == ['최인하', '길모현', '백경감', '이창환', '코러스(남)', '코러스(여)'], roles
    groups = {r: set(a) for r, a in um['castRoles'].items()}
    for d, tm, cast, note in UM_PERFS:
        assert (d, tm) not in have, (d, tm)
        assert len(cast) == 6 and all(cast), (d, tm, cast)
        for role, name in zip(roles, cast):
            assert name in groups[role], (d, tm, role, name)
        row = {'date': d, 'time': tm, 'cast': cast}
        if note:
            row['note'] = note
        um['performances'].append(row)
        have.add((d, tm))
    um['performances'].sort(key=lambda p: (p['date'], p['time']))
    assert len(um['performances']) == 78, len(um['performances'])
    # 1/30·1/31 전관 회차 4개 확인, 그 외 note 없음
    flagged = [(p['date'], p['time']) for p in um['performances'] if p.get('note')]
    assert flagged == [('2027-01-30', '14:00'), ('2027-01-30', '18:00'), ('2027-01-31', '14:00'), ('2027-01-31', '18:00')], flagged
    usch = um['schedule']
    assert usch['published'] == '2026.12.15 ~ 2027.01.17', usch['published']
    usch['published'] = '2026.12.15 ~ 2027.02.09'
    usch['note'] += (
        ' · 3RD CASTING SCHEDULE 이미지(공식 X @gleam__company 2026-12-28 19:03 게시 · 2137489592114917436 판독)로 '
        '1/19~2/9 29회차 캐스팅 추가 반영(49→78회차 · 1/25·2/1 공연 없음 · 1/30(토)~1/31(일) 4회차는 전관 회차로 추후 별도 오픈 예정 → '
        'performances note 표기 · 2/8(월) 14:00·18:00 2회차) · 3차 티켓오픈 12/30(수) 14:00(1/19~2/9 · NOL·티켓링크 · scheduleUrl 연결)'
    )
    um['updatedAt'] = STAMP

    # ---------- 검증 ----------
    after_events = sum(len(s.get('events', [])) for s in data['shows'])
    after_claim = sum(1 for s in data['shows'] for e in s.get('events', []) if 'claimable' in e)
    after_perf = sum(len(s.get('performances', [])) for s in data['shows'])
    assert after_events == before_events + 1, (before_events, after_events)
    assert after_claim == before_claim + 1, (before_claim, after_claim)
    assert after_perf == before_perf + 29, (before_perf, after_perf)

    with open(P, 'w', encoding='utf-8') as fh:
        json.dump(data, fh, ensure_ascii=False, indent=2)
        fh.write('\n')

    print('v3 · 95차 반영 완료 — 신규 이벤트 1 (ev-hs-specialday-open) · 갱신 ev-hs-specialday · ev-um-open3(scheduleUrl) · ev-um-open3 desc')
    print(' 회차 +29 (언더 문보우 49→78회차 · 전관 1/30~1/31 4회차 note) · 하트셉수트 1/14·1/15 스페셜 데이 캐스팅 2회차')
    print(' events', before_events, '→', after_events, '| claimable 태그', before_claim, '→', after_claim,
          '| 회차', before_perf, '→', after_perf)


if __name__ == '__main__':
    main()
