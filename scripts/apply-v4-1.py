#!/usr/bin/env python3
"""v4 · 1차 수정 — 2027 신작 2편 사전 등록 (〈마하고니_REPEAT〉 · 〈밤에 먹는 무화과〉)

고정 자료(2026-12-29 11:00 KST 확인):
 1) 〈마하고니_REPEAT〉 — 뮤지컬 마하고니 공식 X @m_mahagonny 2026-12-28 16:00 KST 게시
    (status 2137443483040514203 · 포스터 1장 판독)
    · "허리케인이 다시 분다" / Musical MAHAGÖNNY / "※ 일부 배우의 공연 참여 기간이 상이합니다."
    · 2027.02.02–04.18 · 두산아트센터 연강홀 · 제작 네오프로덕션(전 시즌 기준)
    · 캐스팅 · 러닝타임 · 관람등급 · 티켓오픈 · 예매처는 아직 공식 미공개 → 비움 + note 명시
 2) 〈밤에 먹는 무화과〉 — 국립정동극장 공식 X @jd_theater 2026-12-28 14:00 KST 포스터 공개
    (status 2137413233929785525 · 포스터 1장 판독) + 국립정동극장 공지 12203 (2026-12-24 티켓 오픈 안내)
    + 공연정보 12202 (2026-12-28 캐스팅 스케줄·할인·좌석 이미지 판독)
    · 2027 국립정동극장 연극 · 2027.02.02–02.28 · 국립정동극장 · 100분(인터미션 없음) · 7세 이상 ·
      전석 50,000원 · 25회차(캐스팅 스케줄 이미지 기준) · 티켓 오픈 2026-12-30 14:00 국립정동극장
      (정동메이트 선예매) / 15:00 NOL 티켓 → ev-nfig-open1

사용: python3 scripts/apply-v4-1.py
"""
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'catalog', 'shows.json')
STAMP = '2026-12-29T02:00:00.000Z'

X_MAH_REPEAT = 'https://x.com/m_mahagonny/status/2137443483040514203'
X_NFIG_POSTER = 'https://x.com/jd_theater/status/2137413233929785525'
JD_NOTICE = 'https://www.jeongdong.or.kr/portal/bbs/B0000240/view.do?menuNo=200015&nttId=12203&pageIndex=1'
JD_SHOW = 'https://www.jeongdong.or.kr/portal/bbs/B0000252/view.do?nttId=12202&menuNo=200001'

# 밤에 먹는 무화과 — 공식 캐스팅 스케줄 이미지(캐스팅.jpg, 2026-12-28 업로드) 판독: (날짜, 시간, 윤숙, 막공)
NFIG_CAST = [
    ('2027-02-02', '19:30', '강애심', False),
    ('2027-02-03', '19:30', '백현주', False),
    ('2027-02-04', '19:30', '백현주', False),
    ('2027-02-05', '19:30', '강애심', False),
    ('2027-02-06', '14:00', '백현주', False),
    ('2027-02-09', '14:00', '강애심', False),
    ('2027-02-10', '19:30', '백현주', False),
    ('2027-02-11', '19:30', '강애심', False),
    ('2027-02-12', '19:30', '백현주', False),
    ('2027-02-13', '14:00', '강애심', False),
    ('2027-02-13', '18:00', '강애심', False),
    ('2027-02-14', '14:00', '백현주', False),
    ('2027-02-16', '19:30', '강애심', False),
    ('2027-02-17', '19:30', '백현주', False),
    ('2027-02-18', '19:30', '백현주', False),
    ('2027-02-19', '19:30', '강애심', False),
    ('2027-02-20', '14:00', '백현주', False),
    ('2027-02-21', '14:00', '강애심', False),
    ('2027-02-23', '19:30', '강애심', False),
    ('2027-02-24', '19:30', '백현주', False),
    ('2027-02-25', '19:30', '강애심', False),
    ('2027-02-26', '19:30', '백현주', False),
    ('2027-02-27', '14:00', '강애심', True),
    ('2027-02-27', '18:00', '백현주', False),
    ('2027-02-28', '14:00', '백현주', True),
]

# 윤숙 외 8개 역은 단일 캐스팅(공지 12203 [CAST]) → 회차마다 전체 출연진을 같은 순서로 채운다
NFIG_ROLE_ORDER = ['윤숙', '프론트 직원', '매니저', '교포', '청소부', '윤', '김', '교인', '중년 남자']
NFIG_ROLES = {
    '윤숙': ['강애심', '백현주'],
    '프론트 직원': ['송민규'],
    '매니저': ['양대은'],
    '교포': ['이주협'],
    '청소부': ['이미라'],
    '윤': ['경지은'],
    '김': ['백소정'],
    '교인': ['류경인'],
    '중년 남자': ['남동진'],
}
NFIG_FIXED_AFTER_YUNSUK = ['송민규', '양대은', '이주협', '이미라', '경지은', '백소정', '류경인', '남동진']

