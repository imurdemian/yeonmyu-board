#!/usr/bin/env python3
"""v3 · 87차 — 2026-12-28 13:00 공식 계정·예매처·IG 전용 작품 정기 확인

- 공식 X 연결 공연중·공연예정 63편(고유 54계정 + 예매처 2계정 = 56계정) 확인:
  2026-12-28 10:40 KST(= 01:40 UTC) 이후 게시물 — xsearch `since:2026-12-27 until:2026-12-29`
  2패스(1패스 · 2패스) 교차 확인.
  → 신규 이벤트 7건 · 갱신 1건 · 회차 캐스팅 변경 1건(풍월주 1/12 20:00):
  1) 〈풍월주〉 @companyrang 12/28 11:00 「캐스팅 변경 안내」 (2137367934163206427 · 이미지 판독)
     — 1/12(화) 20:00 진성여왕 役 이경미 → 송문선 · 취소·환불 12/31(목) 17:00까지 예매처 고객센터
     (수수료 없음 · 12/28(월) 11:00 이전 예매 건 한정 · 웹/모바일 직접 취소 시 수수료 발생)
     → ev-pw-cast0128 (claimable false · session evening · times 20:00) + performances 1/12 20:00 캐스트 갱신
  2) 〈사춘기〉 @welcomefunny_ 12/28 11:00 「앵콜 데이」 (2137367935383400608 · 이미지 판독)
     — 커튼콜 종료 후 ‘M12. 사랑해’ 완성곡 포함 총 3곡 앵콜 · 1/5(화)~1/10(일)
     (1/9(토) 19:00·1/10(일) 18:00 회차 제외) · 나머지 2곡 랜덤 · 촬영 불가 · 중간 퇴장 재입장 불가
     → ev-sch-encore3 (claimable false)
  3) 〈사춘기〉 @welcomefunny_ 12/28 11:00 「멜로디 카드 증정」 (2137367938994769928 · 이미지 판독)
     — 기존 ev-sch-melodycard(1/5~1/10) desc·url·sourceUrl 보강
     (‘M12. 사랑해’ 멜로디 카드 · 매표소에서 유료 티켓 수령 시 증정 · 음원 다운로드 2027-01-31까지)
  4) 〈리턴 투 햄릿〉 @parkcompany1 12/28 11:00 「수다데이」 (2137367943075807379 · 이미지 판독)
     — 1/20(수) 16:00 공연 종료 후 장진 연출과 함께하는 수다데이 · 국립극장·NOL
     · [수다데이할인] 권종 선택 시 R·S석 30% 할인(1/20 16:00 공연 한정 · 온라인·현장 구매 모두 적용)
     → ev-ham-talkday (claimable false · times 16:00)
  5) 〈여신님이 보고 계셔〉 @thegoddess_yw 12/28 12:00 「공연 사진 엽서 증정 위크」
     (2137383032613151063 · 이미지 판독) — 1/5(화)~1/10(일) · 유료 티켓 1매당 당일 캐스트
     공연 사진 엽서 1set · 매표소 티켓 수령 시 증정 → ev-gd-photo-postcard (claimable true)
  6) 〈설강화〉 @pj_deboun 12/28 12:00 「럭키드로우 이벤트 안내」 (2137383043837104196 · 이미지 판독)
     — 12/30(수)~1/1(금) 14:00 회차 · 유료 티켓 1매당 참여 1회 · 적립 부스 운영 시간(시작 1시간 전~20분 전,
     종료 후 10분) · 선택·교환·재추첨 불가 · 음원 SET·미공개 콘텐츠·굿바이 포토카드 SET·증빙패스+더블적립권·
     사인 프로그램북·사인 포스터·〈킬링디어〉 초대권·페어 폴라로이드·쿠키
     → ev-sgh-luckydraw (claimable true)
  7) 〈시카고〉 @i_seensee 12/28 13:00 「월요라이브 <시카고> On air」 (2137398143239024917 · 이미지 판독)
     — 라이브 2시간(12/28 20:00~22:00) VIP/R/S/A 20% ‘All That Jazz’ 권종 · 라이브 종료 후
     12/28 22:00~12/30 23:59 15% ‘월요라이브 타임세일’ 권종 · 공연 1/1~1/27 · 제외 회차 별도 · 1인 4매
     → ev-chi-mondaylive (claimable false)
  8) 〈앨런 튜링〉 @HJCULTURE 12/28 13:09 「그래이공 시야제한석 오픈 안내」 (2137400489864048641 · 이미지 판독)
     — 시야제한석 A열 1번·G~M열 1번·K~M열 2번 · 50% (38,500원) · 판매 12/28(월) 16:00 ·
     공연 1/9(토)~1/10(일) · 예스24 단독 → ev-al-gayrestricted (claimable false)

- IG 전용 순환(offset 0~24 · 25편 · 가나다순 · 인스타그램 로그인 없이 공개 web_search·예매처·KOPIS 대조)
  → 신규 반영 0건 (종료 7편 + 진행 중 18편 확인) · ig-cursor.json offset 0 → 25
- 예매처 전관: @nhn_ticketlink 12/27 18:00 피처링_트랙 62 〈풍월주〉(ev-pw-featuring62 기반영) ·
  @culture9uide 12/28 11:27 풍월주 단관 #17 결제 안내(ev-pw-dangwan 기반영) · 키워드 검색 신규 없음.
- 제외/비이벤트: 〈종의 기원〉 실황 OST 추가 수령 안내(@beautifulway21 · 공연완료 작품) · 수레바퀴 아래서
  공연 사진 공개 4건 · 두 번째 아이 캐릭터 포스터 3건 · 춘풍처도 온다 3건 · 리플리 2차 티켓오픈 TODAY
  (ev-rep-open2 기반영) · 로미오와 줄리엣 KBS 뉴스·인터뷰 안내 · 마하고니 마이크 테스트 #10 ·
  NTCK_ 연말 인사 · 유세윤과 i들 콘서트 티켓오픈(카탈로그 작품 아님).

사용: python3 scripts/apply-v3-87.py
"""
import json
import os
from datetime import date, timedelta

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'catalog', 'shows.json')
STAMP = '2026-12-28T04:15:00.000Z'


