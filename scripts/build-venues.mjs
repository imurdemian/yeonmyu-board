#!/usr/bin/env node
/* =========================================================================
   연뮤 정산판 v2 — 공용 극장 좌석배치도 DB 만들기 (1단계 자동 등록)
   -------------------------------------------------------------------------
   `catalog/venues.json` 을 **`js/seatmap.js` 의 검증된 배치도에서 그대로** 뽑아
   만든다. 좌석 수·구역·열 나눔을 새로 만들지 않는다 — 이미 앱에서 쓰던 값만
   옮긴다.

   이 파일이 있으면 앱은 작품에 좌석도를 따로 적지 않아도 작품의 공연장 이름을
   정규화해(`js/venues.js` matchVenue) 그 극장의 좌석배치도를 자동으로 붙인다.
   `scripts/sync-kopis.mjs`·`scripts/sync-extras.mjs` 는 작품마다 `venueId` 를
   채워 두고, 앱은 그 값으로 곧바로 찾는다.

   쓰임
     node scripts/build-venues.mjs            # catalog/venues.json 새로 쓰기
     node scripts/build-venues.mjs --check    # 파일이 코드와 같은지만 확인 (다르면 exit 1)
   ========================================================================= */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LAYOUTS, LAYOUT_ORDER } from '../js/seatmap.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const OUT_PATH = process.env.VENUES_PATH || path.join(ROOT, 'catalog', 'venues.json');

const CHECK_ONLY = process.argv.slice(2).includes('--check');

