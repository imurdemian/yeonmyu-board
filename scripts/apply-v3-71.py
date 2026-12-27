#!/usr/bin/env python3
"""v3 · 71차 — 4편 종연일(periodEnd) 연장 반영: 2026-12-31 → 2027-01-31

대상 4편 (KOPIS 오픈API 상세 prfpdto = 2027.01.31 · `prfstate` 공연중, 2026-12-27 13:40 KST 확인):
  · 〈슬립노모어 서울〉  show_cat_k-pf267104 (PF267104 · KOPIS updatedate 2026-12-18 10:59:16)
  · 〈스위치〉          show_cat_k-pf291607 (PF291607 · KOPIS updatedate 2026-12-17 14:25:27)
  · 〈오백에 삼십〉      show_cat_k-pf235344 (PF235344 · KOPIS updatedate 2026-12-17 14:57:51)
  · 〈오마이갓〉        show_cat_k-pf216355 (PF216355 · KOPIS updatedate 2026-12-23 13:53:44)
교차 확인 — NOL 회차 일정 API(4편 모두 최종 회차 2027-01-31) · 티켓링크 datesByUtc
  (슬립노모어 67180 → 2027-01-31 15:00 · 스위치 64432 → 2027-01-31 17:50 · 오마이갓 61409 → 2027-01-31 19:20).

원칙: periodEnd 와 수정 시각(updatedAt)만 바꾼다. performances·events·sourceUrl·actorPhotos·
officialLinks·schedule·kopisState·kopisUpdatedAt 등 다른 필드는 그대로 둔다.

사용: python3 scripts/apply-v3-71.py
"""
import copy
import io
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'catalog', 'shows.json')
STAMP = '2026-12-27T04:45:00.000Z'

OLD_END = '2026-12-31'
NEW_END = '2027-01-31'

# {show_id: (작품명, kopisId)}
TARGETS = {
    'show_cat_k-pf267104': ('슬립노모어 서울', 'PF267104'),
    'show_cat_k-pf291607': ('스위치', 'PF291607'),
    'show_cat_k-pf235344': ('오백에 삼십', 'PF235344'),
    'show_cat_k-pf216355': ('오마이갓', 'PF216355'),
}


def main():
    with open(P, encoding='utf-8') as fh:
        data = json.load(fh)
    before = copy.deepcopy(data['shows'])

    hit = 0
    for show in data['shows']:
        sid = show.get('id')
        if sid not in TARGETS:
            continue
        title, kopis_id = TARGETS[sid]
        assert show['title'] == title, (sid, show['title'], title)
        assert show.get('kopisId') == kopis_id, (sid, show.get('kopisId'), kopis_id)
        assert show['periodEnd'] == OLD_END, (sid, show['periodEnd'])
        show['periodEnd'] = NEW_END
        show['updatedAt'] = STAMP
        hit += 1
        print(f'  + {show["title"]} ({sid}) periodEnd {OLD_END} → {NEW_END}')
    assert hit == len(TARGETS), (hit, len(TARGETS))

    # 다른 필드·다른 작품은 하나도 바뀌지 않았는지 확인
    changed = 0
    for old, new in zip(before, data['shows']):
        if old == new:
            continue
        changed += 1
        assert old['id'] == new['id']
        assert old['id'] in TARGETS, old['id']
        diff = {k for k in set(old) | set(new) if old.get(k) != new.get(k)}
        assert diff <= {'periodEnd', 'updatedAt'}, diff
    assert changed == len(TARGETS), (changed, len(TARGETS))

    with io.open(P, 'w', encoding='utf-8') as fh:
        json.dump(data, fh, ensure_ascii=False, indent=2)
        fh.write('\n')

    print(f'v3 · 71차 반영 완료 — 4편 periodEnd {OLD_END} → {NEW_END} · 변경 작품 {changed}편 · shows {len(data["shows"])}편')


if __name__ == '__main__':
    main()