def date_range(a, b):
    d0 = date.fromisoformat(a)
    d1 = date.fromisoformat(b)
    out = []
    while d0 <= d1:
        out.append(d0.isoformat())
        d0 += timedelta(days=1)
    return out


PW_CAST = {
    'id': 'ev-pw-cast0128',
    'title': '캐스팅 변경 — 1/12(화) 20:00 진성여왕 役 (이경미→송문선)',
    'place': '플러스씨어터',
    'timeText': '1/12(화) 20:00',
    'desc': '진성여왕役 이경미 배우 개인 사정으로 캐스팅 변경 · 1/12(화) 20:00 이경미 → 송문선 · '
            '캐스팅 변경으로 인한 예매 취소·환불은 12/31(목) 17:00까지 각 예매처 고객센터 접수 시 수수료 없음 '
            '(12/28(월) 11:00 이전 예매 건에 한함 · 웹/모바일 직접 취소 시 수수료 발생) · '
            '예스24티켓 1544-6399 / 티켓링크 1588-7890 '
            '(공식 X @companyrang 12/28 11:00 게시 이미지 판독)',
    'url': 'https://x.com/companyrang/status/2137367934163206427',
    'sourceUrl': 'https://x.com/companyrang/status/2137367934163206427',
    'dates': ['2027-01-12'],
    'dateStart': '2027-01-12',
    'dateEnd': '2027-01-12',
    'session': 'evening',
    'times': ['20:00'],
    'claimable': False,
}

