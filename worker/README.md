# ✨ 연뮤 정산판 중계 서버 (Cloudflare Worker)

웹앱이 부르는 작은 서버예요. ① `✨ 공지 자동 찾기` 가 X·공홈 공지를 대신 받아 본문 글과 이미지를 꺼내고, 이미지가 있으면 Gemini Flash 로 **회차(날짜·시간·출연진)·이벤트(이름·기간)** 를 구조화 JSON 으로 뽑아 줍니다. ② **56차부터 친구 관극 일정 공유**(Cloudflare D1)도 이 서버가 맡습니다.

라이브: `https://yeonmyu-relay.imurdemian-d67.workers.dev` (앱의 친구 일정 기본 주소)

## 만드는 법 (5줄)

1. Cloudflare 무료 계정으로 로그인 → `cd worker && npx wrangler@latest login && npx wrangler@latest deploy` (또는 대시보드 Workers → Create → 이 `src/index.js` 붙여넣기 → Deploy)
2. 나온 주소(`https://yeonmyu-relay.<내이름>.workers.dev`)를 복사
3. 이미지 속 글자까지 읽으려면 Google AI Studio 에서 Gemini 키를 받아 `npx wrangler@latest secret put GEMINI_API_KEY` 로 넣기(대시보드 Settings → Variables and Secrets 에 넣어도 같아요 · 없으면 링크 본문 글자만 읽습니다)
4. 웹앱 ⚙️ 설정 → **✨ 자동 등록 중계 서버 (Cloudflare Worker)** 에 주소를 붙여넣고 **연결 확인** → `연결됐어요` 확인
5. 무료 플랜으로 충분해요(하루 10만 요청 · 카드 등록 없음). 키는 이 서버에만 있고 웹앱·저장소에는 들어가지 않아요.

## 친구 일정 공유 — D1 준비 (56차)

```bash
npx wrangler@latest d1 create yeonmyu-friends        # 출력의 database_id 를 wrangler.toml 에
npx wrangler@latest d1 execute yeonmyu-friends --remote --file schema.sql
npx wrangler@latest deploy
```

대시보드로만 하려면 **Workers → yeonmyu-relay → Settings → Bindings → Add → D1 database**, Variable name `DB`, Database `yeonmyu-friends` 를 고르고, **D1 → yeonmyu-friends → Console** 에 `schema.sql` 의 CREATE 문을 붙여넣으면 됩니다.

`GET /health` 가 `hasFriendsDb: true` 면 준비 끝입니다. D1 이 없어도 서버는 뜨고, 친구 일정 경로만 `503` + 안내를 돌려줍니다(공지 자동 찾기는 그대로).

## 엔드포인트

- `GET /health` → `{ ok: true, hasVision, model, hasFriendsDb, hasRequestsDb, hasSightDb, hasSightPhotos, hasGithub, version }`
- `POST /analyze` — 입력 `{ showTitle, officialLinks[], noticeUrl?, imageBase64?, imageUrl?, text?, periodStart?, periodEnd?, castNames[]? }`
  → 출력 `{ ok, sourceUrl, rawText, visionText, images[], events[], performances[], deduped, visionAvailable, visionUsed, notes[], warnings[] }`
- `POST /analyze` · `mode: "stamp-board"` (55차) — 입력 `{ showTitle?, noticeUrl? | noticeText? | imageBase64? }`
  → 출력 `{ ok, showTitle, boardTitle, slots(1~30), milestones[{ at, label, count }], bonusNote, notes[], warnings[], visionModel }`
- **친구 일정 (56차 · D1 `friend_shares`)**
  - `POST /friends/share` — `{ shareCode?, writeKey?, nickname, events, contentHash? }`
    · 새 공유면 `shareCode`(14자 영숫자)·`writeKey`(32자)를 발급해 저장
    · 기존이면 `SHA-256(writeKey) === write_key_hash` 검증, `contentHash` 가 같으면 **UPDATE 를 건너뛰고** `{ ok: true, skipped: true, shareCode, updatedAt }`
  - `GET /friends/share/:code` → `{ ok, shareCode, nickname, updatedAt, events }` — `write_key_hash` 는 응답에 넣지 않습니다
  - `DELETE /friends/share` — `{ shareCode, writeKey }` 검증 후 행 즉시 삭제
  - `POST /friends/rotate` — `{ shareCode, writeKey }` 검증 후 새 `shareCode` 로 교체
  - `events` 는 `{ date, time, showId, showTitle, status }` 만 남깁니다(앱과 같은 규칙으로 **이중 정제**, `status` 는 `planned`·`booked` 만). 예매번호·예매자·금액·좌석·이미지·후기·메모는 받지도 저장하지도 않습니다.
