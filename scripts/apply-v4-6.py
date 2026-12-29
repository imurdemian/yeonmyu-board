#!/usr/bin/env python3
"""v4 · 6차 — 2026-12-29 13:00 KST 정기 공계 확인

- 공식 X 연결 공연중·공연예정 54계정 + 준공식 2계정(@nhn_ticketlink · @culture9uide) = 56계정 전원 확인
  · xsearch 개별 계정 2패스(pass1 · pass2, 4스레드) 교차 확인 — since:2026-12-28 until:2026-12-30
  · 기준 시각 2026-12-29 10:30 KST(= 2026-12-29 01:30 UTC) 이후 게시물 17건 포착(두 패스 동일)
  · 예매처 키워드(피처링 티켓오픈 · 그래이공 · 슈가데이 · 링크스페셜데이) 검색 — 신규 전관 공지 0건
- 반영 8건(신규 이벤트 6 · 갱신 2):
  1) 〈돌아온다〉 공식 X @doublek_ent 12/29 12:00 「막걸리 증정 이벤트」(2137745428107939895 · 이미지 판독)
     1/2(토)~1/3(일) 각 공연 종료 후 해당 회차 관람객 전원(미성년자 제외) 국순당 캔 막걸리 증정 · 수령 시 신분증 확인
     → ev-dol-makgeolli-0102 신규 (claimable true)
  2) 〈수레바퀴 아래서〉 공식 X @nepcontents 12/29 12:20 「커튼콜 데이 안내」(2137750517459923372 · 이미지 판독)
     12/29(화)~12/31(목) 20:00 · 1/1(금) 18:00 공연 4회차 · 커튼콜 시간에만 사진·영상 촬영 가능
     → ev-swl-curtainday 갱신 (session evening · times 18:00/20:00)
  3) 〈수레바퀴 아래서〉 공식 X @nepcontents 12/29 12:21 「막공 무대 인사 안내」(2137750835794985196 · 이미지 판독)
     1/1(금) 14:00 · 1/2(토) 14:00/18:00 · 1/3(일) 14:00/18:00 공연 종료 후 무대 인사(5회차, 회차별 캐스팅 이미지 판독)
     · 무대 인사 중 촬영 불가(별도 포토타임만 가능)·중도 퇴장 재입장 불가
     → ev-swl-finalgreet-0101 (1/1 14:00 matinee) · ev-swl-finalgreet-0102 (1/2~1/3) 신규
  4) 〈렛미플라이〉 공식 X @letmefly_m 12/29 12:20 「Good-bye 타임세일」(2137750581192413597 · 이미지 판독)
     R석 40% · S석 50% · 판매 12/28(월) 10:00~12/31(목) 23:59 · 적용 12/29(화)~1/3(일) · 1인 4매
     · 티켓링크·NOL·예스24 · [굿바이 타임세일] 권종 · 온라인 예매만(현장 구매 불가) → ev-lmf-goodbyesale 신규
  5) 〈설강화〉 공식 X @pj_deboun 12/29 13:02 「연장 이벤트 캘린더 01.04~01.10」(2137761197151940726 · 이미지 판독)
     하이터치회 1/4·1/6·1/7·1/8 20:00 회차 → ev-sgh-hightouch 신규 (세부 내용 추후 공지)
     막공 무대 인사 1/9(15:00·19:00)·1/10(14:00·18:00) → ev-sgh-finalgreet 신규
  6) 〈리플리〉 공식 X @nepcontents 12/29 13:13 「커튼콜 위크」 상세 공지(2137764038792929598 · 이미지 판독)
     12/29(화)~1/3(일) · 공연 종료 후 커튼콜 시간에만 사진·영상 촬영 가능 · 좌석 이동·삼각대 설치 불가 · 과도한 연속 촬영·플래시 자제
     → ev-rep-curtainweek 갱신 (기존 EVENT CALENDAR 예고 desc 보강 · url/sourceUrl 갱신)
  + 메인 화면 하단 footer 줄바꿈 정리 (390px 모바일): css/app.css .footer word-break keep-all · index.html footer-src/footer-rights <br> 줄바꿈
- 제외/비이벤트: @od_musical 스위니토드 4차 티켓오픈 D-day(기반영 ev-sw-open4) · @HJCULTURE 앨런 튜링 3차 티켓오픈 D-day
  (기반영 ev-al-open3) · @nhn_ticketlink TOTO 내한 콘서트(작품 미등록) · @Junsu_PALMTREE 팬클럽 갤러리 ·
  @NTCK_ 유튜브 예능 · @jd_theater 철물이굿 미리보기 영상(작품 미등록) · @seoulart 신과 함께 SPOT 영상 ·
  @parkcompany1 리턴 투 햄릿 D-7 · @drdolittle2026 영상 홍보
- IG 전용 순환 offset 50~74 25편(공개 web_search·예매처 대조, 인스타그램 로그인 없음) — 신규 반영 0건

사용: python3 scripts/apply-v4-6.py
"""
import io
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'catalog', 'shows.json')
INDEX = os.path.join(ROOT, 'index.html')
GUIDE = os.path.join(ROOT, 'guide.html')
SW = os.path.join(ROOT, 'sw.js')
STAMP = '2026-12-29T04:40:00.000Z'

