#!/usr/bin/env python3
"""v4 · 21차 — 2026-12-30 19:00 KST 정기 공계 확인

- 공식 X 연결 공연중·공연예정 54계정 + 준공식 5계정(@nhn_ticketlink · @culture9uide ·
  @MJ_Starfish · @showplay_act · @kwaksunyoung511) = 59계정
  · 2026-12-30 16:00 KST(2026-12-30 07:00:40 UTC) 이후 게시물 확인
  · xsearch 4패스(59계정 × 4 · pass1 0회전/6계정 · pass2 4회전/5계정 · pass3 2회전/6계정 ·
    pass4 1회전/6계정 · since 2026-12-29) → 합집합 95건, 기준 이후 16건으로 수렴
  · 0건 24계정 무필터 재확인 → 16:00 KST 이후 신규 0건
  · api.fxtwitter.com 프로필 타임라인 교차 확인은 전 계정 404/500(레이트리밋)로 불가
  · api.fxtwitter.com status API로 후보 16건 원문·첨부 이미지 판독
  · 전관 키워드(피처링 티켓오픈·그래이공·슈가데이·링크스페셜데이) 검색 → 신규 전관 공지 없음
- 반영 4건(신규 이벤트 3 · 갱신 1 · 회차 변동 0 · 캐스팅 2회차 수정):
  1) 〈인간실격: 사양 편〉 3차 티켓오픈 (공식 X @arthus_initium 12/30 16:40 · 2138178443288404372)
     → ev-hs-open3 (오픈 1/4 14:00 · 오픈 기간 2/2~2/21 · YES24티켓·티켓링크 · openUrl)
  2) 〈여신님이 보고 계셔〉 4차 티켓오픈 캐스팅 스케줄 재안내 (공식 X @thegoddess_yw 12/30 18:00 · 2138198422276517900)
     → ev-gd-presale4 갱신(desc + scheduleUrl) · performances 2/3 20:00 신석구 임진섭→곽다인 · 2/4 20:00 곽다인→임진섭
  3) 〈샤이닝〉 1차 스페셜 커튼콜 위크 (공식 X @newpro_shining 12/30 18:00 · 2138198518171091076)
     → ev-shin-specialcc1 (1/5~1/10 9회차 · 회차별 넘버·배우 판독)
  4) 〈풍월주〉 일일 운루지기 (공식 X @companyrang 12/30 19:00 · 2138213561092776003)
     → ev-pw-unru (1/5~1/8 20:00 회차 · 운영 19:30~19:50 · 회차별 참여 배우)
- 제외(비이벤트·기준 제외): 〈너를 들고 간다〉 TODAY'S CAST · 〈풍월주〉 영상 공개 3건 · 〈닥터 두리틀〉 영상 ·
  〈바닷마을 다이어리〉 당일 할인(제외 기준) · 〈샤이닝〉 12/31 당일 할인(제외 기준) ·
  〈앨런 튜링〉 NEW MD · 곽선영 인스타그램 스토리 · 〈로미오와 줄리엣〉 프로그램북 판매 개시 ·
  HJ CULTURE 멤버십 종료 안내 · 〈풍월주〉 MD 안내

사용: python3 scripts/apply-v4-21.py
"""
import io
import json
import os
from datetime import date, timedelta

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'catalog', 'shows.json')
INDEX = os.path.join(ROOT, 'index.html')
GUIDE = os.path.join(ROOT, 'guide.html')
SW = os.path.join(ROOT, 'sw.js')
APP = os.path.join(ROOT, 'js', 'app.js')
STAMP = '2026-12-30T10:35:00.000Z'

HS_ID = 'show_cat_k-pf304574'
GD_ID = 'show_cat_k-pf303673'
SHIN_ID = 'show_cat_shining'
PW_ID = 'show_cat_k-pf305499'

X_HS_OPEN3 = 'https://x.com/arthus_initium/status/2138178443288404372'
X_GD_SCHED4 = 'https://x.com/thegoddess_yw/status/2138198422276517900'
X_SHIN_CC1 = 'https://x.com/newpro_shining/status/2138198518171091076'
X_PW_UNRU = 'https://x.com/companyrang/status/2138213561092776003'


def days(a, b):
    d0 = date.fromisoformat(a)
    d1 = date.fromisoformat(b)
    out = []
    cur = d0
    while cur <= d1:
        out.append(cur.isoformat())
        cur += timedelta(days=1)
    return out