- `POST /contribute-seatmap` (57차) — 입력 `{ showId, showSlug, showTitle, kind, label, vendor, grades, sourceUrl, note, imageBase64, mimeType }`
  → 출력 `{ ok, prUrl, prNumber, branch, fileName, imageUrl }`
  · 앱의 `✏️ 작품 정보` → `💺 좌석배치도 이미지 등록` 이 부릅니다. `imurdemian/yeonmyu-board` 에
    브랜치 + 이미지(`catalog/seatmaps/`) + 검수용 제보 JSON(`catalog/seatmap-requests/`) + PR 을 만듭니다.
  · `shows.json` 은 워커가 고치지 않습니다 — 저장소 Actions 가 PR 브랜치에서 반영합니다.
  · 오리진 확인 · `kind`(vendor/grade/vendor-grade) · `mimeType`(JPEG/PNG/WebP) · 이미지 2MB(base64)/1.5MB(원본) 상한 · 출처 링크는 http(s)만 · 작품명 필수.
- `POST /admin/catalog-patch` (68차) — 관리자 모드 편집 내용을 공용 DB 패치 파일로 커밋
- 그 밖의 경로는 404. 허용 주소(CORS)는 `https://imurdemian.github.io` · `http://localhost:*` · `http://127.0.0.1:*` 이고, `ALLOWED_ORIGINS` 환경변수로 더할 수 있어요(`GET, POST, PUT, DELETE, OPTIONS`).
- **시야 후기 공유 게시판 (v3 · 10차 · 2.11.0 · D1 `REQ_DB` 의 `sight_reviews` 표 · `schema-sight.sql` · v3 · 38차 `2.12.0` 사진 `sight_review_photos`)**
  - `GET /sight/summary?showId=…` → `{ ok, showId, seats:[{ seatKey, seatLabel, avg, avgSight, avgSeat, avgSound, count }], total, version }`
    · `avg` = (시야+좌석+음향)/3, 별점 평균은 모두 소수점 1자리
  - `GET /sight/reviews?showId=…&seatKey=…&page=1&limit=10[&includePhotos=1]` → `{ ok, showId, seatKey, items[], total, page, limit, totalPages, version }`
    · 최근순(`created_at DESC, seq DESC`) 10개/쪽 · `limit` 최대 50 · `seatKey` 를 빼면 작품 전체 · **`edit_key_hash` 는 어떤 응답에도 넣지 않는다**
    · **v3 · 38차**: item 에 `photoCount`(0~3). 기본 목록에는 data URL 을 넣지 않는다. `includePhotos=1` 이면 각 item 에 `photos: [{ id, idx, mime, dataUrl, byteSize }]` 를 함께 내려준다(이 쪽 후기들 사진을 한 번에 조회 · 사진 없는 후기는 `[]`)
  - `GET /sight/reviews/:id/photos` (v3 · 38차) → `{ ok, reviewId, count, photos: [{ id, idx, mime, dataUrl, byteSize }], version }` — 후기 한 건의 사진(최대 3장 · `idx` 0부터)
  - `POST /sight/reviews` — `{ showId, showTitle, venueId?, seatKey, seatLabel, starSight, starSeat, starSound, memo?, watchedBadge?, photos?, editKey }`
    → `{ ok, id, seq, anonName, createdAt, photoCount, version }` · 공연별 `seq = MAX(seq)+1` 을 INSERT 한 문장에서 원자 발급(동시 겹침은 `UNIQUE(show_id, seq)` 로 거절된 쪽이 재시도, 최대 8회) · `anonName` = `${showTitle}${seq}` · `photos` 는 생략·`[]` 허용(0~3장, data URL 문자열 배열). 후기와 사진은 한 `db.batch`(트랜잭션)로 저장
  - `PUT /sight/reviews/:id` — `X-Edit-Key` 헤더 또는 JSON `editKey` 검증(`SHA-256 === edit_key_hash`, 다르면 403). 바꿀 수 있는 칸: `starSight`·`starSeat`·`starSound`·`memo`·`seatKey`·`seatLabel`·`watchedBadge`·`photos`
    → `{ ok, id, seq, anonName, updatedAt, item, photoCount, version }`
    · **v3 · 38차**: `photos` 가 있으면 통째로 교체(`[]` → 전부 삭제), **생략(`undefined`)이면 기존 사진 유지**. `photos` 만 보내도 수정으로 받는다
  - `DELETE /sight/reviews/:id` — `X-Edit-Key` 헤더 또는 JSON `editKey` 검증 후 삭제 → `{ ok, deleted:true, id, seq, photosDeleted, version }` · 사진 행(`sight_review_photos`)도 같은 batch 로 함께 삭제
  - 검증: 별점 정수 1~5 · `memo` 최대 10,000자(기본 '') · `watchedBadge` 는 `YYMMDD`+`D`/`N`/`MD`(단독 등록은 `null`) · `editKey` 8~256자 · 요청 본문 720KB(v3 · 38차 128KB→720KB)
  - **사진 규칙(v3 · 38차)**: 후기당 **최대 3장**(400 · `reason:'bad-request'`, `field:'photos'`) · `photos` 는 **문자열 data URL 배열** (`data:image/webp;base64,…` · `image/jpeg` · `image/png`) · 장당 **150KB 이하** · 합계 **400KB 이하**(디코딩 바이트 기준, 초과 시 413 · `reason:'too-large'`) · base64 형식·매직 바이트(RIFF/WEBP · FF D8 FF · PNG 시그니처)까지 확인 · 본문이 720KB 를 넘으면 413. 권장 클라이언트: 긴 변 960px 이하 WebP(장당 40~80KB)
  - 표는 `yeonmyu-notice` 가 이미 쓰는 D1 `yeonmyu-requests`(`REQ_DB`)에 함께 둔다. `GET /health` 에 `hasSightDb`·`hasSightPhotos` 가 있다. 표가 없으면 첫 시야 요청 때 워커가 스스로 만든다(`sightDbEnsure`, `update_requests` 와 같은 방식 — 2.11.0 DB 에 `sight_review_photos` 가 없으면 여기서 함께 만든다).
  - CORS 허용 헤더에 `x-edit-key`, 메서드에 `PUT` 추가.

