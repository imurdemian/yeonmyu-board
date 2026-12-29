/* =========================================================================
   연뮤 정산판 v2 · 공용 카탈로그 (3단계)
   -------------------------------------------------------------------------
   `catalog/shows.json` 은 작품의 **공식 공연 정보**만 담는다.
   (제목·공연장·기간·러닝타임·포스터·공식 링크·출연진·회차 캐스팅·공식 이벤트)
   개인 예매·좌석·금액·후기 같은 기록은 절대 이 파일로 나가지 않는다.

   이 모듈은 순수 함수만 둔다 — 저장(IndexedDB)은 app.js 가 한다.
   ========================================================================= */

export const CATALOG_PATH = './catalog/shows.json';
export const CATALOG_SCHEMA = 2;

/* ── 문자열 정규화 ─────────────────────────────────────────────────── */
/* 같은 제목을 수천 번 다시 정규화하므로 결과를 기억해 둔다 (작품 2천 편이 넘어도
   검색·병합이 버벅이지 않게). 제목은 몇 천 개뿐이라 캐시가 작다. */
const normCache = new Map();
const bareCache = new Map();

function memo(cache, raw, make) {
  const hit = cache.get(raw);
  if (hit !== undefined) return hit;
  const out = make();
  if (cache.size > 20000) cache.clear();
  cache.set(raw, out);
  return out;
}

export function normalizeTitle(text) {
  const raw = String(text == null ? '' : text);
  return memo(normCache, raw, () => raw
    .replace(/[〈〉《》\[\]『』()（）]/g, ' ')
    .replace(/[·ㆍ.,!?~\-–—:;"'“”‘’]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase());
}

/* 내역서·사용자 입력에는 `뮤지컬 〈브로큰 넘버스〉`, `연극 브로큰 넘버스` 처럼
   장르 말머리가 붙는 일이 많다. 공용 DB 제목에는 없으니 비교할 때만 떼어 낸다. */
const GENRE_PREFIX = /^(?:뮤지컬|연극)\s+/;
export function stripGenrePrefix(text) {
  return String(text == null ? '' : text).replace(GENRE_PREFIX, '');
}

/* 띄어쓰기만 다른 제목(`브로큰넘버스` ↔ `브로큰 넘버스`)까지 같은 작품으로 본다.
   괄호 표시(`(시즌2)`·`(1관)`·`(콘서트)`)는 bareTitle 이 떼지 않으므로 그대로 구분된다. */
export function looseTitle(text) {
  return normalizeTitle(stripGenrePrefix(text)).replace(/\s+/g, '');
}

/* ── 괄호 부제만 다른 제목 맞추기 ─────────────────────────────────────
   내역서로 먼저 등록한 `브로큰 넘버스` 와 공용 카탈로그의
   `브로큰 넘버스 (BROKEN NUMBERS)` 는 같은 작품이다. 다만 괄호 안이
   공연을 가르는 표시(`(1관)`·`(1월)`·`(시즌2)`·`(청소년)`)면 다른 회차일 수
   있으므로 그런 괄호는 떼지 않는다. */
const PAREN_GROUP = /[(（\[{【][^)）\]}】]*[)）\]}】]/g;
const PAREN_MARKER = /(?:^|\s)\d+\s*(?:부|막|차|회|관|홀|월|년|분기)|시즌|season|part\b|버전|version|청소년|어린이|가족|키즈|kids|콘서트|concert|앙코르|encore|재연|라이브|live|캐스트|cast|팀\b|team|극장|hall/i;

function stripSubtitleParens(text) {
  let stripped = false;
  const out = String(text == null ? '' : text).replace(PAREN_GROUP, (group) => {
    if (PAREN_MARKER.test(group.slice(1, -1))) return group;
    stripped = true;
    return ' ';
  });
  return { text: out, stripped };
}

/** 괄호 부제를 뺀 제목(정규화). 뗄 부제가 없으면 '' — 같은 작품인지 볼 때만 쓴다. */
export function bareTitle(text) {
  const raw = String(text == null ? '' : text);
  return memo(bareCache, raw, () => {
    const { text: out, stripped } = stripSubtitleParens(raw);
    return stripped ? normalizeTitle(out) : '';
  });
}

const isEmpty = (v) => v == null || v === '' || (Array.isArray(v) && v.length === 0);

function uniq(list) {
  const out = [];
  for (const v of list || []) if (v != null && v !== '' && !out.includes(v)) out.push(v);
  return out;
}

/* ── 검증 ─────────────────────────────────────────────────────────── */
function bad(message) {
  const err = new Error(message);
  err.code = 'catalog_invalid';
  throw err;
}

function asArray(v) {
  return Array.isArray(v) ? v : [];
}

/** 카탈로그 파일 전체 검증. 형식이 어긋나면 Error(code='catalog_invalid'). */
export function validateCatalog(data) {
  if (!data || typeof data !== 'object') bad('카탈로그 파일을 읽을 수 없습니다.');
  if (data.kind && data.kind !== 'show-catalog') bad('공연 카탈로그 파일이 아닙니다.');
  if (Number(data.schemaVersion || 0) > CATALOG_SCHEMA) {
    bad('더 새로운 형식의 카탈로그입니다. 앱을 새로 고쳐 주세요.');
  }
  const shows = asArray(data.shows);
  if (!shows.length) bad('카탈로그에 작품이 없습니다.');
  shows.forEach((s, i) => {
    if (!s || typeof s !== 'object') bad(`${i + 1}번째 작품 정보가 비어 있습니다.`);
    if (!s.slug) bad(`${i + 1}번째 작품에 slug 가 없습니다.`);
    if (!s.title) bad(`${s.slug}: 작품명이 없습니다.`);
    if (s.performances != null && !Array.isArray(s.performances)) bad(`${s.slug}: performances 형식이 올바르지 않습니다.`);
    if (s.events != null && !Array.isArray(s.events)) bad(`${s.slug}: events 형식이 올바르지 않습니다.`);
    for (const p of asArray(s.performances)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(p.date || ''))) bad(`${s.slug}: 회차 날짜가 올바르지 않습니다(${p.date}).`);
      if (!/^\d{2}:\d{2}$/.test(String(p.time || ''))) bad(`${s.slug}: 회차 시간이 올바르지 않습니다(${p.time}).`);
    }
    for (const e of asArray(s.events)) {
      if (!e.title) bad(`${s.slug}: 이벤트 제목이 없습니다.`);
      const dates = asArray(e.dates);
      if (dates.some((d) => !/^\d{4}-\d{2}-\d{2}$/.test(String(d)))) bad(`${s.slug}/${e.title}: 이벤트 날짜가 올바르지 않습니다.`);
    }
    for (const link of asArray(s.officialLinks)) {
      if (!/^https?:\/\//i.test(String(link.url || ''))) bad(`${s.slug}: 공식 링크 주소가 올바르지 않습니다.`);
    }
    if (s.castRoles != null && (typeof s.castRoles !== 'object' || Array.isArray(s.castRoles))) {
      bad(`${s.slug}: castRoles 형식이 올바르지 않습니다.`);
    }
    if (s.actorBirthYear != null && (typeof s.actorBirthYear !== 'object' || Array.isArray(s.actorBirthYear))) {
      bad(`${s.slug}: actorBirthYear 형식이 올바르지 않습니다.`);
    }
    if (s.actorPhotos != null && (typeof s.actorPhotos !== 'object' || Array.isArray(s.actorPhotos))) {
      bad(`${s.slug}: actorPhotos 형식이 올바르지 않습니다.`);
    }
    if (s.venueId != null && typeof s.venueId !== 'string') {
      bad(`${s.slug}: venueId 형식이 올바르지 않습니다.`);
    }
    if (s.seatMapImages != null && !Array.isArray(s.seatMapImages)) {
      bad(`${s.slug}: seatMapImages 형식이 올바르지 않습니다.`);
    }
    for (const m of asArray(s.seatMapImages)) {
      /* v4 · 3차 — 저장소 이미지(src) 대신 개인 팩 키(packKey)와 원문 링크(sourceUrl)를 쓴다 */
      if (!m || (!m.packKey && !m.src)) bad(`${s.slug}: 좌석배치도 packKey 가 없습니다.`);
      if (m && !m.sourceUrl) bad(`${s.slug}: 좌석배치도 원문 링크(sourceUrl)가 없습니다.`);
    }
    /* v3 · 9차 — 프로그램 목차 이미지(programImages) */
    if (s.programImages != null && !Array.isArray(s.programImages)) {
      bad(`${s.slug}: programImages 형식이 올바르지 않습니다.`);
    }
    for (const m of asArray(s.programImages)) {
      if (!m || (!m.packKey && !m.src)) bad(`${s.slug}: 프로그램 목차 packKey 가 없습니다.`);
    }
  });
  return true;
}

/* ── 카탈로그 항목 → 저장소 show ──────────────────────────────────── */
export function catalogToShow(entry, now = new Date().toISOString()) {
  const performances = asArray(entry.performances)
    .map((p) => ({ date: p.date, time: p.time, cast: asArray(p.cast).slice(), ...(p.badge ? { badge: p.badge } : {}), ...(p.note ? { note: p.note } : {}) }))
    .sort(cmpPerf);
  const events = asArray(entry.events).map((e) => catalogEvent(e));
  return {
    id: `show_cat_${entry.slug}`,
    catalogSlug: entry.slug,
    catalogUpdatedAt: entry.updatedAt || '',
    /* v4 · 10차 — 시야 후기 정규 ID 매칭용 KOPIS 공연 ID(로컬 작품의 kopisId 와 잇는다) */
    kopisId: String(entry.kopisId || ''),
    origin: 'catalog',
    title: entry.title,
    subtitle: entry.subtitle || '',
    shortTitle: entry.shortTitle || '',
    aliases: uniq(asArray(entry.aliases)),
    venue: entry.venue || '',
    /* 공용 극장 좌석배치도(catalog/venues.json)의 id — 작품에 좌석도가 없을 때 쓴다 */
    venueId: typeof entry.venueId === 'string' ? entry.venueId : '',
    periodStart: entry.periodStart || '',
    periodEnd: entry.periodEnd || '',
    runtimeMin: Number.isFinite(Number(entry.runtimeMin)) && Number(entry.runtimeMin) > 0 ? Number(entry.runtimeMin) : null,
    runtimeText: entry.runtimeText || '',
    poster: null,
    posterUrl: entry.posterUrl || '',
    /* v4 · 4차 — 원격 포스터 URL 이 없는 기본 포스터 3편은 개인 팩 키(posterKey)로 그림을 복원한다 */
    posterKey: String(entry.posterKey || ''),
    officialLinks: asArray(entry.officialLinks).filter((l) => l && l.url).map((l) => ({ label: l.label || l.url, url: l.url, kind: l.kind || 'link' })),
    roles: asArray(entry.roles).slice(),
    cast: asArray(entry.cast).slice(),
    castRoles: castRolesOf(entry),
    actorBirthYear: birthMapOf(entry),
    castGenders: genderMapOf(entry),
    actorPhotos: photoMapOf(entry),
    castNote: entry.castNote || '',
    season: String(entry.season || ''),
    schedule: entry.schedule && typeof entry.schedule === 'object' ? { ...entry.schedule } : null,
    performances,
    events,
    seatMapImages: seatMapImagesOf(entry),
    programImages: programImagesOf(entry),
    createdAt: now,
    updatedAt: now,
  };
}

