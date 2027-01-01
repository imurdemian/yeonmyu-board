#!/usr/bin/env python3
"""v4 · 38차 — 2027-01-01 10:00 KST 정기 공계 확인 (IG 전용 순환 offset 0~24)

- 공식 X 연결 54계정 + 준공식 5계정(@nhn_ticketlink · @culture9uide · @MJ_Starfish ·
  @showplay_act · @kwaksunyoung511) + 예매처 @_Timeticket = 60계정
  · 2026-12-31 23:00:38 KST(2026-12-31 14:00:38 UTC) 이후 게시물 확인
  · xsearch 2패스(pass1 0회전/6계정 · pass2 4회전/5계정 · since 2026-12-31) + 0건 30계정 무필터 재확인
    → 합집합 기준 이후 16건(최신 01-01 10:06 KST @thegoddess_yw) — 전부 새해 인사·방송 출연·캘린더
  · 전관 키워드 4종(피처링 티켓오픈·그래이공·슈가데이·링크스페셜데이) → 신규 전관 공지 없음
- IG 전용 순환 offset 0~24(25편 · 인스타그램 로그인 없음): 예매처 상품 상세·공개 web_search 대조
  → 누락 캐스팅 변경 2건 확인(티켓링크 상품 공지사항)
   1) 〈겨울왕국〉 1/2(토) 14:00·19:00 크리스토프 차윤해 → 신재범 (ev-fz-cast0102 · 회차 캐스팅 2건 수정)
   2) 〈김종욱 찾기〉 12/28(월) 20:00 그 남자役 최유철 → 이병현 (회차 캐스팅 1건 수정)

사용: python3 scripts/apply-v4-38.py
"""
import io
import json
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'catalog', 'shows.json')
INDEX = os.path.join(ROOT, 'index.html')
GUIDE = os.path.join(ROOT, 'guide.html')
SW = os.path.join(ROOT, 'sw.js')
APP = os.path.join(ROOT, 'js', 'app.js')
STAMP = '2027-01-01T01:40:00.000Z'

FZ_ID = 'show_cat_k-pf292160'
JJK_ID = 'show_cat_k-pf286497'
TL_FZ = 'https://www.ticketlink.co.kr/product/63344'
TL_JJK = 'https://www.ticketlink.co.kr/product/61883'

FZ_CAST0102 = {
    'id': 'ev-fz-cast0102',
    'title': '캐스팅 변경 — 1/2(토) 14:00·19:00 크리스토프 (차윤해→신재범)',
    'place': '샤롯데씨어터',
    'timeText': '1/2(토) 14:00 · 19:00',
    'desc': '차윤해 배우 개인 사정으로 캐스팅 변경 — 크리스토프 役 1/2(토) 14:00 차윤해 → 신재범 · 1/2(토) 19:00 차윤해 → 신재범 · 변경으로 인한 예매 취소·환불을 원하시는 경우 12/31(목) 18시까지 각 예매처 고객센터로 전화주시면 수수료 없이 처리 (티켓링크 상품 공지사항 · 2027-01-01 확인)',
    'url': TL_FZ,
    'sourceUrl': TL_FZ,
    'dates': ['2027-01-02'],
    'dateStart': '2027-01-02',
    'dateEnd': '2027-01-02',
    'times': ['14:00', '19:00'],
    'claimable': False,
}

