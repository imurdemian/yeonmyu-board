#!/usr/bin/env python3
"""v3 · 49차 — 2026-12-26 16:00 공식 계정 이벤트·티켓오픈 확인 (첫 회차)

- 공식 X 연결 공연중·공연예정 61편(고유 52계정 + 준공식 3계정) 확인: 12-26 13:00 KST 이후 게시물 6건
  → 모두 이벤트성 아님(현장 예매 안내·현장 구매 40% 할인(당일)·소설 판매 안내·리허설 스케치·지연 입장 안내·단체사진 공개) → 신규 0건
- 특별 인계 ①〈바닷마을 다이어리〉: X @Librarytheatre_ 3차 티켓오픈 재게시 없음(최신 12-26 10:00 라디오 출연 안내) → 미반영
- 특별 인계 ②〈겨울왕국〉: 마지막 티켓오픈 공식 원문 확인 → ev-fz-lastopen 추가
  · 클립서비스 공지 https://ticket.clipservice.co.kr/Clipservice/CustomerCenter/Newsdetail?num=1122461
    (등록 2026-12-11 · 티켓오픈 일정 12월 23일(수) 14시 · 회차당 1인 4매)
  · 공식 홈페이지 https://www.frozenthemusical.co.kr/Tickets/Seoul
    (굿바이 서울 마지막 선예매 12/22(화) 12:00~12/23(수) 09:00 · 2027/2/2(화)~3/1(월) · 1인 2매 VIP/R석 일부 · 무통장 불가)
  · 샤롯데씨어터 공식 카카오톡 채널 https://pf.kakao.com/_XxdIuxl
    (마지막 티켓 선 오픈 2026-12-22(화) 11:00 · 공연기간 2027/2/2~3/1)

사용: python3 scripts/apply-v3-49.py
"""
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'catalog', 'shows.json')
STAMP = '2026-12-26T07:45:00.000Z'

CLIP_NOTICE = 'https://ticket.clipservice.co.kr/Clipservice/CustomerCenter/Newsdetail?num=1122461'

FZ_EVENT = {
    'id': 'ev-fz-lastopen',
    'title': '마지막 티켓오픈 (2/2~3/1)',
    'place': '클립서비스·샤롯데씨어터·NOL',
    'timeText': '선예매 12/22(화) 11:00 샤롯데씨어터 회원 · 12/22(화) 12:00~12/23(수) 09:00 MON 뉴스레터 · 일반 12/23(수) 14:00',
    'desc': "굿바이 서울 마지막 티켓오픈 · 오픈 회차 2027-02-02(화)~03-01(월) · 샤롯데씨어터 회원 선예매 12/22(화) 11:00 (샤롯데씨어터 공식 카카오톡 채널) · 공식 홈페이지 MON 뉴스레터 선예매 12/22(화) 12:00~12/23(수) 09:00 (1인 2매 · VIP/R석 일부 · 무통장 입금 불가) · 일반 예매 12/23(수) 14:00 (회차당 1인 4매 · 일부 좌석 사전 마감 · 캐스팅·상세 할인은 오픈 당일 예매처 상세페이지 안내) · 클립서비스 공지에는 오픈 회차가 '2027년 2월 1일(화)~3월 1일(월)'로 적혀 있으나 2/1은 월 공연일이 없어 공식 홈페이지·샤롯데씨어터 공식 채널 표기(2027/2/2(화)~3/1(월))를 따름",
    'url': CLIP_NOTICE,
    'sourceUrl': CLIP_NOTICE,
    'openUrl': CLIP_NOTICE,
    'dates': ['2026-12-22', '2026-12-23'],
    'dateStart': '2026-12-22',
    'dateEnd': '2026-12-23',
    'claimable': False,
}


def main():
    data = json.load(open(P, encoding='utf-8'))
    done = False
    for show in data.get('shows') or []:
        if show.get('slug') != 'k-pf292160':
            continue
        evs = show.setdefault('events', [])
        if any(e.get('id') == 'ev-fz-lastopen' for e in evs):
            print('already applied')
            return 0
        evs.append(FZ_EVENT)
        show['updatedAt'] = STAMP
        done = True
    if not done:
        print('겨울왕국 show not found')
        return 1
    text = json.dumps(data, ensure_ascii=False, indent=2) + '\n'
    open(P, 'w', encoding='utf-8').write(text)
    print('applied ev-fz-lastopen → k-pf292160', 'events total', sum(len(s.get('events') or []) for s in data['shows']))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