## 2.12.0 (v3 · 38차) — 시야 후기 사진 첨부(최대 3장) · `sight_review_photos`

- 표 `sight_review_photos`(`worker/schema-sight.sql`) — `id INTEGER PRIMARY KEY AUTOINCREMENT`·`review_id`·`idx`(0,1,2)·`mime`·`data_url`·`byte_size`·`created_at`, `UNIQUE(review_id, idx)`(색인이 `review_id` 조회·`idx` 순서를 받쳐 준다). 후기 본 표(`sight_reviews`)에는 사진을 섞지 않아 목록 조회가 가볍다.
- 경로 6개(+1): `GET /sight/reviews/:id/photos` 추가. `GET /sight/reviews` 는 item 에 `photoCount` 를 넣고 `includePhotos=1` 일 때만 `photos` 배열(최대 3장 data URL)을 붙인다. `POST`·`PUT`·`DELETE` 는 위 규칙대로 사진을 저장·교체·함께 삭제한다.
- `GET /health` 에 `hasSightPhotos` 추가(`hasSightDb` 도 유지). 사진 표는 `sightDbEnsure` 가 무중단 `CREATE TABLE IF NOT EXISTS` 로 만든다.
- 프런트엔드 UI(`시야` 탭·관극 카드 사진 첨부·표시)는 다음 차수에서 따로 올린다.

## 2.11.0 (v3 · 10차) — 시야 후기 공유 게시판

- 표 `sight_reviews`(`worker/schema-sight.sql`) — `show_id`·`seat_key`·`seq`(공연별 익명 번호, `UNIQUE(show_id, seq)`)·`anon_name`(`${show_title}${seq}`)·별점 3종(1~5)·`memo`(10,000자)·`watched_badge`(`YYMMDD`+`D`/`N`/`MD` 또는 NULL)·`edit_key_hash`·`created_at`·`updated_at`.
  인덱스 `idx_sight_show_seat(show_id, seat_key, created_at DESC)` · `idx_sight_show(show_id)`.
