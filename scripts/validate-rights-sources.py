#!/usr/bin/env python3
"""출처·저작권 재발 방지 검증 (v3 · 97차 신규).

쓰임:
    python3 scripts/validate-rights-sources.py

오류(exit 1 · 푸시 차단):
  1. catalog/shows.json 의 모든 events[] 에서 url 또는 sourceUrl 이 비어 있거나 없으면 실패.
  2. catalog/takedown-blocklist.json 의
     - shows[] ID(또는 slug)가 shows.json 에 존재하거나,
     - images[] 경로가 저장소(assets/·catalog/)에 남아 있거나 shows.json 에 참조가 남아 있거나,
     - urls[] 문자열이 shows.json 안에 존재하면 실패.

경고(exit 0 · 신규 유입 감시):
  - 제3자·참고 도메인(public.ai.kr · skene.day · musical-moa.vercel.app · blog/cafe · 언론 기사) URL 건수 요약.
  - scripts/third-party-baseline.json 기준선에 없는 제3자 URL 이 새로 들어오면 경고로 표시.
"""
import json
import os
import re
import sys
from collections import Counter
from urllib.parse import urlsplit

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOWS_PATH = os.path.join(ROOT, 'catalog', 'shows.json')
BLOCKLIST_PATH = os.path.join(ROOT, 'catalog', 'takedown-blocklist.json')
BASELINE_PATH = os.path.join(ROOT, 'scripts', 'third-party-baseline.json')

# 제3자/참고 도메인 — 이 도메인들은 오류가 아니라 "건수 요약 + 신규 유입 경고" 대상
THIRD_PARTY_DOMAINS = [
    'public.ai.kr',
    'skene.day',
    'musical-moa.vercel.app',
    'blog.naver.com',
    'm.blog.naver.com',
    'cafe.naver.com',
    'cafe.daum.net',
    'sports.donga.com',
]
_DOMAIN_BY_LEN = sorted(THIRD_PARTY_DOMAINS, key=len, reverse=True)

problems = []
warnings = []


def host_of(url):
    try:
        return (urlsplit(str(url or '')).hostname or '').lower()
    except Exception:
        return ''


def third_party_domain_of(url):
    h = host_of(url)
    if not h:
        return None
    for d in _DOMAIN_BY_LEN:
        if h == d or h.endswith('.' + d):
            return d
    return None


def walk_strings(obj, path=''):
    """shows.json 안의 모든 http(s) 문자열을 (경로, 값)으로 순회."""
    if isinstance(obj, dict):
        for k, v in obj.items():
            yield from walk_strings(v, f'{path}.{k}' if path else str(k))
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            yield from walk_strings(v, f'{path}[{i}]')
    elif isinstance(obj, str) and obj.startswith(('http://', 'https://')):
        yield path, obj


