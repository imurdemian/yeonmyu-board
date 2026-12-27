#!/usr/bin/env python3
"""v3 · 80차 — 2026-12-27 23:00 공식 계정 이벤트·티켓오픈 확인

- 공식 X 연결 공연중·공연예정 61편(고유 52계정 + 준공식 3계정) 확인:
  2026-12-27 19:22 KST(= 10:22 UTC) 이후 게시물 13건 (xsearch --since 2026-12-26 회전 2패스 교차 확인)
  → 신규 4건:
  1) 〈V 에버 애프터〉 공식 X @MJ_Starfish 20:30 「LUCKY DRAW WEEK」 (2137148996494020678 · 이미지 판독)
     12/29(화)~1/3(일) 총 10회차 · 유료 티켓 1매당 1회 참여(티켓 후면 도장) · 경품 12종 · 럭키드로우 부스
     공연 시작 1시간 전~공연 종료 후 15분 운영 · 교환·재추첨 불가
     → 이벤트 1건 추가 ev-v-lucky (claimable true)
  2) 〈V 에버 애프터〉 공식 X @MJ_Starfish 20:35 「스페셜 커튼콜 추가 회차 안내」 (2137150248820912608 · 이미지 판독)
     추가 진행회차 12/29(화) 20:00 · 02. 신이세요? · 일반 커튼콜·공연 전 빈 무대 촬영 불가 ·
     플래시·삼각대 사용·자리 이동 불가
     → 이벤트 1건 추가 ev-v-specialcc-1229 (session evening · times ['20:00'] · claimable false)
  3) 〈WBB: We Borrowed Brokenness〉 공식 X @tank_of_fire 22:14 「유희제 배우 대한민국연극대상 신인연기상 수상 기념 타임세일」
     (2137175403647353108 · 이미지 판독) — 전석 55% · 권종명 '우리 그냥 이 순간을 잠깐만 음미해 볼 수 없을까요?' ·
     할인기간 12/28(월) 10:00~23:59 · 적용회차 유희제 배우 출연 회차 · 1인 2매
     → 이벤트 1건 추가 ev-wbb-yoo55 (claimable false)
  4) 〈WBB: We Borrowed Brokenness〉 공식 X @tank_of_fire 22:16 「혜공 출연 타임세일 OPEN!」
     (2137175864328778223 · 이미지 판독) — 전석 50% · 권종명 '이게 당신에게 도움이 될거에요!' ·
     할인기간 12/29(화) 10:00~12/31(목) 23:59 · 전 회차(제외 회차 없음) · 1인 2매
     → 이벤트 1건 추가 ev-wbb-hyegong50 (claimable false)
- 제외/비이벤트 9건:
  · @nepcontents 20:07~20:08 〈리플리〉 프리뷰 공연 마무리 + 「우영이의 드레스룸」 3/1까지 상시 오픈 안내(4건 동일) → 상시 운영 비이벤트
  · @nangman_b20 21:00·21:05·21:10 〈하트비트: 심폐소생일지〉 공연 영상 공개 M06. 두근두근(페어별 영상 3건) → 비이벤트
  · @kwaksunyoung511 21:59·22:02 곽선영 대한민국연극대상 시상자·기사 링크 → 준공식 개인 계정 비이벤트

사용: python3 scripts/apply-v3-80.py
"""
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'catalog', 'shows.json')
STAMP = '2026-12-27T14:20:00.000Z'

X_V_LUCKY = 'https://x.com/MJ_Starfish/status/2137148996494020678'
X_V_CC = 'https://x.com/MJ_Starfish/status/2137150248820912608'
X_WBB_YOO = 'https://x.com/tank_of_fire/status/2137175403647353108'
X_WBB_HYE = 'https://x.com/tank_of_fire/status/2137175864328778223'

V_ID = 'show_cat_k-pf302270'
WBB_ID = 'show_cat_k-pf306732'

