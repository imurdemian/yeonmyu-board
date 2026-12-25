#!/usr/bin/env python3
"""v3 · 23차 — 기존 이벤트 18건 `dates` ↔ `dateStart/dateEnd` 정합화 · 재관람 공지 2편 summary 보강

① catalog/shows.json — 2026-12-24 13시 공계 확인에서 발견된 기존 이벤트 18건의
   dates / dateStart / dateEnd 불일치를 공식 공지 원문·이미지와 작품 회차로 대조해 정합화.
   원칙: 공지가 말하는 실제 기간으로 dateStart·dateEnd를 맞추고,
   기간제 이벤트는 그 기간의 모든 날짜를 dates로(연속 띠), 특정 회차·오픈일 한정 이벤트는
   해당 날짜만 dates로 둔다 (dates[0] == dateStart, dates[-1] == dateEnd).
② catalog/revisit-cards.json — 〈난쟁이들〉 · 〈은밀하게 위대하게: THE LAST〉
   대표 재관람 공지의 summary를 공지 이미지·원문에서 확인한 칸 수·회차별 혜택으로 보강.

사용: python3 scripts/apply-v3-23.py
"""
import datetime
import io
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'catalog', 'shows.json')
R = os.path.join(ROOT, 'catalog', 'revisit-cards.json')
STAMP = '2026-12-25T02:50:00.000Z'


def dlist(start, end):
    a = datetime.date.fromisoformat(start)
    b = datetime.date.fromisoformat(end)
    out = []
    while a <= b:
        out.append(a.isoformat())
        a += datetime.timedelta(days=1)
    return out


