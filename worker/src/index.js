/* =========================================================================
   연뮤 정산판 v2 · 2단계 중계 서버 (Cloudflare Worker)
   -------------------------------------------------------------------------
   웹앱이 부르는 작은 서버입니다.

     1) GET    /health        — 살아 있는지, 이미지 글자 읽기(비전)·친구 일정
                                저장소(D1)·GitHub 연결이 됐는지 알린다.
     2) POST   /analyze       — 공지 링크(X·공홈)를 대신 받아 본문 글과 이미지
                                주소를 꺼내고, Gemini Flash 비전으로 회차·이벤트를 뽑는다.
     3) 친구 일정 공유 (56차 · D1 `friend_shares`)
        POST   /friends/share      — 내 일정 올리기(새 공유면 shareCode·writeKey 발급)
        GET    /friends/share/:code — 친구 일정 읽기(쓰기 키는 절대 내보내지 않는다)
        DELETE /friends/share      — 공유 끄기(행 즉시 삭제)
        POST   /friends/rotate     — 공유 코드 재발급
     4) POST   /contribute-seatmap — 앱에서 올린 좌석배치도를 저장소 PR 로 올린다(57차)
     5) 시야 후기 공유 게시판 (v3 · 10차 · D1 `sight_reviews` · v3 · 38차 사진 `sight_review_photos`)
        GET    /sight/summary?showId=…          — 좌석별 평균 별점·개수
        GET    /sight/reviews?showId=…&seatKey=…&page=1&limit=10[&includePhotos=1] — 최근순 10개/쪽
        GET    /sight/reviews/:id/photos        — 후기 한 건의 사진(최대 3장 · data URL)
        POST   /sight/reviews                   — 후기 등록(공연별 익명 번호 원자 발급 · 사진 최대 3장)
        PUT    /sight/reviews/:id               — 후기 수정(editKey 해시 검증 · photos 주면 교체 · showId 주면 show_id·show_title·venue_id 이관)
        DELETE /sight/reviews/:id               — 후기 삭제(editKey 해시 검증 · 사진 행도 함께 삭제)
     6) 그 밖의 경로는 404.

   브라우저에서 직접 못 읽는 이유(2026-12-14 실측)
     · X·공홈 페이지는 CORS 를 열어 두지 않아 `fetch` 가 막힌다.
     · pbs.twimg.com 이미지도 브라우저에서는 CORS 로 막힌다.
     · Gemini 키를 웹앱(공개 저장소)에 넣으면 누구나 볼 수 있다.
   그래서 키는 이 서버의 시크릿(`GEMINI_API_KEY`)에만 두고, 웹앱은 서버 주소만 안다.

   저장하는 것은 **친구와 나누기로 한 관극 일정뿐**이다(날짜·시간·작품명·상태).
   예매번호·예매자·금액·좌석·이미지·후기·메모는 받지도 저장하지도 않는다.
   쓰기 권한은 writeKey 의 SHA-256 해시만 두고, 읽기는 shareCode 만으로 된다.
   ========================================================================= */

const VERSION = '2.14.0';
const DEFAULT_ORIGIN = 'https://imurdemian.github.io';
const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/i;
const FETCH_TIMEOUT = 12000;
const VISION_TIMEOUT = 110000;  // 58차 — 느릴 때 70초를 넘기고, 무료 한도가 빠진 모델로 넘어가면 2분까지 걸린다(앱은 150초 기다린다)
const STAMP_VISION_TIMEOUT = 45000;   // 재관람 카드 판독 한 번에 기다리는 시간(두 번까지 시도)
const MAX_TEXT = 20000;          // 공지 본문 글자 상한
const MAX_HTML = 900000;         // 받아 오는 HTML 상한
const MAX_IMAGES = 4;            // 비전에 넘기는 이미지 장수 상한
const MAX_PROFILE_POSTS = 5;     // 프로필 스캔에서 쓰는 최근 글 상한
const PROFILE_LOOKBACK_DAYS = 240;
const MAX_IMAGE_BYTES = 5000000; // 이미지 한 장 상한(약 5MB)
const MAX_ROWS = 300;            // 회차·이벤트 행 상한

/* ── 56차 · 친구 일정 공유 (D1) ────────────────────────────────────── */
const FRIEND_MAX_BODY = 96 * 1024;   // 요청 본문 상한(약 96KB)
const FRIEND_MAX_EVENTS = 400;       // 한 사람이 공유하는 일정 수 상한
const FRIEND_NICK_MAX = 24;
const FRIEND_SHOW_ID_MAX = 80;
const FRIEND_SHOW_TITLE_MAX = 120;
const FRIEND_STATUSES = ['planned', 'booked'];
/* 공유 코드·쓰기 키에 쓰는 글자 — 0/O·1/I 처럼 눈으로 헷갈리는 글자는 뺀다 */
const FRIEND_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const FRIEND_CODE_LEN = 14;          // 12~16자 영숫자
const FRIEND_WRITE_KEY_LEN = 32;     // 32자 랜덤
const FRIEND_CODE_RE = /^[A-Z0-9]{8,24}$/; // 읽을 때는 너그럽게
/* 2026-12-15 실측 — `gemini-2.5-flash`·`gemini-2.0-flash` 는 "no longer available to
   new users" 404 로 거절된다(모델 목록에는 남아 있어도 호출은 안 된다). 지금 열려 있는
   모델로 바꾸고, 하나가 막히면 다음 모델로 넘어가게 둔다. */
const DEFAULT_MODELS = ['gemini-3.5-flash', 'gemini-3.6-flash', 'gemini-flash-latest'];

/* ── CORS ───────────────────────────────────────────────────────────── */
function allowedOrigins(env) {
  const extra = String((env && env.ALLOWED_ORIGINS) || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return [DEFAULT_ORIGIN, ...extra];
}

function corsHeaders(origin, env) {
  const list = allowedOrigins(env);
  const ok = !!origin && (list.includes(origin) || LOCAL_ORIGIN.test(origin));
  const h = {
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'content-type, x-admin-key, x-collector-key, x-edit-key',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
  if (ok) h['Access-Control-Allow-Origin'] = origin;
  return h;
}

function json(data, status = 200, origin = '', env = null) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...corsHeaders(origin, env),
    },
  });
}

/* ── 작은 도우미 ────────────────────────────────────────────────────── */
const str = (v) => String(v == null ? '' : v).trim();
const pad2 = (n) => String(n).padStart(2, '0');

function isoOf(y, m, d) {
  if (!(m >= 1 && m <= 12) || !(d >= 1 && d <= 31)) return '';
  return `${y}-${pad2(m)}-${pad2(d)}`;
}

function dayOf(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str(iso));
  if (!m) return null;
  const d = new Date(`${m[1]}-${m[2]}-${m[3]}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  /* 2월 30일 같은 값은 Date 가 다음 달로 넘겨 버린다 — 되돌려 확인한다 */
  if (d.getUTCDate() !== Number(m[3])) return null;
  return d;
}

function isoAdd(iso, days) {
  const d = dayOf(iso);
  if (!d) return '';
  d.setUTCDate(d.getUTCDate() + days);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

function normTime(value) {
  const s = str(value);
  let m = /^(\d{1,2})\s*[:：]\s*(\d{2})$/.exec(s);
  if (m) {
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (h <= 24 && min <= 59) return `${pad2(h)}:${pad2(min)}`;
    return '';
  }
  m = /^(\d{1,2})\s*시$/.exec(s);
  if (m) {
    const h = Number(m[1]);
    if (h <= 24) return `${pad2(h)}:00`;
  }
  return '';
}

const HTML_ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…',
  mdash: '—', ndash: '–', middot: '·', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”',
};

function decodeEntities(text) {
  return String(text || '').replace(/&(#[0-9]+|#x[0-9a-f]+|[a-z][a-z0-9]*);/gi, (all, code) => {
    if (code[0] === '#') {
      const n = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : all;
    }
    const hit = HTML_ENTITIES[code.toLowerCase()];
    return hit != null ? hit : all;
  });
}

function toBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let out = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    out += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  }
  return btoa(out);
}

/* ── 주소 안전 검사 (다른 곳을 찔러 보는 요청을 막는다) ─────────────── */
function isSafeUrl(raw) {
  let url;
  try { url = new URL(str(raw)); } catch (_) { return false; }
  if (!/^https?:$/.test(url.protocol)) return false;
  if (url.username || url.password) return false;
  const host = url.hostname.toLowerCase();
  if (!host || !host.includes('.')) return false;
  if (/(^|\.)(localhost|local|internal|home\.arpa)$/.test(host)) return false;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    const p = host.split('.').map(Number);
    if (p[0] === 0 || p[0] === 10 || p[0] === 127) return false;
    if (p[0] === 169 && p[1] === 254) return false;
    if (p[0] === 192 && p[1] === 168) return false;
    if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return false;
    if (p[0] === 100 && p[1] >= 64 && p[1] <= 127) return false;
    return true;
  }
  if (host.startsWith('[') || host.includes(':')) return false; // IPv6 리터럴
  return true;
}

async function fetchWithTimeout(url, opts = {}, ms = FETCH_TIMEOUT) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...opts, signal: ctrl.signal, redirect: 'follow' });
  } finally {
    clearTimeout(timer);
  }
}

/* ── X(트위터) 게시물 주소 ──────────────────────────────────────────── */
function xStatusOf(raw) {
  let url;
  try { url = new URL(str(raw)); } catch (_) { return null; }
  const host = url.hostname.toLowerCase().replace(/^(www|mobile)\./, '');
  if (host !== 'x.com' && host !== 'twitter.com') return null;
  const m = url.pathname.match(/\/status(?:es)?\/(\d+)/);
  if (!m) return null;
  /* 계정 이름이 있으면 함께 돌려준다 — FxTwitter 는 `/i/status/…` 보다
     `/<계정>/status/…` 를 안정적으로 받아 준다(32차). */
  const h = url.pathname.match(/^\/([A-Za-z0-9_]{1,15})\/status(?:es)?\/\d+/);
  return { id: m[1], handle: h ? h[1] : '', url: `https://x.com/i/status/${m[1]}`, original: url.href };
}

/* X 글을 대신 읽어 주는 공개 API(FxTwitter·VxTwitter)는 **User-Agent 가 없으면 401** 을 준다.
   Cloudflare Workers 의 fetch 는 기본으로 UA 를 보내지 않아, 31차까지 이 경로가 늘 401 로
   실패하고 oembed(글자만·사진 없음)로 떨어졌다. 32차 실측 — 같은 주소가 UA 없이는 401,
   UA 를 붙이면 200 이다. */
const X_API_HEADERS = {
  accept: 'application/json',
  'accept-language': 'ko-KR,ko;q=0.9',
  'user-agent': 'Mozilla/5.0 (compatible; yeonmyu-notice/2.4; +https://github.com/imurdemian/yeonmyu-board)',
};

/* pbs.twimg.com 은 `?name=orig` 로 받아야 글자가 덜 뭉개진다 */
function origImageUrl(raw) {
  const url = str(raw);
  if (!url) return '';
  if (/^https:\/\/pbs\.twimg\.com\//i.test(url)) {
    /* 32차 — `?name=small`·`&name=medium` 처럼 이미 크기 표시가 붙어 있으면 orig 로 바꾼다 */
    if (/[?&]name=(?!orig)/.test(url)) return url.replace(/([?&])name=[^&]*/i, '$1name=orig');
    if (!/[?&]name=/.test(url)) return `${url}?name=orig`;
  }
  return url;
}

function describeFxTweet(payload) {
  const tweet = payload && payload.tweet;
  if (!tweet) return null;
  const media = tweet.media || {};
  const photos = Array.isArray(media.photos)
    ? media.photos
    : (Array.isArray(media.all) ? media.all : []).filter((m) => m && (m.type === 'photo' || m.type === 'image'));
  const images = photos
    .map((p) => ({ url: origImageUrl(p && p.url), width: (p && p.width) || null, height: (p && p.height) || null }))
    .filter((p) => p.url);
  return {
    text: str(tweet.text || tweet.raw_text),
    author: (tweet.author && (tweet.author.name || tweet.author.screen_name)) || '',
    images,
  };
}

function describeVxTweet(payload) {
  if (!payload || (!payload.text && !payload.media_extended && !payload.mediaURLs)) return null;
  const list = Array.isArray(payload.media_extended) && payload.media_extended.length
    ? payload.media_extended
    : (payload.mediaURLs || []).map((url) => ({ url }));
  const images = list
    .filter((m) => m && (!m.type || m.type === 'image' || m.type === 'photo'))
    .map((m) => ({ url: origImageUrl(m.url), width: (m.size && m.size.width) || null, height: (m.size && m.size.height) || null }))
    .filter((m) => m.url);
  return {
    text: str(payload.text),
    author: str(payload.user_name || payload.user_screen_name),
    images,
  };
}