/* 각 극장에 대한 짧은 설명 — 공식 좌석배치도를 어디서 옮겼는지 남긴다 */
const NOTES = {
  tom1: '대학로 TOM 1관 공식 좌석배치도 (A~R열, 1~5열 아래쪽 · 6~8열 3분할 · 9~18열 통로 2개)',
  tom2: '대학로 TOM 2관 공식 좌석배치도 (C구역 정면 1~6열 · B구역 왼쪽 45° 1~7열 · D구역 오른쪽 -45° 1~6열, 공식 격자 grid)',
  cube: '디큐브 링크아트센터 공식 좌석배치도 (1F 1~20열 · 2F 1~12열, A·B·C구역)',
  yes24_1: '예스24 스테이지 1관 공식 좌석배치도 (1F A~N열 · 2F O~T열)',
  chungmu: '충무아트센터 중극장 블랙 공식 좌석배치도 (A구역 왼쪽 1~7열 · B구역 정면 1~7열 · C구역 오른쪽 1~7열 + 6열 휠체어석 4, 공식 격자 grid)',
  seokyeong: 'NOL 서경스퀘어 스콘 1관 공식 좌석배치도 (1층 0~13열 · 2층 14~19열, A·B·C구역)',
  yegreen: '예그린씨어터 공식 좌석배치도 (A구역 · B구역 1~10열)',
  shart: 'SH아트홀 〈수레바퀴 아래서〉 공식 좌석배치도 (1층 A 1~52·B 1~87·C 1~45 · 2층 D·E 1~34 · 판매보류석 23, 공식 격자 grid)',
  linkthespace1: '링크더스페이스 1관 좌석배치도 (1층 A~J열 182석 · 2층 A~E열 97석, 티켓링크 〈브로큰 넘버스〉 배치도 기준 · 2층 오른쪽 블록 16 중복 인쇄는 도면 오타)',
  lguplus: 'LG아트센터 서울 (U+ 스테이지) 〈두 번째 아이〉 공식 좌석배치도 (무대석 테이블석 1~32·바스툴석 1~18·일렬석 S열 1~10 · 1층 E~N열 양옆 발코니석 L·R 1~12 · 2층 O~Q열 — 공식 격자 grid)',
  yes24_artwon1: '예스24아트원(구.대학로아트원씨어터) 1관 〈앨런 튜링〉 예매처·등급별 공식 좌석배치도 (1F A~M열 22→1번 · 2F N~Q열 23/22/18/20→1번)',
  myeongdong: '국립극단 [명동] 명동예술극장 공식 좌석배치도 (1층 1~13열·BOX1/2열·휠체어 3 · 2층 1~4열·BOX1/2열·휠체어 6 · 3층 1~4열·BOX1/2열)',
  jeongdong_secil: '국립정동극장 세실 공식 좌석배치도 (A열 1~64 · B열 1~106 · C열 1~61 + 휠체어석 1 — 43·44·49번 자리)',
  linkdream3: '링크아트센터드림 드림3관 공식 좌석배치도 (A~K열 204석 + L열 1~8번 — L열은 공연에 따라 1~7번만 쓰거나 없음)',
  link_bugs: '링크아트센터 (벅스홀) 공식 좌석배치도 (A~O열, 오른쪽이 1번 · 좌 21~28 / 중 9~20 / 우 1~8, B열 오른쪽 끝 휠체어석 1)',
  yes24_2: '예스24 스테이지 2관 공식 좌석배치도 (1층 A~L열 226석 — K·L열 가운데 콘솔 · 2층 M~O열 51석)',
  hongik_big: '홍익대 대학로 아트센터 대극장 공식 좌석배치도 (1층 OP구역 32 · A·B·C구역 1~17열 · 휠체어 W1~W8 / 2층 A·B·C구역 1~11열)',
  daloreum: '국립극장 달오름극장 공식 좌석배치도 (1층 A~M열 A·B·C구역 + M열 휠체어 6 · 2층 A~F열 A·B·C구역)',
  jeongdong: '국립정동극장 공식 좌석배치도 (OP석 D·E·F열 3줄 · A·B·C열 13줄 · B열 마지막 줄 97번+휠체어 2석+98번)',
  jayu: '대학로 자유극장 공식 좌석배치도 (A~L열 3블록, 좌 1~6 / 중 7~14 / 우 14~21)',
  linkdream4: '링크아트센터드림 드림4관 공식 좌석배치도 (A~D열 1~19 · E~G열 1~7|8~17 · H~J열 1~9|10~19 · K열 1~9|10~18 · L열 1~7 — 공연에 따라 C열 19번 없음 · L열 1~5 또는 없음)',
  yes24_artwon2: '예스24아트원 2관 공식 좌석배치도 (1층 가열 1~19 · A~J열 · 2층 K~M열 1~19/20/23 — 번호는 왼쪽이 큰 번호, I·J열 가운데 CONTROL BOOTH)',
  uniplux1: '유니플렉스 1관(대극장) 공식 좌석배치도 (1층 1~20열 · 2층 1~10열, 왼쪽 1~6 | 가운데 7~19 | 오른쪽 20~25 — 휠체어석은 번호 없는 아이콘)',
  plus_theater: '플러스씨어터 공식 좌석배치도 (1층 A~O열 · 2층 P~T열, 3블록 1~4|5~15|16~19 등)',
  daechi_arthall: 'KT&G 상상마당 대치아트홀 공식 좌석배치도 (가·나·다 3구역 1~13열 — 가·다 121석 · 나 180석)',
  lg_signature: 'LG아트센터 서울 LG SIGNATURE 홀 공식 좌석배치도 (1층 OP1~OP5열·BL/BR 1~6·1~23열 · 2층 BL/BR 1~4·1~8열 · 3층 1~8열)',
  nol_daehakro_woori: 'NOL 씨어터 대학로 우리카드홀 공식 좌석배치도 (1층 OP석 1~17·1~20열 · 2층 BOX 1~8·1~10열 — 19열 D1~D10 글자 번호 좌석 10석은 제외)',
  dongduk_cotton: '동덕여대공연예술센터 코튼홀 공식 좌석배치도 (가열 1~107 · 나열 1~187 · 다열 1~107 — 앞줄부터 번호가 이어지는 번호제)',
  doosan_yonkang: '두산아트센터 연강홀 공식 좌석배치도 (1층 A·B·C구역 1~12열 · 2층 D·E·F구역 1~6열 — 공식 도면 헤더 389석과 달리 도면 번호 좌석 399석)',
  link_payco: '링크아트센터 페이코홀 공식 좌석배치도 (A~S열 3블록, B열 왼쪽 W 1자리 제외 475석)',
  linkdream2: '링크아트센터드림 드림2관 공식 좌석배치도 (A~D열 1~10|11~20(B·D열 19까지) · E~G열 1~7|8~17 · H~J열 1~9|10~19 · K열 1~9|10~18 · L열 1~7)',
  v_theater: '브이씨어터 공식 좌석배치도 (가~아열 8줄 — 가열 15~1 · 나·다열 14~4|3~1 · 라열 9~5|4~1 · 마·바·사열 8~5|4~1 · 아열 9~6|5~1, 최신 직소 도면 기준)',
  sejong_s: '세종문화회관 세종S씨어터 공식 좌석배치도 (1층 OP석 3줄 1~51 · 1~6열(1열 ♿1·♿2·3~9·♿10·♿11 · 2~6열 1~15) · L·R열 1~22 · 2층 고정석 1~5열 1~20 · 2층 L·R열 1~16)',
  sac_jaru: '예술의전당 자유소극장 공식 좌석배치도 (1층 A·B블록 1~9열 A 1~10·B 1~9(1열 A 6~10·B 1~5 + ♿ 2+2) · 2층 1~45번 · 3층 46~75번)',
  yes24_3: '예스24 스테이지 3관 공식 좌석배치도 (1~14열 3블록 — 1~4 | 5~15/14 | 16~19/15~18, 5열 3~4, 6열 2~4, 13열 가운데 6~15, 14열 1~3 | 8~15 | 16~19)',
  uniplux3: '유니플렉스 3관(소극장) 공식 좌석배치도 (2~14열 — 2열 17 · 3열 18 · 4열 17 · 5열 18 · 6열 17 · 7열 18 · 8·9열 17 · 10·11열 15 · 12열 13 · 13열 12 · 14열 3~10 + 휠체어석 3)',
  chungmu_big: '충무아트센터 대극장 공식 좌석배치도 (1층 A·B·C구역 1~20열 + W1~W6 · C 21열 1~7 · 2층 A 1~7열 · B 1~11열 · C 1~6열 + W1~W6 · 사이드 S1~S6 · 3층 A·B·C 1~8열)',
  hongik_small: '홍익대 대학로 아트센터 소극장 공식 좌석배치도 (리플리 도면 — A~I열 9줄 2블록, A열 1~6|7~12 · B~I열 1~7|8~14)',
  nol_daehakro_invest: 'NOL 씨어터 대학로 우리투자증권홀 공식 좌석배치도 (1층 1~14열 3블록 · 1열 8~11·21~24 + 글자 번호 D1~D5 제외 · 2층 1~5열 3블록)',
  et_theatre1: 'et theatre 1(구. 눈빛극장) 공식 좌석배치도 (A~J열 10줄 2블록 — A~B열 1~12|13~24 · C~E·I열 1~13|14~25 · F열 1~13|14~20 · G~H열 1~12|13~24 · J열 1~9|10~17)',  gwanglim_bbch: '광림아트센터 BBCH홀 공식 좌석배치도 (1층 A~R열 · 2층 S~Z열, 좌 1~10 | 중 11~30 | 우 31~40 — A~F열은 계단식 · H·I열 가운데 11~28 · Q열 좌우 휠체어석 W1~W10)',
  haeoreum: '국립극장 해오름극장 공식 좌석배치도 (1층 OP석 3줄 · A·B·C구역 1~20열 · BOX 1~4 / 2층 A·B·C구역 1~6열 · BOX 1·2 / 3층 A·B·C구역 1~5열 · BOX 1·2)',
  daehakro_big: '대학로예술극장 대극장 공식 좌석배치도 (458석=휠체어 8석 포함 — 1층 A·B·C구역 1~10열 + 12열 · 2층 D·E구역 1~5열 · 좌우 박스석 L·R 1~8/1~6, 번호 없는 휠체어석 8자리는 제외)',
  daehakro_small: '대학로예술극장 소극장 공식 좌석배치도 (A·B·C구역 1~6열 132석 — A·C 각 1~36 · B 1~60)',
  baegam_arthall: '백암아트홀 공식 좌석배치도 (1층 A~M열 · 2층 N~R열 — A 3~24 · B~E 2~25 · F 1~26 · G·H 3~24 · I~L 1~26 · M 2~13 / N 2~21 · O~R 1~22)',
  sanullim_small: '산울림소극장 공식 좌석배치도 (반원형 무대를 둘러싼 A 1~20 · B 1~23 · C 1~24 · D 1~21 + 왼쪽 뒤 E 1~3, 원형·3면 엔진 curve)',
  arko_small: '아르코예술극장 소극장 공식 좌석배치도 (나·가구역 각 1~55번 6열 — 1열 1~9 · 2열 10~18 · 3열 19~27 · 4열 28~36 · 5열 37~45 · 6열 46~55)',
  upstage: '업스테이지(UP Stage) 공식 좌석배치도 (A·B열 1~6 | 7~10 · C~L열 1~6 | 7~12 · M열 1~6 | 7 | 8~13)',
  sac_towol: '예술의전당 CJ 토월극장 공식 좌석배치도 (1층 OP석 3줄 · A·B·C블록 1~14열 / 2층 A·B·C블록 1~10열 / 3층 A·B·C블록 1~10열)',
  js_arthall: 'JS아트홀 공식 좌석배치도 (엘시노어 도면 — A~I열 9줄, 좌 1~10 | 우 11~21 · D·E·G열 2~10 · H열 좌 2~11·우 12~21)',
  jtn_arthall_2: 'JTN 아트홀 2관 공식 좌석배치도 (1~12열, 좌 1~10 | 우 11~18 · 12열은 7~10만 있고 왼쪽 1~6 자리는 음향 콘솔)',
  seokyeong_2: 'NOL 서경스퀘어 스콘2관 공식 좌석배치도 (A·C구역 4석씩 12줄 · B구역 13석씩 12줄 + 맨 앞줄 1~12)',
  touchfive: 'TOUCH FIVE 전용관 1층 공식 좌석배치도 (A구역 2~57 · B구역 1~78 · C구역 2~95 번호제 — 2층 SPECIAL ROOM·BALCONY STANDING은 번호 좌석이 아니라 제외)',
  gureum_so: '구름아래소극장 공식 좌석배치도 (A~E열 1~3 | 4~16 | 17~19 · F열 1~6 | 7~19 | 20~25 · G·H열 1~6 | 7~18 | 19~24 · I·J열 1~6 | F.O.H | 19~24)',
  good_theater: '굿씨어터 공식 좌석배치도 (A구역 1~91 · B구역 1~145 · C구역 1~93 번호제 — 판매보류석·시야제한석 포함)',
  theater_plot: '극장 PLOT 공식 좌석배치도 (A구역 3열 1~7 · B구역 5열 1~10 · C구역 5열 1~8)',
  theater_on: '극장 온 (ON) 공식 좌석배치도 (A~F열 1~17 · G열 1~15 · H·I열 1~4 | 5~8 · J열 1~16 · K·L열 1~14 · M열 1~16)',
  naon_theater: '나온씨어터 공식 좌석배치도 (A·C~F열 1~12 · B·G열 1~11 · H열 오른쪽 1~6 · I열 오른쪽 1~7)',
  ninejin_2: '나인진홀 2관 공식 좌석배치도 (A~I열 1~6 | 7~10 · J열 오른쪽 1~4 — 판매보류석 포함)',
  sky_theater_2: '대학로 스카이씨어터 2관 공식 좌석배치도 (A~H열 16~13 | 12~5 | 4~1 · I열 11~8 · 판매보류 7~1 — 오른쪽이 1번)',
  star_city: '대학로스타시티 공식 좌석배치도 (A~L열 좌 1~6 | 우 1~12 · A열 1~5 | 6~10 · B·D·F·J열 1~6 | 7~12 · C·E·G·K열 1~5 | 6~11 · H·I열 1~5 | 6~10 · L열 1~6)',
  seoul_lityum: '더 서울라이티움 (갤러리아포레) G층 전용관 공식 좌석배치도 (까라마조프의 자매들 도면 — A·B·C블록 1~9열: A 4·7·8·9·10·11·11·12·4 · B 1~8열 1~19·9열 1~7/13~19 · C 3·4·7·8·9·10·11·12·4, C 1열 W1~W3은 1~3번)',
  the_zoom: '더 줌 아트센터 공식 좌석배치도 (A~E열 — A 1~14 · B·C·D 1~16 · E 1~18, A열 오른쪽 번호 없는 ♿ 1자리 제외)',
  linkdream1: '링크아트센터드림 드림1관 공식 좌석배치도 (1층 A~N열 · 2층 B~G열 — A~C 1~4|5~16|17~20 · D 1~4|5~15|16~19 · E 1~3 휠체어 · F 1~12|13~16 · G~I 1|2~13|14~17 · J~M 1~4|5~16|17~20 · N 1~19 / 2층 B 1~5|6~14|15~18 · C~F 1~4|5~13|14~17 · G 1~5|6~14|15~17)',
  artmac_mapo: '마포아트센터 아트홀 맥 공식 좌석배치도 (1층 OP석 1~3열 19·21·21 · A·C 7·7·7·7·8·8·8·9·9·9·10·10·10·10·-·-·11·9·5 · B 11·11·12·12·13·13·14·14·15·16·16·17·17·18·14·14·14·14·1~3·12~14 / 2층 D·F 10·11·11·12·12·12·12·10·6·7 · E 17·17·18·18·19·19·20·20·13·15 — 번호 없는 ♿ 12자리 제외)',
  myeongbo_wild: '명보아트홀 와일드와일드 전용관 공식 좌석배치도 (1~18열 — 1열 1~6|7~12 · 2열 1~7|8~14 · 3·4열 1~6|7~12 · 5~15열 1~20(짝수 열 1~21) · 16열 1~4|5~15|16~19 · 17·18열 1~4|5~8)',
  bricks_theater: '브릭스씨어터 공식 좌석배치도 (A~K열 — A 1~10|11~20 · B·C 1~9|10~18 · D~G 1~10|11~20 · H 1~9|10~19 · I 1~8|9~16 · J 1~9|10~18 · K 1~13)',
  bluesquare_woori: '블루스퀘어 우리은행홀 공식 좌석배치도 (빌리 엘리어트 도면 — 1층 1~22열 A·B·C구역 + 23열 B 16~32 · W 휠체어 2~17 · 2층 1~10열 · 3층 1~6열, 번호는 층 왼쪽부터 연속 — 32·33번 없음 · 도면 오식 1층 B 4열·6열 끝 31·31/31·21 은 32로 바로잡음)',
  maryhall_big: '서강대 메리홀 대극장 공식 좌석배치도 (1층 A~J열 1~4|5~14|15~18 · 2층 K~S열 — S 1~10 · R 1~10|11~15|16~18 · Q·P 1~10|11~26 · O~K 1~9|10~24 · 1st BALCONY L·R 각 1~15 · 2nd BALCONY L·R 각 1~9)',
  seongsu_arthall: '성수아트홀 공식 좌석배치도 (1층 가 A 1~3 · B~J 1~6 · K·L 1~5 / 나 A~J 1~11 / 다 A 4번 · B~J 1~6 · K·L 2~6 · 2층 가 1~7(A~D)·1~4(E) / 나 1~10(A~D) / 다 A 1~5 · B~D 1~7 · E 4~7 — 번호 없는 ♿ 4자리 제외)',
  sewoo_1: '세우아트센터 1관 공식 좌석배치도 (A~L열 VIP석 A·B·C 1~8|9~17 · D~L 1~7|8~14 / M~P열 R석 M·N 1~7|8~15 · O·P 1~6|7~12)',
  sejong_m: '세종문화회관 세종M씨어터 공식 좌석배치도 (오이디푸스 도면 — 1층 1~13열 1~4|5~21|22~25 등 + L·R열 1~15 · 2층 1~11열 1~21·1~25·1~29×7·1~23·1~12)',
  sejong_big: '세종문화회관 세종대극장 공식 좌석배치도 (베토벤 도면 — 층별 블록 A~E/G/H 번호제: 1층 A 198·B 219·C 192·D 221·E 200 / 2층 A·G 88·B·F 144·C·E 154·D 192 / 3층 A·H 119·B·G 136·C·F 96·D·E 163 — 합계 3,022석)',
  star_stage: '스타스테이지 공식 좌석배치도 (A~F열 좌|가운데|우 1~3|4~17|18~20 등 · G~L열 12·11·10·11·10·11)',
  studio_blue: '스튜디오 블루 공식 좌석배치도 (저니스 엔드 도면 — 가열·나열 1~11열: 1열 S01~S07·S08~S14, 2~11열은 1~7·11~17 … 91~97(10·11열 나열은 5석))',
  yes24_artwon3: '예스24아트원 3관 공식 좌석배치도 (오픈 더 도어 도면 — A~J열 오른쪽부터 18~1·17~1·18~1·17~1·18~1·17~1·18~1·17~1·13~1·12~1)',
  coex_artium: '코엑스아티움 공식 좌석배치도 (렌트 도면 — 1층 OP 1~28·1~29 · A 1~21열 1~8(7·8·16·17열 2~8)·22열 D1~D4 · B 1~23열 16·15 교대→1~16→1~17 · C 1~21열(7·8열 1~7)·22열 D5~D8 / 2층 A·C 1~8(7열 +D9·D10) · B 1~16·1~17·14·16)',
  q_theater: '큐씨어터 공식 좌석배치도 (설강화 도면 — 1층 A~K열 오른쪽부터 18~13|12~1 등 + 무대 옆 2~1·3~1 · 2층 A열 1~10 · B열 10~1·20~11 · C열 1~9|11~19)',
  ckl_stage: '한국콘텐츠진흥원 CKL스테이지 공식 좌석배치도 (1~10열 각 1~19 — 1~5|6~14|15~19, 1열 2~5·15~18은 휠체어 표시)',
  hanye_theater: '한예극장 공식 좌석배치도 (어림없는 청춘 도면 — 1층 특C~E열 1~6|7~12 · A~G열 1~10 / 2층 H~J열 1~5|6~10 · K열 1~10)',
  haneul: '국립극장 하늘극장 공식 좌석배치도 (A~G구역 7블록 반원 — A·B·C·G 10열 · D·E·F 9열, 각 열 1번부터 · 620석, 공식 621석+휠체어 6석)',
  kepco: '한전아트센터 〈로미오와 줄리엣〉 공식 좌석배치도 (1층 A~R열 5블록 · 좌우 J·K박스 1~8 · 2층 A~I열 4~6블록 · 986석)',
  yeonwoo: '연우소극장 〈우주보다 멀고 빛보다 가까운〉 공식 좌석배치도 (A블록 1~5열 무대 앞 · B블록 1~11열 무대 왼쪽 옆, ㄱ자 공식 격자 grid · 82석)',
  charlotte: '샤롯데씨어터 〈몽유도원〉 등급별 공식 좌석배치도 (1층 A·B·C 1~20열 · 2층 A·B·C 1~12열 격자 칸 수 판독 — 1,224석)',
  lotte_concert: '롯데콘서트홀 〈라라라 송년음악회〉 등급별 공식 좌석배치도 (빈야드 — 1층 A~E·L·R·LP·RP·P · 2층 A~E·L·R, 구역별 공식 좌석 수 기준 2,036석 · 공식 격자 grid)',
  olympic_arena: '올림픽공원 티켓링크 라이브 아레나(핸드볼경기장) 〈XIA Musical Concert with Orchestra Vol.9〉 좌석배치도 (FLOOR A·B·C · 1층 1~15구역 · 2층 30~43구역·F1~F3 — 시설 공식 5,003석 기준 구역 배분 · 공식 격자 grid)',

};