# ── ① 이벤트 18건 정합화 ────────────────────────────────────────────────
# {showId: {eventId: {dateStart?, dateEnd?, dates?, timeText?, desc?}}}
PATCH = {
    'show_cat_k-pf302015': {  # 시카고 · 로마옥 마곡 콜라보 — 공지 이미지: 2인 세트 27년 1월~3월 판매 · 디저트 50% 상시
        'ev-cg-romaok': {
            'dateStart': '2027-01-01', 'dateEnd': '2027-03-14',
            'dates': dlist('2027-01-01', '2027-03-14'),
        },
    },
    'show_cat_k-pf305019': {  # 피장파장의 오류 · 관람 후기 이벤트 — 공지 이미지: 참여 기간 ~27/2/21(일), 공지 12/9
        'ev-pp-review': {
            'dateStart': '2026-12-09', 'dateEnd': '2027-02-21',
            'dates': dlist('2026-12-09', '2027-02-21'),
        },
    },
    'show_cat_k-pf307353': {  # XIA Vol.9 · 시야제한석 티켓 오픈 — 공지: 예매 기간 2026.12.14(월) 19:00~, 대상 12/18~12/20 3회차
        'ev-xia-limited-open': {
            'dateStart': '2026-12-14', 'dateEnd': '2026-12-14',
            'dates': ['2026-12-14'],
            'timeText': '예매 12/14(월) 19:00~ · 대상 12/18(금)~12/20(일) 전 회차',
        },
    },
    'show_cat_k-pf306851': {  # 하트셉수트 · 이집트 최다 방문자 이벤트 — 공지 이미지: 재연 공연 기간 내 회차의 실물 티켓 응모 (12/19~3/21)
        'ev-hs-maxvisitor': {
            'dateStart': '2026-12-19', 'dateEnd': '2027-03-21',
            'dates': dlist('2026-12-19', '2027-03-21'),
        },
    },
    'show_cat_k-pf298801': {  # 브람스 · 굿바이 라스트 할인 — 공지 이미지: 판매기간 2026.10.19(월) 12:00~10.23(금) 12:00 · 적용 10/23까지 전 회차
        'ev-brahm-last-sale': {
            'dateStart': '2026-10-19', 'dateEnd': '2026-10-23',
            'dates': dlist('2026-10-19', '2026-10-23'),
            'timeText': '판매 10/19(월) 12:00~10/23(금) 12:00 · 적용 10/23(금)까지 전 회차',
        },
    },
    'show_cat_k-pf292095': {  # 브로크백 마운틴 · 넵프라이즈 타임세일 — 공지 이미지: 판매 7/31(금) 11:00~8/6(목) 09:59 · 할인 적용 회차 7/31(금)~8/17(월)
        'ev-bb-ts-nepp2': {
            'dateStart': '2026-07-31', 'dateEnd': '2026-08-06',
            'dates': dlist('2026-07-31', '2026-08-06'),
            'desc': '넵프라이즈 타임세일 — R석 40%, S석 50% · 할인 적용 회차 7/31(금)~8/17(월) · 3만원 이상 구매 시 3천원 할인쿠폰',
        },
    },
    'show_cat_k-pf291461': {  # 드라큘라
        # 헌혈 캠페인 — 공지 이미지: 진행 기간 8/1(토)~8/31(월) (굿즈 증정 1,000개 소진 시 종료 · 공연 초대 이벤트 8/1~8/31 · 헌혈증 기부 할인 적용 공연 8/1~8/30)
        'ev-291461-blood': {
            'dateStart': '2026-08-01', 'dateEnd': '2026-08-31',
            'dates': dlist('2026-08-01', '2026-08-31'),
        },
        # 추석 타임세일 — 공지: 판매 기간 9/22~9/28 · 적용 회차 10/5(월) 13:00 · 10/13(화) 19:30
        'ev-291461-ts-1005': {
            'dateStart': '2026-09-22', 'dateEnd': '2026-09-28',
            'dates': dlist('2026-09-22', '2026-09-28'),
        },
    },
    'show_cat_k-pf281820': {  # A여고 사서의 영광과 비극 · 로비 도서관 책거리 — 공지 이미지: 진행 기간 4/14(화)~4/26(일)
        'ev-281820-33': {
            'dateStart': '2026-04-14', 'dateEnd': '2026-04-26',
            'dates': dlist('2026-04-14', '2026-04-26'),
            'timeText': '4/14(화)~4/26(일)',
        },
    },
    'show_cat_k-pf284888': {  # 비스티 · 티켓링크 LINK:72 — 공지: 진행일정 4/24(금) 10:00~4/26(일) 23:59 · 적용회차 4/24(금)~5/7(목)
        'ev-284888-link72': {
            'dateStart': '2026-04-24', 'dateEnd': '2026-04-26',
            'dates': dlist('2026-04-24', '2026-04-26'),
        },
    },
    'show_cat_k-pf284306': {  # 디아길레프
        # 타임세일 1 — 공지: 판매 기간 4/20(월) 10:00~4/23(목) 23:59 · 적용 공연 4/21(화)~5/31(일) (5/5~5/10 제외)
        'ev-284306-sale-0421': {
            'dateStart': '2026-04-20', 'dateEnd': '2026-04-23',
            'dates': dlist('2026-04-20', '2026-04-23'),
        },
        # 넵프라이즈 할인 — 공지: 판매 기간 4/29(수) 11:00~5/6(수) 09:59 · 적용 공연 4/29(수)~5/17(일) (5/5~5/10 제외)
        'ev-284306-nepp': {
            'dateStart': '2026-04-29', 'dateEnd': '2026-05-06',
            'dates': dlist('2026-04-29', '2026-05-06'),
        },
        # 타임세일 2 — 공지: 판매 기간 5/8(금) 10:00~5/10(일) 23:59 · 적용 공연 5/12(화)~5/31(일) (5/14·5/19 제외)
        'ev-284306-sale-0508': {
            'dateStart': '2026-05-08', 'dateEnd': '2026-05-10',
            'dates': dlist('2026-05-08', '2026-05-10'),
        },
    },
    'show_cat_k-pf279311': {  # 국립극단, 반야 아재 · 시야제한석 추가 오픈 — 공지: 예매 개시 5/14(목) 14시 · 대상 5/22~5/31 회차
        'ev-279311-sideopen': {
            'dateStart': '2026-05-14', 'dateEnd': '2026-05-14',
            'dates': ['2026-05-14'],
        },
    },
    'show_cat_k-pf274238': {  # 렌트
        # 렌트 X PHOTOGRAY 콜라보 — 공지: 운영 기간 12/2(화)~2/22(일)
        'ev-274238-photogray': {
            'dateStart': '2025-12-02', 'dateEnd': '2026-02-22',
            'dates': dlist('2025-12-02', '2026-02-22'),
        },
        # 렌트 x 월요라이브 타임세일 — 공지: 할인기간 12/8(월) 19:00~20:00 · 적용회차 12/9~12/28 (12/23~12/25 제외)
        'ev-274238-ts-live': {
            'dateStart': '2025-12-08', 'dateEnd': '2025-12-08',
            'dates': ['2025-12-08'],
        },
    },
    'show_cat_k-pf277616': {  # 보니 앤 클라이드 · 2026 쫀득한 특가 타임세일 — 공지: 판매 2/12(목) 10:00~2/19(목) 09:59 · 적용 가능 회차 2/12(목)~2/28(토)
        'ev-277616-ts-0212': {
            'dateStart': '2026-02-12', 'dateEnd': '2026-02-19',
            'dates': dlist('2026-02-12', '2026-02-19'),
            'timeText': '판매 2/12(목) 10:00~2/19(목) 09:59 · 적용 2/12(목)~2/28(토)',
            'desc': '2026 쫀득한 특가 타임세일 — VIP·R석 30% / S·A석 40% 할인 · 적용 가능 회차 2/12(목)~2/28(토)',
        },
    },
    'show_cat_k-pf282294': {  # 기획초청 Pick크닉, 셋톱박스 · 기대평 초대이벤트 — 공지(1/14) '진행 중' · 공연 기간 1/23~2/1
        'ev-282294-review': {
            'dateStart': '2026-01-14', 'dateEnd': '2026-02-01',
            'dates': dlist('2026-01-14', '2026-02-01'),
        },
    },
}