MAH_NOTE = (
    '2027 앵콜 시즌(REPEAT) — 2026-12-28 16:00 KST 공식 X @m_mahagonny 공개(2137443483040514203 · 포스터 1장 판독). '
    '"허리케인이 다시 분다" · Musical MAHAGÖNNY · 2027.02.02~04.18 · 두산아트센터 연강홀 · '
    '"일부 배우의 공연 참여 기간이 상이합니다" 안내만 있고 캐스팅·러닝타임·관람등급·티켓오픈·예매처는 2026-12-29 11:00 기준 공식 미공개 · '
    '제작 네오프로덕션(전 시즌 공연 정보 기준) · 2026 재연 시즌(링크아트센터 페이코홀)은 2027-01-24 종연.'
)

NFIG_NOTE = (
    '2027 국립정동극장 기획공연 · 2025년 국립정동극장 창작ing 선정작의 재공연 · 2027.02.02~02.28 · 국립정동극장 · '
    '회차 25회(공식 캐스팅 스케줄 이미지 기준 — 공지문의 "총 22일 26회" 표기와 달리 캐스팅 스케줄 이미지로 세면 23일 25회: '
    '2/7(일) 공연 없음 · 월 공연 없음 · 2/13(토)·2/27(토) 14:00·18:00 2회 · 2/9(화) 14:00) (2026-12-29 확인) · '
    '공연시간 평일 19:30 / 토·일·공휴일 14:00 · 러닝타임 약 100분(인터미션 없음) · 관람등급 7세 이상(2020년 포함 이전 출생자) · '
    '전석 50,000원 · 자막 한국어 제공 · 주최·주관 (재)국립정동극장 · 티켓 매니지먼트 (주)클립서비스 1577-3363 · '
    '작 신효진 · 연출 이래은 · 티켓 오픈 2026-12-30(수) 14:00 국립정동극장(정동메이트 선예매) / 15:00 NOL 티켓 · '
    '조기예매할인 30%(1인 4매 · 예매 12/30~2027-01-06) · 문화릴레이티켓 20%(1인 2매) · '
    '막공 표기: 2/27 14:00 강애심 · 2/28 14:00 백현주 · '
    '캐스팅 스케줄·할인·줄거리 이미지는 국립정동극장 공연정보 페이지(2026-12-28 업로드) · 공식 X @jd_theater 2026-12-28 14:00 포스터 공개(2137413233929785525)'
)


def build_mahagoni_repeat():
    return {
        'id': 'show_cat_mahagoni-repeat',
        'slug': 'mahagoni-repeat',
        'origin': 'catalog',
        'title': '마하고니_REPEAT',
        'subtitle': '',
        'shortTitle': '마하고니_REPEAT',
        'aliases': ['마하고니_REPEAT', '마하고니 REPEAT', '마하고니 repeat', '마하고니 앵콜', '마하고니앵콜'],
        'genre': '뮤지컬',
        'venue': '두산아트센터 연강홀',
        'venueId': 'doosan_yonkang',
        'periodStart': '2027-02-02',
        'periodEnd': '2027-04-18',
        'posterUrl': './catalog/posters/mahagoni-repeat.jpg',
        'officialLinks': [
            {'label': 'X @m_mahagonny', 'kind': 'sns', 'url': 'https://x.com/m_mahagonny'},
            {'label': '마하고니_REPEAT 공개 원문 (X)', 'kind': 'sns', 'url': X_MAH_REPEAT},
        ],
        'roles': [],
        'cast': [],
        'schedule': {
            'published': '2027.02.02 ~ 2027.04.18',
            'note': MAH_NOTE,
            'sourceLabel': '뮤지컬 마하고니 공식 X · 마하고니_REPEAT 공연 공개 (2026-12-28)',
            'sourceUrl': X_MAH_REPEAT,
        },
        'performances': [],
        'events': [],
        'updatedAt': STAMP,
    }


