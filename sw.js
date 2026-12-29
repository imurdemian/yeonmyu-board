/* =========================================================================
   연뮤 정산판 v4 — Service Worker (앱 셸 오프라인 캐시)
   정적 파일만 캐시한다. OCR 같은 외부 API 요청은 건드리지 않는다.

   v4 · 10차 수정 — 🔭 시야 후기 정규 카탈로그 ID 통일 + 🔄 새로고침 버전 확인 버그 수정: ① 시야 후기 조회·저장·수정·삭제를 언제나 정규 `show_cat_*` ID 로 — `sightCanonicalShowId(showOrId)`(카탈로그에 합쳐진 `catalogSlug` · `catalogId` · `kopisId` · 정규화 제목+공연장·기간 겹침 · 2026·2027 동명 시즌은 기간·공연장으로 구분, 구분 안 되면 원래 ID 유지) · `GET /sight/summary`·`reviews`·캐시 키 · `POST/PUT /sight/reviews`(단독 등록·수정 포함) · 추천·검색 목록 로컬/카탈로그 중복 정리 · `js/catalog.js` `catalogToShow`·`mergeShow` 에 `kopisId` 보존 ② `🔄` 새로고침 버전 확인 정규식 `/ymv3-v(\d+)/` → `/ymv(\d+)-v(\d+)/`(v3·v4 모두 인식 · `ymv4-v9` < `ymv4-v10` 비교) · sw ymv4-v10
   v4 · 9차 수정 — 🎨 v4 · 9차 수정(도장판 설명글·좌석표 배우 이름·시야 후기 안내·상단 문구): ① 상단 기본 문구 `예매부터 관람 기록까지` → `예매정보부터 관람 기록까지`(index.html `#brandSub` · js/app.js `updateBrandSub`) ② 도장판 만들기 하단 설명글을 연한 카드 + `💡 혜택 구간 입력 팁` 불릿 3줄로(js/app.js · css/app.css `.ms-guide-card`) ③ 좌석표 정산 이미지 배우 이름 — 왼쪽 스크림·90도 회전 텍스트 제거 → 사진 아래 가로 이름 바(js/settle-png.js `drawPhotoCard` · 관람 횟수는 바 위 오른쪽) ④ 시야 후기 0건 안내에 `관극 기록에 적은 후기는 🔭 시야 후기 공유를 켜고 저장해야 여기에 보여요.` 1줄 추가(js/app.js `renderSightMap`·후기 게시판) · worker `PUT /sight/reviews/:id` 에서 본문 `showId` 있으면 `show_id`·`show_title`·`venue_id` 함께 갱신(editKey 검증 후 · 별도 배포 필요) · sw ymv4-v9
   v4 · 8차 수정 — ✏️ guide.html 히어로 제목·문구 점검: guide.html 히어로 제목 `공연 예매부터` → `예매정보부터`(예매 대행이 아니라 예매정보를 보여 주는 앱임을 제목에서 바로 드러냄 · 뒤 문구 `관극 기록·정산까지 한곳에서` 유지) · 문구 점검에서 `예매`가 예매 서비스로 오해될 수 있던 index.html·manifest.webmanifest 메타 설명 `뮤지컬·연극 예매와 관람 기록` → `뮤지컬·연극 예매정보와 관람 기록` · `티켓팅 스케줄`·`예매처`·`실예매`·`예매내역서` 등 정보 제공·기록 의미가 명확한 표현 유지 · guide.html 푸터 · index.html 푸터 `v4 · 8차 수정` · `?v=ymv4-v8` 2곳 · sw ymv4-v8
   v4 · 7차 수정 — 📘 이미지 개편 3단계(guide.html 단계별 사진 가이드 + 필수 고지 문구): ① 필수 고지 문구 원문 그대로 안내 박스 `사진은 각 권리자의 소중한 저작물이라, 사용자 개인에게 책임이 따릅니다. 다른 곳에 공유하지 않고 개인적인 용도로만 사용해 주세요.` — 새 사진·이미지 섹션 상단 + rightsNotice ② 새 섹션 `🖼️ 사진·이미지, 이렇게 넣고 봐요` — ① 배우 사진 내 기기에 직접 넣기(BYO: 출연진 `📷 배우 사진` → 공식 X·홈페이지 링크 → `📷 등록`·`🔄 변경`·`🗑️ 삭제` · 기기 IndexedDB 전용 · JSON 백업 제외 · 다른 기기 자동 동기화 없음 · 256px WebP 자동 축소) ② 좌석배치도·재관람 혜택 공지·프로그램 목차 `원본 좌석배치도 보기 ↗`·`원문 보기 ↗` 공식 원문 링크 ③ 개인 이미지 팩(선택 기능·보유자용: ⚙️ 설정 → 내 기기 이미지 팩 → `이미지 팩 불러오기 (ZIP)`·`이미지 팩 삭제` · 일반 사용자 공식 배포 아님) ③ 가이드 스크린샷 7장 신규 + 1장 재캡처 — assets/guide/guide-byo-cast·guide-byo-after·guide-byo-sheet·guide-seatmap-link·guide-programs-link·guide-revisit-link·guide-pack-settings.webp(7장 169.8KB) · guide-stats-actor.webp 재캡처(600×770 26.5KB — 기존 배우 실사 사진 → 팩 미적용 이름 첫 글자 아바타 · 범례 문구 갱신) · 폭 600px WebP · 실사 배우 사진·공식 포스터·공식 좌석배치도 0 ④ 퀵내비 `🖼️ 사진·이미지` · FAQ 1문항 · JSON 백업 안내 보강 · guide.html 푸터 v4 · 7차 수정 · sw ymv4-v7
   v4 · 6차 수정 — 🎭 2026-12-29 13시 공계 정기 확인: 신규 이벤트 6건·갱신 2건 — 〈돌아온다〉 막걸리 증정 이벤트 1/2~1/3 각 공연 종료 후 전원(미성년자 제외)·신분증 확인(ev-dol-makgeolli-0102) · 〈수레바퀴 아래서〉 커튼콜 데이 12/29~12/31 20:00·1/1 18:00 4회차(ev-swl-curtainday 갱신 · session evening · times 18:00/20:00) · 〈수레바퀴 아래서〉 막공 무대 인사 1/1 14:00(ev-swl-finalgreet-0101 matinee) · 1/2~1/3 14:00/18:00(ev-swl-finalgreet-0102) 5회차 캐스팅 판독 · 〈렛미플라이〉 Good-bye 타임세일 R석 40%·S석 50%·판매 12/28~12/31·적용 12/29~1/3(ev-lmf-goodbyesale) · 〈설강화〉 연장 이벤트 캘린더 — 하이터치회 1/4·1/6~1/8 20:00(ev-sgh-hightouch) · 막공 무대 인사 1/9~1/10(ev-sgh-finalgreet) · 〈리플리〉 커튼콜 위크 상세 12/29~1/3(ev-rep-curtainweek 갱신) · 메인 하단 footer 줄바꿈 정리(.footer word-break keep-all · footer-src/footer-rights <br>) · sw ymv4-v6
   v4 · 5차 수정 — ⭐ 공연정보 목록(.sl-row) 즐겨찾기 별 위치 수정: 검색 목록·즐겨찾기 목록의 별(☆/★)이 제목과 연도 배지 사이(`공연명 ☆ (연도)`)에 끼어 있던 것을 배지 뒤(`공연명 (연도) [시즌] ☆`)로 옮김(js/app.js renderShowListInto rowHTML — badges 를 sl-title-name 뒤·star 앞으로, 전 작품 공통) · 타 화면(일정 요약 카드 .rc-fav · 관극 카드 .df-fav · 공연 상세 .sp-fav)은 이미 제목·연도 뒤 별 위치 확인 · sw ymv4-v5
   v4 · 4차 수정 — 🎨 초연·앵콜 분리 + 이미지 개편 2단계(assets/actors 제거 · BYO · ZIP 팩 불러오기): ① js/catalog.js consolidateShows·mergeCatalog·sameShow — 서로 다른 catalogSlug(2026·2027 〈오셀로와 이아고〉) 동명 작품 병합 버그 수정(같은 slug 중복·미연결 사용자 작품만 병합 → 2,436편 전수 consolidateRemoved 0 · 2026 27건 + 2027 2건 모두 노출) ② assets/actors 8,000 webp + faces.json 삭제(.gitkeep) · shows.json actorPhotos `./assets/actors/…` → packKey `assets/actors/…`(7,149개) · 기본 포스터 3편 posterKey · validate-rights-sources.py 5개 폴더 전부 차단 + actorPhotos 로컬 경로 오류 ③ js/pack.js 신규 — 외부 라이브러리 0 ZIP 파서(Blob.slice + DecompressionStream deflate-raw · STORED) · IndexedDB personalAssets(9,288장) · 시작 시 키 목록만·화면에 보일 때 한 장씩 지연 로딩(objectURL LRU 150) · 설정 → 내 기기 이미지 팩[불러오기(ZIP)·진행률·삭제] ④ BYO 개별 배우 사진 등록·변경·삭제 — IndexedDB byoPhotos · 긴 변 256px WebP/JPEG · 출연진 영역 `📷 배우 사진` 시트 + 공식 X·홈페이지 링크 안내 ⑤ packKey 자동 복원 — 배우 칩·좌석배치도·재관람 공지·프로그램 목차·기본 포스터(없으면 기본 칩·원문 링크) ⑥ 실제 yeonmyu-personal-pack.zip(162.5MiB) 브라우저 불러오기 검증 10.0초 · 9,288장 저장 · 재방문 부팅 0.22초 · 화면 표시분만 로드 ⑦ 로컬 390×844 콘솔 오류 0·깨진 이미지 0·가로 넘침 0 · sw ymv4-v4
   v4 · 3차 수정 — 🖼️ 이미지 개편 1단계(저장소 이미지 → 원문 링크·개인 팩 키): ① 삭제 전 개인 이미지 백업 팩(yeonmyu-personal-pack.zip · 5개 폴더 9,288파일 · manifest.json) 생성·검증(unzip CRC·파일 수 100% 일치) ② 좌석배치도 280장(catalog/seatmaps/) 삭제 — seatMapImages `src`→`packKey`(개인 팩 키) · `원본 좌석배치도 보기 ↗` 링크 버튼(openOfficialSeatMapModal·탭 전환·시야 탭·✏️ 시트) ③ 포스터 428장(catalog/posters/) 삭제 — KOPIS 원격 URL 425편 전환(sync-kopis 백필) · 포스터 없는 3편(청산고 가을수련회·마하고니_REPEAT·밤에 먹는 무화과) 기본 그래픽 카드(posterUrl '') · 기기 저장본의 옛 로컬 posterUrl 도 mergeShow 에서 정리 ④ 재관람 공지 이미지 577장(assets/revisit/ · 580참조) 삭제 — `packKey`만 남기고 텍스트 카드 + `원문 보기 ↗` ⑤ 프로그램 목차 2장(catalog/programs/) 삭제 — 원문 링크 카드 ⑥ validate-rights-sources.py: 4개 폴더 신규 이미지 파일·로컬 경로 참조 0 검사(assets/actors 는 v4 · 4차) ⑦ 로컬 390×844 콘솔 오류 0·깨진 이미지 0·가로 넘침 0 · sw ymv4-v3
   v4 · 2차 수정 — 🔗 출처 정비 2단계(2-B 18건 · 2-C 380건, 해나님 확정 1번안): ① 2-B 비공식·제3자 URL 18건 중 공식 출처 확인 9건 교체(9건은 참고 출처 유지) — musical-moa 5건/4편 → 공식 X 캐스팅 스케줄 3건(나르치스와 골드문트·마하고니 officialLinks+schedule·시카고) · 티켓링크 상품 1건(얼음나무 숲) · 네이버 공식 블로그 4건 → 제작사 공식 홈페이지(행오버 ninejin.com/hangover-schedule · 뷰티풀라이프 ziancompany.com · 내일은 내일에게 parangart.com · 라라라 송년음악회 librarycompany.co.kr) ② 2-C 공연중·예정작 2편(〈신과 함께: 저승편〉 PF290251 · 〈The Mission: K〉 PF282714) schedule.sourceUrl public.ai.kr → KOPIS 공식 상세 URL · 종연작 378편 유지 ③ 화면 `참고 출처` 구분 표기 — js/app.js REF_SOURCE_HOSTS 판별로 회차·캐스팅 schedule.sourceUrl(공연정보 하단)·officialLinks(히든퍼즐 블로그·수유리 카페)·이벤트 링크(오셀로와 이아고·미세스 마캠·나빌레라)에 참고 출처 문구·배지 · css/app.css .sp-link-ref·.sp-ref-badge·.sp-ev-link.is-ref ④ 제3자 도메인 398→387건(2-C 공연중·예정 잔여 0 · 2-B 공식 블로그·카페 2건만 잔여) · scripts/third-party-baseline.json 갱신(394→384 URL) · validate-check-30/37/45/46·validate-rights-sources 문제 0·경고 0 · notice-index 재생성 · catalog/shows.json·scripts/third-party-baseline.json·scripts/apply-v4-2.py·js/app.js·css/app.css·index.html·guide.html·sw.js 수정 · sw ymv4-v2
   v4 · 1차 수정 — 🎭 2027 신작 2편 사전 등록: ① 〈마하고니_REPEAT〉(뮤지컬 · 2027.02.02~04.18 · 두산아트센터 연강홀 · 공식 X @m_mahagonny 2026-12-28 16:00 공개 · 포스터 · 캐스팅·러닝타임·관람등급·티켓오픈은 공식 미공개) ② 〈밤에 먹는 무화과〉(연극 · 2027.02.02~02.28 · 국립정동극장 · 국립정동극장 공지 12203 12/24 · 공연정보 12202 · 공식 X @jd_theater 2026-12-28 14:00 포스터 · 25회차 캐스팅 스케줄 · castRoles 9역 · 러닝타임 100분 · 7세 이상 · 전석 50,000원 · 티켓오픈 12/30 14:00 국립정동극장(정동메이트 선예매)·15:00 NOL → ev-nfig-open1) · 이벤트 5,168→5,169 · 회차 22,482→22,507 · validate-check-30/37/45/46·validate-rights-sources 문제 0·경고 0 · notice-index 재생성 · catalog/shows.json·catalog/notice-index.json·catalog/posters/mahagoni-repeat.jpg·catalog/posters/night-fig.jpg·index.html·guide.html·sw.js·scripts/apply-v4-1.py 수정 · sw ymv4-v1
   v3 · 100차 — 🧰 방어 코드·guide 문구·4편 종연일 정리: ① js/app.js showCastNames(show) 첫 줄 `if (!show) return [];` null 방어(JSON 백업 shows 누락·null 시 TypeError 방지) ② guide.html `가상` 10곳 문맥 정리 — 자체 제작 그래픽 포스터·예시 데이터(태하·예하)·예시 공연 '달빛 편지'·예시 극장 → guide.html `가상` 0건 ③ 4편 예매처 판매 기간 확인(2026-12-29 · NOL 일정 API·티켓링크 datesByUtc·네이버 예약) — 〈김종욱 찾기〉 2027-01-31(1월 104회차 판매 · 티켓링크 113회차) · 〈내가 하면 로맨스〉 NOL 오픈런(1월 29회차 · 1/31까지 판매 · 2월 회차 미등록) · 〈너의 목소리가 들려〉 NOL 오픈런(1월 53회차) · 〈남사친 여사친〉 NOL 오픈런(1월 9회차 12/29 09:00 판매 오픈 · 1월 출연 스케줄 미게시 → periodEnd 2027-01-31·performances 12/31까지 유지) → catalog/shows.json 변경 0 ④ 버전 v3 · 100차 · ?v=ymv3-v100 · js/app.js·guide.html·index.html·sw.js 수정 · sw ymv3-v100
   v3 · 99차 — 🎭 2026-12-29 10시 공계 정기 확인: 신규 이벤트 3건·갱신 1건 — 〈미드나잇: 액터뮤지션 THE FINAL〉 굿바이 타임세일 전석 30,000원 · 판매 12/29 10:00~12/30 23:59 · 적용 12/29~1/3(ev-mn-goodbyesale) · 〈FATED〉 신년 타임 세일 전석 50% · 12/29 10:00~23:59 · 적용 12/29~1/10(ev-fat-nysale) · 〈돌아온다〉 연말 특별 할인 전석 50% · 판매 12/29 10:00~12/31 18:00 · 적용 12/29~12/31(ev-dol-yearendsale) · 〈얼음나무 숲〉 3차 티켓 오픈 재공지 갱신 — 전관 2/10 20:00·2/11 20:00 별도 오픈 · 무통장 입금 제한 12/29 11:00~12/31 23:59(ev-ice-open3 desc·url) · IG 순환 offset 25→50(신규 0) · 이벤트 5,165→5,168 · 회차 22,482 유지 · validate-check-30/37/45/46·validate-rights-sources 문제 0·경고 0 · notice-index 재생성(주소 9,107) · catalog/shows.json·catalog/notice-index.json·index.html·guide.html·sw.js·scripts/apply-v3-99.py 수정 · sw ymv3-v99
   v3 · 98차 — 🎭 2026-12-29 04시 보충 확인(2026-12-28 19시 미확인 18계정 + 23시 미실행분 · 57계정 전원 확인): 신규 이벤트 5건·갱신 2건 — 〈앨런 튜링〉 주민진 앨런 데뷔 20주년 기념 타임세일 12/29 00:00~23:59 · 전석 45% · 적용 12/29~1/24(그래이공 제외)(ev-al-minjin20) · 〈피장파장의 오류〉 3차 티켓오픈 EVENT CALENDAR — 2차 스페셜 커튼콜 위크 1/19~1/24(ev-pp-curtain2-0119) · 페어 폴라로이드 증정 위크 1/26~1/31(ev-pp-pairpolaroid · claimable true) · 개인 포토카드 증정 데이 2/2 20:00·2/3 16:00·2/6(ev-pp-postcardday · claimable true) · 사인회 데이 2/3~2/5 20:00(ev-pp-signing) + ev-pp-open3 desc·schedule.note · 〈설강화〉 굿바이 포토카드 12/28 공연 종료 후 티켓부스 증정 변경(ev-sgh-goodbye-card 갱신) · 이벤트 5,160→5,165 · 회차 22,397 유지 · validate-check-30/37/45/46·validate-rights-sources 문제 0·경고 0 · notice-index 재생성(주소 9,090) · catalog/shows.json·catalog/notice-index.json·index.html·guide.html·sw.js·scripts/apply-v3-98.py 수정 · sw ymv3-v98
   v3 · 97차 — 🔒 출처·권리 재발 방지 + 2-A: ① catalog/shows.json 이벤트 sourceUrl 누락 424건(80편) 일괄 보강 — 모두 공식 url(x.com 354·놀 24 등) → sourceUrl=url (기존 sourceUrl 4,736건 불변 · 이벤트 5,160건 유지 · 추가 424줄/삭제 0줄) ② catalog/takedown-blocklist.json 신규(작품 ID·이미지 경로·URL 차단 목록 v1) ③ scripts/validate-rights-sources.py 신규 — 이벤트 url·sourceUrl 누락 · 차단목록 재유입은 오류(exit 1), 제3자 도메인 URL 398건 요약 + scripts/third-party-baseline.json 대비 신규 유입은 경고(exit 0) ④ 버전 v3 · 97차 · ?v=ymv3-v97 · index.html·guide.html·sw.js·catalog/shows.json·catalog/takedown-blocklist.json·scripts/validate-rights-sources.py·scripts/third-party-baseline.json 수정 · sw ymv3-v97
   v3 · 96차 — 📜 출처·권리·게시중단 안내 문구 보강: ① index.html 푸터 — 출처 줄 `공연정보 자료 제공: KOPIS 공연예술통합전산망 · 각 예매처 및 제작사 공개 자료·일부 참고 출처 포함`(KOPIS 링크 유지) · 권리 줄 `포스터·좌석배치도·배우 프로필 등 이미지의 권리는 각 권리자에게 있으며, 요청 시 즉시 수정·삭제합니다.` · 안내 링크 `출처·권리·게시중단 안내(@yeonmyu_board DM / 요청함) ↗` → guide.html#rightsNotice · 비영리 문구 유지 ② guide.html `공지 · 문의 · 권리 안내` 박스 id=rightsNotice(scroll-margin-top 68px) + rights-note 2줄(KOPIS 기본·공식 예매처/제작사·공연장 공식 계정·공개 참고 자료 / 포스터·재관람 공지·좌석배치도·배우 프로필 사진 권리·요청 시 즉시 수정·게시중단) ③ 버전 v3 · 96차 · ?v=ymv3-v96 · css/app.css 푸터 3줄 스타일 · css/app.css·index.html·guide.html·sw.js 수정 · sw ymv3-v96
   v3 · 95차 — 🎭 2026-12-28 19시 공계 정기 확인(부분 스캔 — xsearch 크레딧 소진): 신규 이벤트 1건·갱신 2건·회차 +29 — 〈하트셉수트〉 스페셜 데이 티켓오픈 12/31 14:00 · 1/14~1/15 20:00(ev-hs-specialday-open) + 스페셜 데이 갱신(전석 30% 특가·응원봉+실루엣 포토카드 세트 증정·포토타임&Q&A·럭키드로우 · 1/14 아문 「태양을 지키는 달」·1/15 하트셉수트 「달을 지키는 태양」 캐스팅 채움 → claimable true) · 〈언더 문보우〉 3RD CASTING SCHEDULE 1/19~2/9 29회차 추가(49→78 · 1/30~1/31 4회차 전관 note)·ev-um-open3 scheduleUrl · 이벤트 5,159→5,160 · 회차 22,368→22,397 · validate-check-30/37/45/46 문제 0·경고 0 · notice-index 재생성(주소 9,088) · catalog/shows.json·catalog/notice-index.json·index.html·guide.html·sw.js·scripts/apply-v3-95.py 수정 · sw ymv3-v95
   v3 · 94차 — 🎁 도장판 혜택 표시 일치·유효기간 없음: ① 관극 카드 혜택에 `이 관극일 달성`(파란 칩) vs 교환 도장·다른 회차 누적 달성(금색 칩 `교환 도장 12/27 N` + 안내줄) 구분 표시, 도달한 혜택 전부 표시(도장판 탭과 같은 3/3 완료) ② 매수별·구간 기본 유효기간 `[없음]`(noExpiry) 토글 — 혜택 사용 기록 모달·관극 카드 인라인 편집기·도장판 만들기/수정 폼 ③ 복합 혜택 분리 시 할인권이 아닌 구간(OST·실물 굿즈 등)에 유효기간 미상속 ④ 지난 유효기간은 회색 `~MM/DD 만료`(D+n 경고 없음)·보유 유효기간 없음은 `● 보유 유효기간 없음` · js/app.js·css/app.css·index.html·sw.js 수정 · sw ymv3-v94
   v3 · 93차 — 🎟️ 티켓팅 스케줄러에 전관·리딩공 오픈 포함: ① 오픈 후보를 제목뿐 아니라 timeText 까지 검사 — 강한 오픈 표현(티켓오픈·티켓 오픈·ticket open·콘서트 티켓오픈·선예매·사전인증·일반예매·예매오픈·추가좌석·추가 회차 오픈·판매보류석 추가 오픈·비지정석 오픈·A석 추가 오픈) + 행사 표현(전관·그래이공·피처링·슈가데이·타티네쇼·시야제한석·리딩·낭독·쇼케이스). 행사 표현만 있는 이벤트는 timeText 에 실제 오픈/판매 일시가 있을 때만 인정 → 응모·현장판매·공연일만 있는 이벤트 제외(〈앨런 튜링〉 그래이공 DAY 전관, X-PASS 전관 이벤트 등) ② 제외 표현에 조기예매·쿠폰·응모·TIME SALE 추가, `리뷰` → `(?<!프)리뷰` 로 `프리뷰 티켓오픈` 오탐 제거(〈빌리 엘리어트〉·〈캐빈〉·〈튜링머신〉·〈푸른 꽃〉·〈죽음에 관하여〉 등 프리뷰 오픈 +13건) ③ timeText 구간 파싱 보강 — 공연·회차·콘서트·적용·대상·현장판매·응모·단독회차·전 회차 구간과 괄호 안 회차/공연, 키워드 뒤가 아닌 날짜는 오픈일에서 제외(〈풍월주〉 피처링_트랙 62 전관데이 → 12/28 14:00만 · 〈앨런 튜링〉 시야제한석 운영·판매 → 12/28 11:00만 · 〈하트비트〉 콘서트 티켓오픈 1/5·1/6 공연일 오탐 제거) · 전관·그래이공·시야제한석 오픈 제목에 할인율이 함께 있어도 timeText 에 오픈 일시가 있으면 포함(〈앨런 튜링〉 그래이공 시야제한석 티켓오픈 — 50%) ④ 라운드 배지에 전관(전관·피처링·그래이공·슈가데이·타티네쇼)·시야제한석·리딩·낭독·쇼케이스 추가 · 같은 작품·날짜에 시각이 다르면 카드 분리(키에 시각 포함 — 〈앨런 튜링〉 12/28 11:00 시야제한석 · 16:00 그래이공) · 12/28 14일 목록 22건(새로 〈풍월주〉 12/28 14:00 · 〈앨런 튜링〉 12/28 11:00 포함, 오탐 2건 제거) · js/app.js·index.html·guide.html·sw.js 수정 · sw ymv3-v93
   v3 · 92차 — 🎭 2026-12-28 16시 공계 정기 확인: 신규 이벤트 11건·갱신 3건·회차 +70 — 〈식스 더 뮤지컬〉 4차 티켓오픈(오픈 1/4 14:00 · 1/26~2/14 · 예스24·NOL · ev-six-open4) + 싱어롱데이 1/29·1/30·2/6·2/7(ev-six-singalong) + 캐스팅 25회차(49→74) · 〈슛 더 크로우〉 커튼콜 음원 증정 이벤트 12/29~1/3(ev-sc-curtainsong · claimable true) · 〈하트비트: 심폐소생일지〉 콘서트 티켓오픈 12/31 15:00 · 1/5~1/6(ev-hb-concert-open) · 〈언더 문보우〉 EVENT CALENDAR 스페셜 커튼콜 1/4~1/10·하이터치회 1/11~1/17(ev-um-specialcc·ev-um-hightouch) · 〈인트라 무로스〉 폴라로이드 사진 증정 위크 1/5~1/10(ev-intra-polaroid-week · claimable true) · 〈피장파장의 오류〉 3차 티켓오픈 12/30 13:00 · 1/19~2/6(ev-pp-open3 · openUrl·scheduleUrl) + 캐스팅 25회차(42→67) · 〈마하고니〉 마지막 티켓오픈 12/29 15:00 · 1/12~1/24(ev-mah-lastopen) + 싱어롱 올데이 1/20·1/22 16:00(ev-mah-sing3) + 캐스팅 20회차(44→64) · 〈리플리〉 김수호 배우 퇴근길 단체 인사 12/29 20:00(ev-rep-afterwork) · 〈브로큰 넘버스〉 GV·지정 폴라로이드 상세 갱신 · 〈도둑맞은 책〉 쿠폰팩 구성 안내 갱신 · 이벤트 5,148→5,159 · 회차 22,298→22,368 · validate-check-30/37/45/46 문제 0·경고 0 · notice-index 재생성(주소 9,087) · catalog/shows.json·catalog/notice-index.json·index.html·guide.html·sw.js·scripts/apply-v3-92.py 수정 · sw ymv3-v92
   v3 · 91차 — 💮 도장판 연동·복합혜택 분리·🎁 배지: ① 도장판 통째 교환(tradeId) ↔ 받는 쪽 교환 도장 실시간 연동 — 받는 판 칸에 진행 중 금색 점선 `교환중`(!isTradeDone) · 교환 완료 빨간 `교환완`(isTradeDone · 거래 상세 토글 → renderAll 즉시 갱신) · ② 관극 카드에서 통째 교환 완료 도장판 제외(도장판 적립 막대 · 당일 혜택 중복 제거 · 모두 빠지면 `교환 완료된 도장판만 있어요`) + 활성 도장판이 2장↑이면 혜택 칩에 도장판 출처 표시(`도장판 1 · 누적 연동`) · ③ 쉼표로 이어 적은 복합 혜택 분리(`50% 할인권, 미니 실황 OST` → 2개 구간 · 괄호 안 쉼표·수량/안내 조각은 안 나눔 · 기존 IndexedDB 도장판 자동 마이그레이션 — 1매 상태 기록은 나뉜 항목 모두로 이동 · 공지 파서·OCR·폼 저장 공통) + 실물 굿즈 단위 `개`(OST·엽서·포토카드 등 / 할인권·티켓은 `매` 유지) · ④ 재관람 혜택 팝업 배지·제목 ♻️ → 🎁 · ⑤ 한 줄 공지 `공식 X · @yeonmyu_board · 가이드·DM/요청함`(notice-x-guide-v91 · 390/360 말줄임 0) + 공지 상세 모달 링크 2개 `공식 X @yeonmyu_board ↗`·`사용 가이드 보기 ↗`(links[] 선택 필드 · 기존 linkLabel/linkUrl 호환 · flex-wrap · 라이트 7.14/다크 7.19 대비) · catalog/notice.json·js/app.js·css/app.css·index.html·guide.html·sw.js 수정 · sw ymv3-v91
   v3 · 90차 — 🤖 guide.html에 「피클과 함께 쓰는 법」 섹션 추가: 개인 기록은 기기 안에만 저장돼 피클이 앱을 직접 열어 수정할 수 없다는 안내 + 활용 2가지(① 예매내역서 여러 장 한 번에 넣기 — 설정 → 백업 · 복원 → JSON 불러오기 → ➕ 병합 · 덮어쓰기 주의 콜아웃 ② 관극 일정·지출·양도 정리 맡기기 — 설정 → 백업 · 복원 → JSON 내보내기 · OCR 무료 키 포함 주의) + `복사해서 쓰는 요청 문구`·`JSON 백업 최소 양식`(가상 공연 달빛 편지 · validatePayload·병합 통과) details + 복사 버튼(clipboard·fallback) + 목차 「🤖 피클과 함께」 · guide.html 푸터 v3 · 90차 수정 · index.html 푸터 v3 · 90차 수정·?v=ymv3-v90 · sw ymv3-v90
   v3 · 89차 — 📖 OCR 무료 키 안내 모달(`#ocrOverlay`)을 승인된 단계별 예시 미리보기대로 개편: ①~③ `.ocr-step-card` 3단계 — 1단계 발급 페이지 링크(ocr.space/ocrapi/freekey) + 실물 캡처 2장(assets/ocr/step1-email.webp 10KB·step1-subscribe.webp 2.5KB · 620px wide q80 · loading=lazy decoding=async · CORE_ASSETS 미포함으로 초기 시작·검색 영향 0, 첫 요청 때 캐시) + 빨간 강조 박스(EMAIL 입력칸·SUBSCRIBE 버튼) + `① 이메일 입력`/`② 클릭` 배지 + 중간 안내 스트립(First Name·Last Name·사용 목적은 비워 두세요) · 2단계 예시 메일 카드(보낸사람 OCR.Space · Your free OCR API key (예시 메일) · 키 K8XXXXXXXXXXXXX · 복사 칩) · 3단계 2×2 예시 결과(달빛 편지 · 12/29(화) 20:00 · 1층 A열 5번 · 66,000원) · 라이트·다크 모드 대비(4.5:1↑) · 기존 ID·이벤트(#ocrKeyInput·#btnOcrPaste·#ocrStatus·#btnOcrSkip·#btnOcrSave·#btnOcrClose) 100% 유지 · js/app.js(빈 키 오류 안내 자동 스크롤)·css/app.css·index.html·guide.html·sw.js 수정 · sw ymv3-v89
   v3 · 88차 — 🔗 공식 X(@yeonmyu_board) 연결: 메인 한 줄 공지칸 초기 공지를 공식 X 안내로 교체(id notice-x-v88 · 공지·업데이트·권리 고지·게시중단 요청은 공식 X DM 또는 앱 내 업데이트 요청함 · 링크 https://x.com/yeonmyu_board) · guide.html 하단 `공지 · 문의 · 권리 안내`에 공식 X @yeonmyu_board 링크 반영·`준비 중` 문구 제거 · index.html 푸터 v3 · 88차 수정·?v=ymv3-v88 · guide.html 푸터 v3 · 88차 수정 · sw ymv3-v88
   v3 · 87차 — 🎭 2026-12-28 13시 공계 정기 확인: 공식 X 연결 63편(56계정) 2패스 교차 → 신규 이벤트 7건 · 갱신 1건 · 〈풍월주〉 캐스팅 변경 1/12 20:00 진성여왕 이경미→송문선(ev-pw-cast0128 · 회차 캐스트 갱신) · 〈사춘기〉 앵콜 데이 1/5~1/10(ev-sch-encore3) + 멜로디카드 증정 desc 보강(ev-sch-melodycard) · 〈리턴 투 햄릿〉 수다데이 1/20 16:00 장진 연출(ev-ham-talkday · times 16:00) · 〈여신님이 보고 계셔〉 공연 사진 엽서 증정 위크(ev-gd-photo-postcard · claimable true) · 〈설강화〉 럭키드로우 데이 12/30~1/1 14:00 회차(ev-sgh-luckydraw · claimable true) · 〈시카고〉 월요라이브 특가 20%/15%(ev-chi-mondaylive) · 〈앨런 튜링〉 그래이공 시야제한석 티켓오픈 50%(ev-al-gayrestricted) · IG 전용 순환 offset 0~24 25편 신규 0건(offset 25) · index.html 푸터 v3 · 87차 수정·?v=ymv3-v87 · sw ymv3-v87
   v3 · 86차 — 📢 메인 화면 한 줄 공지칸: catalog/notice.json 신설(active: true 1건 · 초기 안내) + 헤더/탭바 아래 메인 콘텐츠 최상단에 한 줄 공지 바(배지·말줄임 텍스트·›·×) — 본문 탭 시 active 공지 전체를 상세 모달(body·linkUrl)로 표시, × 탭 시 해당 id를 localStorage(`ymv2.notice.dismissed`)에 저장해 숨김(새 id는 자동 재노출), 읽기 실패·active 0건이면 콘솔 오류 없이 숨김 · sw CORE_ASSETS·NETWORK_FIRST에 catalog/notice.json 추가 · guide.html 하단 공지·문의 박스를 `공지 · 문의 · 권리 안내`로 확장: `현 연뮤덕이 사용하려고 만든 앱` · `비영리 목적, 개인적으로만 사용해 주세요` · 포스터·이미지 권리 귀속 및 권리자 요청 시 즉시 수정·게시중단(삭제) · 창구(앱 내 업데이트 요청함 또는 추후 공지 예정 공식 X 계정) · index.html 푸터에 비영리 문구 한 줄 추가 · index.html 푸터 v3 · 86차 수정·?v=ymv3-v86 · guide.html 푸터 v3 · 86차 수정 · sw ymv3-v86
   v3 · 85차 — 📘 guide.html 상단 히어로 버튼 `설치 방법 보기` → `홈 화면 추가 방법`(배지 `무료 웹앱 · 설치 없이 바로` 유지) · 도장판 통째 교환 배지 `⇄ 교환으로 넘김` → `⇄ 교환중`: 교환 완료 전(!tradeDone)에는 `⇄ 교환중`만, 교환 완료 후(tradeDone)에는 `⇄ 교환중` 숨기고 빨간 `교환 완료` 배지(+ 이름·도장칸 빨간 취소줄)만 표시 · guide.html 캡션·guide-stamps 캡처 갱신(교환 완료 도장판에 빨간 `교환 완료`만) · guide.html 푸터 v3 · 85차 수정 · index.html 푸터 v3 · 85차 수정·?v=ymv3-v85 · sw ymv3-v85
   v3 · 84차 — 🎭 2026-12-28 10시 공계 정기 확인: 공식 X 연결 63편(54계정+예매처 2) 12/27 21:00 KST 이후 게시물 3패스 교차 확인 → 신규 이벤트 11건 〈바닷마을 다이어리〉 SBS 유민상의 배고픈 라디오 출연 기념 타임세일 R·A석 40%(ev-sea-radiosale · 12/28~31 판매) · 〈하트셉수트〉 예스24 엔젤티켓 전석 40%(ev-hs-angel · 12/28~1/3) · 〈언더 문보우〉 해피뉴이어 타임세일 전석 40%(ev-um-nytimesale) · 〈앨런 튜링〉 신년이 오면 모든 게 제로 전석 25%(ev-al-nyzero) + ev-al-postcard desc 보강 · 〈콰이어 오브 맨〉 Goodbye! 타임세일 전석 50%(ev-qom-goodbyesale) · 〈피장파장의 오류〉 집들이 드레스코드 할인 전석 45%(ev-pp-dresscode-sale) · 〈두 번째 아이〉 NOLDAY 특가 일반석 40%(ev-2nd-nolday2) · 〈꽃의 비밀〉 2027 신년맞이 TIME SALE R석 30%·S석 35%(ev-fl-nysale · 10:30 정정 게시 기준) · 〈여신님이 보고 계셔〉 NOLDAY 겨울 프로모션 타임세일 전석 40%(ev-gd-nolday-winter) · 〈포쉬〉 GOOD BYE 2026 타임세일 일반석 30,000원(ev-pos-goodbye2026) · 〈인간실격: 사양 편〉 신년맞이 타임세일 전석 40%(ev-hs-nytimesale) · IG 전용 순환 offset 75~95 21편 완주·offset 0 → 〈투셰〉 링크어택 비지정 특가(ev-touche-linkattack) · 증명사진 증정 이벤트(ev-touche-idphoto · claimable true) · 스페셜 안내원 데이(ev-touche-guide · session evening · times 18:00/20:00) 3건 추가 · 제외: mbz_company 2027 LINE UP 5 · seoulart 신과 함께 저승편 뉴 캐스트 포스터 5 · shownote·Junsu 세이렌 프로필 11 · 스위니토드 COUPLE CUT 2 · 닥터 두리틀 MBN 생방송 · 아리랑 막공 사진 · 풍월주 피처링(기반영) 등 · 예매처 전관 신규 없음 · 이벤트 5,127→5,141 · 회차 22,298 유지 · validate-check-30/37/45/46 문제 0·경고 0 · catalog/shows.json·catalog/notice-index.json·index.html·sw.js 수정 · sw ymv3-v84
   v3 · 81차 — 🎨 화면 문구·표시 정리: 일정 달력 하단 범례 `관람 예정 · 흑백` → `미정 · 흑백` · 월 요약 알약 `관람 예정 N건` → `미정 N건`(테두리·글씨 색상 등 CSS 스타일은 그대로 · 다른 곳의 `관람 예정` 표기는 유지) · 도장판 보낸 도장 목록 `⇄ 넘김 12/27 N · 도장판 통째` → `⇄ 12/27N 도장과 교환` / `⇄ 12/27N 도장판과 교환`(날짜·회차 붙여쓰기 · 날짜 없으면 `도장과 교환`/`도장판과 교환`) · 도장판 통째 교환(`board.tradedOut`) `교환 완료` 자동/수동 판정: 수동 `tradedOut.completed`(boolean) 우선 → 없으면 교환 날짜·회차 경과로 자동 판정(Asia/Seoul · D/MD 14:00 · N 19:00 · 회차 없음 23:59 · 날짜 없으면 자동 완료 아님) → 완료된 도장판은 이름·도장칸 행마다 빨간 취소줄 + `⇄ 교환으로 넘김` 옆 빨간 `교환 완료` 배지 · `⇄ 맞교환 거래` 상세 창에 `교환 완료로 표시`/`교환 완료 해제` 1탭 토글(즉시 저장·재렌더) · 다크 모드 대비 포함 · js/app.js·css/app.css·index.html·sw.js 4개만 수정 · sw ymv3-v81
   v3 · 80차 — 🎭 2026-12-27 23시 공계 정기 확인: 〈V 에버 애프터〉 공식 X @MJ_Starfish 12/27 20:30 「LUCKY DRAW WEEK」(2137148996494020678 · 이미지 판독) → ev-v-lucky 추가(12/29~1/3 총 10회차 · 유료 티켓 1매당 1회 참여 · 경품 12종 · 부스 공연 시작 1시간 전~종료 후 15분 운영 · claimable true) · @MJ_Starfish 12/27 20:35 「스페셜 커튼콜 추가 회차 안내」(2137150248820912608 · 이미지 판독) → ev-v-specialcc-1229 추가(12/29 20:00 · 02. 신이세요? · session evening · times 20:00 · claimable false) · 〈WBB〉 공식 X @tank_of_fire 12/27 22:14 「유희제 배우 대한민국연극대상 신인연기상 수상 기념 타임세일」(2137175403647353108 · 이미지 판독) → ev-wbb-yoo55 추가(전석 55% · 판매 12/28 10:00~23:59 · 유희제 출연 19회차 · 1인 2매) · @tank_of_fire 12/27 22:16 「혜공 출연 타임세일 OPEN!」(2137175864328778223 · 이미지 판독) → ev-wbb-hyegong50 추가(전석 50% · 판매 12/29 10:00~12/31 23:59 · 전 회차 제외 없음 · 1인 2매) · 공식 X 연결 61편(52계정+준공식 3) 19:22 KST 이후 게시물 13건 중 반영 4건(신규 이벤트 4) · 제외 9건(리플리 프리뷰 마무리·우영이의 드레스룸 상시 4 · 하트비트 영상 3 · 곽선영 2) · 이벤트 5,123→5,127 · 회차 22,257 유지 · validate-check-30/37/45/46 문제 0·경고 0 · catalog/shows.json·catalog/notice-index.json·index.html·sw.js 수정 · sw ymv3-v80
   v3 · 79차 — 📘 guide.html 검수 보완: 좌석표 캡처(guide-seatmap) 4단계 색 좌석을 1열(예정 7·4회+ 15)·5열(2회 10·3회 12·1회 14) 가장자리로 옮겨 ③~⑦ 배지를 위·아래 여백 띠로 이동(모든 좌석 번호 가림 0) · 시야 후기 검색 강조 '띄어쓰기 무시 검색' → '좌석번호로 후기 검색'(붙여쓰기도 보조 설명) · 시야 후기 카드 샘플을 자동 익명 표기(인트라 무로스1 [261219N])로 다시 캡처하고 '자동 익명 표기 · 관극 표식'으로 설명 교체 · 도장판 보유 혜택 설명에 '보유 ~1/31(사용 유효기간)' 명시 · Android 설치 가이드 흐름표 화살표를 칩과 묶어 '설치' 칩만 다음 줄로 떨어지지 않게 정렬(390·360px) · 다른 캡처 5장(이벤트 달력·통계 배우별·시야 히트맵·좌석 검색·티켓팅)도 콜아웃이 글자·숫자를 가리지 않게 위치 조정 · index.html 푸터 v3 · 79차 수정 · ?v=ymv3-v79 · sw ymv3-v79
   v3 · 78차 — 🎭 2026-12-27 19시 공계 정기 확인: 〈나르치스와 골드문트〉 공식 X @sum_navi 12/27 16:31 「커튼콜 데이 안내」(2137089020203282863 · 이미지 판독) → ev-nar-curtainday 추가(12/29~1/3 총 10회차 · 커튼콜 사진·영상 촬영 가능 · 이동·삼각대 설치 제한 · 과도한 연속 촬영·플래시 자제 · claimable false) · 〈브로큰 넘버스〉 공식 X @nangman_b20 12/27 16:57 「캐스팅 변경 안내」(2137095427006570894 · 이미지 판독) → 12/27 18:00 공연 21역 박선영→안상은 교체 + 캐스팅 변경 이벤트 ev-bn-cast1227 추가 + ev-bn-featuring-1227 desc 갱신 · 〈로미오와 줄리엣〉 공식 X @musical_rnj 12/27 18:00 「마지막 캐스팅 스케줄 안내」(2137111244058316866 · SCHEDULE 이미지 판독) → 1/19~1/31 15회차 캐스팅 추가(41→56회차 · schedule.published 2027.01.31 · note 보강) + ev-rnj-lastopen scheduleUrl 추가 · 공식 X 연결 61편(52계정+준공식 3) 16:15 KST 이후 게시물 8건 중 반영 3건(신규 이벤트 2·갱신 2) · 제외 5건(FATED 지연 입장 불가 · 앨런 튜링 MD 품절 · 미드나잇 단체사진 · 곽선영 인스타 2) · 이벤트 5,121→5,123 · 회차 22,242→22,257 · validate-check-30/37/45/46 문제 0·경고 0 · catalog/shows.json·catalog/notice-index.json·index.html·sw.js 수정 · sw ymv3-v78
   v3 · 77차 — 🔗 〈앨런 튜링〉 스페셜 커튼콜 이벤트 원문 링크 교체: ev-al-curtain2(스페셜 커튼콜 — 장면 시연 · 2027-01-19~01-24) url·sourceUrl을 예매처(NOL 26014988) → 공식 X @HJCULTURE 2차 티켓오픈 안내 게시물(2026-12-03 · 이미지 5/8 EVENT 판독: 스페셜 커튼콜 위크 1/19(화)~1/24(일)·공연 종료 후 진행·플래시/보조광 없이 사진·영상 촬영 가능) https://x.com/HJCULTURE/status/2128386353880817878 로 교체 · notice-index 재생성 · catalog/shows.json·catalog/notice-index.json·index.html·sw.js 수정 · sw ymv3-v77
   v3 · 76차 — 📘 정식 웹앱 안내·FAQ 페이지(guide.html) 신규: 실제 앱(5b53416) 화면을 가상 데이터(태하·예하)로 캡처한 샘플 이미지 + 번호/화살표 콜아웃 도식(assets/guide/*.webp 15장)으로 핵심 기능 6종·기종별 3단계 설치·업데이트·백업·FAQ 6문항 구성 · sw fetch: guide.html 내비게이션은 자기 경로 캐시로 처리(index.html 캐시 덮어쓰기 방지) · index.html 푸터 v3 · 76차 수정 · ?v=ymv3-v76 · sw ymv3-v76
   v3 · 75차 — 📊 [통계] 순위 목록 기본 10등까지 + [더보기 (N개 더)] / [접기]: 작품별·배우별 × 다관람·지출액 × 월별·연별 모든 순위 리스트(STATS_RANK_LIMIT 10) · 10등 초과 항목이 있을 때만 버튼 노출(없으면 숨김) · 펼침 상태는 조건 키(기간 단위·기간·정렬·대상)에 묶어 필터·탭·기간이 바뀌면 자동으로 다시 10등까지 접힘 · 도넛·비중·막대 비율·범례·개수 표시(전체 N편/N명)는 전체 기준 유지 · 작품 카드 탭 → 좌석표 정산 이동·배우 칩·좌석표 정산 PNG 지연 생성 무변경 · js/app.js·css/app.css·index.html·sw.js 4개만 수정 · sw ymv3-v75
   v3 · 74차 — 🔄 새로고침 버튼 수정: 일정 메인(#btnSyncMain)·시야 후기 메인(#btnSightRefresh) 바탕을 btn soft로 복구(72차 파란 배지 refresh-blue·흰 원 칩 제거) · 🔄 이모지 대신 인라인 SVG 양방향 화살표(stroke=currentColor · var(--accent) 파란색 · 배지 19px · 시야 15px) · is-busy 회전(sp-refresh-spin) SVG 대응 · [통계] 메뉴명 고지출 → 지출액(index.html 버튼 + js/app.js 순위 제목) · css/app.css·index.html·js/app.js·sw.js 4개만 수정 · sw ymv3-v74
   v3 · 73차 — 📅 4편 2027년 1월 회차(performances) 반영: 〈슬립노모어 서울〉 14→42(+28 · NOL 25008376·티켓링크 67180 일정 일치 · 캐스팅 미공개) · 〈스위치〉 32→101(+69 · NOL 26003529 casting-schedule API 1월 69회차 전 회차 캐스팅) · 〈오백에 삼십〉 35→98(+63 · NOL 24001916 schedules API · 1월 캐스팅표 미게시) · 〈오마이갓〉 49→133(+84 · NOL 23004562 상세 1월 캐스팅 스케줄 이미지 23004562-82.jpg 판독) → performances 21,998→22,242 · 〈슬립노모어 서울〉 officialLinks 티켓링크 66992→67180 교체 · scripts/sync-kopis.mjs 기존 작품 자동 갱신에 periodEnd 연장(더 늦을 때만 · periodFixed)·kopisState(공연중·공연예정일 때만) 반영 · nothingNew 에 periodFixed 추가 · sw ymv3-v73
   v3 · 72차 — 🔄 일정 메인(#btnSyncMain)·시야 후기 메인(#btnSightRefresh) 새로고침 배지 파란색(btn primary 와 같은 파란 그라데이션 + 🔄 는 흰 원 칩 위) · [통계] 메뉴명 다관람순/고지출순 → 다관람/고지출 · 둘째 줄(다관람/고지출 · 작품별/배우별) 두 세그먼트 50:50 균등 폭·높이 36px 정렬 · 출연진 변경 통계 미반영 수정: recordedRoleCastFor 가 rec.cast 스냅샷보다 최신 공식 회차 perf.cast 를 먼저 사용(수동 편집 플래그 castManual·castEdited 는 보호 · 공식 회차 없으면 rec.cast 폴백) · statsToken 이 state.shows 참조·개수 변화도 감지해 statsCache 무효화(작품 출연진 갱신 즉시 반영) · js/app.js·css/app.css·index.html·sw.js 4개만 수정 · sw ymv3-v72
   v3 · 71차 — 📅 4편 종연일(periodEnd) 연장 반영: KOPIS 오픈API 2026-12-27 13:40 KST 확인(4편 모두 prfpdto 2027.01.31 · 공연중) + NOL 회차 일정 API·티켓링크 datesByUtc 교차 확인(최종 회차 2027-01-31) — 〈슬립노모어 서울〉(PF267104)·〈스위치〉(PF291607)·〈오백에 삼십〉(PF235344)·〈오마이갓〉(PF216355) periodEnd 2026-12-31 → 2027-01-31 · updatedAt 갱신 · performances·events·officialLinks 등 다른 필드 유지 · catalog/shows.json·index.html·sw.js 수정 · sw ymv3-v71
   v3 · 70차 — 2026-12-27 13시 공계 정기 확인: 〈인트라 무로스〉 공식 X @mbz_company 12/27 13:15 게시 2건(이미지 판독) — 「캐릭터 북 증정 위크 (리샤르 VER.)」·「미니 달력 엽서 증정 위크」 12/29(화)~1/3(일) · 매표소에서 티켓 수령 시 유료 티켓 1매당 캐릭터 북 1권 / 미니 달력 엽서 1세트 증정(둘 다 claimable true) → 이벤트 2건 추가(ev-intra-cbook-richard · ev-intra-minical) · 이벤트 5,119→5,121 · 회차 21,998 유지 · 공식 X 연결 61편(52계정) 3패스 확인 · 예매처 전관 신규 없음 · IG 전용 순환 offset 50→75(25편 · 신규 0건) · catalog/shows.json·catalog/notice-index.json·index.html·sw.js 수정 · sw ymv3-v70
   v3 · 69차 — 💺 좌석표 정산 상단 작품 선택 개편(해나님 최종 승인안): 기본 가로 슬라이딩 바(.seat-work-tabs 기존 베이지 트랙·흰색 선택 알약·N석·peeking 100% 유지) = ★ 즐겨찾기(favoriteShowIds) 공연중·예정 작품만 최근 관람순(즐겨찾기가 0편이면 최근 관람 상위 2편) + 트랙 맨 끝 [더보기 ▾] 알약(나머지 공연중·예정 1편↑일 때만) · [더보기 ▾] 펼침 패널 = 나머지 공연중·예정 최근 관람순 5편 고정 + ‹ 1 / 2 › 페이지네이션(작품 선택 시 좌석표 전환·패널 닫힘·고른 작품은 슬라이딩 맨 앞에 임시 표시 · 열려 있을 때만 렌더) · [종료된 공연 모아보기 (N)] → '종료된 공연 추억함' = ‹ YYYY년 ▾ › 연도 키(좌우 화살표·연도 드롭다운) + 12개월 4줄 둥근 박스(periodEnd 기준 편수 · 0편 흐리게 비활성) + 월 클릭 시 최신순 ↓ ↔ 오래된순 ↑ 토글·5편 초과 페이지네이션·작품 탭 시 좌석표 즉시 전환('폐막' 단어 대신 따뜻한 '종료된 공연·막공' 문구) · 상태 판별 periodEnd < 오늘(Asia/Seoul) 또는 kopisState === '공연완료' · showsWithSeats 결과를 state.records 참조·개수+state.shows+즐겨찾기+오늘 날짜 캐시 · v3 · 67차 [통계] 탭·활성 서브 탭 전용 렌더·PNG 지연 생성 100% 보존 · js/app.js·css/app.css·index.html·sw.js 4개만 수정 · sw ymv3-v69
   v3 · 68차 — 🎭 〈라라라 송년음악회〉 출연진 변경 안내 반영: 공식 X @Library_artists 12/27 11:00 게시(2137005636957434231 · 이미지 4장 대조) — 강병훈 배우 건강상의 이유로 불참 → cast·12/28 회차 cast에서 강병훈 제외(최종 라인업 고훈정·미라클라스·최수현·황건우·박상혁·설가은 6팀 · 변경 포스터 대조) + 출연진 변경 이벤트 1건 ev-lalala-castchange1(무수수료 전액 환불 ~2026-12-31 미관람 한정 · 변경 1·2부 프로그램) · schedule.note 보강 · 이벤트 5,118→5,119 · catalog/shows.json·index.html·sw.js 3개만 수정 · sw ymv3-v68
   v3 · 67차 — 📊 좌석표·지출 탭에 [통계] 서브 탭 신설(3번째 · data-settleview="stats"): 월별/연별 × 다관람순/고지출순 × 작품별/배우별 — 서버 호출 0 · state.records 즉시 집계(expenseInfoOf 실관람·실결제만 · 양도·예정 제외) + 기록 변경 토큰 캐시 · 기간 스테퍼 ‹ 2026년 12월 ▾ ›(중앙 탭 = 기록 있는 월·연도 드롭다운) · 요약 3칸(총 관람·총 지출·관람 작품/만난 배우) · 작품별 = 순수 SVG 도넛 링(상위 5개 고유 컬러 + 6위↓ '기타' 회색 · 가운데 총 지출/총 관람) + 굵은 수평 컬러 막대 순위 카드(%·금액/횟수 · 작품 탭 → 그 작품 좌석표 정산으로 이동) · 배우별 = 미니 컬러 범례 + 순위·프로필 사진(actorPhotos · object-position center 25% · 없으면 첫 글자) + 작품별 색 누적 막대 + 작품 꼬리표 칩(shortTitle) — 같은 회차 cast 기준(금액은 회차 티켓가 · 안분 없음) · 속도 최적화: renderSeatPanel 활성 서브 탭만 렌더 · renderSettlePNG 자동 호출 제거 → 미리보기·저장·공유 클릭 시 지연 생성(조건 키 캐시) · js/app.js·css/app.css·index.html·sw.js 4개만 수정 · sw ymv3-v67
   v3 · 66차 — 〈풍월주〉 전관 미오픈 빈 회차 2회차 채움: 티켓링크 공지 66860(등록 12/20) 「[피처링_트랙 62] 뮤지컬 <풍월주> 티켓오픈 안내」(티켓오픈 12/28 14:00 · R·S석 40% · 회차당 1인 2매) + 공식 @nhn_ticketlink 12/21 게시(제작사 @companyrang 리포스트)로 1/14(목) 20:00 임태현·최하람·이경미·최영우·신창주 / 1/15(금) 20:00 황건우·윤석호·송문선·전재홍·황인욱 2회차 performances 추가(note '티켓링크 피처링_트랙 62 전관데이') + 이벤트 1건 ev-pw-featuring62 · 48→50회차(오픈 회차 빈 0) · 1/26~3/1 미오픈 유지 · catalog/shows.json·index.html·sw.js 수정 · sw ymv3-v66
   v3 · 65차 — 🔄 새로고침 원스톱 버전 확인: 메인(`#btnSyncMain`)·작품 상세(`[data-act="refresh"]`)의 `🔄`(refreshLatest) 가 공용 DB 동기화와 함께 새 웹앱 차수(index.html 의 `app.js?v=ymv3-vNN` · `reg.update()` · 대기 중 SW)를 확인해 새 버전이면 `새 버전(vNN)이 있어 앱을 다시 불러올게요…` 안내 뒤 새로고침 1회(공유 플래그 `__ymReloading`·`__ymReload` 로 중복 방지 · 미저장 후기 dirty·열린 모달 중에는 자동 새로고침을 보류하고 안내 · 이미 최신이면 기존 `최신 정보로 새로 고쳤어요` 토스트 그대로 · 모든 확인은 3.5초 타임아웃 가드 · IndexedDB 기록·도장판·설정 무변경) + 대기 중 SW 에 `SKIP_WAITING` 메시지 처리 추가 · js/app.js·index.html·sw.js 3개만 수정 · sw ymv3-v65
   v3 · 64차 — 2026-12-27 10시 공계 정기 확인: 〈WBB: We Borrowed Brokenness〉 공식 X 12/27 09:00 재공지(3차 캐스팅 스케줄 변경 안내 · 이미지 2장)로 3차 SCHEDULE 1/19~2/14 33회차 캐스팅 반영(42→75회차) + 이벤트 6건(캐스팅 변경 1/20·1/28·1/31·2/3·2/7 · 트리플 적립 & 스페셜 어서 1/19~1/24 · 관객과의 대화 1/23·1/24 · 스페셜 커튼콜 1/26~1/31 · 지정폴라위크 2/6~2/9 · 생명나눔 기부 위크 & 제레미 커튼콜 2/10~2/14) · 교차 확인 누락 보완 2건: 〈피장파장의 오류〉 혜공 X YES24 그래이공DAY #48 전관(1/15~1/16 · 이벤트 1건 + 회차 3건) · 〈도둑맞은 책〉 소설 판매 안내(16,200원 · MD부스 · 이벤트 1건) · 공식 X 연결 61편(52계정) 12-26 19:00 이후 게시물 확인 · catalog/shows.json·catalog/notice-index.json·index.html·sw.js 수정 · sw ymv3-v64
   v3 · 63차 — 🔧 좌석표 grid 검증 오류 수정: KT&G 상상마당 대치아트홀(`daechi_arthall`)의 10~13열 이름 전용 줄(좌석 0칸) 4줄이 `catalog/venues.json` 검증(`좌석 칸이 없습니다`)에 걸려 매일 06:00 카탈로그 점검(update-catalog)이 실패하던 문제 — 48차 grid 재배치 때의 이름 전용 줄에 한 칸 폭 빈 칸(`{"gap":1}`)을 넣어 스키마에 맞춤(좌석 422석·키·열 이름 좌표·배치 크기 100% 동일) · update-catalog --check 문제 0·경고 0 · js/seatmap.js·catalog/venues.json·index.html·sw.js만 수정 · sw ymv3-v63
   v3 · 62차 — 2026-12-26 23시 공식 계정 이벤트·티켓오픈 확인: 〈하트비트: 심폐소생일지〉 12/26 21:00 공식 X 재공지(굿바이 카드 증정 및 막공 무대인사 안내 · 이미지 2장) 갱신 — ev-hb-goodbyecard(유료 티켓 1매당 굿바이 카드 1세트(당일 캐스트 3인) · 공연사진+굿바이 메시지 · 티켓부스에서 티켓과 함께 수령) · ev-hb-finalgreet(무대인사 회차별 캐스트 3회차 · 플래시 없이 촬영 가능 · 삼각대 설치 불가) · 두 이벤트 url/sourceUrl 12/26 공지로 갱신 · 공식 X 연결 61편(52계정+준공식 3) 19:15 이후 게시물 4건 중 갱신 2건(지연 입장 안내 1 · 당일 할인 2 제외) · sw ymv3-v62
   v3 · 61차 — 🧹 설정 → 백업에 남은 `공연` 문구 제거: `모든 데이터 삭제` 설명문 `공연·일정·이미지·도장판·설정…` → `일정·이미지·도장판·설정…` · JSON 불러오기 다이얼로그 건수 요약 `일정 · 공연 · 도장판` → `일정 · 도장판`(공연 항목만 제거, 내보내기·불러오기·병합·덮어쓰기 로직·counts.shows 계산 무변경) · js/app.js·index.html·sw.js 3개만 수정 · sw ymv3-v61
   v3 · 60차 — 🧹 설정 → 백업 상단 `저장 현황` 요약 카드(`.count-grid`)에서 `공연` 칸(`summary.counts.shows`) 제거 — `일정 · 도장판 · 이미지` 3칸으로만 표시 + `css/app.css` `.count-grid` `repeat(4, …)` → `repeat(3, …)` · 삭제 동작·공용 DB 자동 동기화·백업 불러오기 다이얼로그 무변경 · js/app.js·css/app.css·index.html·sw.js 4개만 수정 · sw ymv3-v60
   v3 · 59차 — 🧹 설정 → 모든 데이터 삭제(초기화) 확인 창 문구에서 `공연 N개 · ` 제거(일정·도장판·이미지 개수만 표시) · 설정 요약 카드(`.count-cell`)·`db.clearAll()` 삭제 동작 무변경 · js/app.js·index.html·sw.js 3개만 수정 · sw ymv3-v59
   v3 · 58차 — 📂 설정 → 백업 → JSON 불러오기 파일 선택기 `accept` 속성 제거(Android Chrome·삼성 인터넷·PWA WebView에서 `application/json` 이 카메라·미디어 선택기로 폴백되는 현상 완화) + `.json` 확장자(또는 MIME `application/json`)가 아닌 파일 선택 시 `JSON 백업 파일(.json)을 선택해 주세요.` 토스트로 중단(기존 덮어쓰기/병합 흐름 100% 유지) · 다른 `<input type="file">` 무변경 · js/app.js·index.html·sw.js 3개만 수정 · sw ymv3-v58
   v3 · 57차 — 🔗 관극 카드 상세의 `🔗 공연정보 연동` 버튼을 카드 최상단(공연명 .detail-hero 바로 위)으로 이동: 기존 버튼 마크업·이벤트 위임(data-act="showinfo")·스타일·접근성 그대로, 위치만 이동 · CSS 변경 없음 · js/app.js·index.html·sw.js 3개만 수정 · sw ymv3-v57
   v3 · 56차 — 🗓️ 월 달력 날짜 칸 첫·막·전 미니 마크: 공연 상세 `🎉 이벤트 · 회차 달력`의 날짜 칸(.ecell) 숫자 옆에 `첫`(첫공)·`막`(막공)·`전`(전관 계열 — 그래이공·피처링·슈가데이 등) 미니 배지를 직접 표시(기존 perfBoundaryKeys·perfBadgesOf 재사용, 겹치면 첫→막→전 순 중복 없이 · 일반 회차 날짜는 숫자만 그대로) + 달력 아래 범례 줄 `첫 첫공 · 막 막공 · 전 전관 (그래이공·피처링·슈가데이 등)` 추가 + aria-label 보조 텍스트 · js/app.js·css/app.css·index.html·sw.js 4개만 수정 · sw ymv3-v56
   v3 · 55차 — 🎭 배우칩 잔여분 11편·98장 병합: 소극장·펍 7편 78장(DRAG in 혜화 8·메리크리스마스, 스트레인저 20·굿바이, 네버랜드 17·V 에버 애프터 9·안녕, 피터팬 3·웨어 해드 잇 곤? 6·너의 나쁜 무리 15) + 미확인 재확인 〈써니텐〉 9장 + 부분 반영 추가 3편 11장(백 번째 리뷰 2·수상한 룸메이트 4·핫식스 5) · show-pf*.webp 98장·faces.json 98키, actorPhotos·updatedAt만 갱신(부분 3편은 기존 캐스트 서열 빈 번호에 넣어 기존 파일 보존 · 〈선교사들〉 구 캐스팅 불일치 보류 · 〈수상한 룸메이트〉 현 cast 일치 4명만) · 이벤트 5,109·회차 21,960건·좌석배치도 280장 유지 · sw ymv3-v55
   v3 · 54차 — 📅 공연중·예정 빈 회차 48편 전수 수집 2차(24편, periodStart 2027-01-06~2027-01-23): 여름의 미래·행인두부의 마음·꽃본듯이·이야기해결단 모여라! (1월)·생활연기·만리향·제2회 N뮤즈페스티벌 #8 이별 장례식·지육 エダニク·12: 26·콜미제이·여백으로부터·클래식·모차르트!·이상한 변호사 우영우·산타, M I OK 낭독공연·제2회 N뮤즈페스티벌 인간·그 방의 여자·내가 모르는 시대의 너는·사라지는 것들·샤갈 내 5억!·해밀턴 내한공연·황홀한 그림자·행위가 이루어 진 후, after, 한숨·창작산실 살아가기에 알맞은 서식지 회차 295건(NOL schedules·casting-schedule API · 플레이티켓·티켓링크·네이버 예약·공기 공식 페이지) · 캐스팅 반영 4편(클래식 24회차 — 티켓링크 67596 CAST SCHEDULE 이미지 sche_1215.jpg, roles 4역·castRoles 8인+앙상블 11인·첫공 2회차/막공 2회차 badge · 모차르트! 21회차 — NOL 26017078 casting-schedule 8역 18인 · 이상한 변호사 우영우 20회차 — NOL 26017428 5역 10인 · 황홀한 그림자 15회차 — NOL 26017658 3역 9인) · 나머지 20편은 회차별 캐스팅표 미공개로 cast 비움 · 이로써 공연중·예정 245편 빈 회차 0 · catalog/shows.json·index.html·sw.js·scripts/apply-v3-54.py만 수정 · sw ymv3-v54
   v3 · 53차 — 📅 공연중·예정 빈 회차 48편 전수 수집 1차(24편, periodStart 2026-12-22~2027-01-06): 가난한 손자 2·선교사들·메리크리스마스, 스트레인저·굿바이, 네버랜드·너의 나쁜 무리·안녕, 피터팬·VOICE THEATRE·웨어 해드 잇 곤?·뉴서울파크 젤리장수 대학살·새벽의 서곡·마리아주·사춘기 LIVE CONCERT with 뷰렛·스캐터코퍼 시즌14·나, 이대로·백야·소회식당·혜화동1번지 동인 페스티벌·드리머스·제1회 STA 서울연극대상·태우다 마침내·페스트·일어나라 팔복아·실비아, 살다·노인의 꿈 시즌2 회차 201건(NOL schedules·casting-schedule API · 네이버 예약 회차 GraphQL · 플레이티켓·티켓링크·예스24·세종문화회관·모두예술극장·공기 공식 페이지) + 〈앨런 튜링〉 그래이공 DAY 1/9~1/10 전관 4회차(예스24 61641 CAST SCHEDULE 이미지 61641_sc.jpg·YES24 공지 18993 대조 · note '혜공 X YES24 그래이공 DAY #47 전관 회차' · 63→67회차) · 캐스팅 반영 4편(가난한 손자 2 12회차 · 사춘기 LIVE CONCERT 5회차 · 노인의 꿈 시즌2 31회차 + roles/castRoles 정비 · 나머지 20편은 회차별 캐스팅표 미공개로 cast 비움) · catalog/shows.json·index.html·sw.js·scripts/apply-v3-53.py만 수정 · sw ymv3-v53
   v3 · 52차 — 🔭 다좌석 시야 후기 폴더 바인더(내 좌석 2석 이상): 시야 후기를 좌석별(sightReviewsBySeat)로 분리하고 상단 탭(작성 완료 초록 점+평균 별점 · 미작성 회색 점+미작성 · 같은 층은 짧은 라벨 A열 5번, 층이 섞이면 1층 A열 5번)으로 전환 — 활성 탭과 본문을 한 장의 종이처럼 연결(첫 탭 활성 시 본문 왼쪽 위 모서리 0) · 3석 이상 가로 스크롤+페이드 힌트 `좌우로 밀어 보기 ›`/`‹ 좌우로 밀어 보기` · 좌석별 독립 별점·메모·사진(최대 3장)·공유 체크·`이 좌석 삭제` 확인 모달 · 일반 후기는 기록당 1개 공통 · 첫 좌석 값은 옛 top-level 필드에도 동기화(기존 기록 읽기 자동 마이그레이션·백업·병합 100% 호환) · 관극 기록 전체 삭제·양도/좌석 변경 시 빠진 좌석의 공유 서버 글까지 일괄 삭제 · sw ymv3-v52
   v3 · 51차 — 2026-12-26 19시 공식 계정 이벤트·티켓오픈 확인: 〈바닷마을 다이어리〉 3차 티켓오픈 신규 반영(ev-sea-open3 — 공식 X @Librarytheatre_ 17:01 재게시 원문·이미지 5장 대조: 예술의전당 유료회원 선예매 12/30(수) 13:00 · 일반예매(예술의전당/NOL) 12/31(목) 13:00 · 오픈 회차 2027-01-26~02-14 · 캐스팅 스케줄 추후 공지 · openUrl) · 공식 X 연결 61편(52계정+준공식 3) 16:40 이후 게시물 6건 중 신규 이벤트 1건(당일 할인·프로그램북 품절·넘버 리스트·첫공 인사·단체사진은 제외/비이벤트) · sw ymv3-v51
   v3 · 50차 — 🤝 양도·양수 탭 v4 UI(해나님 확정안 1:1 · js/app.js·css/app.css·index.html·sw.js 4개만 수정 · catalog/assets/worker 무변경): 메인 `공연명 검색`(공백·대소문자 무시 부분일치 · 120ms 디바운스 · × 지우기로 즉시 기본 복귀 · 0건 안내) + 예정 목록 A안(주간 월~일 아코디언 · 이번 주 기본 펼침·이후 주 접힘 · 같은 회차 2건↑ 자동 묶음 카드 — `N건`·날짜 이벤트 배지(폴라데이/더블적립/트리플적립 등)·`양도 N · 양수 N · 나눔 N | 지출 반영 XXX원`·기본 3줄 + `외 N건 더` 접기/펼치기 · 1건은 컴팩트 1줄 행) + 하단 `지난 목록 보기` 버튼 1개(지난 건수 병기) · 지난 목록(연도 전환 `‹ YYYY년 ▾ ›` — 화살표 이동·연도 목록 드롭다운(연도별 건수)·끝 연도 disabled · 1분기×4줄 12개월 둥근 박스 — 기록 없는 달 `기록 없음`) · 월별 공연일자순 상세(`최신순 ↓` ↔ `오래된순 ↑` 토글 · 같은 회차 자동 묶음 · 요약 줄) · 속도 O(N) 메모리 처리(서버 호출 0회) · 기존 요약 카드·상태 필터 칩·관극 상세 모달 100% 보존 · 탭 내 열림/정렬 상태 유지
   v3 · 49차 — 2026-12-26 16시 공식 계정 이벤트·티켓오픈 확인(첫 회차): 〈겨울왕국〉 마지막 티켓오픈(선예매 12/22 · 일반 12/23 14:00 · 2027-02-02~03-01 회차) 공식 원문(클립서비스 공지·공식 홈페이지·샤롯데씨어터 공식 채널) 확인 후 `ev-fz-lastopen` 신규 반영 · 공식 X 연결 61편 스캔 12-26 13:00 이후 신규 이벤트 0건 · sw ymv3-v49
   v3 · 48차 — 좌석표 grid 정비 4배치(🟡 남은 5곳 · 공식 도면 1:1): 세종M씨어터(1층 1~13열 계단 블록 · 2열/3열·8열/9열 통로 · L·R열 세로 두 줄 기둥 · 2층 11열 기둥) · 서강대 메리홀 대극장(2층·1층 3블록 가로 병렬 · 1st BALCONY L·R 15칸 세로 열 · 2nd BALCONY L·R 45° 마름모 9칸) · 한전아트센터(1층 A~L·M~R 5블록 · J·K 박스 세로 8칸 · 2층 4~6블록) · KT&G 상상마당 대치아트홀(가·나·다 계단 3블록) · 더 서울라이티움(A·B·C 계단 3블록 · 9열 8~12 빈 칸) · 좌석 키 609·428·986·422·310개 100% 동일 · 좌석표 숫자 배지(`seat-cnt`) 제거(해나님 지시 — 4단계 색·예정 금색 테두리·`data-cnt`·aria/title 횟수는 유지)
   v3 · 47차 — 좌석표 정산 화면·정산표 PNG 관람 횟수 4단계 색 차등: 같은 좌석에 앉은 횟수(1회 v1 → 2회 v2 → 3회 v3 → 4회+ v4)로 좌석표(`seat-box`·`seat-arc`·`seat-g`)를 4색으로 칠하고, 2회 이상 좌석 우상단에 미니 숫자 배지(`seat-cnt`)를 붙임 · 관람 예정이 포함된 좌석은 금색 테두리(`has-soon`) · 범례 `1회·2회·3회·4회+·예정 포함·빈 좌석` · 시야 탭 히트맵 모드(`heat:true`) 무변경 · 정산표 PNG `seatSettleModel()` `filled` 를 `{kind, recs, hasSoon}` 로 고치고 `layoutForVenue(venue, show.venueId)` 로 맞춤(4색 `visit1~4` 실제 반영) · PNG 팔레트 `paletteFromImage` 명도 4단계 확장(0.84→0.66→0.46→0.28 · visit3 색조 이탈 제거) + 예정 테두리·범례 항목
   v3 · 46차 — 🎟️ 2주 티켓팅 스케줄러 + 달력 상단 헤더 2줄 정리 + 도장판/티켓팅 배지 교체: 1줄 `‹ 2026년 12월 ›` + `＋ 일정 추가` + `🔄` 새로고침 아이콘 배지(aria-label·title `새로고침`), 2줄 `🎭 공연정보` · `🎟️ 티켓팅`(관리자 모드는 `📋 요청함`까지 3버튼 균등) · 하단 도장판 탭·패널 헤더·빈 안내 `🎟️`→`💮` · `🎟️ 티켓팅` → 오늘부터 14일 오픈 일정 전용 시트(요약 `14일 동안 오픈 N건` · 필터 `전체`/`★ 즐겨찾기만` · `일정 없는 날 숨기기` 토글 · 날짜별 섹션 `오늘`/`내일` 배지 · HH:MM 오름차순 · 기간 배지(선예매·사전인증·일반예매·마지막 등) · 예매처 · 항목 탭 시 상세(오픈 시각·대상 공연 기간·예매처·안내 + `📄 오픈 정보 공지`/`🗓️ 스케줄 공지`/`🎭 작품 상세`)) · 공용 DB 이벤트에서 실제 티켓오픈만 추출(할인·타임세일·조기예매 할인·후기 이벤트 제외, 15~30일짜리 대상 기간 이벤트는 timeText 의 실제 오픈일로 판별 → 오탐 0) · 같은 작품·같은 날짜 오픈 공지+캐스팅 스케줄 동반 공지는 한 카드로 병합 · events 에 `openUrl`·`scheduleUrl` 필드 지원(리플리 ev-rep-open2 에 오픈·스케줄 링크 연결, ev-rep-open2-cast 유지)
   v3 · 44차 — 재관람 혜택 팝업 정리(모든 작품 공통): 공지 태그를 kind 기반(`♻️ 재관람 카드`·`♻️ 재관람 혜택 공지` 등)으로 바꾸고 `도장판 표시 중` 제거 · 일회성 적립·도장 이벤트와 예매처 일반 할인표(source:'ticket'·할인정보·할인표)는 `<details class="rvb-fold">` `📋 적립 이벤트 · 할인표 (N건) 보기` 로 접음(핵심 혜택 안내가 0건이면 바로 표시) · 핵심 공지는 혜택 안내 본문 → 실물 카드 공개 → 할인권·교환권 공개 → 수령·트랙리스트·변경·기타 순, 같은 순위는 날짜 내림차순 → ID 오름차순
   v3 · 43차 — 도장판 ↔ 도장 비대칭(N↔M) 맞교환: 도장판 카드 버튼 줄 `⇄ 판↔도장 교환` → `⇄ 도장판 ↔ 도장 맞교환` 모달(보낼 쪽: 도장 N개 또는 도장판 통째 1장 · 받을 쪽: 다른 도장판 선택 또는 `＋ 새 도장판 만들어 받기` + 받을 도장 M개 — N·M 완전 독립) · 저장 한 번으로 보내는 판에 `direction:'out'` 기록(+통째면 `board.tradedOut` → `⇄ 교환으로 넘김` 배지 표시, 판·관극 기록은 삭제 안 함), 받는 판에 `direction:'in'` 교환 도장 M개 자동 생성(빈 칸 순서대로, 모자라면 `exOverflow` 안내) · 양쪽 교환 목록에 `⇄ 넘김`(점선 회색) / 비율 `보냄 N ↔ 받음 M (상대 작품명)` 표시 · out 기록은 빈 칸을 차지하지 않음('in'만 슬롯 채움) · 거래 항목·`⇄ 교환으로 넘김` 배지를 누르면 거래 상세 → `거래 전체 삭제`로 같은 `tradeId`의 양쪽 기록 + `tradedOut` 일괄 정리 · 기존 `exchangeStamps` 100% 하위 호환(direction 기본 'in', targetType 기본 'stamp')
   v3 · 41차 — 재관람 혜택 팝업 표시 정리 + 브로큰 넘버스 매칭 + 도장판 카드 공지 박스 제거: 도장판 카드 본문의 `📌 재관람 공지`(boardNoticeHTML) 박스는 작품 헤더 `재관람 혜택` 팝업과 중복이라 카드에서는 그리지 않는다(noticeId·boardNoticeView·팝업·혜택 자동 추출 로직은 유지) · `♻️ 재관람 혜택` 에서 `board.image` 라벨을 `🖼️ 직접 올린 이미지` 로 바꾸고, 공지 카드(공용 공지·직접 적은 공지 메모)가 있으면 직접 올린 이미지는 `<details class="rvb-fold">` 접이식 섹션(기본 닫힘 · `🖼️ 직접 올린 이미지 (N장) 보기`)으로 묶는다(공지 카드가 없으면 기존처럼 펼침 · board.image 데이터는 그대로 보존) · `revisitShowFor` 가 괄호 부제(`브로큰 넘버스`·`브로큰 넘버스 (26)` ↔ `브로큰 넘버스 (BROKEN NUMBERS)` · `뮤지컬 〈브로큰 넘버스〉`·`브로큰넘버스`)와 항목 `aliases`(`브넘`)까지 같은 작품으로 잇고, `revisitShowOfBoard` 도 작품명 별칭으로 공지 찾기 · 카탈로그에 잘못 들어간 재관람 이미지 없음(브로큰 넘버스 혜택 안내 이미지는 revisit-cards.json `rv-08563d7db2f1` 에 이미 있음)
   v3 · 40차 — 시야 탭 좌석 번호 클릭 → 후기 칸 자동 스크롤: 좌표 히트맵 좌석·이미지 기반 공연장 좌석 칩 모두 · 후기 목록 렌더 완료 뒤 `requestAnimationFrame`으로 부드럽게 스크롤 · 상단 고정 바 높이를 빼서 후기 칸 제목이 가리지 않게 · 후기 칸 1초 은은한 포커스 강조(플래시) · 같은 좌석 다시 누르면 선택 해제(전체 후기) · 선택 해제/전체 보기 때는 스크롤하지 않음
   v3 · 39차 — 시야 후기 사진 첨부 UI(최대 3장): 긴 변 960px 이하 WebP 자동 압축(장당 150KB · 합계 400KB) · 관극 카드 후기 패널 사진 첨부/미리보기/삭제 · 시야 탭 단독 등록폼 사진 첨부 · 게시판 카드 `📷 사진 N장 보기` 지연 로드 + 라이트박스 갤러리(좌우 넘기기) · PUT 사진 변경 시에만 교체(`[]` 전체 삭제)
   v3 · 38차 — 시야 후기 사진 첨부 서버(Worker 2.12.0 · D1 sight_review_photos · 사진 최대 3장) API — UI는 다음 차수(39차)
   v3 · 37차 — 12/26 04시 공계 정기 확인: 공식 X 52계정 신규 이벤트 9건(수레바퀴 아래서·리플리 타임세일 2 · 리플리 이벤트 캘린더 3 · 포쉬 MD 1 · 앨런 튜링 MD 재입고 1 · 인간실격 공연 시간 변경 1 · 로미오와 줄리엣 캐스팅 변경 1) · 갱신 1건 · 캐스팅 변경 3회차
   v3 · 36차 — 구형 rows 극장 80곳 검수 후 좌석표 grid 정비 3배치(🟡 주요 8곳): 명동예술극장(1·2·3층 3블록 병렬 · BOX 1·2열·W 세로/자리) · 달오름극장(A·C 날개 ±20.4° 사선 · B 가운데 정렬 · 2F 날개) · 충무아트센터 대극장(1·2·3층 A|B|C 가로 병렬 · 2층 사이드 S 세로 열) · 세종S씨어터(1층 L·R 두 줄 세로 기둥 · 2층 L·R 세로 열 · ♿ 넓은 칸) · 대학로예술극장 대극장(A·C 날개 사선 · B 가운데 · L·R 박스 세로 열) · 국립극장 해오름극장(BOX 1~4 · 2·3층 BOX 세로 열 · OP 3줄) · 예술의전당 CJ 토월극장(A·B·C 계단 블록 · OP 3줄) · 스카이씨어터 2관(I열 11~1 한 행 복원) · 좌석 키 508·492·1,240·313·450·1,209·976·139개 100% 동일
   v3 · 35차 — 구형 rows 극장 80곳 검수 후 좌석표 grid 정비 2배치(🔴 나머지 6곳): 굿씨어터(A·C 날개 + B 아래 가운데 ㄷ자) · TOUCH FIVE(A·C 날개 + B 아래 가운데 ㄷ자) · NOL 서경스퀘어 스콘2관(A|B|C 가로 병렬) · 극장 PLOT(A·C 세로블록 + B 아래 가운데) · 큐씨어터(1층 유지 + 2층 A·C 세로열 · B 가로 2행) · 세종대극장(1층 A~E · 2층 A~G · 3층 A~H 가로 병렬 — 세로 6,300px 적층 해소) · 좌석 키 329·215·264·103·221·3,022개 100% 동일
   v3 · 34차 — 구형 rows 극장 80곳 검수 후 좌석표 grid 정비 1배치(3곳): 국립정동극장 세실(A|B|C 가로 병렬 · 휠체어 W-1을 C열 8·9줄 왼쪽에) · 국립정동극장(OP석 D·E·F + A·B·C 가로 병렬 · B열 13줄 97·W1·W2·98) · 동덕여대 코튼홀(가|나|다 가로 병렬 17행) · 좌석 키 232·342·401개 100% 동일
   v3 · 33차 — 〈두 번째 아이〉(LG아트센터 서울 U+ 스테이지) 좌석배치도를 공식 도면 1:1 격자(grid)로 재배치: 테이블석(왼쪽)·STAGE(가운데)·바스툴석(오른쪽) · 일렬석 S열 E 5~14번 위 · 발코니 L·R 1층 양옆 세로 12줄 · 2층 O~Q열 · 좌석 키 343개 100% 동일
   v3 · 32차 — 친구 일정 달력 표시를 우상단 미니 이니셜 배지로 변경(최대 2명 + `+n`, 별명 없으면 '친') · 하단 범례에 친구 일정 항목 추가 · 포스터 없는 날 위치 밀림 수정
   v3 · 30차 — 12/25 13시 공계 정기 확인: 공식 X 52계정 신규 이벤트 19건 · 갱신 2건 · 캐스팅 변경 2건 · 스위니토드 4차 오픈 캐스팅 스케줄 29회차 추가
   v3 · 29차 — 낮공·밤공·특정 시각 회차 한정 이벤트 session/times 전수 복구(139건) · 날짜 상세 시트 회차 배지 · update-catalog --check 낮공·밤공 가드
   v3 · 27차 — 캐시 불일치 근본 수정:
   - 앱 셸(`index.html` · `css/app.css` · `js/*.js` · `manifest.webmanifest`)은
     **네트워크 우선**(`cache: 'no-cache'` 로 HTTP 캐시도 매번 서버에 재검증)이고,
     오프라인일 때만 캐시로 떨어진다. 200 OK 응답만 캐시에 갱신한다.
   - `catalog/*.json` 도 기존처럼 네트워크 우선(오프라인 시 캐시 폴백).
   - `assets/actors/*` · `catalog/seatmaps/*` · `icons/*` 같은 무거운 정적 이미지는
     기존처럼 **캐시 우선**이라 로딩 속도는 그대로다.
   - 캐시 키는 버전 쿼리(`?v=...`)를 뗀 경로로 저장하고, 캐시 조회도 경로로 한다.
   앱을 수정해 배포할 때는 CACHE_VERSION 을 올린다.
   ========================================================================= */