# ── ② 재관람 공지 summary 2건 보강 ──────────────────────────────────────
# 공지 이미지·원문에서 확인한 칸 수와 회차별 혜택만 적는다 (추측 금지).
REVISIT_SUMMARY = {
    # 〈난쟁이들〉 하얀행 행복 적립 통장 — NOL 상품 이미지(d05b257dc8f1.webp) + X 이어지는 글(rv-b482a8234403)
    'rv-ac8605d7b85e': (
        '총 7칸(하얀행 행복 적립 통장) · 4회 관람 시 전석 40% 할인권 1매 · 7회 관람 시 전석 40% 할인권 1매 & 2025 난쟁이들 포토북 1권. '
        '어른이 뮤지컬 <난쟁이들> — 2번째 관람부터 발급(최초 발급 시 유료 티켓 2장 — 당일 회차와 이전 관람 티켓 — 지참해 플러스씨어터 2층 \'담소\' 계산대). '
        '운영 시간 공연 시작 1시간 전~10분 전 / 공연 종료 후 10분까지(주말·공휴일 낮 공연은 회차 종료 후 10분까지 발급·적립, 낮 공연 티켓으로 저녁 공연 시간 내 발급·적립 불가). '
        '적립은 유료 티켓 소지자 1인 1회, 통장 마지막 칸 적립 불가(동일 회차 중복·지난 공연 적립 불가), 분실·훼손 재발급 및 카드 합산 불가. '
        '할인권 적용 기간 2026년 2월 22일 공연까지(특별 공연 회차·매진 시 사용 불가), 예매 시 \'하얀행 행복 적립 통장 40% 할인권\' 권종 선택 후 관람 당일 매표소에서 실물 할인권 제시(미지참 시 정가 대비 차액 지불), VIP석·R석에만 적용 가능. '
        '통장은 총 3장의 적립 페이지(다음 페이지는 당일 회차 유료 티켓 1장으로 1회 적립).'
    ),
    # 〈은밀하게 위대하게: THE LAST〉 동구통장 — 공지 이미지 2장(32cff6ca736e.webp · 29f05dd90dfd.webp)
    'rv-b428cecca5ae': (
        '총 8칸(동구통장) · 3회 적립 시 30% 할인권 1매 · 6회 적립 시 40% 할인권 1매 · 8회 적립 시 미니 OST + 지정 폴라로이드 1매 · 트랙리스트 추후 안내. '
        '뮤지컬 <은밀하게 위대하게: THE LAST> 10주년 기념 공연 — 동구통장은 유료 관람 두 번째부터 발급(발급 시 첫 번째·두 번째 유료 관람 티켓 함께 제시, 2026년 <은밀하게 위대하게: THE LAST> 티켓에 한함), 관람 당일 한 회차에 한 장의 유료 티켓만 날인(동일 회차 중복 날인 불가). '
        '발급 가능 일자 2026년 1월 31일(토) 2시 공연부터 · 발급 장소 MD부스 · 운영 시간 공연 시작 1시간 전~10분 전까지 / 인터미션 약 15분 / 공연 종료 후 약 10분간. '
        '모든 할인권은 4월 24일(금) 공연까지만 적용 가능(전 등급 적용 가능, 특별 공연 및 매진 회차 사용 불가), 할인권 예매 시 동구통장 소지자 할인 선택 후 예매, 관람 당일 꼭 지참(미지참 시 정가 대비 차액 지불 후 티켓 수령).'
    ),
}


