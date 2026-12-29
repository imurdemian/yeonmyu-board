#!/usr/bin/env python3
"""v3 · 99차 — 2026-12-29 10:00 KST 정기 공계 확인

- 공식 X 연결 공연중·공연예정 54계정 + 준공식 2계정(@nhn_ticketlink · @culture9uide) = 56계정 전원 확인
  · xsearch 개별 계정 2패스(pass1 10:05~10:14 KST · pass3 10:21~10:22 KST, 4스레드) 교차 확인 — since:2026-12-28 until:2026-12-30
  · 기준 시각 2026-12-29 04:35 KST(= 2026-12-28 19:35 UTC) 이후 게시물 → 6건 포착
  · 예매처 키워드(피처링 티켓오픈 · 그래이공 · 슈가데이 · 링크스페셜데이) 검색 — 신규 전관 공지 0건
- 반영 4건(신규 이벤트 3 · 갱신 1):
  1) 〈미드나잇: 액터뮤지션 THE FINAL〉 공식 X @Midnight_M2017 12/29 10:00 「굿바이 타임세일」(2137715227948904715 · 이미지 판독)
     전석 30,000원 · 적용 회차 12/29(화)~1/3(일) · 판매 기간 12/29(화) 10:00~12/30(수) 23:59 · 예매처 NOL·티켓링크
     · 예매 시 [환상은 아니었어!] 권종 선택 · 타 할인 중복 불가 → ev-mn-goodbyesale 신규
  2) 〈FATED〉 공식 X @Knowerscompany 12/29 10:10 「신년 타임 세일」(2137717975054721423 · 이미지 판독)
     전석 50% · 세일기간 12/29(화) 10:00~23:59 · 적용회차 12/29(화)~1/10(일) · 제외회차 1/1(금) 18:00·1/6(수) 20:00·1/8(금) 20:00·1/9(토) 19:00
     · 1인 4매 · 예매처 티켓링크 → ev-fat-nysale 신규
  3) 〈돌아온다〉 공식 X @doublek_ent 12/29 10:00 「연말 특별 할인」(2137715229819576475 · 이미지 판독)
     전석 50% · 적용 회차 12/29(화)~12/31(목) 공연 한정 · 온라인 예매 12/29(화) 10:00~12/31(목) 18:00
     · 현장 구매 공연 시작 1시간 전부터 · 권종 '연말엔 <돌아온다>' · 예매처 NOL 티켓·티켓링크·현장 → ev-dol-yearendsale 신규
  4) 〈얼음나무 숲〉 공식 X @beautifulway21 12/29 10:00 「3차 티켓 오픈」 재공지(2137715226690588858 · 이미지 2장 판독)
     전관 2/10(수) 20:00·2/11(목) 20:00 추후 별도 오픈 · 3차 티켓 오픈 무통장 입금 결제 불가(제한 12/29(화) 11:00~12/31(목) 23:59)
     → ev-ice-open3 desc 보강 · url/sourceUrl/openUrl 갱신
- 제외/비이벤트 2건: @drdolittle2026 닥터 두리틀 영상 홍보(10:00) · @od_musical 스위니토드 시어터플러스 1월호 화보·인터뷰(10:00)

사용: python3 scripts/apply-v3-99.py
"""
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'catalog', 'shows.json')
STAMP = '2026-12-29T01:15:00.000Z'

X_MN_SALE = 'https://x.com/Midnight_M2017/status/2137715227948904715'
X_FAT_SALE = 'https://x.com/Knowerscompany/status/2137717975054721423'
X_DOL_SALE = 'https://x.com/doublek_ent/status/2137715229819576475'
X_ICE_OPEN3 = 'https://x.com/beautifulway21/status/2137715226690588858'

MN_ID = 'show_cat_k-pf306377'
FAT_ID = 'show_cat_k-pf301565'
DOL_ID = 'show_cat_k-pf306822'
ICE_ID = 'show_cat_k-pf305999'

MN_SALE = {
    'id': 'ev-mn-goodbyesale',
    'title': '굿바이 타임세일 — 전석 30,000원',
    'place': 'NOL·티켓링크',
    'timeText': '판매 12/29(화) 10:00~12/30(수) 23:59 · 적용 12/29(화)~1/3(일)',
    'desc': '굿바이 타임세일 · 전석 30,000원 · 적용 회차 12/29(화)~1/3(일) · 판매 기간 12/29(화) 10:00~12/30(수) 23:59 · 예매처 NOL·티켓링크 · 예매 시 [환상은 아니었어!] 권종 선택 시 할인 적용 · 타 할인과 중복 적용 불가 (공식 X @Midnight_M2017 12/29 10:00 게시 이미지 판독)',
    'url': X_MN_SALE,
    'sourceUrl': X_MN_SALE,
    'dates': ['2026-12-29', '2026-12-30'],
    'dateStart': '2026-12-29',
    'dateEnd': '2026-12-30',
    'claimable': False,
}

FAT_SALE = {
    'id': 'ev-fat-nysale',
    'title': '신년 타임 세일 — 전석 50%',
    'place': '티켓링크',
    'timeText': '세일 12/29(화) 10:00~23:59 · 적용 12/29(화)~1/10(일)',
    'desc': '신년 타임 세일 · 전석 50% · 세일기간 12/29(화) 10:00~23:59 · 적용회차 12/29(화)~1/10(일) · 제외회차 1/1(금) 18:00 · 1/6(수) 20:00 · 1/8(금) 20:00 · 1/9(토) 19:00 · 1인 4매 · 예매처 티켓링크 (공식 X @Knowerscompany 12/29 10:10 게시 이미지 판독)',
    'url': X_FAT_SALE,
    'sourceUrl': X_FAT_SALE,
    'dates': ['2026-12-29'],
    'dateStart': '2026-12-29',
    'dateEnd': '2026-12-29',
    'claimable': False,
}