V_LUCKY = {
    'id': 'ev-v-lucky',
    'title': 'LUCKY DRAW WEEK (12/29~1/3)',
    'place': '링크아트센터드림 드림1관',
    'timeText': '12/29(화)~1/3(일) · 10회차 · 공연 시작 1시간 전~공연 종료 후 15분',
    'desc': '진행회차 2026.12.29(화)~2027.1.3(일) 총 10회차 · 해당 회차 유료 티켓 1매당 1회 참여(참여 시 티켓 후면에 도장 날인) · '
            '경품: 페어 폴라로이드(당일 페어 중 랜덤) · 개인 싸인 폴라로이드(당일 캐스트 중 랜덤) · 뮤지컬 〈V에버애프터〉 트리플 적립권 · '
            '싸인 엽서(당일 캐스트 중 랜덤) · 프로필 폴라로이드(당일 캐스트 중 랜덤) · 싸인 미니 캐스팅보드(당일 캐스트 중 랜덤) · '
            '싸인 블랙마켓 카드(당일 캐스트 중 랜덤) · 까먹는 갈릭~! 대신 까먹는 젤리~! · V에버애프터 포토카드 홀더 · 미니 온더락잔 · '
            '새빨간 꽃 비누 · MJStarfish 차기작 50% 할인권 · 럭키드로우 부스는 공연 시작 1시간 전~공연 종료 후 15분까지 운영 · '
            '참여 및 상품 수령은 해당 회차 운영 시간에 한해 가능 · 증정 상품은 교환 및 재추첨 불가 · '
            '특공 회차의 페어폴라는 당일 캐스트가 포함된 전체 페어폴라 중 랜덤으로 증정 (공식 X @MJ_Starfish 12/27 20:30 게시 이미지 판독)',
    'url': X_V_LUCKY,
    'sourceUrl': X_V_LUCKY,
    'dates': ['2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'],
    'dateStart': '2026-12-29',
    'dateEnd': '2027-01-03',
    'claimable': True,
}

V_CC = {
    'id': 'ev-v-specialcc-1229',
    'title': '스페셜 커튼콜 추가 회차 — 02. 신이세요? (12/29 20:00)',
    'place': '링크아트센터드림 드림1관',
    'timeText': '12/29(화) 20:00',
    'desc': '스페셜 커튼콜 추가 진행회차 — 02. 신이세요? · 스페셜 커튼콜은 본 공연 종료 후 잠시간의 준비 시간을 가진 뒤 시작 · '
            '이외의 일반 커튼콜 및 공연 시작 전 빈 무대는 촬영 불가 · 스페셜 커튼콜 촬영 시 플래시 및 삼각대 사용, 촬영을 위한 자리 이동 불가 '
            '(공식 X @MJ_Starfish 12/27 20:35 게시 이미지 판독)',
    'url': X_V_CC,
    'sourceUrl': X_V_CC,
    'dates': ['2026-12-29'],
    'dateStart': '2026-12-29',
    'dateEnd': '2026-12-29',
    'session': 'evening',
    'times': ['20:00'],
    'claimable': False,
}

YOO_PERFS = (
    '12/29 20:00 · 1/1 14:00·18:00 · 1/6 20:00 · 1/8 20:00 · 1/10 18:00 · 1/16 15:00 · 1/17 18:00 · 1/20 20:00 · '
    '1/22 20:00 · 1/24 14:00 · 1/28 20:00 · 1/29 20:00 · 2/2 20:00 · 2/5 20:00 · 2/7 14:00 · 2/9 14:00·18:00 · 2/12 20:00'
)

WBB_YOO = {
    'id': 'ev-wbb-yoo55',
    'title': '유희제 배우 대한민국연극대상 신인연기상 수상 기념 타임세일 — 전석 55%',
    'place': '온라인 예매처',
    'timeText': '판매 12/28(월) 10:00~23:59 · 유희제 배우 출연 회차',
    'desc': '전석 55% 할인 · 권종명 우리 그냥 이 순간을 잠깐만 음미해 볼 수 없을까요? · '
            '적용회차 유희제 배우 출연 회차(현재 공개 회차 19회차: ' + YOO_PERFS + ') · 1인 2매 '
            '(공식 X @tank_of_fire 12/27 22:14 게시 이미지 판독)',
    'url': X_WBB_YOO,
    'sourceUrl': X_WBB_YOO,
    'dates': ['2026-12-28'],
    'dateStart': '2026-12-28',
    'dateEnd': '2026-12-28',
    'claimable': False,
}