def main():
    with io.open(P, encoding='utf-8') as fh:
        data = json.load(fh)
    shows = {s['id']: s for s in data['shows']}
    before_events = sum(len(s.get('events', [])) for s in data['shows'])
    before_claim = sum(1 for s in data['shows'] for e in s.get('events', []) if 'claimable' in e)
    before_src = sum(1 for s in data['shows'] for e in s.get('events', []) if e.get('sourceUrl'))
    before_perf_note = sum(1 for s in data['shows'] for p in s.get('performances', []) if p.get('note'))
    before_excl = {s['id']: len(s.get('excludedPerformances') or []) for s in data['shows'] if s.get('excludedPerformances')}

    patched = 0
    for sid, evs in PATCH.items():
        s = shows[sid]
        byid = {e['id']: e for e in s.get('events', [])}
        for eid, patch in evs.items():
            e = byid[eid]
            old = {k: e.get(k) for k in ('dateStart', 'dateEnd', 'dates', 'timeText', 'desc')}
            e.update(patch)
            dates = sorted(set(e['dates']))
            assert dates and dates[0] == e['dateStart'] and dates[-1] == e['dateEnd'], (sid, eid, dates[:2], dates[-2:], e['dateStart'], e['dateEnd'])
            assert all(dates[i] < dates[i + 1] for i in range(len(dates) - 1)), (sid, eid)
            assert e.get('claimable') in (True, False), (sid, eid)
            s['updatedAt'] = STAMP
            patched += 1
            print(f'  {sid} / {eid}: {old["dateStart"]}~{old["dateEnd"]} dates={len(old["dates"] or [])} -> {e["dateStart"]}~{e["dateEnd"]} dates={len(e["dates"])}')
    assert patched == 18, patched

    # 전체 events 불일치 0 확인
    bad = []
    for s in data['shows']:
        for e in s.get('events', []):
            dates = sorted(set(e.get('dates') or []))
            if dates and (dates[0] != e.get('dateStart') or dates[-1] != e.get('dateEnd')):
                bad.append((s['id'], e['id'], e.get('dateStart'), e.get('dateEnd'), dates[0], dates[-1]))
    assert not bad, bad[:20]

    after_events = sum(len(s.get('events', [])) for s in data['shows'])
    after_claim = sum(1 for s in data['shows'] for e in s.get('events', []) if 'claimable' in e)
    after_src = sum(1 for s in data['shows'] for e in s.get('events', []) if e.get('sourceUrl'))
    after_perf_note = sum(1 for s in data['shows'] for p in s.get('performances', []) if p.get('note'))
    after_excl = {s['id']: len(s.get('excludedPerformances') or []) for s in data['shows'] if s.get('excludedPerformances')}
    assert (before_events, before_claim, before_src, before_perf_note, before_excl) == \
           (after_events, after_claim, after_src, after_perf_note, after_excl), \
           (before_events, after_events, before_claim, after_claim, before_src, after_src, before_perf_note, after_perf_note)

    with io.open(P, 'w', encoding='utf-8') as fh:
        json.dump(data, fh, ensure_ascii=False, indent=2)
        fh.write('\n')

    # ── revisit-cards.json ──
    with io.open(R, encoding='utf-8') as fh:
        rc = json.load(fh)
    before_counts = dict(rc['counts'])
    hit = 0
    for s in rc['shows']:
        for n in s['notices']:
            if n['id'] in REVISIT_SUMMARY:
                assert len(REVISIT_SUMMARY[n['id']]) <= 600, (n['id'], len(REVISIT_SUMMARY[n['id']]))
                n['summary'] = REVISIT_SUMMARY[n['id']]
                hit += 1
    assert hit == 2, hit
    assert rc['counts'] == before_counts
    with io.open(R, 'w', encoding='utf-8') as fh:
        json.dump(rc, fh, ensure_ascii=False, separators=(',', ':'))

    print('v3 · 23차 반영 완료 — 이벤트 18건 정합화 · 재관람 공지 summary 2건 보강')
    print(f' events {before_events} (유지) · claimable {before_claim} (유지) · sourceUrl {before_src} (유지)')
    print(f' performances[].note {before_perf_note} (유지) · excludedPerformances {len(before_excl)}편 (유지)')
    print(f' revisit-cards: shows {rc["counts"]["shows"]} · notices {rc["counts"]["notices"]} · images {rc["counts"]["images"]}')


if __name__ == '__main__':
    main()