function catalogEvent(e) {
  const dates = uniq(asArray(e.dates)).map(String).sort();
  /* 41차 — 특정 회차(납공·밤공)에만 걸리는 이벤트는 `times`(정확한 시각)·
     `session`('matinee'·'evening')을 함께 저장한다. 있는 항목만 넣는다. */
  const times = asArray(e.times).map((t) => String(t || '').trim()).filter((t) => /^\d{2}:\d{2}$/.test(t));
  const session = String(e.session || '').toLowerCase();
  const startTime = /^\d{2}:\d{2}$/.test(String(e.startTime || '')) ? String(e.startTime) : '';
  const endTime = /^\d{2}:\d{2}$/.test(String(e.endTime || '')) ? String(e.endTime) : '';
  return {
    id: e.id || `ev_${(dates[0] || '')}_${normalizeTitle(e.title).replace(/\s/g, '-').slice(0, 24)}`,
    title: e.title,
    place: e.place || '',
    timeText: e.timeText || '',
    desc: e.desc || '',
    url: e.url || '',
    /* v3 · 46차 — 티켓팅 스케줄러용 링크: 오픈 공지와 별도인 캐스팅·티켓팅 스케줄 공지 */
    ...(/^https?:\/\//i.test(String(e.openUrl || '')) ? { openUrl: String(e.openUrl).trim() } : {}),
    ...(/^https?:\/\//i.test(String(e.scheduleUrl || '')) ? { scheduleUrl: String(e.scheduleUrl).trim() } : {}),
    dates,
    dateStart: e.dateStart || dates[0] || '',
    dateEnd: e.dateEnd || dates[dates.length - 1] || '',
    ...(times.length ? { times } : {}),
    ...(session === 'matinee' || session === 'evening' ? { session } : {}),
    ...(startTime ? { startTime } : {}),
    ...(endTime ? { endTime } : {}),
    /* 183차 — 공용 DB 이벤트의 수령형 분류 필드(claimable: true|false)를 그대로 보존한다 */
    ...(typeof e.claimable === 'boolean' ? { claimable: e.claimable } : {}),
    source: 'catalog',
  };
}

/* 공식 좌석배치도 — 예매처·등급별로 여러 장을 담는다.
   v4 · 3차 — 저장소 이미지(catalog/seatmaps/)를 없앴다. `packKey` 는 개인 이미지 팩
   (v4 · 4차 IndexedDB) 안의 상대경로 키이고, `sourceUrl` 은 그 배치도를 올린 공식
   게시물·예매처 주소다. 개인 팩에서 읽어 오면 런타임에 `src` 가 붙는다. 없는 작품은 빈 배열. */
function seatMapImagesOf(entry) {
  return asArray(entry && entry.seatMapImages)
    .filter((m) => m && (m.packKey || m.src))
    .map((m, i) => ({
      id: String(m.id || `seatmap-${i + 1}`),
      label: String(m.label || '좌석배치도'),
      kind: String(m.kind || 'grade'),
      vendor: String(m.vendor || ''),
      grades: String(m.grades || ''),
      packKey: String(m.packKey || ''),
      ...(m.src ? { src: String(m.src) } : {}),
      sourceUrl: String(m.sourceUrl || ''),
      sourceLabel: String(m.sourceLabel || ''),
      note: String(m.note || ''),
    }));
}

/* v3 · 9차 — 프로그램 목차 — 공식 X·공지에 올라온 1부·2부 목차.
   v4 · 3차 — 저장소 이미지(catalog/programs/)를 없앴다. `packKey`(개인 팩 키)와
   `sourceUrl`(원문 게시물)만 둔다. 없는 작품은 빈 배열. */
function programImagesOf(entry) {
  return asArray(entry && entry.programImages)
    .filter((m) => m && (m.packKey || m.src))
    .map((m, i) => ({
      id: String(m.id || `program-${i + 1}`),
      label: String(m.label || '프로그램 목차'),
      packKey: String(m.packKey || ''),
      ...(m.src ? { src: String(m.src) } : {}),
      sourceUrl: String(m.sourceUrl || ''),
      sourceLabel: String(m.sourceLabel || ''),
      note: String(m.note || ''),
    }));
}

function cmpPerf(a, b) {
  return `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`);
}

/* 기록의 이름·배역 정보 — `castRoles`(배역→배우)와 `actorBirthYear`(배우→출생연도) */
function castRolesOf(entry) {
  const out = {};
  const raw = entry && entry.castRoles;
  if (!raw || typeof raw !== 'object') return out;
  for (const [role, actors] of Object.entries(raw)) {
    const key = String(role || '').trim();
    if (!key) continue;
    const list = uniq(asArray(actors).map((n) => String(n || '').trim()).filter(Boolean));
    if (list.length) out[key] = list;
  }
  return out;
}

/* 41차 — 배우 성별 `castGenders` (배우 → 'M'·'F'). 같은 배역에 남·여가 섞인
   작품(젠더프리 캐스팅)에서 성별로 나눠 보여 주기 위한 값이다. 확인된 배우만 넣는다. */
function genderMapOf(entry) {
  const out = {};
  const raw = entry && entry.castGenders;
  if (!raw || typeof raw !== 'object') return out;
  for (const [name, value] of Object.entries(raw)) {
    const key = String(name || '').trim();
    const g = String(value || '').trim().toUpperCase();
    if (key && (g === 'M' || g === 'F')) out[key] = g;
  }
  return out;
}

function birthMapOf(entry) {
  const out = {};
  const raw = entry && entry.actorBirthYear;
  if (!raw || typeof raw !== 'object') return out;
  for (const [name, year] of Object.entries(raw)) {
    const key = String(name || '').trim();
    const value = Number(year);
    if (key && Number.isFinite(value) && value > 1900 && value < 2030) out[key] = value;
  }
  return out;
}

/* 31차 — 배우 프로필 사진 `actorPhotos` (배우 → 경량 썸네일 주소).
   v4 · 4차 — 저장소 이미지를 없앴다. 값은 개인 이미지 팩 키(`assets/actors/…` packKey)
   또는 https 주소만 받는다. 옛 로컬 경로(`./assets/actors/…`)는 앞의 `./` 를 떼어
   packKey 로 바꿔 들인다. */
function photoMapOf(entry) {
  const out = {};
  const raw = entry && entry.actorPhotos;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [name, url] of Object.entries(raw)) {
    const key = String(name || '').trim();
    let value = String(url || '').trim();
    if (!key || !value) continue;
    if (/^https?:\/\//i.test(value)) { out[key] = value; continue; }
    if (value.startsWith('./')) value = value.slice(2);
    else if (value.startsWith('/')) value = value.slice(1);
    if (/^(assets|catalog)\//.test(value)) out[key] = value;
  }
  return out;
}

/* 배우 사진 붙이기 — 이미 있는 사진은 그대로 두고 빈 배우만큼만 더한다 */
function mergePhotoMaps(cur, incoming) {
  const base = cur && typeof cur === 'object' && !Array.isArray(cur) ? { ...cur } : {};
  const add = incoming && typeof incoming === 'object' && !Array.isArray(incoming) ? incoming : {};
  let changed = false;
  for (const [name, url] of Object.entries(add)) {
    if (!base[name] && url) { base[name] = url; changed = true; }
  }
  return { map: base, changed };
}

/* 161차 — 배우 사진표 두 개가 키·값 모두 같은지(순서 무관).
   동기화로 교체할 때 실제로 달라졌을 때만 `changed` 를 세우려고 쓴다. */
function samePhotoMap(a, b) {
  const left = a && typeof a === 'object' && !Array.isArray(a) ? a : {};
  const right = b && typeof b === 'object' && !Array.isArray(b) ? b : {};
  const keys = Object.keys(left);
  if (keys.length !== Object.keys(right).length) return false;
  return keys.every((k) => Object.prototype.hasOwnProperty.call(right, k) && left[k] === right[k]);
}

/* ── 기존 show + 카탈로그 항목 병합 ────────────────────────────────
   사용자가 직접 고치거나 넣은 값은 절대 덮어쓰지 않는다.
   비어 있는 칸만 카탈로그 값으로 채우고, 회차·이벤트는 더하기만 한다.
   140차 — `🔄 최신 정보 동기화`(additive: false, 기본)는 공용 DB(entry) 기준으로
   회차·이벤트를 **통째로 맞춘다**. 과거 수동 등록·수정(`source: 'user'`·`edited`)으로
   기기에만 남은 회차·이벤트는 공용 DB에 없으면 지운다.
   `additive: true` 는 공유 링크로 받은 정보를 기존 작품에 합칠 때만 쓴다(더하기만). */
export function mergeShow(existing, entry, { additive = false } = {}) {
  const now = new Date().toISOString();
  if (!existing) return { show: catalogToShow(entry, now), changed: true };
  const show = { ...existing };
  let changed = false;
  const fill = (key, value) => {
    if (isEmpty(show[key]) && !isEmpty(value)) { show[key] = value; changed = true; }
  };

  fill('title', entry.title);
  fill('subtitle', entry.subtitle || '');
  fill('shortTitle', entry.shortTitle || '');
  fill('venue', entry.venue || '');
  fill('venueId', typeof entry.venueId === 'string' ? entry.venueId : '');
  fill('periodStart', entry.periodStart || '');
  fill('periodEnd', entry.periodEnd || '');
  fill('runtimeText', entry.runtimeText || '');
  fill('runtimeMin', entry.runtimeMin ? Number(entry.runtimeMin) : null);
  /* v4 · 10차 — 카탈로그 작품에 KOPIS 공연 ID 를 남긴다(시야 후기 정규 ID 매칭 · 기존 저장본에도 채움) */
  fill('kopisId', String(entry.kopisId || ''));

  /* 포스터 — 사용자가 올린 이미지(Blob)가 있으면 그대로 둔다.
     v4 · 3차 — 저장소 catalog/posters/ 로컬 이미지를 없앴다. 기기에 남아 있던
     `./catalog/posters/…` 경로는 원격 URL(entry.posterUrl)로 바꾸거나 비운다. */
  if (!show.poster) {
    const staleLocalPoster = /^\.\/catalog\/posters\//.test(String(show.posterUrl || ''));
    if (entry.posterUrl && (staleLocalPoster || !show.posterUrl)) { show.posterUrl = entry.posterUrl; changed = true; }
    else if (staleLocalPoster) { show.posterUrl = ''; changed = true; }
    /* v4 · 4차 — 기본 포스터 3편의 개인 팩 키 */
    const incomingPosterKey = String(entry.posterKey || '');
    if (incomingPosterKey && show.posterKey !== incomingPosterKey) { show.posterKey = incomingPosterKey; changed = true; }
    else if (!incomingPosterKey && show.posterKey) { show.posterKey = ''; changed = true; }
  }

  const aliases = uniq([...asArray(show.aliases), ...asArray(entry.aliases)]);
  if (aliases.length !== asArray(show.aliases).length) { show.aliases = aliases; changed = true; }

  const links = asArray(show.officialLinks);
  if (!links.length && asArray(entry.officialLinks).length) {
    show.officialLinks = asArray(entry.officialLinks).filter((l) => l && l.url)
      .map((l) => ({ label: l.label || l.url, url: l.url, kind: l.kind || 'link' }));
    changed = true;
  } else if (links.length && show.origin !== 'user') {
    /* 31차 — 카탈로그에서 온 작품은 **공식 SNS·홈페이지** 링크가 빠져 있으면 더한다(제작사 SNS 병합).
       172차 — `🔄 최신 정보 동기화`(additive: false)는 정식 예매처 링크(kind='ticket')도
       누락분을 함께 더한다. 예전에는 예매 링크를 건너뛰어서, 기기에 예전 링크
       (X·네이버예약·타임티켓 등)가 이미 있으면 카탈로그에 새로 붙은 정식 예매처
       (티켓링크·예스24 등)가 영영 내려오지 않았다. 기존 링크는 그대로 두고 같은
       주소가 없을 때만 더한다(사용자가 직접 더한 링크도 보존). 공유 링크로 받은
       정보 합치기(additive: true)는 예전처럼 예매 링크를 건드리지 않는다. */
    const keyOf = (u) => String(u || '').trim().replace(/\/+$/, '').replace(/^http:/i, 'https:').toLowerCase();
    const have = new Set(links.filter((l) => l && l.url).map((l) => keyOf(l.url)));
    const extra = [];
    for (const l of asArray(entry.officialLinks)) {
      if (!l || !l.url) continue;
      if (additive && String(l.kind || 'sns') === 'ticket') continue;
      const key = keyOf(l.url);
      if (have.has(key)) continue;
      have.add(key);
      extra.push({ label: l.label || l.url, url: l.url, kind: l.kind || 'sns' });
    }
    if (extra.length) { show.officialLinks = links.concat(extra); changed = true; }
  }

  const roles = asArray(show.roles);
  if (!roles.length && asArray(entry.roles).length) { show.roles = asArray(entry.roles).slice(); changed = true; }
  else if (asArray(entry.roles).length && JSON.stringify(roles) !== JSON.stringify(asArray(entry.roles))) {
    /* 32차 — 배역 이름·순서도 사실 정보라 카탈로그를 따른다(잘못 저장된 배역표 교정) */
    show.roles = asArray(entry.roles).slice();
    changed = true;
  }
  const cast = uniq([...asArray(show.cast), ...asArray(entry.cast)]);
  if (cast.length !== asArray(show.cast).length) { show.cast = cast; changed = true; }

  /* 배역별 배우·출생연도 — 사실 정보라 최신 카탈로그를 따르되 사용자가 더한 값은 남긴다 */
  const incomingRoles = castRolesOf(entry);
  if (Object.keys(incomingRoles).length) {
    /* 32차 — 카탈로그에 있는 배역은 **카탈로그 값이 이긴다**(사실 정보). 예전에는 저장값이
       이겨서, 잘못 읽힌 배역표가 한 번 저장되면 최신 공용 DB 로 고쳐지지 않았다. */
    const mergedRoles = { ...(show.castRoles || {}), ...incomingRoles };
    if (JSON.stringify(mergedRoles) !== JSON.stringify(show.castRoles || {})) { show.castRoles = mergedRoles; changed = true; }
  }
  if (Object.keys(incomingRoles).length) {
    /* 32차 — 저장된 출연진에 **이 작품에 없는 이름**(잘못 읽힌 공지·다른 작품 값)이 섞여 있으면
       카탈로그 값으로 갈아 끼운다. 공용 DB 에 배역표가 있으면 그게 사실이다. */
    const key = (n) => String(n || '').replace(/\s+/g, '');
    const truth = new Set();
    for (const n of asArray(entry.cast)) truth.add(key(n));
    for (const list of Object.values(incomingRoles)) for (const n of list) truth.add(key(n));
    for (const p of asArray(entry.performances)) for (const n of asArray(p.cast)) truth.add(key(n));
    const stored = asArray(show.cast);
    const stranger = stored.filter((v) => {
      const n = key(typeof v === 'string' ? v : (v && v.name) || '');
      return n && truth.size && !truth.has(n);
    });
    if (stranger.length) {
      const kept = [];
      const push = (v) => { const n = key(typeof v === 'string' ? v : (v && v.name) || ''); if (n && !kept.some((k) => key(k) === n)) kept.push(v); };
      asArray(entry.cast).forEach(push);
      for (const list of Object.values(incomingRoles)) list.forEach(push);
      show.cast = kept;
      changed = true;
    }
  }
  const incomingBirth = birthMapOf(entry);
  if (Object.keys(incomingBirth).length) {
    /* 162차 — `🔄 최신 정보 동기화`(additive: false)는 공용 DB의 `actorBirthYear`가
       저장값을 덮어쓴다(카탈로그가 사실 정보). 예전에는 반대로 저장값이 이겨서,
       기기에 잘못된 출생연도가 한 번 저장되면 최신 공용 DB 값으로 고쳐지지 않았다.
       `additive: true`(공유 링크로 받은 정보 합치기)는 예전처럼 저장값을 남긴다. */
    const mergedBirth = additive
      ? { ...incomingBirth, ...(show.actorBirthYear || {}) }
      : { ...(show.actorBirthYear || {}), ...incomingBirth };
    if (JSON.stringify(mergedBirth) !== JSON.stringify(show.actorBirthYear || {})) { show.actorBirthYear = mergedBirth; changed = true; }
  }
  /* 41차 — 배우 성별: 카탈로그에 확인된 값은 사실 정보라 카탈로그를 따른다 */
  const incomingGender = genderMapOf(entry);
  if (Object.keys(incomingGender).length) {
    const mergedGender = { ...(show.castGenders || {}), ...incomingGender };
    if (JSON.stringify(mergedGender) !== JSON.stringify(show.castGenders || {})) { show.castGenders = mergedGender; changed = true; }
  }
  /* 31차 — 배우 프로필 사진.
     161차 — `🔄 최신 정보 동기화`(additive: false)는 공용 DB의 `actorPhotos` 로
     **교체**한다. 예전에는 `mergePhotoMaps`(빈 배우만 채우기)라서, 기기에 옛
     일반 프로필(`actor-*.webp`)이 이미 저장돼 있으면 공용 DB의 최신 캐릭터
     프로필(`show-pf*.webp`)로 영영 바뀌지 않았다(전 작품 공통 버그).
     `additive: true`(공유 링크로 받은 정보 합치기)는 예전처럼 빈 배우만 더한다.
     공용 DB의 사진 목록이 완전히 비어 있으면 기존 값을 건드리지 않는다. */
  const incomingPhotos = photoMapOf(entry);
  if (Object.keys(incomingPhotos).length) {
    if (additive) {
      const merged = mergePhotoMaps(show.actorPhotos, incomingPhotos);
      if (merged.changed) { show.actorPhotos = merged.map; changed = true; }
    } else if (!samePhotoMap(show.actorPhotos, incomingPhotos)) {
      show.actorPhotos = incomingPhotos;
      changed = true;
    }
  }
  if (!show.castNote && entry.castNote) { show.castNote = entry.castNote; changed = true; }
  /* 46차 — 시즌 배지(초·재·삼·사 …) */
  fill('season', String(entry.season || ''));

  /* 50차 — 공식 좌석배치도(예매처별·등급별)도 사실 정보라 최신 카탈로그를 따른다.
     예전에는 병합 로직이 아예 없어서, 이미 저장된 작품에는 `🔄 최신 정보 동기화`를
     눌러도 좌석배치도가 붙지 않았다(브로큰 넘버스·인트라 무로스·스위니토드 등 전부).
     56차 — 다만 **사용자가 직접 등록한 배치도**(`show.userSeatMaps` 또는
     `source: 'user'`)는 동기화로 지우거나 덮어쓰지 않는다. 공식 목록만 교체하고
     내가 올린 것은 그대로 뒤에 붙여 둔다. */
  const incomingMaps = seatMapImagesOf(entry);
  const userMapsOf = (list) => asArray(list).filter((m) => m && (m.source === 'user' || (m.blob && !m.src)));
  const keptUserMaps = userMapsOf(show.seatMapImages);
  const nextMaps = keptUserMaps.length ? incomingMaps.concat(keptUserMaps) : incomingMaps;
  if (JSON.stringify(asArray(show.seatMapImages)) !== JSON.stringify(nextMaps)) {
    show.seatMapImages = nextMaps;
    changed = true;
  }
  /* v3 · 9차 — 프로그램 목차 이미지도 공용 DB 값을 따른다(사실 정보). 없던 작품·
     기기에 옛 목록이 남은 경우 모두 최신 카탈로그로 맞춘다. */
  const incomingPrograms = programImagesOf(entry);
  if (JSON.stringify(asArray(show.programImages)) !== JSON.stringify(incomingPrograms)) {
    show.programImages = incomingPrograms;
    changed = true;
  }
  if (asArray(existing.userSeatMaps).length) {
    /* 직접 등록분은 Blob 이라 JSON 비교 대상이 아니다 — 그대로 들고 간다 */
    show.userSeatMaps = existing.userSeatMaps;
  }

  if (!show.schedule && entry.schedule) { show.schedule = { ...entry.schedule }; changed = true; }
  else if (show.schedule && entry.schedule) {
    /* 공개 범위·출처는 사실 정보라 최신 카탈로그를 따른다 (사용자가 적은 메모는 유지) */
    const next = { ...entry.schedule, note: show.schedule.noteUser || entry.schedule.note || '' };
    if (JSON.stringify(next) !== JSON.stringify(show.schedule)) { show.schedule = next; changed = true; }
  }

  /* 회차: 140차 — 공용 DB(entry.performances)가 유일한 기준이다.
     기기에만 남아 있던 회차(카탈로그에 없는 옛 오류 회차, `source: 'user'`·`edited` 로
     표시된 과거 수동 등록·수정 회차)는 공용 DB에 없으면 전부 지우고, 공용 DB에 있는
     회차는 출연진·배지를 공용 DB 값으로 맞춘다(121차의 `keys.length < 3` 안전장치와
     `userEdited` 예외는 이 동기화에서는 더 이상 쓰지 않는다).
     `additive`(공유 링크 합치기)일 때만 예전처럼 기존 회차를 남기고 없는 것만 더한다. */
  if (!additive) {
    const nextPerfs = asArray(entry.performances)
      .map((p) => ({ date: p.date, time: p.time, cast: asArray(p.cast).slice(), ...(p.badge ? { badge: p.badge } : {}), ...(p.note ? { note: p.note } : {}) }))
      .sort(cmpPerf);
    if (JSON.stringify(nextPerfs) !== JSON.stringify(asArray(show.performances))) {
      show.performances = nextPerfs;
      changed = true;
    }
  } else {
    /* 회차: 같은 날짜·시간은 기존(사용자 수정 포함) 것을 남기고, 없는 회차만 더한다.
       32차 — 다만 저장된 출연진이 **이 작품 배우가 아니면**(잘못 읽힌 공지·다른 작품 값)
       카탈로그 출연진으로 바로잡는다. */
    const trueCast = new Set();
    for (const actors of Object.values(incomingRoles)) for (const n of actors) trueCast.add(String(n).replace(/\s+/g, ''));
    for (const n of asArray(entry.cast)) trueCast.add(String(n).replace(/\s+/g, ''));
    const staleCast = (cast) => {
      const names = asArray(cast).map((n) => String(n).replace(/\s+/g, '')).filter(Boolean);
      if (!names.length || !trueCast.size) return false;
      return !names.some((n) => trueCast.has(n));
    };
    const perfMap = new Map(asArray(show.performances).map((p) => [`${p.date} ${p.time}`, p]));
    const entryKeys = new Set(asArray(entry.performances).map((p) => `${p.date} ${p.time}`));
    /* 99차 수정 — 회차 병합으로 실제 바뀐 게 있으면 `perfChanged` 를 세워, 회차 수가
       기존과 같아도 show.performances 를 반드시 다시 대입한다.
       (예전에는 `perfMap.size !== length` 일 때만 대입해서, 이미 같은 회차 수를 가진 기기에
        빈 출연진을 채워 넣어도 그 변경이 통째로 버려졌다 — '출연진 미공개' 고착 버그.) */
    let perfChanged = false;
    for (const p of asArray(entry.performances)) {
      const key = `${p.date} ${p.time}`;
      const prev = perfMap.get(key);
      if (prev) {
        const incoming = asArray(p.cast).slice();
        const prevCast = asArray(prev.cast);
        /* 사용자가 직접 고친 회차는 지키되(edited), 잘못된 출연진(stale)은 언제나 바로잡는다 */
        const userEdited = prev.edited === true || prev.source === 'user';
        let next = prev;
        if (incoming.length && (staleCast(prevCast) || (!userEdited && JSON.stringify(prevCast) !== JSON.stringify(incoming)))) {
          next = { ...next, cast: incoming };
        }
        /* 배지도 카탈로그에 값이 있고 다르면 최신 것으로(사용자가 직접 고친 회차는 유지) */
        const incomingBadge = String(p.badge || '').trim();
        if (incomingBadge && !userEdited && String(next.badge || '') !== incomingBadge) {
          next = { ...next, badge: incomingBadge };
        }
        /* 165차 — 회차 note(전관 시리즈·첫공·막공 등 안내)도 배지와 같이 공용 DB 값을 따른다 */
        const incomingNote = String(p.note || '').trim();
        if (incomingNote && !userEdited && String(next.note || '') !== incomingNote) {
          next = { ...next, note: incomingNote };
        }
        if (next !== prev) {
          perfMap.set(key, next);
          perfChanged = true;
        }
        continue;
      }
      perfMap.set(key, { date: p.date, time: p.time, cast: asArray(p.cast).slice(), ...(p.badge ? { badge: p.badge } : {}), ...(p.note ? { note: p.note } : {}) });
      perfChanged = true;
    }
    if (perfChanged || perfMap.size !== asArray(show.performances).length) {
      const nextPerfs = Array.from(perfMap.values()).sort(cmpPerf);
      if (JSON.stringify(nextPerfs) !== JSON.stringify(asArray(show.performances))) {
        show.performances = nextPerfs;
        changed = true;
      }
    }
    /* 32차 — 카탈로그에 없는 회차인데 출연진이 이 작품 배우가 아니면(잘못된 자료) 그 출연진만 지운다 */
    if (trueCast.size) {
      let cleaned = 0;
      for (const [key, row] of perfMap) {
        if (entryKeys.has(key)) continue;
        if (staleCast(row.cast) && asArray(row.cast).length) {
          perfMap.set(key, { ...row, cast: [] });
          cleaned += 1;
        }
      }
      if (cleaned) {
        show.performances = Array.from(perfMap.values()).sort(cmpPerf);
        changed = true;
      }
    }
    /* 121차 — 기기에만 남은 오류 회차 정리 (예: 〈두 번째 아이〉 2027-02-03 '출연진 미공개'
       14:00·15:00·16:00·18:00·19:00·20:00 6회차). 예전에는 카탈로그에 없는 회차를
       지우지 않아 한 번 잘못 쌓이면 `🔄 최신 정보 동기화` 를 눌러도 영원히 남았다.
       아래 세 가지를 **모두** 만족하는 회차만 지운다:
         ① 카탈로그(entry)에 없는 회차(!entryKeys.has)
         ② 출연진이 완전히 비어 있음(asArray(cast).length === 0)
         ③ 사용자가 직접 등록·수정한 회차가 아님(edited !== true && source !== 'user')
       거기에 **추가 안전장치**: 그런 빈 출연진 회차가 같은 날짜에 3개 이상 몰려 있을 때만
       정리한다. 사용자 직접 등록 회차(source: 'user' / edited: true)와 한 날짜에 1~2개만
       있는 수동 회차는 지우지 않는다. */
    {
      const orphansByDate = new Map();
      for (const [key, row] of perfMap) {
        if (entryKeys.has(key)) continue;
        if (row.edited === true || row.source === 'user') continue;
        if (asArray(row.cast).length) continue;
        const date = String(row.date || key.slice(0, 10));
        if (!orphansByDate.has(date)) orphansByDate.set(date, []);
        orphansByDate.get(date).push(key);
      }
      let removed = 0;
      for (const keys of orphansByDate.values()) {
        if (keys.length < 3) continue;
        for (const key of keys) { perfMap.delete(key); removed += 1; }
      }
      if (removed) {
        const nextPerfs = Array.from(perfMap.values()).sort(cmpPerf);
        if (JSON.stringify(nextPerfs) !== JSON.stringify(asArray(show.performances))) {
          show.performances = nextPerfs;
          changed = true;
        }
      }
    }
  }

  /* 이벤트: 140차 — 공용 DB(entry.events) 기준으로 교체한다.
     50차에 카탈로그 출신 이벤트는 교체하도록 고쳤지만, 과거 수동 등록·수정
     (`source: 'user'`·`edited`) 이벤트는 계속 보존해서 공용 DB에 없는 쓰레기 이벤트가
     기기에 남았다. 이제 동기화에서는 사용자 이벤트 예외도 두지 않고 공용 DB만 남긴다.
     `additive`(공유 링크 합치기)일 때만 사용자 이벤트를 그대로 둔다. */
  const cmpEvent = (a, b) => String(a.dateStart || '').localeCompare(String(b.dateStart || ''))
    || String(a.title || '').localeCompare(String(b.title || ''), 'ko');
  const userEvents = additive ? asArray(show.events).filter((e) => e && (e.source === 'user' || e.edited)) : [];
  const userIds = new Set(userEvents.filter((e) => e.id).map((e) => String(e.id)));
  /* 카탈로그 이벤트(공식 공지) — 같은 id 가 두 번 들어 있으면 마지막 것만 남긴다 */
  const catalogEvents = new Map();
  for (const e of asArray(entry.events)) {
    if (!e || !e.title) continue;
    const next = catalogEvent(e);
    if (userIds.has(String(next.id))) continue;
    catalogEvents.set(String(next.id), next);
  }
  const nextEvents = [...catalogEvents.values(), ...userEvents].sort(cmpEvent);
  const currentEvents = asArray(show.events).slice().sort(cmpEvent);
  if (JSON.stringify(currentEvents) !== JSON.stringify(nextEvents)) {
    show.events = nextEvents;
    changed = true;
  }

  if (show.catalogSlug !== entry.slug) { show.catalogSlug = entry.slug; changed = true; }
  const stamp = entry.updatedAt || now;
  if (show.catalogUpdatedAt !== stamp) { show.catalogUpdatedAt = stamp; changed = true; }
  if (!show.origin) { show.origin = 'catalog'; changed = true; }
  else if (show.origin === 'user' && show.catalogSlug) { /* 사용자가 만든 작품이 카탈로그와 이어짐 */ }
  if (changed) show.updatedAt = now;
  return { show, changed };
}

/** 카탈로그 항목과 기존 작품을 이어 붙일 짝 찾기
 *  (slug → 제목 → 별칭 → 괄호 부제만 다른 제목 → 띄어쓰기·장르 말머리만 다른 제목) */

/* 작품이 2천 편을 넘어서 매번 목록을 처음부터 훑으면 느리다. 제목·별칭·괄호 뗀
   제목·띄어쓰기만 다른 제목까지의 색인을 만들어 두고 찾는다. */
const indexCache = new WeakMap();

function bucketPush(map, key, id) {
  if (!key) return;
  const arr = map.get(key);
  if (arr) { if (!arr.includes(id)) arr.push(id); }
  else map.set(key, [id]);
}

function looseKeys(text) {
  const out = [];
  const add = (s) => {
    const key = String(s || '').replace(/\s+/g, '');
    if (key && !out.includes(key)) out.push(key);
  };
  add(normalizeTitle(text));
  add(normalizeTitle(stripGenrePrefix(text)));
  add(bareTitle(text));
  add(bareTitle(stripGenrePrefix(text)));
  return out;
}

function createIndex(shows) {
  const idx = { byId: new Map(), slug: new Map(), exact: new Map(), bare: new Map(), loose: new Map() };
  for (const show of asArray(shows)) indexAdd(idx, show);
  return idx;
}

function indexAdd(idx, show) {
  if (!show || !show.id) return;
  idx.byId.set(show.id, show);
  if (show.catalogSlug) bucketPush(idx.slug, show.catalogSlug, show.id);
  for (const name of [show.title, show.shortTitle, ...asArray(show.aliases)]) {
    if (!name) continue;
    bucketPush(idx.exact, normalizeTitle(name), show.id);
    bucketPush(idx.bare, bareTitle(name), show.id);
    for (const key of looseKeys(name)) bucketPush(idx.loose, key, show.id);
  }
}

function indexOf(shows) {
  const list = asArray(shows);
  const hit = indexCache.get(list);
  if (hit && hit.len === list.length) return hit.idx;
  const idx = createIndex(list);
  indexCache.set(list, { len: list.length, idx });
  return idx;
}

function idsHit(idx, ids) {
  for (const id of ids || []) {
    const show = idx.byId.get(id);
    if (show) return show;
  }
  return null;
}

function indexFind(idx, names, slug = '') {
  if (slug) {
    const bySlug = idsHit(idx, idx.slug.get(slug));
    if (bySlug) return bySlug;
  }
  const list = asArray(names).filter(Boolean);
  for (const name of list) {
    const byTitle = idsHit(idx, idx.exact.get(normalizeTitle(name)));
    if (byTitle) return byTitle;
  }
  for (const name of list) {
    const bare = bareTitle(name);
    const hit = bare ? idsHit(idx, idx.bare.get(bare)) : null;
    if (hit) return hit;
  }
  for (const name of list) {
    for (const key of looseKeys(name)) {
      const hit = idsHit(idx, idx.loose.get(key));
      if (hit) return hit;
    }
  }
  return null;
}

export function findMatch(shows, entry) {
  return indexFind(indexOf(shows), [entry.title, entry.shortTitle, ...asArray(entry.aliases)], entry.slug);
}

/** 제목(별칭 포함)으로 이미 저장된 작품 찾기 — 일정 저장 때 중복 작품을 만들지 않는다 */
export function matchShowByTitle(shows, title) {
  const want = normalizeTitle(title);
  if (!want) return null;
  return indexFind(indexOf(shows), [title]);
}

/** 같은 작품인가 — id → 카탈로그 slug → 제목 → 괄호 부제만 다른 제목
 *  제목만 같은 경우는 공용 카탈로그와 이어진 작품이 하나라도 있을 때만 합칩니다
 *  (사용자가 일부로 나눠 둔 같은 제목의 작품을 건드리지 않도록). */
export function sameShow(a, b) {
  if (!a || !b) return false;
  if (a.id && b.id && a.id === b.id) return true;
  /* v4 · 4차 — 서로 다른 catalogSlug(동명 다른 시즌·초연 vs 앵콜)는 같은 작품이 아니다 */
  if (a.catalogSlug && b.catalogSlug && a.catalogSlug !== b.catalogSlug) return false;
  if (a.catalogSlug && b.catalogSlug && a.catalogSlug === b.catalogSlug) return true;
  if (!a.catalogSlug && !b.catalogSlug) return false;
  const ta = normalizeTitle(a.title);
  const tb = normalizeTitle(b.title);
  if (!ta || !tb) return false;
  if (ta === tb) return true;
  if (bareTitle(a.title) === tb) return true;
  if (bareTitle(b.title) === ta) return true;
  /* `뮤지컬 〈브로큰 넘버스〉` · `브로큰넘버스` 처럼 장르 말머리나 띄어쓰기만 다를 때 */
  const la = looseTitle(a.title);
  const lb = looseTitle(b.title);
  return Boolean(la && lb && la === lb);
}

/* ── 같은 작품이 둘로 남았을 때 하나로 합치기 ────────────────────────
   공용 카탈로그에 그 작품이 들어오기 전에 내역서로 먼저 등록해 둔
   `브로큰 넘버스` 는 `브로큰 넘버스 (BROKEN NUMBERS)` 와 따로 남을 수 있다.
   기록(관극·도장판)이 걸린 쪽을 남기고 나머지를 흡수한다 —
   기록은 하나도 잃지 않는다(app.js 가 showId 를 옮긴다). */
function uniqCast(list) {
  const out = [];
  const seen = new Set();
  for (const v of list) {
    const name = String(typeof v === 'string' ? v : (v && v.name) || '').trim();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    out.push(v);
  }
  return out;
}

function absorbShow(target, source) {
  const now = new Date().toISOString();
  const fill = (key) => {
    if (isEmpty(target[key]) && !isEmpty(source[key])) target[key] = source[key];
  };
  ['subtitle', 'shortTitle', 'venue', 'venueId', 'periodStart', 'periodEnd', 'runtimeText', 'runtimeMin',
    'castNote', 'poster', 'posterUrl', 'catalogSlug', 'catalogUpdatedAt', 'kopisId', 'kopisState',
    'kopisUpdatedAt', 'schedule'].forEach(fill);
  target.aliases = uniq([...asArray(target.aliases), ...asArray(source.aliases)]);
  target.roles = uniq([...asArray(target.roles), ...asArray(source.roles)]);
  target.cast = uniqCast([...asArray(target.cast), ...asArray(source.cast)]);
  target.castRoles = { ...(source.castRoles || {}), ...(target.castRoles || {}) };
  target.actorBirthYear = { ...(source.actorBirthYear || {}), ...(target.actorBirthYear || {}) };
  { const photos = mergePhotoMaps(target.actorPhotos, source.actorPhotos); if (Object.keys(photos.map).length) target.actorPhotos = photos.map; }
  const links = new Map(asArray(target.officialLinks).filter((l) => l && l.url).map((l) => [l.url, l]));
  for (const l of asArray(source.officialLinks)) if (l && l.url && !links.has(l.url)) links.set(l.url, l);
  target.officialLinks = Array.from(links.values());

  const perfMap = new Map(asArray(target.performances).map((p) => [`${p.date} ${p.time}`, p]));
  for (const p of asArray(source.performances)) {
    const key = `${p.date} ${p.time}`;
    if (!perfMap.has(key)) perfMap.set(key, p);
  }
  target.performances = Array.from(perfMap.values()).sort(cmpPerf);

  const evMap = new Map(asArray(target.events).map((e) => [e.id, e]));
  for (const e of asArray(source.events)) if (!evMap.has(e.id)) evMap.set(e.id, e);
  target.events = Array.from(evMap.values())
    .sort((a, b) => String(a.dateStart).localeCompare(String(b.dateStart)) || a.title.localeCompare(b.title, 'ko'));

  /* 56차 — 사용자가 직접 등록한 좌석배치도는 작품을 합칠 때도 잃지 않는다 */
  if (asArray(source.userSeatMaps).length) {
    const byId = new Map();
    for (const m of asArray(target.userSeatMaps)) if (m && m.id) byId.set(String(m.id), m);
    for (const m of asArray(source.userSeatMaps)) if (m && m.id && !byId.has(String(m.id))) byId.set(String(m.id), m);
    target.userSeatMaps = Array.from(byId.values());
  }
  {
    const mine = asArray(target.seatMapImages).filter((m) => m && (m.source === 'user' || (m.blob && !m.src)));
    const extra = asArray(source.seatMapImages).filter((m) => m && (m.source === 'user' || (m.blob && !m.src)))
      .filter((m) => !mine.some((x) => x.id && x.id === m.id));
    if (extra.length) target.seatMapImages = asArray(target.seatMapImages).concat(extra);
  }

  if (!target.createdAt) target.createdAt = source.createdAt || now;
  if (!target.origin) target.origin = source.origin || 'catalog';
  target.updatedAt = now;
}

/**
 * 저장된 작품 가운데 같은 작품이 둘로 남은 것을 하나로 합친다(저장은 하지 않는다).
 * @param {Array} shows 저장된 작품
 * @param {{recordCount?: (show:object)=>number}} opts 기록 수 — 많이 걸린 쪽을 남긴다
 * @returns {{shows: Array, merged: Array, removed: string[], links: Array<{from:string,to:string,toTitle:string,fromTitle:string}>}}
 */
export function consolidateShows(shows, { recordCount = () => 0 } = {}) {
  const list = asArray(shows).filter((s) => s && s.id).map((s) => ({ ...s }));
  const idx = createIndex(list);
  const byId = idx.byId;
  const parent = new Map(list.map((s) => [s.id, s.id]));
  const find = (id) => {
    let root = id;
    while (parent.get(root) !== root) root = parent.get(root);
    while (parent.get(id) !== root) { const up = parent.get(id); parent.set(id, root); id = up; }
    return root;
  };
  const union = (a, b) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };

  /* v4 · 4차 — 같은 제목이라도 서로 다른 catalogSlug 를 가진 작품(예: 2026·2027
     〈오셀로와 이아고〉 — 초연과 앵콜 시즌)은 절대 병합하지 않는다.
     · 같은 catalogSlug 중복 → 하나로
     · 아직 공용 카탈로그와 이어지지 않은 사용자 작품(origin === 'user') →
       같은 제목의 공용 카탈로그가 정확히 하나일 때만 그쪽으로
     · 서로 다른 catalogSlug 를 가진 공용 작품끼리는 제목이 같아도 그대로 둔다 */
  const slugOf = (id) => String((byId.get(id) || {}).catalogSlug || '');
  const isUnlinkedUser = (id) => (byId.get(id) || {}).origin === 'user' && !slugOf(id);
  const mergeBucket = (ids) => {
    if (!ids || ids.length < 2) return;
    const groups = new Map(); // catalogSlug -> [id]  ('' = 미연결 사용자 작품)
    for (const id of ids) {
      const slug = slugOf(id);
      if (!groups.has(slug)) groups.set(slug, []);
      groups.get(slug).push(id);
    }
    const catalogSlugs = Array.from(groups.keys()).filter(Boolean);
    for (const slug of catalogSlugs) {
      const bucketIds = groups.get(slug);
      for (const id of bucketIds) union(id, bucketIds[0]);
    }
    const unlinked = groups.get('') || [];
    if (!unlinked.length) return;
    /* 공용 카탈로그가 여럿(동명 다른 시즌)이거나 없으면 미연결 사용자 작품을 함부로 합치지 않는다 */
    if (catalogSlugs.length !== 1) return;
    const base = groups.get(catalogSlugs[0])[0];
    for (const id of unlinked) if (isUnlinkedUser(id)) union(id, base);
  };
  for (const bucket of [idx.slug, idx.exact, idx.bare]) {
    for (const ids of bucket.values()) mergeBucket(ids);
  }
  /* 띄어쓰기·장르 말머리만 다른 묶음도 같은 규칙 — 공용 카탈로그끼리 임의로 합치지 않는다 */
  for (const ids of idx.loose.values()) mergeBucket(ids);

  const groups = new Map();
  for (const show of list) {
    const root = find(show.id);
    const group = groups.get(root);
    if (group) group.push(show);
    else groups.set(root, [show]);
  }

  const merged = [];
  const removed = [];
  const links = [];
  const removedSet = new Set();
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const keeper = group.slice().sort((a, b) => (Number(recordCount(b)) - Number(recordCount(a)))
      || ((a.origin === 'user' ? 0 : 1) - (b.origin === 'user' ? 0 : 1))
      || String(a.createdAt || '').localeCompare(String(b.createdAt || '')))[0];
    for (const other of group) {
      if (other.id === keeper.id) continue;
      absorbShow(keeper, other);
      removed.push(other.id);
      removedSet.add(other.id);
      links.push({ from: other.id, to: keeper.id, fromTitle: other.title, toTitle: keeper.title });
    }
    merged.push(keeper);
  }
  return { shows: list.filter((s) => !removedSet.has(s.id)), merged, removed, links };
}

