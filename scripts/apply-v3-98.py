#!/usr/bin/env python3
"""v3 · 98차 — 2026-12-29 04:05 KST 보충 확인 (2026-12-28 19:00 회차 미확인 18계정 + 23:00 회차 미실행분)

- 공식 X 연결 공연중·공연예정 54계정 + 준공식 3계정 = 57계정 전원 확인
  · 미확인 18계정: 2026-12-28 16:16 KST(= 07:16 UTC) 이후 게시물부터 (xsearch 1패스 3배치)
  · 나머지 39계정: 2026-12-28 19:30 KST(= 10:30 UTC) 이후 게시물부터 (xsearch 1패스 7배치 + 회전 2패스 10배치 + 양 패스 누락 19계정 보충 4배치)
- 16:16 KST 이후 확인 게시물 25건 → 반영 3건(신규 이벤트 5 · 갱신 2):
  1) 〈앨런 튜링〉 공식 X @HJCULTURE 12/29 00:04 「주민진 앨런 데뷔 20주년 기념 타임세일」(2137565357925707846 · 이미지 판독)
     전석 45% · 할인 기간 12/29(화) 00:00~23:59 · 적용 회차 12/29(화)~1/24(일)(그래이공 제외) · 1인 2매
     · 예매처 예스24·놀티켓·네이버 · 권종 [약 20년 됐습니다.] · 무통장 입금 제한 12/29 00:00~23:59
     → ev-al-minjin20 신규
  2) 〈피장파장의 오류〉 공식 X @kontentz 12/28 19:51 「3rd TICKET OPEN — EVENT CALENDAR」(2137501655902064959 · 이미지 판독)
     2차 스페셜 커튼콜 위크 1/19~1/24 · 페어 폴라로이드 증정 위크 1/26~1/31(단&소금/대녕&유리 중 랜덤) ·
     개인 포토카드 증정 데이 2/2 20:00·2/3 16:00·2/6 · 사인회 데이 2/3~2/5 20:00 — 세부 내용은 추후 공지 예정
     → ev-pp-curtain2-0119 · ev-pp-pairpolaroid(claimable true) · ev-pp-postcardday(claimable true) · ev-pp-signing 신규
     → ev-pp-open3 desc·schedule.note 보강
  3) 〈설강화〉 공식 X @pj_deboun 12/28 18:40 「굿바이 포토카드 증정 안내」(2137483759775776969)
     12/28 굿바이 포토카드는 공연 종료 후 티켓부스에서 증정(당초 티켓 수령 시 증정에서 변경)
     → ev-sgh-goodbye-card desc 보강 · url/sourceUrl 갱신
- 제외/비이벤트 20건: 95차 처리분(하트셉수트 스페셜데이·언더문보우 3RD 등) + @od_musical 워더링하이츠 AI드라마 홍보 ·
  @kwaksunyoung511 개인 유튜브 영상 · @tank_of_fire 〈쇄골에 천사가 잠들고 있다〉(공연완료) 7회차 포스터 수령 안내 ·
  @Library_artists 라라라 송년음악회 성료 사진 · @HJCULTURE KoN 팬콘서트 후기 · @t_t_c_c__ 낭독극 사진 ·
  @Junsu_PALMTREE 싱글 음원 발매 2건

사용: python3 scripts/apply-v3-98.py
"""
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'catalog', 'shows.json')
STAMP = '2026-12-28T19:30:00.000Z'

X_AL_SALE = 'https://x.com/HJCULTURE/status/2137565357925707846'
X_PP_CAL = 'https://x.com/kontentz/status/2137501655902064959'
X_SG_GOODBYE = 'https://x.com/pj_deboun/status/2137483759775776969'

AL_ID = 'show_cat_k-pf304068'
PP_ID = 'show_cat_k-pf305019'
SG_ID = 'show_cat_k-pf304882'

