#!/usr/bin/env python3
"""캐스팅 커버리지 재발 방지 검증 (v4 · 40차 신규).

쓰임:
    python3 scripts/validate-cast-coverage.py
    python3 scripts/validate-cast-coverage.py --today 2027-01-01   # 기준일 지정(기본: Asia/Seoul 오늘)

배경 (2027-01-01):
  〈리플리〉 2차 티켓오픈 캐스팅 스케줄 이벤트(ev-rep-open2-cast · 1/19~2/7)가 DB에 이미 들어와 있는데도
  그 구간 27회차의 cast 가 모두 비어 달력에 '출연진 미공개'로 떴다. 이벤트만 넣고 회차 캐스팅을 놓치는
  같은 일이 다시 생기지 않도록 푸시 전에 잡는다.

규칙:
  대상 = 공연중·예정 (periodEnd >= 오늘 · periodEnd 없으면 대상) 작품의 미래 회차 (date >= 오늘).

  [오류 · exit 1]
    1. '캐스팅 스케줄 / 캐스팅 일정 / 티켓오픈 캐스팅' 류 이벤트(제목 기준)가 DB에 있고,
       그 이벤트가 예고한 날짜 구간(제목 → 없으면 본문의 M/D~M/D) 안의 미래 회차에 cast: [] 가 남아 있으면 실패.
       · 이벤트 날짜 구간을 해석할 수 없으면 그 작품의 미래 빈 회차 전체를 위반으로 본다(보수적).
       · ALLOWLIST 에 (작품 id: 사유) 로 올린 작품은 위반에서 빼고 '예외' 로 표시한다.
         예: 3차 미오픈 구간처럼 캐스팅표가 아직 앞 구간까지만 공개된 경우를 명시적으로 남길 때만 쓴다.

  [정보 · exit 0]
    2. 부분 빈칸 작품 — 미래 회차 중 일부는 cast 가 채워져 있고 일부만 비어 있는 작품 목록
       (빈 회차 수 / 미래 회차 수 · 빈 구간). 리플리 사고가 났던 부류라 눈에 띄게 매번 출력한다.
    3. 캐스팅 스케줄 이벤트는 없지만 미래 회차가 전부 빈 작품 수 요약(아직 캐스팅 미공개·미오픈 추정 — 실패 아님).
    4. ALLOWLIST 항목 중 더 이상 위반이 없는 것(해소된 예외)은 정리하라고 알린다.
"""
import json
import os
import re
import sys
from datetime import date, datetime, timedelta

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'catalog', 'shows.json')

# 캐스팅 스케줄 이벤트 — 제목이 이 모양일 때만 본다('캐스팅 변경' 은 제외).
CAST_SCHEDULE_RE = re.compile(r'캐스팅\s*(?:스케줄|일정|표)|티켓\s*오픈\s*캐스팅|티켓오픈\s*캐스팅')

# 날짜 구간 표기 — 1/19~2/7 · 2027/1/26~2/8 · 2027-01-12~01-31 · 2027.1.4~1.10
RANGE_RE = re.compile(
    r'(?:(\d{4})\s*[/.\-]\s*)?(\d{1,2})\s*[/.]\s*(\d{1,2})'
    r'\s*(?:~|∼|–|-|부터)\s*'
    r'(?:(\d{4})\s*[/.\-]\s*)?(\d{1,2})\s*[/.]\s*(\d{1,2})'
)

# 명시적 예외 — 위반으로 잡히지만 아직 채우면 안 되는 구간을 사유와 함께 적는다.
# 예) 'show_cat_k-pf000000': '3차(2/8~3/1) 미오픈 — 캐스팅표가 2/7까지',
ALLOWLIST = {}


def kst_today():
    try:
        from zoneinfo import ZoneInfo
        return datetime.now(ZoneInfo('Asia/Seoul')).date()
    except Exception:
        return datetime.now().date()


def parse_range(text, base_date):
    """text 에서 M/D~M/D 구간을 찾아 (start ISO, end ISO) 를 돌려준다. 없으면 None.

    연도가 없는 표기는 공지일(base_date)의 해로 읽되, 그 날짜가 이미 지난 달이면(예: 12월 공지에 '1/19~2/7')
    다음 해로 넘긴다.
    """
    if not text:
        return None
    m = RANGE_RE.search(text)
    if not m:
        return None
    y1, m1, d1, y2, m2, d2 = m.groups()
    try:
        y_start = int(y1) if y1 else base_date.year
        start = date(y_start, int(m1), int(d1))
        if not y1 and start < base_date - timedelta(days=60):
            y_start += 1
            start = date(y_start, int(m1), int(d1))
        if y2:
            y_end = int(y2)
        else:
            y_end = y_start
            if (int(m2), int(d2)) < (int(m1), int(d1)):
                y_end += 1
        end = date(y_end, int(m2), int(d2))
    except ValueError:
        return None
    if end < start:
        return None
    return start.isoformat(), end.isoformat()