- 경로 5개: `GET /sight/summary` · `GET /sight/reviews` · `POST /sight/reviews` · `PUT /sight/reviews/:id` · `DELETE /sight/reviews/:id`.
- `GET /health` 에 `hasSightDb` 추가. 프런트엔드 UI(`시야` 탭·관극 카드 별점 개편)는 2·3단계에서 따로 올린다.

## 2.9.0 (68차) — 관리자 모드 편집 → 공용 DB 자동 반영

앱이 관리자 모드에서 작품 정보·이벤트·회차를 고칠 때 부르는 창구입니다.

| 경로 | 누가 | 하는 일 |
| --- | --- | --- |
| `POST /admin/catalog-patch` | 관리자(`X-Admin-Key`) | 바뀐 부분을 `catalog/patches/{시각}-{랜덤}.json` 으로 `main` 에 커밋 |

- 본문: `{ op, showId, showSlug, showTitle, payload }` — `op` 는 `upsert_show`·`upsert_events`·`delete_event`·`upsert_perfs`·`delete_perf`·`request_approved` 여섯 가지.
- 답: `{ ok: true, path, commitSha, commitUrl, message }` — 앱은 `공용 DB 반영을 시작했어요 (약 1~2분 내 전체 적용)` 토스트를 띄웁니다.
- `X-Admin-Key` 의 SHA-256 이 `ADMIN_KEY_HASH` 와 다르면 `403`, 본문이 240KB 를 넘으면 `413`, GitHub 쓰기가 막히면 `502`.
- 워커는 `shows.json`(4.3MB) 을 **절대 건드리지 않습니다** — 합치는 일은 저장소 Actions `.github/workflows/apply-admin-patch.yml` → `scripts/apply-admin-patches.mjs` 가 합니다.



앱의 `📮 업데이트 요청`(달력 위) · `📮 이벤트 업데이트 요청`(공연정보) 이 부르는 창구입니다.

| 경로 | 누가 | 하는 일 |
| --- | --- | --- |
| `POST /requests/submit` | 누구나 | 요청 접수 + 자동 검증(중복 → 공용 DB 대조 → 링크 내용 대조) |
| `GET /requests/list?status=pending,needs_review` | 관리자 | 요청 목록 + 상태별 개수(이미지 본문 제외, `hasImage` 만) |
| `GET /requests/item?id=` | 관리자 | 한 건(첨부 이미지 data URL 포함) |
| `POST /requests/decide` `{id, action: approve\|reject\|applied, by}` | 관리자 | 승인·반려·반영완료 기록(자동 후보는 승인 시 공용 DB 패치까지 커밋) |
| `DELETE /requests/item?id=` | 관리자 | 요청 지우기(시험 데이터 정리) |
| `GET /requests/export?status=approved` | 관리자 | 승인분 JSON(공용 DB 반영용) |
| `POST /requests/candidate` | 관리자 · 수집기 | **자동 수집 후보**를 검수 대기(`needs_review`)로 등록 (70차) |

- **70차 — `source` 필터**: `GET /requests/list?...&source=auto` 면 자동 수집 후보만, `source=user` 면 사용자 제보만. `autoPending`(대기 중인 자동 후보 수)을 함께 답합니다.
- **70차 — 수집기 키**: `POST /requests/candidate` 는 `X-Admin-Key` 또는 `X-Collector-Key`(`COLLECTOR_KEY` 시크릿)로 부를 수 있습니다. 둘 다 없으면 `403`.
- **70차 — 후보 본문**: `{ showId?, showTitle, noticeUrl, imageDataUrl?, periodStart?, periodEnd?, events[], performances[], roles?, castRoles?, collector?, memo? }`. 같은 원문·같은 작품의 후보가 대기·승인 상태로 있으면 `409 {code:"duplicate", id}`.
- **70차 — 후보 승인**: `POST /requests/decide {action:"approve"}` 이고 그 행에 `payload` 가 있으면 워커가 직접 `upsert_events`·`upsert_perfs`·`request_approved` 패치를 커밋합니다(답의 `applied.commits`). 하나라도 실패하면 **상태를 바꾸지 않고** `502`·`503` 으로 알립니다.

