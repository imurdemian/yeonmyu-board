#!/usr/bin/env python3
"""v3 · 100차 — 방어 코드 · guide 문구 · 4편 종연일 확인 정리

1) js/app.js  showCastNames(show)  null 방어 코드
   - 함수 맨 첫 줄에 `if (!show) return [];` 추가(바로 아래 castRolesOf(show)와 동일 패턴).
     JSON 백업에 shows 항목이 null/누락돼 들어올 때 TypeError가 나지 않게 한다.

2) guide.html  `가상` 표현 10줄 정리 → guide.html 내 `가상` 0건
   - 베타 확정 표현 기준: 가상 포스터 → 자체 제작 그래픽 포스터 / 자체 제작 포스터,
     가상 데이터 → 예시 데이터, 가상 공연 → 예시 공연, 가상 극장 → 예시 극장.
   - 레이아웃·스타일·이미지 경로·링크(@yeonmyu_board 등)는 그대로 둔다.

3) 4편 예매처 실제 판매 기간 확인 (2026-12-29, 로그인 없이 공개 정보만)
   - 〈김종욱 찾기〉 NOL 26003258: 기간 2026.03.07~2027.01.31 · bookingEndTime 2027-01-31 19:39:59
     · 일정 API 1월 104회차(1/1~1/31, 판매 오픈 2026-12-18 15:00) · 티켓링크 61883 datesByUtc 113회차(12/29~1/31)
     · 네이버 예약 1608324 2026.03.07~2027.01.31  → periodEnd 2027-01-31 유지(근거 일치).
   - 〈내가 하면 로맨스〉 NOL 26004699: 기간 2026.05.01~오픈런 · bookingEndTime 2027-01-31 14:00:59
     · 일정 API 1월 29회차(1/1~1/31) · 티켓링크 62410 datesByUtc 32회차(12/29~1/31)
     · 상품 메타 playEndDate 2027-02-28은 있으나 2월 회차는 아직 미등록·미판매 → periodEnd 2027-01-31 유지.
   - 〈너의 목소리가 들려〉 NOL 23016780: 기간 2023.11.14~오픈런 · bookingEndTime 2027-01-31 15:20:59
     · 일정 API 1월 53회차(1/1~1/31) · 네이버 예약 196844 오픈형(endDate 2099-12-31) → periodEnd 2027-01-31 유지.
   - 〈남사친 여사친〉 NOL 24007080: 기간 2024.06.01~오픈런 · bookingEndTime 2027-01-31 15:45:59
     · 1월 회차 9개(1/2·1/3·1/9·1/10·1/16·1/23·1/24·1/30·1/31 16:15 · 1/17 공연 없음)가 2026-12-29 09:00 판매 오픈
     · NOL 상세에는 아직 '12월 출연 스케줄 안내'(24007080-85.jpg)만 있고 1월 출연 스케줄 미게시
     · 네이버 예약 1084918 2024.02.03~2027.01.31 → 캐스팅 미공개이므로 periodEnd 2027-01-31 · performances(12/31까지) 유지, 사유 기록.
   - 4편 모두 catalog/shows.json 변경 없음(〈더 맨 얼라이브: 초이스〉도 2026-12-31 일치로 그대로).

4) 버전 v3 · 100차 — index.html(푸터·?v=ymv3-v100) · guide.html(푸터) · sw.js(CACHE_VERSION · 변경 이력)

사용: python3 scripts/apply-v3-100.py
"""
import io
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP = os.path.join(ROOT, 'js', 'app.js')
GUIDE = os.path.join(ROOT, 'guide.html')
INDEX = os.path.join(ROOT, 'index.html')
SW = os.path.join(ROOT, 'sw.js')

