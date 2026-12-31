#!/usr/bin/env python3
"""v4 · 31차 — 2026-12-31 23시 대행 공계 정기 확인 (태하 대행)

- 공식 X 연결 공연중·공연예정 54계정 + 준공식 5계정(@nhn_ticketlink · @culture9uide ·
  @MJ_Starfish · @showplay_act · @kwaksunyoung511) = 59계정
  · 2026-12-31 19:09:58 KST(2026-12-31 10:09:58 UTC) 이후 게시물 확인
  · xsearch 2패스(59/59 · errs 0) + 0건 18계정 무필터 재확인 → 합집합 기준 이후 23건
  · api.fxtwitter.com status API 로 후보 원문·이미지 판독
  · 전관 키워드(피처링 티켓오픈·그래이공·슈가데이·링크스페셜데이) + 타임티켓 공식 계정(@_Timeticket) 확인
- IG 전용 순환 offset 75~95(21편 · 인스타그램 로그인 없음 · 공개 web_search·예매처·미러 대조)
  → 〈투셰〉 관객과의 대화·폴라로이드 증정 이벤트(공개 미러 경유 X 원문 확인)
- 반영: 신규 이벤트 9 · 회차 캐스팅 2회차 수정 · 〈마하고니_REPEAT〉 캐스팅 공개 반영

사용: python3 scripts/apply-v4-31.py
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
STAMP = '2026-12-31T14:30:00.000Z'

RNJ_ID = 'show_cat_k-pf305670'
REP_ID = 'show_cat_k-pf306847'
HS_ID = 'show_cat_k-pf306851'
TOUCHE_ID = 'show_cat_k-pf304638'
ICE_ID = 'show_cat_k-pf305999'
OLD_ID = 'show_cat_k-pf308653'
REPEAT_ID = 'show_cat_mahagoni-repeat'

X_RNJ_CAST = 'https://x.com/musical_rnj/status/2138583964612726867'
X_REP_SALE = 'https://x.com/nepcontents/status/2138618465368117314'
X_REP_TT = 'https://x.com/_Timeticket/status/2138505986117910843'
X_HS_SALE = 'https://x.com/gleam__company/status/2138621199685132721'
X_HS_POPUP = 'https://x.com/gleam__company/status/2138621423392366725'
X_TOUCHE_GV = 'https://x.com/company_boy5/status/2138093007719268830'
X_TOUCHE_POLA = 'https://x.com/company_boy5/status/2138092824205935008'
X_ICE_TT = 'https://x.com/_Timeticket/status/2138472376149106758'
X_OLD_TT = 'https://x.com/_Timeticket/status/2138463872155881964'
X_REPEAT_CAST = 'https://x.com/m_mahagonny/status/2138636448874295696'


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


RNJ_CAST_1231 = {
    'id': 'ev-rnj-cast1231',
    'title': '캐스팅 변경 — 1/1(금) 18:30 영주 · 1/7(목) 19:30 벤볼리오 (김법래→최수형 · 유슬기→김승훈)',
    'place': '한전아트센터',
    'timeText': '1/1(금) 18:30 · 1/7(목) 19:30',
    'desc': '배우 개인 상의 이유로 영주 役·벤볼리오 役 캐스팅 스케줄 변경 · 1/1(금) 18:30 영주 役 김법래 → 최수형 · 1/7(목) 19:30 벤볼리오 役 유슬기 → 김승훈 · 캐스팅 변경 환불 안내: 12/31(목) 18시 이전 예매자에 한해 1/1 공연은 1/1(금) 16:30(공연 2시간 전)까지, 1/7 공연은 1/4(월)까지 각 예매처 고객센터를 통해 취소수수료 없이 환불 가능 (공식 X @musical_rnj 12/31 19:32 게시 이미지 판독)',
    'url': X_RNJ_CAST,
    'sourceUrl': X_RNJ_CAST,
    'dates': ['2027-01-01', '2027-01-07'],
    'dateStart': '2027-01-01',
    'dateEnd': '2027-01-07',
    'session': 'evening',
    'times': ['18:30', '19:30'],
    'claimable': False,
}

REP_MAJIN_SALE = {
    'id': 'ev-rep-majin-sale',
    'title': '매진 기념 감사 타임세일 — 전석 50%',
    'place': '홍익대 대학로 아트센터 (소극장)',
    'timeText': '예매 1/1(금) 9:00~23:59 · 적용 1/1(금)~2/7(일)',
    'desc': '매진 기념 감사 타임세일 · 전석 50% · 예매 기간 1/1(금) 9:00~23:59 · 적용 기간 1/1(금)~2/7(일) · 제외 회차 1/3(일) 18:00 · 1/6(수) 20:00 · 1/9(토) 19:00 · 1/10(일) 18:00 · 1/15(금) 20:00 · 1/17(일) 18:00 · 1/23(토) 19:00 · 1/27(수) 20:00 · 1/31(일) 14:00 · 권종명 「이 티켓, 내가 살게 회차는 얼마든지 줄 수 있어 전부 다」 (공식 X @nepcontents 12/31 21:49 게시 이미지 판독)',
    'url': X_REP_SALE,
    'sourceUrl': X_REP_SALE,
    **daterange(['2027-01-01']),
    'claimable': False,
}

REP_TIMETICKET = {
    'id': 'ev-rep-timeticket',
    'title': '타임티켓 비지정석 오픈 — 전석 40,000원 (정가 60,000원)',
    'place': '타임티켓',
    'timeText': '12/31(목)~1/31(일) 회차 · 회차별 판매 매수 상이',
    'desc': '타임티켓 비지정석 오픈 · 전석 정가 60,000원→40,000원 · 대상 회차 12/31(목)~1/31(일) · 회차별 판매 매수 상이 (타임티켓 공식 X @_Timeticket 12/31 14:22 게시)',
    'url': X_REP_TT,
    'sourceUrl': X_REP_TT,
    **daterange(days('2026-12-31', '2027-01-31')),
    'claimable': False,
}

HS_NY_SALE = {
    'id': 'ev-hs-ny-sale',
    'title': '새해맞이 특별 할인 — R석 30,000원 · S석 20,000원',
    'place': '예스24티켓·티켓링크',
    'timeText': '예매 12/31(목) 22:00~1/3(일) 18:00 · 적용 1/1(금)~1/3(일)',
    'desc': '새해맞이 특별 할인 · R석 30,000원 · S석 20,000원 · 예매 기간 12/31(목) 22:00~1/3(일) 18:00 · 적용 회차 1/1(금)~1/3(일) · 매수 제한 1인 4매 · 예매처 예스24티켓·티켓링크 · 권종명 [이 밤이 지나면 모든 게 변할테니] · 예매 시 [이 밤이 지나면 모든 게 변할테니] 권종 선택 · 할인 중복 적용 불가 · 공연 당일 현장 구매 시에도 할인 적용 가능하며 동일한 권종명으로 발권 (공식 X @gleam__company 12/31 22:00 게시 이미지 판독)',
    'url': X_HS_SALE,
    'sourceUrl': X_HS_SALE,
    **daterange(days('2026-12-31', '2027-01-03')),
    'claimable': False,
}

HS_POPUP = {
    'id': 'ev-hs-popup',
    'title': '오와케이크 대학로점 POP-UP EVENT — 장제전 건설 · 푼트의 보물 럭키드로우',
    'place': '오와케이크 대학로점 (카페 그루 · 서울 종로구 대학로8가길 85 1층)',
    'timeText': '1/1(금)~1/6(수)',
    'desc': '뮤지컬 <하트셉수트> 팝업 이벤트 · 진행 기간 1/1(금)~1/6(수) · 장소 오와케이크 대학로점(카페 그루 · 서울 종로구 대학로8가길 85 1층) · ① 장제전 건설 이벤트: 음료 구매 시 메시지를 적을 수 있는 장제전 벽돌 카드 증정 → 작성 후 장제전 배경판에 부착, 작성한 카드는 추후 스페셜 데이(1/14~1/15)에 활용 가능 · ② 푼트의 보물 럭키드로우: 음료 구매 시 추첨 참여(음료 1잔당 1개) — 경품 <하트셉수트> R석 2만원권(1/1~1/17 공연 적용 · 1/14~1/15 공연 제외) · S석 1만원권(1/1~1/17 공연 적용 · 1/14~1/15 공연 제외) · R석 초대권(초대 회차 랜덤 증정) · 프로필 촬영 폴라로이드(전 캐스트 중 랜덤 증정) · MD(르셀르 에디션 / 달&검 뱃지) · ③ 음료 할인: <하트셉수트> 티켓 소지 후 방문 시 할인 — 황금빛 이집트 레몬 소다 7,000→5,000원 · 하얀 낮달의 카페 라떼 5,500→4,000원 · 술일지 독일지 뱅쇼일지 7,000→5,000원 · 재연 중 이전 관람 회차의 실물 티켓 제시 시 할인(제시한 티켓 뒷면에 확인 표시) · 장제전 벽돌 카드·럭키드로우 등 이벤트 음료는 이벤트 음료를 포함한 전 메뉴 가능 · 벽돌 카드·럭키드로우 경품은 매일 제공 수량이 한정되어 조기 소진될 수 있음 (공식 X @gleam__company 12/31 22:00 게시 이미지 5장 판독)',
    'url': X_HS_POPUP,
    'sourceUrl': X_HS_POPUP,
    **daterange(days('2027-01-01', '2027-01-06')),
    'claimable': False,
}

TOUCHE_GV = {
    'id': 'ev-touche-gv',
    'title': '관객과의 대화 — 1/10(일) 18:00 · 1/11(월) 20:00 공연 종료 후',
    'place': '대학로 자유극장',
    'timeText': '1/10(일) 18:00 · 1/11(월) 20:00 (공연 종료 후) · 사전 질문 접수 ~1/4(월) 23:59',
    'desc': '관객과의 대화 진행 — 1/10(일) 18시 공연 종료 후(MC 이한솔, 표지훈, 이충호, 오원권, 임동진, 김기주) · 1/11(월) 20시 공연 종료 후(MC 표지훈, 홍단비 연출, 허영손, 신성하, 장원혁, 이예준, 김종현) · 해당 회차 공연 종료 후 잠시 무대를 정리한 뒤 진행 · 관객과의 대화는 촬영 및 녹음 불가(포토타임에만 플래시 없이 촬영 가능) · 관객과의 대화를 위한 중간 입장 및 중도 퇴장 시 재입장 불가 · 구글폼으로 사전 접수한 질문으로 진행(접수 ~1/4(월) 23:59) (공식 X @company_boy5 12/30 게시 이미지 판독)',
    'url': X_TOUCHE_GV,
    'sourceUrl': X_TOUCHE_GV,
    'dates': ['2027-01-10', '2027-01-11'],
    'dateStart': '2027-01-10',
    'dateEnd': '2027-01-11',
    'session': 'evening',
    'times': ['18:00', '20:00'],
    'claimable': False,
}

TOUCHE_POLAROID = {
    'id': 'ev-touche-polaroid',
    'title': '폴라로이드 증정 이벤트 — 1/6~1/10 14:00 공연',
    'place': '대학로 자유극장',
    'timeText': '1/6(수)~1/10(일) 14:00 공연 · 티켓 수령 시',
    'desc': '폴라로이드 증정 이벤트 — 해당 공연 기간 동안 유료 관객 전원에게 당일 출연 배우의 폴라로이드 사진 랜덤 1매 증정 · 진행 기간 1/6(수)~1/10(일) 14시 공연 · 폴라로이드는 당일 회차 배우 개인컷으로 구성 · 티켓 수령 시 유료 티켓 1매당 폴라로이드 1매 랜덤 증정(배우 선택 불가) · 모든 폴라로이드는 검수 후 증정되므로 수령 후 교환 불가 (공식 X @company_boy5 12/30 게시 이미지 판독)',
    'url': X_TOUCHE_POLA,
    'sourceUrl': X_TOUCHE_POLA,
    **daterange(days('2027-01-06', '2027-01-10')),
    'times': ['14:00'],
    'session': 'matinee',
    'claimable': True,
}

ICE_TIMETICKET = {
    'id': 'ev-ice-timeticket',
    'title': '타임티켓 비지정석 오픈 — R석 42,350원 · S석 27,500원',
    'place': '타임티켓',
    'timeText': '1/1(금)~1/24(일) 회차 · 권종별 20매',
    'desc': '타임티켓 비지정석 오픈 · R석 정가 77,000원→42,350원 · S석 정가 66,000원→27,500원 · 대상 회차 1/1(금)~1/24(일) · 권종별 20매 (타임티켓 공식 X @_Timeticket 12/31 12:08 게시)',
    'url': X_ICE_TT,
    'sourceUrl': X_ICE_TT,
    **daterange(days('2027-01-01', '2027-01-24')),
    'claimable': False,
}

OLD_TIMETICKET = {
    'id': 'ev-olddream-timeticket',
    'title': '타임티켓 비지정석 특가 — VIP석 52,800원 · R석 38,500원 · S석 33,000원',
    'place': '타임티켓',
    'timeText': '1/6(수)~1/17(일) 회차 · 권종별 20매',
    'desc': '타임티켓 비지정석 특가 오픈 · VIP석 정가 88,000원→52,800원 · R석 정가 77,000원→38,500원 · S석 정가 66,000원→33,000원 · 대상 회차 1/6(수)~1/17(일) · 권종별 20매 (타임티켓 공식 X @_Timeticket 12/31 11:34 게시)',
    'url': X_OLD_TT,
    'sourceUrl': X_OLD_TT,
    **daterange(days('2027-01-06', '2027-01-17')),
    'claimable': False,
}

RNJ_NOTE_ADD = (
    ' · 2026-12-31 19:32 캐스팅 변경 안내(공식 X @musical_rnj 2138583964612726867 · 이미지 판독): '
    '1/1(금) 18:30 영주 役 김법래→최수형 · 1/7(목) 19:30 벤볼리오 役 유슬기→김승훈 — performances 2회차 캐스트 갱신 · '
    '환불: 12/31(목) 18시 이전 예매자에 한해 1/1 공연은 1/1(금) 16:30까지, 1/7 공연은 1/4(월)까지 각 예매처 고객센터 취소수수료 없이 가능'
)
REPEAT_NOTE_ADD = (
    ' · 2026-12-31 23:00 캐스팅 공개(공식 X @m_mahagonny 2138636448874295696 · 이미지 1장 판독): '
    '게스트 최재웅·선한국·이효은·이진혁·김찬종 / 호스트 정민·정연·온주완·이율·이종석·이지연 / 코러스 김한결·마이삭·한비·장희원·박민주 — '
    '"일부 배우의 공연 참여 기간이 상이합니다" 안내 유지 · 회차별 캐스팅 스케줄·러닝타임·관람등급·티켓오픈·예매처는 아직 공식 미공개'
)

REPEAT_ROLES = ['게스트', '호스트', '코러스']
REPEAT_CAST_ROLES = {
    '게스트': ['최재웅', '선한국', '이효은', '이진혁', '김찬종'],
    '호스트': ['정민', '정연', '온주완', '이율', '이종석', '이지연'],
    '코러스': ['김한결', '마이삭', '한비', '장희원', '박민주'],
}

CHANGELOG = (
    '   v4 · 31차 수정 — 🎭 2026-12-31 23시 대행 공계 정기 확인(12/31 19:09:58 KST 이후 · 59계정 + @_Timeticket 확인 · xsearch 2패스): '
    '신규 이벤트 9건·캐스팅 2회차 수정·〈마하고니_REPEAT〉 캐스팅 공개 — '
    '〈로미오와 줄리엣〉 캐스팅 변경(ev-rnj-cast1231 · 1/1 18:30 영주 김법래→최수형 · 1/7 19:30 벤볼리오 유슬기→김승훈) · '
    '〈리플리〉 매진 기념 감사 타임세일 50%(ev-rep-majin-sale) · 타임티켓 비지정석(ev-rep-timeticket) · '
    '〈하트셉수트〉 새해맞이 특별 할인 R 3만·S 2만(ev-hs-ny-sale) · 오와케이크 대학로점 POP-UP(ev-hs-popup) · '
    '〈투셰〉 관객과의 대화(ev-touche-gv) · 폴라로이드 증정(ev-touche-polaroid · IG 순환 75~95) · '
    '〈얼음나무 숲〉·〈노인의 꿈 시즌2〉 타임티켓 비지정석 특가(ev-ice-timeticket·ev-olddream-timeticket) · '
    'IG 순환 offset 75~95 완주 → 커서 0 / 96 · sw ymv4-v31\n'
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
    assert before_events == 5244, before_events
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

    add(RNJ_ID, '로미오와 줄리엣', [RNJ_CAST_1231])
    add(REP_ID, '리플리', [REP_MAJIN_SALE, REP_TIMETICKET])
    add(HS_ID, '하트셉수트', [HS_NY_SALE, HS_POPUP])
    add(TOUCHE_ID, '투셰', [TOUCHE_GV, TOUCHE_POLAROID])
    add(ICE_ID, '얼음나무 숲', [ICE_TIMETICKET])
    add(OLD_ID, '노인의 꿈 시즌2', [OLD_TIMETICKET])

    # ── 〈로미오와 줄리엣〉 performances 2회차 캐스팅 갱신 + schedule.note 보강 ──
    rnj = shows[RNJ_ID]
    updated = 0
    for p in rnj['performances']:
        if p['date'] == '2027-01-01' and p['time'] == '18:30':
            assert p['cast'][5] == '김법래', p['cast']
            p['cast'][5] = '최수형'
            updated += 1
        elif p['date'] == '2027-01-07' and p['time'] == '19:30':
            assert p['cast'][2] == '유슬기', p['cast']
            p['cast'][2] = '김승훈'
            updated += 1
    assert updated == 2, updated
    sch = rnj.get('schedule') or {}
    assert '2138583964612726867' not in (sch.get('note') or '')
    sch['note'] = (sch.get('note') or '') + RNJ_NOTE_ADD
    rnj['schedule'] = sch

    # ── 〈마하고니_REPEAT〉 캐스팅 공개 반영 (이벤트 아님 · 공연 정보 갱신) ──
    rep = shows[REPEAT_ID]
    assert rep['title'] == '마하고니_REPEAT', rep['title']
    assert not rep.get('castRoles'), rep.get('castRoles')
    rep['roles'] = REPEAT_ROLES
    rep['castRoles'] = REPEAT_CAST_ROLES
    rep['cast'] = [a for r in REPEAT_ROLES for a in REPEAT_CAST_ROLES[r]]
    sch2 = rep.get('schedule') or {}
    assert '2138636448874295696' not in (sch2.get('note') or '')
    sch2['note'] = (sch2.get('note') or '') + REPEAT_NOTE_ADD
    rep['schedule'] = sch2
    rep['updatedAt'] = STAMP

    after_events = sum(len(s.get('events', [])) for s in data['shows'])
    after_claim = sum(1 for s in data['shows'] for e in s.get('events', []) if 'claimable' in e)
    after_perf = sum(len(s.get('performances', [])) for s in data['shows'])
    assert after_events == before_events + 9, (before_events, after_events)
    assert after_claim == before_claim + 9, (before_claim, after_claim)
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

    # ---------- 버전 v4 · 31차 ----------
    guide = read(GUIDE)
    old_foot = '<span class="ver">연뮤 정산판 v4 · 30차 수정</span>'
    assert guide.count(old_foot) == 1, guide.count(old_foot)
    guide = guide.replace(old_foot, '<span class="ver">연뮤 정산판 v4 · 31차 수정</span>')
    write(GUIDE, guide)

    index = read(INDEX)
    assert index.count('연뮤 정산판 v4 · 30차 수정') == 1, index.count('연뮤 정산판 v4 · 30차 수정')
    assert index.count('?v=ymv4-v30') == 2, index.count('?v=ymv4-v30')
    index = index.replace('연뮤 정산판 v4 · 30차 수정', '연뮤 정산판 v4 · 31차 수정').replace('?v=ymv4-v30', '?v=ymv4-v31')
    write(INDEX, index)

    app = read(APP)
    assert app.count('./settle-png.js?v=ymv4-v30') == 1, app.count('./settle-png.js?v=ymv4-v30')
    app = app.replace('./settle-png.js?v=ymv4-v30', './settle-png.js?v=ymv4-v31')
    write(APP, app)

    swf = read(SW)
    assert swf.count("const CACHE_VERSION = 'ymv4-v30';") == 1
    swf = swf.replace("const CACHE_VERSION = 'ymv4-v30';", "const CACHE_VERSION = 'ymv4-v31';")
    anchor = '   v4 · 30차 수정 — 🔄'
    assert swf.count(anchor) == 1, swf.count(anchor)
    swf = swf.replace(anchor, CHANGELOG + anchor, 1)
    write(SW, swf)

    print('v4 · 31차 반영 완료 — 신규 이벤트 9 · 회차 캐스팅 2회차 수정 · 〈마하고니_REPEAT〉 캐스팅 공개')
    print(' events', before_events, '→', after_events, '| claimable 태그', before_claim, '→', after_claim,
          '| 회차', before_perf, '→', after_perf)


if __name__ == '__main__':
    main()
