-- ───────────────────────────────────────────────────────────────────────
-- 연뮤 정산판 v2 · 65차 — 이벤트 업데이트 요청 (Cloudflare D1 `yeonmyu-requests`)
--
-- 만드는 법 (대시보드로만 하려면 D1 → yeonmyu-requests → Console 에 아래 문장을 붙여넣기)
--   npx wrangler@latest d1 create yeonmyu-requests
--     → 출력의 database_id 를 worker/wrangler.toml 의 REQ_DB 항목에 넣는다
--   npx wrangler@latest d1 execute yeonmyu-requests --remote --file worker/schema-requests.sql
--
-- 한 줄 = 한 사람의 요청
--   category      show_register | event_update | perf_add | other
--   notice_url    공지 주소(정규화 — 끝 슬래시·추적 파라미터·# 제거, 호스트 소문자)
--   image_data_url 공지 캡처(앱이 1000px JPEG 로 줄여 보낸 data URL · 없으면 NULL)
--   memo          기타 요청의 내용(최대 100자)
--   fingerprint   중복 판별용 SHA-256(분류·작품·공지주소·메모)
--   status        pending | needs_review | approved | rejected | applied
--   review_reason 자동 검수 메모 또는 관리자 처리 사유
--   approved_by   승인자, applied_at 반영 시각
-- ───────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS update_requests (
  id             TEXT PRIMARY KEY,
  category       TEXT NOT NULL,
  show_id        TEXT,
  show_title     TEXT,
  notice_url     TEXT NOT NULL,
  image_data_url TEXT,
  memo           TEXT,
  fingerprint    TEXT NOT NULL,
  status         TEXT NOT NULL,
  review_reason  TEXT,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL,
  approved_by    TEXT,
  applied_at     TEXT
);

CREATE INDEX IF NOT EXISTS idx_update_requests_status ON update_requests (status, created_at);
CREATE INDEX IF NOT EXISTS idx_update_requests_notice ON update_requests (notice_url);
CREATE INDEX IF NOT EXISTS idx_update_requests_fp ON update_requests (fingerprint);