function seatCountOf(floors) {
  let total = 0;
  for (const floor of floors) {
    for (const row of floor.rows) {
      if (row.gapRow) continue;
      for (const cell of row.cells) if (cell && cell.num != null) total += 1;
    }
  }
  return total;
}

function buildVenues() {
  const venues = [];
  for (const id of LAYOUT_ORDER) {
    const layout = LAYOUTS[id];
    if (!layout) continue;
    const floors = layout.floors.map((floor) => ({
      label: floor.label,
      rows: floor.rows.map((row) => (row.gapRow
        ? { gapRow: true, cells: [] }
        : {
          label: row.label,
          /* v3 · 33차 — 격자 배치도에서 화면에 보일 열 이름을 따로 지정(빈 문자열이면 숨김) */
          ...(row.labelText != null ? { labelText: row.labelText } : {}),
          /* v3 · 19차 — 공식 격자 좌표(grid) 배치도는 열마다 시작 좌표·걸음·회전을 함께 싣는다 */
          ...(row.x != null ? { x: row.x, y: row.y, dx: row.dx == null ? 1 : row.dx, dy: row.dy == null ? 0 : row.dy } : {}),
          ...(row.rot ? { rot: row.rot } : {}),
          ...(row.w != null ? { w: row.w, h: row.h } : {}),
          cells: row.cells.map((cell) => {
            if (cell == null) return { gap: 1 };
            if (cell.gap != null) return cell.aisle ? { gap: cell.gap, aisle: true } : { gap: cell.gap };
            /* v4 · 23차 — 공식 도면의 판매보류석(hold)도 그대로 싣는다 */
            return { num: cell.num, ...(cell.zone ? { zone: cell.zone } : {}), ...(cell.hold ? { hold: true } : {}) };
          }),
        })),
    }));
    venues.push({
      id: layout.id,
      name: layout.name,
      aliases: Array.isArray(layout.aliases) ? layout.aliases.slice() : [],
      matchRule: layout.matchRule || null,
      match: layout.match ? layout.match.source : '',
      zoneNames: !!layout.zoneNames,
      keyFmt: layout.keyFmt || '{row}-{num}',
      ...(layout.floorMap ? { floorMap: layout.floorMap } : {}),
      /* 112차 — 3면 반원 등 곡선 배치(curve)는 있는 극장만 그대로 내보낸다 */
      ...(layout.curve ? { curve: layout.curve } : {}),
      /* v3 · 19차 — 공식 격자(직교·사선) 좌석표(grid)도 있는 극장만 그대로 내보낸다 */
      ...(layout.grid ? { grid: layout.grid } : {}),
      seatCount: seatCountOf(floors),
      note: NOTES[layout.id] || '',
      floors,
    });
  }
  return {
    schemaVersion: 1,
    app: 'yeonmyu-board-v2',
    kind: 'venue-catalog',
    generatedAt: new Date().toISOString(),
    sourceNote: '공연장의 공식 좌석배치도만 담았습니다. 좌석 수·구역·열 나눔은 극장 공식 좌석배치도를 그대로 옮겼고, 개인 예매·좌석·금액 정보는 없습니다.',
    builtBy: 'scripts/build-venues.mjs (js/seatmap.js 의 배치도에서 그대로 뽑음)',
    venues,
  };
}