SCH_ENCORE3 = {
    'id': 'ev-sch-encore3',
    'title': '앵콜 데이 — 1/5~1/10 (1/9 19:00·1/10 18:00 회차 제외)',
    'place': '예그린씨어터',
    'timeText': '1/5(화)~1/10(일) · 1/9(토) 19:00·1/10(일) 18:00 회차 제외',
    'desc': '커튼콜 종료 후 ‘M12. 사랑해’ 완성곡을 포함한 총 3곡의 앵콜 진행 · '
            '‘M12. 사랑해’를 제외한 나머지 2곡은 랜덤으로 진행 · '
            '공연 종료 후 진행되는 앵콜 데이는 사진 및 동영상 촬영 불가 · 중간 퇴장 시 앵콜 데이 재입장 불가 '
            '(공식 X @welcomefunny_ 12/28 11:00 게시 이미지 판독)',
    'url': 'https://x.com/welcomefunny_/status/2137367935383400608',
    'sourceUrl': 'https://x.com/welcomefunny_/status/2137367935383400608',
    'dates': date_range('2027-01-05', '2027-01-10'),
    'dateStart': '2027-01-05',
    'dateEnd': '2027-01-10',
    'claimable': False,
}

HAM_TALKDAY = {
    'id': 'ev-ham-talkday',
    'title': '수다데이 — 장진 연출과의 대화 (1/20 16:00)',
    'place': '국립극장·NOL',
    'timeText': '1/20(수) 16:00 공연 종료 후 · 수다데이 회차 한정',
    'desc': '해당 회차 공연 종료 후 장진 연출과 함께하는 수다데이 진행 · 진행 회차 1/20(수) 16:00 · '
            '예매처 국립극장·NOL · [수다데이할인] 권종 선택 시 R·S석 30% 할인 — 1/20(수) 16:00 공연에 한해 적용, '
            '국립극장 및 NOL 티켓 온라인 예매와 현장 구매 시 적용 가능 '
            '(공식 X @parkcompany1 12/28 11:00 게시 이미지 판독)',
    'url': 'https://x.com/parkcompany1/status/2137367943075807379',
    'sourceUrl': 'https://x.com/parkcompany1/status/2137367943075807379',
    'dates': ['2027-01-20'],
    'dateStart': '2027-01-20',
    'dateEnd': '2027-01-20',
    'times': ['16:00'],
    'claimable': False,
}

GD_PHOTO_POSTCARD = {
    'id': 'ev-gd-photo-postcard',
    'title': '공연 사진 엽서 증정 위크 — 당일 캐스트 공연 사진 엽서 1set',
    'place': 'NOL 유니플렉스 1관',
    'timeText': '1/5(화)~1/10(일)',
    'desc': '“나의 사람들을 봐요” 공연 사진 엽서 증정 위크 · 진행 기간 1/5(화)~1/10(일) · '
            '유료 티켓 1매당 당일 캐스트 공연 사진 엽서 1set 증정 · 매표소에서 티켓 수령 시 증정 '
            '(공식 X @thegoddess_yw 12/28 12:00 게시 이미지 판독)',
    'url': 'https://x.com/thegoddess_yw/status/2137383032613151063',
    'sourceUrl': 'https://x.com/thegoddess_yw/status/2137383032613151063',
    'dates': date_range('2027-01-05', '2027-01-10'),
    'dateStart': '2027-01-05',
    'dateEnd': '2027-01-10',
    'claimable': True,
}

SGH_LUCKY = {
    'id': 'ev-sgh-luckydraw',
    'title': '럭키드로우 데이 — 12/30~1/1 14:00 회차',
    'place': '큐씨어터',
    'timeText': '12/30(수)~1/1(금) 14:00 회차',
    'desc': '이벤트 기간 동안 해당 회차 유료 티켓 1매당 럭키드로우 이벤트 참여 1회 가능 · '
            '진행 12/30(수)~1/1(금) 14:00 회차 · 적립 부스 운영 시간(공연 시작 1시간 전~20분 전, 공연 종료 후 10분간)에 한해 참여 가능 · '
            '당첨 물품 선택·교환·재추첨 불가 · 참여 시 티켓 뒷면 확인 표시 날인 · '
            '물품: 음원 증정 SET · 미공개 콘텐츠 · 굿바이 포토카드 SET(전 캐스트) · 증빙패스+더블적립권 · '
            '사인 프로그램북(전 캐스트) · 사인 포스터(당일 캐스트) · 디본 차기작 〈킬링디어〉 초대권 · '
            '당일 캐스트 페어 폴라로이드(한유현, 미유키) · 쿠키 '
            '(공식 X @pj_deboun 12/28 12:00 게시 이미지 판독)',
    'url': 'https://x.com/pj_deboun/status/2137383043837104196',
    'sourceUrl': 'https://x.com/pj_deboun/status/2137383043837104196',
    'dates': date_range('2026-12-30', '2027-01-01'),
    'dateStart': '2026-12-30',
    'dateEnd': '2027-01-01',
    'claimable': True,
}