def main():
    today = kst_today()
    argv = sys.argv[1:]
    if '--today' in argv:
        i = argv.index('--today')
        today = date.fromisoformat(argv[i + 1])

    data = json.load(open(P, encoding='utf-8'))
    shows = data.get('shows') or []
    today_s = today.isoformat()

    errors = []       # (show, event, [dates]) — exit 1
    allowed = []      # allowlist 로 빠진 위반
    partial = []      # 부분 빈칸 작품
    all_empty = 0     # 캐스팅 이벤트 없이 미래 회차 전부 빈 작품
    allow_hits = {k: 0 for k in ALLOWLIST}

    for s in shows:
        period_end = s.get('periodEnd') or '9999-12-31'
        if period_end < today_s:
            continue
        future = [p for p in (s.get('performances') or []) if (p.get('date') or '') >= today_s]
        if not future:
            continue
        empty = [p for p in future if not (p.get('cast') or [])]
        filled = [p for p in future if (p.get('cast') or [])]

        # ── 캐스팅 스케줄 이벤트가 예고한 구간의 빈 회차 — 오류 ──
        for e in (s.get('events') or []):
            title = e.get('title') or ''
            if not CAST_SCHEDULE_RE.search(title):
                continue
            base_day = date.fromisoformat(e.get('dateStart') or e.get('dateEnd') or today_s)
            rng = parse_range(title, base_day) or parse_range(e.get('desc') or '', base_day)
            if rng:
                start, end = rng
                hit = [p for p in empty if start <= p.get('date', '') <= end]
                label = f'{start}~{end}'
            else:
                hit = list(empty)
                label = '기간 해석 불가(미래 빈 회차 전체)'
            if not hit:
                continue
            also_filled = [p for p in filled if rng and rng[0] <= p.get('date', '') <= rng[1]]
            rec = {
                'show': s, 'event': e, 'label': label,
                'dates': [p.get('date') for p in hit],
                'times': [f"{p.get('date')} {p.get('time')}" for p in hit],
                'event_range_filled': len(also_filled),
            }
            if s['id'] in ALLOWLIST:
                allow_hits[s['id']] += 1
                allowed.append(rec)
            else:
                errors.append(rec)

        # ── 부분 빈칸 · 전부 빈칸 요약 — 정보 ──
        if empty:
            if filled:
                partial.append({
                    'show': s, 'empty': len(empty), 'filled': len(filled), 'future': len(future),
                    'empty_range': (empty[0].get('date'), empty[-1].get('date')),
                })
            else:
                all_empty += 1

    # ── 출력 ──
    print(f'[validate-cast-coverage] 기준일 {today_s} · 공연중·예정 미래 회차 점검')
    if errors:
        print(f'\n❌ 오류 {len(errors)}건 — 캐스팅 스케줄 이벤트가 예고한 구간에 cast 가 빈 회차가 남았습니다.')
        for r in errors:
            s = r['show']
            e = r['event']
            print(f"  · {s['title']} ({s['id']}) — 이벤트「{e.get('title')}」({e.get('id')}) 예고 구간 {r['label']}")
            print(f"      빈 회차 {len(r['dates'])}개: {', '.join(r['times'][:8])}{' …' if len(r['times']) > 8 else ''}")
            print(f"      출처: {e.get('sourceUrl') or e.get('url') or '(없음)'}")
            if r['event_range_filled'] == 0 and r['label'] != '기간 해석 불가(미래 빈 회차 전체)':
                print("      → 같은 구간에 채워진 회차가 하나도 없습니다. 캐스팅표·공식 원문을 확인해 채우세요.")
    else:
        print('\n✅ 오류 0건 — 캐스팅 스케줄 이벤트가 예고한 구간에 빈 cast 회차가 없습니다.')

    if allowed:
        print(f'\nℹ️  예외(ALLOWLIST) {len(allowed)}건')
        for r in allowed:
            s = r['show']
            print(f"  · {s['title']} ({s['id']}) — {r['label']} 빈 회차 {len(r['dates'])}개: {ALLOWLIST[s['id']]}")

    print(f'\nℹ️  부분 빈칸 작품 {len(partial)}편 (미래 회차 중 일부만 cast 가 채워짐 — exit 0)')
    for r in partial:
        s = r['show']
        print(f"  · {s['title']} ({s['id']}) — 빈 회차 {r['empty']} / 미래 {r['future']} · 빈 구간 {r['empty_range'][0]}~{r['empty_range'][1]}")

    print(f'\nℹ️  미래 회차가 전부 빈 작품 {all_empty}편 (캐스팅 미공개·미오픈 추정 — 실패 아님)')

    for k, cnt in allow_hits.items():
        if cnt == 0:
            print(f"\n⚠️  ALLOWLIST '{k}' 는 지금 위반이 없습니다 — 해소됐으면 지워 주세요.")

    if errors:
        sys.exit(1)


if __name__ == '__main__':
    main()