/**
 * 카탈로그 전체 병합 — 저장은 하지 않는다.
 * @returns {{shows: Array, changed: Array, added: number, updated: number, total: number, unmatched: Array}}
 */
export function mergeCatalog(shows, entries) {
  const next = asArray(shows).slice();
  const changed = [];
  const unmatched = [];
  let added = 0;
  let updated = 0;
  const idx = createIndex(next);
  const at = new Map(next.map((s, i) => [s.id, i]));
  for (const entry of asArray(entries)) {
    /* v4 · 4차 — 서로 다른 catalogSlug 를 가진 작품은 같은 제목이어도 합치지 않는다.
       ① slug 가 정확히 같은 작품이 있으면 그것
       ② 없으면 같은 제목·별칭으로 찾되, catalogSlug 가 비어 있거나(사용자 작품)
          entry.slug 와 같은 작품만 고른다. 다른 카탈로그 작품(초연 vs 앵콜 시즌)은
          건너뛰고 새 작품으로 넣는다. */
    let existing = idsHit(idx, idx.slug.get(entry.slug));
    if (!existing) {
      const tryBucket = (bucket, key) => {
        for (const id of bucket.get(key) || []) {
          const s = idx.byId.get(id);
          if (s && (!s.catalogSlug || s.catalogSlug === entry.slug)) return s;
        }
        return null;
      };
      const names = [entry.title, entry.shortTitle, ...asArray(entry.aliases)].filter(Boolean);
      for (const name of names) { existing = tryBucket(idx.exact, normalizeTitle(name)); if (existing) break; }
      if (!existing) {
        for (const name of names) {
          const bare = bareTitle(name);
          if (bare) { existing = tryBucket(idx.bare, bare); if (existing) break; }
        }
      }
      if (!existing) {
        for (const name of names) {
          for (const key of looseKeys(name)) {
            existing = tryBucket(idx.loose, key);
            if (existing) break;
          }
          if (existing) break;
        }
      }
    }
    if (!existing) {
      const created = catalogToShow(entry);
      next.push(created);
      at.set(created.id, next.length - 1);
      indexAdd(idx, created);
      changed.push(created);
      added += 1;
      unmatched.push(entry.slug);
      continue;
    }
    const { show, changed: dirty } = mergeShow(existing, entry);
    if (!dirty) continue;
    const pos = at.has(show.id) ? at.get(show.id) : next.findIndex((s) => s.id === show.id);
    if (pos < 0) continue;
    next[pos] = show;
    idx.byId.set(show.id, show);
    changed.push(show);
    updated += 1;
  }
  return { shows: next, changed, added, updated, total: asArray(entries).length, unmatched };
}