CHI_MONDAYLIVE = {
    'id': 'ev-chi-mondaylive',
    'title': '월요라이브 특가 — 라이브 중 20% · 종료 후 15%',
    'place': 'NOL',
    'timeText': '판매 12/28(월) 20:00~22:00 (20%) · 12/28 22:00~12/30(수) 23:59 (15%) · 적용 1/1(금)~1/27(수)',
    'desc': 'NOL 월요라이브 <시카고> On air 연계 할인 · '
            '라이브 단 2시간 최대 할인: VIP·R·S·A석 20% · 권종명 ‘All That Jazz’ · 판매 12/28(월) 20:00~22:00 · '
            '제외 회차: 1/2(토) 14:00·18:30, 1/6(수) 15:00·19:30, 1/7(목) 19:30, 1/12(화) 19:30, 1/15(금) 15:00, '
            '1/19(화) 19:30, 1/22(금) 15:00·19:30, 1/26(화) 19:30 · '
            '라이브 종료 후 할인: VIP·R·S·A석 15% · 권종명 ‘월요라이브 타임세일’ · 판매 12/28(월) 22:00~12/30(수) 23:59 · '
            '제외 회차: 1/2(토) 14:00·18:30, 1/6(수) 15:00·19:30, 1/15(금) 15:00, 1/26(화) 19:30 · '
            '적용 공연 1/1(금)~1/27(수) · 1인 4매 · 라이브 12/28(월) 20:00 최정원·린아·김수하(NOL 유튜브) '
            '(공식 X @i_seensee 12/28 13:00 게시 이미지 판독)',
    'url': 'https://x.com/i_seensee/status/2137398143239024917',
    'sourceUrl': 'https://x.com/i_seensee/status/2137398143239024917',
    'dates': date_range('2026-12-28', '2026-12-30'),
    'dateStart': '2026-12-28',
    'dateEnd': '2026-12-30',
    'claimable': False,
}

AL_GAY_RESTRICTED = {
    'id': 'ev-al-gayrestricted',
    'title': '그래이공 시야제한석 티켓오픈 — 50% (38,500원)',
    'place': '예스24',
    'timeText': '판매 12/28(월) 16:00 · 공연 1/9(토)~1/10(일)',
    'desc': '그래이공 DAY(1/9~1/10) 진행에 따른 시야제한석 추가 오픈 · 시야제한석: A열 1번 · G~M열 1번 · K~M열 2번 · '
            '할인 50% (38,500원) · 판매 일시 12/28(월) 16:00 · 공연 기간 1/9(토)~1/10(일) · 예매처 예스24 · '
            '무대 구조 및 연출에 따라 일부 장면의 시야가 제한될 수 있음 '
            '(공식 X @HJCULTURE 12/28 13:09 게시 이미지 판독)',
    'url': 'https://x.com/HJCULTURE/status/2137400489864048641',
    'sourceUrl': 'https://x.com/HJCULTURE/status/2137400489864048641',
    'dates': ['2026-12-28'],
    'dateStart': '2026-12-28',
    'dateEnd': '2026-12-28',
    'claimable': False,
}

PLAN = [
    ('show_cat_k-pf305499', '풍월주', [PW_CAST]),
    ('show_cat_sachungi', '사춘기', [SCH_ENCORE3]),
    ('show_cat_k-pf306600', '리턴 투 햄릿', [HAM_TALKDAY]),
    ('show_cat_k-pf303673', '여신님이 보고 계셔', [GD_PHOTO_POSTCARD]),
    ('show_cat_k-pf304882', '설강화', [SGH_LUCKY]),
    ('show_cat_k-pf302015', '시카고', [CHI_MONDAYLIVE]),
    ('show_cat_k-pf304068', '앨런 튜링', [AL_GAY_RESTRICTED]),
]

