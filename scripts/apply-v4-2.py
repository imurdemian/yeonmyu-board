#!/usr/bin/env python3
"""v4 · 2차 수정 — 출처 정비 2단계 (2-B 18건 · 2-C 380건, 해나님 확정 1번안)

· 2-B: 비공식·제3자 URL 18건 중 공식 출처를 확인한 9건을 공식 URL 로 교체
       (musical-moa 5건 → 공식 X 캐스팅 스케줄 3건 · 티켓링크 상품 1건 (+마하고니 officialLinks)
        네이버 공식 블로그 4건 → 제작사 공식 홈페이지)
       공식 대안을 확인할 수 없는 9건(종연 이벤트 3건 × url/sourceUrl = 6, 번호표 공식 카페 1,
       제작사·공연장 공식 블로그·카페 2건 — 히든퍼즐·수유리)은 그대로 두고 화면에서 `참고 출처` 로 구분한다.
· 2-C: 공연중·예정작 2편(〈신과 함께: 저승편〉 PF290251 · 〈The Mission: K〉 PF282714)의
       schedule.sourceUrl 을 제3자 KOPIS 미러(public.ai.kr) → KOPIS 공식 상세 URL 로 교체.
       종연작 378편은 기존 URL 유지(화면에서 `참고 출처` 로 구분 — js/app.js).

사용: python3 scripts/apply-v4-2.py
"""
import json
import os
from collections import Counter
from urllib.parse import urlsplit

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'catalog', 'shows.json')
BASELINE = os.path.join(ROOT, 'scripts', 'third-party-baseline.json')
STAMP = '2026-12-29T02:50:00.000Z'

X_NAR_CAST = 'https://x.com/sum_navi/status/2135299600001228817'        # 2026-12-22 2차 티켓 오픈 캐스팅 스케줄
X_MAH_CAST = 'https://x.com/m_mahagonny/status/2137443516712366228'      # 2026-12-28 마지막 티켓 오픈 캐스팅 스케줄
X_CHI_CAST = 'https://x.com/i_seensee/status/2132717291272085524'        # 2026-12-15 3차 티켓 오픈 캐스팅 스케줄
TK_ICE = 'https://www.ticketlink.co.kr/product/66844'                    # 티켓링크 얼음나무 숲 공식 상품(캐스팅 일정)
KOPIS_290251 = 'https://www.kopis.or.kr/por/db/pblprfr/pblprfrView.do?menuNo=200020&mt20Id=PF290251'
KOPIS_282714 = 'https://www.kopis.or.kr/por/db/pblprfr/pblprfrView.do?menuNo=200020&mt20Id=PF282714'

# 제3자 → 공식 교체 목록: (show id, kind, old url, new url, new label, new link kind)
REPLACED = []


def find_by_id(shows, sid):
    for s in shows:
        if s.get('id') == sid:
            return s
    raise AssertionError(f'작품 없음: {sid}')


def replace_link(show, old_url, new_url, new_label, new_kind):
    links = show.get('officialLinks') or []
    hits = [l for l in links if l.get('url') == old_url]
    assert len(hits) == 1, (show['id'], old_url, len(hits))
    l = hits[0]
    assert l['url'] != new_url
    l['url'] = new_url
    l['label'] = new_label
    l['kind'] = new_kind
    REPLACED.append((show['id'], show['title'], 'officialLinks', old_url, new_url))


def replace_schedule_source(show, new_url, new_label):
    sch = show.get('schedule') or {}
    old = sch.get('sourceUrl')
    assert old and old != new_url, (show['id'], old)
    sch['sourceUrl'] = new_url
    sch['sourceLabel'] = new_label
    REPLACED.append((show['id'], show['title'], 'schedule.sourceUrl', old, new_url))


