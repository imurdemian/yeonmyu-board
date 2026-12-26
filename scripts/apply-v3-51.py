#!/usr/bin/env python3
"""v3 · 51차 — 2026-12-26 19:00 공식 계정 이벤트·티켓오픈 확인

- 공식 X 연결 공연중·공연예정 61편(고유 52계정 + 준공식 3계정) 확인: 12-26 16:40 KST 이후 게시물 6건
  → 이벤트성 1건: 〈바닷마을 다이어리〉 3차 티켓오픈 안내(17:01 KST 재게시 · 생존 확인) → ev-sea-open3 추가
- 〈바닷마을 다이어리〉 당일 할인(17:00 게시 · 12/27 14:00·18:30 회차 · 권종명 「당일할인) 어서와 힘들었지」)은
  할인 기준상 '당일 할인' 제외 → 미반영
- 그 외 신규 이벤트 없음:
  · 얼음나무 숲 — 넘버 리스트 공개(공연 정보 아님)
  · 로미오와 줄리엣 — 1차 프로그램북 품절 안내(MD)
  · 나르치스와 골드문트 — 페어 첫공 인사
  · 미드나잇: 액터뮤지션 THE FINAL — 오늘의 단체사진 공개
- 3차 오픈 공지 이미지(5장) 판독: 선예매(예술의전당 유료회원) 12/30(수) 1PM · 일반예매(예술의전당/NOL) 12/31(목) 1PM ·
  3차 예매 오픈 기간 2027-01-26(화)~02-14(일) · 캐스팅 스케줄은 추후 공지 예정(별도 게시물 없음 → scheduleUrl 생략)
  · 공지 이미지 내 3차 조기예매 할인 30%(12/30~1/4 예매 · 1/26~2/14 공연)는 조기예매 할인 제외 기준 → 별도 이벤트 미반영
  · 공식 X https://x.com/Librarytheatre_/status/2136734006582657285

사용: python3 scripts/apply-v3-51.py
"""
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'catalog', 'shows.json')
STAMP = '2026-12-26T10:15:00.000Z'

NOTICE = 'https://x.com/Librarytheatre_/status/2136734006582657285'

SEA_EVENT = {
    'id': 'ev-sea-open3',
    'title': '3차 티켓오픈 (1/26~2/14)',
    'place': 'NOL·예술의전당',
    'timeText': '12/30(수) 13:00 선예매 (예술의전당 유료회원) · 12/31(목) 13:00 일반',
    'desc': '3차 오픈 회차 2027-01-26(화)~02-14(일) · 예술의전당 유료회원 선예매는 예술의전당 단독, 일반예매는 예술의전당·NOL 동시 오픈 · 캐스팅 스케줄은 추후 공지 예정',
    'url': NOTICE,
    'sourceUrl': NOTICE,
    'openUrl': NOTICE,
    'dates': ['2026-12-30', '2026-12-31'],
    'dateStart': '2026-12-30',
    'dateEnd': '2026-12-31',
    'claimable': False,
}


def main():
    data = json.load(open(P, encoding='utf-8'))
    done = False
    for show in data.get('shows') or []:
        if show.get('slug') != 'k-pf307703':
            continue
        evs = show.setdefault('events', [])
        if any(e.get('id') == 'ev-sea-open3' for e in evs):
            print('already applied')
            return 0
        idx = next((i for i, e in enumerate(evs) if e.get('id') == 'ev-sea-open2'), None)
        if idx is None:
            evs.append(SEA_EVENT)
        else:
            evs.insert(idx + 1, SEA_EVENT)
        show['updatedAt'] = STAMP
        done = True
    if not done:
        print('바닷마을 다이어리 show not found')
        return 1
    text = json.dumps(data, ensure_ascii=False, indent=2) + '\n'
    open(P, 'w', encoding='utf-8').write(text)
    print('applied ev-sea-open3 → k-pf307703', 'events total', sum(len(s.get('events') or []) for s in data['shows']))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
