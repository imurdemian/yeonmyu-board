#!/usr/bin/env python3
"""이벤트 달력 할인 정책 검증 — v4 · 37차 (2026-12-21 18:23 확정 기준)

전 작품 `catalog/shows.json` 의 `events` 에서 이벤트 달력에 남기면 안 되는
할인·혜택 안내가 다시 들어오지 않았는지 검사한다.

  · 남길 것 — 타임세일 · 특가 (타임티켓 · LINK:72 · 링크위크 · NOL 데이 · 찍먹데이 · 넵프라이즈 ·
    피처링 · 토핑마켓 · 쿠폰을 잡아라 · 링크스페셜데이 · 타임딜 등 기간 한정 플랫폼 딜 포함),
    그리고 리뷰 후기 · 커튼콜 · 더블/트리플 적립 · 티켓오픈 · 무대인사 · GV · 팝업 · 럭키드로우 ·
    증정 · 싱어롱 · 캐스팅 · MD(굿즈) 할인 · 관람 적립형(매니아 카드 · 애프터눈 추가근무일지)
  · 뺄 것 — 상시·대상 할인 · 조기예매/얼리버드/프리뷰 할인 · 문화가 있는 날 · 당일 할인 ·
    재관람 할인/재관람 카드 혜택/도장판 공지 · 할인권/쿠폰팩 증정 · 기념/특별/굿바이 할인 등
    '타임세일·특가'가 아닌 일반 할인
  · 애매한 것(제휴·카드사·도서·비(非)티켓 할인, 할인+이벤트 혼합)은 정보로만 센다.

사용: python3 scripts/validate-event-policy.py
종료 코드: 문제 0 → 0 · 문제 있음 → 1
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'catalog', 'shows.json')

TS = re.compile(r'타임\s?세일|TIME\s?SALE|특가|초특가|타임\s?티켓|TIME\s?TICKET|LINK\s?:?\s?72|링크\s?위크|'
                r'LINK\s?WEEK|링크\s?썸머|LINK\s?SUMMER|LINK\s?PICK|링크픽|NOL\s*N\s*DAY|NOL\s*데이|놀\s?데이|'
                r'찍먹|넵프라이즈|피처링|토핑마켓|쿠폰을\s?잡아라|쿠폰잡기|링크스페셜데이|타임딜', re.I)
EVENT_CORE = re.compile(r'적립|커튼콜|티켓\s?오픈|무대\s?인사|\bGV\b|관객과의\s?대화|팝업|럭키\s?드로우|LUCKY|'
                        r'싱어롱|SING[-\s]?ALONG|캐스팅|후기|기대평|(?<!프)리뷰|사인회|배웅|하이터치|포토카드|'
                        r'폴라로이드|엽서|증명사진|스티커|스탬프|추첨|초대권|뽑기|퇴근길|인터뷰|토크|MD\b|굿즈|'
                        r'포토\s?타임|시야제한석|좌석\s?오픈|추가\s?오픈|배부|전학생', re.I)
KW = re.compile(r'할인|할인권|쿠폰|프리뷰|얼리|조기\s?예매|조기예매|복지|청소년|학생|수험생|경로|장애|유공|'
                r'다둥이|직장인|커플|단체|마티네|SNS|팔로우|소지자|재관람|다관람|도장판|문화가\s?있는\s?날|'
                r'당일|라인업|제작작|제작사|우대|감면|회원|리워드|적립|모아라|패키지', re.I)
DISC = re.compile(r'할인|쿠폰|프리뷰\s?(?:할인|DAY|공연|\d)|조기\s?예매|조기예매|얼리버드|문화가\s?있는\s?날|'
                  r'문화의\s?날|재관람|다관람|패키지|우대|감면|1\+1|특별가|할인가|모아라', re.I)
REVISIT = re.compile(r'재관람|다관람|도장판|매니아 카드', re.I)
STAMP_EVENT = re.compile(r'더블\s?적립|트리플\s?적립|적립\s?이벤트|적립\s?안내|도장\s?2개|스페셜\s?도장|매니아 카드', re.I)
PARTNER = re.compile(r'제휴|카카오페이|카카오톡|카톡\s?플친|플친|현대카드|삼성카드|KB|신한|하나카드|롯데카드|BC카드|'
                     r'농협|우리카드|아시아나|대한항공|롯데시네마|CGV|메가박스|교보|알라딘|인터파크|GS아트|포비|'
                     r'루엘드파리|샤브정원|다이닝|카지노|원작도서|프로그램북|연간권|도서|H\.Point|네이버\s?예약|'
                     r'기획전|포인트|탑승객|구독자|부고장|조문객|드레스코드|T-PUNK|AI\s?유료|증빙패스|증빙\s?패스|'
                     r'증빙\s?없', re.I)
MIXED = re.compile(r'커튼콜|적립|럭키\s?드로우|싱어롱|무대\s?인사|포토카드|포토\s?타임|커튼콜\s?데이|초대\s?이벤트|'
                   r'추첨|사인회|배웅|관객과의\s?대화|오픈\s?위크|프리뷰\s?위크|프리뷰\s?이벤트|티켓\s?오픈|'
                   r'쿠폰\s?꾸러미|행운|뽑기|전학생', re.I)
CAT1 = re.compile(r'복지|국가유공자|유공자|장애|중증|경증|청소년|학생|수험생|수능|대학생|대학원생|중고생|중·고등|'
                  r'초중고|초·중·고|초등학생|미취학|어린이|경로|어르신|시니어|65세|60대|50대|24세|청년|유스|'
                  r'군장병|군인|군경|경찰|소방|제복공무원|공무원|교직원|교사|교역자|사역자|목회자|임산부|'
                  r'기초생활수급자|문화누리|예술인|공연예술계종사자|연극인|배우\s?할인|스태프|관계자|관람자|'
                  r'관람객|다둥이|다자녀|직장인|커플|부부|단체|마티네|SNS|인스타|팔로우|팔로워|친구|지인|소지자|'
                  r'재학생|재직자|구민|시민|도민|거주자|재외국민|외국인|회원|멤버십|구독|팬\s?할인|클럽|TOPING|toping|'
                  r'토핑 회원|NEP|라인업|제작작|제작사|제작\s?공연|패키지|가족|동반|연인|생일|양띠|호랑이띠|토끼띠|'
                  r'페미니스트|퀴어|여성|노동자|은행원|이화인|예대생|공대생|탭댄서|병역|자원봉사|이웃사랑|농어촌|'
                  r'향우|동문|동창|학부모|선생님|교수|연구원|기자|의사|간호사|약사|변호사|회계사|세무사|프리랜서|'
                  r'소상공인|자영업|상인|다문화|한부모|보훈|의상자|호국|참전|전몰|순직|군무|경호|의용|적십자|봉사|'
                  r'헌혈|기부|후원|협찬|관악구|강동구|강남구|강북구|강서구|구로구|금천구|노원구|도봉구|동대문구|'
                  r'동작구|마포구|서대문구|서초구|성동구|성북구|송파구|양천구|영등포구|용산구|은평구|종로구|중구|'
                  r'중랑구|광진구|구리|분당|수원|용인|성남|고양|파주|김포|인천|부산|대구|광주|대전|울산|세종|경기|'
                  r'강원|충청|전라|경상|제주|수도권|지방|타지역|지역민|군민|읍민|면민|주민|2인|3인|4인|5인|삼삼오오|'
                  r'삼총사|짝꿍|동행|함께라면|함께\s?할인|올\s?패스|릴레이|문화릴레이|매니아\s?할인|아트하우스|'
                  r'정동\s?마니아|블랙캣|파수꾼|연극매니아|소극장공연매니아|관객\s?매니아|창작산실|노네임|나인진|'
                  r'그려유|맛나|모시모시|메로페|햄릿\s?할인|이방인|이오카스테|오발탄|범내려온다|그리스로마신화|'
                  r'사이버펑크|연애의\s?데이터|콤덕이|정육점|차비|지반|결\s?매니아|메~|라떼|한양|스프링메이트|'
                  r'콰트로|해피\s?할인|굿바이\s?할인|개막\s?기념\s?할인|예술의전당', re.I)
CAT2 = re.compile(r'조기\s?예매|조기예매|얼리버드|프리뷰|문화가\s?있는\s?날|문화의\s?날|문화가\s?있는\s?수요일|당일|'
                  r'현장\s?할인|현장할인|현장\s?예매\s?할인|현장\s?판매\s?할인|라스트타임|심야\s?할인|조조\s?할인|'
                  r'평일\s?할인|주말\s?할인|첫\s?공연\s?할인|첫공\s?할인|오프닝|개막\s?할인|개막기념\s?할인|'
                  r'막공\s?할인|막공주간|막공\s?얼리버드', re.I)
CAT5 = re.compile(r'할인권|할인\s?쿠폰|쿠폰팩|쿠폰북|쿠폰\s?증정|쿠폰\s?꾸러미|웰컴\s?쿠폰|증빙패스|할인권\s?증정|쿠폰', re.I)
FORCE_KEEP = re.compile(r'안성준 할인 넥타이 증정|애프터눈 추가근무일지|MD\s?[가-힣]*\s?할인|MD\s?\d+%|MD 20%|'
                        r'2027 수능 수험생 초대권 이벤트|비틀쥬스 1차 티켓 오픈|새해기념 1\+1 더블 적립 데이|'
                        r'GOODBYE EVENT|Happy Diaghilev Day|창작진과 함께하는 청소년 관객과의 대화|'
                        r'초등학생 동반 가족 컬러링 엽서|학생증·교사증 증정|해리엇 관람 인증 이벤트|안성준', re.I)
FORCE_REMOVE = re.compile(r'양심리뷰 할인|연애의 데이터 할인|연인 데이트 할인|오프닝\s?위크\s?(전석|&|할인)|'
                          r'오프닝데이 할인|추가 오픈 회차 할인|모노드라마 페스티벌|블랙데이 특별 할인|'
                          r'해피 갤런타인 데이 할인|서울윈터페스티벌 할인|함께 할인|함께라면 할인|쿠폰팩 증정|'
                          r'쿠폰팩 4종 증정|웰컴 쿠폰팩 증정|쿠폰팩 증정 위크|할인권 증정 위크|마지막 주차 —|'
                          r'개막 기념 할인 & 쿠폰팩 증정 위크|본공연 개막 기념 쿠폰팩 증정|'
                          r'오픈 위크 웰컴 쿠폰팩 증정|프리뷰 이벤트 \(쿠폰팩 증정\)|WELCOME BACK EGYPT 쿠폰팩|'
                          r'제휴단체 할인|퇴근길 힐링 할인|"고생했어요 오늘도"|특별\s?할인|특별할인|기념\s?할인|기념할인|'
                          r'생일\s?(기념|할인|자|맞이|특별)|크리스마스 할인|연말 할인|연말 기념|설날 특별|새해맞이 특별|'
                          r'광복절|스승의 날|수능 기념|블랙데이|수능 이벤트|수험생 이벤트|당일 공연 SALE|'
                          r'파인다이닝씨어터 SNS 구독자|청소년|학생 할인|수험생 할인|신년이 오면|어버이날|'
                          r'강북구민 특별가|AI 유료 사용자 할인|카톡 플친 할인|카카오플친 할인|구독자 할인 10%', re.I)
FORCE_REVIEW = re.compile(r'티켓링크 예매 이벤트|전학생 데이|메디제니이|패키지티켓 선예매|'
                          r'스토리켓 패키지 티켓 선판매|크리스마스 티켓 — 12/25 당일|쿠폰팩 증정 · 커튼콜|'
                          r'신년맞이 집들이|GOD EAT', re.I)


def classify(ev):
    t = str(ev.get('title') or '')
    if TS.search(t):
        return 'keep', '타임세일·특가·플랫폼 딜'
    if REVISIT.search(t):
        if STAMP_EVENT.search(t):
            return 'keep', '적립 이벤트'
        return 'remove', '재관람 카드·도장판 공지'
    if FORCE_KEEP.search(t):
        return 'keep', '수동 유지'
    if FORCE_REVIEW.search(t):
        return 'review', '수동 검토'
    if FORCE_REMOVE.search(t):
        return 'remove', '수동 제거'
    if not KW.search(t):
        return 'keep', ''
    has_core = bool(EVENT_CORE.search(t))
    has_disc = bool(DISC.search(t))
    if not has_disc:
        if has_core:
            return 'keep', '비할인 이벤트'
        return 'review', '제목만 키워드'
    if PARTNER.search(t):
        return 'review', '제휴·비(非)티켓·참여형'
    if CAT5.search(t):
        if has_core:
            return 'review', '할인+이벤트 혼합'
        return 'remove', '할인권·쿠폰 증정'
    if has_core or MIXED.search(t):
        return 'review', '할인+이벤트 혼합'
    if CAT1.search(t):
        return 'remove', '상시·대상 할인'
    if CAT2.search(t):
        return 'remove', '조기예매·프리뷰·문화의 날·당일 할인'
    return 'remove', '일반 할인(타임세일·특가 아님)'


def main():
    with open(P, encoding='utf-8') as fh:
        data = json.load(fh)
    shows = data.get('shows') if isinstance(data, dict) else data
    problems = []
    review = []
    total = 0
    for sh in shows:
        for ev in sh.get('events') or []:
            total += 1
            verdict, reason = classify(ev)
            if verdict == 'remove':
                problems.append((sh.get('id'), sh.get('title'), ev.get('id'), ev.get('title'), reason))
            elif verdict == 'review':
                review.append((sh.get('id'), sh.get('title'), ev.get('id'), ev.get('title'), reason))
    print(f'이벤트 정책 검증 — 작품 {len(shows)} · 이벤트 {total}')
    print(f'문제 {len(problems)} · 검토 대기(애매) {len(review)}')
    for row in problems[:40]:
        print('  문제:', ' | '.join(str(x) for x in row))
    if len(problems) > 40:
        print(f'  … 외 {len(problems) - 40}건')
    if problems:
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
