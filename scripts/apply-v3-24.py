"""v3 · 24차 — 공식 좌석배치도 잔여 37편 전수 수집: 6편 공식 좌석도 8장 반영.

- seatMapImages 필드만 추가하고 다른 필드는 건드리지 않는다.
- 이미지 출처·등급·좌석 번호는 각 공식 이미지 원본을 눈으로 확인해 기록했다.
"""
import json

p = 'catalog/shows.json'
d = json.load(open(p, encoding='utf-8'))
shows = d['shows']
by_id = {s['id']: s for s in shows}


def mk(**kw):
    return kw


entries = {
    'show_cat_k-pf305499': [  # 풍월주 (플러스씨어터)
        mk(id='feng-grade', label='등급별 좌석배치도', kind='grade', vendor='공통',
           grades='R석 · S석 · 휠체어석 · 판매보류석',
           src='./catalog/seatmaps/feng-grade.jpg',
           sourceUrl='https://x.com/companyrang/status/2115307922842583289',
           sourceLabel='주식회사 랑 공식 X · 프리뷰 티켓오픈 안내 (2026-10-28)',
           note='플러스씨어터. 1F A~O열, 2F P~T열. R석(1F, 보라)·S석(2F, 연두)·휠체어석(주황 W, A열 3·4·16·17번)·판매보류석(회색). 판매보류석은 무대 설치 상황에 따라 추후 오픈될 수 있습니다.'),
        mk(id='feng-vendor', label='예매처별 좌석배치도', kind='vendor', vendor='티켓링크 · 예스24티켓',
           grades='예매처별 좌석 구분 · 휠체어석 · 판매보류석',
           src='./catalog/seatmaps/feng-vendor.jpg',
           sourceUrl='https://x.com/companyrang/status/2115307922842583289',
           sourceLabel='주식회사 랑 공식 X · 프리뷰 티켓오픈 안내 (2026-10-28)',
           note='예매처별 배정 좌석. 티켓링크(분홍)·예스24(하늘색), 휠체어석(주황 W, A열 3·4·16·17번), 판매보류석(회색). 1F A~O열, 2F P~T열.'),
    ],
    'show_cat_k-pf305670': [  # 로미오와 줄리엣 (한전아트센터)
        mk(id='rnj-grade', label='등급별 좌석배치도 (SEAT PLAN)', kind='grade', vendor='공통',
           grades='VIP석 · R석 · S석 · A석 · 사석',
           src='./catalog/seatmaps/rnj-grade.jpg',
           sourceUrl='https://x.com/musical_rnj/status/2115039913557336418',
           sourceLabel='뮤지컬 로미오와 줄리엣 공식 X · 1st TICKET OPEN 안내 (2026-10-27)',
           note='한전아트센터. 1층 A~R열(5블록)과 양 측면 J·K박스(1~8), 2층 A~I열. 1층 좌·중앙·우 장애우석 표시. VIP석(연두)·R석(하늘색)·S석(분홍)·A석(노랑)·사석(회색).'),
        mk(id='rnj-vendor', label='예매처별 좌석배치도 (SEAT PLAN)', kind='vendor', vendor='NOL · 티켓링크 · 예스24티켓',
           grades='예매처별 좌석 구분 · 사석',
           src='./catalog/seatmaps/rnj-vendor.jpg',
           sourceUrl='https://x.com/musical_rnj/status/2115039913557336418',
           sourceLabel='뮤지컬 로미오와 줄리엣 공식 X · 1st TICKET OPEN 안내 (2026-10-27)',
           note='예매처별 배정 좌석. NOL(노랑)·티켓링크(분홍)·예스24(초록), 사석(회색). 1층 A~R열·2층 A~I열.'),
    ],
    'show_cat_k-pf309292': [  # 오셀로와 이아고 (NOL 씨어터 대학로 우리투자증권홀)
        mk(id='osello-seatmap', label='SEAT GUIDE', kind='vendor-grade', vendor='NOL · 티켓링크',
           grades='R석 · S석 · A석 · 휠체어석',
           src='./catalog/seatmaps/osello-seatmap.jpg',
           sourceUrl='https://x.com/newpro_OI/status/2132347371325706275',
           sourceLabel='뮤지컬 오셀로와 이아고 공식 X · 1차 티켓 오픈 안내 (2026-12-14)',
           note='NOL 씨어터 대학로 우리투자증권홀. 객석 1층 1~14열, 객석 2층 1~5열. NOL R석(빨강)·S석(분홍)·A석(베이지), 티켓링크 R석(청록)·S석(연두)·A석(파랑). 1층 1열 11번과 21번 사이 중앙에 휠체어석 5석 표시(1층 2열 12~20번 앞).'),
    ],
    'show_cat_k-pf294747': [  # 소년의 초상 (티오엠씨어터 2관)
        mk(id='boysportrait-seatmap', label='좌석 배치도', kind='grade', vendor='공통',
           grades='R석 · S석 · A석',
           src='./catalog/seatmaps/boysportrait-seatmap.jpg',
           sourceUrl='https://nol.yanolja.com/ticket/products/26008698',
           sourceLabel='NOL티켓 상품 상세 · 좌석 배치도',
           note='티오엠씨어터 2관. B구역(좌측 사선)·C구역(중앙)·D구역(우측 사선) 3구역. B·D구역 1~7열(최대 11번), C구역 1~6열(최대 21번). R석(진청록)·S석(하늘색)·A석(보라).'),
    ],
    'show_cat_k-pf304931': [  # 산울림 편지콘서트 (산울림소극장)
        mk(id='sanletter-seatmap', label='소극장 산울림 좌석배치도', kind='vendor', vendor='NOL티켓 · 예스24티켓',
           grades='전석 동일가 (50,000원) · 예매처별 좌석 구분',
           src='./catalog/seatmaps/sanletter-seatmap.jpg',
           sourceUrl='https://x.com/tcSanwoollim/status/2115644957533049143',
           sourceLabel='극단 소극장 산울림 공식 X · 티켓 오픈 안내 (2026-10-29)',
           note='소극장 산울림. 무대를 둘러싼 A~E열(A 1~20번, B 1~23번, C 1~24번, D 1~21번, E 1~2번). NOL 티켓(분홍)은 무대 기준 왼쪽~중앙, YES24 티켓(연두)은 중앙~오른쪽 좌석입니다.'),
    ],
    'show_cat_k-pf295831': [  # 갈매기 날다 (국립극장 달오름극장)
        mk(id='galmaegi-dal-seatmap', label='달오름극장 좌석배치도', kind='grade', vendor='국립극장',
           grades='좌석 등급 구분 없음 (달오름극장 좌석배치도)',
           src='./catalog/seatmaps/galmaegi-dal-seatmap.png',
           sourceUrl='https://www.ntok.go.kr/ntok/cm/cntnts/cntntsView.do?mi=21235&cntntsId=2547',
           sourceLabel='국립극장 공식 홈페이지 · 달오름극장 좌석배치도',
           note='국립극장 달오름극장. 1층 좌·중앙·우 3블록(가운데 A~M열, 좌우 A~L열), 2층 A~F열과 좌우 측면석(1~10). 1층 350석·2층 162석 총 512석(휠체어석 6석 포함). 좌석 등급 색상 구분은 없습니다.'),
    ],
}

added = 0
for sid, maps in entries.items():
    s = by_id[sid]
    assert 'seatMapImages' not in s, (sid, 'already has seatMapImages')
    s['seatMapImages'] = maps
    added += len(maps)
    print('OK', sid, s['title'], len(maps))

open(p, 'w', encoding='utf-8').write(json.dumps(d, ensure_ascii=False, indent=2) + '\n')
print('added images:', added)