AL_SALE = {
    'id': 'ev-al-minjin20',
    'title': '주민진 앨런 데뷔 20주년 기념 타임세일 — 전석 45%',
    'place': '예스24·놀티켓·네이버',
    'timeText': '할인 12/29(화) 00:00~23:59 · 적용 12/29(화)~1/24(일) (그래이공 제외)',
    'desc': '주민진 앨런 데뷔 20주년 기념 타임세일 · 전석 45% · 할인 기간 12/29(화) 00:00~23:59 · 적용 회차 12/29(화)~1/24(일)(그래이공 제외) · 1인 2매 · 예매처 예스24·놀티켓·네이버 · 예매 시 [약 20년 됐습니다.] 권종 선택 · 무통장 입금 예매 제한 12/29(화) 00:00~23:59 · 별도의 할인 증빙 자료는 확인하지 않음 (공식 X @HJCULTURE 12/29 00:04 게시 이미지 판독)',
    'url': X_AL_SALE,
    'sourceUrl': X_AL_SALE,
    'dates': ['2026-12-29'],
    'dateStart': '2026-12-29',
    'dateEnd': '2026-12-29',
    'claimable': False,
}

# 3차 티켓오픈 EVENT CALENDAR (1 JAN - 2 FEB) — 2027-01-19 ~ 2027-02-06 회차와 대조해 날짜·시각 검증
PP_CAL_DESC_TAIL = '3차 티켓오픈 EVENT CALENDAR(공식 X @kontentz 12/28 19:51 게시 이미지 판독)'

PP_CURTAIN2_JAN = {
    'id': 'ev-pp-curtain2-0119',
    'title': '2차 스페셜 커튼콜 위크 (1/19~1/24)',
    'place': '브릭스씨어터',
    'timeText': '1/19(화)~1/24(일)',
    'desc': '3차 티켓오픈 EVENT CALENDAR 표기 — 2차 스페셜 커튼콜 위크(1/19~1/24) · 1/12~1/17 등록분(트리플 적립 + 2차 스페셜 커튼콜 위크)에 이어 1/19~1/24 주간 표기 · 세부 내용은 추후 공지 예정 (공식 X @kontentz 12/28 19:51 게시 EVENT CALENDAR 이미지 판독)',
    'url': X_PP_CAL,
    'sourceUrl': X_PP_CAL,
    'dates': ['2027-01-19', '2027-01-20', '2027-01-21', '2027-01-22', '2027-01-23', '2027-01-24'],
    'dateStart': '2027-01-19',
    'dateEnd': '2027-01-24',
    'claimable': False,
}

PP_PAIRPOLAROID = {
    'id': 'ev-pp-pairpolaroid',
    'title': '페어 폴라로이드 증정 위크 (단&소금 / 대녕&유리 중 랜덤 증정)',
    'place': '브릭스씨어터',
    'timeText': '1/26(화)~1/31(일)',
    'desc': '3차 티켓오픈 EVENT CALENDAR 표기 — 페어 폴라로이드 증정 위크(1/26~1/31) · 단&소금(김단&우소금) / 대녕&유리(윤대녕&정유리) 페어 중 랜덤 증정 · 세부 내용은 추후 공지 예정 (공식 X @kontentz 12/28 19:51 게시 EVENT CALENDAR 이미지 판독)',
    'url': X_PP_CAL,
    'sourceUrl': X_PP_CAL,
    'dates': ['2027-01-26', '2027-01-27', '2027-01-28', '2027-01-29', '2027-01-30', '2027-01-31'],
    'dateStart': '2027-01-26',
    'dateEnd': '2027-01-31',
    'claimable': True,
}

PP_POSTCARDAY = {
    'id': 'ev-pp-postcardday',
    'title': '개인 포토카드 증정 데이 (2/2 20:00 · 2/3 16:00 · 2/6)',
    'place': '브릭스씨어터',
    'timeText': '2/2(화) 20:00 · 2/3(수) 16:00 · 2/6(토) 회차(시각 미표기)',
    'desc': '3차 티켓오픈 EVENT CALENDAR 표기 — 개인 포토카드 증정 데이 · 2/2(화) 8시(20:00) · 2/3(수) 4시(16:00) · 2/6(토, 회차 시각 미표기) · 세부 내용은 추후 공지 예정 (공식 X @kontentz 12/28 19:51 게시 EVENT CALENDAR 이미지 판독)',
    'url': X_PP_CAL,
    'sourceUrl': X_PP_CAL,
    'dates': ['2027-02-02', '2027-02-03', '2027-02-06'],
    'dateStart': '2027-02-02',
    'dateEnd': '2027-02-06',
    'claimable': True,
}

