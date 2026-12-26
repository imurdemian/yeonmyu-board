#!/usr/bin/env python3
"""v3 · 46차 — 티켓팅 스케줄러용 openUrl/scheduleUrl 보강 (catalog/shows.json)

- 2주(2026-12-26~2027-01-09) 안에 실제 티켓오픈이 있는 이벤트의 openUrl 을 명시한다(= sourceUrl).
- 〈리플리〉 ev-rep-open2 에는 오픈 공지(openUrl)와 별개인 캐스팅 스케줄 공지(scheduleUrl)를 연결한다.
  ev-rep-open2-cast 이벤트와 sourceUrl 은 그대로 둔다(유실 0).
- 〈인트라 무로스〉 ev-intra-lastopen 은 v3 · 45차에서 이미 openUrl·scheduleUrl 이 들어가 있다.
- 기존 필드·순서는 유지하고, 손댄 작품의 updatedAt 만 갱신한다.
"""
import json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'catalog', 'shows.json')
STAMP = '2026-12-26T04:40:00.000Z'

# 이벤트 id → 넣을 필드
TARGETS = {
    'ev-wbb-open3': {'openUrl': True},
    'ev-rnj-lastopen': {'openUrl': True},
    'ev-rep-open2': {
        'openUrl': True,
        'scheduleUrl': 'https://x.com/nepcontents/status/2134832022942335103',
    },
    'ev-gd-presale4': {'openUrl': True},
    'ev-tc-5th-open': {'openUrl': True},
    'ev-ice-open3': {'openUrl': True},
    'ev-sw-open4': {'openUrl': True},
    'ev-um-open3': {'openUrl': True},
    'ev-al-open3': {'openUrl': True},
}


def with_after(d, anchor, items):
    """anchor 키 뒤에 items(key, value)를 순서대로 끼워 넣는다."""
    out = {}
    for k, v in d.items():
        out[k] = v
        if k == anchor:
            for nk, nv in items:
                if nk not in out:
                    out[nk] = nv
    return out


def main():
    data = json.load(open(P, encoding='utf-8'))
    changed = []
    for show in data.get('shows') or []:
        touched = False
        evs = show.get('events') or []
        for i, ev in enumerate(evs):
            eid = ev.get('id')
            spec = TARGETS.get(eid)
            if not spec:
                continue
            src = ev.get('sourceUrl') or ev.get('url') or ''
            open_url = ev.get('openUrl') or src
            new_items = []
            if spec.get('openUrl') and open_url:
                new_items.append(('openUrl', open_url))
            if spec.get('scheduleUrl'):
                new_items.append(('scheduleUrl', spec['scheduleUrl']))
            if not new_items:
                continue
            before = {k: ev.get(k) for k in ('openUrl', 'scheduleUrl')}
            after = dict(before)
            for k, v in new_items:
                after[k] = v
            if before == after:
                continue
            evs[i] = with_after(ev, 'sourceUrl' if 'sourceUrl' in ev else 'url', new_items)
            touched = True
            changed.append((show.get('title'), eid, new_items))
        if touched:
            show['updatedAt'] = STAMP
    if not changed:
        print('변경 없음')
        return 0
    text = json.dumps(data, ensure_ascii=False, indent=2) + '\n'
    open(P, 'w', encoding='utf-8').write(text)
    for title, eid, items in changed:
        print('반영:', title, eid, items)
    print(f'총 {len(changed)}건')
    return 0


if __name__ == '__main__':
    sys.exit(main())
