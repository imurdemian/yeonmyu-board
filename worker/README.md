# ✨ 연뮤 정산판 중계 서버 (Cloudflare Worker)

웹앱의 `✨ 공지 자동 찾기` 가 부르는 작은 서버예요. X·공홈 공지를 서버에서 대신 받아 본문 글과 이미지를 꺼내고, 이미지가 있으면 Gemini Flash 로 **회차(날짜·시간·출연진)·이벤트(이름·기간)** 를 구조화 JSON 으로 뽑아 줍니다. 서버는 아무것도 저장하지 않아요.

## 만드는 법 (5줄)

1. Cloudflare 무료 계정으로 로그인 → `cd worker && npx wrangler@latest login && npx wrangler@latest deploy` (또는 대시보드 Workers → Create → 이 `src/index.js` 붙여넣기 → Deploy)
2. 나온 주소(`https://yeonmyu-notice.<내이름>.workers.dev`)를 복사
3. 이미지 속 글자까지 읽으려면 Google AI Studio 에서 Gemini 키를 받아 `npx wrangler@latest secret put GEMINI_API_KEY` 로 넣기(대시보드 Settings → Variables and Secrets 에 넣어도 같아요 · 없으면 링크 본문 글자만 읽습니다)
4. 웹앱 ⚙️ 설정 → **✨ 자동 등록 중계 서버 (Cloudflare Worker)** 에 주소를 붙여넣고 **연결 확인** → `연결됐어요` 확인
5. 무료 플랜으로 충분해요(하루 10만 요청 · 카드 등록 없음). 키는 이 서버에만 있고 웹앱·저장소에는 들어가지 않아요.

## 엔드포인트

- `GET /health` → `{ ok: true, hasVision: true|false, model, version }`
- `POST /analyze` — 입력 `{ showTitle, officialLinks[], noticeUrl?, imageBase64?, imageUrl?, text?, periodStart?, periodEnd?, castNames[]? }`
  → 출력 `{ ok, sourceUrl, rawText, images[], events[], performances[], visionAvailable, visionUsed, notes[], warnings[] }`
- 그 밖의 경로는 404. 허용 주소(CORS)는 `https://imurdemian.github.io` · `http://localhost:*` · `http://127.0.0.1:*` 이고, `ALLOWED_ORIGINS` 환경변수로 더할 수 있어요.