X_DOL_MAK = 'https://x.com/doublek_ent/status/2137745428107939895'
X_SWL_CURTAIN = 'https://x.com/nepcontents/status/2137750517459923372'
X_SWL_GREET = 'https://x.com/nepcontents/status/2137750835794985196'
X_LMF_GOODBYE = 'https://x.com/letmefly_m/status/2137750581192413597'
X_SGH_CAL = 'https://x.com/pj_deboun/status/2137761197151940726'
X_REP_CURTAIN = 'https://x.com/nepcontents/status/2137764038792929598'

DOL_ID = 'show_cat_k-pf306822'
SWL_ID = 'show_cat_surewheel'
LMF_ID = 'show_cat_k-pf299346'
SGH_ID = 'show_cat_k-pf304882'
REP_ID = 'show_cat_k-pf306847'

DOL_MAK = {
    'id': 'ev-dol-makgeolli-0102',
    'title': '막걸리 증정 이벤트 (1/2~1/3)',
    'place': '링크아트센터드림 (드림 4관)',
    'timeText': '1/2(토)~1/3(일) 각 공연 종료 후',
    'desc': '다시 돌아온 막걸리 증정 이벤트 · 1/2(토)~1/3(일) 각 공연 종료 후 해당 회차 관람객 전원(미성년자 제외) 국순당 캔 막걸리 증정 · 수령 시 신분증 확인(미지참 시 수령 불가) · 퇴장 시 신분증 확인·증정으로 시간이 다소 소요될 수 있음 (공식 X @doublek_ent 12/29 12:00 게시 이미지 판독)',
    'url': X_DOL_MAK,
    'sourceUrl': X_DOL_MAK,
    'dates': ['2027-01-02', '2027-01-03'],
    'dateStart': '2027-01-02',
    'dateEnd': '2027-01-03',
    'claimable': True,
}

SWL_CURTAIN = {
    'id': 'ev-swl-curtainday',
    'title': '커튼콜 데이 (4회차)',
    'place': 'SH아트홀',
    'timeText': '12/29(화)~12/31(목) 20:00 · 1/1(금) 18:00 공연 (4회차)',
    'desc': '커튼콜 데이 · 12/29(화)~12/31(목) 20:00 공연, 1/1(금) 18:00 공연 4회차 한정 커튼콜 사진 및 영상 촬영 가능 · 공연 종료 후 시작되는 커튼콜 시간에만 촬영 가능 · 촬영을 위한 좌석 이동·삼각대 설치 제한 · 과도한 연속 촬영과 플래시 사용 자제 (공식 X @nepcontents 12/29 12:20 게시 이미지 판독)',
    'url': X_SWL_CURTAIN,
    'sourceUrl': X_SWL_CURTAIN,
    'dates': ['2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01'],
    'dateStart': '2026-12-29',
    'dateEnd': '2027-01-01',
    'session': 'evening',
    'times': ['18:00', '20:00'],
    'claimable': False,
}