CHANGELOG = (
    "   v3 · 100차 — 🧰 방어 코드·guide 문구·4편 종연일 정리: ① js/app.js showCastNames(show) 첫 줄 "
    "`if (!show) return [];` null 방어(JSON 백업 shows 누락·null 시 TypeError 방지) "
    "② guide.html `가상` 10곳 문맥 정리 — 자체 제작 그래픽 포스터·예시 데이터(태하·예하)·예시 공연 '달빛 편지'·예시 극장 → guide.html `가상` 0건 "
    "③ 4편 예매처 판매 기간 확인(2026-12-29 · NOL 일정 API·티켓링크 datesByUtc·네이버 예약) — 〈김종욱 찾기〉 2027-01-31(1월 104회차 판매 · 티켓링크 113회차) · "
    "〈내가 하면 로맨스〉 NOL 오픈런(1월 29회차 · 1/31까지 판매 · 2월 회차 미등록) · 〈너의 목소리가 들려〉 NOL 오픈런(1월 53회차) · "
    "〈남사친 여사친〉 NOL 오픈런(1월 9회차 12/29 09:00 판매 오픈 · 1월 출연 스케줄 미게시 → periodEnd 2027-01-31·performances 12/31까지 유지) → catalog/shows.json 변경 0 "
    "④ 버전 v3 · 100차 · ?v=ymv3-v100 · js/app.js·guide.html·index.html·sw.js 수정 · sw ymv3-v100\n"
)

GUIDE_REPLACEMENTS = [
    (
        'alt="〈연뮤 정산판〉 달력 화면 — 12월 관극 일정과 가상 공연 포스터, 상단 새로고침 버튼"',
        'alt="〈연뮤 정산판〉 달력 화면 — 12월 관극 일정과 자체 제작 그래픽 포스터, 상단 새로고침 버튼"',
    ),
    (
        '<p class="hero-note">실제 앱 화면 · 가상 데이터(태하·예하) · 가상 포스터</p>',
        '<p class="hero-note">실제 앱 화면 · 예시 데이터(태하·예하) · 자체 제작 그래픽 포스터</p>',
    ),
    (
        '<p class="sec-sub">모든 화면은 실제 〈연뮤 정산판〉 화면에 가상 데이터(<b>태하</b>·<b>예하</b>)를 넣어 캡처했어요. 사진 속 <b>번호</b>를 아래 설명과 맞춰 보세요.</p>',
        '<p class="sec-sub">모든 화면은 실제 〈연뮤 정산판〉 화면에 예시 데이터(<b>태하</b>·<b>예하</b>)를 넣어 캡처했어요. 사진 속 <b>번호</b>를 아래 설명과 맞춰 보세요.</p>',
    ),
    (
        'alt="12월 관극 달력 화면 — 상단 새로고침 버튼, 가상 공연 포스터가 찬 날짜 칸, 31일 미정 흑백 포스터, 친구 일정 예 배지, 이번 달 요약 (매주 월요일은 휴연)"',
        'alt="12월 관극 달력 화면 — 상단 새로고침 버튼, 자체 제작 그래픽 포스터가 찬 날짜 칸, 31일 미정 흑백 포스터, 친구 일정 예 배지, 이번 달 요약 (매주 월요일은 휴연)"',
    ),
    (
        '<p class="shot-cap">날짜를 누르면 그날의 관극 카드가 아래에 열려요. 포스터는 자체 제작한 가상 공연 포스터예요.</p>',
        '<p class="shot-cap">날짜를 누르면 그날의 관극 카드가 아래에 열려요. 포스터는 자체 제작한 그래픽 포스터예요.</p>',
    ),
    (
        "<p class=\"shot-cap\">가상 공연 '달빛 편지' 예시 — 공연정보 → 🎉 이벤트·회차 달력. 날짜를 누르면 회차·출연진과 관람 예정 등록이 열려요.</p>",
        "<p class=\"shot-cap\">예시 공연 '달빛 편지' — 공연정보 → 🎉 이벤트·회차 달력. 날짜를 누르면 회차·출연진과 관람 예정 등록이 열려요.</p>",
    ),
    (
        '<p class="pk-hint">이 양식 그대로 <b>JSON 불러오기 → 병합</b>에 넣으면 인식돼요. 예시는 가상 공연 <b>달빛 편지</b> 데이터예요.</p>',
        '<p class="pk-hint">이 양식 그대로 <b>JSON 불러오기 → 병합</b>에 넣으면 인식돼요. 아래 예시는 <b>달빛 편지</b> 예시 공연 데이터예요.</p>',
    ),
    (
        '"venue": "가상 극장",',
        '"venue": "예시 극장",',
    ),
    (
        '<span>이 페이지의 예시 화면은 가상 데이터(태하·예하)와 자체 제작 가상 포스터로 실제 앱 화면을 캡처한 것이에요.</span>',
        '<span>이 페이지의 예시 화면은 예시 데이터(태하·예하)와 자체 제작 그래픽 포스터로 실제 앱 화면을 캡처한 것이에요.</span>',
    ),
]