const CACHE_VERSION = 'ymv4-v10';
const CORE_ASSETS = [
  './',
  './index.html',
  './css/app.css',
  './js/app.js',
  './js/db.js',
  './js/catalog.js',
  './js/friends.js',
  './js/venues.js',
  './js/notice-parse.js',
  './js/pack.js',
  './js/req-inbox-view.js',
  './js/seatmap.js',
  './js/settle-png.js',
  './catalog/shows.json',
  './catalog/venues.json',
  './catalog/revisit-cards.json',
  './catalog/notice.json',
  './manifest.webmanifest',
  './icons/icon-32.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon-180.png',
];
const NETWORK_FIRST = [/\/catalog\/shows\.json$/, /\/catalog\/venues\.json$/, /\/catalog\/revisit-cards\.json$/, /\/catalog\/notice\.json$/];
/* v3 · 27차 — 앱 셸(코드·스타일·문서)은 전부 네트워크 우선. 이미지·아이콘은 캐시 우선(아래 기본 분기). */
const APP_SHELL = [
  /\/index\.html$/,
  /\/css\/app\.css$/,
  /\/js\/[^/]+\.js$/,
  /\/manifest\.webmanifest$/,
];

/* 버전 쿼리(`?v=ymv3-v27` 등)를 뗀 캐시 키 — `cache.put` 과 조회가 같은 키를 쓰게 한다. */
const cacheKey = (input) => {
  const u = new URL(typeof input === 'string' ? input : input.url, self.location.href);
  return `${u.origin}${u.pathname}`;
};