HS_OPEN3 = {
    'id': 'ev-hs-open3',
    'title': '3차 티켓오픈 (2/2~2/21)',
    'place': 'YES24티켓·티켓링크',
    'timeText': '1/4(월) 14:00 오픈 · 오픈 회차 2027-02-02(화)~02-21(일)',
    'desc': '3RD TICKET OPEN — 오픈 2027-01-04(월) 14:00 · 오픈 기간 2027-02-02(화)~02-21(일) · '
            '예매처 YES24티켓·티켓링크 · 3차 조기예매 할인 20%(예매 1/4~1/10 · 적용 2/2~2/21 · 1인 2매) · '
            '재관람 25%(2026 뮤지컬 〈인간실격〉 유료 티켓 소지자 · 1인 1매) · '
            'SNS 팔로워 10%(아더스 이니티움 공식 X 팔로우 인증시 할인 · 1인 2매) · '
            '학생 20%(2026년 기준 2008~2012년 출생자 / 2027년 기준 2009~2013년 출생자 · 1인 1매) · '
            '사양 일기 40%/50% 할인권(재관람 5회차 혜택 · 티켓 1매당 할인권 1매) · '
            '복지 50%(장애인 1~3급 중증 1인 2매 · 4~6급 경증·국가유공자 본인 1인 1매) · '
            '모든 할인은 실 관람자 기준으로 적용되며 티켓 수령 시 할인 대상 본인이 직접 수령해야 함 · '
            '현장에서는 당일 공연 취소·변경·환불 불가 · 복지 할인 예매권 제외 현장에서 더 낮은 할인율의 권종에 한해 변경 가능 '
            '(공식 X @arthus_initium 12/30 16:40 게시 이미지 2장 판독)',
    'url': X_HS_OPEN3,
    'sourceUrl': X_HS_OPEN3,
    'openUrl': X_HS_OPEN3,
    'dates': ['2027-01-04'],
    'dateStart': '2027-01-04',
    'dateEnd': '2027-01-04',
    'claimable': False,
}

GD_SCHED_ADD = (
    ' · 12/30 18:00 재안내 — 4차 티켓 오픈 캐스팅 스케줄 일부 변동: '
    '2/3(수) 20:00 신석구 役 임진섭 → 곽다인 · 2/4(목) 20:00 신석구 役 곽다인 → 임진섭 (performances 반영) · '
    '1/28(목) 20:00·1/29(금) 20:00 공연은 전관 판매로 추후 별도 오픈 예정 '
    '(공식 X @thegoddess_yw 12/30 18:00 게시 이미지 2장 판독 · 2138198422276517900)'
)

GD_SCHED_NOTE_ADD = (
    ' · 12/30 18:00 재안내(공식 X @thegoddess_yw 2138198422276517900) — 일부 스케줄 변동 반영: '
    '2/3(수) 20:00 신석구 임진섭 → 곽다인 · 2/4(목) 20:00 신석구 곽다인 → 임진섭'
)

SHIN_SPECIALCC1 = {
    'id': 'ev-shin-specialcc1',
    'title': '1차 스페셜 커튼콜 위크 (1/5~1/10)',
    'place': '대학로 TOM 2관',
    'timeText': '1/5(화)~1/10(일) 9회차',
    'desc': '1차 스페셜 커튼콜 위크 — 1/5(화)~1/10(일) 9회차 · 회차별 넘버·배우: '
            '1/5(화) 20:00 M4. Complex 양지원·김경록·유태율 / '
            '1/6(수) 16:00 M1. Nightmare 최호승·이한솔·김서환 / '
            '1/6(수) 20:00 M3. America 유태율·이한솔·김서환 / '
            '1/7(목) 20:00 M9. Hallucination 유태율·김서환·최호승 / '
            '1/8(금) 20:00 M9. Hallucination 최호승·이한솔·양지원 / '
            '1/9(토) 14:00 M14. IKE IDISTA IDISTA IKE 김서환·이한솔 / '
            '1/9(토) 18:00 M1. Nightmare 양지원·김서환·이한솔 / '
            '1/10(일) 14:00 M2. Unconscious 최호승·김경록·유태율 / '
            '1/10(일) 18:00 M8. Kill Him 양지원·김경록·유태율 · '
            '기존 커튼콜이 종료되고 무대 정리 후 스페셜 커튼콜 진행 · '
            '스페셜 커튼콜 시작 시점부터 플래시 없이 사진·영상 촬영 가능 · '
            '촬영을 위한 좌석 이동·삼각대 설치 불가 · 과도한 연사 촬영 자제 · '
            '스페셜 커튼콜을 위한 중간 입장 불가, 중간 퇴장 시 재입장 불가 '
            '(공식 X @newpro_shining 12/30 18:00 게시 이미지 판독)',
    'url': X_SHIN_CC1,
    'sourceUrl': X_SHIN_CC1,
    'dates': days('2027-01-05', '2027-01-10'),
    'dateStart': '2027-01-05',
    'dateEnd': '2027-01-10',
    'claimable': False,
}

