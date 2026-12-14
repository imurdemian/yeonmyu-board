/* =========================================================================
   연뮤 정산판 v2 — 공용 극장 좌석배치도 카탈로그 (1단계 자동 등록)
   -------------------------------------------------------------------------
   `catalog/venues.json` 은 **공연장(극장)의 좌석배치도**만 담는 공용 파일이다.
   작품마다 좌석도를 따로 적어 두지 않아도, 작품의 `venue`(공연장 이름)를
   정규화해 맞추면 그 극장의 좌석배치도가 자동으로 붙는다.

     · 좌석 수·구역·열 나눔은 공식 좌석배치도를 그대로 옮긴 값만 넣는다
       (임의로 만들지 않는다 — `scripts/build-venues.mjs` 가 `js/seatmap.js` 의
       검증된 배치도에서 그대로 뽑아 쓴다).
     · 개인 예매·좌석·금액 정보는 이 파일에 절대 들어가지 않는다.

   이 모듈은 **순수 함수**만 둔다 (그리기는 app.js·seatmap.js 가 한다).
   ========================================================================= */

export const VENUES_PATH = './catalog/venues.json';
export const VENUES_SCHEMA = 1;

/* ── 공연장 이름 정규화 ───────────────────────────────────────────────
   KOPIS 는 같은 극장을 `충무아트센터 (중극장 블랙)`,
   `NOL 서경스퀘어(구. 서경대학교 공연예술센터) (스콘1관)` 처럼 괄호·띄어쓰기를
   달리 적는다. 비교할 때만 괄호·문장부호·띄어쓰기·대소문자를 걷어 낸다. */
export function normalizeVenueName(text) {
  return String(text == null ? '' : text)
    .normalize('NFKC')
    .replace(/[〈〉《》\[\]『』()（）{}]/g, ' ')
    .replace(/[·ㆍ.,!?~\-–—:;"'“”‘’_/\\]/g, ' ')
    .replace(/\s+/g, '')
    .toLowerCase();
}

/* 이름에 붙은 홀 표시(`1관`·`2관`·`스콘1관`) — 다른 홀 좌석도를 붙이지 않게 쓴다 */
function hallToken(norm) {
  const m = String(norm || '').match(/(\d{1,2})\s*관/);
  return m ? `${m[1]}관` : '';
}

const asArray = (v) => (Array.isArray(v) ? v : []);

function bad(message) {
  const err = new Error(message);
  err.code = 'venues_invalid';
  throw err;
}

const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));

/* ── 검증 ─────────────────────────────────────────────────────────────
   형식이 어긋나면 Error(code='venues_invalid'). 앱은 이 오류를 받으면
   `js/seatmap.js` 의 내장 배치도로 그대로 동작한다(화면이 비지 않는다). */
export function validateVenues(data) {
  if (!data || typeof data !== 'object') bad('극장 좌석배치도 파일을 읽을 수 없습니다.');
  if (data.kind && data.kind !== 'venue-catalog') bad('극장 좌석배치도 파일이 아닙니다.');
  if (Number(data.schemaVersion || 0) > VENUES_SCHEMA) {
    bad('더 새로운 형식의 극장 좌석배치도 파일입니다. 앱을 새로 고쳐 주세요.');
  }
  const venues = asArray(data.venues);
  if (!venues.length) bad('극장 좌석배치도가 비어 있습니다.');
  const ids = new Set();
  venues.forEach((v, i) => {
    if (!v || typeof v !== 'object') bad(`${i + 1}번째 극장 정보가 비어 있습니다.`);
    if (!v.id) bad(`${i + 1}번째 극장에 id 가 없습니다.`);
    if (ids.has(v.id)) bad(`${v.id}: 극장 id 가 중복됩니다.`);
    ids.add(v.id);
    if (!v.name) bad(`${v.id}: 극장 이름이 없습니다.`);
    if (!asArray(v.floors).length) bad(`${v.id}: 좌석배치도(floors)가 없습니다.`);
    if (v.keyFmt && typeof v.keyFmt !== 'string') bad(`${v.id}: keyFmt 형식이 올바르지 않습니다.`);
    for (const floor of asArray(v.floors)) {
      if (!floor || !floor.label) bad(`${v.id}: 층 이름이 없습니다.`);
      for (const row of asArray(floor.rows)) {
        if (!row || typeof row !== 'object') bad(`${v.id}/${floor.label}: 열 정보가 올바르지 않습니다.`);
        if (row.gapRow) continue;
        if (!asArray(row.cells).length) bad(`${v.id}/${floor.label}/${row.label}: 좌석 칸이 없습니다.`);
        for (const cell of asArray(row.cells)) {
          if (!cell || typeof cell !== 'object') bad(`${v.id}/${row.label}: 좌석 칸이 올바르지 않습니다.`);
          if (cell.gap != null) continue;
          if (!(Number(cell.num) > 0)) bad(`${v.id}/${row.label}: 좌석 번호가 올바르지 않습니다.`);
        }
      }
    }
    if (v.matchRule && typeof v.matchRule === 'object') {
      for (const key of ['include', 'includeAny', 'exclude']) {
        if (v.matchRule[key] != null && !Array.isArray(v.matchRule[key])) bad(`${v.id}: matchRule.${key} 는 배열이어야 합니다.`);
      }
    }
  });
  return true;
}