/* 22차 수정 — GitHub Pages 는 정적 파일에 `cache-control: max-age=600` 을 준다.
   그래서 배포 직후(=10분 안에) 새 버전을 설치하면 `caches.addAll()` 이 브라우저
   HTTP 캐시에 있는 **옛 파일**을 그대로 담아 버려, 새 CACHE_VERSION 인데도 옛 코드가
   남는 일이 있다(20·21차 연속 배포 때 실제로 발생). 항상 네트워크에서 다시 받도록
   `cache: 'reload'` 로 요청하고, 그것이 실패하면 기존 방식으로 한 번 더 시도한다. */
const fetchFresh = (url) => fetch(new Request(url, { cache: 'reload' }))
  .then((res) => {
    if (res && res.ok) return res;
    throw new Error(`cache-add ${url}: ${res && res.status}`);
  })
  .catch(() => fetch(url));

/* v3 · 27차 — 네트워크 우선 요청: HTTP 캐시를 건너뛰고 서버에 재검증(`no-cache`).
   성공(200 OK)하면 정규화 키로 캐시에 갱신하고 응답을 돌려준다.
   실패(네트워크 오류·비정상 응답)하면 캐시에서 같은 경로를 찾아 폴백한다. */
function networkFirst(request, cacheKeyStr) {
  const key = cacheKeyStr || cacheKey(request);
  return fetch(request.url, { cache: 'no-cache', credentials: 'same-origin' })
    .then((response) => {
      if (response && response.ok) {
        const copy = response.clone();
        caches.open(CACHE_VERSION).then((cache) => cache.put(key, copy)).catch(() => {});
        return response;
      }
      return caches.match(key).then((hit) => hit || response);
    })
    .catch(() => caches.match(key).then((hit) => hit || Response.error()));
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then((cache) => Promise.all(CORE_ASSETS.map((url) => fetchFresh(url).then((res) => cache.put(cacheKey(url), res)))))
      .then(() => self.skipWaiting())
  );
});