WBB_HYE = {
    'id': 'ev-wbb-hyegong50',
    'title': '혜공 출연 타임세일 — 전석 50%',
    'place': '온라인 예매처',
    'timeText': '판매 12/29(화) 10:00~12/31(목) 23:59',
    'desc': '전석 50% 할인 · 권종명 이게 당신에게 도움이 될거에요! · 전 회차 적용(제외 회차 없음) · 1인 2매 · '
            '혜공(혜화로운 공연생활) 출연 타임세일 — 해당 채널 공부방송 12/29(화) 22:10 편 출연 '
            '(공식 X @tank_of_fire 12/27 22:16 게시 이미지 판독)',
    'url': X_WBB_HYE,
    'sourceUrl': X_WBB_HYE,
    'dates': ['2026-12-29', '2026-12-30', '2026-12-31'],
    'dateStart': '2026-12-29',
    'dateEnd': '2026-12-31',
    'claimable': False,
}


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


def main():
    with open(P, encoding='utf-8') as fh:
        data = json.load(fh)
    shows = {s['id']: s for s in data['shows']}

    before_events = sum(len(s.get('events', [])) for s in data['shows'])
    before_claim = sum(1 for s in data['shows'] for e in s.get('events', []) if 'claimable' in e)
    before_perf = sum(len(s.get('performances', [])) for s in data['shows'])

    # 1) 〈V 에버 애프터〉 LUCKY DRAW WEEK + 스페셜 커튼콜 추가 회차
    v = shows[V_ID]
    assert v['title'] == 'V 에버 애프터', v['title']
    # 진행회차 12/29~1/3 = 총 10회차 검증
    v_perfs = [p for p in v['performances'] if '2026-12-29' <= p['date'] <= '2027-01-03']
    assert len(v_perfs) == 10, [(p['date'], p['time']) for p in v_perfs]
    assert any(p['date'] == '2026-12-29' and p['time'] == '20:00' for p in v_perfs)
    n_v_ev = add_events(v, [V_LUCKY, V_CC], after_id='ev-v-doublepoint')
    v['updatedAt'] = STAMP

    # 2) 〈WBB〉 유희제 수상 기념 타임세일 + 혜공 출연 타임세일
    w = shows[WBB_ID]
    assert w['title'] == 'WBB: We Borrowed Brokenness', w['title']
    yoo = [p for p in w['performances'] if p['date'] >= '2026-12-28' and '유희제' in (p.get('cast') or [])]
    assert len(yoo) == 19, [(p['date'], p['time']) for p in yoo]
    n_w_ev = add_events(w, [WBB_YOO], after_id='ev-wbb-open3')
    n_w_ev += add_events(w, [WBB_HYE], after_id='ev-wbb-studycast')
    w['updatedAt'] = STAMP

    added_ev = n_v_ev + n_w_ev
    after_events = sum(len(s.get('events', [])) for s in data['shows'])
    after_claim = sum(1 for s in data['shows'] for e in s.get('events', []) if 'claimable' in e)
    after_perf = sum(len(s.get('performances', [])) for s in data['shows'])
    assert after_events == before_events + added_ev, (before_events, after_events)
    assert after_claim == before_claim + added_ev, (before_claim, after_claim)
    assert after_perf == before_perf

    with open(P, 'w', encoding='utf-8') as fh:
        json.dump(data, fh, ensure_ascii=False, indent=2)
        fh.write('\n')

    print('v3 · 80차 반영 완료 — 신규 이벤트', added_ev,
          '(V 에버 애프터', n_v_ev, '· WBB', n_w_ev, ')')
    print(' events', before_events, '→', after_events, '| claimable 태그', before_claim, '→', after_claim,
          '| 회차', before_perf, '→', after_perf)


if __name__ == '__main__':
    main()
