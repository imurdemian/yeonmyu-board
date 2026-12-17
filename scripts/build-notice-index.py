#!/usr/bin/env python3
"""catalog/shows.json → catalog/notice-index.json (65차)

이벤트 업데이트 요청의 **중복 검사용** 작은 색인을 만든다.
중계 서버(Cloudflare Worker)는 무료 플랜 CPU 가 요청당 10ms 라 4.3MB `shows.json` 을
파싱할 수 없다. 그래서 여기서 공지 주소와 작품명만 뽑아 수백 KB 색인으로 미리 만들어 두고,
워커는 이 파일만 받아 대조한다.

사용: python3 scripts/build-notice-index.py        (저장소 루트에서)
      GitHub Actions `update-catalog.yml` 이 카탈로그를 갱신한 뒤 매일 한 번 돌린다.
"""
import json
import os
import sys
from urllib.parse import urlsplit, urlunsplit, parse_qsl, urlencode

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOWS = os.path.join(ROOT, 'catalog', 'shows.json')
OUT = os.path.join(ROOT, 'catalog', 'notice-index.json')

TRACKING = {'fbclid', 'gclid', 'igshid', 'igsh', 'si', 'ref', 'ref_src', 'ref_url', 's', 't'}


def norm_notice_url(raw):
    """워커(worker/src/index.js `normNoticeUrl`)와 같은 규칙으로 공지 주소를 정규화한다."""
    text = str(raw or '').strip()
    if not text:
        return ''
    parts = urlsplit(text)
    if parts.scheme not in ('http', 'https') or not parts.hostname:
        return ''
    keep = [(k, v) for k, v in parse_qsl(parts.query, keep_blank_values=True)
            if not (k.lower().startswith('utm_') or k.lower() in TRACKING)]
    path = parts.path or '/'
    if path != '/' and path.endswith('/'):
        path = path.rstrip('/')
    return urlunsplit((parts.scheme, parts.hostname.lower(), path, urlencode(keep), ''))


def collect_urls(show):
    out = []
    for link in show.get('officialLinks') or []:
        if isinstance(link, dict) and link.get('url'):
            out.append(link['url'])
    for key in ('events', 'performances'):
        for row in show.get(key) or []:
            if not isinstance(row, dict):
                continue
            for field in ('url', 'sourceUrl', 'noticeUrl', 'link'):
                if row.get(field):
                    out.append(row[field])
    sched = show.get('schedule')
    if isinstance(sched, dict) and sched.get('sourceUrl'):
        out.append(sched['sourceUrl'])
    for map_row in show.get('seatMapImages') or []:
        if isinstance(map_row, dict) and map_row.get('sourceUrl'):
            out.append(map_row['sourceUrl'])
    for extra in show.get('notices') or []:
        if isinstance(extra, dict) and extra.get('url'):
            out.append(extra['url'])
    if show.get('posterSourceUrl'):
        out.append(show['posterSourceUrl'])
    return out


def main():
    with open(SHOWS, encoding='utf-8') as fh:
        data = json.load(fh)
    shows = data.get('shows') if isinstance(data, dict) else data
    if not isinstance(shows, list):
        print('shows.json 형식이 달라요 — 중단합니다.')
        return 1

    urls, titles = set(), set()
    for show in shows:
        if not isinstance(show, dict):
            continue
        title = str(show.get('title') or '').strip()
        if title:
            titles.add(title)
        for alias in show.get('aliases') or []:
            if isinstance(alias, str) and alias.strip():
                titles.add(alias.strip())
        for raw in collect_urls(show):
            norm = norm_notice_url(raw)
            if norm:
                urls.add(norm)

    index = {
        'kind': 'yeonmyu-notice-index',
        'schemaVersion': 1,
        'generatedAt': data.get('generatedAt') if isinstance(data, dict) else '',
        'note': '이벤트 업데이트 요청의 중복 검사용 색인 — scripts/build-notice-index.py 가 만든다. 직접 고치지 마세요.',
        'showCount': len(shows),
        'urlCount': len(urls),
        'urls': sorted(urls),
        'titles': sorted(titles),
    }
    with open(OUT, 'w', encoding='utf-8') as fh:
        json.dump(index, fh, ensure_ascii=False, separators=(',', ':'))
        fh.write('\n')
    size = os.path.getsize(OUT)
    print(f'notice-index.json — 작품 {len(shows)} · 주소 {len(urls)} · 이름 {len(titles)} · {size / 1024:.0f}KB')
    return 0


if __name__ == '__main__':
    sys.exit(main())