MELODY_DESC = (
    '‘M12. 사랑해’ 멜로디가 담긴 멜로디 카드 증정 · 진행 기간 1/5(화)~1/10(일) · '
    '해당 기간 내 매표소에서 유료 티켓 수령 시 증정 · 카드에는 ‘M12. 사랑해’ 전체 멜로디 음원이 담겨 있으며 '
    '음원 다운로드 2027년 1월 31일(일)까지 가능 (공식 X @welcomefunny_ 12/28 11:00 게시 이미지 판독)'
)
MELODY_URL = 'https://x.com/welcomefunny_/status/2137367938994769928'


def insert_event(show, row):
    evs = show.setdefault('events', [])
    assert all(e.get('id') != row['id'] for e in evs), row['id']
    pos = 0
    for i, e in enumerate(evs):
        if (e.get('dateStart') or '') <= row['dateStart']:
            pos = i + 1
    evs.insert(pos, row)
    ds = [e.get('dateStart') or '' for e in evs]
    assert ds == sorted(ds), (show['title'], row['id'])
    return pos


def main():
    with open(P, encoding='utf-8') as fh:
        data = json.load(fh)
    shows = {s['id']: s for s in data['shows']}

    before_events = sum(len(s.get('events', [])) for s in data['shows'])
    before_claim = sum(1 for s in data['shows'] for e in s.get('events', []) if 'claimable' in e)
    before_perf = sum(len(s.get('performances', [])) for s in data['shows'])
    before_src = sum(1 for s in data['shows'] for e in s.get('events', []) if e.get('sourceUrl'))

    added = 0
    for sid, title, rows in PLAN:
        s = shows[sid]
        assert s['title'] == title, (sid, s['title'])
        for row in rows:
            insert_event(s, row)
            added += 1
        s['updatedAt'] = STAMP

    # 〈풍월주〉 1/12(화) 20:00 진성여왕 役 이경미 → 송문선 (performances 캐스트 갱신)
    pw = shows['show_cat_k-pf305499']
    perf = next(p for p in pw['performances'] if p.get('date') == '2027-01-12' and p.get('time') == '20:00')
    assert perf['cast'][2] == '이경미', perf
    perf['cast'][2] = '송문선'

    # 〈사춘기〉 ev-sch-melodycard desc·url·sourceUrl 보강 (12/28 11:00 공식 X 게시 판독)
    sch = shows['show_cat_sachungi']
    mel = next(e for e in sch['events'] if e['id'] == 'ev-sch-melodycard')
    assert mel['claimable'] is True, mel
    mel['desc'] = MELODY_DESC
    mel['timeText'] = '1/5(화)~1/10(일)'
    mel['url'] = MELODY_URL
    mel['sourceUrl'] = MELODY_URL
    sch['updatedAt'] = STAMP

    after_events = sum(len(s.get('events', [])) for s in data['shows'])
    after_claim = sum(1 for s in data['shows'] for e in s.get('events', []) if 'claimable' in e)
    after_perf = sum(len(s.get('performances', [])) for s in data['shows'])
    after_src = sum(1 for s in data['shows'] for e in s.get('events', []) if e.get('sourceUrl'))
    assert after_events == before_events + added, (before_events, after_events)
    assert after_claim == before_claim + added, (before_claim, after_claim)
    assert after_perf == before_perf, (before_perf, after_perf)
    assert after_src == before_src + added + 1, (before_src, after_src)  # 신규 7 + melodycard 1

    with open(P, 'w', encoding='utf-8') as fh:
        json.dump(data, fh, ensure_ascii=False, indent=2)
        fh.write('\n')

    print('이벤트', before_events, '→', after_events, '| claimable', before_claim, '→', after_claim,
          '| sourceUrl', before_src, '→', after_src, '| 회차', before_perf, '→', after_perf)


if __name__ == '__main__':
    main()
