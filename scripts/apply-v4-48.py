# -*- coding: utf-8 -*-
"""2027-01-02 10:00 정기 확인 반영 (v4 · 48차)
- 〈미세스 다웃파이어〉 NOL 26014015 casting-schedule API(1/1~4/30 재조회) → 2/2~2/21 25회차 추가(주요 3역)
- 〈미안해 아빠〉 NOL 26015035 casting-schedule API → 2/2~2/14 19회차 추가(7역)
- 〈망원동 브라더스〉 NOL 26012468 할인정보 이미지(2026-12-28 14:15 게시) 조조 할인 → ev-mang-jozo 신규
"""
import json, os

ROOT = '/workspace/scratch/x-check-0102-1000/repo'
P = os.path.join(ROOT, 'catalog/shows.json')
d = json.load(open(P, encoding='utf-8'))
by = {s['slug']: s for s in d['shows']}
UPD = '2027-01-02T01:55:00.000Z'
log = []

cast = json.load(open('/workspace/scratch/x-check-0102-1000/nol_casting.json'))

# ---------------- 미세스 다웃파이어 (k-pf302677) 2/2~2/21 25회차 ----------------
s = by['k-pf302677']
roles = list(s['castRoles'].keys())
have = {(p['date'], p['time']) for p in s['performances']}
new = []
for x in cast['26014015']['content']:
    if x['playDate'] < '2027-02-01':
        continue
    k = (x['playDate'], x['playTime'])
    assert k not in have, k
    ch = [c['characterName'].strip() for c in x['castingList']]
    nm = [c['manName'] for c in x['castingList']]
    assert ch[:3] == roles[:3], (k, ch)
    for r, n in zip(ch[:3], nm[:3]):
        assert n in s['castRoles'][r], (k, r, n)
    new.append({'date': x['playDate'], 'time': x['playTime'], 'cast': nm[:3]})
assert len(new) == 25, len(new)
s['performances'] += new
s['performances'].sort(key=lambda p: (p['date'], p['time']))
s['schedule']['published'] = '2026.12.15 ~ 2027.02.21'
s['schedule']['note'] += (
    ' · 2027-01-02 확인: NOL 26014015 casting-schedule API 조회 범위를 2027-04-30까지 넓혀 재확인 — '
    '2/2~2/21 25회차(castingOpenTime 2026-12-22 11:00 · 공연기간 종료 2/21까지 전 회차) 캐스팅 공개 확인 → '
    '2/2~2/21 25회차 추가 반영(총 87회차 · 주요 3역 다웃파이어/다니엘·미란다·스튜어트 기준, 기존 62회차와 동일 방식) · '
    'NOL API에는 완다 역 값도 있으나(2/2 김아영·2/3 윤사봉·2/4 김연진 등) 1/2 19:00·1/6 19:30·1/10 14:00 3회차에서 '
    '티켓링크 출연 일정(김아영)과 표기가 달랐던 전례가 있어 완다 역은 이번에도 넣지 않음 · '
    '2/2~2/21 25회차 빈 캐스팅 0 · 빈 캐스팅 회차 0/87 · 기존 ev-mdf-last-open(마지막 티켓오픈 2/2~2/21)과 동일 구간'
)
s['updatedAt'] = UPD
log.append(f'미세스 다웃파이어 2/2~2/21 {len(new)}회차 추가 → 총 {len(s["performances"])}회차')
print(log[-1])

# ---------------- 미안해 아빠 (k-pf304403) 2/2~2/14 19회차 ----------------
s = by['k-pf304403']
roles = list(s['castRoles'].keys())
have = {(p['date'], p['time']) for p in s['performances']}
new = []
for x in cast['26015035']['content']:
    if x['playDate'] < '2027-02-01':
        continue
    k = (x['playDate'], x['playTime'])
    assert k not in have, k
    ch = [c['characterName'].strip() for c in x['castingList']]
    nm = [c['manName'] for c in x['castingList']]
    assert ch == roles, (k, ch, roles)
    for r, n in zip(ch, nm):
        assert n in s['castRoles'][r], (k, r, n)
    new.append({'date': x['playDate'], 'time': x['playTime'], 'cast': nm})
assert len(new) == 19, len(new)
s['performances'] += new
s['performances'].sort(key=lambda p: (p['date'], p['time']))
s['schedule']['published'] = '2026.12.15 ~ 2027.02.14'
s['schedule']['note'] += (
    ' · 2027-01-02 확인: NOL 26015035 casting-schedule API(조회 범위 2027-04-30)에서 2/2~2/14 19회차 캐스팅 공개 확인'
    '(castingOpenTime 2026-12-31 14:00 — 3차 티켓오픈 2/2~3/1 구간 · 7역 28인 기존 castRoles와 전 회차 일치) → '
    '2/2~2/14 19회차 추가 반영(총 75회차 · 빈 캐스팅 0/75) · 같은 API 공연 일정(schedules)에는 2/15~3/1 18회차까지 '
    '판매 중이나 캐스팅 미공개로 performance 미추가(공개 후 반영) · 2/2~2/14 추가분은 캐스팅 변경 공지(castingInfo) '
    '9건이 모두 1월 회차라 변경 영향 없음'
)
s['updatedAt'] = UPD
log.append(f'미안해 아빠 2/2~2/14 {len(new)}회차 추가 → 총 {len(s["performances"])}회차')
print(log[-1])

# ---------------- 망원동 브라더스 (k-pf299695) 관찰 기록만 (조조 할인은 정책상 제외) ----------------
s = by['k-pf299695']
s['schedule']['note'] += (
    ' · 2027-01-02 확인: NOL 26012468 할인정보 이미지(2026122814154563, 2026-12-28 14:15 게시) "조조 할인 — 1/2(토) 11:00 회차, 단 하루! 29,000원 56% · 구매 수량 제한 없음" — '
    '조조 할인은 정책 검증기(validate-event-policy.py CAT2: 조조 할인·평일 할인 등)에서 제외 대상(타임세일·특가 아님)으로 분류되어 이벤트 미등록 · '
    '같은 날짜 「공통 할인」 이미지(2026122814151653)의 해피 뉴 이어·양평점·학생·문화의 날·복지·단체 할인도 상시·대상 할인으로 제외'
)
s['updatedAt'] = UPD
log.append('망원동 브라더스 조조 할인(1/2 11:00 회차 한정 29,000원)은 정책상 제외 — schedule.note 관찰만 기록')
print(log[-1])

json.dump(d, open(P, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
open(P, 'a', encoding='utf-8').write('\n')
print('\n'.join(log))