SWL_GREET_DESC = (
    '막공 무대 인사 · 각 회차별 배우들의 마지막 공연 무대 인사 진행 · 공연 종료 후 잠시 무대 정리 후 무대 인사 · '
    '무대 인사 중 사진·영상 촬영 불가(별도 포토타임 시에만 촬영 가능) · 촬영을 위한 좌석 이동·삼각대 설치 제한, '
    '플래시 촬영 불가 · 중도 퇴장 시 재입장 불가 · 회차별 캐스팅: 1/1 14:00 한스 박새힘·하일러 조영화·루치우스 이서후·교장 허순미 / '
    '1/2 14:00 김서연·송영미·정지혜·허순미 / 1/2 18:00 박새힘·조영화·김이진·박소리 / '
    '1/3 14:00 홍성원·황건우·임재윤·황만익 / 1/3 18:00 김서환·한상훈·신은호·황만익 '
    '(공식 X @nepcontents 12/29 12:21 게시 이미지 판독)'
)

SWL_GREET_0101 = {
    'id': 'ev-swl-finalgreet-0101',
    'title': '막공 무대 인사 — 1/1 14:00',
    'place': 'SH아트홀',
    'timeText': '1/1(금) 14:00 공연 종료 후',
    'desc': SWL_GREET_DESC,
    'url': X_SWL_GREET,
    'sourceUrl': X_SWL_GREET,
    'dates': ['2027-01-01'],
    'dateStart': '2027-01-01',
    'dateEnd': '2027-01-01',
    'session': 'matinee',
    'times': ['14:00'],
    'claimable': False,
}

SWL_GREET_0102 = {
    'id': 'ev-swl-finalgreet-0102',
    'title': '막공 무대 인사 — 1/2~1/3',
    'place': 'SH아트홀',
    'timeText': '1/2(토) 14:00·18:00 · 1/3(일) 14:00·18:00 공연 종료 후',
    'desc': SWL_GREET_DESC,
    'url': X_SWL_GREET,
    'sourceUrl': X_SWL_GREET,
    'dates': ['2027-01-02', '2027-01-03'],
    'dateStart': '2027-01-02',
    'dateEnd': '2027-01-03',
    'times': ['14:00', '18:00'],
    'claimable': False,
}

LMF_GOODBYE = {
    'id': 'ev-lmf-goodbyesale',
    'title': 'Good-bye 타임세일 — R석 40%·S석 50%',
    'place': '티켓링크·NOL·예스24',
    'timeText': '판매 12/28(월) 10:00~12/31(목) 23:59 · 적용 12/29(화)~1/3(일)',
    'desc': 'Good-bye 타임세일 · R석 40%·S석 50% · 판매 기간 12/28(월) 10:00~12/31(목) 23:59 · 적용 회차 12/29(화)~1/3(일) · 1인 4매 · 예매처 티켓링크·NOL·예스24 · 예매 시 [굿바이 타임세일] 권종 선택 후 예매 적용 · 온라인 예매 시에만 적용, 현장 구매 불가 (공식 X @letmefly_m 12/29 12:20 게시 이미지 판독)',
    'url': X_LMF_GOODBYE,
    'sourceUrl': X_LMF_GOODBYE,
    'dates': ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'],
    'dateStart': '2026-12-28',
    'dateEnd': '2026-12-31',
    'claimable': False,
}