/* oembed 의 blockquote HTML → 글자 (사진·짧은 링크는 뺀다) */
function tweetHtmlToText(html) {
  const block = str(html);
  const body = (block.match(/<p[^>]*>([\s\S]*?)<\/p>/i) || [null, block])[1];
  const text = body
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<a [^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (all, href, label) => {
      if (/pic\.twitter\.com|\/\/t\.co\//i.test(href) || /\/hashtag\//i.test(href)) return '';
      return label;
    })
    .replace(/<[^>]+>/g, '');
  return decodeEntities(text)
    .replace(/pic\.twitter\.com\/\S+/gi, '')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function readXPost(info) {
  const tried = [];
  const fxUrls = [];
  if (info.handle) fxUrls.push({ name: 'fxtwitter:handle', url: `https://api.fxtwitter.com/${info.handle}/status/${info.id}` });
  fxUrls.push({ name: 'fxtwitter', url: `https://api.fxtwitter.com/i/status/${info.id}` });
  const apis = [
    ...fxUrls.map((x) => ({ ...x, describe: describeFxTweet })),
    { name: 'vxtwitter', url: `https://api.vxtwitter.com/i/status/${info.id}`, describe: describeVxTweet },
  ];
  for (const api of apis) {
    try {
      const res = await fetchWithTimeout(api.url, { headers: X_API_HEADERS });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const got = api.describe(await res.json());
      if (got && (got.text || got.images.length)) return { ...got, source: api.name, tried };
    } catch (err) {
      tried.push(`${api.name}: ${str(err && err.message) || '실패'}`);
    }
  }
  try {
    const url = `https://publish.twitter.com/oembed?url=${encodeURIComponent(info.url)}&omit_script=1&dnt=true&lang=ko`;
    const res = await fetchWithTimeout(url, { headers: { accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return {
      text: tweetHtmlToText(data && data.html),
      author: str(data && data.author_name),
      images: [],
      source: 'oembed',
      tried,
    };
  } catch (err) {
    tried.push(`oembed: ${str(err && err.message) || '실패'}`);
    const error = new Error('X 게시물의 글·이미지를 읽지 못했어요. 게시물이 삭제·비공개이거나 잠시 막혔을 수 있어요.');
    error.tried = tried;
    throw error;
  }
}

/* ── X 프로필(계정) 최근 글 ──────────────────────────────────────────
   `https://x.com/<handle>` 처럼 **계정 주소**만 넣어도 최근 글·캐스팅표를 보고
   싶을 때 쓴다. 2026-12-15 실측 — X 가 공개 임베드용으로 열어 둔
   `syndication.twitter.com/srv/timeline-profile/screen-name/<handle>?showReplies=false&withTweets=true`
   가 200 으로 최근 글 40~100개를 `__NEXT_DATA__` JSON 으로 준다(글 본문·작성시각·
   첨부 사진 주소·원문 주소). 같은 주소를 쿼리 없이 부르면 429(rate limit)가 잦아
   두 갈래로 시도하고, 둘 다 막히면 그 사실을 그대로 돌려준다. */
const PROFILE_KEYWORDS = /(캐스팅|캐스트|회차|커튼콜|이벤트|공지|특전|증정|굿즈|MD|타임\s*세일|할인|재관람|포토\s*카드|포토카드|무대\s*인사|응모|추첨|프리뷰|시사회|스페셜|위크|티켓\s*오픈|오픈\s*안내|출연|배우|일정|스탬프|러키\s*드로우)/;

/* https://x.com/<handle> · https://twitter.com/<handle> → { handle, url }
   개별 글(/status/…)·다른 경로는 프로필로 보지 않는다. */
function xProfileOf(raw) {
  let url;
  try { url = new URL(str(raw)); } catch (_) { return null; }
  const host = url.hostname.toLowerCase().replace(/^(www|mobile)\./, '');
  if (host !== 'x.com' && host !== 'twitter.com') return null;
  const m = url.pathname.match(/^\/([A-Za-z0-9_]{1,15})\/?$/);
  if (!m) return null;
  const handle = m[1];
  if (/^(i|home|search|explore|notifications|messages|hashtag|intent|share|compose|settings|login|signup|tos|privacy|about)$/i.test(handle)) return null;
  return { handle, url: `https://x.com/${handle}` };
}

/* 공식 링크 목록에서 X 계정 주소 하나 고르기 */
function pickXProfileLink(links) {
  for (const link of Array.isArray(links) ? links : []) {
    const hit = xProfileOf(typeof link === 'string' ? link : link && link.url);
    if (hit) return hit;
  }
  return null;
}

/* 트윗 객체 → 첨부 사진 주소 (영상 썸네일은 쓴다) */
function tweetPhotoUrls(tweet) {
  const out = [];
  for (const key of ['extended_entities', 'entities']) {
    const media = tweet && tweet[key] && tweet[key].media;
    if (!Array.isArray(media)) continue;
    for (const m of media) {
      if (!m) continue;
      const type = str(m.type);
      if (type && type !== 'photo' && type !== 'video' && type !== 'animated_gif') continue;
      const url = origImageUrl(m.media_url_https || m.media_url || m.url);
      if (url && !out.includes(url)) out.push(url);
    }
  }
  return out;
}

function tweetToPost(tweet, fallbackAuthor) {
  const id = str(tweet && (tweet.id_str || tweet.id));
  if (!id) return null;
  const text = decodeEntities(str(tweet.full_text || tweet.text));
  if (!text) return null;
  const created = str(tweet.created_at);
  const at = created ? new Date(created) : null;
  const permalink = str(tweet.permalink);
  const author = str((tweet.user && tweet.user.screen_name) || tweet.screen_name) || fallbackAuthor || '';
  return {
    id,
    text,
    createdAt: at && !Number.isNaN(at.getTime()) ? at.toISOString() : '',
    url: permalink ? `https://x.com${permalink.startsWith('/') ? '' : '/'}${permalink}` : `https://x.com/i/status/${id}`,
    images: tweetPhotoUrls(tweet),
    author,
  };
}

/* __NEXT_DATA__ JSON 에서 트윗 객체를 느슨하게 모은다(구조가 바뀌어도 견디게) */
function collectTweetObjects(node, out, depth = 0) {
  if (!node || depth > 8 || out.length > 200) return;
  if (Array.isArray(node)) {
    for (const item of node) collectTweetObjects(item, out, depth + 1);
    return;
  }
  if (typeof node !== 'object') return;
  if ((typeof node.full_text === 'string' || typeof node.text === 'string')
    && (node.id_str || typeof node.id === 'string')) {
    const post = tweetToPost(node, '');
    if (post && !out.some((p) => p.id === post.id)) out.push(post);
  }
  for (const key of Object.keys(node)) collectTweetObjects(node[key], out, depth + 1);
}

function parseSyndicationTweets(html) {
  const body = str(html);
  const m = /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/i.exec(body);
  if (!m) return [];
  let data = null;
  try { data = JSON.parse(m[1]); } catch (_) { return []; }
  const out = [];
  collectTweetObjects(data, out);
  return out;
}

async function readXProfile(handle) {
  const tried = [];
  const routes = [
    { name: 'syndication', url: `https://syndication.twitter.com/srv/timeline-profile/screen-name/${handle}?showReplies=false&withTweets=true` },
    { name: 'syndication-basic', url: `https://syndication.twitter.com/srv/timeline-profile/screen-name/${handle}` },
  ];
  /* 32차 — X 는 Cloudflare 공유 IP 를 429(rate limit)로 자주 막는다. 같은 주소가
     일반 회선에서는 200 이라, **잠깐 쉬었다 다시** 한 번 더 두드린다(합계 최대 3회).
     그래도 429 면 계정 스캔은 포기하고, 개별 글 주소를 쓰도록 안내한다. */
  const BACKOFF_MS = [0, 700, 1800];
  for (const route of routes) {
    for (let attempt = 0; attempt < BACKOFF_MS.length; attempt += 1) {
      if (BACKOFF_MS[attempt]) await new Promise((r) => setTimeout(r, BACKOFF_MS[attempt]));
      try {
        const res = await fetchWithTimeout(route.url, {
          headers: {
            accept: 'text/html,application/xhtml+xml',
            'accept-language': 'ko-KR,ko;q=0.9',
            'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          },
        }, 15000);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const posts = parseSyndicationTweets(await res.text());
        if (posts.length) return { posts, source: route.name, tried };
        tried.push(`${route.name}: 글 없음(비공개·신규 계정이거나 X가 비워 보냄)`);
        break;
      } catch (err) {
        const why = str(err && err.message) || '실패';
        if (attempt === BACKOFF_MS.length - 1) tried.push(`${route.name}: ${why}`);
      }
    }
  }
  return { posts: [], source: '', tried };
}

/* 최근 글 중 이 작품의 공지·캐스팅표일 만한 글만 골라 최신순으로 */
function pickProfilePosts(posts, { showTitle, castNames }) {
  const key = (value) => str(value).replace(/[\s〈〉《》\[\]『』()（）<>·ㆍ.,!?~\-–—:;'"“”‘’]/g, '').toLowerCase();
  const titleKey = key(showTitle);
  const halfTitle = titleKey.length >= 6 ? titleKey.slice(0, 6) : '';
  const castKeys = (castNames || []).map(key).filter((n) => n.length >= 2).slice(0, 40);
  const cutoff = Date.now() - PROFILE_LOOKBACK_DAYS * 24 * 60 * 60 * 1000;
  /* 최신순으로 정리한 뒤 최근 글만 본다. 최신 글이 모두 오래된 계정이면
     (X 공개 타임라인은 캐시라 오래된 글만 올 때가 있다) 가장 새 글부터 본다. */
  const ordered = (posts || []).slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const fresh = ordered.filter((p) => !p.createdAt || new Date(p.createdAt).getTime() >= cutoff);
  const pool = (fresh.length ? fresh : ordered).slice(0, 20);
  const scored = [];
  for (const post of pool) {
    const body = key(post.text);
    const byTitle = !!titleKey && (body.includes(titleKey) || (halfTitle && body.includes(halfTitle)));
    const byKeyword = PROFILE_KEYWORDS.test(post.text);
    const byCast = castKeys.some((n) => body.includes(n));
    if (!byTitle && !byKeyword && !byCast) continue;
    /* 〈다른 작품〉 이름만 달고 있는 글(같은 계정이 다른 공연을 홍보)은 빼버린다 */
    const bracketed = Array.from(post.text.matchAll(/[〈<《]([^〉>》]{2,40})[〉>》]/g))
      .map((m) => key(m[1])).filter(Boolean);
    if (bracketed.length && titleKey && !bracketed.some((t) => t.includes(titleKey) || titleKey.includes(t) || (halfTitle && t.includes(halfTitle)))) continue;
    scored.push({ post, score: (byTitle ? 4 : 0) + (byKeyword ? 2 : 0) + (byCast ? 1 : 0) + (post.images.length ? 1 : 0) });
  }
  scored.sort((a, b) => b.score - a.score || String(b.post.createdAt).localeCompare(String(a.post.createdAt)));
  return scored.slice(0, MAX_PROFILE_POSTS).map((row) => row.post);
}

/* ── 공홈·블로그 같은 일반 페이지 ──────────────────────────────────── */
function metaContent(html, names) {
  for (const name of names) {
    const re = new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]*>`, 'i');
    const tag = (html.match(re) || [])[0];
    if (!tag) continue;
    const cm = tag.match(/content=["']([\s\S]*?)["']/i);
    if (cm && str(cm[1])) return decodeEntities(cm[1]).trim();
  }
  return '';
}

function htmlToText(html) {
  return decodeEntities(
    String(html || '')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|tr|h[1-6]|section|article)>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/\r/g, '')
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function readPage(rawUrl) {
  const res = await fetchWithTimeout(rawUrl, {
    headers: {
      accept: 'text/html,application/xhtml+xml',
      'accept-language': 'ko-KR,ko;q=0.9',
      'user-agent': 'Mozilla/5.0 (compatible; yeonmyu-notice/2.0; +https://github.com/imurdemian/yeonmyu-board)',
    },
  }, 15000);
  if (!res.ok) {
    const error = new Error(`공지 페이지가 응답하지 않았어요 (HTTP ${res.status}).`);
    error.status = res.status;
    throw error;
  }
  const type = str(res.headers.get('content-type')).toLowerCase();
  if (type && !/text\/html|application\/xhtml|text\/plain/.test(type)) {
    throw new Error('공지 글을 읽을 수 있는 페이지가 아니에요(이미지·파일 주소). 공지 캡처를 올려 주세요.');
  }
  let html = await res.text();
  if (html.length > MAX_HTML) html = html.slice(0, MAX_HTML);
  const title = str(metaContent(html, ['og:title', 'twitter:title'])) || decodeEntities((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '').trim();
  const desc = str(metaContent(html, ['og:description', 'description', 'twitter:description']));
  const images = [];
  for (const key of ['og:image', 'twitter:image', 'twitter:image:src']) {
    const found = metaContent(html, [key]);
    if (!found) continue;
    try {
      const abs = new URL(found, rawUrl).href;
      if (isSafeUrl(abs) && !images.some((im) => im.url === abs)) images.push({ url: abs });
    } catch (_) { /* noop */ }
  }
  const body = htmlToText(html);
  const text = [title, desc, body].filter(Boolean).join('\n').slice(0, MAX_TEXT);
  return { title, text, images, source: 'web' };
}

/* ── 이미지 내려받기 (비전에 넘길 바이트) ──────────────────────────── */
async function fetchImageBytes(rawUrl) {
  if (!isSafeUrl(rawUrl)) return null;
  try {
    const res = await fetchWithTimeout(rawUrl, { headers: { accept: 'image/*' } }, 12000);
    if (!res.ok) return null;
    const type = str(res.headers.get('content-type')).split(';')[0].trim().toLowerCase();
    if (!/^image\//.test(type)) return null;
    const declared = Number(res.headers.get('content-length') || 0);
    if (declared && declared > MAX_IMAGE_BYTES) return null;
    const buf = await res.arrayBuffer();
    if (!buf || buf.byteLength > MAX_IMAGE_BYTES) return null;
    const mime = type === 'image/jpg' ? 'image/jpeg' : type;
    return { mime, b64: toBase64(buf) };
  } catch (_) {
    return null;
  }
}

function dataUrlToImage(raw) {
  const m = /^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(str(raw));
  if (!m) return null;
  const b64 = m[2].replace(/\s+/g, '');
  if (!b64 || b64.length > Math.ceil(MAX_IMAGE_BYTES * 1.4)) return null;
  return { mime: m[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : m[1].toLowerCase(), b64 };
}

/* ── 글자만으로 읽기 (비전을 못 쓸 때의 최소한) ────────────────────── */
const WEEKDAYS = '일월화수목금토';
/* 70차 — 티켓오픈·예매안내·취소마감 문구가 붙은 줄은 회차가 아니다.
   `티켓오픈 1/5(화) 14:00` 을 회차로 읽으면 1/5 14:00 공연이 생겼다.
   앱(`js/notice-parse.js`)의 `TICKET_NOTICE_WORDS` 와 같은 규칙이다. */
const TICKET_NOTICE = /(티켓\s*오픈|예매\s*오픈|예매\s*시작|예매\s*기간|예매\s*일정|예매\s*마감|취소\s*마감|취소\s*기한|오픈\s*일시|판매\s*오픈|판매\s*시작|선\s*예매|프리\s*세일|얼리\s*버드|1차\s*오픈|2차\s*오픈|3차\s*오픈|오픈\s*시간|마감\s*시간)/;
const DAY_MS = 86400000;
const EVENT_WORDS = /(이벤트|증정|할인|타임\s*세일|커튼콜|포토\s*카드|포토카드|무대\s*인사|럭키\s*드로우|응모|추첨|특전|굿즈|MD|팬\s*사인|사인회|시사회|프리뷰|재관람|스탬프|도장|쿠폰|선착순|기념|한정|해시태그)/;
const PLACE_WORDS = /(부스|로비|매표소|안내데스크|현장|극장|공연장|아트센터|아트홀|홀|대학로|충무|세종|블루스퀘어|샤롯데|예술의전당|링크아트|디큐브|TOM|티오엠)/;

/* 티켓오픈·예매안내·취소마감 안내인가 (회차가 아니다) */
function isTicketNoticeLine(line) {
  return TICKET_NOTICE.test(str(line));
}

function weekdayOfISO(iso) {
  const d = dayOf(iso);
  return d ? d.getUTCDay() : -1;
}

/* 연도가 없는 날짜의 해 고르기 — ①기간 안 ②다가오는 해(+사흘 안에 막 지난 날짜 허용)
   ③ 요일이 맞는 해를 살짝 우선. 앱(`js/notice-parse.js resolveDateWithNote`)과 같은 규칙. */
function pickDateYear(mo, da, weekday, ctx) {
  const base = Number(ctx && ctx.baseYear) || new Date().getUTCFullYear();
  const ps = str(ctx && ctx.periodStart);
  const pe = str(ctx && ctx.periodEnd);
  const today = dayOf(str(ctx && ctx.today) || new Date().toISOString().slice(0, 10)) || new Date();
  let best = null;
  for (const y of [base, base + 1, base - 1]) {
    const iso = isoOf(y, mo, da);
    const day = dayOf(iso);
    if (!day) continue;                        // 2/30 같은 값
    let score;
    if (ps && pe && dayOf(ps) && dayOf(pe)) {
      const s = dayOf(ps);
      const e = dayOf(pe);
      if (day < s) score = (s - day) / DAY_MS + 0.25;
      else if (day > e) score = (day - e) / DAY_MS + 0.25;
      else score = 0;
    } else {
      /* 기간이 비어 있는 작품(〈두 번째 아이〉) — 12월에 `1/12` 이면 다음 해로 읽는다 */
      const gap = (day - today) / DAY_MS;
      score = Math.abs(gap) + (gap < -3 ? 60 : 0);
    }
    if (weekday != null && day.getUTCDay() !== weekday) score += 1.5;
    if (!best || score < best.score) best = { iso, score };
  }
  return best ? best.iso : '';
}

/* 한 줄의 날짜 토큰. `ctx` 는 { baseYear, periodStart, periodEnd, today } (숫자만 줘도 된다).
   `weekdayMismatch` 는 날짜 옆 요일과 실제 달력 요일이 다르다는 표시 — 날짜는 바꾸지 않는다. */
function dateHits(line, ctx) {
  const c = typeof ctx === 'number' || typeof ctx === 'string' ? { baseYear: Number(ctx) } : (ctx || {});
  const out = [];
  const patterns = [
    { re: /(\d{4})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})\s*일?/g, y: 1, m: 2, d: 3 },
    { re: /(\d{1,2})\s*월\s*(\d{1,2})\s*일/g, y: 0, m: 1, d: 2 },
    { re: /(?<![\d:.])(\d{1,2})\s*[./]\s*(\d{1,2})(?![\d:])/g, y: 0, m: 1, d: 2 },
  ];
  const src = String(line || '');
  const seen = [];
  for (const p of patterns) {
    p.re.lastIndex = 0;
    let m;
    while ((m = p.re.exec(src)) !== null) {
      const mo = Number(m[p.m]);
      const da = Number(m[p.d]);
      /* 날짜 바로 뒤의 요일 표기 — `12.24(목)` · `1/13 (화)` */
      const after = src.slice(m.index + m[0].length, m.index + m[0].length + 8);
      const wm = /^\s*\)?\s*[(\[]?\s*([일월화수목금토])(?:요일)?\s*[)\]]?/.exec(after);
      const weekday = wm ? WEEKDAYS.indexOf(wm[1]) : null;
      const iso = p.y ? isoOf(Number(m[p.y]), mo, da) : pickDateYear(mo, da, weekday, c);
      if (!iso || !dayOf(iso)) continue;
      if (seen.some((s) => s.start <= m.index && m.index < s.end)) continue;
      seen.push({ start: m.index, end: m.index + m[0].length });
      /* 58차 — 날짜 토큰의 끝 위치도 남긴다(한 줄에 날짜·시각이 나열된 공지를 날짜별로 쪼갤 때 쓴다) */
      out.push({
        iso, at: m.index, end: m.index + m[0].length, mo, da, weekday,
        weekdayMismatch: weekday != null && weekdayOfISO(iso) !== weekday,
      });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

/* 58차 — 한 줄에 날짜와 그날의 회차 시각이 나열된 공지
   `진행 공연 12.24(목) 20:00, 12.25(금) 15:00, 19:00, 12.26(토) 15:00`
   에서 **날짜마다 뒤에 붙은 시각**만 묶는다. 날짜 토큰과 다음 날짜 토큰 사이만
   보므로 다른 줄의 숫자(`공연 시작 1시간 전~`)가 섞이지 않는다.
   앱(js/notice-parse.js `scanDateSlotGroups`)과 같은 규칙이다. */
function dateSlotGroups(text, ctx) {
  const groups = [];
  for (const line of String(text || '').split('\n')) {
    if (isTicketNoticeLine(line)) continue;   // 70차 — 티켓오픈·취소마감 줄의 시각은 회차가 아니다
    const hits = dateHits(line, ctx);
    if (!hits.length) continue;
    for (let i = 0; i < hits.length; i += 1) {
      const hit = hits[i];
      const next = hits[i + 1];
      const seg = line.slice(hit.end == null ? hit.at : hit.end, next ? next.at : line.length);
      /* 문장이 이어지면(`…습니다. 15:00`) 회차 목록이 아니다 — 마침표 뒤는 뺀다 */
      const stop = seg.search(/[.。]\s/);
      const body = stop > 0 ? seg.slice(0, stop) : seg;
      const times = [];
      for (const t of timeHits(body)) if (!times.includes(t)) times.push(t);
      if (!times.length) continue;
      const prev = groups.find((g) => g.iso === hit.iso);
      if (prev) {
        for (const t of times) if (!prev.times.includes(t)) prev.times.push(t);
        continue;
      }
      groups.push({ iso: hit.iso, times });
    }
  }
  return groups.sort((a, b) => a.iso.localeCompare(b.iso));
}

function timeHits(line) {
  const out = [];
  const re = /(오전|오후|AM|PM)?\s*(\d{1,2})\s*[:：]\s*(\d{2})/gi;
  let m;
  while ((m = re.exec(String(line || ''))) !== null) {
    let h = Number(m[2]);
    const min = Number(m[3]);
    if (min > 59) continue;
    const mark = str(m[1]).toUpperCase();
    if ((mark === '오후' || mark === 'PM') && h < 12) h += 12;
    if ((mark === '오전' || mark === 'AM') && h === 12) h = 0;
    if (h > 24) continue;
    out.push(`${pad2(h)}:${pad2(min)}`);
  }
  if (!out.length) {
    const re2 = /(오전|오후)?\s*(\d{1,2})\s*시/g;
    let n;
    while ((n = re2.exec(String(line || ''))) !== null) {
      let h = Number(n[2]);
      const mark = str(n[1]);
      if ((mark === '오후') && h < 12) h += 12;
      if (h <= 24) out.push(`${pad2(h)}:00`);
    }
  }
  return out;
}

function looksLikeName(token) {
  const t = str(token).replace(/[(),·ㆍ/]/g, ' ').trim();
  if (!t || t.length < 2 || t.length > 6) return false;
  if (/\d|[:：]/.test(t)) return false;
  if (/(오전|오후|회차|공연|출연|배우|날짜|시간|좌석|등급|금액|티켓|예매|문의)/.test(t)) return false;
  return /^[가-힣]+$/.test(t);
}

function splitNames(text) {
  return str(text)
    .split(/[,、·ㆍ/|]|\s{2,}| {1}(?=[가-힣]{2,4}(?:[,·ㆍ/]|$))/)
    .map((s) => s.replace(/[()]/g, '').trim())
    .filter(looksLikeName)
    .slice(0, 12);
}

/* ── 배역 → 배우 (31차 · 2.3.0) ──────────────────────────────────────
   공지·캐스팅표 글에서 `배역: 배우, 배우` 꼴을 보수적으로 읽는다.
   확실하지 않은 줄은 버린다 — 틀린 배역은 화면을 더 헷갈리게 한다. */
const ROLE_STOP = new Set([
  '배역', '배우', '출연', '출연진', '캐스팅', '역할', '역할명', '구분', '이름', '성명', '날짜', '시간', '일시', '요일',
  '장소', '기간', '공연', '회차', '공연일', '비고', '안내', '공지', '주연', '조연', '역', '성별', '나이', '소개',
  '예매', '예매처', '문의', '할인', '가격', '금액', '주최', '주관', '제작', '기획', '협찬', '후원', '티켓',
  '대상', '조건', '혜택', '런타임', '관람', '장르', '극장', '공연장', '작품', '제목', '팀', '파트', '프로필',
]);
const ACTOR_SPLIT = /[,，、·\/|]+|\s{2,}/;

function isActorToken(token) {
  const s = str(token);
  if (!s || s.length > 20) return false;
  if (/^[가-힣]{2,6}$/.test(s)) return true;
  return /^[A-Za-z][A-Za-z.\-']{1,19}(?:\s[A-Za-z][A-Za-z.\-']{1,19}){0,2}$/.test(s);
}

function roleLabelOf(token) {
  const s = str(token).replace(/[\[\]【】]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s || s.length > 14) return '';
  if (/[0-9:：%~]/.test(s)) return '';
  if (!/[가-힣A-Za-z]/.test(s)) return '';
  const bare = s.replace(/\s*역$/, '').replace(/\s*\(역\)$/, '').trim();
  if (!bare || ROLE_STOP.has(bare.replace(/\s/g, ''))) return '';
  return bare;
}

function looksLikeHeaderLine(line) {
  const t = str(line).replace(/\s+/g, '');
  return /^(배역|배우|출연|출연진|캐스팅|날짜|시간|일시|요일|구분|회차)$/.test(t)
    || /^(배역)?(배우|출연진)?(날짜|시간)?$/.test(t);
}

export function extractRolePairs(raw, castNames = []) {
  const known = new Set((Array.isArray(castNames) ? castNames : []).map(str).filter(Boolean));
  const lines = String(raw || '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.replace(/[\t│┃｜]/g, ' ').replace(/\s+/g, ' ').trim())
    .filter((l) => l && !/^[-=_~·.\s|]+$/.test(l));
  const map = new Map();
  const add = (role, names) => {
    const key = str(role).trim();
    if (!key) return;
    /* 한 칸에 `원종환 김지철` 처럼 여러 이름을 적은 경우도 이름 단위로 나눈다 */
    const list = [];
    for (const raw of (Array.isArray(names) ? names : [])) {
      const t = str(raw);
      if (!t) continue;
      if (isActorToken(t)) { list.push(t); continue; }
      for (const part of t.split(/\s+/)) if (isActorToken(part)) list.push(part);
    }
    if (!list.length) return;
    if (!map.has(key)) map.set(key, []);
    const bucket = map.get(key);
    for (const n of list) if (!bucket.includes(n)) bucket.push(n);
  };

  for (const line0 of lines.slice(0, 400)) {
    const line = line0.replace(/^[•·▶■◆*-]\s*/, '').trim();
    if (!line || looksLikeHeaderLine(line)) continue;

    /* ① `배우(배역)` 꼴 */
    const paren = [...line.matchAll(/([가-힣]{2,6}|[A-Za-z][A-Za-z.\-']{1,19})\s*[\(\[]\s*([^)\]]{1,16})\s*[\)\]]/g)];
    if (paren.length) {
      for (const m of paren) {
        const role = roleLabelOf(m[2]);
        const name = str(m[1]).trim();
        if (role && isActorToken(name) && !known.has(role)) add(role, [name]);
      }
      continue;
    }

    /* ② 칸 나누기 — `|`, `:`, `역 -`, 두 칸 이상 공백 */
    let cells = line.split(/\s*[|｜]\s*/).map((c) => c.trim()).filter(Boolean);
    if (cells.length < 2) {
      const m = line.match(/^(.{1,16}?)\s*[:：]\s*(.+)$/);
      if (m) cells = [m[1].trim(), m[2].trim()];
    }
    if (cells.length < 2) {
      const m = line.match(/^([^\s].{0,14}?)\s{2,}(.+)$/);
      if (m) cells = [m[1].trim(), m[2].trim()];
    }
    if (cells.length < 2) {
      const m = line.match(/^(.{1,16}?)\s*역\s*[-–—:]\s*(.+)$/);
      if (m) cells = [m[1].trim(), m[2].trim()];
    }
    if (cells.length < 2) continue;

    const role = roleLabelOf(cells[0]);
    if (!role || known.has(role)) continue;      // 배역 칸이 배우 이름이면 배역이 아니다
    const names = cells.slice(1).join(' ').split(ACTOR_SPLIT).map((t) => t.trim()).filter(Boolean);
    if (names.some((n) => ROLE_STOP.has(str(n).replace(/\s/g, '')))) continue;
    add(role, names);
  }

  const castRoles = {};
  const roles = [];
  for (const [role, actors] of map) {
    if (!actors.length) continue;
    castRoles[role] = actors;
    roles.push(role);
  }
  const total = roles.reduce((n, r) => n + castRoles[r].length, 0);
  const hitKnown = roles.some((r) => castRoles[r].some((n) => known.has(n)));
  if (roles.length >= 2 && total >= 2) return { roles, castRoles };
  if (roles.length === 1 && hitKnown) return { roles, castRoles };
  return { roles: [], castRoles: {} };
}

/* 응답에 실을 배역 정보 다듬기 — 비전 JSON 의 roles/castRoles 를 검증한다 */
function normalizeRoles(rawRoles, rawCastRoles, castNames = []) {
  const known = new Set((Array.isArray(castNames) ? castNames : []).map(str).filter(Boolean));
  const castRoles = {};
  const src = rawCastRoles && typeof rawCastRoles === 'object' && !Array.isArray(rawCastRoles) ? rawCastRoles : {};
  for (const [roleRaw, actorsRaw] of Object.entries(src).slice(0, 30)) {
    const role = str(roleRaw).replace(/\s+/g, ' ').trim().slice(0, 20);
    if (!role || ROLE_STOP.has(role.replace(/\s/g, '')) || known.has(role)) continue;
    const list = (Array.isArray(actorsRaw) ? actorsRaw : [actorsRaw]).map((n) => str(n).replace(/[()]/g, '')).filter(isActorToken);
    const uniq = [];
    for (const n of list) if (!uniq.includes(n)) uniq.push(n);
    if (uniq.length) castRoles[role] = uniq.slice(0, 12);
  }
  const order = [];
  for (const r of Array.isArray(rawRoles) ? rawRoles : []) {
    const role = str(r).replace(/\s+/g, ' ').trim().slice(0, 20);
    if (role && !order.includes(role)) order.push(role);
  }
  for (const role of Object.keys(castRoles)) if (!order.includes(role)) order.push(role);
  return { roles: order.filter((r) => !!castRoles[r]), castRoles };
}

function mergeRoleData(base, extra) {
  const roles = (Array.isArray(base && base.roles) ? base.roles : []).slice();
  const castRoles = { ...((base && base.castRoles) || {}) };
  for (const [role, actors] of Object.entries((extra && extra.castRoles) || {})) {
    if (!castRoles[role]) castRoles[role] = [];
    for (const a of actors) if (!castRoles[role].includes(a)) castRoles[role].push(a);
    if (!roles.includes(role)) roles.push(role);
  }
  for (const role of (Array.isArray(extra && extra.roles) ? extra.roles : [])) if (!roles.includes(role)) roles.push(role);
  return { roles: roles.filter((r) => castRoles[r] && castRoles[r].length), castRoles };
}

/**
 * 공지 글 → { events, performances, warnings }
 * 비전을 못 쓰거나 링크 본문이 글자뿐일 때 쓰는 **보수적인** 파서.
 * 확실하지 않은 값은 만들지 않고 warnings 로 넘긴다(앱이 다시 읽어 확인한다).
 */
export function parseTextNotice(raw, opts = {}) {
  const lines = String(raw || '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.replace(/[\t│┃｜]/g, ' ').replace(/\s+/g, ' ').trim())
    .filter((l) => l && !/^[-=_~·.\s|]+$/.test(l));
  const warnings = [];
  const baseYear = Number(str(opts.periodStart || '').slice(0, 4)) || new Date().getUTCFullYear();
  const periodStart = str(opts.periodStart);
  const periodEnd = str(opts.periodEnd);
  /* 70차 — 날짜 해 고르기 문맥(기간·오늘). 앱과 같은 규칙을 쓰게 한 곳에 모은다. */
  const dateCtx = { baseYear, periodStart, periodEnd, today: str(opts.today) || new Date().toISOString().slice(0, 10) };

  /* 공지 전체의 날짜 범위 — 기간 밖 판정은 앱이 다시 한다 */
  const allDates = [];
  for (const line of lines) for (const hit of dateHits(line, dateCtx)) if (!allDates.includes(hit.iso)) allDates.push(hit.iso);
  allDates.sort();

  /* 70차 — 날짜 옆 요일(`1/13(화)`)이 실제 달력 요일과 다르면 날짜는 그대로 두고 알린다 */
  const weekdayNotes = [];
  for (const line of lines.slice(0, 400)) {
    for (const hit of dateHits(line, dateCtx)) {
      if (!hit.weekdayMismatch) continue;
      const actual = WEEKDAYS[weekdayOfISO(hit.iso)] || '';
      const msg = `${hit.mo}/${hit.da}(${WEEKDAYS[hit.weekday]}) 표기와 실제 요일이 달라요 — ${hit.iso.replace(/-/g, '.')}(${actual})로 읽었어요.`;
      if (!weekdayNotes.includes(msg)) weekdayNotes.push(msg);
    }
  }

  const performances = [];
  const events = [];
  const seenPerf = new Set();
  const seenEvent = new Set();
  /* 기간 줄(날짜 2개 이상, 또는 `~`·기간 이 붙은 날짜) — 이벤트 줄이 가까우면 이 기간을 쓴다 */
  const ranges = [];
  lines.forEach((line, i) => {
    const hits = dateHits(line, dateCtx);
    if (hits.length >= 2) ranges.push({ at: i, start: hits[0].iso, end: hits[hits.length - 1].iso });
    else if (hits.length === 1 && /[~∼〜]|부터|까지|기간/.test(line)) ranges.push({ at: i, start: hits[0].iso, end: '' });
  });
  const nearestRange = (at) => {
    let best = null;
    for (const r of ranges) {
      const gap = Math.abs(r.at - at);
      /* 58차 — 포스터처럼 이벤트 이름과 날짜 줄 사이에 설명 줄이 여러 개 끼는 공지를 위해
         6줄 → 10줄까지 본다(가장 가까운 기간을 고르는 규칙은 그대로). */
      if (gap > 10) continue;
      if (!best || gap < best.gap) best = { ...r, gap };
    }
    return best;
  };
  const tidyTitle = (line) => str(line)
    .replace(/^\[[^\]]{0,20}\]\s*/, '')
    .replace(/^[▶●■◆★☆※◇○\-–—•·]+\s*/, '')
    .replace(/\d{1,2}\s*[.\-/월]\s*\d{1,2}\s*일?(\s*[~∼〜]\s*\d{1,2}\s*[.\-/월]\s*\d{1,2}\s*일?)?/g, ' ')
    .replace(/\([^)]{0,6}\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);

  for (const [i, line] of lines.slice(0, 400).entries()) {
    /* 70차 — 티켓오픈·예매안내·취소마감 줄의 날짜·시각은 회차가 아니다 */
    if (isTicketNoticeLine(line)) continue;
    const dates = dateHits(line, dateCtx);
    const times = timeHits(line);
    if (dates.length && times.length && !/기간|장소|대상|문의|유의/.test(line)) {
      /* 58차 — 한 줄에 `12.24(목) 20:00, 12.25(금) 15:00, 19:00, 12.26(토) 15:00` 처럼
         날짜가 둘 이상이면 **날짜마다 뒤에 붙은 시각만** 그 날짜에 넣는다.
         (예전에는 모든 시각을 첫 날짜에 몰아 넣어 12.24 에 15:00·19:00 까지 생겼다) */
      if (dates.length >= 2) {
        const groups = dateSlotGroups(line, dateCtx);
        let added = 0;
        for (const group of groups) {
          if (periodStart && periodEnd && (group.iso < periodStart || group.iso > periodEnd)) continue;
          for (const time of group.times.slice(0, 6)) {
            const key = `${group.iso}|${time}`;
            if (seenPerf.has(key)) continue;
            seenPerf.add(key);
            performances.push({ date: group.iso, time, cast: [] });
            added += 1;
          }
        }
        if (added) continue;
      }
      const iso = dates[0].iso;
      for (const time of times.slice(0, 4)) {
        const key = `${iso}|${time}`;
        if (seenPerf.has(key)) continue;
        if (periodStart && periodEnd && (iso < periodStart || iso > periodEnd)) continue;
        seenPerf.add(key);
        const at = line.search(/\d{1,2}\s*[:：]\s*\d{2}/);
        const afterTime = at >= 0 ? line.slice(at).replace(/^(\d{1,2})\s*[:：]\s*(\d{2})/, ' ') : '';
        const cast = splitNames(afterTime);
        performances.push({ date: iso, time, cast });
      }
      continue;
    }
    if (!EVENT_WORDS.test(line)) continue;
    /* 58차 — 목록 항목(`· 당일 캐스트 … 3명`)과 **설명 문장**(`… 가능합니다.`)은
       이벤트 이름이 아니다. 포스터를 글로 옮긴 공지에서 쓸모없는 이벤트가 쏙 나왔다. */
    if (/^[·•▪‣◦✓✔☑-]\s*/.test(line)) continue;
    if (/(습니다|합니다|됩니다|입니다|해요|드립니다|있습니다|주세요|바랍니다)\s*[.!]?$/.test(line)) continue;
    if (/^(안녕하세요|안녕하십니까|관객\s*여러분|고객\s*여러분|공지\s*드립니다|알려\s*드립니다|다음과\s*같이)/.test(line.replace(/^\[[^\]]{0,20}\]\s*/, ''))) continue;
    const range = dates.length >= 2
      ? { start: dates[0].iso, end: dates[dates.length - 1].iso }
      : (dates.length === 1 ? { start: dates[0].iso, end: '' } : nearestRange(i));
    if (!range || !range.start) continue;
    const title = tidyTitle(line);
    if (title.length < 2 || /^(기간|장소|일시|대상|내용|문의|주최|주관)/.test(title)) continue;
    const key = `${range.start}|${title}`;
    if (seenEvent.has(key)) continue;
    seenEvent.add(key);
    const placeHit = PLACE_WORDS.test(line) ? line.replace(/^.*?(장소|위치)\s*[:：]?\s*/, '').slice(0, 60) : '';
    events.push({
      title,
      dateStart: range.start,
      dateEnd: range.end && range.end > range.start ? range.end : '',
      timeText: times.length ? times.join('~') : '',
      place: placeHit,
      desc: '',
      confidence: 'low',
    });
  }

  /* 날짜만 있는 줄(캐스팅표 머리·`12/27(일)`) 아래에 **시각만 있는 줄**이 이어지면
     그 날짜의 회차로 본다 — 공지·캐스팅표 사진을 글로 옮긴 경우 흔한 모양이다. */
  const seeded = [];
  let carryDate = '';
  for (const line of lines.slice(0, 400)) {
    if (isTicketNoticeLine(line)) { carryDate = ''; continue; }
    const hits = dateHits(line, dateCtx);
    const times = timeHits(line);
    if (hits.length >= 2) { carryDate = ''; continue; }
    if (hits.length === 1 && !times.length) {
      carryDate = /기간|장소|대상|문의|유의|부터|까지|오픈/.test(line) ? '' : hits[0].iso;
      continue;
    }
    if (carryDate && !hits.length && times.length) seeded.push({ date: carryDate, line });
  }
  for (const seed of seeded) {
    if (periodStart && periodEnd && (seed.date < periodStart || seed.date > periodEnd)) continue;
    for (const time of timeHits(seed.line).slice(0, 4)) {
      const key = `${seed.date}|${time}`;
      if (seenPerf.has(key)) continue;
      seenPerf.add(key);
      const at = seed.line.search(/\d{1,2}\s*[:：]\s*\d{2}/);
      const afterTime = at >= 0 ? seed.line.slice(at).replace(/^(\d{1,2})\s*[:：]\s*(\d{2})/, ' ') : '';
      performances.push({ date: seed.date, time, cast: splitNames(afterTime) });
    }
  }
  performances.sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));

  if (!performances.length) warnings.push('글에서 날짜와 시간이 함께 있는 회차를 찾지 못했어요.');
  if (!events.length) warnings.push('글에서 이벤트(이름·기간)를 찾지 못했어요.');
  for (const note of weekdayNotes.slice(0, 3)) if (!warnings.includes(note)) warnings.push(note);
  if (performances.length > MAX_ROWS) {
    performances.length = MAX_ROWS;
    warnings.push(`회차가 너무 많아 앞 ${MAX_ROWS}개만 담았어요.`);
  }
  /* 31차 — 글에 배역 칸이 있으면 배역별 배우도 돌려준다 */
  const roleData = extractRolePairs(raw, Array.isArray(opts.castNames) ? opts.castNames : []);
  return { events: events.slice(0, MAX_ROWS), performances, warnings, roles: roleData.roles, castRoles: roleData.castRoles };
}

/* ── Gemini 비전 ───────────────────────────────────────────────────── */
function visionPrompt({ showTitle, periodStart, periodEnd, castNames }) {
  const period = periodStart && periodEnd ? `${periodStart} ~ ${periodEnd}` : (periodStart || periodEnd || '모름');
  const cast = (castNames || []).slice(0, 40).join(', ');
  return [
    '너는 한국 공연(뮤지컬·연극) 공식 공지 이미지를 읽어 주는 도우미다.',
    `작품: ${showTitle || '이름 모름'} / 공연 기간: ${period}`,
    cast ? `이 작품 공식 출연진 이름 목록(철자 참고용): ${cast}` : '',
    '',
    '이미지에 실제로 보이는 것만 뽑아라. 보이지 않는 값은 빈 문자열로 두고 절대 지어내지 마라.',
    '- performances: 날짜별 회차. date 는 YYYY-MM-DD, time 은 24시간 HH:MM, cast 는 그 회차 출연 배우 이름 배열.',
    '- roles: 표에 **배역(역할) 칸**이 보이면 배역 이름을 표에 나온 순서대로 배열로 적어라. 배역 칸이 없으면 [].',
    '- castRoles: { "배역명": ["배우1", "배우2"] } — 배역별 배우. 표에 없는 배우는 넣지 마라. 배역 칸이 없으면 {}.',
    '- events: 이벤트·혜택·공지. title, dateStart/dateEnd(YYYY-MM-DD), timeText, place, desc(조건·대상 요약 100자 이내).',
    '- events 의 title 은 이미지에 적힌 이벤트 **제목을 그대로** 옮겨라. 여러 이벤트를 한 문장으로 합치거나 문장으로 지어 내지 마라.',
    '- timeText 는 **날짜별 회차 시각을 그대로** 적어라 — `12.24 20:00, 12.25 15:00, 19:00, 12.26 15:00` 처럼. 여러 시각을 `20:00~15:00` 으로 뭉개지 마라.',
    '- noticeShowTitle: 공지 이미지 안에 적힌 작품 이름(있으면).',
    '- noticeText: 이미지에서 읽은 **핵심 줄을 그대로 옮긴 글**(최대 600자). 진행 공연·기간·시간 줄은 날짜와 시각을 바꾸지 말고 그대로 옮겨라(앱이 이 글로 날짜·회차를 다시 맞춘다).',
    '- 이미지가 다른 작품 공지면 noticeShowTitle 에 그 작품 이름을 적어라.',
    '- 캐스팅표는 표의 열(날짜·시간·배우)을 정확히 따라 읽어라. 배우 이름은 위 목록의 철자를 우선하되, 목록에 없으면 보이는 그대로 적어라.',
    '',
    '아래 JSON 만 출력해라(설명·마크다운 없이):',
    '{"noticeShowTitle":"","noticeText":"","events":[{"title":"","dateStart":"","dateEnd":"","timeText":"","place":"","desc":"","confidence":"high|low"}],"performances":[{"date":"","time":"","cast":[""]}],"roles":[""],"castRoles":{"배역명":["배우"]},"warnings":[""]}',
  ].filter(Boolean).join('\n');
}

/* ── 70차 · 회차·캐스팅표 판독 모드 ────────────────────────────────
   큰 글자 포스터·이벤트 배너는 지금처럼 **생각(thinking)을 끄고** 빠르게 읽는다.
   칸이 빽빽한 **회차·캐스팅표**는 생각을 켜고(`thinkingBudget: 1024`) 열 구조를 먼저
   맞춘 뒤 칸을 채우게 한다 — 예전에는 표도 생각 없이 한 번에 읽다 행·열이 밀려
   엉뚱한 날짜에 회차가 생겼다(〈두 번째 아이〉). */
const TABLE_WORDS = /(캐스팅\s*표|캐스팅표|회차\s*표|회차표|시간표|출연\s*일정|배우\s*일정|회차\s*안내|공연\s*일정표|스케줄\s*표)/;

/** 이 판독을 표 모드로 할지 고른다 — 앱이 `mode: 'cast-table'` 로 직접 부를 수도 있다 */
function pickVisionMode({ text, castNames, table }) {
  if (table) return 'cast-table';
  const t = str(text);
  if (TABLE_WORDS.test(t)) return 'cast-table';
  const dated = (t.match(/\d{1,2}\s*[./]\s*\d{1,2}\s*\(?[일월화수목금토]/g) || []).length;
  if (dated >= 3 && (Array.isArray(castNames) ? castNames.length : 0) >= 2) return 'cast-table';
  return 'banner';
}

/* 표 전용 지시 — **열 구조를 먼저 맞추고** 칸을 채우게 한다 */
function visionPromptTable({ showTitle, periodStart, periodEnd, castNames }) {
  const period = periodStart && periodEnd ? `${periodStart} ~ ${periodEnd}` : (periodStart || periodEnd || '모름');
  const cast = (castNames || []).slice(0, 40).join(', ');
  return [
    '너는 한국 공연(뮤지컬·연극)의 **회차·캐스팅표 이미지**를 읽는 도우미다.',
    `작품: ${showTitle || '이름 모름'} / 공연 기간: ${period}`,
    cast ? `이 작품 공식 출연진 이름 목록(철자 참고용): ${cast}` : '',
    '',
    '표를 한 번에 읽지 말고 아래 순서로 확인한 뒤 답해라.',
    '1) 표의 머리줄(열 이름)을 먼저 찾아라 — 예: 날짜 · 요일 · 시간 · 배역 · 배우.',
    '2) 날짜 열과 시간 열을 왼쪽 위부터 아래로 따라가며 **행 구조**를 만든다(한 행 = 한 날짜의 회차).',
    '3) 행 구조가 맞은 뒤에 각 칸의 배우 이름을 채운다. 칸이 비어 있으면 빈 배열로 둔다.',
    '4) 날짜·요일·시간이 한 칸씩 밀린 것 같으면 처음부터 다시 맞춘다.',
    '',
    '지켜야 할 것',
    '- 이미지에 실제로 보이는 것만 뽑아라. 보이지 않는 값은 빈 문자열로 두고 절대 지어내지 마라.',
    '- 날짜는 YYYY-MM-DD, 시간은 24시간 HH:MM. 연도가 이미지에 없으면 공연 기간의 해를 쓴다.',
    '- 요일 표기(`(화)`)가 있으면 그 요일과 실제 달력 요일이 맞는지 확인하고, 어긋나면 warnings 에 적어라.',
    '- performances: [{ date, time, cast: [배우 이름] }].',
    '- roles / castRoles: 표에 배역 칸이 있으면 배역 순서와 { "배역명": ["배우"] } 를 적어라. 없으면 [] 와 {}.',
    '- events: 표 주변에 이벤트·혜택 안내가 보이면 title·dateStart·dateEnd·timeText·place·desc 로.',
    '- noticeText: 이미지에서 읽은 핵심 줄을 그대로 옮긴 글(최대 600자). 날짜·시각은 바꾸지 마라.',
    '',
    '아래 JSON 만 출력해라(설명·마크다운 없이):',
    '{"noticeShowTitle":"","noticeText":"","events":[{"title":"","dateStart":"","dateEnd":"","timeText":"","place":"","desc":"","confidence":"high|low"}],"performances":[{"date":"","time":"","cast":[""]}],"roles":[""],"castRoles":{"배역명":["배우"]},"warnings":[""]}',
  ].filter(Boolean).join('\n');
}

function pickJson(text) {
  const src = String(text || '').trim();
  if (!src) return null;
  try { return JSON.parse(src); } catch (_) { /* 아래에서 한 번 더 */ }
  const start = src.indexOf('{');
  const end = src.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try { return JSON.parse(src.slice(start, end + 1)); } catch (_) { /* noop */ }
  }
  return null;
}

async function callGemini(env, model, body, ms = VISION_TIMEOUT) {
  const key = str(env && env.GEMINI_API_KEY);
  if (!key) throw new Error('no-key');
  const res = await fetchWithTimeout(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(body),
    },
    ms,
  );
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    const err = new Error(`Gemini ${res.status}`);
    err.status = res.status;
    err.detail = detail.slice(0, 300);
    throw err;
  }
  const data = await res.json();
  const parts = (((data || {}).candidates || [])[0] || {}).content;
  const text = ((parts && parts.parts) || []).map((p) => str(p && p.text)).filter(Boolean).join('\n');
  return pickJson(text);
}

/* 공지에 적힌 작품 이름이 이 작품인지 — 영문·괄호·띄어쓰기 차이는 같은 이름으로 본다.
   32차 — "BROKEN NUMBERS : 브로큰 넘버스" 를 다른 작품으로 오해해 경고를 띄우던 것 수정. */
function titleLooksSameNotice(a, b) {
  const norm = (v) => str(v).toLowerCase()
    .replace(/[（(\[\{【][^）)\]\}】]*[）)\]\}】]/g, ' ')
    .replace(/[^0-9a-z가-힣]+/g, '');
  const x = norm(a), y = norm(b);
  if (!x || !y) return true;
  return x === y || x.includes(y) || y.includes(x);
}

async function visionExtract(env, { showTitle, periodStart, periodEnd, castNames, text, images, mode }) {
  /* 70차 — 표 판독 모드는 지시문·생각 설정이 다르다 */
  const tableMode = mode === 'cast-table';
  const parts = [{ text: tableMode
    ? visionPromptTable({ showTitle, periodStart, periodEnd, castNames })
    : visionPrompt({ showTitle, periodStart, periodEnd, castNames }) }];
  if (text) parts.push({ text: `공지 본문 글(참고):\n${String(text).slice(0, 6000)}` });
  for (const img of images.slice(0, MAX_IMAGES)) {
    parts.push({ inline_data: { mime_type: img.mime, data: img.b64 } });
  }
  const baseConfig = { temperature: 0, responseMimeType: 'application/json', maxOutputTokens: 8192 };
  const body = {
    contents: [{ role: 'user', parts }],
    /* 58차 — noticeText(600자)·회차·이벤트·배역까지 담으면 4096 토큰으로는 JSON 이
       중간에 잘려 판독 전체가 버려졌다. 여유를 두 배로 둔다. */
    /* 70차 — 표는 생각을 켜고(1024) 열 구조를 먼저 맞춘다. 배너는 예전처럼 바로 답한다. */
    generationConfig: tableMode ? { ...baseConfig, thinkingConfig: { thinkingBudget: 1024 } } : baseConfig,
    safetySettings: [],
  };
  const models = str(env && env.GEMINI_MODEL) ? [str(env.GEMINI_MODEL)] : DEFAULT_MODELS;
  const started = Date.now();
  let last = null;
  for (const model of models) {
    /* 모델을 갈아타다 Cloudflare 요청 한도를 넘기지 않게 — 70초를 넘기면 다음 후보는 건너뛴다 */
    if (Date.now() - started > 115000) break;
    try {
      /* 58차 시도 후 복구 — `thinking` 을 끄면 응답은 빨라지지만 포스터형 공지의
         회차 줄(`진행 공연 12.24(목) 20:00, …`)을 건너뛰는 일이 있었다. 판독 품질을
         위해 생각 설정은 건드리지 않는다. */
      let got;
      try {
        got = await callGemini(env, model, body);
      } catch (err) {
        /* 모델이 thinkingConfig 를 거절하면(400) 빼고 같은 모델로 한 번 더 */
        if (!(tableMode && err && err.status === 400)) throw err;
        got = await callGemini(env, model, { ...body, generationConfig: baseConfig });
      }
      if (got && typeof got === 'object') return { data: got, model, mode: tableMode ? 'cast-table' : 'banner' };
      last = new Error('Gemini 응답을 JSON 으로 읽지 못했어요.');
    } catch (err) {
      last = err;
      /* 모델 이름이 바뀐 경우(404) + 그 모델이 붐비거나(429) 5xx 면 다음 모델로 */
      if (err && (err.status === 404 || err.status === 429 || err.status >= 500 || /not found/i.test(str(err.message)))) continue;
      break;
    }
  }
  /* 58차 — 앞선 시도가 모두 실패(무료 한도·시간 초과)했을 때의 마지막 수단:
     생각(thinking)을 끄고 한 번 더 본다. 빠르지만 포스터의 회차 줄을 건너뛸 수 있어
     응답의 `noticeText` 를 글자 파서로 한 번 더 맞추는 안전망과 함께 쓴다.
     70차 — 표 판독 모드에서는 생각을 끄지 않는다(그게 표가 밀리던 원인이었다). */
  for (const model of tableMode ? [] : models) {
    if (Date.now() - started > 120000) break;
    try {
      const got = await callGemini(env, model, {
        ...body,
        generationConfig: { ...body.generationConfig, thinkingConfig: { thinkingBudget: 0 } },
      });
      if (got && typeof got === 'object') return { data: got, model, fast: true };
    } catch (err) {
      last = err;
      if (err && err.status === 429) continue;
      break;
    }
  }
  throw last || new Error('Gemini 호출에 실패했어요.');
}

/* 58차 — 이미지의 **글자만** 그대로 옮겨 오는 두 번째 판독.
   구조화 JSON(events·performances)이 비었거나 잘렸을 때, 글자만 받아
   `parseTextNotice` 로 회차·이벤트를 다시 맞춘다. 한 단계 더 두어
   포스터형 공지(`진행 공연 12.24(목) 20:00, …`)가 판독 편차로 사라지지 않게 한다. */
function transcribePrompt({ showTitle }) {
  return [
    '너는 한국 공연(뮤지컬·연극) 공지 이미지의 **글자를 그대로 옮기는** 도우미다.',
    showTitle ? `작품: ${showTitle}` : '',
    '이미지에 보이는 글자를 위에서 아래로, 줄 단위로 그대로 옮겨라.',
    '요약·설명·추측을 넣지 말고, 날짜·시각·요일·숫자는 절대 바꾸지 마라.',
    '읽을 수 없는 부분은 [판독불가] 로 적어라.',
    '',
    '아래 JSON 만 출력해라(설명·마크다운 없이):',
    '{"text":""}',
  ].filter(Boolean).join('\n');
}

async function transcribeImages(env, { showTitle, images }) {
  const parts = [{ text: transcribePrompt({ showTitle }) }];
  for (const img of (images || []).slice(0, MAX_IMAGES)) {
    parts.push({ inline_data: { mime_type: img.mime, data: img.b64 } });
  }
  const body = {
    contents: [{ role: 'user', parts }],
    generationConfig: { temperature: 0, responseMimeType: 'application/json', maxOutputTokens: 2048 },
    safetySettings: [],
  };
  const models = str(env && env.GEMINI_MODEL) ? [str(env.GEMINI_MODEL)] : DEFAULT_MODELS;
  const started = Date.now();
  let last = null;
  for (const model of models) {
    if (Date.now() - started > 60000) break;
    try {
      const got = await callGemini(env, model, body);
      const text = str(got && (got.text || got.noticeText));
      if (text) return { text, model };
      last = new Error('글자를 옮긴 결과가 비어 있어요.');
    } catch (err) {
      last = err;
      if (err && (err.status === 404 || err.status === 429 || err.status >= 500 || /not found/i.test(str(err.message)))) continue;
      break;
    }
  }
  throw last || new Error('이미지 글자를 옮기지 못했어요.');
}

/* ── 결과 다듬기 ───────────────────────────────────────────────────── */
/* 27차 — 같은 이벤트·회차가 두 번 오면 서버에서 먼저 1건으로 정리한다.
   비전이 같은 이벤트를 표기만 달리해 두 번 뽑거나(이미지 두 장에 같은 공지),
   글자 파서와 비전이 같은 회차·이벤트를 함께 담아 오면 앱 목록에 중복이 남았다. */
const EVENT_TITLE_STOP = new Set([
  '공지', '공지사항', '안내', '이벤트', '특별', '혜택', '진행', '대상', '참여',
  '관련', '모집', '확정', '공개', '일정', '기간', '당첨', '발표', '현장', '온라인',
  '스페셜', '위크',
]);
const EVENT_JOSA = /(에서|에게|으로|부터|까지|이라고|라고|에는|에도|와|과|을|를|이|가|은|는|의|에|도|만|로|들)$/;

function eventTitleKey(value) {
  return str(value).replace(/[\s·ㆍ\-–—()[\]{}]/g, '').toLowerCase();
}

/* 제목 핵심 낱말 — 괄호 주석·조사·껍데기 낱말을 뺀다 */
function eventTokens(value) {
  const cleaned = str(value)
    .replace(/\[[^\]]*\]|\([^)]*\)|\{[^}]*\}|【[^】]*】/g, ' ')
    .replace(/[^0-9a-zA-Z가-힣ㄱ-ㅎㅏ-ㅣ]+/g, ' ')
    .trim();
  if (!cleaned) return [];
  const out = [];
  for (let t of cleaned.split(/\s+/)) {
    if (!t || EVENT_TITLE_STOP.has(t) || /^\d+$/.test(t)) continue;
    if (t.length >= 3) {
      const cut = t.replace(EVENT_JOSA, '');
      if (cut.length >= 2) t = cut;
    }
    if (EVENT_TITLE_STOP.has(t) || /^\d+$/.test(t)) continue;
    if (!out.includes(t)) out.push(t);
  }
  return out;
}

/* 차수 표기(1차·2회·3주년) — 서로 다르면 같은 이름이라도 다른 이벤트다 */
function eventOrdinals(value) {
  const s = str(value).replace(/\s+/g, '');
  const out = [];
  const re = /제?\d+(?:차|회|기|탄|주년)/g;
  let m;
  while ((m = re.exec(s))) if (!out.includes(m[0])) out.push(m[0]);
  return out.sort();
}

/* 'strong' = 같은 이벤트로 봐도 되는 제목 / 'weak' = 기간이 겹칠 때만 같은 것 */
function eventTitleMatch(a, b) {
  const ka = eventTitleKey(a);
  const kb = eventTitleKey(b);
  if (!ka || !kb) return 'none';
  const oa = eventOrdinals(a);
  const ob = eventOrdinals(b);
  if (oa.length || ob.length) {
    if (oa.length !== ob.length || oa.some((x) => !ob.includes(x))) return 'none';
  }
  if (ka === kb) return 'strong';
  const short = ka.length <= kb.length ? ka : kb;
  const long = short === ka ? kb : ka;
  if (short.length >= 4 && long.includes(short)) return 'strong';
  const ta = eventTokens(a);
  const tb = eventTokens(b);
  if (!ta.length || !tb.length) return 'none';
  const common = ta.filter((t) => tb.includes(t));
  if (!common.length) return 'none';
  const onlyA = ta.filter((t) => !tb.includes(t));
  const onlyB = tb.filter((t) => !ta.includes(t));
  if (!onlyA.length || !onlyB.length) return 'strong';
  return common.length / Math.min(ta.length, tb.length) >= 0.5 ? 'weak' : 'none';
}

function rangesOverlap(a, b) {
  const as = str(a && a.dateStart);
  const ae = str(a && a.dateEnd) || as;
  const bs = str(b && b.dateStart);
  const be = str(b && b.dateEnd) || bs;
  if (!as || !bs) return false;
  return as <= be && bs <= ae;
}

function sameEventLoose(a, b) {
  const m = eventTitleMatch(a && a.title, b && b.title);
  if (m === 'strong') return true;
  return m === 'weak' && rangesOverlap(a, b);
}

/* 두 번 온 같은 이벤트 — 비어 있는 칸을 채우고 긴 쪽 글을 남긴다.
   제목은 더 믿을 만한 쪽(비전 high > 글자 파서 low)을 우선한다. */
function mergeEventInto(base, extra) {
  if (str(extra.title)) {
    const better = !str(base.title)
      || (str(base.confidence) === 'low' && str(extra.confidence) !== 'low')
      || (str(base.confidence) === str(extra.confidence) && str(extra.title).length > str(base.title).length);
    if (better) base.title = extra.title;
  }
  const starts = [base.dateStart, extra.dateStart].filter(Boolean).sort();
  const ends = [base.dateEnd, extra.dateEnd].filter(Boolean).sort();
  base.dateStart = starts[0] || base.dateStart || '';
  base.dateEnd = ends.length ? ends[ends.length - 1] : '';
  if (base.dateEnd && base.dateEnd <= base.dateStart) base.dateEnd = '';
  if (str(extra.timeText).length > str(base.timeText).length) base.timeText = extra.timeText;
  if (str(extra.place).length > str(base.place).length) base.place = extra.place;
  if (str(extra.desc).length > str(base.desc).length) base.desc = extra.desc;
  if (!str(base.url)) base.url = str(extra.url);
  if (str(extra.confidence) !== 'low') base.confidence = 'high';
  return base;
}

function mergePerformanceLists(base, extra) {
  const list = (Array.isArray(base) ? base : []).slice();
  const byKey = new Map(list.map((p) => [`${p.date}|${p.time}`, p]));
  let merged = 0;
  let added = 0;
  for (const p of Array.isArray(extra) ? extra : []) {
    if (!p || !p.date || !p.time) continue;
    const key = `${p.date}|${p.time}`;
    const prev = byKey.get(key);
    if (prev) {
      merged += 1;
      /* 같은 회차가 두 번 오면 출연진이 더 많은 쪽 하나만 남긴다 */
      if (Array.isArray(p.cast) && p.cast.length > (Array.isArray(prev.cast) ? prev.cast.length : 0)) prev.cast = p.cast;
      continue;
    }
    const row = { date: p.date, time: p.time, cast: Array.isArray(p.cast) ? p.cast : [] };
    byKey.set(key, row);
    list.push(row);
    added += 1;
  }
  list.sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  if (list.length > MAX_ROWS) list.length = MAX_ROWS;
  return { list, merged, added };
}

function mergeEventLists(base, extra) {
  const list = (Array.isArray(base) ? base : []).slice();
  let merged = 0;
  let added = 0;
  for (const ev of Array.isArray(extra) ? extra : []) {
    if (!ev) continue;
    const same = list.find((prev) => sameEventLoose(prev, ev));
    if (same) { merged += 1; mergeEventInto(same, ev); continue; }
    list.push(ev);
    added += 1;
  }
  if (list.length > MAX_ROWS) list.length = MAX_ROWS;
  return { list, merged, added };
}

function normalizeEvents(list, { sourceUrl, baseYear, periodStart, periodEnd }, stats) {
  const out = [];
  for (const raw of Array.isArray(list) ? list : []) {
    if (!raw || typeof raw !== 'object') continue;
    const title = str(raw.title).replace(/\s+/g, ' ').slice(0, 100);
    let start = str(raw.dateStart);
    let end = str(raw.dateEnd);
    if (!dayOf(start)) start = '';
    if (!dayOf(end)) end = '';
    if (!start && end) start = end;
    if (start && !end) end = '';
    if (!title || !start) continue;
    if (end && end < start) end = start;
    const item = {
      title,
      dateStart: start,
      dateEnd: end,
      timeText: str(raw.timeText).slice(0, 60),
      place: str(raw.place).slice(0, 80),
      desc: str(raw.desc).slice(0, 400),
      url: str(raw.url) || sourceUrl || '',
      confidence: str(raw.confidence) === 'low' ? 'low' : 'high',
    };
    /* 표기만 다른 같은 이벤트는 1건으로 (27차) */
    const same = out.find((prev) => sameEventLoose(prev, item));
    if (same) { mergeEventInto(same, item); if (stats) stats.merged += 1; continue; }
    out.push(item);
    if (out.length >= MAX_ROWS) break;
  }
  return out;
}

function normalizePerformances(list, { periodStart, periodEnd, baseYear }, stats) {
  const out = [];
  const byKey = new Map();
  const yearCtx = { baseYear, periodStart, periodEnd, today: new Date().toISOString().slice(0, 10) };
  for (const raw of Array.isArray(list) ? list : []) {
    if (!raw || typeof raw !== 'object') continue;
    let date = str(raw.date);
    let m;
    if (!dayOf(date)) {
      m = /^(\d{1,2})\s*[./]\s*(\d{1,2})$/.exec(date);
      /* 70차 — 연도가 없는 `1/12` 도 다가오는 해로 읽는다(올해로 붙이지 않는다) */
      date = m ? pickDateYear(Number(m[1]), Number(m[2]), null, yearCtx) : '';
    }
    if (!dayOf(date)) continue;
    const time = normTime(raw.time) || str(raw.time).match(/^\d{1,2}:\d{2}$/)?.[0] || '';
    if (!time) continue;
    if (periodStart && periodEnd && (date < periodStart || date > periodEnd)) continue;
    const cast = (Array.isArray(raw.cast) ? raw.cast : [raw.cast])
      .map((n) => str(n).replace(/[()]/g, ''))
      .filter((n) => n && n.length <= 20)
      .slice(0, 12);
    const key = `${date}|${time}`;
    const prev = byKey.get(key);
    if (prev) {
      /* 같은 회차가 두 번 오면 출연진이 더 많은 쪽 하나만 남긴다 */
      if (cast.length > prev.cast.length) prev.cast = cast;
      if (stats) stats.merged += 1;
      continue;
    }
    const row = { date, time, cast };
    byKey.set(key, row);
    out.push(row);
    if (out.length >= MAX_ROWS) break;
  }
  return out.sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
}

function pickOfficialLink(links) {
  const list = (Array.isArray(links) ? links : [])
    .map((l) => (typeof l === 'string' ? { url: l } : l))
    .filter((l) => l && isSafeUrl(l.url));
  const x = list.find((l) => xStatusOf(l.url));
  if (x) return str(x.url);
  const site = list.find((l) => !/instagram\.com|threads\.|youtu\.be|youtube\.com|tiktok\.com/i.test(str(l.url)));
  return site ? str(site.url) : '';
}

/* ── 재관람 카드·도장판 안내 판독 (55차 · mode: "stamp-board") ──────────
   앱의 `도장판 만들기·수정` 모달이 부른다. 공식 계정이 올린 **재관람 카드·
   도장판 안내 이미지**(또는 공지 링크·글)에서 도장판 이름·칸 수·혜택 구간·
   특이사항을 뽑아 돌려준다. 이미지는 앱이 도장판 이미지로 함께 저장하므로
   공지 판독은 아무 값도 저장하지 않는다(56차의 친구 일정만 D1 에 저장). */
function stampBoardPrompt({ showTitle }) {
  return [
    '너는 한국 공연(뮤지컬·연극)의 **재관람 카드·도장판 안내** 이미지를 읽어 주는 도우미다.',
    showTitle ? `작품 이름 참고: ${showTitle}` : '',
    '',
    '이미지에 실제로 보이는 것만 뽑아라. 보이지 않는 값은 빈 문자열·빈 배열로 두고 절대 지어내지 마라.',
    '- showTitle: 이미지에 적힌 작품 이름(있으면).',
    '- boardTitle: 도장판·카드 이름. `○○ 재관람 도장판`·`○○ MEMBERSHIP CARD`·`○○ 재관람 카드`처럼 적혀 있으면 그대로. 없으면 "".',
    '- slots: 도장(스탬프) 칸의 총 개수. 카드에 그려진 칸을 세거나 마지막 혜택 회차(`7회`·`STAMP 7`)를 기준으로 1~30 사이 정수. 모르면 0.',
    '- milestones: [{ "at": 회차 숫자, "label": 그 회차의 혜택, "count": 혜택 수량 }]. `3회 40% 할인권 2매` → {"at":3,"label":"40% 할인권 2매","count":2}. 회차 오름차순, label 은 40자 이내로 간결하게(금액·대상은 유지).',
    '- ⚠️ `1회 공연당 1번 적립`·`동일 회차 중복 적립 불가`·`1인 1매`·`매표소 지참`·`재발급 불가`·`유의사항` 처럼 적립·이용 안내 문장은 혜택 구간이 아니다. `at`(회차)이나 `slots` 로 옮기지 말고 bonusNote 에만 적어라.',
    '- milestones 의 label 은 혜택 이름만 적는다(예: `40% 할인권 2매`, `폴라로이드 1매(캐스트 지정)`, `미니 실황 OST`). `~됩니다`·`~합니다` 같은 문장을 label 로 쓰지 마라.',
    '- count: `2매`·`2장`·`2개`·`2권`처럼 수량이 적혀 있으면 그 숫자, 없으면 1. 수량을 절대 지어내지 마라.',
    '- bonusNote: 더블·트리플 적립, 1인 1매, 중복 사용 불가, 유효기간 같은 조건을 **한 줄 120자 이내**로. 없으면 "".',
    '- 이미지가 재관람 카드·도장판 안내가 아니면 slots 를 0 으로 두고 warnings 에 그 사실을 적어라.',
    '',
    '아래 JSON 만 출력해라(설명·마크다운 없이):',
    '{"showTitle":"","boardTitle":"","slots":0,"milestones":[{"at":3,"label":"","count":1}],"bonusNote":"","warnings":[""]}',
  ].filter(Boolean).join('\n');
}

async function stampBoardExtract(env, { showTitle, text, images }) {
  const parts = [{ text: stampBoardPrompt({ showTitle }) }];
  if (text) parts.push({ text: `공지 글(참고):\n${String(text).slice(0, 6000)}` });
  for (const img of (images || []).slice(0, MAX_IMAGES)) {
    parts.push({ inline_data: { mime_type: img.mime, data: img.b64 } });
  }
  const body = {
    contents: [{ role: 'user', parts }],
    /* 55차 보완 — 도장판 판독은 짧은 JSON 하나라 `thinking` 없이 바로 답하게 한다(응답 시간 편차·시간 초과 줄임).
       모델이 이 설정을 거절하면(gemini-flash-latest 등) 같은 요청을 빼고 한 번 더 시도한다. */
    generationConfig: { temperature: 0, responseMimeType: 'application/json', maxOutputTokens: 512, thinkingConfig: { thinkingBudget: 0 } },
    safetySettings: [],
  };
  const models = str(env && env.GEMINI_MODEL) ? [str(env.GEMINI_MODEL)] : DEFAULT_MODELS;
  const started = Date.now();
  let last = null;
  for (const model of models) {
    /* 모델을 갈아타다 오래 걸리지 않게 — 80초를 넘기면 다음 후보는 건너뛴다(앱은 2분까지 기다린다) */
    if (Date.now() - started > 80000) break;
    try {
      let got;
      try {
        got = await callGemini(env, model, body, STAMP_VISION_TIMEOUT);
      } catch (err) {
        if (!err || err.status !== 400) throw err;
        const plain = { ...body, generationConfig: { temperature: 0, responseMimeType: 'application/json', maxOutputTokens: 512 } };
        got = await callGemini(env, model, plain, STAMP_VISION_TIMEOUT);
      }
      if (got && typeof got === 'object') return { data: got, model };
      last = new Error('Gemini 응답을 JSON 으로 읽지 못했어요.');
    } catch (err) {
      last = err;
      /* 55차 보완 — 모델 이름이 바뀐 경우(404)뿐 아니라, 그 모델이 붐비거나(429) 잠시 죽었으면(5xx)
         다음 모델로 넘어간다(무료 한도는 모델마다 따로 잡힌다). */
      if (err && (err.status === 404 || err.status === 429 || err.status >= 500 || /not found/i.test(str(err.message)))) continue;
      break;
    }
  }
  throw last || new Error('Gemini 호출에 실패했어요.');
}

/* v4 · 45차 — 혜택 구간 label 이 적립·이용 안내 문장이면 버린다(예: `공연당 1번 적립됩니다(동일 회차 …)`).
   할인·포토 같은 혜택 낱말이 함께 있는 라벨은 살린다. */
const STAMP_RULE_LABEL_RE = /(적립\s*(?:됩니다|돼요|가능|불가|누적|완료|없이)|공연당|관람당|인당|회당|동일\s*회차|중복\s*(?:적립|사용|수령|불가)|1인\s*1매|매표소|신분증|지참|유의\s*사항|재발급|발급\s*(?:기간|가능|부터|시)|분실|훼손|합산|본\s*카드|지난\s*공연|현장\s*구매|티켓\s*수령|예매처|공연\s*(?:시작|종료|당일)|운영\s*시간|불가합니다|됩니다|합니다|있습니다|예정입니다|주세요|바랍니다|안내\s*$)/;
const STAMP_STRONG_LABEL_RE = /(할인|증정|쿠폰|무료|교환|OST|포토|폴라로이드|포스터|키트|엽서|다이어리|프로그램북|승선권|동행증|배지|스티커|키링|실황|굿즈|선물|문답|%|원)/i;
function isStampRuleLabel(label) {
  const s = str(label).replace(/\s+/g, ' ').trim();
  if (!s) return true;
  if (STAMP_RULE_LABEL_RE.test(s) && !STAMP_STRONG_LABEL_RE.test(s)) return true;
  return s.length > 24 && /(다|요|음|함)[.)]?$/.test(s) && !STAMP_STRONG_LABEL_RE.test(s);
}

/* 혜택 구간 — 1~30 회차만, 회차 오름차순, 같은 회차는 긴 라벨 하나.
   55차 보완 — 혜택 수량(`2매`·`2장`)도 함께 읽어 `count` 로 돌려준다(1~20). */
function normalizeStampMilestones(raw) {
  const out = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    if (!item || typeof item !== 'object') continue;
    const at = Number(str(item.at).replace(/[^0-9]/g, ''));
    if (!(at >= 1 && at <= 30)) continue;
    const label = str(item.label).replace(/\s+/g, ' ').slice(0, 40);
    if (!label) continue;
    /* v4 · 45차 — 적립·이용 안내 문장은 혜택 구간에서 버린다 */
    if (isStampRuleLabel(label)) continue;
    /* 수량 — 모델이 준 count, 없으면 라벨의 `2매`·`2장`에서 */
    let count = Number(str(item.count).replace(/[^0-9]/g, '')) || 0;
    if (!(count >= 1)) {
      const m = label.match(/(\d{1,2})\s*(?:매|장|개|권|포인트|명)/);
      count = m ? Number(m[1]) : 1;
    }
    count = Math.min(20, Math.max(1, Math.round(count)));
    const prev = out.find((m) => m.at === at);
    if (prev) { if (label.length > prev.label.length) { prev.label = label; prev.count = count; } continue; }
    out.push({ at, label, count });
  }
  return out.sort((a, b) => a.at - b.at);
}

/* 판독 결과 다듬기 — 칸 수는 `1~30`, 마지막 혜택 회차보다 작으면 올린다 */
function normalizeStampBoard(data) {
  const src = data && typeof data === 'object' ? data : {};
  const rawMs = Array.isArray(src.milestones) ? src.milestones : [];
  const milestones = normalizeStampMilestones(rawMs);
  const lastAt = milestones.length ? milestones[milestones.length - 1].at : 0;
  let slots = Number(str(src.slots).replace(/[^0-9]/g, '')) || 0;
  if (!(slots >= 1)) slots = lastAt;
  slots = Math.min(30, Math.max(slots, lastAt));
  /* v4 · 45차 — 모델이 준 혜택 구간이 전부 적립·이용 안내 문장이면 칸 수도 믿지 않는다(예: 1칸) */
  if (rawMs.length && !milestones.length) slots = 0;
  return {
    showTitle: str(src.showTitle).replace(/\s+/g, ' ').slice(0, 80),
    boardTitle: str(src.boardTitle).replace(/\s+/g, ' ').slice(0, 60),
    slots,
    milestones,
    bonusNote: str(src.bonusNote).replace(/\s+/g, ' ').slice(0, 120),
    warnings: (Array.isArray(src.warnings) ? src.warnings : []).map((w) => str(w).slice(0, 200)).filter(Boolean).slice(0, 4),
  };
}

async function handleStampBoard(request, env, body, origin) {
  const showTitle = str(body.showTitle).slice(0, 120);
  const noticeUrl = str(body.noticeUrl || body.url);
  const notes = [];
  let text = str(body.noticeText || body.text).slice(0, 6000);
  let sourceUrl = '';
  const images = [];                       // [{ mime, b64 }]
  const imageUrls = [];                    // 화면에 보여 줄 원본 주소 (링크로 받았을 때)
  const inline = dataUrlToImage(body.imageBase64);
  if (inline) images.push(inline);

  /* 이미지 없이 링크만 왔으면 서버가 대신 받아 글·이미지를 꺼낸다 */
  if (!images.length && noticeUrl) {
    if (!isSafeUrl(noticeUrl)) {
      return json({ ok: false, error: '공지 주소를 확인해 주세요(http·https 주소만 읽어요).', reason: 'link' }, 400, origin, env);
    }
    sourceUrl = noticeUrl;
    const xInfo = xStatusOf(noticeUrl);
    try {
      if (xInfo) {
        const got = await readXPost(xInfo);
        if (got.text) text = [text, got.text].filter(Boolean).join('\n\n').slice(0, 6000);
        for (const im of (got.images || []).slice(0, 2)) imageUrls.push(str(im.url));
        notes.push(`X 게시물에서 글${imageUrls.length ? ` · 이미지 ${imageUrls.length}장` : ''}을 찾았어요.`);
      } else {
        const got = await readPage(noticeUrl);
        if (got.text) text = [text, got.text].filter(Boolean).join('\n\n').slice(0, 6000);
        for (const im of (got.images || []).slice(0, 2)) imageUrls.push(str(im.url));
        notes.push(`공지 페이지에서 글${imageUrls.length ? ` · 이미지 ${imageUrls.length}장` : ''}을 찾았어요.`);
      }
    } catch (err) {
      return json({
        ok: false,
        error: str(err && err.message) || '공지 링크를 읽지 못했어요.',
        reason: 'link',
        hint: '공지 캡처 이미지를 올리거나 공지 글을 붙여넣어 주세요.',
      }, 502, origin, env);
    }
    for (const url of imageUrls) {
      if (images.length >= 2) break;
      const bytes = await fetchImageBytes(url);
      if (bytes) images.push(bytes);
    }
  }

  if (!images.length && !text) {
    return json({
      ok: false,
      error: '읽을 재관람 카드 공지가 없어요. 공지 이미지나 링크·글 중 하나를 넣어 주세요.',
      reason: 'empty',
    }, 400, origin, env);
  }
  if (!str(env && env.GEMINI_API_KEY)) {
    return json({
      ok: false,
      error: '이 서버에는 이미지 판독 키가 없어요(GEMINI_API_KEY).',
      reason: 'no-vision',
      hint: '공지 글을 붙여넣어 주시면 글자만으로 채워 드려요.',
    }, 200, origin, env);
  }

  let model = '';
  let out;
  try {
    /* Gemini 가 가끔 느려 60초 안에 답을 못 준다(2026-12-17 실측 — 같은 사진이 3초·28초·60초 초과로 달라짐).
       시간 초과·과부하(503)면 한 번 더 시도한다. */
    let got = null;
    for (let attempt = 0; attempt < 2 && !got; attempt += 1) {
      try {
        got = await stampBoardExtract(env, { showTitle, text, images });
      } catch (err) {
        const retryable = /aborted|timeout|Gemini 503|Gemini 502|Gemini 500/i.test(str(err && err.message));
        if (!retryable || attempt === 1) throw err;
      }
    }
    model = got.model;
    out = normalizeStampBoard(got.data);
    if (images.length) notes.push(`이미지 ${images.length}장을 Gemini(${model})로 읽었어요.`);
  } catch (err) {
    /* 무료 한도(429)는 잠깐 기다리면 풀린다 — 원인을 그대로 알려 준다 */
    const busy = !!err && (err.status === 429 || /429/.test(str(err.message)));
    return json({
      ok: false,
      error: busy
        ? '지금 판독 요청이 몰려 잠시 막혔어요(무료 한도 429). 1~2분 뒤 다시 시도해 주세요.'
        : `이미지 판독에 실패했어요(${str(err && err.message) || '알 수 없는 오류'}).`,
      reason: busy ? 'busy' : 'vision',
      hint: busy ? '기다리는 동안 공지 글을 붙여넣어도 같은 판독을 할 수 있어요.' : '잠시 뒤 다시 시도하거나 공지 글을 붙여넣어 주세요.',
    }, 502, origin, env);
  }

  if (!out.slots && !out.milestones.length) {
    return json({
      ok: false,
      error: '이 이미지에서 재관람 도장판 정보를 찾지 못했어요.',
      reason: 'nothing',
      showTitle: out.showTitle,
      boardTitle: out.boardTitle,
      notes,
      warnings: out.warnings,
      hint: '도장 칸과 혜택이 보이는 재관람 카드 안내 이미지인지 확인해 주세요. 직접 입력해도 돼요.',
      visionModel: model,
      version: VERSION,
    }, 200, origin, env);
  }

  return json({
    ok: true,
    showTitle: out.showTitle,
    boardTitle: out.boardTitle,
    slots: out.slots,
    milestones: out.milestones,
    bonusNote: out.bonusNote,
    sourceUrl,
    images: imageUrls.map((url) => ({ url })),
    notes,
    warnings: out.warnings,
    visionModel: model,
    version: VERSION,
  }, 200, origin, env);
}

/* ══ 56차 · 친구 관극 일정 공유 ══════════════════════════════════════
   D1 표 `friend_shares` 한 줄이 한 사람의 공유입니다.
     share_code     친구에게 주는 코드(읽기용, 12~16자 영숫자)
     write_key_hash 쓰기 키의 SHA-256 (원본 키는 서버에 저장하지 않는다)
     nickname       친구 달력에 보일 별명
     payload_json   화이트리스트 필드만 담은 일정 배열
     content_hash   내용 지문 — 같으면 UPDATE 를 건너뛴다(무료 쓰기 한도 절약)
     updated_at / created_at

   앱과 **같은 규칙**으로 한 번 더 정제한다(이중 정제). 앱이 무엇을 보내든
   날짜·시간·작품명·상태 밖의 값(예매번호·금액·좌석·메모)은 여기서 사라진다. */

function originAllowed(origin, env) {
  if (!origin) return true;                     // 브라우저 밖(curl·서버 간) 요청
  return !!(corsHeaders(origin, env)['Access-Control-Allow-Origin']);
}

async function readJsonBody(request, max = FRIEND_MAX_BODY, tooLargeMessage = '보낼 내용이 너무 커요(일정을 줄여 주세요).') {
  const text = await request.text();
  if (text.length > max) {
    const err = new Error(tooLargeMessage);
    err.status = 413;
    throw err;
  }
  try {
    const body = JSON.parse(text || '{}');
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('object');
    return body;
  } catch (_) {
    const err = new Error('요청 본문이 JSON 이 아니에요.');
    err.status = 400;
    throw err;
  }
}

function friendCode() {
  const bytes = new Uint8Array(FRIEND_CODE_LEN);
  crypto.getRandomValues(bytes);
  let out = '';
  for (const b of bytes) out += FRIEND_CODE_ALPHABET[b % FRIEND_CODE_ALPHABET.length];
  return out;
}

function friendWriteKey() {
  const bytes = new Uint8Array(FRIEND_WRITE_KEY_LEN);
  crypto.getRandomValues(bytes);
  let out = '';
  for (const b of bytes) out += FRIEND_CODE_ALPHABET[b % FRIEND_CODE_ALPHABET.length];
  return out;
}

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text)));
  let out = '';
  for (const b of new Uint8Array(buf)) out += b.toString(16).padStart(2, '0');
  return out;
}

function normFriendNickname(value) {
  return str(value).replace(/\s+/g, ' ').slice(0, FRIEND_NICK_MAX);
}

function friendEventKey(ev) {
  return `${ev.date} ${ev.time} ${ev.showTitle} ${ev.showId} ${ev.status}`;
}

function sanitizeFriendEvents(events) {
  const out = [];
  const seen = new Set();
  if (!Array.isArray(events)) return out;
  for (const raw of events.slice(0, FRIEND_MAX_EVENTS)) {
    if (!raw || typeof raw !== 'object') continue;
    const date = str(raw.date);
    if (!dayOf(date)) continue;
    const status = str(raw.status);
    if (!FRIEND_STATUSES.includes(status)) continue;
    const ev = {
      date,
      time: normTime(raw.time),
      showId: str(raw.showId).slice(0, FRIEND_SHOW_ID_MAX),
      showTitle: str(raw.showTitle).slice(0, FRIEND_SHOW_TITLE_MAX),
      status,
    };
    const key = friendEventKey(ev);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(ev);
  }
  out.sort((a, b) => {
    const ka = friendEventKey(a);
    const kb = friendEventKey(b);
    if (ka === kb) return 0;
    return ka < kb ? -1 : 1;
  });
  return out;
}

/* 앱(`js/friends.js`)과 같은 규칙 — 별명 + 정제된 일정의 SHA-256 */
async function friendContentHash(nickname, events) {
  return sha256Hex(JSON.stringify({ nickname: normFriendNickname(nickname), events: sanitizeFriendEvents(events) }));
}

function friendDbMissing(origin, env) {
  return json({
    ok: false,
    error: '친구 일정 저장소(D1)가 아직 연결되지 않았어요.',
    reason: 'no-db',
    hint: '서버의 D1 바인딩(DB · yeonmyu-friends)을 확인해 주세요.',
    hasFriendsDb: !!(env && env.DB),
    version: VERSION,
  }, 503, origin, env);
}

async function friendRowGet(env, code) {
  return env.DB.prepare(
    'SELECT share_code, write_key_hash, nickname, payload_json, content_hash, updated_at, created_at FROM friend_shares WHERE share_code = ?1',
  ).bind(code).first();
}

async function friendRowExists(env, code) {
  const row = await env.DB.prepare('SELECT share_code FROM friend_shares WHERE share_code = ?1').bind(code).first();
  return !!row;
}

function friendShareView(row) {
  let events = [];
  try { events = sanitizeFriendEvents(JSON.parse(row.payload_json)); } catch (_) { events = []; }
  return {
    ok: true,
    shareCode: row.share_code,
    nickname: row.nickname,
    updatedAt: row.updated_at,
    events,
    version: VERSION,
  };
}

async function handleFriendSharePost(request, env, origin) {
  if (!env || !env.DB) return friendDbMissing(origin, env);
  let body;
  try { body = await readJsonBody(request); }
  catch (err) { return json({ ok: false, error: str(err.message), reason: 'bad-request' }, err.status || 400, origin, env); }

  if (!Array.isArray(body.events)) {
    return json({ ok: false, error: '일정 목록(events)이 없어요.', reason: 'bad-request' }, 400, origin, env);
  }
  const nickname = normFriendNickname(body.nickname);
  const events = sanitizeFriendEvents(body.events);
  const payload = JSON.stringify(events);
  if (payload.length > FRIEND_MAX_BODY) {
    return json({ ok: false, error: '일정이 너무 많아요. 공유할 일정을 줄여 주세요.', reason: 'too-many' }, 413, origin, env);
  }
  const hash = await friendContentHash(nickname, events);
  const now = new Date().toISOString();
  const code = str(body.shareCode).toUpperCase();

  /* ① 새 공유 — 코드·쓰기 키를 발급한다 */
  if (!code) {
    const writeKey = friendWriteKey();
    const keyHash = await sha256Hex(writeKey);
    for (let i = 0; i < 5; i += 1) {
      const next = friendCode();
      if (await friendRowExists(env, next)) continue;
      await env.DB.prepare(
        'INSERT INTO friend_shares (share_code, write_key_hash, nickname, payload_json, content_hash, updated_at, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)',
      ).bind(next, keyHash, nickname, payload, hash, now, now).run();
      return json({
        ok: true,
        skipped: false,
        shareCode: next,
        writeKey,
        nickname,
        contentHash: hash,
        updatedAt: now,
        version: VERSION,
      }, 200, origin, env);
    }
    return json({ ok: false, error: '공유 코드를 만들지 못했어요. 잠시 뒤 다시 시도해 주세요.', reason: 'code-failed' }, 500, origin, env);
  }

  /* ② 이미 있는 공유 — 쓰기 키 검증 */
  if (!FRIEND_CODE_RE.test(code)) {
    return json({ ok: false, error: '공유 코드 모양이 맞지 않아요.', reason: 'bad-code' }, 400, origin, env);
  }
  const row = await friendRowGet(env, code);
  if (!row) {
    return json({
      ok: false,
      error: '공유 코드를 찾지 못했어요. 내 일정 공유를 다시 켜면 새 코드가 발급돼요.',
      reason: 'not-found',
    }, 404, origin, env);
  }
  const writeKey = str(body.writeKey);
  if (!writeKey) {
    return json({ ok: false, error: '쓰기 키가 없어요.', reason: 'no-key' }, 403, origin, env);
  }
  if (await sha256Hex(writeKey) !== row.write_key_hash) {
    return json({ ok: false, error: '쓰기 키가 맞지 않아요.', reason: 'bad-key' }, 403, origin, env);
  }

  /* ③ 내용이 그대로면 D1 쓰기를 건너뛴다(무료 쓰기 한도 절약) */
  const provided = str(body.contentHash);
  if ((provided && provided === row.content_hash) || hash === row.content_hash) {
    return json({
      ok: true,
      skipped: true,
      shareCode: row.share_code,
      nickname: row.nickname,
      contentHash: row.content_hash,
      updatedAt: row.updated_at,
      version: VERSION,
    }, 200, origin, env);
  }

  await env.DB.prepare(
    'UPDATE friend_shares SET nickname = ?1, payload_json = ?2, content_hash = ?3, updated_at = ?4 WHERE share_code = ?5',
  ).bind(nickname, payload, hash, now, code).run();
  return json({
    ok: true,
    skipped: false,
    shareCode: code,
    nickname,
    contentHash: hash,
    updatedAt: now,
    version: VERSION,
  }, 200, origin, env);
}

async function handleFriendShareDelete(request, env, origin) {
  if (!env || !env.DB) return friendDbMissing(origin, env);
  let body;
  try { body = await readJsonBody(request, 4096); }
  catch (err) { return json({ ok: false, error: str(err.message), reason: 'bad-request' }, err.status || 400, origin, env); }
  const code = str(body.shareCode).toUpperCase();
  const writeKey = str(body.writeKey);
  if (!FRIEND_CODE_RE.test(code) || !writeKey) {
    return json({ ok: false, error: '공유 코드와 쓰기 키를 함께 보내 주세요.', reason: 'bad-request' }, 400, origin, env);
  }
  const row = await friendRowGet(env, code);
  if (!row) {
    return json({ ok: false, error: '이미 공유가 꺼져 있어요.', reason: 'not-found' }, 404, origin, env);
  }
  if (await sha256Hex(writeKey) !== row.write_key_hash) {
    return json({ ok: false, error: '쓰기 키가 맞지 않아요.', reason: 'bad-key' }, 403, origin, env);
  }
  await env.DB.prepare('DELETE FROM friend_shares WHERE share_code = ?1').bind(code).run();
  return json({ ok: true, deleted: true, shareCode: code, version: VERSION }, 200, origin, env);
}

async function handleFriendRotate(request, env, origin) {
  if (!env || !env.DB) return friendDbMissing(origin, env);
  let body;
  try { body = await readJsonBody(request, 4096); }
  catch (err) { return json({ ok: false, error: str(err.message), reason: 'bad-request' }, err.status || 400, origin, env); }
  const code = str(body.shareCode).toUpperCase();
  const writeKey = str(body.writeKey);
  if (!FRIEND_CODE_RE.test(code) || !writeKey) {
    return json({ ok: false, error: '공유 코드와 쓰기 키를 함께 보내 주세요.', reason: 'bad-request' }, 400, origin, env);
  }
  const row = await friendRowGet(env, code);
  if (!row) {
    return json({ ok: false, error: '공유 코드를 찾지 못했어요. 내 일정 공유를 다시 켜면 새 코드가 발급돼요.', reason: 'not-found' }, 404, origin, env);
  }
  if (await sha256Hex(writeKey) !== row.write_key_hash) {
    return json({ ok: false, error: '쓰기 키가 맞지 않아요.', reason: 'bad-key' }, 403, origin, env);
  }
  const now = new Date().toISOString();
  for (let i = 0; i < 5; i += 1) {
    const next = friendCode();
    if (await friendRowExists(env, next)) continue;
    await env.DB.prepare(
      'UPDATE friend_shares SET share_code = ?1, updated_at = ?2 WHERE share_code = ?3',
    ).bind(next, now, code).run();
    return json({ ok: true, shareCode: next, updatedAt: now, version: VERSION }, 200, origin, env);
  }
  return json({ ok: false, error: '새 코드를 만들지 못했어요. 잠시 뒤 다시 시도해 주세요.', reason: 'code-failed' }, 500, origin, env);
}

async function handleFriendShareGet(request, env, origin, rawCode) {
  if (!env || !env.DB) return friendDbMissing(origin, env);
  const code = str(rawCode).toUpperCase();
  if (!FRIEND_CODE_RE.test(code)) {
    return json({ ok: false, error: '공유 코드 모양이 맞지 않아요.', reason: 'bad-code' }, 400, origin, env);
  }
  const row = await friendRowGet(env, code);
  if (!row) {
    return json({
      ok: false,
      error: '공유 코드를 찾지 못했어요. 코드가 바뀌었거나 공유가 꺼졌어요.',
      reason: 'not-found',
    }, 404, origin, env);
  }
  /* write_key_hash 는 어떤 응답에도 넣지 않는다 */
  return json(friendShareView(row), 200, origin, env);
}

/* ══ v3 · 10차 — 시야 후기 공유 게시판 (D1 `sight_reviews`) ════════════════
   표는 `worker/schema-sight.sql`. `yeonmyu-notice` 가 이미 쓰는 D1 바인딩
   `REQ_DB`(yeonmyu-requests)에 함께 둔다(새 D1·추가 요금 없음).
     · 익명 번호 `seq` 는 공연별 1, 2, 3… — INSERT 한 문장 안에서 `MAX(seq)+1` 을
       뽑아 원자적으로 발급하고, 동시에 겹치면 UNIQUE(show_id, seq) 로 거절된 쪽이
       다시 시도한다. `anon_name` = `${show_title}${seq}`.
     · 수정·삭제 권한은 작성 기기가 만든 랜덤 `editKey` — 서버는 SHA-256 해시만 저장하고
       어떤 응답에도 넣지 않는다.
     · `watched_badge` 는 관극 카드에서 공유한 후기면 `YYMMDD`+`D`/`N`/`MD`, 단독 등록은 NULL. */

const SIGHT_MAX_BODY = 720 * 1024;      // 요청 본문 상한(메모 10,000자 + 사진 3장 base64 포함 · v3 · 38차 128KB→720KB)
const SIGHT_MEMO_MAX = 10000;          // 시야 메모 최대 글자 수
const SIGHT_SHOW_ID_MAX = 80;
const SIGHT_SHOW_TITLE_MAX = 120;
const SIGHT_VENUE_ID_MAX = 80;
const SIGHT_SEAT_KEY_MAX = 160;
const SIGHT_SEAT_LABEL_MAX = 120;
const SIGHT_EDIT_KEY_MIN = 8;
const SIGHT_EDIT_KEY_MAX = 256;
const SIGHT_LIMIT_DEFAULT = 10;
const SIGHT_LIMIT_MAX = 50;
const SIGHT_BADGE_RE = /^\d{6}(MD|D|N)$/;
const SIGHT_SEQ_RETRIES = 8;
/* v3 · 38차 — 시야 후기 사진 첨부(최대 3장 · 장당 150KB · 합계 400KB · data URL)
   표는 `sight_review_photos` 로 분리해 목록 조회(`GET /sight/reviews`)가 커지지 않게 한다. */
const SIGHT_MAX_PHOTOS = 3;
const SIGHT_PHOTO_MAX_BYTES = 150 * 1024;        // 사진 한 장 상한(디코딩 바이트)
const SIGHT_PHOTO_TOTAL_MAX_BYTES = 400 * 1024;  // 후기 한 건 사진 합계 상한(디코딩 바이트)
const SIGHT_PHOTO_DATA_URL_RE = /^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/]+={0,2})$/;
const SIGHT_COLS = 'id, show_id, show_title, venue_id, seat_key, seat_label, seq, anon_name, star_sight, star_seat, star_sound, memo, watched_badge, created_at, updated_at';
const SIGHT_COLS_COUNT = `${SIGHT_COLS}, (SELECT COUNT(*) FROM sight_review_photos p WHERE p.review_id = sight_reviews.id) AS photo_count`;
const SIGHT_SCHEMA_SQL = [
  `CREATE TABLE IF NOT EXISTS sight_reviews (
    id TEXT PRIMARY KEY,
    show_id TEXT NOT NULL,
    show_title TEXT NOT NULL,
    venue_id TEXT,
    seat_key TEXT NOT NULL,
    seat_label TEXT NOT NULL,
    seq INTEGER NOT NULL,
    anon_name TEXT NOT NULL,
    star_sight INTEGER NOT NULL,
    star_seat INTEGER NOT NULL,
    star_sound INTEGER NOT NULL,
    memo TEXT NOT NULL DEFAULT '',
    watched_badge TEXT,
    edit_key_hash TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (show_id, seq)
  )`,
  'CREATE INDEX IF NOT EXISTS idx_sight_show_seat ON sight_reviews (show_id, seat_key, created_at DESC)',
  'CREATE INDEX IF NOT EXISTS idx_sight_show ON sight_reviews (show_id)',
  /* v3 · 38차 — 후기 사진(1줄 = 1장). review_id + idx 로 묶고 UNIQUE(review_id, idx) 색인이
     review_id 조회·idx 순서를 그대로 받쳐 준다. */
  `CREATE TABLE IF NOT EXISTS sight_review_photos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    review_id TEXT NOT NULL,
    idx INTEGER NOT NULL,
    mime TEXT NOT NULL,
    data_url TEXT NOT NULL,
    byte_size INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE (review_id, idx)
  )`,
];

let sightReadyAt = 0;
let sightPhotosReadyAt = 0;

function sightDb(env) { return (env && env.REQ_DB) || null; }

function sightDbMissing(origin, env) {
  return json({
    ok: false,
    error: '시야 후기 저장소(D1)가 아직 연결되지 않았어요.',
    reason: 'no-db',
    hasSightDb: false,
    version: VERSION,
  }, 503, origin, env);
}

/* 표가 없으면 한 번 만든다(기존 `update_requests` 와 같은 방식).
   한 번 확인되면 이 인스턴스에서는 다시 확인하지 않는다. */
async function sightDbEnsure(env) {
  const db = sightDb(env);
  if (!db) throw new Error('no-db');
  for (const sql of SIGHT_SCHEMA_SQL) {
    try {
      await db.prepare(sql).run();
    } catch (err) {
      if (!/already exists|duplicate column/i.test(str(err && err.message))) throw err;
    }
  }
}

async function sightDbReady(env) {
  const db = sightDb(env);
  if (!db) return false;
  if (sightReadyAt && sightPhotosReadyAt) return true;
  try {
    const res = await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('sight_reviews', 'sight_review_photos')").all();
    const names = ((res && res.results) || []).map((r) => str(r.name));
    /* v3 · 38차 — 사진 표가 아직 없으면(2.11.0 에서 올린 DB) 여기서 함께 만든다 */
    if (!names.includes('sight_reviews') || !names.includes('sight_review_photos')) await sightDbEnsure(env);
    sightReadyAt = Date.now();
    sightPhotosReadyAt = Date.now();
    return true;
  } catch (err) {
    console.error('[sight/db]', str(err && err.message));
    return false;
  }
}

/* v3 · 38차 — `/health` 의 `hasSightPhotos` 용: 사진 표까지 준비됐는지 */
async function sightPhotosReady(env) {
  return (await sightDbReady(env)) && !!sightPhotosReadyAt;
}

function sightBadRequest(origin, env, error, field) {
  return json({ ok: false, error, reason: 'bad-request', ...(field ? { field } : {}) }, 400, origin, env);
}

function sightNotFound(origin, env) {
  return json({
    ok: false,
    error: '후기를 찾지 못했어요. 이미 삭제되었을 수 있어요.',
    reason: 'not-found',
  }, 404, origin, env);
}

function sightForbidden(origin, env, error) {
  return json({ ok: false, error, reason: 'bad-key' }, 403, origin, env);
}

function sightStarValue(value) {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') return null;
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;
}

function sightMemoValue(value) {
  if (value === null || value === undefined) return { ok: true, value: '' };
  if (typeof value !== 'string') return { ok: false };
  if ([...value].length > SIGHT_MEMO_MAX) return { ok: false, tooLong: true };
  return { ok: true, value };
}

function sightBadgeValue(value) {
  const s = str(value).toUpperCase();
  if (!s) return { ok: true, value: null };
  if (!SIGHT_BADGE_RE.test(s)) return { ok: false };
  const mm = Number(s.slice(2, 4));
  const dd = Number(s.slice(4, 6));
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return { ok: false };
  return { ok: true, value: s };
}

function sightEditKeyOf(request, body) {
  const fromHeader = str(request.headers.get('X-Edit-Key'));
  if (fromHeader) return fromHeader;
  return typeof (body && body.editKey) === 'string' ? body.editKey : '';
}

/* v3 · 38차 — 사진 data URL 한 장 검증.
   형식 `data:image/(webp|jpeg|png);base64,…` · base64 디코딩 길이 1~150KB · 매직 바이트 일치까지 본다. */
function sightPhotoMagicOk(mime, bin) {
  const c = (i) => bin.charCodeAt(i);
  if (mime === 'image/webp') {
    return bin.length >= 12 && c(0) === 0x52 && c(1) === 0x49 && c(2) === 0x46 && c(3) === 0x46
      && c(8) === 0x57 && c(9) === 0x45 && c(10) === 0x42 && c(11) === 0x50;
  }
  if (mime === 'image/jpeg') return bin.length >= 3 && c(0) === 0xff && c(1) === 0xd8 && c(2) === 0xff;
  if (mime === 'image/png') {
    return bin.length >= 8 && c(0) === 0x89 && c(1) === 0x50 && c(2) === 0x4e && c(3) === 0x47
      && c(4) === 0x0d && c(5) === 0x0a && c(6) === 0x1a && c(7) === 0x0a;
  }
  return false;
}

function sightPhotoParse(raw) {
  if (typeof raw !== 'string' || !raw) return { ok: false, reason: 'format' };
  const m = SIGHT_PHOTO_DATA_URL_RE.exec(raw);
  if (!m) return { ok: false, reason: 'format' };
  const mime = m[1];
  const b64 = m[2];
  if (b64.length % 4 !== 0) return { ok: false, reason: 'format' };
  /* 상한을 넘길 만큼 긴 글자는 디코딩 전에 거른다(base64 는 3바이트 → 4글자) */
  if ((b64.length / 4) * 3 > SIGHT_PHOTO_MAX_BYTES + 3) return { ok: false, reason: 'too-large' };
  let bin;
  try { bin = atob(b64); } catch (_) { return { ok: false, reason: 'format' }; }
  const byteSize = bin.length;
  if (byteSize < 1) return { ok: false, reason: 'format' };
  if (byteSize > SIGHT_PHOTO_MAX_BYTES) return { ok: false, reason: 'too-large' };
  if (!sightPhotoMagicOk(mime, bin)) return { ok: false, reason: 'format' };
  return { ok: true, value: { mime, dataUrl: `data:${mime};base64,${b64}`, byteSize } };
}

/* 요청의 `photos` 배열 검증 — `undefined`·`null`·`[]` 는 사진 없음(빈 배열). */
function sightPhotosValue(raw) {
  if (raw === undefined || raw === null) return { ok: true, value: [] };
  if (!Array.isArray(raw)) {
    return { ok: false, status: 400, reason: 'bad-request', error: '사진(photos)은 data URL 문자열 배열이어야 해요.' };
  }
  if (raw.length > SIGHT_MAX_PHOTOS) {
    return { ok: false, status: 400, reason: 'bad-request', error: `사진은 후기당 최대 ${SIGHT_MAX_PHOTOS}장까지 올릴 수 있어요.` };
  }
  const out = [];
  let total = 0;
  for (let i = 0; i < raw.length; i += 1) {
    const p = sightPhotoParse(raw[i]);
    if (!p.ok) {
      if (p.reason === 'too-large') {
        return { ok: false, status: 413, reason: 'too-large', error: `사진 한 장은 ${Math.round(SIGHT_PHOTO_MAX_BYTES / 1024)}KB 이하여야 해요.` };
      }
      return { ok: false, status: 400, reason: 'bad-request', error: `사진 ${i + 1}번째가 올바른 이미지 data URL(image/webp · image/jpeg · image/png;base64)이 아니에요.` };
    }
    total += p.value.byteSize;
    if (total > SIGHT_PHOTO_TOTAL_MAX_BYTES) {
      return { ok: false, status: 413, reason: 'too-large', error: `사진은 합쳐서 ${Math.round(SIGHT_PHOTO_TOTAL_MAX_BYTES / 1024)}KB 이하여야 해요.` };
    }
    out.push(p.value);
  }
  return { ok: true, value: out };
}

function sightPhotosError(origin, env, v) {
  return json({ ok: false, error: v.error, reason: v.reason, field: 'photos' }, v.status || 400, origin, env);
}

function sightReviewPhotoView(row) {
  return {
    id: Number(row.id) || 0,
    idx: Number(row.idx) || 0,
    mime: str(row.mime),
    dataUrl: row.data_url == null ? '' : String(row.data_url),
    byteSize: Number(row.byte_size) || 0,
  };
}

function sightPhotoInsertStmts(db, reviewId, photos, now) {
  return photos.map((p, i) => db.prepare(
    'INSERT INTO sight_review_photos (review_id, idx, mime, data_url, byte_size, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)',
  ).bind(reviewId, i, p.mime, p.dataUrl, p.byteSize, now));
}

function sightRound1(value) { return Math.round(value * 10) / 10; }

/* 공개용 후기 한 건 — edit_key_hash 는 절대 넣지 않는다 */
function sightReviewView(row) {
  const starSight = Number(row.star_sight) || 0;
  const starSeat = Number(row.star_seat) || 0;
  const starSound = Number(row.star_sound) || 0;
  return {
    id: str(row.id),
    showId: str(row.show_id),
    showTitle: str(row.show_title),
    venueId: row.venue_id == null || row.venue_id === '' ? null : str(row.venue_id),
    seatKey: str(row.seat_key),
    seatLabel: str(row.seat_label),
    seq: Number(row.seq) || 0,
    anonName: str(row.anon_name),
    starSight,
    starSeat,
    starSound,
    avg: sightRound1((starSight + starSeat + starSound) / 3),
    memo: row.memo == null ? '' : String(row.memo),
    watchedBadge: row.watched_badge ? str(row.watched_badge) : null,
    /* v3 · 38차 — 사진 개수(실제 data URL 은 includePhotos=1 또는 /sight/reviews/:id/photos 로) */
    photoCount: Number(row.photo_count) || 0,
    createdAt: str(row.created_at),
    updatedAt: str(row.updated_at),
  };
}

async function sightRowGet(env, id) {
  return sightDb(env).prepare(`SELECT ${SIGHT_COLS_COUNT} FROM sight_reviews WHERE id = ?1`).bind(id).first();
}

async function sightAuthRow(env, id) {
  return sightDb(env).prepare(`SELECT ${SIGHT_COLS_COUNT}, edit_key_hash FROM sight_reviews WHERE id = ?1`).bind(id).first();
}

/* GET /sight/summary?showId=… — 좌석별 평균 별점·개수 */
async function handleSightSummary(request, env, origin, url) {
  if (!(await sightDbReady(env))) return sightDbMissing(origin, env);
  const showId = str(url.searchParams.get('showId'));
  if (!showId) return sightBadRequest(origin, env, 'showId 가 없어요.', 'showId');
  if (showId.length > SIGHT_SHOW_ID_MAX) return sightBadRequest(origin, env, 'showId 가 너무 길어요.', 'showId');
  const res = await sightDb(env).prepare(
    `SELECT s.seat_key AS seat_key,
            (SELECT s2.seat_label FROM sight_reviews s2
              WHERE s2.show_id = s.show_id AND s2.seat_key = s.seat_key
              ORDER BY s2.created_at DESC, s2.seq DESC LIMIT 1) AS seat_label,
            SUM(s.star_sight) AS sum_sight,
            SUM(s.star_seat) AS sum_seat,
            SUM(s.star_sound) AS sum_sound,
            COUNT(*) AS cnt
       FROM sight_reviews s
      WHERE s.show_id = ?1
      GROUP BY s.seat_key
      ORDER BY s.seat_key`,
  ).bind(showId).all();
  const seats = ((res && res.results) || []).map((r) => {
    const count = Number(r.cnt) || 0;
    const sumSight = Number(r.sum_sight) || 0;
    const sumSeat = Number(r.sum_seat) || 0;
    const sumSound = Number(r.sum_sound) || 0;
    return {
      seatKey: str(r.seat_key),
      seatLabel: str(r.seat_label),
      avg: count ? sightRound1((sumSight + sumSeat + sumSound) / (3 * count)) : 0,
      avgSight: count ? sightRound1(sumSight / count) : 0,
      avgSeat: count ? sightRound1(sumSeat / count) : 0,
      avgSound: count ? sightRound1(sumSound / count) : 0,
      count,
    };
  });
  return json({
    ok: true,
    showId,
    seats,
    total: seats.reduce((sum, s) => sum + s.count, 0),
    version: VERSION,
  }, 200, origin, env);
}

/* GET /sight/reviews?showId=…&seatKey=…&page=1&limit=10 — 최근순 목록 */
async function handleSightReviewsList(request, env, origin, url) {
  if (!(await sightDbReady(env))) return sightDbMissing(origin, env);
  const showId = str(url.searchParams.get('showId'));
  if (!showId) return sightBadRequest(origin, env, 'showId 가 없어요.', 'showId');
  if (showId.length > SIGHT_SHOW_ID_MAX) return sightBadRequest(origin, env, 'showId 가 너무 길어요.', 'showId');
  const seatKey = str(url.searchParams.get('seatKey'));
  if (seatKey.length > SIGHT_SEAT_KEY_MAX) return sightBadRequest(origin, env, 'seatKey 가 너무 길어요.', 'seatKey');
  let page = Number.parseInt(url.searchParams.get('page'), 10);
  if (!Number.isFinite(page) || page < 1) page = 1;
  let limit = Number.parseInt(url.searchParams.get('limit'), 10);
  if (!Number.isFinite(limit) || limit < 1) limit = SIGHT_LIMIT_DEFAULT;
  if (limit > SIGHT_LIMIT_MAX) limit = SIGHT_LIMIT_MAX;
  /* v3 · 38차 — includePhotos=1 이면 이 쪽의 후기들 사진(data URL)을 한 번에 함께 내려준다.
     기본(생략)은 `photoCount` 만 — 목록 응답은 가볍게 둔다. */
  const includePhotos = ['1', 'true', 'yes'].includes(str(url.searchParams.get('includePhotos')).toLowerCase());

  const where = seatKey ? 'show_id = ?1 AND seat_key = ?2' : 'show_id = ?1';
  const params = seatKey ? [showId, seatKey] : [showId];
  const db = sightDb(env);
  const countRow = await db.prepare(`SELECT COUNT(*) AS n FROM sight_reviews WHERE ${where}`).bind(...params).first();
  const total = Number(countRow && countRow.n) || 0;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const offset = (page - 1) * limit;
  const res = await db.prepare(
    `SELECT ${SIGHT_COLS_COUNT} FROM sight_reviews WHERE ${where}
      ORDER BY created_at DESC, seq DESC LIMIT ?${params.length + 1} OFFSET ?${params.length + 2}`,
  ).bind(...params, limit, offset).all();
  let items = ((res && res.results) || []).map(sightReviewView);
  if (includePhotos && items.length) {
    const ids = items.map((it) => it.id);
    const ph = await db.prepare(
      `SELECT id, review_id, idx, mime, data_url, byte_size FROM sight_review_photos
        WHERE review_id IN (${ids.map((_, i) => `?${i + 1}`).join(', ')})
        ORDER BY review_id, idx ASC`,
    ).bind(...ids).all();
    const byReview = new Map(items.map((it) => [it.id, []]));
    for (const row of ((ph && ph.results) || [])) {
      const list = byReview.get(str(row.review_id));
      if (list) list.push(sightReviewPhotoView(row));
    }
    items = items.map((it) => ({ ...it, photos: byReview.get(it.id) || [] }));
  }
  return json({
    ok: true,
    showId,
    seatKey: seatKey || null,
    items,
    total,
    page,
    limit,
    totalPages,
    version: VERSION,
  }, 200, origin, env);
}

/* GET /sight/reviews/:id/photos — v3 · 38차 — 후기 한 건의 사진(최대 3장 · idx 순) */
async function handleSightReviewPhotos(request, env, origin, rawId) {
  if (!(await sightDbReady(env))) return sightDbMissing(origin, env);
  const id = str(rawId);
  if (!id) return sightNotFound(origin, env);
  const exists = await sightDb(env).prepare('SELECT id FROM sight_reviews WHERE id = ?1').bind(id).first();
  if (!exists) return sightNotFound(origin, env);
  const res = await sightDb(env).prepare(
    'SELECT id, idx, mime, data_url, byte_size FROM sight_review_photos WHERE review_id = ?1 ORDER BY idx ASC',
  ).bind(id).all();
  const photos = ((res && res.results) || []).map(sightReviewPhotoView);
  return json({
    ok: true,
    reviewId: id,
    count: photos.length,
    photos,
    version: VERSION,
  }, 200, origin, env);
}

/* POST /sight/reviews — 등록. 공연별 seq = MAX(seq)+1 원자 발급(충돌 시 재시도) */
async function handleSightReviewCreate(request, env, origin) {
  if (!(await sightDbReady(env))) return sightDbMissing(origin, env);
  let body;
  try { body = await readJsonBody(request, SIGHT_MAX_BODY, '보낼 내용이 너무 커요(사진은 합계 400KB 이하로 줄여 주세요).'); }
  catch (err) {
    return json({ ok: false, error: str(err.message), reason: (err.status === 413 ? 'too-large' : 'bad-request'), ...(err.status === 413 ? { field: 'photos' } : {}) }, err.status || 400, origin, env);
  }

  const showId = str(body.showId);
  if (!showId) return sightBadRequest(origin, env, '작품 id(showId)가 없어요.', 'showId');
  if (showId.length > SIGHT_SHOW_ID_MAX) return sightBadRequest(origin, env, 'showId 가 너무 길어요.', 'showId');
  const showTitle = str(body.showTitle);
  if (!showTitle) return sightBadRequest(origin, env, '작품명(showTitle)이 없어요.', 'showTitle');
  if (showTitle.length > SIGHT_SHOW_TITLE_MAX) return sightBadRequest(origin, env, 'showTitle 이 너무 길어요.', 'showTitle');
  const venueId = str(body.venueId);
  if (venueId.length > SIGHT_VENUE_ID_MAX) return sightBadRequest(origin, env, 'venueId 가 너무 길어요.', 'venueId');
  const seatKey = str(body.seatKey);
  if (!seatKey) return sightBadRequest(origin, env, '좌석 키(seatKey)가 없어요.', 'seatKey');
  if (seatKey.length > SIGHT_SEAT_KEY_MAX) return sightBadRequest(origin, env, 'seatKey 가 너무 길어요.', 'seatKey');
  const seatLabel = str(body.seatLabel);
  if (!seatLabel) return sightBadRequest(origin, env, '좌석 이름(seatLabel)이 없어요.', 'seatLabel');
  if (seatLabel.length > SIGHT_SEAT_LABEL_MAX) return sightBadRequest(origin, env, 'seatLabel 이 너무 길어요.', 'seatLabel');

  const starSight = sightStarValue(body.starSight);
  if (starSight == null) return sightBadRequest(origin, env, '시야 별점(starSight)은 1~5 정수여야 해요.', 'starSight');
  const starSeat = sightStarValue(body.starSeat);
  if (starSeat == null) return sightBadRequest(origin, env, '좌석 별점(starSeat)은 1~5 정수여야 해요.', 'starSeat');
  const starSound = sightStarValue(body.starSound);
  if (starSound == null) return sightBadRequest(origin, env, '음향 별점(starSound)은 1~5 정수여야 해요.', 'starSound');

  const memoVal = sightMemoValue(body.memo);
  if (!memoVal.ok) {
    return sightBadRequest(origin, env, memoVal.tooLong ? `메모는 ${SIGHT_MEMO_MAX.toLocaleString('ko-KR')}자까지 쓸 수 있어요.` : '메모(memo)는 글자여야 해요.', 'memo');
  }
  const badgeVal = sightBadgeValue(body.watchedBadge);
  if (!badgeVal.ok) return sightBadRequest(origin, env, '관극 표식(watchedBadge)은 YYMMDD+D/N/MD 모양이어야 해요.', 'watchedBadge');

  /* v3 · 38차 — 사진(선택 · 0~3장) */
  const photosVal = sightPhotosValue(body.photos);
  if (!photosVal.ok) return sightPhotosError(origin, env, photosVal);
  const photos = photosVal.value;

  const editKey = sightEditKeyOf(request, body);
  if (!editKey || editKey.length < SIGHT_EDIT_KEY_MIN || editKey.length > SIGHT_EDIT_KEY_MAX) {
    return sightBadRequest(origin, env, `수정 키(editKey)는 ${SIGHT_EDIT_KEY_MIN}~${SIGHT_EDIT_KEY_MAX}자여야 해요.`, 'editKey');
  }
  const editKeyHash = await sha256Hex(editKey);
  const now = new Date().toISOString();
  const db = sightDb(env);

  /* seq = MAX(seq)+1 을 INSERT 한 문장에서 뽑는다 — 동시에 들어오면 UNIQUE(show_id, seq) 로
     한쪽이 거절되고, 그쪽이 다시 계산해 등록한다. 사진은 같은 batch(트랜잭션)로 함께 넣는다. */
  let savedId = '';
  let savedSeq = 0;
  let lastErr = null;
  for (let attempt = 0; attempt < SIGHT_SEQ_RETRIES; attempt += 1) {
    const id = `sr_${Date.now().toString(36)}${crypto.randomUUID().replace(/-/g, '').slice(0, 8)}`;
    try {
      const insertReview = db.prepare(
        `INSERT INTO sight_reviews
          (id, show_id, show_title, venue_id, seat_key, seat_label, seq, anon_name, star_sight, star_seat, star_sound, memo, watched_badge, edit_key_hash, created_at, updated_at)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6,
                COALESCE(MAX(seq), 0) + 1,
                ?3 || CAST(COALESCE(MAX(seq), 0) + 1 AS TEXT),
                ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14
           FROM sight_reviews WHERE show_id = ?2`,
      ).bind(
        id, showId, showTitle, venueId || null, seatKey, seatLabel,
        starSight, starSeat, starSound, memoVal.value, badgeVal.value, editKeyHash, now, now,
      );
      await db.batch([insertReview, ...sightPhotoInsertStmts(db, id, photos, now)]);
      const row = await db.prepare('SELECT seq, anon_name, created_at FROM sight_reviews WHERE id = ?1').bind(id).first();
      if (!row) throw new Error('insert-not-found');
      savedId = id;
      savedSeq = Number(row.seq) || 0;
      lastErr = null;
      break;
    } catch (err) {
      lastErr = err;
      const msg = str(err && err.message);
      if (/UNIQUE constraint|SQLITE_CONSTRAINT/i.test(msg)) continue;  // 같은 순번이 겹쳤다 — 다시
      throw err;
    }
  }
  if (!savedId) {
    console.error('[sight/create]', str(lastErr && lastErr.message));
    return json({
      ok: false,
      error: '같은 순번이 겹쳐 등록하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
      reason: 'seq-conflict',
    }, 409, origin, env);
  }
  const saved = await sightRowGet(env, savedId);
  return json({
    ok: true,
    id: savedId,
    seq: savedSeq,
    anonName: str(saved && saved.anon_name),
    createdAt: str((saved && saved.created_at) || now),
    photoCount: Number(saved && saved.photo_count) || photos.length,
    version: VERSION,
  }, 200, origin, env);
}

/* PUT /sight/reviews/:id — editKey 해시가 맞을 때만 수정 */
async function handleSightReviewUpdate(request, env, origin, rawId) {
  if (!(await sightDbReady(env))) return sightDbMissing(origin, env);
  const id = str(rawId);
  if (!id) return sightNotFound(origin, env);
  let body;
  try { body = await readJsonBody(request, SIGHT_MAX_BODY, '보낼 내용이 너무 커요(사진은 합계 400KB 이하로 줄여 주세요).'); }
  catch (err) {
    return json({ ok: false, error: str(err.message), reason: (err.status === 413 ? 'too-large' : 'bad-request'), ...(err.status === 413 ? { field: 'photos' } : {}) }, err.status || 400, origin, env);
  }
  const row = await sightAuthRow(env, id);
  if (!row) return sightNotFound(origin, env);
  const editKey = sightEditKeyOf(request, body);
  if (!editKey) return sightForbidden(origin, env, '수정 키(editKey)가 없어요.');
  if (await sha256Hex(editKey) !== str(row.edit_key_hash)) {
    return sightForbidden(origin, env, '수정 키가 맞지 않아요.');
  }

  const has = (k) => Object.prototype.hasOwnProperty.call(body, k) && body[k] !== undefined;
  const next = {
    show_id: str(row.show_id),
    show_title: str(row.show_title),
    venue_id: row.venue_id == null || row.venue_id === '' ? null : str(row.venue_id),
    seq: Number(row.seq) || 0,
    anon_name: str(row.anon_name),
    star_sight: Number(row.star_sight),
    star_seat: Number(row.star_seat),
    star_sound: Number(row.star_sound),
    memo: row.memo == null ? '' : String(row.memo),
    seat_key: str(row.seat_key),
    seat_label: str(row.seat_label),
    watched_badge: row.watched_badge ? str(row.watched_badge) : null,
  };
  let touched = false;
  for (const [key, col, label] of [
    ['starSight', 'star_sight', '시야 별점'],
    ['starSeat', 'star_seat', '좌석 별점'],
    ['starSound', 'star_sound', '음향 별점'],
  ]) {
    if (!has(key)) continue;
    const v = sightStarValue(body[key]);
    if (v == null) return sightBadRequest(origin, env, `${label}(${key})은 1~5 정수여야 해요.`, key);
    next[col] = v;
    touched = true;
  }
  /* v4 · 9차 — 작품 합침·연결 변경으로 옛 show_id 에 고아가 된 후기를 본인(editKey 검증 통과)이
     다시 저장하면 새 작품 키로 옮긴다. 본문에 showId 가 있으면 show_title·venue_id 도 함께 갱신. */
  let movedShow = false;
  if (has('showId')) {
    const showIdVal = str(body.showId);
    if (!showIdVal) return sightBadRequest(origin, env, '작품 id(showId)가 없어요.', 'showId');
    if (showIdVal.length > SIGHT_SHOW_ID_MAX) return sightBadRequest(origin, env, 'showId 가 너무 길어요.', 'showId');
    const showTitleVal = has('showTitle') ? str(body.showTitle) : next.show_title;
    if (!showTitleVal) return sightBadRequest(origin, env, '작품명(showTitle)이 없어요.', 'showTitle');
    if (showTitleVal.length > SIGHT_SHOW_TITLE_MAX) return sightBadRequest(origin, env, 'showTitle 이 너무 길어요.', 'showTitle');
    const venueIdVal = has('venueId') ? str(body.venueId) : (next.venue_id || '');
    if (venueIdVal.length > SIGHT_VENUE_ID_MAX) return sightBadRequest(origin, env, 'venueId 가 너무 길어요.', 'venueId');
    movedShow = showIdVal !== next.show_id;
    next.show_id = showIdVal;
    next.show_title = showTitleVal;
    next.venue_id = venueIdVal || null;
    touched = true;
  }
  if (has('memo')) {
    const memoVal = sightMemoValue(body.memo);
    if (!memoVal.ok) {
      return sightBadRequest(origin, env, memoVal.tooLong ? `메모는 ${SIGHT_MEMO_MAX.toLocaleString('ko-KR')}자까지 쓸 수 있어요.` : '메모(memo)는 글자여야 해요.', 'memo');
    }
    next.memo = memoVal.value;
    touched = true;
  }
  if (has('watchedBadge')) {
    const badgeVal = sightBadgeValue(body.watchedBadge);
    if (!badgeVal.ok) return sightBadRequest(origin, env, '관극 표식(watchedBadge)은 YYMMDD+D/N/MD 모양이어야 해요.', 'watchedBadge');
    next.watched_badge = badgeVal.value;
    touched = true;
  }
  if (has('seatKey') || has('seatLabel')) {
    const sk = has('seatKey') ? str(body.seatKey) : next.seat_key;
    const sl = has('seatLabel') ? str(body.seatLabel) : next.seat_label;
    if (!sk) return sightBadRequest(origin, env, '좌석 키(seatKey)가 없어요.', 'seatKey');
    if (sk.length > SIGHT_SEAT_KEY_MAX) return sightBadRequest(origin, env, 'seatKey 가 너무 길어요.', 'seatKey');
    if (!sl) return sightBadRequest(origin, env, '좌석 이름(seatLabel)이 없어요.', 'seatLabel');
    if (sl.length > SIGHT_SEAT_LABEL_MAX) return sightBadRequest(origin, env, 'seatLabel 이 너무 길어요.', 'seatLabel');
    next.seat_key = sk;
    next.seat_label = sl;
    touched = true;
  }
  /* v3 · 38차 — photos 가 있으면 통째로 교체(`[]` 이면 전부 삭제), 생략(undefined)이면 기존 사진을 그대로 둔다 */
  let photosNext = null;
  if (has('photos')) {
    const photosVal = sightPhotosValue(body.photos);
    if (!photosVal.ok) return sightPhotosError(origin, env, photosVal);
    photosNext = photosVal.value;
    touched = true;
  }
  if (!touched) return sightBadRequest(origin, env, '수정할 내용이 없어요.');

  const now = new Date().toISOString();
  const db = sightDb(env);
  const titleChanged = next.show_title !== str(row.show_title);
  if (movedShow || titleChanged) {
    /* 옮길 작품에 같은 seq 가 이미 있으면 새 작품의 다음 번호를 받는다(UNIQUE(show_id, seq)) */
    const clash = movedShow
      ? await db.prepare('SELECT 1 AS x FROM sight_reviews WHERE show_id = ?1 AND seq = ?2 AND id != ?3')
        .bind(next.show_id, next.seq, id).first()
      : null;
    if (clash) {
      const maxRow = await db.prepare('SELECT COALESCE(MAX(seq), 0) + 1 AS n FROM sight_reviews WHERE show_id = ?1')
        .bind(next.show_id).first();
      next.seq = Number(maxRow && maxRow.n) || 1;
      next.anon_name = `${next.show_title}${next.seq}`;
    } else if (titleChanged) {
      next.anon_name = `${next.show_title}${next.seq}`;
    }
  }
  const stmts = [
    db.prepare(
      `UPDATE sight_reviews
          SET show_id = ?1, show_title = ?2, venue_id = ?3, seq = ?4, anon_name = ?5,
              star_sight = ?6, star_seat = ?7, star_sound = ?8, memo = ?9,
              seat_key = ?10, seat_label = ?11, watched_badge = ?12, updated_at = ?13
        WHERE id = ?14`,
    ).bind(
      next.show_id, next.show_title, next.venue_id, next.seq, next.anon_name,
      next.star_sight, next.star_seat, next.star_sound, next.memo,
      next.seat_key, next.seat_label, next.watched_badge, now, id,
    ),
  ];
  if (photosNext !== null) {
    stmts.push(db.prepare('DELETE FROM sight_review_photos WHERE review_id = ?1').bind(id));
    stmts.push(...sightPhotoInsertStmts(db, id, photosNext, now));
  }
  await db.batch(stmts);
  const after = await sightRowGet(env, id);
  if (!after) return sightNotFound(origin, env);
  return json({
    ok: true,
    id,
    seq: Number(after.seq) || 0,
    anonName: str(after.anon_name),
    updatedAt: now,
    item: sightReviewView(after),
    photoCount: Number(after.photo_count) || 0,
    version: VERSION,
  }, 200, origin, env);
}

/* DELETE /sight/reviews/:id — editKey(X-Edit-Key 헤더 또는 본문) 해시가 맞을 때만 삭제 */
async function handleSightReviewDelete(request, env, origin, rawId) {
  if (!(await sightDbReady(env))) return sightDbMissing(origin, env);
  const id = str(rawId);
  if (!id) return sightNotFound(origin, env);
  const headerKey = str(request.headers.get('X-Edit-Key'));
  let body = {};
  try { body = await readJsonBody(request, 4096); }
  catch (err) {
    if (!headerKey) return json({ ok: false, error: str(err.message), reason: 'bad-request' }, err.status || 400, origin, env);
    body = {};
  }
  const row = await sightAuthRow(env, id);
  if (!row) return sightNotFound(origin, env);
  const editKey = sightEditKeyOf(request, body);
  if (!editKey) return sightForbidden(origin, env, '수정 키(editKey)가 없어요.');
  if (await sha256Hex(editKey) !== str(row.edit_key_hash)) {
    return sightForbidden(origin, env, '수정 키가 맞지 않아요.');
  }
  /* v3 · 38차 — 사진 행도 같은 batch(트랜잭션)로 함께 지운다 */
  const db = sightDb(env);
  await db.batch([
    db.prepare('DELETE FROM sight_review_photos WHERE review_id = ?1').bind(id),
    db.prepare('DELETE FROM sight_reviews WHERE id = ?1').bind(id),
  ]);
  return json({
    ok: true,
    deleted: true,
    id,
    seq: Number(row.seq) || 0,
    photosDeleted: Number(row.photo_count) || 0,
    version: VERSION,
  }, 200, origin, env);
}

/* ── 요청 처리 ─────────────────────────────────────────────────────── */
async function handleHealth(request, env) {
  const origin = request.headers.get('Origin') || '';
  return json({
    ok: true,
    hasVision: !!str(env && env.GEMINI_API_KEY),
    hasGithub: !!str(env && env.GITHUB_TOKEN),
    model: str(env && env.GEMINI_MODEL) || DEFAULT_MODELS[0],
    /* 56차 — 친구 일정 공유(D1 `DB`)가 연결됐는지 */
    hasFriendsDb: !!(env && env.DB),
    /* 65차 — 업데이트 요청(D1 `REQ_DB` · yeonmyu-requests)이 연결됐는지 */
    hasRequestsDb: !!(env && env.REQ_DB),
    /* v3 · 10차 — 시야 후기 게시판(D1 `REQ_DB` · `sight_reviews`)이 준비됐는지 */
    hasSightDb: await sightDbReady(env),
    /* v3 · 38차 — 시야 후기 사진(`sight_review_photos`)까지 준비됐는지 */
    hasSightPhotos: await sightPhotosReady(env),
    version: VERSION,
  }, 200, origin, env);
}

/* ── 57차 — 좌석배치도 제보 → GitHub PR ──────────────────────────────
   앱의 `✏️ 작품 정보` → `💺 좌석배치도 이미지 등록` 에서 올린 공식 좌석도를
   공용 DB 반영 요청(PR)으로 바꿔 준다.

   왜 워커가 `catalog/shows.json` 을 직접 고치지 않나
     · shows.json 은 2,400작품·4.3MB 이고 Workers 무료 플랜 CPU 는 **요청당 10ms** 다.
       JSON.parse + 5MB base64 인코딩에만 50~100ms 가 들어 1102(CPU 초과)로 죽는다.
     · 그래서 워커는 **작은 일만** 한다 — 브랜치 + 이미지 + 제보 JSON + PR 생성.
     · shows.json 의 `seatMapImages` 에 항목을 더하는 일은 저장소의 GitHub Actions
       (`.github/workflows/apply-seatmap-request.yml` → `scripts/apply-seatmap-requests.mjs`)
       가 PR 브랜치에서 처리한다. 그래서 PR 에는 이미지와 shows.json 변경이 함께 담긴다.
   ========================================================================= */
const GH_OWNER = 'imurdemian';
const GH_REPO = 'yeonmyu-board';
const GH_API = 'https://api.github.com';
const GH_TIMEOUT = 15000;
const SEATMAP_MAX_BASE64 = 2100000;      // base64 글자 수 상한(약 1.5MB 원본)
const SEATMAP_MAX_BYTES = 1500000;       // 디코딩한 이미지 바이트 상한
const SEATMAP_MIMES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const SEATMAP_KINDS = { vendor: '예매처별', grade: '등급별', 'vendor-grade': '예매처·등급별' };

function ghToken(env) { return str(env && env.GITHUB_TOKEN); }

function ghHeaders(env) {
  return {
    authorization: `Bearer ${ghToken(env)}`,
    accept: 'application/vnd.github+json',
    'content-type': 'application/json',
    'x-github-api-version': '2022-11-28',
    'user-agent': `yeonmyu-notice/${VERSION} (+https://github.com/${GH_OWNER}/${GH_REPO})`,
  };
}

async function ghCall(env, path, { method = 'GET', body = null } = {}) {
  const res = await fetchWithTimeout(`${GH_API}${path}`, {
    method,
    headers: ghHeaders(env),
    body: body == null ? undefined : JSON.stringify(body),
  }, GH_TIMEOUT);
  const raw = await res.text();
  let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch (_) { data = null; }
  if (!res.ok) {
    const err = new Error((data && data.message) || `GitHub 오류 (HTTP ${res.status})`);
    err.githubStatus = res.status;
    err.githubBody = data;
    throw err;
  }
  return data;
}

/* UTF-8 안전 base64 ↔ 문자열 */
function decodeBase64Utf8(b64) {
  const bin = atob(String(b64 || '').replace(/[\r\n\s]/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder('utf-8').decode(bytes);
}

function encodeBase64Utf8(text) {
  const bytes = new TextEncoder().encode(String(text));
  return toBase64(bytes.buffer);
}

function utcStamp(d = new Date()) {
  return `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}-`
    + `${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}`;
}

function safeName(raw, fallback = 'show') {
  const out = str(raw).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return out || fallback;
}

/* 표·제목에 넣는 값은 한 줄로 눌러 쓴다(제보 내용이 PR 본문 구조를 깨지 않게) */
function oneLine(raw, max = 120) {
  return str(raw).replace(/[\r\n]+/g, ' ').replace(/[|`<>{}\[\]]/g, '').slice(0, max).trim();
}

async function handleContributeSeatmap(request, env) {
  const origin = request.headers.get('Origin') || '';
  let body;
  try {
    body = await request.json();
  } catch (_) {
    return json({ ok: false, error: '요청 본문이 JSON 이 아니에요.' }, 400, origin, env);
  }
  if (!body || typeof body !== 'object') {
    return json({ ok: false, error: '요청 본문이 비어 있어요.' }, 400, origin, env);
  }

  const showTitle = oneLine(body.showTitle, 120);
  const showSlug = safeName(body.showSlug, '');
  const showId = safeName(body.showId, '');
  const kind = str(body.kind).toLowerCase();
  const label = oneLine(body.label, 60);
  const vendor = oneLine(body.vendor, 80);
  const grades = oneLine(body.grades, 80);
  const note = oneLine(body.note, 300);
  const sourceUrl = str(body.sourceUrl).slice(0, 500);
  const mimeType = str(body.mimeType || 'image/jpeg').toLowerCase().split(';')[0].trim();
  const imageBase64 = str(body.imageBase64).replace(/^data:[^,]*,/, '').replace(/\s+/g, '');

  if (!showTitle) return json({ ok: false, error: '작품명이 없어요.' }, 400, origin, env);
  if (!SEATMAP_KINDS[kind]) {
    return json({ ok: false, error: '구분은 vendor · grade · vendor-grade 중 하나여야 해요.' }, 400, origin, env);
  }
  if (!SEATMAP_MIMES[mimeType]) {
    return json({ ok: false, error: '이미지는 JPEG · PNG · WebP 만 올릴 수 있어요.' }, 415, origin, env);
  }
  if (!imageBase64) return json({ ok: false, error: '이미지가 없어요.' }, 400, origin, env);
  if (imageBase64.length > SEATMAP_MAX_BASE64) {
    return json({ ok: false, error: `이미지가 너무 커요. 조금 줄여서 다시 올려 주세요(약 ${Math.round(SEATMAP_MAX_BYTES / 1000)}KB 까지).` }, 413, origin, env);
  }
  if (sourceUrl && !isSafeUrl(sourceUrl)) {
    return json({ ok: false, error: '출처 링크가 올바른 http(s) 주소가 아니에요.' }, 400, origin, env);
  }

  /* 실제 이미지 바이트 크기까지 확인한다(base64 는 4/3 로 늘어난다) */
  let byteLength = 0;
  try {
    byteLength = Math.floor((imageBase64.replace(/=+$/, '').length * 3) / 4);
  } catch (_) { byteLength = 0; }
  if (byteLength > SEATMAP_MAX_BYTES) {
    return json({ ok: false, error: '이미지가 너무 커요(1.5MB 이하). 조금 줄여서 다시 올려 주세요.' }, 413, origin, env);
  }

  if (!ghToken(env)) {
    return json({
      ok: false,
      reason: 'github-not-configured',
      error: '중계 서버에 GitHub 연결이 아직 없어요. 관리자에게 알려 주세요.',
    }, 503, origin, env);
  }

  const base = showSlug || showId || safeName(showTitle, 'show');
  const stamp = utcStamp();
  const branch = `seatmap/${base}-${stamp}`;
  const ext = SEATMAP_MIMES[mimeType];
  const fileName = `catalog/seatmaps/${base}-${kind}-${stamp}.${ext}`;
  const requestPath = `catalog/seatmap-requests/${base}-${stamp}.json`;
  let branchCreated = false;

  try {
    /* 1) main 최신 SHA */
    const ref = await ghCall(env, `/repos/${GH_OWNER}/${GH_REPO}/git/ref/heads/main`);
    const headSha = str(ref && ref.object && ref.object.sha);
    if (!headSha) throw new Error('저장소 main 의 최신 커밋을 찾지 못했어요.');

    /* 2) 새 브랜치 */
    await ghCall(env, `/repos/${GH_OWNER}/${GH_REPO}/git/refs`, {
      method: 'POST',
      body: { ref: `refs/heads/${branch}`, sha: headSha },
    });
    branchCreated = true;

    /* 3) 이미지 업로드 */
    await ghCall(env, `/repos/${GH_OWNER}/${GH_REPO}/contents/${fileName}`, {
      method: 'PUT',
      body: { message: `💺 ${showTitle} 좌석배치도 제보 이미지`, content: imageBase64, branch },
    });

    /* 4) 검수용 제보 JSON — Actions 가 이 파일을 보고 shows.json 을 고친 뒤 지운다 */
    const submission = {
      app: 'yeonmyu-board-v2',
      kind: 'seatmap-request',
      schemaVersion: 1,
      createdAt: new Date().toISOString(),
      show: { id: str(body.showId).slice(0, 80), slug: str(body.showSlug).slice(0, 80), title: showTitle },
      seatMap: {
        kind,
        label: label || SEATMAP_KINDS[kind],
        vendor,
        grades,
        src: `./${fileName}`,
        sourceUrl,
        note,
        submittedFrom: 'app',
      },
    };
    await ghCall(env, `/repos/${GH_OWNER}/${GH_REPO}/contents/${requestPath}`, {
      method: 'PUT',
      body: {
        message: `💺 ${showTitle} 좌석배치도 제보 접수`,
        content: encodeBase64Utf8(`${JSON.stringify(submission, null, 2)}\n`),
        branch,
      },
    });

    /* 5) PR */
    const imageUrl = `https://raw.githubusercontent.com/${GH_OWNER}/${GH_REPO}/${branch}/${fileName}`;
    const prBody = [
      '## 💺 좌석배치도 제보',
      '',
      '| 항목 | 값 |',
      '| --- | --- |',
      `| 작품 | **${showTitle}** |`,
      `| 구분 | ${SEATMAP_KINDS[kind]} |`,
      `| 라벨 | ${label || SEATMAP_KINDS[kind]} (${kind}) |`,
      vendor ? `| 예매처 | ${vendor} |` : null,
      grades ? `| 등급 | ${grades} |` : null,
      sourceUrl ? `| 출처 | ${sourceUrl} |` : '| 출처 | (없음) |',
      note ? `| 메모 | ${note} |` : null,
      '',
      `![좌석배치도](${imageUrl})`,
      '',
      '### 검수 안내',
      '- 공식 계정·예매처가 올린 좌석배치도인지 확인해 주세요.',
      '- 아래 `Actions / 좌석배치도 제보 반영` 이 이 제보를 `catalog/shows.json` 의 `seatMapImages` 에 더합니다.',
      '- 확인되면 **Merge pull request** 만 누르면 공용 DB 에 반영됩니다.',
      '',
      `<sub>연뮤 정산판 앱의 ✏️ 작품 정보 → 💺 좌석배치도 이미지 등록에서 자동으로 만들었어요. · ${new Date().toISOString()}</sub>`,
    ].filter((line) => line !== null).join('\n');

    const pr = await ghCall(env, `/repos/${GH_OWNER}/${GH_REPO}/pulls`, {
      method: 'POST',
      body: {
        title: `[좌석배치도 제보] ${showTitle} (${label || SEATMAP_KINDS[kind]})`,
        head: branch,
        base: 'main',
        body: prBody,
      },
    });

    return json({
      ok: true,
      prUrl: str(pr && pr.html_url),
      prNumber: Number(pr && pr.number) || null,
      branch,
      fileName,
      imageUrl,
      version: VERSION,
    }, 200, origin, env);
  } catch (err) {
    /* 중간에 실패하면 만든 브랜치를 지워 저장소를 깨끗하게 둔다 */
    if (branchCreated) {
      try {
        await ghCall(env, `/repos/${GH_OWNER}/${GH_REPO}/git/refs/heads/${branch}`, { method: 'DELETE' });
      } catch (_) { /* 지우지 못해도 원래 오류를 알린다 */ }
    }
    const status = err && err.githubStatus;
    const reason = status === 401 || status === 403 ? 'github-auth'
      : status === 404 ? 'github-repo'
        : status === 422 ? 'github-conflict' : 'github-error';
    const messages = {
      'github-auth': 'GitHub 연결 권한이 없어요(토큰 확인 필요).',
      'github-repo': '저장소를 찾지 못했어요.',
      'github-conflict': 'PR 을 만들지 못했어요. 잠시 뒤 다시 시도해 주세요.',
      'github-error': 'GitHub 에 PR 을 올리지 못했어요.',
    };
    console.error('[contribute-seatmap]', status || '', str(err && err.message));
    return json({
      ok: false,
      reason,
      error: `${messages[reason]} (HTTP ${status || 500})`,
      detail: str(err && err.message).slice(0, 200),
    }, status === 401 || status === 403 ? 502 : 500, origin, env);
  }
}

/* ── 65차 · 이벤트 업데이트 요청 (D1 `yeonmyu-requests` · `update_requests`) ──
   앱의 `📮 이벤트 업데이트 요청` 이 부르는 경로입니다.
     POST   /requests/submit   — 사용자 요청 접수(자동 검증: 중복 · 공용 DB 대조 · 링크 내용 대조)
     GET    /requests/list     — 관리자: 요청 목록(대기·승인필요 …)
     GET    /requests/item     — 관리자: 요청 한 건(첨부 이미지 포함)
     POST   /requests/decide   — 관리자: 승인(approve) · 반려(reject) · 반영완료(applied)
     DELETE /requests/item     — 관리자: 요청 지우기(시험 데이터 정리용)
     GET    /requests/export   — 관리자: 승인된 요청을 JSON 으로(공용 DB 반영용)

   관리자 경로는 `X-Admin-Key` 헤더의 SHA-256 이 시크릿 `ADMIN_KEY_HASH` 와 같을 때만 답한다.
   사용자에게는 목록·처리함이 열리지 않는다(401/403).
   ========================================================================= */
const REQ_CATEGORIES = {
  show_register: '공연 정보 등록 요청',
  event_update: '이벤트 추가/수정/삭제 요청',
  perf_add: '회차 정보 추가 요청',
  other: '기타',
};
const REQ_MAX_BODY = 1500 * 1024;      // 요청 본문 상한(이미지 data URL 포함 · 앱이 1000px JPEG 로 줄여 보낸다)
const REQ_MAX_IMAGE = 1200 * 1024;     // image_data_url 글자 수 상한
const REQ_MEMO_MAX = 100;              // 기타 요청 메모 100자
const REQ_TITLE_MAX = 120;
const REQ_ID_MAX = 100;
const REQ_LIST_DEFAULT = 50;
const REQ_LIST_MAX = 200;
const REQ_STATUSES = ['pending', 'needs_review', 'approved', 'rejected', 'applied'];
/* 70차 — 요청의 출처: 사용자 제보(user) / 자동 수집기·비서 후보(auto) */
const REQ_SOURCES = ['user', 'auto'];
const REQ_MAX_PAYLOAD = 200 * 1024;   // 후보 추출 결과(이벤트·회차) JSON 상한
/* 공용 DB 의 공지 주소·작품명 지문 — 4.3MB `shows.json` 대신 이 작은 파일과 대조한다
   (Workers 무료 CPU 10ms 안에서 4.3MB JSON.parse 는 무리다). */
const REQ_INDEX_URL = 'https://imurdemian.github.io/yeonmyu-board/catalog/notice-index.json';
const REQ_INDEX_TTL = 10 * 60 * 1000;
const REQ_MSG_PENDING = '정보 제공 감사합니다! 요청하신 내용은 매일 오전 6시, 오후 6시, 자정에 순차적으로 검토·반영됩니다.';
const REQ_MSG_OTHER = '정보 제공 감사합니다! 기타 요청은 내용 확인 후 반영 여부가 결정되며, 확인에 충분한 시간이 소요될 수 있습니다.';
const REQ_MSG_DUP = '이미 신청이 되었거나 중복된 내용입니다.';
const REQ_MSG_MISMATCH = '요청 내용과 제공한 링크의 내용이 동일하지 않아 업데이트가 반려되었습니다.';

let reqIndexCache = null;
let reqIndexAt = 0;

/* 공지 주소 정규화 — 앞뒤 공백·끝 슬래시·추적 파라미터·조각(#)을 지우고 호스트를 소문자로.
   같은 공지를 조금 다르게 적어 넣어도 한 건으로 본다. */
const REQ_TRACKING_PARAMS = /^(utm_[a-z]+|fbclid|gclid|igshid|igsh|si|ref|ref_src|ref_url|s|t)$/i;
function normNoticeUrl(raw) {
  let url;
  try { url = new URL(str(raw)); } catch (_) { return ''; }
  if (!/^https?:$/.test(url.protocol)) return '';
  url.hash = '';
  const keep = [];
  url.searchParams.forEach((value, key) => {
    if (!REQ_TRACKING_PARAMS.test(key)) keep.push([key, value]);
  });
  const search = keep.length
    ? `?${keep.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&')}`
    : '';
  url.search = search;
  const host = url.hostname.toLowerCase();
  let path = url.pathname || '/';
  if (path !== '/' && path.endsWith('/')) path = path.replace(/\/+$/, '');
  return `${url.protocol}//${host}${path}${search}`;
}

/* 작품명 비교용 정규화 — 영문·괄호·띄어쓰기·기호 차이를 지운다 */
function reqTitleKey(raw) {
  return str(raw).toLowerCase()
    .replace(/[（(\[\{【][^）)\]\}】]*[）)\]\}】]/g, ' ')
    .replace(/[^0-9a-z가-힣]+/g, '');
}

function reqDb(env) { return (env && env.REQ_DB) || null; }

function reqDbMissing(origin, env) {
  return json({
    ok: false,
    code: 'no-db',
    message: '요청을 받는 서버가 아직 준비되지 않았어요. 잠시 뒤 다시 시도해 주세요.',
  }, 503, origin, env);
}

async function reqDbAll(env, sql, params = []) {
  const db = reqDb(env);
  if (!db) throw new Error('no-db');
  const stmt = db.prepare(sql);
  const res = params.length ? await stmt.bind(...params).all() : await stmt.all();
  return (res && res.results) || [];
}

async function reqDbRun(env, sql, params = []) {
  const db = reqDb(env);
  if (!db) throw new Error('no-db');
  const stmt = db.prepare(sql);
  return params.length ? stmt.bind(...params).run() : stmt.run();
}

/* 70차 — 후보(payload)·출처 칸을 기존 표에 더한다.
   이미 있으면 D1 이 "duplicate column" 로 거절하므로 그 오류만 삼킨다. */
async function reqDbAddColumns(env) {
  for (const sql of [
    'ALTER TABLE update_requests ADD COLUMN payload TEXT',
    'ALTER TABLE update_requests ADD COLUMN source TEXT',
    'ALTER TABLE update_requests ADD COLUMN collector TEXT',
  ]) {
    try {
      await reqDbRun(env, sql);
    } catch (err) {
      if (!/duplicate column|already exists/i.test(str(err && err.message))) throw err;
    }
  }
}

/* 표가 없으면 한 번 만든다 — 새 D1 에 표를 아직 넣지 않아도 첫 요청이 살아나게. */
async function reqDbEnsure(env) {
  await reqDbRun(env, `CREATE TABLE IF NOT EXISTS update_requests (
    id TEXT PRIMARY KEY,
    category TEXT NOT NULL,
    show_id TEXT,
    show_title TEXT,
    notice_url TEXT NOT NULL,
    image_data_url TEXT,
    memo TEXT,
    fingerprint TEXT NOT NULL,
    status TEXT NOT NULL,
    review_reason TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    approved_by TEXT,
    applied_at TEXT,
    payload TEXT,
    source TEXT,
    collector TEXT
  )`);
  await reqDbAddColumns(env);
}

async function reqIdx(env) {
  const now = Date.now();
  if (reqIndexCache && now - reqIndexAt < REQ_INDEX_TTL) return reqIndexCache;
  try {
    const res = await fetchWithTimeout(REQ_INDEX_URL, { headers: { accept: 'application/json' } }, 12000);
    if (!res.ok) return reqIndexCache;
    const data = await res.json();
    const urls = Array.isArray(data && data.urls) ? data.urls.map((u) => str(u).toLowerCase()) : [];
    const titles = Array.isArray(data && data.titles) ? data.titles.map((t) => reqTitleKey(t)) : [];
    reqIndexCache = { urls: new Set(urls), titles: new Set(titles), generatedAt: str(data && data.generatedAt) };
    reqIndexAt = now;
    return reqIndexCache;
  } catch (_) {
    return reqIndexCache;
  }
}

async function reqAdminOk(request, env) {
  const want = str(env && env.ADMIN_KEY_HASH).toLowerCase();
  if (!want) return false;
  const key = str(request.headers.get('X-Admin-Key'));
  if (!key) return false;
  const got = await sha256Hex(key);
  if (got.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < got.length; i += 1) diff |= got.charCodeAt(i) ^ want.charCodeAt(i);
  return diff === 0;
}

/* 70차 — 자동 수집 후보를 올릴 수 있는 사람/프로그램.
   관리자 키(X-Admin-Key)가 있으면 관리자, 아니면 시크릿 `COLLECTOR_KEY` 와 같은
   `X-Collector-Key` 를 가진 수집기(비서·스캐너)만 허용한다. 둘 다 없으면 닫힘. */
async function reqCollectorWho(request, env) {
  if (await reqAdminOk(request, env)) return 'admin';
  const want = str(env && env.COLLECTOR_KEY);
  const got = str(request.headers.get('X-Collector-Key'));
  if (!want || !got || want.length !== got.length) return '';
  let diff = 0;
  for (let i = 0; i < want.length; i += 1) diff |= want.charCodeAt(i) ^ got.charCodeAt(i);
  return diff === 0 ? 'collector' : '';
}

function reqRowView(row, { withImage = false, withPayload = false } = {}) {
  const out = {
    id: str(row && row.id),
    category: str(row && row.category),
    categoryLabel: REQ_CATEGORIES[str(row && row.category)] || str(row && row.category),
    showId: str(row && row.show_id),
    showTitle: str(row && row.show_title),
    noticeUrl: str(row && row.notice_url),
    memo: str(row && row.memo),
    status: str(row && row.status),
    reviewReason: str(row && row.review_reason),
    createdAt: str(row && row.created_at),
    updatedAt: str(row && row.updated_at),
    approvedBy: str(row && row.approved_by),
    appliedAt: str(row && row.applied_at),
    hasImage: !!str(row && row.image_data_url),
    /* 70차 — 출처 태그([자동수집]) · 후보 추출 결과 */
    source: str(row && row.source) || 'user',
    collector: str(row && row.collector),
    hasPayload: false,
  };
  const summary = reqCandidateSummary(row && row.payload);
  if (summary) {
    out.hasPayload = true;
    out.candidate = summary;
  }
  if (withImage) out.imageDataUrl = str(row && row.image_data_url);
  if (withPayload) out.payload = reqCandidatePayload(row && row.payload);
  return out;
}

/* 후보 payload(JSON 글자 또는 객체) → 객체. 읽을 수 없으면 null. */
function reqCandidatePayload(raw) {
  if (!raw) return null;
  if (typeof raw === 'object') return raw;
  try {
    const parsed = JSON.parse(String(raw));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (_) {
    return null;
  }
}

/* 목록용 요약 — 전체 payload 대신 미리보기 몇 줄만 싣는다(행이 커지지 않게) */
function reqCandidateSummary(raw) {
  const payload = reqCandidatePayload(raw);
  if (!payload) return null;
  const events = Array.isArray(payload.events) ? payload.events : [];
  const perfs = Array.isArray(payload.performances) ? payload.performances : [];
  const days = new Set();
  for (const p of perfs) if (str(p && p.date)) days.add(str(p.date));
  return {
    extractor: str(payload.extractor),
    extractedAt: str(payload.extractedAt),
    events: events.length,
    performances: perfs.length,
    perfDays: days.size,
    eventPreview: events.slice(0, 5).map((e) => ({
      title: str(e && e.title).slice(0, 60),
      dateStart: str(e && e.dateStart),
      dateEnd: str(e && e.dateEnd),
    })),
    perfPreview: perfs.slice(0, 8).map((p) => ({ date: str(p && p.date), time: str(p && p.time) })),
  };
}

/* 요청 내용과 공지 링크의 내용이 같은 사안인지 — 글자·비전이 아니라 **글 판단** 한 번.
   읽지 못했거나 판단이 불분명하면 반려하지 않는다(사람이 요청함에서 본다). */
function reqMatchPrompt({ category, showTitle, memo, notice }) {
  return [
    '너는 공연 정보 사이트의 요청 검수 담당자다.',
    '아래 [요청 내용]과 [공지 링크 내용]이 **같은 작품의 같은 사안**을 가리키는지 판단해 JSON 만 답한다.',
    '판단 기준:',
    '- 요청한 작품명이 공지에 나오거나(줄임말·영문·괄호 차이는 같은 이름으로 본다) 공지가 그 작품의 공식 계정·예매처 글이면 same=true.',
    '- 공지가 전혀 다른 작품·다른 사안의 글이면 same=false.',
    '- 공지에 작품명이 안 보이지만 요청한 사안(이벤트·회차)과 내용이 어긋나지 않으면 same=true, confidence="low".',
    '- 확신이 없으면 confidence="low" 로 둔다. 반려는 same=false 이고 confidence="high" 일 때만 한다.',
    '답 형식: {"same": true|false, "confidence": "high"|"low", "reason": "한 줄 이유(한국어 40자 이내)"}',
    '',
    `[요청 내용] 분류: ${REQ_CATEGORIES[category] || category}`,
    `작품명: ${showTitle || '(없음)'}`,
    `요청 메모: ${memo || '(없음)'}`,
    '',
    `[공지 링크 내용] 주소: ${notice.url}`,
    `제목: ${str(notice.title).slice(0, 200) || '(없음)'}`,
    '본문:',
    str(notice.text).slice(0, 4000) || '(본문 없음)',
  ].join('\n');
}

/* 작품명 비교용 꼴 — 괄호 안 영문 부제를 뺀 이름까지 함께 본다
   (`브로큰 넘버스 (BROKEN NUMBERS)` → `브로큰넘버스brokennumbers`, `브로큰넘버스`) */
function reqTitleVariants(raw) {
  const out = new Set();
  const full = reqTitleKey(raw);
  if (full) out.add(full);
  const bare = reqTitleKey(str(raw).replace(/[（(\[][^）)\]]*[）)\]]/g, ' '));
  if (bare) out.add(bare);
  return Array.from(out);
}

/* Gemini 를 못 쓸 때(무료 한도 429 등)의 **규칙 판단** — 확실한 경우만 답한다.
   · 본문에 요청한 작품명이 있으면 같은 사안(same=true)
   · 본문이 다른 작품을 이름으로 지목하고(〈…〉·'…'·"…"·뮤지컬 X) 요청한 작품명은 없으면 다른 사안(same=false)
   · 그 밖에는 판단하지 않는다(null) — 사람이 요청함에서 본다 */
function reqHeuristicJudge({ showTitle, notice }) {
  const keys = reqTitleVariants(showTitle);
  if (!keys.length) return null;
  const text = str(notice && notice.text).slice(0, 4000);
  if (!text) return null;
  const flat = reqTitleKey(text);
  if (keys.some((k) => flat.includes(k))) {
    return { same: true, confidence: 'high', reason: '본문에 요청한 작품명이 있어요', model: 'rule' };
  }
  if ([...text].length < 200) return null;   // 짧은 글은 작품명이 빠져 있어도 다른 작품이라 단정하지 않는다
  const quoted = new Set();
  for (const m of text.matchAll(/[〈『“"'‘]([^〉』”"'’]{2,40})[〉』”"'’]/g)) quoted.add(reqTitleKey(m[1]));
  for (const m of text.matchAll(/(?:뮤지컬|연극)\s*([가-힣A-Za-z0-9]{2,20})/g)) quoted.add(reqTitleKey(m[1]));
  const others = Array.from(quoted).filter((k) => k && k.length >= 2
    && !keys.some((own) => k.includes(own) || own.includes(k)));
  if (others.length) {
    return { same: false, confidence: 'high', reason: `본문이 다른 작품(${others[0]})을 말해요`, model: 'rule' };
  }
  return null;
}

async function reqJudgeMatch(env, input) {
  const models = [str(env && env.GEMINI_MODEL), ...DEFAULT_MODELS].filter((m, i, all) => m && all.indexOf(m) === i);
  for (const model of models) {
    try {
      /* 생각(thinking)을 끄고 짧은 JSON 만 받는다 — 기본 설정이면 생각에 토큰을 다 써
         응답이 비어 오는 일이 있다(2026-12-17 실측: noticedRead=true 인데 judged=false). */
      const data = await callGemini(env, model, {
        contents: [{ role: 'user', parts: [{ text: reqMatchPrompt(input) }] }],
        generationConfig: {
          temperature: 0,
          responseMimeType: 'application/json',
          maxOutputTokens: 1024,
          thinkingConfig: { thinkingBudget: 0 },
        },
        safetySettings: [],
      }, 25000);
      if (data && typeof data.same === 'boolean') {
        return {
          same: data.same,
          confidence: str(data.confidence).toLowerCase() === 'high' ? 'high' : 'low',
          reason: oneLine(data.reason, 80),
          model,
        };
      }
    } catch (err) {
      if (err && err.message === 'no-key') return null;
      console.error('[requests/judge]', model, str(err && err.status), str(err && (err.detail || err.message)).slice(0, 160));
      if (err && (err.status === 429 || err.status === 404 || err.status === 400 || err.status >= 500)) continue;
      return null;
    }
  }
  /* 모델을 다 못 쓰면 규칙으로 한 번 더 본다 */
  return reqHeuristicJudge(input);
}

/* 공지 링크 읽기 — X 개별 글은 FxTwitter 경로, 나머지는 페이지 제목·본문. 못 읽으면 null. */
async function reqReadNotice(noticeUrl) {
  const x = xStatusOf(noticeUrl);
  if (x) {
    try {
      const post = await readXPost(x);
      if (post) {
        const text = [str(post.text), ...((post.images || []).length ? ['[사진]'] : [])].filter(Boolean).join('\n');
        if (text) return { url: noticeUrl, title: str(post.author ? `@${post.author}` : ''), text, source: 'x' };
      }
    } catch (_) { /* 아래 페이지 읽기로 */ }
  }
  try {
    const page = await readPage(noticeUrl);
    const text = [page.title, page.text].filter(Boolean).join('\n');
    if (str(text).trim()) return { url: noticeUrl, title: page.title, text, source: page.source || 'web' };
  } catch (_) { /* 못 읽음 */ }
  return null;
}

async function handleRequestsSubmit(request, env, origin) {
  if (!reqDb(env)) return reqDbMissing(origin, env);
  let body;
  try {
    body = await request.json();
  } catch (_) {
    return json({ ok: false, code: 'invalid', message: '요청 본문이 JSON 이 아니에요.' }, 400, origin, env);
  }
  if (!body || typeof body !== 'object') {
    return json({ ok: false, code: 'invalid', message: '요청 내용이 비어 있어요.' }, 400, origin, env);
  }

  const category = str(body.category);
  if (!REQ_CATEGORIES[category]) {
    return json({ ok: false, code: 'invalid', message: '요청 분류를 골라 주세요.' }, 400, origin, env);
  }
  const noticeRaw = str(body.noticeUrl);
  if (!/^https?:\/\//i.test(noticeRaw)) {
    return json({ ok: false, code: 'invalid', message: '공지 링크를 http:// 또는 https:// 주소로 넣어 주세요.' }, 400, origin, env);
  }
  if (!isSafeUrl(noticeRaw)) {
    return json({ ok: false, code: 'invalid', message: '공지 링크 주소를 확인해 주세요.' }, 400, origin, env);
  }
  const noticeUrl = normNoticeUrl(noticeRaw);
  if (!noticeUrl) {
    return json({ ok: false, code: 'invalid', message: '공지 링크 주소를 확인해 주세요.' }, 400, origin, env);
  }
  const showTitle = str(body.showTitle).replace(/\s+/g, ' ').slice(0, REQ_TITLE_MAX);
  const showId = str(body.showId).slice(0, REQ_ID_MAX);
  if (category === 'show_register' && !showTitle) {
    return json({ ok: false, code: 'invalid', message: '등록을 요청할 공연명을 적어 주세요.' }, 400, origin, env);
  }
  if ((category === 'event_update' || category === 'perf_add') && !showTitle) {
    return json({ ok: false, code: 'invalid', message: '어느 작품인지 골라 주세요.' }, 400, origin, env);
  }
  const memo = str(body.memo).replace(/\s+/g, ' ').trim();
  if ([...memo].length > REQ_MEMO_MAX) {
    return json({ ok: false, code: 'invalid', message: `메모는 ${REQ_MEMO_MAX}자 이내로 적어 주세요.` }, 400, origin, env);
  }
  if (category === 'other' && !memo) {
    return json({ ok: false, code: 'invalid', message: `기타 요청은 내용을 ${REQ_MEMO_MAX}자 이내로 적어 주세요.` }, 400, origin, env);
  }
  let image = null;
  if (str(body.imageDataUrl)) {
    image = dataUrlToImage(body.imageDataUrl);
    if (!image) {
      return json({ ok: false, code: 'invalid', message: '이미지는 JPEG · PNG · WebP 사진만 올릴 수 있어요.' }, 400, origin, env);
    }
  }
  const imageDataUrl = image ? `data:${image.mime};base64,${image.b64}` : null;
  if (imageDataUrl && imageDataUrl.length > REQ_MAX_IMAGE) {
    return json({ ok: false, code: 'invalid', message: '이미지가 너무 커요. 조금 작은 사진으로 다시 올려 주세요.' }, 400, origin, env);
  }

  const fingerprint = await sha256Hex([category, showId, reqTitleKey(showTitle), noticeUrl, memo].join('\n'));

  try {
    /* ① 같은 공지 주소·같은 내용이 이미 접수돼 있는지 (반려된 건은 다시 받는다) */
    const dup = await reqDbAll(
      env,
      'SELECT id, status, notice_url, fingerprint FROM update_requests WHERE status != ?1 AND (notice_url = ?2 OR fingerprint = ?3) LIMIT 1',
      ['rejected', noticeUrl, fingerprint],
    );
    if (dup.length) {
      return json({ ok: false, code: 'duplicate', message: REQ_MSG_DUP }, 409, origin, env);
    }

    /* ② 공용 DB에 이미 올라가 있는 공지·작품인지 */
    const index = await reqIdx(env);
    if (index) {
      const urlHit = index.urls.has(noticeUrl.toLowerCase());
      const titleKey = reqTitleKey(showTitle);
      const titleHit = category === 'show_register' && titleKey && index.titles.has(titleKey);
      if (urlHit || titleHit) {
        return json({ ok: false, code: 'duplicate', message: REQ_MSG_DUP }, 409, origin, env);
      }
    }

    /* ③ 링크 내용과 요청 내용이 명백히 다른지 */
    const notice = await reqReadNotice(noticeUrl);
    let verdict = null;
    if (notice) verdict = await reqJudgeMatch(env, { category, showTitle, memo, notice });
    if (verdict && verdict.same === false && verdict.confidence === 'high') {
      return json({ ok: false, code: 'mismatch', message: REQ_MSG_MISMATCH }, 422, origin, env);
    }

    /* ④ 저장 — 기타는 자동 판단이 분명할 때만 pending, 아니면 needs_review */
    let status = 'pending';
    if (category === 'other') status = (verdict && verdict.same === true && verdict.confidence === 'high') ? 'pending' : 'needs_review';
    const now = new Date().toISOString();
    const id = `req_${Date.now().toString(36)}${crypto.randomUUID().replace(/-/g, '').slice(0, 8)}`;
    const reason = verdict && verdict.reason ? `${verdict.same ? 'ok' : 'check'} · ${verdict.reason}`.slice(0, 200) : '';
    try {
      await reqDbRun(
        env,
        `INSERT INTO update_requests
          (id, category, show_id, show_title, notice_url, image_data_url, memo, fingerprint, status, review_reason, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)`,
        [id, category, showId, showTitle, noticeUrl, imageDataUrl, memo ? memo : null, fingerprint, status, reason, now, now],
      );
    } catch (err) {
      /* 새 D1 에 표가 아직 없으면 만들어 한 번 더 */
      if (/no such table/i.test(str(err && err.message))) {
        await reqDbEnsure(env);
        await reqDbRun(
          env,
          `INSERT INTO update_requests
            (id, category, show_id, show_title, notice_url, image_data_url, memo, fingerprint, status, review_reason, created_at, updated_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)`,
          [id, category, showId, showTitle, noticeUrl, imageDataUrl, memo ? memo : null, fingerprint, status, reason, now, now],
        );
      } else {
        throw err;
      }
    }

    return json({
      ok: true,
      id,
      status,
      category,
      message: status === 'needs_review' ? REQ_MSG_OTHER : REQ_MSG_PENDING,
      checked: {
        noticeRead: !!notice,
        judged: !!verdict,
        reason: verdict ? verdict.reason : '',
      },
      version: VERSION,
    }, 200, origin, env);
  } catch (err) {
    console.error('[requests/submit]', str(err && err.message));
    if (err && err.message === 'no-db') return reqDbMissing(origin, env);
    return json({ ok: false, code: 'server', message: '요청을 접수하지 못했어요. 잠시 뒤 다시 시도해 주세요.' }, 500, origin, env);
  }
}

async function handleRequestsList(request, env, origin, url) {
  if (!reqDb(env)) return reqDbMissing(origin, env);
  if (!(await reqAdminOk(request, env))) {
    return json({ ok: false, code: 'forbidden', message: '관리자만 볼 수 있어요.' }, 403, origin, env);
  }
  const rawStatus = str(url.searchParams.get('status'));
  const wanted = rawStatus
    ? rawStatus.split(',').map((s) => s.trim()).filter((s) => REQ_STATUSES.includes(s))
    : ['pending', 'needs_review'];
  if (!wanted.length) {
    return json({ ok: false, code: 'invalid', message: '상태 값을 확인해 주세요.' }, 400, origin, env);
  }
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || REQ_LIST_DEFAULT, 1), REQ_LIST_MAX);
  /* 70차 — `source=auto` 면 자동 수집 후보만, `source=user` 면 사용자 제보만 */
  const rawSource = str(url.searchParams.get('source'));
  const source = REQ_SOURCES.includes(rawSource) ? rawSource : '';
  try {
    let rows = [];
    try {
      const placeholders = wanted.map((_, i) => `?${i + 1}`).join(', ');
      const params = wanted.slice();
      let sql = `SELECT id, category, show_id, show_title, notice_url, image_data_url, memo, status, review_reason,
                        created_at, updated_at, approved_by, applied_at, payload, source, collector
                   FROM update_requests WHERE status IN (${placeholders})`;
      if (source) {
        params.push(source);
        sql += ` AND IFNULL(source, 'user') = ?${params.length}`;
      }
      sql += ` ORDER BY created_at DESC LIMIT ${limit}`;
      rows = await reqDbAll(env, sql, params);
    } catch (err) {
      if (!/no such table|no such column/i.test(str(err && err.message))) throw err;
      await reqDbEnsure(env);
      rows = [];
    }
    let counts = {};
    let autoPending = 0;
    try {
      const grouped = await reqDbAll(env, 'SELECT status, IFNULL(source, ?1) AS src, COUNT(*) AS n FROM update_requests GROUP BY status, src', ['user']);
      counts = grouped.reduce((acc, r) => ({ ...acc, [str(r.status)]: (Number(acc[str(r.status)]) || 0) + (Number(r.n) || 0) }), {});
      autoPending = grouped
        .filter((r) => str(r.src) === 'auto' && (str(r.status) === 'pending' || str(r.status) === 'needs_review'))
        .reduce((n, r) => n + (Number(r.n) || 0), 0);
    } catch (_) { counts = {}; }
    return json({
      ok: true,
      statuses: wanted,
      source,
      counts,
      autoPending,
      total: rows.length,
      items: rows.map((r) => reqRowView(r)),
      version: VERSION,
    }, 200, origin, env);
  } catch (err) {
    console.error('[requests/list]', str(err && err.message));
    return json({ ok: false, code: 'server', message: '요청 목록을 읽지 못했어요.' }, 500, origin, env);
  }
}

async function handleRequestsItem(request, env, origin, url) {
  if (!reqDb(env)) return reqDbMissing(origin, env);
  if (!(await reqAdminOk(request, env))) {
    return json({ ok: false, code: 'forbidden', message: '관리자만 볼 수 있어요.' }, 403, origin, env);
  }
  const id = str(url.searchParams.get('id'));
  if (!id) return json({ ok: false, code: 'invalid', message: '요청 번호가 없어요.' }, 400, origin, env);
  try {
    const rows = await reqDbAll(env, 'SELECT * FROM update_requests WHERE id = ?1 LIMIT 1', [id]);
    if (!rows.length) return json({ ok: false, code: 'not-found', message: '그 요청을 찾지 못했어요.' }, 404, origin, env);
    return json({ ok: true, item: reqRowView(rows[0], { withImage: true, withPayload: true }), version: VERSION }, 200, origin, env);
  } catch (err) {
    console.error('[requests/item]', str(err && err.message));
    return json({ ok: false, code: 'server', message: '요청을 읽지 못했어요.' }, 500, origin, env);
  }
}

async function handleRequestsDecide(request, env, origin) {
  if (!reqDb(env)) return reqDbMissing(origin, env);
  if (!(await reqAdminOk(request, env))) {
    return json({ ok: false, code: 'forbidden', message: '관리자만 처리할 수 있어요.' }, 403, origin, env);
  }
  let body;
  try {
    body = await request.json();
  } catch (_) {
    return json({ ok: false, code: 'invalid', message: '요청 본문이 JSON 이 아니에요.' }, 400, origin, env);
  }
  const id = str(body && body.id);
  const action = str(body && body.action);
  const by = oneLine(body && body.by, 40) || 'admin';
  const reason = oneLine(body && body.reason, 200);
  if (!id) return json({ ok: false, code: 'invalid', message: '요청 번호가 없어요.' }, 400, origin, env);
  const next = { approve: 'approved', reject: 'rejected', applied: 'applied' }[action];
  if (!next) return json({ ok: false, code: 'invalid', message: '처리 값은 approve · reject · applied 중 하나예요.' }, 400, origin, env);
  const now = new Date().toISOString();
  try {
    const rows = await reqDbAll(env, 'SELECT * FROM update_requests WHERE id = ?1 LIMIT 1', [id]);
    if (!rows.length) return json({ ok: false, code: 'not-found', message: '그 요청을 찾지 못했어요.' }, 404, origin, env);
    const prev = str(rows[0].status);
    /* 70차 — 자동 수집 후보를 승인하면 **이 서버가 바로** 공용 DB 패치를 커밋한다
       (관리자는 ✅ 승인 한 번만 누른다). 실패하면 상태를 바꾸지 않는다. */
    const candidate = reqCandidatePayload(rows[0].payload);
    let applied = null;
    if (action === 'approve' && candidate) {
      applied = await applyCandidateToCatalog(env, rows[0], candidate);
      if (!applied.ok) {
        return json({
          ok: false,
          code: applied.code || 'apply-failed',
          message: applied.message || '공용 DB 에 반영하지 못했어요.',
          commits: applied.commits || [],
        }, applied.status || 502, origin, env);
      }
    }
    if (action === 'applied') {
      await reqDbRun(
        env,
        'UPDATE update_requests SET status = ?1, approved_by = ?2, applied_at = ?3, updated_at = ?3, review_reason = ?4 WHERE id = ?5',
        [next, by, now, reason || 'applied', id],
      );
    } else if (action === 'approve') {
      const appliedNote = applied
        ? `공용 DB 반영 커밋 ${applied.commits.map((c) => str(c.commitSha).slice(0, 7)).filter(Boolean).join(' · ') || applied.commits.length + '건'}`
        : '';
      await reqDbRun(
        env,
        'UPDATE update_requests SET status = ?1, approved_by = ?2, updated_at = ?3, review_reason = ?4 WHERE id = ?5',
        [next, by, now, reason || appliedNote || 'approved', id],
      );
    } else {
      await reqDbRun(
        env,
        'UPDATE update_requests SET status = ?1, updated_at = ?2, review_reason = ?3 WHERE id = ?4',
        [next, now, reason || 'rejected', id],
      );
    }
    const after = await reqDbAll(env, 'SELECT * FROM update_requests WHERE id = ?1 LIMIT 1', [id]);
    return json({
      ok: true,
      from: prev,
      item: reqRowView(after[0] || {}),
      ...(applied ? { applied: { commits: applied.commits } } : {}),
      version: VERSION,
    }, 200, origin, env);
  } catch (err) {
    console.error('[requests/decide]', str(err && err.message));
    return json({ ok: false, code: 'server', message: '요청을 처리하지 못했어요.' }, 500, origin, env);
  }
}

async function handleRequestsDelete(request, env, origin, url) {
  if (!reqDb(env)) return reqDbMissing(origin, env);
  if (!(await reqAdminOk(request, env))) {
    return json({ ok: false, code: 'forbidden', message: '관리자만 지울 수 있어요.' }, 403, origin, env);
  }
  const id = str(url.searchParams.get('id'));
  if (!id) return json({ ok: false, code: 'invalid', message: '요청 번호가 없어요.' }, 400, origin, env);
  try {
    const rows = await reqDbAll(env, 'SELECT id FROM update_requests WHERE id = ?1 LIMIT 1', [id]);
    if (!rows.length) return json({ ok: false, code: 'not-found', message: '그 요청을 찾지 못했어요.' }, 404, origin, env);
    await reqDbRun(env, 'DELETE FROM update_requests WHERE id = ?1', [id]);
    return json({ ok: true, deleted: id, version: VERSION }, 200, origin, env);
  } catch (err) {
    console.error('[requests/delete]', str(err && err.message));
    return json({ ok: false, code: 'server', message: '요청을 지우지 못했어요.' }, 500, origin, env);
  }
}

/* 승인된 요청을 공용 DB 반영용 JSON 으로 내보낸다(관리자가 직접 확인·반영) */
async function handleRequestsExport(request, env, origin, url) {
  if (!reqDb(env)) return reqDbMissing(origin, env);
  if (!(await reqAdminOk(request, env))) {
    return json({ ok: false, code: 'forbidden', message: '관리자만 볼 수 있어요.' }, 403, origin, env);
  }
  const status = str(url.searchParams.get('status')) || 'approved';
  try {
    const rows = await reqDbAll(
      env,
      'SELECT id, category, show_id, show_title, notice_url, memo, status, approved_by, created_at, applied_at FROM update_requests WHERE status = ?1 ORDER BY created_at ASC',
      [REQ_STATUSES.includes(status) ? status : 'approved'],
    );
    return json({
      ok: true,
      status,
      generatedAt: new Date().toISOString(),
      count: rows.length,
      requests: rows.map((r) => reqRowView(r)),
      version: VERSION,
    }, 200, origin, env);
  } catch (err) {
    console.error('[requests/export]', str(err && err.message));
    return json({ ok: false, code: 'server', message: '요청을 내보내지 못했어요.' }, 500, origin, env);
  }
}

/* ── 70차 · 자동 수집 후보 → 📋 요청함 ──────────────────────────────
   자동 수집기나 비서(예하)가 찾은 **신규 이벤트·회차 후보**를 원문 링크·이미지·
   추출 결과와 함께 `needs_review`(검수 대기)로 넣는다. 공용 DB 는 건드리지 않는다.
   관리자는 앱의 `📋 요청함 ・ 🤖 자동 후보` 탭에서 원문(링크·이미지)과 추출 결과를
   나란히 보고 `✅ 승인` 한 번을 누르며, 그 순간 이 서버가
   `upsert_events` · `upsert_perfs` · `request_approved` 패치를 커밋한다(1~2분 뒤 반영).

     POST /requests/candidate
       { showId?, showTitle, noticeUrl, imageDataUrl?, periodStart?, periodEnd?,
         events: [{title,dateStart,dateEnd,timeText,place,desc}],
         performances: [{date,time,cast:[]}], roles?, castRoles?,
         collector?: '예하', memo?: '12/17 X 공계 스캔' }

   인증: 관리자 키(X-Admin-Key) 또는 수집기 키(X-Collector-Key = 시크릿 COLLECTOR_KEY)
   ========================================================================= */
async function handleRequestCandidate(request, env, origin) {
  if (!reqDb(env)) return reqDbMissing(origin, env);
  const who = await reqCollectorWho(request, env);
  if (!who) {
    return json({
      ok: false, code: 'forbidden',
      message: '후보 등록은 관리자나 수집기(비서)만 할 수 있어요.',
    }, 403, origin, env);
  }
  let body;
  try {
    body = await request.json();
  } catch (_) {
    return json({ ok: false, code: 'invalid', message: '요청 본문이 JSON 이 아니에요.' }, 400, origin, env);
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return json({ ok: false, code: 'invalid', message: '후보 내용이 비어 있어요.' }, 400, origin, env);
  }

  const noticeRaw = str(body.noticeUrl || body.url);
  if (!/^https?:\/\//i.test(noticeRaw) || !isSafeUrl(noticeRaw)) {
    return json({ ok: false, code: 'invalid', message: '원문 공지 주소를 http(s) 주소로 넣어 주세요.' }, 400, origin, env);
  }
  const noticeUrl = normNoticeUrl(noticeRaw) || noticeRaw;
  const showTitle = oneLine(body.showTitle, REQ_TITLE_MAX);
  const showId = oneLine(body.showId, REQ_ID_MAX);
  if (!showTitle && !showId) {
    return json({ ok: false, code: 'invalid', message: '어느 작품의 후보인지(작품명·작품 ID)를 넣어 주세요.' }, 400, origin, env);
  }
  const periodStart = str(body.periodStart);
  const periodEnd = str(body.periodEnd);
  const baseYear = Number(periodStart.slice(0, 4)) || new Date().getUTCFullYear();
  const events = normalizeEvents(body.events, { sourceUrl: noticeUrl, baseYear, periodStart, periodEnd })
    .map((e) => ({ ...e, url: str(e.url) || noticeUrl }));
  const performances = normalizePerformances(body.performances, { periodStart, periodEnd, baseYear });
  if (!events.length && !performances.length) {
    return json({
      ok: false, code: 'empty',
      message: '이벤트도 회차도 없어요. 추출 결과(events · performances)를 하나 이상 넣어 주세요.',
    }, 400, origin, env);
  }

  let imageDataUrl = null;
  if (str(body.imageDataUrl)) {
    const image = dataUrlToImage(body.imageDataUrl);
    if (!image) {
      return json({ ok: false, code: 'invalid', message: '원문 이미지는 JPEG · PNG · WebP 사진만 올릴 수 있어요.' }, 400, origin, env);
    }
    imageDataUrl = `data:${image.mime};base64,${image.b64}`;
    if (imageDataUrl.length > REQ_MAX_IMAGE) {
      return json({ ok: false, code: 'invalid', message: '원문 이미지가 너무 커요. 1000px 정도로 줄여 주세요.' }, 400, origin, env);
    }
  }

  const collector = oneLine(body.collector, 40) || (who === 'admin' ? '관리자' : '자동수집');
  const memo = oneLine(body.memo, 200);
  const category = events.length ? 'event_update' : 'perf_add';
  const payload = {
    events,
    performances,
    roles: Array.isArray(body.roles) ? body.roles.map((r) => str(r)).filter(Boolean).slice(0, 30) : [],
    castRoles: body.castRoles && typeof body.castRoles === 'object' ? body.castRoles : {},
    extractor: collector,
    extractedAt: oneLine(body.extractedAt, 40) || new Date().toISOString(),
    noticeUrl,
    periodStart,
    periodEnd,
  };
  const payloadText = JSON.stringify(payload);
  if (payloadText.length > REQ_MAX_PAYLOAD) {
    return json({
      ok: false, code: 'too-large',
      message: `추출 결과가 너무 커요(${Math.round(payloadText.length / 1024)}KB). 작품 하나 분량(회차 300건 이내)만 보내 주세요.`,
    }, 413, origin, env);
  }
  const fingerprint = await sha256Hex(['candidate', reqTitleKey(showTitle) || showId, noticeUrl, payloadText].join('\n'));
  const now = new Date().toISOString();

  try {
    /* 같은 원문·같은 작품의 후보가 이미 검수 대기·승인 상태면 한 건만 남긴다 */
    const dup = await reqDbAll(
      env,
      `SELECT id, status FROM update_requests
        WHERE status IN ('pending','needs_review','approved')
          AND (fingerprint = ?1 OR (notice_url = ?2 AND IFNULL(show_id, '') = ?3 AND IFNULL(show_title, '') = ?4))
        LIMIT 1`,
      [fingerprint, noticeUrl, showId, showTitle],
    );
    if (dup.length) {
      return json({
        ok: false, code: 'duplicate',
        message: '같은 원문·같은 작품의 후보가 이미 요청함에 있어요.',
        id: str(dup[0].id), status: str(dup[0].status),
      }, 409, origin, env);
    }

    const id = `req_${Date.now().toString(36)}${crypto.randomUUID().replace(/-/g, '').slice(0, 8)}`;
    const review = `자동수집 후보 · 이벤트 ${events.length}건 · 회차 ${performances.length}건`;
    const insert = async () => reqDbRun(
      env,
      `INSERT INTO update_requests
        (id, category, show_id, show_title, notice_url, image_data_url, memo, fingerprint, status, review_reason, created_at, updated_at, payload, source, collector)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)`,
      [id, category, showId, showTitle, noticeUrl, imageDataUrl, memo || null, fingerprint, 'needs_review', review, now, now, payloadText, 'auto', collector],
    );
    try {
      await insert();
    } catch (err) {
      /* 새 D1 에 표·칸이 아직 없으면 만들어 한 번 더 */
      if (!/no such table|no such column/i.test(str(err && err.message))) throw err;
      await reqDbEnsure(env);
      await insert();
    }

    return json({
      ok: true,
      id,
      status: 'needs_review',
      category,
      source: 'auto',
      collector,
      counts: { events: events.length, performances: performances.length },
      message: '요청함에 검수 대기 후보로 올렸어요. 관리자가 원문을 보고 ✅ 승인하면 공용 DB 에 반영됩니다.',
      version: VERSION,
    }, 200, origin, env);
  } catch (err) {
    console.error('[requests/candidate]', str(err && err.message));
    if (err && err.message === 'no-db') return reqDbMissing(origin, env);
    return json({ ok: false, code: 'server', message: '후보를 요청함에 올리지 못했어요.' }, 500, origin, env);
  }
}

/* 후보 승인 → 공용 DB 패치 커밋. 하나라도 실패하면 승인 상태를 바꾸지 않는다. */
async function applyCandidateToCatalog(env, row, payload) {
  if (!ghToken(env)) {
    return {
      ok: false, code: 'github-not-configured', status: 503,
      message: '중계 서버에 GitHub 연결이 없어 공용 DB 에 반영하지 못했어요. (승인하지 않았어요)',
    };
  }
  const events = Array.isArray(payload.events) ? payload.events : [];
  const performances = Array.isArray(payload.performances) ? payload.performances : [];
  const ops = [];
  if (events.length) ops.push({ op: 'upsert_events', payload: events });
  if (performances.length) ops.push({ op: 'upsert_perfs', payload: performances });
  ops.push({
    op: 'request_approved',
    payload: {
      requestId: str(row.id),
      category: str(row.category),
      showTitle: str(row.show_title),
      noticeUrl: str(row.notice_url),
      memo: str(row.memo),
      approvedAt: new Date().toISOString(),
      source: 'auto',
    },
  });
  const commits = [];
  for (const o of ops) {
    try {
      const wrote = await commitCatalogPatch(env, {
        op: o.op,
        showId: row.show_id,
        showTitle: row.show_title,
        payload: o.payload,
        requestId: row.id,
        source: 'auto',
      });
      commits.push({ op: o.op, path: wrote.path, commitSha: wrote.commitSha });
    } catch (err) {
      return {
        ok: false, code: 'github-failed', status: 502, commits,
        message: `공용 DB 에 올리지 못했어요: ${str(err && err.message) || 'GitHub 오류'}`, 
      };
    }
  }
  return { ok: true, commits };
}

/* ── 68차 — 관리자 모드 편집 → 공용 DB(`catalog/shows.json`) 자동 반영 ────
   관리자 모드(🔑)에서 작품 정보·이벤트·회차를 고치면 앱이 **바뀐 부분만** 여기로 보낸다.

   이 엔드포인트가 하는 일은 **딱 하나** — 그 내용을 작은 패치 파일
   `catalog/patches/{시각}-{랜덤}.json` 으로 저장소 `main` 에 커밋하는 것.
   `shows.json`(4.3MB) 은 워커가 건드리지 않는다(무료 플랜 CPU 10ms 한도 → 1102).
   저장소 Actions `.github/workflows/apply-admin-patch.yml` 이 그 푸시를 보고
   `scripts/apply-admin-patches.mjs` 로 shows.json 에 합친 뒤 패치 파일을 지우고 커밋한다
   (1~2분 안에 GitHub Pages 로 배포).

   관리자 전용 — `X-Admin-Key` 의 SHA-256 이 시크릿 `ADMIN_KEY_HASH` 와 같아야 한다.
   ========================================================================= */
const PATCH_OPS = ['upsert_show', 'upsert_events', 'delete_event', 'upsert_perfs', 'delete_perf', 'request_approved'];
const PATCH_MAX_CHARS = 240000;   // 패치 JSON 글자 수 상한(작품 1편 정보 + 이벤트·회차 몇십 건)
const PATCH_DIR = 'catalog/patches';

function patchRand(n = 6) {
  const bytes = new Uint8Array(n);
  crypto.getRandomValues(bytes);
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, n);
}

/* 70차 — 패치 한 건을 저장소에 커밋한다.
   `POST /admin/catalog-patch`(관리자 편집)와 요청함 승인(`POST /requests/decide`)이
   같은 함수를 쓴다. 성공하면 { path, commitSha }, 실패하면 err.githubStatus 를 단 오류. */
async function commitCatalogPatch(env, input) {
  const op = str(input && input.op);
  if (!PATCH_OPS.includes(op)) {
    const bad = new Error(`알 수 없는 작업이에요: ${op || '(없음)'}`);
    bad.status = 400;
    throw bad;
  }
  const showTitle = oneLine(input && input.showTitle, 200);
  const showSlug = oneLine(input && input.showSlug, 80);
  if (!showTitle && !showSlug) {
    const bad = new Error('작품명이 없어요.');
    bad.status = 400;
    throw bad;
  }
  const payload = input && input.payload != null ? input.payload : null;
  const patch = {
    app: 'yeonmyu-board-v2',
    kind: 'admin-catalog-patch',
    schemaVersion: 1,
    createdAt: new Date().toISOString(),
    op,
    showId: oneLine(input && input.showId, 80),
    showSlug,
    showTitle,
    payload,
    ...(input && input.requestId ? { requestId: oneLine(input.requestId, 80) } : {}),
    ...(input && input.source ? { source: oneLine(input.source, 20) } : {}),
  };
  const text = `${JSON.stringify(patch, null, 2)}\n`;
  if (text.length > PATCH_MAX_CHARS) {
    const big = new Error(`보낼 내용이 너무 커요(${Math.round(text.length / 1024)}KB).`);
    big.status = 413;
    throw big;
  }
  /* 같은 초에 두 번 와도 파일이 겹치지 않게 랜덤 꼬리를 붙인다 */
  const base = `${PATCH_DIR}/${utcStamp()}-${patchRand(6)}`;
  let lastErr = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const filePath = attempt === 0 ? `${base}.json` : `${base}-${attempt}.json`;
    try {
      const res = await ghCall(env, `/repos/${GH_OWNER}/${GH_REPO}/contents/${filePath}`, {
        method: 'PUT',
        body: {
          message: `🌐 ${showTitle || showSlug} ${op} — 관리자 모드 자동 반영`,
          content: encodeBase64Utf8(text),
          branch: 'main',
        },
      });
      const commitSha = str(res && res.commit && res.commit.sha);
      return { path: filePath, commitSha };
    } catch (err) {
      lastErr = err;
      /* 같은 이름의 파일이 이미 있으면(409·422) 새 이름으로 한 번 더 */
      if (!(err && (err.githubStatus === 409 || err.githubStatus === 422))) break;
    }
  }
  console.error('[catalog-patch]', op, str(lastErr && lastErr.message));
  throw lastErr || new Error('GitHub 오류');
}

async function handleAdminCatalogPatch(request, env, origin) {
  if (!(await reqAdminOk(request, env))) {
    return json({ ok: false, code: 'forbidden', message: '관리자만 쓸 수 있어요.' }, 403, origin, env);
  }
  if (!ghToken(env)) {
    return json({
      ok: false,
      code: 'github-not-configured',
      message: '중계 서버에 GitHub 연결이 없어 공용 DB 에 올릴 수 없어요.',
    }, 503, origin, env);
  }
  let body;
  try {
    body = await request.json();
  } catch (_) {
    return json({ ok: false, code: 'invalid', message: '요청 본문이 JSON 이 아니에요.' }, 400, origin, env);
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return json({ ok: false, code: 'invalid', message: '요청 본문이 비어 있어요.' }, 400, origin, env);
  }
  const op = str(body.op);
  if (!PATCH_OPS.includes(op)) {
    return json({ ok: false, code: 'invalid', message: `알 수 없는 작업이에요: ${op || '(없음)'}` }, 400, origin, env);
  }
  const showTitle = oneLine(body.showTitle, 200);
  const showSlug = oneLine(body.showSlug, 80);
  if (!showTitle && !showSlug) {
    return json({ ok: false, code: 'invalid', message: '작품명이 없어요.' }, 400, origin, env);
  }
  const payload = body.payload == null ? null : body.payload;
  if (payload != null && typeof payload !== 'object') {
    return json({ ok: false, code: 'invalid', message: '바뀐 내용(payload)의 형식이 올바르지 않아요.' }, 400, origin, env);
  }

  const patch = {
    app: 'yeonmyu-board-v2',
    kind: 'admin-catalog-patch',
    schemaVersion: 1,
    createdAt: new Date().toISOString(),
    op,
    showId: oneLine(body.showId, 80),
    showSlug,
    showTitle,
    payload,
  };
  try {
    const wrote = await commitCatalogPatch(env, { op, showId: body.showId, showSlug, showTitle, payload });
    const commitSha = wrote.commitSha;
    return json({
      ok: true,
      path: wrote.path,
      commitSha,
      commitUrl: commitSha ? `https://github.com/${GH_OWNER}/${GH_REPO}/commit/${commitSha}` : '',
      message: '공용 DB 반영을 시작했어요 (약 1~2분 내 전체 적용).',
      version: VERSION,
    }, 200, origin, env);
  } catch (err) {
    if (err && err.status === 413) {
      return json({
        ok: false,
        code: 'too-large',
        message: `보낼 내용이 너무 커요(${Math.round(JSON.stringify(patch).length / 1024)}KB). 작품 하나 분량만 보낼 수 있어요.`,
      }, 413, origin, env);
    }
    return json({
      ok: false,
      code: 'github-failed',
      message: `공용 DB 에 올리지 못했어요: ${str(err && err.message) || 'GitHub 오류'}`,
    }, 502, origin, env);
  }
}

async function handleAnalyze(request, env) {
  const origin = request.headers.get('Origin') || '';
  const analyzeStarted = Date.now();   // 58차 — 판독 재시도를 포함한 전체 시간 상한을 재는 기준
  let body;
  try {
    body = await request.json();
  } catch (_) {
    return json({ ok: false, error: '요청 본문이 JSON 이 아니에요.' }, 400, origin, env);
  }
  if (!body || typeof body !== 'object') {
    return json({ ok: false, error: '요청 본문이 비어 있어요.' }, 400, origin, env);
  }

  if (str(body.mode) === 'stamp-board') return handleStampBoard(request, env, body, origin);

  const showTitle = str(body.showTitle).slice(0, 120);
  const officialLinks = Array.isArray(body.officialLinks) ? body.officialLinks.slice(0, 12) : [];
  const periodStart = str(body.periodStart);
  const periodEnd = str(body.periodEnd);
  const castNames = Array.isArray(body.castNames) ? body.castNames.map(str).filter(Boolean).slice(0, 60) : [];
  const baseYear = Number(periodStart.slice(0, 4)) || new Date().getUTCFullYear();
  /* 70차 — 앱이 `mode: 'cast-table'` 로 직접 부를 수 있고, 아니면 글·출연진 목록으로 고른다 */
  let visionMode = pickVisionMode({ text: str(body.text), castNames, table: str(body.mode) === 'cast-table' || body.table === true });

  let rawText = str(body.text).slice(0, MAX_TEXT);
  let images = [];               // [{ url }] — 화면에 보여 줄 원본 주소
  let sourceUrl = '';
  let source = 'input';
  let author = '';
  let profileInfo = null;        /* X 계정 스캔으로 읽었을 때 그 내역 */
  const notes = [];
  const warnings = [];
  const visionAvailable = !!str(env && env.GEMINI_API_KEY);

  /* ① 링크에서 본문 글 + 이미지 주소 꺼내기
     29차(2.2.0) — X **계정 주소**(`https://x.com/<handle>`)거나 `mode:"scan-profile"`
     이면 그 계정의 최근 글을 훑어 작품 공지·캐스팅표와 첨부 이미지를 모은다. */
  const wanted = str(body.noticeUrl) || pickOfficialLink(officialLinks);
  const profile = xProfileOf(wanted) || (str(body.mode) === 'scan-profile' ? pickXProfileLink(officialLinks) : null);
  if (profile) {
    const got = await readXProfile(profile.handle);
    sourceUrl = profile.url;
    source = 'x-profile';
    const posts = pickProfilePosts(got.posts || [], { showTitle, castNames });
    if (!posts.length) {
      const why = (got.tried || []).join(' / ') || '최근 글을 찾지 못했어요.';
      return json({
        ok: false,
        error: `X 계정(@${profile.handle})의 최근 글에서 이 작품 공지·캐스팅표를 찾지 못했어요.`,
        reason: 'x-profile-empty',
        sourceUrl: profile.url,
        profile: {
          handle: profile.handle,
          url: profile.url,
          scanned: (got.posts || []).length,
          matched: 0,
          source: got.source || '',
          tried: got.tried || [],
        },
        notes: [`@${profile.handle} 최근 글 ${(got.posts || []).length}개를 살폈어요.`],
        hint: (got.tried || []).some((t) => /429/.test(t))
          ? 'X가 이 서버의 계정 스캔을 잠시 막았어요(429). 공지·캐스팅표 트윗 링크를 넣어 주시면 글이든 이미지든 읽어 드려요.'
          : '개별 트윗(공지·캐스팅표) 링크를 넣거나 공지 캡처를 올려 주세요.',
        version: VERSION,
      }, 200, origin, env);
    }
    for (const post of posts) {
      rawText = [rawText, post.text].filter(Boolean).join('\n\n').slice(0, MAX_TEXT);
      for (const url of post.images) {
        if (images.length >= MAX_IMAGES) break;
        if (!images.some((im) => im.url === url)) images.push({ url });
      }
    }
    author = posts[0].author || '';
    /* 대표 글은 가장 최근 글 — 항목마다 원문을 열 수있게 첫 글 주소를 남긴다 */
    sourceUrl = posts[0].url || profile.url;
    notes.push(`@${profile.handle} 최근 글 ${(got.posts || []).length}개 중 공지·캐스팅표 ${posts.length}개를 읽었어요${images.length ? ` · 이미지 ${images.length}장` : ''}.`);
    if (posts.some((p) => p.createdAt)) {
      notes.push(`가장 최근 글: ${String(posts[0].createdAt).slice(0, 10)}`);
    }
    profileInfo = {
      handle: profile.handle,
      url: profile.url,
      scanned: (got.posts || []).length,
      matched: posts.length,
      /* X 공개 타임라인은 캐시라 최신 글이 오래된 날짜일 수 있다 — 그 날짜를 함께 보낸다 */
      latest: (got.posts || []).map((p) => String(p.createdAt || '').slice(0, 10)).filter(Boolean).sort().pop() || '',
      source: got.source || '',
      tried: got.tried || [],
      posts: posts.map((p) => ({
        url: p.url,
        createdAt: String(p.createdAt || '').slice(0, 10),
        images: p.images.length,
        text: p.text.replace(/\s+/g, ' ').slice(0, 90),
      })),
    };
  } else if (wanted) {
    if (!isSafeUrl(wanted)) {
      return json({ ok: false, error: '공지 주소를 확인해 주세요(http·https 주소만 읽어요).' }, 400, origin, env);
    }
    sourceUrl = wanted;
    const xInfo = xStatusOf(wanted);
    try {
      if (xInfo) {
        const got = await readXPost(xInfo);
        source = got.source;
        author = got.author;
        if (got.text) rawText = [rawText, got.text].filter(Boolean).join('\n\n').slice(0, MAX_TEXT);
        images = (got.images || []).slice(0, MAX_IMAGES);
        notes.push(`X 게시물에서 글${images.length ? ` · 이미지 ${images.length}장` : ''}을 찾았어요.`);
      } else {
        const got = await readPage(wanted);
        source = got.source;
        if (got.title) notes.push(`공지 제목: ${got.title.slice(0, 60)}`);
        if (got.text) rawText = [rawText, got.text].filter(Boolean).join('\n\n').slice(0, MAX_TEXT);
        images = (got.images || []).slice(0, MAX_IMAGES);
        notes.push(`공지 페이지에서 글${images.length ? ` · 이미지 ${images.length}장` : ''}을 찾았어요.`);
      }
    } catch (err) {
      const why = str(err && err.message) || '링크를 읽지 못했어요.';
      const detail = Array.isArray(err && err.tried) ? err.tried : [];
      return json({
        ok: false,
        error: why,
        reason: 'link',
        tried: detail,
        hint: 'X 게시물이 맞는지 확인하거나, 공지 캡처를 올리거나 글을 붙여넣어 주세요.',
      }, 502, origin, env);
    }
  }

  /* ② 이미지 — 링크에서 찾은 것 + 직접 올린 것 */
  const inline = [];
  const fromClient = dataUrlToImage(body.imageBase64);
  if (fromClient) {
    inline.push(fromClient);
    images = [{ url: '' }, ...images];
    notes.push('올려 주신 공지 이미지를 읽어요.');
  }
  if (str(body.imageUrl) && isSafeUrl(str(body.imageUrl))) images = [{ url: str(body.imageUrl) }, ...images];
  if (!rawText && !images.length && !inline.length) {
    return json({
      ok: false,
      error: '읽을 공지가 없어요. 공지 링크나 이미지·글 중 하나를 넣어 주세요.',
      reason: 'empty',
    }, 400, origin, env);
  }

  /* ③ 비전 — 이미지가 있고 키가 있을 때만 */
  const visionImages = inline.slice();
  if (visionAvailable && visionImages.length < MAX_IMAGES) {
    for (const im of images) {
      if (visionImages.length >= MAX_IMAGES) break;
      if (!im.url) continue;
      const bytes = await fetchImageBytes(im.url);
      if (bytes) visionImages.push(bytes);
    }
  }

  let events = [];
  let performances = [];
  /* 31차 — 배역별 출연진(roles · castRoles) */
  let roleData = { roles: [], castRoles: {} };
  const dedupeStats = { merged: 0 };   // 27차 — 한 응답 안에서 1건으로 합친 수
  let visionUsed = false;
  let visionModel = '';
  let visionError = '';         // 58차 — 판독 실패 이유(사용자에게 정확히 알려 준다)
  let visionText = '';          // 55차 — 이미지에서 읽은 공지 줄(앱이 날짜·회차를 다시 맞춘다)
  /* 판독 결과를 응답 상태에 합친다 — 첫 시도·표 모드 재시도가 같은 규칙을 쓴다 */
  const absorbVision = (got) => {
    if (!got) return;
    visionUsed = true;
    if (str(got.model)) visionModel = str(got.model);
    if (str(got.mode)) visionMode = str(got.mode);
    const data = got.data || {};
    /* 55차 — 이미지에서 읽은 공지 줄 — 앱이 날짜·회차를 글자 파서로 한 번 더 맞춘다 */
    if (str(data.noticeText)) visionText = str(data.noticeText).slice(0, 4000);
    if (str(data.noticeShowTitle) && !titleLooksSameNotice(data.noticeShowTitle, showTitle)) {
      warnings.push(`공지에 다른 작품 이름이 보여요: ${str(data.noticeShowTitle).slice(0, 60)}`);
    }
    const evMerge = mergeEventLists(events, normalizeEvents(data.events, { sourceUrl, baseYear, periodStart, periodEnd }, dedupeStats));
    events = evMerge.list;
    const perfMerge = mergePerformanceLists(performances, normalizePerformances(data.performances, { periodStart, periodEnd, baseYear }, dedupeStats));
    performances = perfMerge.list;
    /* 31차 — 비전이 읽은 배역표 */
    const visionRoles = normalizeRoles(data.roles, data.castRoles, castNames);
    if (visionRoles.roles.length) roleData = mergeRoleData(roleData, visionRoles);
    for (const w of Array.isArray(data.warnings) ? data.warnings.slice(0, 6) : []) {
      const line = str(w);
      if (line) warnings.push(line.slice(0, 200));
    }
  };
  if (visionAvailable && visionImages.length) {
    try {
      /* 55차 보완 — Gemini 가 잠깐 느리거나 붐벼 첫 시도가 끊기면 한 번 더(전체 45초를 넘기지 않게).
         두 번 다 실패하면 예전처럼 경고만 남기고 글자·링크만으로 이어 간다. */
      const visionStarted = Date.now();
      let got = null;
      for (let attempt = 0; attempt < 2 && !got; attempt += 1) {
        try {
          got = await visionExtract(env, {
            showTitle,
            periodStart,
            periodEnd,
            castNames,
            text: rawText,
            images: visionImages,
            mode: visionMode,
          });
        } catch (err) {
          const retryable = /aborted|timeout|429|50\d/i.test(str(err && err.message));
          if (!retryable || attempt === 1 || Date.now() - visionStarted > 60000) throw err;
        }
      }
      absorbVision(got);
      notes.push(`이미지 ${visionImages.length}장을 Gemini(${visionModel})로 읽었어요${visionMode === 'cast-table' ? ' · 회차표 모드' : ''}.`);
    } catch (err) {
      visionError = str(err && err.message) || '알 수 없는 오류';
      warnings.push(`이미지 글자 읽기가 실패했어요(${visionError}). 링크·글자만으로 찾았어요.`);
    }
  } else if (images.length && !visionAvailable) {
    warnings.push('이미지 속 글자는 이 서버에서 읽지 못해요(서버에 GEMINI_API_KEY 가 없어요). 링크 본문 글자만 읽었어요.');
  } else if (images.length && visionImages.length < images.length) {
    warnings.push('이미지 일부는 내려받지 못해 읽지 못했어요.');
  }

  /* ④ 글자 파서 — 비전 결과와 **합친다**. 같은 회차·이벤트는 1건만 남긴다(27차) */
  let deduped = 0;
  const absorbText = (text, why) => {
    const src = str(text);
    if (!src) return 0;
    const parsed = parseTextNotice(src, { periodStart, periodEnd, castNames });
    let added = 0;
    if (parsed.roles && parsed.roles.length) roleData = mergeRoleData(roleData, { roles: parsed.roles, castRoles: parsed.castRoles });
    if (parsed.performances.length) {
      const textPerfs = normalizePerformances(parsed.performances, { periodStart, periodEnd, baseYear }, dedupeStats);
      const m = mergePerformanceLists(performances, textPerfs);
      performances = m.list;
      deduped += m.merged;
      added += m.added;
      if (m.added) notes.push(`${why}로 회차를 더 찾았어요.`);
    }
    if (parsed.events.length) {
      const textEvents = normalizeEvents(parsed.events, { sourceUrl, baseYear, periodStart, periodEnd }, dedupeStats);
      const m = mergeEventLists(events, textEvents);
      events = m.list;
      deduped += m.merged;
      added += m.added;
      if (m.added) notes.push(`${why}로 이벤트를 더 찾았어요.`);
    }
    if (!visionUsed) for (const w of parsed.warnings) warnings.push(w);
    return added;
  };
  if (rawText) absorbText(rawText, '공지 글자');

  /* 58차 — 이미지 판독이 흔들려도 회차를 잃지 않게 두 단계 더 본다.
     ① 비전이 옮겨 둔 **글자**(noticeText)로 글자 파서를 한 번 더 돌린다.
        포스터형 공지는 `진행 공연 12.24(목) 20:00, …` 한 줄로 회차가 다 적혀 있다.
     ② 그래도 비면, 이미지를 **글자만 옮겨 달라**고 한 번 더 요청한다(JSON 이 잘렸거나 빈 경우). */
  if ((!performances.length || !events.length) && visionText) {
    absorbText(visionText, '이미지에서 읽은 글자');
  }
  /* 70차 — 배너 모드로 읽었는데 회차가 하나도 없고 글에 표 단서(캐스팅·날짜+요일 여러 개)가
     보이면 **회차표 모드로 한 번 더** 읽는다(표 사진만 올린 〈두 번째 아이〉 같은 경우). */
  if (visionUsed && visionMode !== 'cast-table' && !performances.length
      && visionAvailable && visionImages.length && !visionError && Date.now() - analyzeStarted < 95000) {
    const tableHint = `${rawText}\n${visionText}`;
    const datedHints = (tableHint.match(/\d{1,2}\s*[./]\s*\d{1,2}\s*\(?[일월화수목금토]/g) || []).length;
    if (TABLE_WORDS.test(tableHint) || datedHints >= 3) {
      try {
        const again = await visionExtract(env, {
          showTitle, periodStart, periodEnd, castNames, text: rawText, images: visionImages, mode: 'cast-table',
        });
        absorbVision(again);
        notes.push('회차표 모드로 한 번 더 읽었어요.');
      } catch (err) {
        warnings.push(`회차표로 다시 읽지 못했어요(${str(err && err.message) || '오류'}).`);
      }
    }
  }
  if (!performances.length && !events.length && visionAvailable && visionImages.length && visionUsed && !visionError && Date.now() - analyzeStarted < 90000) {
    try {
      const tr = await transcribeImages(env, { showTitle, images: visionImages });
      if (str(tr.text)) {
        visionText = str(tr.text).slice(0, 4000);
        visionModel = visionModel || tr.model;
        notes.push(`이미지 글자를 글로 옮겨 다시 읽었어요(${tr.model}).`);
        absorbText(visionText, '이미지 글자');
      }
    } catch (err) {
      warnings.push(`이미지 글자를 글로 옮겨 읽지도 못했어요(${str(err && err.message) || '오류'}).`);
    }
  }

  deduped += dedupeStats.merged;

  const uniqueWarnings = [];
  for (const w of warnings) if (w && !uniqueWarnings.includes(w)) uniqueWarnings.push(w);

  if (!events.length && !performances.length) {
    /* 58차 — 이미지 판독 자체가 실패한 경우와 '공지에 시간표가 없는 경우'를 구분한다 */
    const onlyVisionFailed = !!(visionError && !visionText && !rawText);
    /* 58차 — 무료 Gemini 한도(모델별 하루 20회)가 빠지면 429 가 온다. 이때는
       '공지에 시간표가 없다'고 오해하지 않도록 다른 방법을 분명히 알려 준다. */
    const visionQuota = onlyVisionFailed && /429|quota|exceeded/i.test(visionError || '');
    return json({
      ok: false,
      /* 계정 스캔이었으면 "몇 개를 살폈는데 못 찾았다"까지 알려 준다 */
      error: profileInfo
        ? `X 계정(@${profileInfo.handle})의 최근 글 ${profileInfo.scanned}개 중 ${profileInfo.matched}개를 읽었지만 회차·이벤트를 찾지 못했어요.`
        : (visionQuota
          ? '이미지 글자 판독을 오늘 다 썼어요(무료 판독 한도).'
          : (onlyVisionFailed
            ? `올려 주신 이미지의 글자를 읽지 못했어요(잠시 실패: ${visionError}). 같은 이미지로 한 번 더 시도해 주세요.`
            : '공지에서 회차·이벤트를 찾지 못했어요.')),
      reason: profileInfo ? 'x-profile-nothing' : (visionQuota ? 'quota' : (onlyVisionFailed ? 'vision-failed' : 'nothing')),
      sourceUrl,
      rawText: rawText.slice(0, 4000),
      images,
      visionAvailable,
      visionUsed,
      visionMode,
      visionText,
      notes,
      warnings: uniqueWarnings,
      ...(profileInfo ? { profile: profileInfo } : {}),
      hint: profileInfo
        ? '회차·캐스팅표가 실린 개별 트윗 링크를 넣거나, 공지 캡처를 올려 주세요.'
        : (visionQuota
          ? '공지 글을 붙여넣으면 [📄 이 공지만 읽기]로도 회차·이벤트를 찾아요. ⚙️ 설정의 무료 OCR 키가 있으면 사진도 읽어요. 한도는 매일 다시 채워져요.'
          : (onlyVisionFailed
            ? '잠시 뒤 [🔁 다시 읽기]를 눌러 주세요. 계속 실패하면 이미지를 조금 잘라 올리거나 공지 글을 붙여넣어 주세요.'
            : '공지에 날짜·시간표가 있는지 확인하거나, 캐스팅표 부분만 잘라 올려 주세요.')),
    }, 200, origin, env);
  }

  return json({
    ok: true,
    sourceUrl,
    source,
    author,
    rawText: rawText.slice(0, MAX_TEXT),
    images,
    events,
    performances,
    roles: roleData.roles,
    castRoles: roleData.castRoles,
    deduped,
    visionAvailable,
    visionUsed,
    visionModel,
    /* 70차 — 어떤 판독 모드였는지(표·배너) */
    visionMode,
    /* 58차 — 판독이 실패한 이유를 응답에도 남긴다(문의·디버깅용) */
    ...(visionError ? { visionError } : {}),
    visionText,
    notes,
    warnings: uniqueWarnings,
    ...(profileInfo ? { profile: profileInfo } : {}),
    version: VERSION,
  }, 200, origin, env);
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(origin, env) });
    }
    /* 브라우저가 아닌 곳(주소창에 바로 열기)에서도 결과를 볼 수 있게 안내를 남긴다 */
    if (request.method === 'GET' && (path === '/' || path === '')) {
      return json({
        ok: true,
        name: '연뮤 정산판 중계 서버',
        version: VERSION,
        endpoints: {
          'GET /health': '연결 확인',
          'POST /analyze': '공지 읽기',
          'POST /friends/share': '내 관극 일정 올리기',
          'GET /friends/share/:code': '친구 일정 읽기',
          'DELETE /friends/share': '공유 끄기',
          'POST /friends/rotate': '공유 코드 재발급',
          'POST /contribute-seatmap': '좌석배치도 제보 → GitHub PR',
          'POST /requests/submit': '이벤트 업데이트 요청 접수',
          'POST /requests/candidate': '자동 수집 후보 등록 (수집기·관리자)',
          'GET /requests/list': '요청함 (관리자)',
          'POST /requests/decide': '요청 승인·반려 (관리자)',
          'GET /sight/summary': '시야 후기 좌석별 평균 별점',
          'GET /sight/reviews': '시야 후기 목록 (최근순 10개/쪽 · includePhotos=1 사진 포함)',
          'GET /sight/reviews/:id/photos': '시야 후기 사진 (최대 3장)',
          'POST /sight/reviews': '시야 후기 등록 (사진 최대 3장)',
          'PUT /sight/reviews/:id': '시야 후기 수정 (editKey · photos 교체)',
          'DELETE /sight/reviews/:id': '시야 후기 삭제 (editKey · 사진 함께 삭제)',
        },
        hasVision: !!str(env && env.GEMINI_API_KEY),
        hasFriendsDb: !!(env && env.DB),
        hasRequestsDb: !!(env && env.REQ_DB),
        hasSightDb: await sightDbReady(env),
        hasSightPhotos: await sightPhotosReady(env),
        hasGithub: !!str(env && env.GITHUB_TOKEN),
      }, 200, origin, env);
    }
    if (request.method === 'GET' && path === '/health') return handleHealth(request, env);
    if (request.method === 'POST' && path === '/contribute-seatmap') {
      if (origin && !corsHeaders(origin, env)['Access-Control-Allow-Origin']) {
        return json({ ok: false, error: '허용되지 않은 주소에서 온 요청이에요.' }, 403, origin, env);
      }
      try {
        return await handleContributeSeatmap(request, env);
      } catch (err) {
        return json({ ok: false, error: str(err && err.message) || '서버에서 처리하지 못했어요.' }, 500, origin, env);
      }
    }
    /* 56차 — 친구 관극 일정 공유 (D1). CORS 허용 주소만 받는다. */
    if (path.startsWith('/friends/')) {
      if (!originAllowed(origin, env)) {
        return json({ ok: false, error: '허용되지 않은 주소에서 온 요청이에요.' }, 403, origin, env);
      }
      try {
        if (request.method === 'POST' && path === '/friends/share') return await handleFriendSharePost(request, env, origin);
        if (request.method === 'DELETE' && path === '/friends/share') return await handleFriendShareDelete(request, env, origin);
        if (request.method === 'POST' && path === '/friends/rotate') return await handleFriendRotate(request, env, origin);
        const hit = /^\/friends\/share\/([^/]+)$/.exec(path);
        if (request.method === 'GET' && hit) return await handleFriendShareGet(request, env, origin, decodeURIComponent(hit[1]));
        return json({ ok: false, error: '없는 주소예요.' }, 404, origin, env);
      } catch (err) {
        return json({ ok: false, error: str(err && err.message) || '서버에서 처리하지 못했어요.' }, 500, origin, env);
      }
    }
    /* v3 · 10차 — 시야 후기 공유 게시판 (D1 `REQ_DB` · `sight_reviews` · v3 · 38차 사진 `sight_review_photos`). CORS 허용 주소만 받는다. */
    if (path === '/sight' || path.startsWith('/sight/')) {
      if (!originAllowed(origin, env)) {
        return json({ ok: false, error: '허용되지 않은 주소에서 온 요청이에요.' }, 403, origin, env);
      }
      try {
        if (request.method === 'GET' && path === '/sight/summary') return await handleSightSummary(request, env, origin, url);
        if (request.method === 'GET' && path === '/sight/reviews') return await handleSightReviewsList(request, env, origin, url);
        const photoHit = /^\/sight\/reviews\/([^/]+)\/photos$/.exec(path);
        if (photoHit && request.method === 'GET') return await handleSightReviewPhotos(request, env, origin, decodeURIComponent(photoHit[1]));
        if (request.method === 'POST' && path === '/sight/reviews') return await handleSightReviewCreate(request, env, origin);
        const hit = /^\/sight\/reviews\/([^/]+)$/.exec(path);
        if (hit && request.method === 'PUT') return await handleSightReviewUpdate(request, env, origin, decodeURIComponent(hit[1]));
        if (hit && request.method === 'DELETE') return await handleSightReviewDelete(request, env, origin, decodeURIComponent(hit[1]));
        return json({ ok: false, error: '없는 주소예요.' }, 404, origin, env);
      } catch (err) {
        console.error('[sight]', str(err && err.message));
        return json({ ok: false, error: str(err && err.message) || '서버에서 처리하지 못했어요.' }, 500, origin, env);
      }
    }
    /* 65차 — 이벤트 업데이트 요청 (D1 `REQ_DB`). 관리자 경로는 X-Admin-Key 로 가린다. */
    if (path === '/requests' || path.startsWith('/requests/')) {
      if (!originAllowed(origin, env)) {
        return json({ ok: false, error: '허용되지 않은 주소에서 온 요청이에요.' }, 403, origin, env);
      }
      try {
        if (request.method === 'POST' && path === '/requests/submit') return await handleRequestsSubmit(request, env, origin);
        if (request.method === 'POST' && path === '/requests/candidate') return await handleRequestCandidate(request, env, origin);
        if (request.method === 'GET' && path === '/requests/list') return await handleRequestsList(request, env, origin, url);
        if (request.method === 'GET' && path === '/requests/item') return await handleRequestsItem(request, env, origin, url);
        if (request.method === 'GET' && path === '/requests/export') return await handleRequestsExport(request, env, origin, url);
        if (request.method === 'POST' && path === '/requests/decide') return await handleRequestsDecide(request, env, origin);
        if (request.method === 'DELETE' && path === '/requests/item') return await handleRequestsDelete(request, env, origin, url);
        return json({ ok: false, error: '없는 주소예요.' }, 404, origin, env);
      } catch (err) {
        console.error('[requests]', str(err && err.message));
        return json({ ok: false, error: str(err && err.message) || '서버에서 처리하지 못했어요.' }, 500, origin, env);
      }
    }
    /* 68차 — 관리자 모드 편집 내용을 공용 DB 패치로 커밋 (관리자 전용) */
    if (path === '/admin/catalog-patch') {
      if (!originAllowed(origin, env)) {
        return json({ ok: false, code: 'forbidden', message: '허용되지 않은 주소에서 온 요청이에요.' }, 403, origin, env);
      }
      if (request.method !== 'POST') {
        return json({ ok: false, code: 'invalid', message: 'POST 로 보내 주세요.' }, 405, origin, env);
      }
      try {
        return await handleAdminCatalogPatch(request, env, origin);
      } catch (err) {
        console.error('[admin/catalog-patch]', str(err && err.message));
        return json({ ok: false, code: 'server', message: str(err && err.message) || '서버에서 처리하지 못했어요.' }, 500, origin, env);
      }
    }
    if (request.method === 'POST' && path === '/analyze') {
      if (origin && !corsHeaders(origin, env)['Access-Control-Allow-Origin']) {
        return json({ ok: false, error: '허용되지 않은 주소에서 온 요청이에요.' }, 403, origin, env);
      }
      try {
        return await handleAnalyze(request, env);
      } catch (err) {
        return json({ ok: false, error: str(err && err.message) || '서버에서 처리하지 못했어요.' }, 500, origin, env);
      }
    }
    return json({ ok: false, error: '없는 주소예요.' }, 404, origin, env);
  },
};

/* 70차 — 단위 시험(test/notice-parse-unit.html)이 쓰는 내부 함수.
   앱 동작에는 쓰지 않는다. */
export const __test = {
  parseTextNotice,
  dateHits,
  pickDateYear,
  isTicketNoticeLine,
  pickVisionMode,
  visionPromptTable,
  reqCandidateSummary,
  reqCandidatePayload,
  normalizeEvents,
  normalizePerformances,
};