PW_UNRU = {
    'id': 'ev-pw-unru',
    'title': '일일 운루지기 (1/5~1/8)',
    'place': '플러스씨어터',
    'timeText': '1/5(화)~1/8(금) 20:00 회차 · 운영 19:30~19:50',
    'desc': '일일 운루지기 — 이벤트 진행 회차 2027-01-05(화)~01-08(금) · '
            '각 회차별 참여 배우가 관객 입장 시 수표 및 입장 안내를 진행 · '
            '일자·배우: 1/5(화) 20:00 홍성민 / 1/6(수) 20:00 임태현 / 1/7(목) 20:00 최하람 / 1/8(금) 20:00 황건우 '
            '(운영 시간 19:30~19:50) · 참여 배우에게 사진 촬영 요청, 선물 및 편지 전달 등 개별 요청 불가 · '
            '모든 안전을 위해 현장 스태프의 안내에 따라 질서 유지에 협조 부탁 '
            '(공식 X @companyrang 12/30 19:00 게시 이미지 판독)',
    'url': X_PW_UNRU,
    'sourceUrl': X_PW_UNRU,
    'dates': days('2027-01-05', '2027-01-08'),
    'dateStart': '2027-01-05',
    'dateEnd': '2027-01-08',
    'claimable': False,
    'times': ['20:00'],
    'session': 'evening',
}