SGH_HIGHTOUCH = {
    'id': 'ev-sgh-hightouch',
    'title': '하이터치회 (1/4·1/6~1/8)',
    'place': '큐씨어터',
    'timeText': '1/4(월)·1/6(수)·1/7(목)·1/8(금) 20:00 회차',
    'desc': '연장 이벤트 캘린더(01/04~01/10) — 하이터치회 진행 · 세부 내용은 추후 공식 SNS 별도 공지 예정 · 이벤트는 사정에 따라 변경될 수 있음 (공식 X @pj_deboun 12/29 13:02 게시 연장 이벤트 캘린더 이미지 판독)',
    'url': X_SGH_CAL,
    'sourceUrl': X_SGH_CAL,
    'dates': ['2027-01-04', '2027-01-06', '2027-01-07', '2027-01-08'],
    'dateStart': '2027-01-04',
    'dateEnd': '2027-01-08',
    'session': 'evening',
    'times': ['20:00'],
    'claimable': False,
}

SGH_FINALGREET = {
    'id': 'ev-sgh-finalgreet',
    'title': '막공 무대 인사 (1/9~1/10)',
    'place': '큐씨어터',
    'timeText': '1/9(토) 15:00·19:00 · 1/10(일) 14:00·18:00 회차',
    'desc': '연장 이벤트 캘린더(01/04~01/10) — 막공 무대 인사 진행 · 세부 내용은 추후 공식 SNS 별도 공지 예정 · 이벤트는 사정에 따라 변경될 수 있음 (공식 X @pj_deboun 12/29 13:02 게시 연장 이벤트 캘린더 이미지 판독)',
    'url': X_SGH_CAL,
    'sourceUrl': X_SGH_CAL,
    'dates': ['2027-01-09', '2027-01-10'],
    'dateStart': '2027-01-09',
    'dateEnd': '2027-01-10',
    'times': ['14:00', '15:00', '18:00', '19:00'],
    'claimable': False,
}

REP_CURTAIN_DESC = (
    '커튼콜 위크 · 12/29(화)~1/3(일) 해당 기간 동안 커튼콜 사진 및 영상 촬영 가능 · '
    '공연 종료 후 시작되는 커튼콜 시간에만 촬영 가능 · 촬영을 위한 좌석 이동·삼각대 설치 불가 · '
    '과도한 연속 촬영과 플래시 사용 자제 (공식 X @nepcontents 12/29 13:13 게시 이미지 판독)'
)