```bash
# 자동 수집기·비서가 후보를 올릴 때 (예하)
curl -sS -X POST https://yeonmyu-notice.imurdemian.workers.dev/requests/candidate \
  -H "X-Collector-Key: $COLLECTOR_KEY" -H 'content-type: application/json' \
  -d '{"showId":"show_cat_k-pf305728","showTitle":"두 번째 아이",
       "noticeUrl":"https://x.com/secondchild_play/status/1234567890",
       "performances":[{"date":"2027-01-12","time":"19:30","cast":["김도현"]}],
       "events":[],"collector":"예하","memo":"12/17 X 공계 스캔"}'
# → {"ok":true,"id":"req_…","status":"needs_review","counts":{…}}
# 같은 원문·같은 작품이 이미 있으면 409 {code:"duplicate", id} — 새 후보만 올리면 됩니다.
```

- 관리자 경로는 헤더 `X-Admin-Key` 의 SHA-256 이 시크릿 `ADMIN_KEY_HASH` 와 같을 때만 답합니다(아니면 `403`). 목록·이미지는 사용자에게 열리지 않습니다.
- **검증 ①중복**: 같은 `notice_url` 또는 같은 `fingerprint` 가 `rejected` 가 아닌 상태로 있으면 `409 {code:"duplicate"}`.
- **검증 ②공용 DB**: `catalog/notice-index.json`(공지 주소 4,532 · 작품명 3,072, 매일 갱신)과 대조합니다. 4.3MB `shows.json` 은 무료 CPU(10ms)로 파싱할 수 없어 **색인 파일만** 받습니다.
- **검증 ③링크 내용**: X 개별 글은 FxTwitter/VxTwitter(oembed 폴백), 그 밖은 페이지 제목·본문을 읽어 Gemini(생각 끄고 짧은 JSON)로 요청 내용과 비교합니다. Gemini 를 못 쓰면(무료 한도 `429` 등) **규칙 판단**으로 넘어갑니다 — 본문에 요청한 작품명이 있으면 같은 사안, 본문이 다른 작품을 이름으로 지목(`〈…〉`·`'…'`·`뮤지컬 X`)하는데 요청한 작품명은 없으면 다른 사안, 그 밖에는 판단 보류. `same:false` + `confidence:"high"` 일 때만 `422 {code:"mismatch"}`. 읽지 못했거나 불분명하면 접수합니다.
- **저장**: `show_register`·`event_update`·`perf_add` 는 `pending`, `other` 는 판단이 분명할 때만 `pending` 아니면 `needs_review`.
- **안내 문구**: 세 분류 `정보 제공 감사합니다! 요청하신 내용은 매일 오전 6시, 오후 6시, 자정에 순차적으로 검토·반영됩니다.` · 기타 `정보 제공 감사합니다! 기타 요청은 내용 확인 후 반영 여부가 결정되며, 확인에 충분한 시간이 소요될 수 있습니다.`
- `/health` 에 `hasRequestsDb` 추가, `version` `2.8.0`.
- `version` `2.9.0`(68차) — `/admin/catalog-patch` 추가.
- `version` `2.10.0`(70차) — 공지 판독: 연도 추론·요일 대조·티켓오픈 제외·회차표 판독 모드(`thinkingBudget 1024`, 응답에 `visionMode`). 요청함: `POST /requests/candidate` · `source` 필터 · `payload`/`source`/`collector` 칸 · 후보 승인 시 패치 3건 커밋.
- 표는 `worker/schema-requests.sql`(`update_requests`). 표가 없으면 첫 요청 때 스스로 만듭니다. **70차에 더한 칸(`payload`·`source`·`collector`)은 워커가 `ALTER TABLE` 로 스스로 더합니다**(이미 있으면 그 오류만 무시).

```bash
npx wrangler@latest d1 create yeonmyu-requests
npx wrangler@latest d1 execute yeonmyu-requests --remote --file worker/schema-requests.sql
npx wrangler@latest secret put ADMIN_KEY_HASH     # 관리자 키의 SHA-256
npx wrangler@latest secret put COLLECTOR_KEY      # 70차 — 자동 수집기·비서가 후보를 올릴 때 쓰는 키(선택)
npx wrangler@latest deploy                        # 또는 REST: python3 scratch/cf-deploy/deploy65.py
```