/* v3 · 65차 — 🔄 새로고침의 버전 확인이 대기 중인 서비스워커에 바로 활성화를 요청할 때
   (install 에서도 이미 self.skipWaiting() 을 부르지만, waiting 상태로 남은 경우의 안전장치) */
self.addEventListener('message', (event) => {
  if (event && event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_VERSION).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // 외부 API(OCR 등)는 네트워크 그대로

  /* 페이지 열기(index.html) — 네트워크 우선, 오프라인일 때만 캐시 폴백
     v3 · 76차 — 안내 페이지(guide.html)는 자기 주소로 캐시해 index.html 캐시를 덮어쓰지 않게 한다 */
  if (request.mode === 'navigate') {
    if (/\/guide\.html$/.test(url.pathname)) {
      event.respondWith(networkFirst(request));
      return;
    }
    event.respondWith(networkFirst(request, cacheKey('./index.html')));
    return;
  }

  /* 앱 셸(css·js·manifest) — v3 · 27차 네트워크 우선 (오프라인일 때만 캐시 폴백) */
  if (APP_SHELL.some((re) => re.test(url.pathname))) {
    event.respondWith(networkFirst(request));
    return;
  }

  /* 공용 카탈로그는 네트워크 우선 (오프라인일 때만 캐시 폴백) */
  if (NETWORK_FIRST.some((re) => re.test(url.pathname))) {
    event.respondWith(networkFirst(request));
    return;
  }

  /* 무거운 정적 이미지(배우 사진·좌석배치도·아이콘 등)는 기존처럼 캐시 우선 */
  event.respondWith(
    caches.match(request).then((hit) => {
      if (hit) return hit;
      return fetch(request).then((response) => {
        if (response && response.ok && response.type === 'basic') {
          const copy = response.clone();
          caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy)).catch(() => {});
        }
        return response;
      });
    })
  );
});