def main():
    try:
        raw = open(SHOWS_PATH, encoding='utf-8').read()
        data = json.loads(raw)
    except Exception as e:
        print(f'catalog/shows.json 읽기 실패: {e}')
        sys.exit(1)

    shows = data.get('shows') or []
    events_total = 0
    missing_url = []
    missing_source = []

    # ── 오류 1: 이벤트 url·sourceUrl 누락 ───────────────────────────────
    for s in shows:
        s_title = s.get('title') or s.get('slug') or s.get('id') or '(제목 없음)'
        s_slug = s.get('slug') or s.get('id') or ''
        for e in (s.get('events') or []):
            events_total += 1
            e_id = e.get('id') or '(id 없음)'
            u = e.get('url')
            if not isinstance(u, str) or not u.strip():
                missing_url.append((s_title, s_slug, e_id))
            su = e.get('sourceUrl')
            if not isinstance(su, str) or not su.strip():
                missing_source.append((s_title, s_slug, e_id))

    for kind, items, field in (
        ('url', missing_url, 'url'),
        ('sourceUrl', missing_source, 'sourceUrl'),
    ):
        if items:
            problems.append(f'이벤트 {field} 누락 {len(items)}건')
            for s_title, s_slug, e_id in items[:50]:
                problems.append(f'  - {s_title} ({s_slug}) · {e_id} · {field} 누락')
            if len(items) > 50:
                problems.append(f'  … 외 {len(items) - 50}건')

    # ── 오류 2: 게시중단 차단목록 위반 ───────────────────────────────────
    block_counts = {'shows': 0, 'images': 0, 'urls': 0}
    block_violations = 0
    blocklist_failed = False
    try:
        block = json.load(open(BLOCKLIST_PATH, encoding='utf-8'))
    except Exception as e:
        blocklist_failed = True
        problems.append(f'catalog/takedown-blocklist.json 읽기 실패: {e}')
        block = {}

    b_shows = block.get('shows') or []
    b_images = block.get('images') or []
    b_urls = block.get('urls') or []
    block_counts = {'shows': len(b_shows), 'images': len(b_images), 'urls': len(b_urls)}

    # shows[] ID 또는 slug 가 shows.json 에 남아 있으면 위반
    show_by_id = {}
    show_by_slug = {}
    for s in shows:
        if s.get('id'):
            show_by_id[s['id']] = s
        if s.get('slug'):
            show_by_slug[s['slug']] = s
    for bid in b_shows:
        hit = show_by_id.get(bid) or show_by_slug.get(bid)
        if hit:
            block_violations += 1
            problems.append(f'차단 작품 재유입: {bid} — {hit.get("title") or hit.get("slug") or hit.get("id")}')

    # images[] 경로가 저장소 assets/·catalog/ 에 존재하거나 shows.json 에 참조가 남아 있으면 위반
    for img in b_images:
        p = str(img or '').strip().lstrip('./').lstrip('/')
        if not p:
            continue
        full = os.path.realpath(os.path.join(ROOT, p))
        in_repo = full.startswith(os.path.realpath(ROOT) + os.sep) and os.path.exists(full)
        referenced = p in raw
        if in_repo or referenced:
            block_violations += 1
            why = []
            if in_repo:
                why.append('저장소 파일 존재')
            if referenced:
                why.append('shows.json 참조 남음')
            problems.append(f'차단 이미지 재유입: {p} ({", ".join(why)})')

    # urls[] 문자열이 shows.json 안에 남아 있으면 위반
    for u in b_urls:
        u = str(u or '').strip()
        if u and u in raw:
            block_violations += 1
            problems.append(f'차단 URL 재유입: {u}')

    # ── 경고: 제3자·참고 도메인 건수 요약 + 신규 유입 감시 ──────────────
    third_counts = Counter()
    third_urls = set()
    third_occurrences = []  # (domain, url, show_title, path)
    for s in shows:
        s_title = s.get('title') or s.get('slug') or s.get('id') or ''
        for path, val in walk_strings(s):
            dm = third_party_domain_of(val)
            if dm:
                third_counts[dm] += 1
                third_urls.add(val)
                third_occurrences.append((dm, val, s_title, path))
    third_total = sum(third_counts.values())

    baseline_note = '기준선 없음'
    new_urls = []
    removed_urls = []
    try:
        bl = json.load(open(BASELINE_PATH, encoding='utf-8'))
        bl_urls = set(bl.get('urls') or [])
        new_urls = sorted(third_urls - bl_urls)
        removed_urls = sorted(bl_urls - third_urls)
        baseline_note = f'기준선 {len(bl_urls)}개 URL · scripts/third-party-baseline.json'
        if new_urls:
            warnings.append(f'신규 제3자 URL 유입 {len(new_urls)}건 (기준선에 없음)')
            seen_sample = set()
            for dm, val, s_title, path in third_occurrences:
                if val in new_urls and val not in seen_sample:
                    seen_sample.add(val)
                    warnings.append(f'  - [{dm}] {s_title} · {path} → {val}')
                if len(seen_sample) >= 30:
                    break
    except FileNotFoundError:
        warnings.append('scripts/third-party-baseline.json 없음 — 신규 유입 비교 생략(현재 건수 요약만)')
    except Exception as e:
        warnings.append(f'scripts/third-party-baseline.json 읽기 실패: {e}')

    # ── 출력 ─────────────────────────────────────────────────────────────
    problem_total = len(missing_url) + len(missing_source) + block_violations + (1 if blocklist_failed else 0)
    print(f'shows {len(shows)} · events {events_total} · 문제 {problem_total} · 경고 {len(warnings)}')
    print(f'- 이벤트 url 누락 {len(missing_url)}건 · sourceUrl 누락 {len(missing_source)}건')
    print(f'- 게시중단 차단목록: 작품 {block_counts["shows"]} · 이미지 {block_counts["images"]} · URL {block_counts["urls"]} 등록 · 위반 {block_violations}건')
    dom_summary = ' · '.join(f'{d} {third_counts[d]}' for d in THIRD_PARTY_DOMAINS if third_counts[d])
    print(f'- 제3자 도메인 URL {third_total}건' + (f': {dom_summary}' if dom_summary else ''))
    print(f'- 신규 제3자 유입 {len(new_urls)}건 ({baseline_note})')
    if removed_urls:
        print(f'- 기준선 대비 제3자 URL 교체·제거 {len(removed_urls)}건 (기준선 파일에서 빼면 됨)')
    for x in problems[:80]:
        print(' 문제:', x)
    if len(problems) > 80:
        print(f' 문제: … 외 {len(problems) - 80}건')
    for x in warnings[:80]:
        print(' 경고:', x)
    if len(warnings) > 80:
        print(f' 경고: … 외 {len(warnings) - 80}건')

    sys.exit(1 if problems else 0)


if __name__ == '__main__':
    main()