## 2.7.0 (57차) — 좌석배치도 제보 → GitHub PR

- **`POST /contribute-seatmap` 추가**: 앱에서 올린 좌석배치도 이미지를 `imurdemian/yeonmyu-board` 의 **PR** 로 만듭니다.
  시크릿 `GITHUB_TOKEN`(저장소 1개 한정 fine-grained 토큰 · Contents/Pull requests 쓰기 · 90일)을 씁니다.
- **워커는 shows.json 을 건드리지 않습니다**: 4.3MB 파일의 base64 인코딩만으로 Workers 무료 CPU(요청당 10ms)를 넘겨 1102 가 납니다.
  그래서 워커는 ①브랜치 ②이미지 ③제보 JSON ④PR 까지만 하고, 저장소의
  `.github/workflows/apply-seatmap-request.yml` → `scripts/apply-seatmap-requests.mjs` 가 PR 브랜치에서
  `catalog/shows.json` 의 `seatMapImages` 에 항목을 더한 뒤 제보 파일을 지웁니다(PR = 이미지 + shows.json 변경).
- 2.6.0(친구 일정 공유)을 그대로 포함합니다. D1 바인딩(`DB`)이 없으면 `/friends/*` 만 503 이고 나머지는 그대로 돕니다.

## 2.6.0 (56차) — 친구 관극 일정 공유 (D1)

- D1 바인딩 `DB` / `yeonmyu-friends`, 표는 `schema.sql` 의 `friend_shares`(share_code · write_key_hash · nickname · payload_json · content_hash · updated_at · created_at).
- 읽기는 공유 코드만으로, 쓰기는 쓰기 키(원본은 저장하지 않고 **SHA-256 해시만**)로 됩니다.
- `contentHash` 가 지난번과 같으면 D1 `UPDATE` 를 생략해 **무료 쓰기 한도(하루 10만 줄)** 를 아낍니다.
- `/health` 에 `hasFriendsDb` 추가. CORS 허용 메서드에 `DELETE` 추가.
- 단위 시험: `test/friends-worker.html`(Mock D1 · 48건) — 개인정보 미포함·화이트리스트·skipped·쓰기 키 검증·재발급·삭제·CORS.

## 2.5.5 (55차 보완) — 혜택 수량(count) · 판독 재시도

- `stamp-board` 의 `milestones` 에 **`count`(혜택 수량, 1~20)** 를 더했습니다. 라벨에 `2매`·`2장` 이 있으면 그 숫자를, 없으면 1을 돌려줍니다.
- Gemini 응답 시간 편차가 커서(같은 사진이 3초·28초·60초 초과) **시간 초과·503 이면 한 번 더** 판독합니다(회당 45초). 판독은 `thinkingBudget: 0`·`maxOutputTokens: 512` 로 짧게 받습니다(모델이 이 설정을 거절하면 400 → 설정 없이 한 번 더).
- **일반 공지 판독도 재시도**: `/analyze` 의 이미지 판독이 55초 안에 끝나지 않으면 한 번 더 시도합니다(전체 60초 안에서). 그래도 실패하면 예전처럼 경고만 남기고 글자·링크만으로 이어 갑니다.
- **모델 폴백**: 무료 한도(429)·5xx 면 다음 모델(`gemini-3.5-flash` → `gemini-3.6-flash` → `gemini-flash-latest`)로 넘어갑니다. 모델 전환은 80초까지만 기다리고, 그래도 안 되면 `1~2분 뒤 다시 시도` 안내(`reason: "busy"`)를 돌려줍니다.

## 2.5.0 (55차) — 재관람 도장판 판독 · 공지 이미지의 날짜별 회차

- **`mode: "stamp-board"` 추가**: 재관람 카드·도장판 안내 이미지에서 **작품명·도장판 이름·도장 칸 수(1~30)·혜택 구간·특이사항**을 뽑아 돌려줍니다. 웹앱의 `도장판 만들기·수정` 모달이 이미지를 고르면 바로 부릅니다(이미지는 도장판 이미지로 앱에도 저장).
- **`visionText` 추가**: `/analyze` 가 이미지에서 옮긴 **공지 핵심 줄**을 함께 돌려줍니다. 웹앱은 이 글로 날짜·회차를 글자 파서로 한 번 더 맞춥니다.
- **비전 프롬프트의 `timeText` 지시**: `12.24 20:00, 12.25 15:00, 19:00, 12.26 15:00` 처럼 **날짜별 회차 시각을 그대로** 적고 `20:00~15:00` 처럼 뭉개지 않도록 했습니다.
- 재관람 카드 공지 사진은 해상도가 커서 판독 상한을 60초(`STAMP_VISION_TIMEOUT`)로 두었습니다(45초에서 끊기던 것).

