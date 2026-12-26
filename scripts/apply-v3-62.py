#!/usr/bin/env python3
"""v3 · 62차 — 2026-12-26 23:00 공식 계정 이벤트·티켓오픈 확인

- 공식 X 연결 공연중·공연예정 61편(고유 52계정 + 준공식 3계정) 확인: 12-26 19:15 KST 이후 게시물 4건
  → 갱신 2건: 〈하트비트: 심폐소생일지〉 공식 X @nangman_b20 21:00 KST 재공지
    「굿바이 카드 증정 및 막공 무대인사 안내」(https://x.com/nangman_b20/status/2136794157725200472 · 이미지 2장 판독)
    · ev-hb-goodbyecard — 유료 티켓 1매당 굿바이 카드 1세트(당일 캐스트 3인) 증정 · 공연사진과 굿바이 메시지로 구성 · 티켓부스에서 티켓과 함께 수령
    · ev-hb-finalgreet — 진행 회차 캐스트 3회차(1/2 19:00 이한별·최수진·이채원 / 1/3 14:00 정우연·한재아·전민지 / 1/3 18:00 김이후·효은·임예진)
      · 무대인사는 플래시 없이 촬영 가능, 기존 커튼콜은 촬영 불가 · 자리 이동·삼각대 설치 불가
    두 이벤트의 url/sourceUrl 을 12/26 전용 공지 게시물로 갱신(기존 desc 는 유지하고 12/26 공지 내용을 이어 붙임)
    · 회차 캐스트는 performances 의 1/2 19:00·1/3 14:00·1/3 18:00 캐스트와 일치 확인
- 같은 구간 제외/비이벤트 3건:
  · m_mahagonny 21:24 — 지연 입장 불가 안내(12/27(일) 18:00 — 좌석 운영 상황) → 운영 안내(이벤트성 아님, 49차 16:00 회차와 같은 기준)
  · mbz_numerodeux 22:00 — 〈두 번째 아이〉 당일 할인(12/27 14:00·18:00) → 당일 할인 제외 기준
  · Knowerscompany 22:00 — 〈FATED〉 당일 공연 할인(12/27 14:00) → 당일 할인 제외 기준

사용: python3 scripts/apply-v3-62.py
"""
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'catalog', 'shows.json')
STAMP = '2026-12-26T14:15:00.000Z'

NOTICE = 'https://x.com/nangman_b20/status/2136794157725200472'

UPDATE_APPEND = {
    'ev-hb-goodbyecard': ' · 12/26 공지(굿바이 카드 증정 및 막공 무대인사 안내) — 유료 티켓 1매당 굿바이 카드 1세트(당일 캐스트 3인) 증정 · 굿바이 카드는 배우들의 공연사진과 굿바이 메시지로 구성 · 티켓부스에서 티켓과 함께 수령 가능(공식 X 2136794157725200472)',
    'ev-hb-finalgreet': ' · 12/26 공지(막공 무대인사 안내) — 진행 회차 캐스트: 1/2(토) 19:00 이한별·최수진·이채원 / 1/3(일) 14:00 정우연·한재아·전민지 / 1/3(일) 18:00 김이후·효은·임예진 · 무대인사는 플래시 없이 촬영 가능, 기존 커튼콜은 촬영 불가 · 촬영을 위한 자리 이동·삼각대 설치 불가(공식 X 2136794157725200472)',
}


def main():
    with open(P, encoding='utf-8') as fh:
        data = json.load(fh)

    before_events = sum(len(s.get('events', [])) for s in data['shows'])
    before_claim = sum(1 for s in data['shows'] for e in s.get('events', []) if 'claimable' in e)
    before_perf = sum(len(s.get('performances', [])) for s in data['shows'])

    target = None
    for s in data['shows']:
        if s.get('slug') == 'k-pf301308':
            target = s
            break
    assert target is not None, 'k-pf301308 not found'
    evs = {e.get('id'): e for e in target.get('events', [])}

    for eid, extra in UPDATE_APPEND.items():
        e = evs.get(eid)
        assert e is not None, eid
        assert extra.strip() not in (e.get('desc') or ''), eid
        e['desc'] = (e.get('desc') or '') + extra
        assert e.get('url') == 'https://x.com/nangman_b20/status/2128482132356104453', eid
        e['url'] = NOTICE
        e['sourceUrl'] = NOTICE

    target['updatedAt'] = STAMP

    after_events = sum(len(s.get('events', [])) for s in data['shows'])
    after_claim = sum(1 for s in data['shows'] for e in s.get('events', []) if 'claimable' in e)
    after_perf = sum(len(s.get('performances', [])) for s in data['shows'])
    assert after_events == before_events, (before_events, after_events)
    assert after_claim == before_claim, (before_claim, after_claim)
    assert after_perf == before_perf, (before_perf, after_perf)

    with open(P, 'w', encoding='utf-8') as fh:
        json.dump(data, fh, ensure_ascii=False, indent=2)
        fh.write('\n')

    print('v3 · 62차 반영 완료 — 갱신', len(UPDATE_APPEND), '건')
    print(' events', before_events, '| claimable 태그', before_claim, '| 회차', before_perf)


if __name__ == '__main__':
    main()