DOL_SALE = {
    'id': 'ev-dol-yearendsale',
    'title': '연말 특별 할인 — 전석 50%',
    'place': 'NOL·티켓링크·현장',
    'timeText': '판매 12/29(화) 10:00~12/31(목) 18:00 · 적용 12/29(화)~12/31(목)',
    'desc': '연말 특별 할인 · 전석 50% · 적용 회차 12/29(화)~12/31(목) 공연 한정 · 온라인 예매 12/29(화) 10:00~12/31(목) 18:00 · 현장 구매는 해당 공연 시작 1시간 전부터 · 예매 시 \'연말엔 <돌아온다>\' 권종 선택 · 예매처 NOL 티켓·티켓링크·현장 (공식 X @doublek_ent 12/29 10:00 게시 이미지 판독)',
    'url': X_DOL_SALE,
    'sourceUrl': X_DOL_SALE,
    'dates': ['2026-12-29', '2026-12-30', '2026-12-31'],
    'dateStart': '2026-12-29',
    'dateEnd': '2026-12-31',
    'claimable': False,
}


def main():
    with open(P, encoding='utf-8') as fh:
        data = json.load(fh)
    shows = {s['id']: s for s in data['shows']}

    before_events = sum(len(s.get('events', [])) for s in data['shows'])
    before_claim = sum(1 for s in data['shows'] for e in s.get('events', []) if 'claimable' in e)
    before_perf = sum(len(s.get('performances', [])) for s in data['shows'])

    # ---------- 1) 〈미드나잇: 액터뮤지션 THE FINAL〉 굿바이 타임세일 ----------
    mn = shows[MN_ID]
    assert mn['title'] == '미드나잇: 액터뮤지션 THE FINAL', mn['title']
    assert not any(e.get('id') == 'ev-mn-goodbyesale' for e in mn['events'])
    perf = {(p['date'], p['time']) for p in mn['performances']}
    for d in MN_SALE['dates']:
        assert any(pd == d for pd, _ in perf), d
    assert ('2026-12-29', '20:00') in perf and ('2027-01-03', '18:00') in perf
    mn['events'].append(MN_SALE)
    mn['updatedAt'] = STAMP

    # ---------- 2) 〈FATED〉 신년 타임 세일 ----------
    fat = shows[FAT_ID]
    assert fat['title'] == 'FATED', fat['title']
    assert not any(e.get('id') == 'ev-fat-nysale' for e in fat['events'])
    fperf = {(p['date'], p['time']) for p in fat['performances']}
    assert ('2026-12-29', '20:00') in fperf and ('2027-01-01', '18:00') in fperf
    fat['events'].append(FAT_SALE)
    fat['updatedAt'] = STAMP

    # ---------- 3) 〈돌아온다〉 연말 특별 할인 ----------
    dol = shows[DOL_ID]
    assert dol['title'] == '돌아온다', dol['title']
    assert not any(e.get('id') == 'ev-dol-yearendsale' for e in dol['events'])
    dperf = {p['date'] for p in dol['performances']}
    for d in DOL_SALE['dates']:
        assert d in dperf, d
    dol['events'].append(DOL_SALE)
    dol['updatedAt'] = STAMP

    # ---------- 4) 〈얼음나무 숲〉 3차 티켓 오픈 재공지 갱신 ----------
    ice = shows[ICE_ID]
    assert ice['title'] == '얼음나무 숲', ice['title']
    op = next(e for e in ice['events'] if e.get('id') == 'ev-ice-open3')
    assert op['url'].endswith('/2135918475365466370'), op['url']
    op['desc'] += (
        ' · 2/10(수) 20:00·2/11(목) 20:00 공연은 전관으로 추후 별도 오픈'
        ' · 3차 티켓 오픈 시 무통장 입금 결제 불가(무통장 입금 제한 12/29(화) 11:00~12/31(목) 23:59)'
        ' (공식 X @beautifulway21 12/29 10:00 게시 이미지 2장 판독)'
    )
    op['url'] = X_ICE_OPEN3
    op['sourceUrl'] = X_ICE_OPEN3
    op['openUrl'] = X_ICE_OPEN3
    ice['updatedAt'] = STAMP

    # ---------- 검증 ----------
    after_events = sum(len(s.get('events', [])) for s in data['shows'])
    after_claim = sum(1 for s in data['shows'] for e in s.get('events', []) if 'claimable' in e)
    after_perf = sum(len(s.get('performances', [])) for s in data['shows'])
    assert after_events == before_events + 3, (before_events, after_events)
    assert after_claim == before_claim + 3, (before_claim, after_claim)
    assert after_perf == before_perf, (before_perf, after_perf)

    with open(P, 'w', encoding='utf-8') as fh:
        json.dump(data, fh, ensure_ascii=False, indent=2)
        fh.write('\n')

    print('v3 · 99차 반영 완료 — 신규 이벤트 3 (ev-mn-goodbyesale · ev-fat-nysale · ev-dol-yearendsale) · 갱신 1 (ev-ice-open3)')
    print(' events', before_events, '→', after_events, '| claimable 태그', before_claim, '→', after_claim,
          '| 회차', before_perf, '→', after_perf)


if __name__ == '__main__':
    main()