/* ── 네트워크 ─────────────────────────────────────────────────────── */
export async function fetchCatalog({ url = CATALOG_PATH, timeoutMs = 12000, bust = false } = {}) {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  /* `bust` 면 서비스워커·HTTP 캐시를 모두 건너뛰고 새 파일을 받는다
     (`_=` 쿼리는 캐시 키를 바꾸고, cache:'no-store' 는 저장 자체를 막는다). */
  const target = bust ? `${url}${url.includes('?') ? '&' : '?'}_=${Date.now()}` : url;
  try {
    const res = await fetch(target, { cache: bust ? 'no-store' : 'no-cache', signal: ctrl ? ctrl.signal : undefined });
    if (!res.ok) throw new Error(`카탈로그를 받지 못했습니다 (HTTP ${res.status})`);
    const data = await res.json();
    validateCatalog(data);
    return data;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/* ── 재관람·다관람 공지 색인 (catalog/revisit-cards.json) ──────────────
   재관람 카드·매니아 카드·다관람 혜택·도장판 공지 원문과 이미지를 작품별로
   따로 보관한 공용 파일이다. 이벤트 달력(catalog/shows.json)과 분리되어 있고,
   도장판을 만들 때 그 작품의 공지 이미지·안내·출처 링크를 자동으로 채우는 데 쓴다.
   파일을 못 읽어도 앱은 도장판 기능을 그대로 쓸 수 있다(자동 채움만 건너뜀). */
export const REVISIT_PATH = './catalog/revisit-cards.json';
export const REVISIT_SCHEMA = 1;

export function validateRevisitCards(data) {
  if (!data || typeof data !== 'object') bad('재관람 공지 파일을 읽을 수 없습니다.');
  if (data.kind && data.kind !== 'yeonmyu-revisit-cards') bad('재관람 공지 파일이 아닙니다.');
  if (Number(data.schemaVersion || 0) > REVISIT_SCHEMA) {
    bad('더 새로운 형식의 재관람 공지 파일입니다. 앱을 새로 고쳐 주세요.');
  }
  return Array.isArray(data.shows);
}

export async function fetchRevisitCards({ url = REVISIT_PATH, timeoutMs = 12000, bust = false } = {}) {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  const target = bust ? `${url}${url.includes('?') ? '&' : '?'}_=${Date.now()}` : url;
  try {
    const res = await fetch(target, { cache: bust ? 'no-store' : 'no-cache', signal: ctrl ? ctrl.signal : undefined });
    if (!res.ok) throw new Error(`재관람 공지를 받지 못했습니다 (HTTP ${res.status})`);
    const data = await res.json();
    validateRevisitCards(data);
    return data;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/* 재관람 공지 목록에서 대표 공지 하나를 고른다.
   176차 — ① 재관람·다관람 ‘혜택/발급 안내’ 카드 그래픽을 최우선으로 하고,
   ② 실물 공개·지연/품절/소진/변경/위조 안내·당첨자 발표·수령/운영 안내·적립 이벤트는
   감점해 뒤로 둔다. ‘적립.*안내’ 같은 탐욕적 정규식을 없애 ‘지연 안내’에 1순위 보너스가
   붙지 않게 했고, 동점은 회차 혜택 개수 → 날짜 → id 순으로 가린다. */
export function pickRevisitNotice(notices) {
  const list = asArray(notices).filter((n) => n && (n.title || n.summary));
  if (!list.length) return null;

  const NON_REP = /(소진|품절|지연|변경|연장|종료|중단|위조|당첨자|재입고|추가\s*수령|수령\s*안내|실물\s*공개|도장\s*공개|공개$|트랙리스트|입고\s*안내|작업\s*중|운영\s*안내|더블\s*적립|적립\s*이벤트|도장\s*2배|스페셜\s*도장)/;
  const BENEFIT_GUIDE = /(혜택\s*안내|혜택\s*공지|발급\s*(?:및\s*)?(?:혜택\s*)?안내|카드\s*안내|적립\s*안내)/;
  const BENEFIT_ITEM = /할인권|증정|OST|폴라로이드|엽서|다이어리|프로그램북|승선권|동행증/;
  const KIND_CARD = /재관람 카드|매니아 카드|다관람\s*카드|재관람 혜택|다관람 혜택/;
  const KIND_STAMP = /적립|도장 이벤트|도장 적립/;
  const GENERIC_DISCOUNT_TABLE = /할인정보\s*\(DISCOUNT\)|NOL\s+\d+\s+할인정보/;
  const OFFICIAL_SNS = /^https?:\/\/(?:www\.)?(?:x|twitter)\.com\//;

  const tierCount = (n) => {
    const txt = `${n.title || ''} ${n.summary || ''}`;
    return new Set(txt.match(/(?:[1-9]|1[0-9])회/g) || []).size;
  };

  const score = (n) => {
    const t = String(n.title || '');
    const k = String(n.kind || '');
    const s = String(n.summary || '');
    const low = NON_REP.test(t);
    let v = 0;

    if (!low && BENEFIT_GUIDE.test(t)) v += 6;
    else if (!low && /혜택/.test(t)) v += 2;
    if (!low && /구성\s*(?:공개|안내)/.test(t)) v += 4;
    if (/안내/.test(t)) v += 1;
    if (low) v -= 5;
    if (BENEFIT_ITEM.test(t)) v += 2;
    if (KIND_CARD.test(k)) v += 2;
    if (KIND_STAMP.test(k)) v -= 4;
    if (asArray(n.images).length) v += 2;
    if (OFFICIAL_SNS.test(String(n.sourceUrl || ''))) v += 1;
    if (GENERIC_DISCOUNT_TABLE.test(s)) v -= 2;

    return v;
  };

  return list.slice().sort((a, b) => score(b) - score(a)
    || tierCount(b) - tierCount(a)
    || String(a.date || '9999').localeCompare(String(b.date || '9999'))
    || String(a.id || '').localeCompare(String(b.id || '')))[0];
}

/* v3 · 40차 — 도장판 제목이 공용 재관람 공지 제목과 조금 달라도 같은 작품으로 잇는다.
   · `브로큰 넘버스` ↔ `브로큰 넘버스 (BROKEN NUMBERS)` (괄호 부제만 다름)
   · `브로큰 넘버스 (26)` ↔ `브로큰 넘버스 (BROKEN NUMBERS)`
   · `뮤지컬 〈브로큰 넘버스〉` · `브로큰넘버스` (장르 말머리·띄어쓰기만 다름)
   · 작품 항목에 `aliases`(예: `브넘`)가 있으면 제목·별칭 모두 비교한다. */
export function revisitShowFor(data, showId, titleHint = '') {
  const shows = asArray(data && data.shows ? data.shows : data);
  const want = String(showId || '').trim();
  if (want) {
    const hit = shows.find((s) => s && s.showId === want);
    if (hit) return hit;
  }
  const t = String(titleHint || '').trim();
  if (!t) return null;
  const norm = normalizeTitle(t);
  if (!norm) return null;
  const namesOf = (s) => [s && s.title, ...asArray(s && s.aliases)].map((x) => String(x || '').trim()).filter(Boolean);
  /* ① 제목·별칭이 정규화까지 같음 (기존) */
  let hit = shows.find((s) => namesOf(s).some((n) => normalizeTitle(n) === norm));
  if (hit) return hit;
  /* ② 괄호 부제만 다른 제목 */
  const bareT = bareTitle(t);
  const looseT = looseTitle(t);
  const noSpace = (x) => String(x || '').replace(/\s+/g, '');
  hit = shows.find((s) => namesOf(s).some((n) => {
    const bn = bareTitle(n);
    if (bareT && (bn === bareT || normalizeTitle(n) === bareT)) return true;
    if (bn && bn === norm) return true;
    return false;
  }));
  if (hit) return hit;
  /* ③ 장르 말머리·띄어쓰기만 다른 제목 */
  hit = shows.find((s) => namesOf(s).some((n) => {
    const ln = looseTitle(n);
    if (ln && (ln === looseT || noSpace(ln) === noSpace(looseT))) return true;
    const bn = bareTitle(n);
    if (bn && (noSpace(bn) === noSpace(looseT) || (bareT && noSpace(bn) === noSpace(bareT)))) return true;
    return false;
  }));
  return hit || null;
}

/* 공지에서 대표 이미지(첫 장)를 돌려준다. 로컬 파일이 없으면 외부 URL 이라도 쓴다.
   176차 — images 안에 role:'card' 이미지가 있으면 그걸 대표로 고른다.
   문자열 배열·role 이 없는 기존 형식은 그대로 첫 장을 쓴다. */
export function revisitImageSrc(notice) {
  const imgs = asArray(notice && notice.images).filter((x) => x && (x.src || typeof x === 'string'));
  const img = imgs.find((x) => typeof x === 'object' && x.role === 'card') || imgs[0];
  if (!img) return '';
  return typeof img === 'string' ? img : (img.src || img.url || '');
}

/* ── 공연 JSON 내보내기 / 가져오기 ────────────────────────────────── */
export const SHARE_KIND = 'show-share';

/** 한 작품의 정보(작품 + 이벤트 + 회차)만 담는다. 관극 기록은 담지 않는다. */
export function buildShowShare(show) {
  if (!show || !show.title) bad('내보낼 작품 정보가 없습니다.');
  return {
    app: 'yeonmyu-board-v2',
    kind: SHARE_KIND,
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    show: {
      title: show.title,
      subtitle: show.subtitle || '',
      shortTitle: show.shortTitle || '',
      aliases: asArray(show.aliases),
      venue: show.venue || '',
      venueId: show.venueId || '',
      periodStart: show.periodStart || '',
      periodEnd: show.periodEnd || '',
      runtimeMin: show.runtimeMin || null,
      runtimeText: show.runtimeText || '',
      posterUrl: show.posterUrl || '',
      officialLinks: asArray(show.officialLinks),
      roles: asArray(show.roles),
      cast: asArray(show.cast),
      castRoles: show.castRoles && typeof show.castRoles === 'object' ? show.castRoles : {},
      actorBirthYear: show.actorBirthYear && typeof show.actorBirthYear === 'object' ? show.actorBirthYear : {},
      castGenders: show.castGenders && typeof show.castGenders === 'object' ? show.castGenders : {},
      actorPhotos: photoMapOf(show),
      castNote: show.castNote || '',
      schedule: show.schedule || null,
      performances: asArray(show.performances).map((p) => ({ date: p.date, time: p.time, cast: asArray(p.cast), ...(p.badge ? { badge: p.badge } : {}), ...(p.note ? { note: p.note } : {}) })),
      events: asArray(show.events).map((e) => ({
        id: e.id, title: e.title, place: e.place || '', timeText: e.timeText || '',
        desc: e.desc || '', url: e.url || '', dates: asArray(e.dates),
        dateStart: e.dateStart || '', dateEnd: e.dateEnd || '', source: 'user',
        ...(asArray(e.times).length ? { times: asArray(e.times) } : {}),
        ...(e.session ? { session: e.session } : {}),
      })),
    },
  };
}

/* ── 공유 링크 (11차 수정) ──────────────────────────────────────────
   `buildShowShare` 의 JSON 을 **압축해 URL 해시 한 줄**로 만든다.
   받는 사람은 앱에서 그 링크를 열고 [추가] 한 번만 누르면 된다.
   담기는 것은 작품의 공식 정보·이벤트·회차뿐 — 개인 관극 기록·좌석·금액·
   메모·OCR 키는 처음부터 들어가지 않는다.

   형식: `#share-show=` + `z`(deflate-raw 압축) 또는 `p`(압축 없음) + base64url
   압축은 브라우저의 CompressionStream 을 쓴다(없으면 압축 없이 base64).
   ========================================================================= */
export const SHARE_HASH_KEY = 'share-show';

export function b64urlFromBytes(bytes) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function bytesFromB64url(text) {
  const src = String(text || '').replace(/-/g, '+').replace(/_/g, '/');
  const pad = src.length % 4 ? '='.repeat(4 - (src.length % 4)) : '';
  const bin = atob(src + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

async function deflateRawBytes(bytes) {
  if (typeof CompressionStream !== 'function') return null;
  try {
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch (_) {
    return null;
  }
}

async function inflateRawBytes(bytes) {
  if (typeof DecompressionStream !== 'function') bad('이 브라우저에서는 공유 링크를 열 수 없습니다.');
  try {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch (_) {
    bad('공유 링크의 내용을 풀지 못했습니다. 링크가 잘리지 않았는지 확인해 주세요.');
  }
}

/** 공연 정보 → 공유 링크 토큰 (해시 값). */
export async function encodeShowShare(show) {
  const payload = buildShowShare(show);
  const raw = new TextEncoder().encode(JSON.stringify(payload));
  const packed = await deflateRawBytes(raw);
  if (packed) return `z${b64urlFromBytes(packed)}`;
  return `p${b64urlFromBytes(raw)}`;
}

/** 공유 링크 토큰 → 공연 정보(show 모양). 형식이 어긋나면 Error. */
export async function decodeShowShare(token) {
  const text = String(token || '').trim();
  if (!text) bad('공유 링크에 공연 정보가 없습니다.');
  const head = text[0];
  const body = text.slice(1);
  let json = null;
  try {
    if (head === 'z') json = JSON.parse(new TextDecoder().decode(await inflateRawBytes(bytesFromB64url(body))));
    else if (head === 'p') json = JSON.parse(new TextDecoder().decode(bytesFromB64url(body)));
  } catch (err) {
    if (err && err.code === 'catalog_invalid') throw err;
    bad('공유 링크를 읽지 못했습니다. 링크가 잘리지 않았는지 확인해 주세요.');
  }
  if (!json) bad('공유 링크 형식을 알 수 없습니다.');
  return parseShowShare(json);
}

/* ── 공용 DB 제보 (10차 수정) ───────────────────────────────────────
   앱에서 만든 회차·이벤트를 공용 카탈로그에 보태 달라고 제보하는 JSON.
   **공식 공연 정보만** 담고, 예매번호·좌석·금액·메모·후기 같은 개인 기록은
   어떤 경로로도 들어가지 않는다(허용 목록으로만 만든다). */
export const SUBMISSION_KIND = 'show-submission';
export const SUBMISSION_REPO = 'imurdemian/yeonmyu-board';

function castNameOf(value) {
  return String(typeof value === 'string' ? value : (value && value.name) || '').trim();
}

function rolesOf(show) {
  const out = {};
  const raw = show && show.castRoles;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [role, actors] of Object.entries(raw)) {
    const key = String(role || '').trim();
    const list = uniq(asArray(actors).map(castNameOf).filter(Boolean));
    if (key && list.length) out[key] = list;
  }
  return out;
}

/** 한 작품의 제보 JSON — 허용한 항목만 골라 담는다. */
export function buildSubmission(show) {
  if (!show || !show.title) bad('제보할 작품 정보가 없습니다.');
  const performances = asArray(show.performances)
    .filter((p) => /^\d{4}-\d{2}-\d{2}$/.test(String((p && p.date) || '')) && /^\d{2}:\d{2}$/.test(String((p && p.time) || '')))
    .map((p) => ({ date: p.date, time: p.time, cast: uniq(asArray(p.cast).map(castNameOf).filter(Boolean)), ...(p.badge ? { badge: String(p.badge) } : {}), ...(p.note ? { note: String(p.note) } : {}) }))
    .sort(cmpPerf);
  const events = asArray(show.events)
    .filter((e) => e && e.title && asArray(e.dates).length)
    .map((e) => {
      const dates = uniq(asArray(e.dates).map(String)).sort();
      return {
        id: String(e.id || ''),
        title: String(e.title),
        place: String(e.place || ''),
        timeText: String(e.timeText || ''),
        desc: String(e.desc || '').slice(0, 800),
        url: String(e.url || ''),
        dates,
        dateStart: String(e.dateStart || dates[0] || ''),
        dateEnd: String(e.dateEnd || dates[dates.length - 1] || ''),
      };
    })
    .sort((a, b) => a.dateStart.localeCompare(b.dateStart) || a.title.localeCompare(b.title, 'ko'));
  return {
    app: 'yeonmyu-board-v2',
    kind: SUBMISSION_KIND,
    schemaVersion: 1,
    createdAt: new Date().toISOString(),
    note: '공식 공연 정보만 담았습니다. 개인 예매·좌석·금액·메모·후기는 들어 있지 않습니다.',
    show: {
      title: String(show.title),
      shortTitle: String(show.shortTitle || ''),
      aliases: uniq(asArray(show.aliases).map(String)),
      slug: String(show.catalogSlug || ''),
      kopisId: String(show.kopisId || ''),
      venue: String(show.venue || ''),
      venueId: String(show.venueId || ''),
      periodStart: String(show.periodStart || ''),
      periodEnd: String(show.periodEnd || ''),
      runtimeMin: Number(show.runtimeMin) > 0 ? Number(show.runtimeMin) : null,
      runtimeText: String(show.runtimeText || ''),
      officialLinks: asArray(show.officialLinks).filter((l) => l && l.url)
        .map((l) => ({ label: String(l.label || l.url), url: String(l.url), kind: String(l.kind || 'link') })),
      roles: asArray(show.roles).map(String),
      cast: uniq(asArray(show.cast).map(castNameOf).filter(Boolean)),
      castRoles: rolesOf(show),
      performances,
      events,
    },
  };
}

/**
 * 제보 JSON → GitHub 새 이슈 주소.
 * 본문이 너무 길면(한글이 URL에서 9글자로 늘어난다) 회차·설명을 단계적으로 줄이고,
 * 끝내 자리가 없으면 **요약만** 담고 "클립보드의 JSON을 붙여넣어 달라"고 안내한다.
 * @returns {{url:string, truncated:boolean, level:string, pasteNeeded:boolean, body:string}}
 */
export function submissionIssue({ payload, repo = SUBMISSION_REPO, maxUrl = 8000, noticeUrl = '', memo = '' } = {}) {
  if (!payload || !payload.show) bad('제보 내용이 비어 있습니다.');
  const extraUrl = /^https?:\/\//i.test(String(noticeUrl || '')) ? String(noticeUrl).trim() : '';
  const extraMemo = String(memo || '').replace(/\s+/g, ' ').trim().slice(0, 500);
  const title = `[제보] ${payload.show.title} 공연 정보`;
  const perfs = asArray(payload.show.performances);
  const events = asArray(payload.show.events);
  const counts = {
    events: events.length,
    perfs: perfs.length,
    links: asArray(payload.show.officialLinks).length,
  };
  const levels = [
    { level: 'full', perfs: perfs.length, desc: 800, events: true },
    { level: 'perfs30', perfs: 30, desc: 800, events: true },
    { level: 'perfs10', perfs: 10, desc: 400, events: true },
    { level: 'noPerf', perfs: 0, desc: 240, events: true },
    { level: 'evLean', perfs: 0, desc: 0, events: true, leanEvents: true },
    { level: 'slim', perfs: 0, desc: 0, events: true },
    { level: 'mini', perfs: 0, desc: 0, events: false },
    { level: 'stub', perfs: 0, desc: 0, events: false, stub: true },
  ];
  const variantOf = (spec) => {
    if (spec.stub) {
      return {
        app: payload.app,
        kind: payload.kind,
        schemaVersion: payload.schemaVersion,
        createdAt: payload.createdAt,
        note: payload.note,
        show: {
          title: payload.show.title,
          slug: payload.show.slug,
          kopisId: payload.show.kopisId,
          venue: payload.show.venue,
          periodStart: payload.show.periodStart,
          periodEnd: payload.show.periodEnd,
          events: payload.show.events.length,
          performances: payload.show.performances.length,
          clipboardPaste: true,
        },
      };
    }
    const evs = (spec.events ? events : []).map((e) => (spec.leanEvents
      ? { id: e.id, title: e.title, dateStart: e.dateStart, dateEnd: e.dateEnd, url: e.url }
      : { ...e, desc: String(e.desc || '').slice(0, spec.desc) }));
    return {
      ...payload,
      show: {
        ...payload.show,
        performances: perfs.slice(0, spec.perfs),
        events: evs,
        ...(spec.level === 'full' ? {} : { performancesTruncated: true }),
      },
    };
  };
  const bodyOf = (json, spec) => {
    const lines = [
      '## 공연 정보 제보',
      '',
      `- 작품: **${payload.show.title}**`,
      `- 담긴 것: 공식 이벤트 ${counts.events}건 · 회차 ${counts.perfs}건 · 공식 링크 ${counts.links}개`,
      '- 빠진 것: 예매번호·좌석·금액·메모·후기 같은 개인 기록 (앱이 넣지 않습니다)',
      '- 출처: 연뮤 정산판 v2 앱의 [공용 DB에 제보하기]',
      ...(extraUrl ? [`- 공지 링크: ${extraUrl}`] : []),
      ...(extraMemo ? [`- 제보 메모: ${extraMemo}`] : []),
      '',
      '확인한 뒤 그대로 제출해 주세요. 관리자가 검수해 공용 DB(`catalog/shows.json`)에 합칩니다.',
      '',
    ];
    if (spec.level !== 'full') {
      lines.push('> 제보 내용이 길어 아래 ```json 블록에는 회차·설명을 줄여 담았습니다.');
      lines.push('> 작품 정보는 관리자가 공식 공지로 확인해 채웁니다.');
      lines.push('');
    }
    lines.push('```json', json, '```', '');
    return lines.join('\n');
  };

  let best = null;
  for (const spec of levels) {
    const body = bodyOf(JSON.stringify(variantOf(spec)), spec);
    const url = `https://github.com/${repo}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
    best = { url, truncated: spec.level !== 'full', level: spec.level, pasteNeeded: false, body };
    if (url.length <= maxUrl) return best;
  }
  return best;
}

export function parseShowShare(payload) {
  if (!payload || typeof payload !== 'object') bad('JSON 파일을 읽을 수 없습니다.');
  if (payload.kind !== SHARE_KIND || !payload.show) bad('공연 정보 JSON 파일이 아닙니다.');
  const s = payload.show;
  if (!s.title) bad('공연명이 없는 파일입니다.');
  const show = {
    id: '',
    origin: 'user',
    title: String(s.title),
    subtitle: s.subtitle || '',
    shortTitle: s.shortTitle || '',
    aliases: uniq(asArray(s.aliases)),
    venue: s.venue || '',
    venueId: s.venueId || '',
    periodStart: s.periodStart || '',
    periodEnd: s.periodEnd || '',
    runtimeMin: Number(s.runtimeMin) > 0 ? Number(s.runtimeMin) : null,
    runtimeText: s.runtimeText || '',
    poster: null,
    posterUrl: s.posterUrl || '',
    officialLinks: asArray(s.officialLinks).filter((l) => l && l.url),
    roles: asArray(s.roles),
    cast: asArray(s.cast),
    castRoles: s.castRoles && typeof s.castRoles === 'object' ? s.castRoles : {},
    actorBirthYear: s.actorBirthYear && typeof s.actorBirthYear === 'object' ? s.actorBirthYear : {},
    actorPhotos: photoMapOf(s),
    castNote: s.castNote || '',
    schedule: s.schedule && typeof s.schedule === 'object' ? s.schedule : null,
    performances: asArray(s.performances)
      .filter((p) => /^\d{4}-\d{2}-\d{2}$/.test(String(p.date || '')) && /^\d{2}:\d{2}$/.test(String(p.time || '')))
      .map((p) => ({ date: p.date, time: p.time, cast: asArray(p.cast), ...(p.badge ? { badge: p.badge } : {}), ...(p.note ? { note: p.note } : {}) }))
      .sort(cmpPerf),
    events: asArray(s.events).filter((e) => e && e.title).map(catalogEvent),
    createdAt: '',
    updatedAt: '',
  };
  if (!show.performances.length && !show.events.length && !show.venue) {
    bad('공연 정보가 비어 있는 파일입니다.');
  }
  return show;
}