/* 좌석 칸(`cells`) 배열은 한 줄로 적는다 — 읽기 좋으면서 파일이 가볍다
   (2칸 들여쓰기로 두면 350KB, 한 줄로 두면 60KB 안쪽). */
function compactCells(json) {
  return json.replace(/"cells": \[[^[\]]*\]/g, (match) => {
    const inner = match.slice('"cells": '.length);
    let arr = null;
    try { arr = JSON.parse(inner); } catch (_) { return match; }
    return `"cells": ${JSON.stringify(arr)}`;
  });
}

const contentOf = (data) => {
  const { generatedAt, ...rest } = data;
  return compactCells(JSON.stringify(rest, null, 2));
};

const serialize = (data) => `${compactCells(JSON.stringify(data, null, 2))}\n`;

function main() {
  const next = buildVenues();
  const raw = fs.existsSync(OUT_PATH) ? fs.readFileSync(OUT_PATH, 'utf8') : '';
  const previous = raw ? JSON.parse(raw) : null;
  /* 내용이 같은지(--check 판정)와 파일 글자가 같은지(다시 쓸지)를 따로 본다 —
     들여쓰기만 달라진 파일도 한 줄짜리 칸으로 다시 쓴다. */
  const sameContent = previous && contentOf(previous) === contentOf(next);
  /* 배치도가 그대로면 만든 시각도 그대로 둔다 — 매번 빈 커밋이 생기지 않게 */
  if (sameContent && previous.generatedAt) next.generatedAt = previous.generatedAt;
  const sameBytes = raw === serialize(next);

  const summary = next.venues
    .map((v) => `  · ${v.id}: ${v.name} — ${v.floors.length}개 층 · ${v.seatCount}석`)
    .join('\n');
  console.log(`극장 좌석배치도 ${next.venues.length}곳\n${summary}`);

  if (CHECK_ONLY) {
    if (!previous) {
      console.error(`\n${path.relative(ROOT, OUT_PATH)} 가 없습니다 — node scripts/build-venues.mjs 로 만드세요.`);
      process.exit(1);
    }
    if (!sameContent) {
      console.error('\n파일이 js/seatmap.js 의 배치도와 다릅니다 — node scripts/build-venues.mjs 로 다시 만드세요.');
      process.exit(1);
    }
    console.log('\n확인 통과 — catalog/venues.json 이 코드의 배치도와 같습니다.');
    return;
  }

  if (sameBytes) {
    console.log('\n변경 없음 — 파일을 건드리지 않았습니다.');
    return;
  }
  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, serialize(next), 'utf8');
  console.log(`\n저장 — ${path.relative(ROOT, OUT_PATH)}`);
}

main();