CHANGELOG = (
    '   v4 · 21차 수정 — 🎭 2026-12-30 19시 공계 정기 확인(12/30 16:00 KST 이후 · 59계정 확인 · xsearch 4패스): 신규 이벤트 3건·갱신 1건·캐스팅 2회차 수정 — '
    '〈인간실격: 사양 편〉 3차 티켓오픈 1/4 14:00·오픈 기간 2/2~2/21(ev-hs-open3 · YES24티켓·티켓링크 · openUrl) · '
    '〈여신님이 보고 계셔〉 4차 티켓오픈 캐스팅 스케줄 재안내(ev-gd-presale4 갱신 · scheduleUrl · 2/3 20:00 신석구 임진섭→곽다인 · 2/4 20:00 곽다인→임진섭) · '
    '〈샤이닝〉 1차 스페셜 커튼콜 위크 1/5~1/10 9회차(ev-shin-specialcc1 · 회차별 넘버·배우) · '
    '〈풍월주〉 일일 운루지기 1/5~1/8 20:00 회차(ev-pw-unru · 홍성민·임태현·최하람·황건우) · sw ymv4-v21\n'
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

    # ---------- 1) 〈인간실격: 사양 편〉 3차 티켓오픈 ----------
    hs = shows[HS_ID]
    assert hs['title'] == '인간실격: 사양 편', hs['title']
    assert not any(e.get('id') == HS_OPEN3['id'] for e in hs['events'])
    assert not any('3차 티켓오픈' in (e.get('title') or '') for e in hs['events'])
    hs['events'].append(HS_OPEN3)
    hs['updatedAt'] = STAMP

    # ---------- 2) 〈여신님이 보고 계셔〉 4차 캐스팅 스케줄 재안내 ----------
    gd = shows[GD_ID]
    assert gd['title'] == '여신님이 보고 계셔', gd['title']
    gpe = next(e for e in gd['events'] if e['id'] == 'ev-gd-presale4')
    assert '2138198422276517900' not in gpe['desc']
    gpe['desc'] = gpe['desc'] + GD_SCHED_ADD
    gpe['scheduleUrl'] = X_GD_SCHED4

    p03 = next(p for p in gd['performances'] if p['date'] == '2027-02-03' and p['time'] == '20:00')
    assert p03['cast'] == ['유현석', '홍기범', '장지후', '임진섭', '김성현', '김재민', '최서연'], p03['cast']
    p03['cast'][3] = '곽다인'
    p04 = next(p for p in gd['performances'] if p['date'] == '2027-02-04' and p['time'] == '20:00')
    assert p04['cast'] == ['강기둥', '김리현', '양승리', '곽다인', '황두현', '김재민', '강지혜'], p04['cast']
    p04['cast'][3] = '임진섭'

    assert '2138198422276517900' not in gd['schedule']['note']
    gd['schedule']['note'] = gd['schedule']['note'] + GD_SCHED_NOTE_ADD
    gd['updatedAt'] = STAMP

    # ---------- 3) 〈샤이닝〉 1차 스페셜 커튼콜 위크 ----------
    shin = shows[SHIN_ID]
    assert shin['title'] == '샤이닝', shin['title']
    assert not any(e.get('id') == SHIN_SPECIALCC1['id'] for e in shin['events'])
    assert not any('스페셜 커튼콜 위크' in (e.get('title') or '') for e in shin['events'])
    shin['events'].append(SHIN_SPECIALCC1)
    shin['updatedAt'] = STAMP

    # ---------- 4) 〈풍월주〉 일일 운루지기 ----------
    pw = shows[PW_ID]
    assert pw['title'] == '풍월주', pw['title']
    assert not any(e.get('id') == PW_UNRU['id'] for e in pw['events'])
    assert not any('운루지기' in (e.get('title') or '') for e in pw['events'])
    pw['events'].append(PW_UNRU)
    pw['updatedAt'] = STAMP

    # ---------- 검증 ----------
    after_events = sum(len(s.get('events', [])) for s in data['shows'])
    after_claim = sum(1 for s in data['shows'] for e in s.get('events', []) if 'claimable' in e)
    after_perf = sum(len(s.get('performances', [])) for s in data['shows'])
    assert after_events == before_events + 3, (before_events, after_events)
    assert after_claim == before_claim + 3, (before_claim, after_claim)
    assert after_perf == before_perf, (before_perf, after_perf)

    data['updatedAt'] = STAMP
    with open(P, 'w', encoding='utf-8') as fh:
        json.dump(data, fh, ensure_ascii=False, indent=2)
        fh.write('\n')

    # ---------- 버전 v4 · 21차 ----------
    guide = read(GUIDE)
    old_foot = '<span class="ver">연뮤 정산판 v4 · 20차 수정</span>'
    assert guide.count(old_foot) == 1, guide.count(old_foot)
    guide = guide.replace(old_foot, '<span class="ver">연뮤 정산판 v4 · 21차 수정</span>')
    write(GUIDE, guide)

    index = read(INDEX)
    assert index.count('연뮤 정산판 v4 · 20차 수정') == 1, index.count('연뮤 정산판 v4 · 20차 수정')
    assert index.count('?v=ymv4-v20') == 2, index.count('?v=ymv4-v20')
    index = index.replace('연뮤 정산판 v4 · 20차 수정', '연뮤 정산판 v4 · 21차 수정').replace('?v=ymv4-v20', '?v=ymv4-v21')
    write(INDEX, index)

    app = read(APP)
    assert app.count('./settle-png.js?v=ymv4-v20') == 1, app.count('./settle-png.js?v=ymv4-v20')
    app = app.replace('./settle-png.js?v=ymv4-v20', './settle-png.js?v=ymv4-v21')
    write(APP, app)

    swf = read(SW)
    assert swf.count("const CACHE_VERSION = 'ymv4-v20';") == 1
    swf = swf.replace("const CACHE_VERSION = 'ymv4-v20';", "const CACHE_VERSION = 'ymv4-v21';")
    anchor = '   v4 · 20차 수정 — 🧩 관리자 모드 이미지 팩 병합'
    assert swf.count(anchor) == 1, swf.count(anchor)
    swf = swf.replace(anchor, CHANGELOG + anchor, 1)
    write(SW, swf)

    print('v4 · 21차 반영 완료 — 신규 이벤트 3 · 갱신 1 · 캐스팅 2회차 수정 · 회차 변동 0')
    print(' events', before_events, '→', after_events, '| claimable 태그', before_claim, '→', after_claim,
          '| 회차', before_perf, '→', after_perf)


if __name__ == '__main__':
    main()