def main():
    data = json.load(open(P, encoding='utf-8'))
    shows = data['shows']
    before_events = sum(len(s.get('events') or []) for s in shows)
    before_perf = sum(len(s.get('performances') or []) for s in shows)

    # ── 2-B: musical-moa 5건/4편 ──────────────────────────────────────
    nar = find_by_id(shows, 'show_cat_narcissus')
    replace_link(nar, 'https://musical-moa.vercel.app/show/PF306985', X_NAR_CAST,
                 '공식 X 캐스팅 스케줄', 'site')
    nar['updatedAt'] = STAMP

    mah = find_by_id(shows, 'show_cat_mahagoni')
    replace_link(mah, 'https://musical-moa.vercel.app/show/PF301746', X_MAH_CAST,
                 '공식 X 캐스팅 스케줄', 'site')
    replace_schedule_source(mah, X_MAH_CAST,
                            '공식 X @m_mahagonny 마지막 티켓오픈 캐스팅 스케줄(2026-12-28) · 티켓링크 캐스팅 일정')
    mah['updatedAt'] = STAMP

    chi = find_by_id(shows, 'show_cat_k-pf302015')
    replace_schedule_source(chi, X_CHI_CAST,
                            '공식 X @i_seensee 3차 티켓오픈 캐스팅 스케줄(2026-12-15) · NOL(놀) 배역표 대조')
    chi['updatedAt'] = STAMP

    ice = find_by_id(shows, 'show_cat_k-pf305999')
    replace_schedule_source(ice, TK_ICE,
                            '티켓링크 캐스팅 일정(예매 가능한 남은 회차 기준) · 공식 X @beautifulway21')
    ice['updatedAt'] = STAMP

    # ── 2-B: 네이버 블로그 4건 (제작사 공식 홈페이지로 교체) ─────────
    hang = find_by_id(shows, 'show_cat_k-pf185428')
    replace_link(hang, 'https://blog.naver.com/ninejin_enter',
                 'http://www.ninejin.com/hangover-schedule/',
                 '행오버 공식 캐스팅 스케줄', 'site')
    hang['updatedAt'] = STAMP

    beau = find_by_id(shows, 'show_cat_k-pf175093')
    replace_link(beau, 'https://blog.naver.com/ziancompany', 'https://ziancompany.com/',
                 '지안컴퍼니 공식 홈페이지', 'site')
    beau['updatedAt'] = STAMP

    naeil = find_by_id(shows, 'show_cat_k-pf238631')
    replace_link(naeil, 'https://blog.naver.com/foxstarart', 'https://parangart.com/',
                 '파랑아트 공식 홈페이지', 'site')
    naeil['updatedAt'] = STAMP

    lalala = find_by_id(shows, 'show_cat_k-pf305666')
    replace_link(lalala, 'https://blog.naver.com/library_artist',
                 'https://www.librarycompany.co.kr/business/show/2026_lll/',
                 '라이브러리컴퍼니 공식 홈페이지', 'site')
    lalala['updatedAt'] = STAMP

    # ── 2-C: 공연중·예정작 2편 schedule.sourceUrl → KOPIS 공식 ────────
    gwi = find_by_id(shows, 'show_cat_k-pf290251')
    replace_schedule_source(gwi, KOPIS_290251, 'KOPIS 공연정보(PF290251)')
    gwi['updatedAt'] = STAMP

    mission = find_by_id(shows, 'show_cat_k-pf282714')
    replace_schedule_source(mission, KOPIS_282714, 'KOPIS 공연정보(PF282714)')
    mission['updatedAt'] = STAMP

    after_events = sum(len(s.get('events') or []) for s in shows)
    after_perf = sum(len(s.get('performances') or []) for s in shows)
    assert (after_events, after_perf) == (before_events, before_perf)

    with open(P, 'w', encoding='utf-8') as fh:
        json.dump(data, fh, ensure_ascii=False, indent=2)
        fh.write('\n')

    # ── 기준선(third-party-baseline.json) 갱신 ───────────────────────
    bl = json.load(open(BASELINE, encoding='utf-8'))
    old_urls = set(bl.get('urls') or [])
    gone = {old for _, _, _, old, _ in REPLACED}
    # 같은 URL 이 다른 곳에 남아 있으면(예: 같은 작품의 다른 필드) 지우지 않는다
    raw = open(P, encoding='utf-8').read()
    still = {u for u in gone if f'"{u}"' in raw}
    removed = sorted(gone - still)
    bl['urls'] = sorted(old_urls - set(removed))
    # 현재 shows.json 안의 제3자 URL 집계로 counts·total·uniqueUrls 재계산
    DOMAINS = bl['domains']
    def third(u):
        try:
            h = (urlsplit(u).hostname or '').lower()
        except Exception:
            return None
        for d in sorted(DOMAINS, key=len, reverse=True):
            if h == d or h.endswith('.' + d):
                return d
        return None
    def walk(o):
        if isinstance(o, dict):
            for v in o.values():
                yield from walk(v)
        elif isinstance(o, list):
            for v in o:
                yield from walk(v)
        elif isinstance(o, str) and o.startswith(('http://', 'https://')):
            yield o
    counts = Counter()
    uniq = set()
    total = 0
    for s in shows:
        for u in walk(s):
            d = third(u)
            if d:
                counts[d] += 1
                total += 1
                uniq.add(u)
    bl['total'] = total
    bl['uniqueUrls'] = len(uniq)
    bl['counts'] = {d: counts.get(d, 0) for d in DOMAINS if counts.get(d)}
    assert set(bl['urls']) == uniq, (len(bl['urls']), len(uniq))
    with open(BASELINE, 'w', encoding='utf-8') as fh:
        json.dump(bl, fh, ensure_ascii=False, indent=2)
        fh.write('\n')

    print(f'v4 · 2차 출처 정비 완료 — 교체 {len(REPLACED)}건 (2-B 9 · 2-C 2)')
    for sid, title, field, old, new in REPLACED:
        print(f'  - {title} ({sid}) {field}: {old} → {new}')
    print(' 제3자 기준선:', sum(1 for _ in removed), '개 제거 → total', total, '· unique', len(uniq), dict(bl['counts']))


if __name__ == '__main__':
    main()