## 2.4.2 (32차 보완) — 공지 작품명 비교 — 비전 모델을 지금 열려 있는 것으로

- 공지에 적힌 작품 이름 비교를 영문·괄호·띄어쓰기 차이를 무시하도록 고쳤습니다(`BROKEN NUMBERS : 브로큰 넘버스` 를 다른 작품으로 경고하던 것).
- `gemini-2.5-flash`·`gemini-2.0-flash` 가 `404 This model ... is no longer available to new users` 로 막혀, 이미지 글자 읽기가 늘 실패했습니다. `gemini-3.5-flash`(기본) → `gemini-3.6-flash` → `gemini-flash-latest` 로 바꿨습니다. `/health` 의 `model` 도 `gemini-3.5-flash` 로 나옵니다.

## 2.4.0 (32차) — X 개별 글에서 사진까지 · 계정 스캔 재시도

- **버그 수정**: FxTwitter(`api.fxtwitter.com`)·VxTwitter(`api.vxtwitter.com`)는 **User-Agent 없는 요청에 `401`** 을 돌려줍니다. Cloudflare Workers 의 `fetch` 는 기본으로 UA 를 보내지 않아 31차까지 이 두 경로가 늘 실패했고, 개별 트윗 링크는 `oembed` 로 떨어져 **사진(캐스팅표)을 읽지 못했습니다**. 이제 UA·`accept-language` 를 붙이고 `/<계정>/status/<번호>` 주소를 먼저 시도합니다 → 트윗 글 + 첨부 사진 주소를 받아 Gemini 비전까지 이어집니다.
- **계정 스캔**: `syndication.twitter.com` 은 **Cloudflare 공유 IP 에서 `429`** 가 잦습니다(2026-12-15 실측 — 같은 주소·같은 UA 가 일반 회선에서는 `200`). 잠깐 쉬었다(0 · 0.7 · 1.8초) 다시 두드려 보고, 그래도 막히면 `hint` 로 **공지 트윗 링크를 넣어 달라**고 안내합니다.
- **비전 모델 교체**: `gemini-2.5-flash`·`gemini-2.0-flash` 는 2026-12-15 실측에서 `404 no longer available to new users` 로 거절됩니다(모델 목록에는 남아 있음). 지금 열려 있는 `gemini-3.5-flash` → `gemini-3.6-flash` → `gemini-flash-latest` 순으로 시도합니다 — 공식 캐스팅 공지 이미지에서 날짜·배우 표를 정확히 읽는 것을 확인했습니다.
- Nitter 계열은 X 의 법적 요구로 사실상 종료됐고(`nitter.net` 공지 · `xcancel.com` 451 · `lightbrd.com` 403 · `nitter.tiekoetter.com` 봇 검사), `r.jina.ai` 는 Cloudflare 에서 `429` 입니다 — **계정 타임라인을 대신 읽어 줄 공개 경로는 현재 없습니다**. 그래서 매일 도는 GitHub Actions 수집(`scripts/sync-extras.mjs`)이 **뮤지컬 모아 캐스팅 JSON** 으로 그 자리를 메웁니다.


비전과 글자 파서가 **같은 이벤트·회차를 두 번** 담아 오면 서버에서 먼저 1건으로 합칩니다.
제목이 같거나, 짧은 제목이 긴 제목에 들어 있거나(`[공지]`·`안내` 같은 앞뒤 표기 차이), 기간이 겹치며 핵심 낱말이 절반 이상 겹치면 같은 이벤트로 봅니다.
`1차`·`2차`처럼 **차수 표기가 다르면 다른 이벤트**로 남깁니다. 같은 날짜·시간 회차는 **출연진이 더 많은 쪽** 하나만 남기고,
이벤트는 비어 있는 칸(설명·장소·시간)을 채웁니다. 합친 건수는 응답의 `deduped` 로 돌려줍니다.