CHANGELOG = (
    "   v4 · 6차 수정 — 🎭 2026-12-29 13시 공계 정기 확인: 신규 이벤트 6건·갱신 2건 — "
    "〈돌아온다〉 막걸리 증정 이벤트 1/2~1/3 각 공연 종료 후 전원(미성년자 제외)·신분증 확인(ev-dol-makgeolli-0102) · "
    "〈수레바퀴 아래서〉 커튼콜 데이 12/29~12/31 20:00·1/1 18:00 4회차(ev-swl-curtainday 갱신 · session evening · times 18:00/20:00) · "
    "〈수레바퀴 아래서〉 막공 무대 인사 1/1 14:00(ev-swl-finalgreet-0101 matinee) · 1/2~1/3 14:00/18:00(ev-swl-finalgreet-0102) 5회차 캐스팅 판독 · "
    "〈렛미플라이〉 Good-bye 타임세일 R석 40%·S석 50%·판매 12/28~12/31·적용 12/29~1/3(ev-lmf-goodbyesale) · "
    "〈설강화〉 연장 이벤트 캘린더 — 하이터치회 1/4·1/6~1/8 20:00(ev-sgh-hightouch) · 막공 무대 인사 1/9~1/10(ev-sgh-finalgreet) · "
    "〈리플리〉 커튼콜 위크 상세 12/29~1/3(ev-rep-curtainweek 갱신) · "
    "메인 하단 footer 줄바꿈 정리(.footer word-break keep-all · footer-src/footer-rights <br>) · "
    "sw ymv4-v6\n"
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

    # ---------- 1) 〈돌아온다〉 막걸리 증정 ----------
    dol = shows[DOL_ID]
    assert dol['title'] == '돌아온다', dol['title']
    assert not any(e.get('id') == 'ev-dol-makgeolli-0102' for e in dol['events'])
    dperf = {(p['date'], p['time']) for p in dol['performances']}
    for d in DOL_MAK['dates']:
        assert any(pd == d for pd, _ in dperf), d
    dol['events'].append(DOL_MAK)
    dol['updatedAt'] = STAMP

    # ---------- 2·3) 〈수레바퀴 아래서〉 커튼콜 데이 갱신 + 막공 무대 인사 신규 ----------
    swl = shows[SWL_ID]
    assert swl['title'] == '수레바퀴 아래서', swl['title']
    sp = {(p['date'], p['time']) for p in swl['performances']}
    for d in SWL_CURTAIN['dates']:
        assert (d, '18:00') in sp or (d, '20:00') in sp, d
    assert ('2026-12-29', '20:00') in sp and ('2027-01-01', '18:00') in sp
    assert ('2027-01-01', '14:00') in sp and ('2027-01-02', '14:00') in sp and ('2027-01-03', '18:00') in sp
    old = next(e for e in swl['events'] if e.get('id') == 'ev-swl-curtainday')
    assert old['url'].endswith('/2124753389217292401'), old['url']
    idx = swl['events'].index(old)
    swl['events'][idx] = SWL_CURTAIN
    assert not any(e.get('id') == 'ev-swl-finalgreet-0101' for e in swl['events'])
    assert not any(e.get('id') == 'ev-swl-finalgreet-0102' for e in swl['events'])
    swl['events'].append(SWL_GREET_0101)
    swl['events'].append(SWL_GREET_0102)
    swl['updatedAt'] = STAMP

    # ---------- 4) 〈렛미플라이〉 Good-bye 타임세일 ----------
    lmf = shows[LMF_ID]
    assert lmf['title'] == '렛미플라이', lmf['title']
    assert not any(e.get('id') == 'ev-lmf-goodbyesale' for e in lmf['events'])
    lp = {p['date'] for p in lmf['performances']}
    assert '2026-12-29' in lp and '2027-01-03' in lp
    lmf['events'].append(LMF_GOODBYE)
    lmf['updatedAt'] = STAMP

    # ---------- 5) 〈설강화〉 연장 이벤트 캘린더 ----------
    sgh = shows[SGH_ID]
    assert sgh['title'] == '설강화', sgh['title']
    assert not any(e.get('id') == 'ev-sgh-hightouch' for e in sgh['events'])
    assert not any(e.get('id') == 'ev-sgh-finalgreet' for e in sgh['events'])
    gp = {(p['date'], p['time']) for p in sgh['performances']}
    for d in SGH_HIGHTOUCH['dates']:
        assert (d, '20:00') in gp, d
    for d, t in [('2027-01-09', '15:00'), ('2027-01-09', '19:00'), ('2027-01-10', '14:00'), ('2027-01-10', '18:00')]:
        assert (d, t) in gp, (d, t)
    sgh['events'].append(SGH_HIGHTOUCH)
    sgh['events'].append(SGH_FINALGREET)
    sgh['updatedAt'] = STAMP

    # ---------- 6) 〈리플리〉 커튼콜 위크 상세 공지 갱신 ----------
    rep = shows[REP_ID]
    assert rep['title'] == '리플리', rep['title']
    rc = next(e for e in rep['events'] if e.get('id') == 'ev-rep-curtainweek')
    assert rc['url'].endswith('/2136427205039403503'), rc['url']
    rc['desc'] = REP_CURTAIN_DESC
    rc['url'] = X_REP_CURTAIN
    rc['sourceUrl'] = X_REP_CURTAIN
    rep['updatedAt'] = STAMP

    # ---------- 검증 ----------
    after_events = sum(len(s.get('events', [])) for s in data['shows'])
    after_claim = sum(1 for s in data['shows'] for e in s.get('events', []) if 'claimable' in e)
    after_perf = sum(len(s.get('performances', [])) for s in data['shows'])
    assert after_events == before_events + 6, (before_events, after_events)
    assert after_claim == before_claim + 6, (before_claim, after_claim)
    assert after_perf == before_perf, (before_perf, after_perf)

    data['updatedAt'] = STAMP
    with open(P, 'w', encoding='utf-8') as fh:
        json.dump(data, fh, ensure_ascii=False, indent=2)
        fh.write('\n')

    # ---------- 버전 v4 · 6차 ----------
    css_path = os.path.join(ROOT, 'css', 'app.css')
    css = read(css_path)
    old_footer_css = '.footer {\n  margin-top: auto;\n  display: flex;\n  justify-content: center;\n  flex-wrap: wrap;\n  gap: 5px;\n  padding: 10px 0 4px;\n  font-size: 11px;\n  color: var(--text-muted);\n}'
    assert css.count(old_footer_css) == 1, css.count(old_footer_css)
    css = css.replace(old_footer_css, old_footer_css[:-1] + '  word-break: keep-all;\n}')
    write(css_path, css)

    guide = read(GUIDE)
    old_foot = '<span class="ver">연뮤 정산판 v4 · 5차 수정</span>'
    assert guide.count(old_foot) == 1, guide.count(old_foot)
    guide = guide.replace(old_foot, '<span class="ver">연뮤 정산판 v4 · 6차 수정</span>')
    write(GUIDE, guide)

    index = read(INDEX)
    assert index.count('v4 · 5차 수정') == 1, index.count('v4 · 5차 수정')
    assert index.count('?v=ymv4-v5') == 2, index.count('?v=ymv4-v5')
    index = index.replace('v4 · 5차 수정', 'v4 · 6차 수정').replace('?v=ymv4-v5', '?v=ymv4-v6')
    old_src = '<span class="footer-src">공연정보 자료 제공: <a href="https://www.kopis.or.kr" target="_blank" rel="noopener noreferrer">KOPIS 공연예술통합전산망</a> · 각 예매처 및 제작사 공개 자료·일부 참고 출처 포함</span>'
    new_src = '<span class="footer-src">공연정보 자료 제공: <a href="https://www.kopis.or.kr" target="_blank" rel="noopener noreferrer">KOPIS 공연예술통합전산망</a><br>각 예매처 및 제작사 공개 자료 · 일부 참고 출처 포함</span>'
    assert index.count(old_src) == 1, index.count(old_src)
    index = index.replace(old_src, new_src)
    old_rights = '<span class="footer-rights">포스터·좌석배치도·배우 프로필 등 이미지의 권리는 각 권리자에게 있으며, 요청 시 즉시 수정·삭제합니다.</span>'
    new_rights = '<span class="footer-rights">포스터·좌석배치도·배우 프로필 등 이미지의 권리는<br>각 권리자에게 있으며, 요청 시 즉시 수정·삭제합니다.</span>'
    assert index.count(old_rights) == 1, index.count(old_rights)
    index = index.replace(old_rights, new_rights)
    write(INDEX, index)

    sw = read(SW)
    assert sw.count("const CACHE_VERSION = 'ymv4-v5';") == 1
    sw = sw.replace("const CACHE_VERSION = 'ymv4-v5';", "const CACHE_VERSION = 'ymv4-v6';")
    anchor = '   v4 · 5차 수정 — ⭐ 공연정보 목록'
    assert sw.count(anchor) == 1
    sw = sw.replace(anchor, CHANGELOG + anchor, 1)
    write(SW, sw)

    print('v4 · 6차 반영 완료 — 신규 이벤트 6 (ev-dol-makgeolli-0102 · ev-swl-finalgreet-0101 · ev-swl-finalgreet-0102 · ev-lmf-goodbyesale · ev-sgh-hightouch · ev-sgh-finalgreet) · 갱신 2 (ev-swl-curtainday · ev-rep-curtainweek) · footer 줄바꿈')
    print(' events', before_events, '→', after_events, '| claimable 태그', before_claim, '→', after_claim,
          '| 회차', before_perf, '→', after_perf)


if __name__ == '__main__':
    main()
