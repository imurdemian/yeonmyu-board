-- ───────────────────────────────────────────────────────────────────────
-- 연뮤 정산판 v3 · 10차 — 시야 후기 공유 게시판 (Cloudflare D1 `yeonmyu-requests`)
--
-- `yeonmyu-notice` 워커가 이미 쓰는 D1 바인딩 `REQ_DB`(yeonmyu-requests)에 함께 둔다.
-- 표는 워커가 첫 요청 때 스스로 만들기도 한다(worker/src/index.js 의 sightDbEnsure —
-- 기존 `update_requests` 와 같은 방식). 대시보드 D1 → yeonmyu-requests → Console 에
-- 아래 문장을 붙여넣어도 같다.
--
-- 한 줄 = 한 사람이 한 좌석에서 남긴 시야 후기
--   id            `sr_…` 랜덤
--   show_id       작품 id (예: show_cat_k-pf305728)
--   show_title    작품명 (그때의 이름 그대로 · 익명 이름의 앞부분)
--   venue_id      공연장 id (없으면 NULL)
--   seat_key      좌석 키 (앱의 좌석 좌표·칩 키 · 같은 좌석을 묶는 값)
--   seat_label    좌석 표시 이름 (예: 1층 A구역 3열 5번)
--   seq           공연별 익명 번호 1, 2, 3… — `MAX(seq)+1` 을 INSERT 한 문장에서 원자적으로 발급
--   anon_name     익명 작성자 이름 `${show_title}${seq}` (예: 위키드1)
--   star_sight / star_seat / star_sound   별점 1~5
--   memo          시야 메모 (최대 10,000자 · 기본 '')
--   watched_badge 관극 카드에서 공유한 후기면 `YYMMDD` + `D`(낮)·`N`(밤)·`MD`, 단독 등록은 NULL
--   edit_key_hash 작성 기기 랜덤 editKey 의 SHA-256 hex (원본은 저장하지 않고 응답에도 넣지 않는다)
--   created_at / updated_at  ISO 8601 UTC
-- ───────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS sight_reviews (
  id            TEXT PRIMARY KEY,
  show_id       TEXT NOT NULL,
  show_title    TEXT NOT NULL,
  venue_id      TEXT,
  seat_key      TEXT NOT NULL,
  seat_label    TEXT NOT NULL,
  seq           INTEGER NOT NULL,
  anon_name     TEXT NOT NULL,
  star_sight    INTEGER NOT NULL,
  star_seat     INTEGER NOT NULL,
  star_sound    INTEGER NOT NULL,
  memo          TEXT NOT NULL DEFAULT '',
  watched_badge TEXT,
  edit_key_hash TEXT NOT NULL,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  UNIQUE (show_id, seq)
);

CREATE INDEX IF NOT EXISTS idx_sight_show_seat ON sight_reviews (show_id, seat_key, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sight_show ON sight_reviews (show_id);

-- ───────────────────────────────────────────────────────────────────────
-- v3 · 38차 — 시야 후기 사진 첨부(최대 3장 · 장당 150KB · 합계 400KB)
--   후기 본 표(sight_reviews)에 큰 data URL 을 섞지 않고 별도 표로 둔다.
--   `GET /sight/reviews` 목록은 `photoCount` 만 읽고(data URL 없음),
--   사진은 `GET /sight/reviews/:id/photos` 또는 `GET /sight/reviews?includePhotos=1` 로 받는다.
--   한 줄 = 사진 한 장
--     id          INTEGER PRIMARY KEY AUTOINCREMENT
--     review_id   sight_reviews.id
--     idx         사진 순서 0, 1, 2
--     mime        image/webp · image/jpeg · image/png
--     data_url    `data:<mime>;base64,…` (클라이언트가 보낸 data URL 그대로)
--     byte_size   base64 디코딩 바이트 수 (<= 153,600)
--     created_at  ISO 8601 UTC
--   UNIQUE(review_id, idx) 색인이 review_id 조회와 idx 순서를 함께 받쳐 준다.
--   후기 삭제(DELETE /sight/reviews/:id) 시 같은 트랜잭션(batch)으로 이 표의 행도 지운다.
-- ───────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS sight_review_photos (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  review_id  TEXT NOT NULL,
  idx        INTEGER NOT NULL,
  mime       TEXT NOT NULL,
  data_url   TEXT NOT NULL,
  byte_size  INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (review_id, idx)
);
