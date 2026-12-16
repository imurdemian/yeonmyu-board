-- ───────────────────────────────────────────────────────────────────────
-- 연뮤 정산판 v2 · 56차 — 친구 관극 일정 공유 (Cloudflare D1)
--
-- 만드는 법
--   npx wrangler@latest d1 create yeonmyu-friends
--     → 출력에 나오는 database_id 를 worker/wrangler.toml 의 [[d1_databases]] 에 넣는다
--   npx wrangler@latest d1 execute yeonmyu-friends --remote --file worker/schema.sql
--   (대시보드 D1 → yeonmyu-friends → Console 에 아래 CREATE 문을 붙여넣어도 같다)
--
-- 한 줄 = 한 사람의 공유
--   share_code     친구에게 주는 코드(읽기용, 12~16자 영숫자)
--   write_key_hash 쓰기 키의 SHA-256 — 원본 키는 서버·DB 어디에도 저장하지 않는다
--   nickname       친구 달력에 보일 별명
--   payload_json   화이트리스트 필드만 담은 일정 배열(날짜·시간·작품명·상태)
--   content_hash   내용 지문 — 같으면 UPDATE 를 건너뛰어 무료 쓰기 한도를 아낀다
--   updated_at / created_at
-- ───────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS friend_shares (
  share_code     TEXT PRIMARY KEY,
  write_key_hash TEXT NOT NULL,
  nickname       TEXT NOT NULL DEFAULT '',
  payload_json   TEXT NOT NULL,
  content_hash   TEXT NOT NULL,
  updated_at     TEXT NOT NULL,
  created_at     TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_friend_shares_updated_at ON friend_shares (updated_at);