CHANGELOG = (
    '   v4 · 38차 수정 — 🎭 2027-01-01 10시 공계 정기 확인(12/31 23:00:38 KST 이후 · 60계정 · xsearch 2패스) + '
    'IG 전용 순환 offset 0~24: X 신규 이벤트 0건(새해 인사 16건) · IG 순환 중 예매처 상품 공지사항에서 누락 캐스팅 변경 2건 확인 — '
    '〈겨울왕국〉 1/2(토) 14:00·19:00 크리스토프 차윤해→신재범(ev-fz-cast0102 · 회차 캐스팅 2건 수정 · 티켓링크 상품 63344 공지) · '
    '〈김종욱 찾기〉 12/28(월) 20:00 그 남자役 최유철→이병현(회차 캐스팅 1건 수정 · 티켓링크 상품 61883 공지) · sw ymv4-v38\n'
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
    assert before_events == 3780, before_events
    assert before_perf == 22634, before_perf

    all_ids = {e['id'] for s in data['shows'] for e in s.get('events', [])}

    # ── 1) 〈겨울왕국〉 1/2(토) 14:00·19:00 크리스토프 차윤해 → 신재범 ──
    fz = shows[FZ_ID]
    assert fz['title'] == '겨울왕국', fz['title']
    assert '신재범' in fz['castRoles']['크리스토프']
    hit = 0
    for p in fz['performances']:
        if p['date'] == '2027-01-02' and p.get('time') in ('14:00', '19:00'):
            cast = p['cast']
            assert cast[2] == '차윤해', cast
            cast[2] = '신재범'
            hit += 1
    assert hit == 2, hit
    assert FZ_CAST0102['id'] not in all_ids
    all_ids.add(FZ_CAST0102['id'])
    fz['events'].append(FZ_CAST0102)
    sch = fz.get('schedule') or {}
    assert '차윤해→신재범' not in (sch.get('note') or '')
    sch['note'] = (sch.get('note') or '') + ' · 1/2(토) 14:00·19:00 크리스토프 캐스팅 변경(차윤해→신재범, 배우 개인 사정 · 티켓링크 상품 공지사항 63344)'
    fz['schedule'] = sch
    fz['updatedAt'] = STAMP

    # ── 2) 〈김종욱 찾기〉 12/28(월) 20:00 그 남자役 최유철 → 이병현 ──
    jjk = shows[JJK_ID]
    assert jjk['title'] == '김종욱 찾기', jjk['title']
    assert '이병현' in jjk['castRoles']['그 남자']
    hit = 0
    for p in jjk['performances']:
        if p['date'] == '2026-12-28' and p.get('time') == '20:00':
            cast = p['cast']
            assert cast[0] == '최유철', cast
            cast[0] = '이병현'
            hit += 1
    assert hit == 1, hit
    sch = jjk.get('schedule') or {}
    assert '12/28(월) 20:00 그 남자' not in (sch.get('note') or '')
    sch['note'] = (sch.get('note') or '') + ' · 12/28(월) 20:00 그 남자役 캐스팅 변경(최유철→이병현, 배우 건강상 사유 · 티켓링크 상품 공지사항 61883)'
    jjk['schedule'] = sch
    jjk['updatedAt'] = STAMP

    after_events = sum(len(s.get('events', [])) for s in data['shows'])
    after_claim = sum(1 for s in data['shows'] for e in s.get('events', []) if 'claimable' in e)
    after_perf = sum(len(s.get('performances', [])) for s in data['shows'])
    assert after_events == before_events + 1, (before_events, after_events)
    assert after_claim == before_claim + 1, (before_claim, after_claim)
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

    # ---------- 버전 v4 · 38차 ----------
    guide = read(GUIDE)
    old_foot = '<span class="ver">연뮤 정산판 v4 · 37차 수정</span>'
    assert guide.count(old_foot) == 1, guide.count(old_foot)
    guide = guide.replace(old_foot, '<span class="ver">연뮤 정산판 v4 · 38차 수정</span>')
    write(GUIDE, guide)

    index = read(INDEX)
    assert index.count('연뮤 정산판 v4 · 37차 수정') == 1, index.count('연뮤 정산판 v4 · 37차 수정')
    assert index.count('?v=ymv4-v37') == 2, index.count('?v=ymv4-v37')
    index = index.replace('연뮤 정산판 v4 · 37차 수정', '연뮤 정산판 v4 · 38차 수정').replace('?v=ymv4-v37', '?v=ymv4-v38')
    write(INDEX, index)

    app = read(APP)
    assert app.count('./settle-png.js?v=ymv4-v37') == 1, app.count('./settle-png.js?v=ymv4-v37')
    app = app.replace('./settle-png.js?v=ymv4-v37', './settle-png.js?v=ymv4-v38')
    write(APP, app)

    swf = read(SW)
    assert swf.count("const CACHE_VERSION = 'ymv4-v37';") == 1
    swf = swf.replace("const CACHE_VERSION = 'ymv4-v37';", "const CACHE_VERSION = 'ymv4-v38';")
    anchor = '   v4 · 37차 수정 — 🧹'
    assert swf.count(anchor) == 1, swf.count(anchor)
    swf = swf.replace(anchor, CHANGELOG + anchor, 1)
    write(SW, swf)

    print('v4 · 38차 반영 완료 — 신규 이벤트 1 · 캐스팅 3회차 수정 · 회차 변동 0')
    print(' events', before_events, '→', after_events, '| claimable 태그', before_claim, '→', after_claim,
          '| 회차', before_perf, '→', after_perf)


if __name__ == '__main__':
    main()
