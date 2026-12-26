#!/usr/bin/env python3
"""update-catalog.mjs --check 규칙의 Python 등가 검증 (node 미설치 환경용).
v3 · 46차 — 이벤트 openUrl·scheduleUrl(선택 필드) HTTP 주소 형식 검사 추가."""
import json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'catalog', 'shows.json')
problems, warnings = [], []

isDate = lambda v: bool(re.match(r'^\d{4}-\d{2}-\d{2}$', str(v or '')))
isTime = lambda v: bool(re.match(r'^\d{2}:\d{2}$', str(v or '')))
isHttp = lambda v: bool(re.match(r'^https?://', str(v or ''), re.I))

data = json.load(open(P, encoding='utf-8'))
shows = data.get('shows') or []
slugs = set()
for s in shows:
    tag = s.get('slug') or '(slug 없음)'
    if not s.get('slug'): problems.append(f'{tag}: slug 없음')
    if s.get('slug') in slugs: problems.append(f'{tag}: slug 중복')
    slugs.add(s.get('slug'))
    if not s.get('title'): problems.append(f'{tag}: title 없음')
    if not s.get('venue'): warnings.append(f'{tag}: venue 비어 있음')
    if s.get('periodStart') and not isDate(s['periodStart']): problems.append(f'{tag}: periodStart 형식 오류')
    if s.get('periodEnd') and not isDate(s['periodEnd']): problems.append(f'{tag}: periodEnd 형식 오류')
    if s.get('periodStart') and s.get('periodEnd') and s['periodEnd'] < s['periodStart']: problems.append(f'{tag}: periodEnd<periodStart')
    for l in s.get('officialLinks') or []:
        if not isHttp(l.get('url')): problems.append(f'{tag}: 공식 링크 오류 {l.get("url")}')
    seen = set()
    for p in s.get('performances') or []:
        if not isDate(p.get('date')): problems.append(f'{tag}: 회차 날짜 오류 {p.get("date")}')
        if not isTime(p.get('time')): problems.append(f'{tag}: 회차 시간 오류 {p.get("time")}')
        k = f'{p.get("date")} {p.get("time")}'
        if k in seen: warnings.append(f'{tag}: 회차 중복 {k}')
        seen.add(k)
        for n in p.get('cast') or []:
            if not str(n).strip(): problems.append(f'{tag}/{k}: 빈 배우 이름')
    for e in s.get('events') or []:
        et = f'{tag}/{e.get("title") or "(제목 없음)"}'
        if not e.get('id'): problems.append(f'{et}: 이벤트 id 없음')
        if not e.get('title'): problems.append(f'{tag}: 이벤트 제목 없음')
        if not (e.get('dates') or []): problems.append(f'{et}: 이벤트 날짜 없음')
        for d in e.get('dates') or []:
            if not isDate(d): problems.append(f'{et}: 이벤트 날짜 오류 {d}')
        if e.get('url') and not isHttp(e['url']): problems.append(f'{et}: url 오류')
        if not e.get('url'): warnings.append(f'{et}: url 없음')
        su = e.get('sourceUrl')
        if isinstance(su, str) and su.strip() and not isHttp(su): warnings.append(f'{et}: sourceUrl 오류')
        for k in ('openUrl', 'scheduleUrl'):
            if e.get(k) is not None and e.get(k) != '' and not isHttp(e.get(k)):
                problems.append(f'{et}: {k} 오류 {e.get(k)}')
        if e.get('session') is not None and e['session'] not in ('matinee', 'evening'):
            problems.append(f'{et}: session 오류 {e.get("session")}')
        if e.get('times') is not None:
            if not isinstance(e['times'], list): problems.append(f'{et}: times 배열 아님')
            else:
                for t in e['times']:
                    if not isTime(t): problems.append(f'{et}: times 값 오류 {t}')
        for k in ('startTime', 'endTime'):
            if e.get(k) is not None and not isTime(e[k]): problems.append(f'{et}: {k} 오류')
        evtext = f'{e.get("title","")} {e.get("timeText","")} {e.get("desc","")}'
        has = bool(e.get('times')) or bool((e.get('session') or '').strip()) or bool((e.get('startTime') or '').strip()) or bool((e.get('endTime') or '').strip())
        if re.search(r'낮\s?공|밤\s?공', evtext) and not re.search(r'전\s?회차', evtext) and not has:
            warnings.append(f'{et}: 낮공·밤공 텍스트인데 회차 필드 없음')
    sch=s.get('schedule') or {}
    if sch.get('sourceUrl') and not isHttp(sch['sourceUrl']):
        problems.append(f'{tag}: schedule.sourceUrl 오류')
    for role, actors in (s.get('castRoles') or {}).items():
        if not actors: warnings.append(f'{tag}/{role}: 배우 없음')

print(f'shows {len(shows)} · 문제 {len(problems)} · 경고 {len(warnings)}')
for x in problems[:30]: print(' 문제:', x)
for x in warnings[:30]: print(' 경고:', x)
sys.exit(1 if problems else 0)