def build_night_fig():
    perfs = []
    for date, time, yunsuk, is_last in NFIG_CAST:
        row = {'date': date, 'time': time, 'cast': [yunsuk] + NFIG_FIXED_AFTER_YUNSUK}
        if is_last:
            row['badge'] = '막공'
        perfs.append(row)

    ev = {
        'id': 'ev-nfig-open1',
        'title': '1차 티켓오픈 (전 회차 · 2/2~2/28)',
        'place': '국립정동극장·NOL 티켓',
        'timeText': '12/30(수) 14:00 국립정동극장(정동메이트 선예매) · 15:00 NOL 티켓',
        'desc': (
            '2027 국립정동극장 연극 〈밤에 먹는 무화과〉 전 회차(2027-02-02~02-28) 티켓 오픈 · '
            '국립정동극장 12/30(수) 14:00(정동메이트 선예매) / NOL 티켓 12/30(수) 15:00 · '
            '전석 50,000원 · 러닝타임 약 100분(인터미션 없음) · 7세 이상(2020년 포함 이전 출생자) · '
            '조기예매할인 30%(1인 4매 · 예매 12/30~2027-01-06) · 문화릴레이티켓 20%(1인 2매) · '
            '문의 클립서비스 1577-3363'
        ),
        'url': JD_NOTICE,
        'sourceUrl': JD_NOTICE,
        'dates': ['2026-12-30'],
        'dateStart': '2026-12-30',
        'dateEnd': '2026-12-30',
        'claimable': False,
    }

    return {
        'id': 'show_cat_night-fig',
        'slug': 'night-fig',
        'origin': 'catalog',
        'title': '밤에 먹는 무화과',
        'subtitle': '',
        'shortTitle': '밤에 먹는 무화과',
        'aliases': ['밤에 먹는 무화과', '밤에먹는무화과', '밤에 먹는 무화과 (2027)'],
        'genre': '연극',
        'venue': '국립정동극장',
        'venueId': 'jeongdong',
        'periodStart': '2027-02-02',
        'periodEnd': '2027-02-28',
        'runtimeMin': 100,
        'runtimeText': '100분 (인터미션 없음)',
        'posterUrl': './catalog/posters/night-fig.jpg',
        'officialLinks': [
            {'label': 'X @jd_theater (국립정동극장)', 'kind': 'sns', 'url': 'https://x.com/jd_theater'},
            {'label': '국립정동극장 공연정보', 'kind': 'site', 'url': JD_SHOW},
            {'label': '국립정동극장 공지 · 티켓 오픈 안내 (12/30)', 'kind': 'site', 'url': JD_NOTICE},
            {'label': '포스터 공개 원문 (X)', 'kind': 'sns', 'url': X_NFIG_POSTER},
        ],
        'roles': NFIG_ROLE_ORDER,
        'cast': ['강애심', '백현주'] + NFIG_FIXED_AFTER_YUNSUK,
        'castRoles': {r: NFIG_ROLES[r] for r in NFIG_ROLE_ORDER},
        'schedule': {
            'published': '2027.02.02 ~ 2027.02.28',
            'note': NFIG_NOTE,
            'sourceLabel': '국립정동극장 공연정보 · 캐스팅 스케줄 이미지(2026-12-28) · 공지 12203 티켓 오픈 안내(2026-12-24)',
            'sourceUrl': JD_SHOW,
        },
        'performances': perfs,
        'events': [ev],
        'updatedAt': STAMP,
    }


def main():
    data = json.load(open(P, encoding='utf-8'))
    shows = data['shows']
    before_shows = len(shows)
    before_events = sum(len(s.get('events') or []) for s in shows)
    before_perf = sum(len(s.get('performances') or []) for s in shows)

    slugs = {s.get('slug') for s in shows}
    ids = {s.get('id') for s in shows}
    assert 'mahagoni-repeat' not in slugs and 'show_cat_mahagoni-repeat' not in ids, '마하고니_REPEAT 이미 있음'
    assert 'night-fig' not in slugs and 'show_cat_night-fig' not in ids, '밤에 먹는 무화과 이미 있음'

    mah = build_mahagoni_repeat()
    fig = build_night_fig()

    # 자료 정합성 가드
    assert len(fig['performances']) == 25, len(fig['performances'])
    assert sum(1 for p in fig['performances'] if p['cast'][0] == '강애심') == 12
    assert sum(1 for p in fig['performances'] if p['cast'][0] == '백현주') == 13
    assert fig['performances'][0]['date'] == fig['periodStart'] and fig['performances'][-1]['date'] == fig['periodEnd']
    assert [p['badge'] for p in fig['performances'] if p.get('badge')] == ['막공', '막공']
    for r in fig['roles']:
        assert r in fig['castRoles'] and fig['castRoles'][r]
        for a in fig['castRoles'][r]:
            assert a in fig['cast'], a
    assert len(fig['cast']) == 10, len(fig['cast'])
    assert mah['events'] == [] and mah['performances'] == []

    shows.append(mah)
    shows.append(fig)

    after_shows = len(shows)
    after_events = sum(len(s.get('events') or []) for s in shows)
    after_perf = sum(len(s.get('performances') or []) for s in shows)
    assert after_shows == before_shows + 2
    assert after_events == before_events + 1
    assert after_perf == before_perf + 25

    with open(P, 'w', encoding='utf-8') as fh:
        json.dump(data, fh, ensure_ascii=False, indent=2)
        fh.write('\n')

    print('v4 · 1차 신작 2편 등록 완료 — show_cat_mahagoni-repeat · show_cat_night-fig (+ ev-nfig-open1)')
    print(' shows', before_shows, '→', after_shows, '| events', before_events, '→', after_events,
          '| 회차', before_perf, '→', after_perf)


if __name__ == '__main__':
    main()