def read(path):
    with io.open(path, encoding='utf-8') as fh:
        return fh.read()


def write(path, text):
    with io.open(path, 'w', encoding='utf-8', newline='') as fh:
        fh.write(text)


def main():
    # ---------- 1) js/app.js — showCastNames null 방어 ----------
    app = read(APP)
    old_fn = 'function showCastNames(show) {\n  const out = [];\n'
    assert app.count(old_fn) == 1, app.count(old_fn)
    assert 'if (!show) return null;' in app  # castRolesOf 패턴 확인
    app = app.replace(old_fn, 'function showCastNames(show) {\n  if (!show) return [];\n  const out = [];\n')
    write(APP, app)

    # ---------- 2) guide.html — `가상` 10줄 정리 ----------
    guide = read(GUIDE)
    before = guide.count('가상')
    assert before == 12, before  # 10줄(그중 2줄은 한 줄에 2번)
    for old, new in GUIDE_REPLACEMENTS:
        cnt = guide.count(old)
        if old == '"venue": "가상 극장",':
            assert cnt == 2, cnt
        else:
            assert cnt == 1, (cnt, old[:60])
        guide = guide.replace(old, new)
    assert guide.count('가상') == 0, guide.count('가상')
    old_foot = '<span class="ver">연뮤 정산판 v3 · 99차 수정</span>'
    assert guide.count(old_foot) == 1
    guide = guide.replace(old_foot, '<span class="ver">연뮤 정산판 v3 · 100차 수정</span>')
    write(GUIDE, guide)

    # ---------- 3) index.html — 버전 ----------
    index = read(INDEX)
    assert index.count('v3 · 99차 수정') == 1
    assert index.count('?v=ymv3-v99') == 2
    index = index.replace('v3 · 99차 수정', 'v3 · 100차 수정').replace('?v=ymv3-v99', '?v=ymv3-v100')
    write(INDEX, index)

    # ---------- 4) sw.js — CACHE_VERSION · 변경 이력 ----------
    sw = read(SW)
    assert sw.count("const CACHE_VERSION = 'ymv3-v99';") == 1
    sw = sw.replace("const CACHE_VERSION = 'ymv3-v99';", "const CACHE_VERSION = 'ymv3-v100';")
    anchor = '   v3 · 99차 — 🎭 2026-12-29 10시 공계 정기 확인'
    assert sw.count(anchor) == 1
    sw = sw.replace(anchor, CHANGELOG + anchor, 1)
    write(SW, sw)

    print('v3 · 100차 반영 완료')
    print('  js/app.js showCastNames(null) 방어 코드 추가')
    print('  guide.html `가상` 10 → 0건 · 푸터 v3 · 100차')
    print('  index.html 푸터 v3 · 100차 · ?v=ymv3-v100 x2')
    print('  sw.js CACHE_VERSION ymv3-v100 · 변경 이력 추가')
    print('  catalog/shows.json 변경 0 (4편 모두 periodEnd 2027-01-31 유지 확인)')


if __name__ == '__main__':
    main()