/* ── id 로 찾기 ───────────────────────────────────────────────────── */
export function venueById(venues, id) {
  const want = String(id || '').trim();
  if (!want) return null;
  for (const v of asArray(venues)) if (v && v.id === want) return v;
  return null;
}

/* ── 공연장 이름 → 극장 정보 (정규화 매칭) ────────────────────────────
   1) 이름·별칭이 완전히 같으면 그 극장 (후보가 둘이면 붙이지 않는다)
   2) matchRule: include(모두) · includeAny(하나 이상) · exclude(하나도 없어야) · hall
      — `예스24아트원 (1관)` 은 `예스24 스테이지 1관` 이 아니다(include 로 갈린다).
      — `스콘2관` 은 `스콘 1관` 좌석도를 쓰면 안 된다(hall 로 갈린다).
   3) 후보가 정확히 하나일 때만 붙인다 (애매하면 붙이지 않는다). */
export function matchVenue(venues, name) {
  const norm = normalizeVenueName(name);
  if (!norm) return null;
  const list = asArray(venues).filter((v) => v && v.id);

  const exact = [];
  for (const v of list) {
    const names = [v.name, ...asArray(v.aliases)].map(normalizeVenueName).filter(Boolean);
    if (names.includes(norm)) exact.push(v);
  }
  if (exact.length === 1) return exact[0];
  if (exact.length > 1) return null;

  const hall = hallToken(norm);
  const hits = [];
  for (const v of list) {
    const rule = v.matchRule;
    if (!rule || typeof rule !== 'object') continue;
    const include = asArray(rule.include).map(normalizeVenueName).filter(Boolean);
    const includeAny = asArray(rule.includeAny).map(normalizeVenueName).filter(Boolean);
    const exclude = asArray(rule.exclude).map(normalizeVenueName).filter(Boolean);
    if (!include.length && !includeAny.length) continue;
    if (include.some((token) => !norm.includes(token))) continue;
    if (includeAny.length && !includeAny.some((token) => norm.includes(token))) continue;
    if (exclude.some((token) => norm.includes(token))) continue;
    if (rule.hall && hall !== String(rule.hall).replace(/\s+/g, '')) continue;
    hits.push(v);
  }
  return hits.length === 1 ? hits[0] : null;
}

/* ── 작품 목록에 venueId 붙이기 (비어 있는 칸만) ──────────────────────
   사용자가 직접 넣은 값·이미 붙은 값은 건드리지 않는다. */
export function linkShowVenues(shows, venues) {
  let linked = 0;
  for (const show of asArray(shows)) {
    if (!show || typeof show !== 'object') continue;
    if (show.venueId && venueById(venues, show.venueId)) continue;
    const hit = matchVenue(venues, show.venue);
    if (!hit) continue;
    if (show.venueId !== hit.id) {
      show.venueId = hit.id;
      linked += 1;
    }
  }
  return linked;
}

/* ── 네트워크 ───────────────────────────────────────────────────────
   `bust` 면 서비스워커·HTTP 캐시를 우회한다 (`_=` 쿼리 + cache:'no-store'). */
export async function fetchVenues({ url = VENUES_PATH, timeoutMs = 12000, bust = false } = {}) {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  const target = bust ? `${url}${url.includes('?') ? '&' : '?'}_=${Date.now()}` : url;
  try {
    const res = await fetch(target, { cache: bust ? 'no-store' : 'no-cache', signal: ctrl ? ctrl.signal : undefined });
    if (!res.ok) throw new Error(`극장 좌석배치도를 받지 못했습니다 (HTTP ${res.status})`);
    const data = await res.json();
    validateVenues(data);
    return data;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/* 이 파일이 언제 만들어졌는지 — 화면 표시용 */
export function venuesStamp(data) {
  const stamp = data && data.generatedAt ? String(data.generatedAt) : '';
  return isDate(stamp.slice(0, 10)) ? stamp : '';
}