PP_SIGNING = {
    'id': 'ev-pp-signing',
    'title': '사인회 데이 (2/3~2/5 20:00)',
    'place': '브릭스씨어터',
    'timeText': '2/3(수)·2/4(목)·2/5(금) 20:00',
    'desc': '3차 티켓오픈 EVENT CALENDAR 표기 — 사인회 데이(2/3~2/5 8시 = 20:00 회차) · 세부 내용은 추후 공지 예정 (공식 X @kontentz 12/28 19:51 게시 EVENT CALENDAR 이미지 판독)',
    'url': X_PP_CAL,
    'sourceUrl': X_PP_CAL,
    'dates': ['2027-02-03', '2027-02-04', '2027-02-05'],
    'dateStart': '2027-02-03',
    'dateEnd': '2027-02-05',
    'times': ['20:00'],
    'session': 'evening',
    'claimable': False,
}


def main():
    with open(P, encoding='utf-8') as fh:
        data = json.load(fh)
    shows = {s['id']: s for s in data['shows']}

    before_events = sum(len(s.get('events', [])) for s in data['shows'])
    before_claim = sum(1 for s in data['shows'] for e in s.get('events', []) if 'claimable' in e)
    before_perf = sum(len(s.get('performances', [])) for s in data['shows'])

    # ---------- 1) 〈앨런 튜링〉 주민진 앨런 데뷔 20주년 기념 타임세일 ----------
    al = shows[AL_ID]
    assert al['title'] == '앨런 튜링', al['title']
    al_evs = al['events']
    assert not any(e.get('id') == 'ev-al-minjin20' for e in al_evs)
    pc = next(e for e in al_evs if e.get('id') == 'ev-al-postcard')
    al_evs.insert(al_evs.index(pc) + 1, AL_SALE)
    # 적용 회차 검증 — 12/29~1/24 에 공연 있는 날(그래이공 1/9·1/10 제외)이 실제로 존재
    perf_dates = sorted({p['date'] for p in al['performances'] if '2026-12-29' <= p['date'] <= '2027-01-24'})
    assert perf_dates[0] == '2026-12-29' and perf_dates[-1] == '2027-01-24', (perf_dates[0], perf_dates[-1])
    al['updatedAt'] = STAMP

    # ---------- 2) 〈피장파장의 오류〉 3차 티켓오픈 EVENT CALENDAR ----------
    pp = shows[PP_ID]
    assert pp['title'] == '피장파장의 오류', pp['title']
    pp_evs = pp['events']
    have_ids = {e.get('id') for e in pp_evs}
    for nid in ('ev-pp-curtain2-0119', 'ev-pp-pairpolaroid', 'ev-pp-postcardday', 'ev-pp-signing'):
        assert nid not in have_ids, nid

    # 달력 날짜가 실제 performances 와 모두 일치하는지 검증
    perf = {(p['date'], p['time']) for p in pp['performances']}
    perf_by_date = {}
    for p in pp['performances']:
        perf_by_date.setdefault(p['date'], []).append(p['time'])
    # 1) 2차 스페셜 커튼콜 위크 1/19~1/24 — 매일 회차 있음
    for d in PP_CURTAIN2_JAN['dates']:
        assert d in perf_by_date, d
    # 2) 페어 폴라로이드 증정 위크 1/26~1/31 — 매일 회차 있음
    for d in PP_PAIRPOLAROID['dates']:
        assert d in perf_by_date, d
    # 3) 개인 포토카드 증정 데이 — 2/2 20:00 · 2/3 16:00 · 2/6
    assert ('2027-02-02', '20:00') in perf and ('2027-02-03', '16:00') in perf, 'postcard day'
    assert sorted(perf_by_date['2027-02-06']) == ['14:00', '18:00'], perf_by_date['2027-02-06']
    # 4) 사인회 데이 — 2/3·2/4·2/5 20:00
    for d in ('2027-02-03', '2027-02-04', '2027-02-05'):
        assert (d, '20:00') in perf, (d, perf_by_date[d])

    for ev in (PP_CURTAIN2_JAN, PP_PAIRPOLAROID, PP_POSTCARDAY, PP_SIGNING):
        pp_evs.append(ev)

    op = next(e for e in pp_evs if e.get('id') == 'ev-pp-open3')
    op['desc'] += (
        ' · 3차 티켓오픈 EVENT CALENDAR(공식 X @kontentz 12/28 19:51 게시 · 2137501655902064959): '
        '2차 스페셜 커튼콜 위크(1/19~1/24) · 페어 폴라로이드 증정 위크(1/26~1/31 · 단&소금/대녕&유리 중 랜덤 증정) · '
        '개인 포토카드 증정 데이(2/2 20:00 · 2/3 16:00 · 2/6) · 사인회 데이(2/3~2/5 20:00) → 이벤트 4건 등록(세부 내용 추후 공지 예정)'
    )
    pp['schedule']['note'] += (
        ' · 3차 티켓오픈 EVENT CALENDAR(공식 X @kontentz 2026-12-28 19:51 게시 · 2137501655902064959 판독)로 이벤트 4건 추가 등록 — '
        '2차 스페셜 커튼콜 위크(1/19~1/24) · 페어 폴라로이드 증정 위크(1/26~1/31 · 단&소금/대녕&유리 중 랜덤) · '
        '개인 포토카드 증정 데이(2/2 20:00 · 2/3 16:00 · 2/6) · 사인회 데이(2/3~2/5 20:00) — 세부 내용은 추후 공지 예정'
    )
    pp['updatedAt'] = STAMP

    # ---------- 3) 〈설강화〉 굿바이 포토카드 12/28 증정 안내 갱신 ----------
    sg = shows[SG_ID]
    assert sg['title'] == '설강화', sg['title']
    gb = next(e for e in sg['events'] if e.get('id') == 'ev-sgh-goodbye-card')
    assert gb['url'].endswith('/2135208707080548683'), gb['url']
    gb['desc'] += (
        ' · 12/28(월) 당일 공지(공식 X @pj_deboun 18:40) — 12/28 굿바이 포토카드는 공연 종료 후 티켓부스에서 증정'
        '(당초 티켓 수령 시 증정에서 변경 · 운영상 불가피한 사정으로 공연 종료 후 진행)'
    )
    gb['url'] = X_SG_GOODBYE
    gb['sourceUrl'] = X_SG_GOODBYE
    sg['updatedAt'] = STAMP

    # ---------- 검증 ----------
    after_events = sum(len(s.get('events', [])) for s in data['shows'])
    after_claim = sum(1 for s in data['shows'] for e in s.get('events', []) if 'claimable' in e)
    after_perf = sum(len(s.get('performances', [])) for s in data['shows'])
    assert after_events == before_events + 5, (before_events, after_events)
    assert after_claim == before_claim + 5, (before_claim, after_claim)
    assert after_perf == before_perf, (before_perf, after_perf)

    with open(P, 'w', encoding='utf-8') as fh:
        json.dump(data, fh, ensure_ascii=False, indent=2)
        fh.write('\n')

    print('v3 · 98차 반영 완료 — 신규 이벤트 5 (ev-al-minjin20 · ev-pp-curtain2-0119 · ev-pp-pairpolaroid · ev-pp-postcardday · ev-pp-signing) · 갱신 2 (ev-pp-open3 desc·schedule.note · ev-sgh-goodbye-card desc·url)')
    print(' events', before_events, '→', after_events, '| claimable 태그', before_claim, '→', after_claim,
          '| 회차', before_perf, '→', after_perf)


if __name__ == '__main__':
    main()
