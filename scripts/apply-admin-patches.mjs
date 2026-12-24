#!/usr/bin/env node
/**
 * catalog/patches/*.json → catalog/shows.json 반영 (68차)
 * ---------------------------------------------------------------------------
 * 관리자 모드에서 작품 정보·이벤트·회차를 고치면 앱이 중계 서버
 * (`POST /admin/catalog-patch`)로 **바뀐 부분만** 보내고, 서버는 그 내용을
 * `catalog/patches/{시각}-{랜덤}.json` 한 파일로 저장소 `main` 에 커밋한다.
 * 이 스크립트는 그 패치 파일들을 **파일 이름 순서(오래된 것부터)** 로 읽어
 * `catalog/shows.json` 에 합치고, 처리한 패치 파일은 지운다.
 *
 * GitHub Actions `.github/workflows/apply-admin-patch.yml` 이
 * `catalog/patches/**` 푸시에 반응해 이 스크립트를 돌리고, 이어서
 * `scripts/build-notice-index.py` 로 색인까지 갱신한 뒤 커밋·푸시한다.
 * (워커가 직접 4.3MB shows.json 을 고치면 Workers 무료 CPU 10ms 를 넘겨 1102 가 난다)
 *
 * 쓰는 법 (저장소 루트에서)
 *   node scripts/apply-admin-patches.mjs --dry-run    # 무엇이 바뀔지 보기만
 *   node scripts/apply-admin-patches.mjs --write      # shows.json 쓰고 패치 파일 지우기
 *
 * 패치 파일 모양 (워커가 만든다)
 *   { app, kind: 'admin-catalog-patch', schemaVersion: 1, createdAt,
 *     op: 'upsert_show'|'upsert_events'|'delete_event'|'upsert_perfs'|'delete_perf'|'request_approved',
 *     showId, showSlug, showTitle, payload }
 * ---------------------------------------------------------------------------
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOWS_PATH = path.join(ROOT, 'catalog', 'shows.json');
const PATCH_DIR = path.join(ROOT, 'catalog', 'patches');
const ERROR_DIR = path.join(ROOT, 'catalog', 'patch-errors');

const OP_LABEL = {
  upsert_show: '작품 정보',
  upsert_events: '이벤트',
  delete_event: '이벤트 삭제',
  upsert_perfs: '회차',
  delete_perf: '회차 삭제',
  request_approved: '요청 승인',
};

/* ── 작은 도우미 ───────────────────────────────────────────────────── */
const str = (v) => (v == null ? '' : String(v));
const asArray = (v) => (Array.isArray(v) ? v : []);
const uniq = (list) => {
  const out = [];
  for (const v of list || []) if (v != null && v !== '' && !out.includes(v)) out.push(v);
  return out;
};
const isIsoDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(str(v));
const isHhmm = (v) => /^\d{2}:\d{2}$/.test(str(v));
const isHttp = (v) => /^https?:\/\//i.test(str(v));

/* 앱(`js/catalog.js`)과 같은 규칙으로 제목을 비교한다 */
function normTitle(text) {
  return str(text)
    .replace(/[〈〉《》[\]『』()（）]/g, ' ')
    .replace(/[·ㆍ.,!?~\-–—:;"'“”‘’]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}
const looseKey = (text) => normTitle(text).replace(/\s+/g, '');
const GENRE_PREFIX = /^(?:뮤지컬|연극)\s+/;
const bareKey = (text) => looseKey(str(text).replace(GENRE_PREFIX, ''));

/* 배우 이름 — 앱은 `[{ name }]` 로도, 공용 DB 는 글자 배열로 담는다 */
function castName(v) {
  return str(typeof v === 'string' ? v : (v && v.name) || '').trim();
}

function shortHash(text) {
  return crypto.createHash('sha1').update(str(text)).digest('hex').slice(0, 8);
}

/* ── 작품 찾기 ─────────────────────────────────────────────────────── */
function findShow(shows, patch) {
  const slug = str(patch.showSlug).trim();
  if (slug) {
    const hit = shows.find((s) => s && s.slug === slug);
    if (hit) return hit;
  }
  const id = str(patch.showId).trim();
  if (id && id.startsWith('show_cat_')) {
    const hit = shows.find((s) => s && s.id === id);
    if (hit) return hit;
  }
  const title = str(patch.showTitle).trim();
  if (!title) return null;
  const want = normTitle(title);
  let hit = shows.find((s) => s && normTitle(s.title) === want);
  if (hit) return hit;
  for (const name of [title]) {
    const wantBare = bareKey(name);
    const wantLoose = looseKey(name);
    hit = shows.find((s) => s && s.title && (
      (wantBare && bareKey(s.title) === wantBare) || (wantLoose && looseKey(s.title) === wantLoose)
    ));
    if (hit) return hit;
  }
  /* 별칭(shortTitle·aliases)으로도 찾는다 */
  hit = shows.find((s) => s && [s.shortTitle, ...asArray(s.aliases)]
    .filter(Boolean)
    .some((name) => looseKey(name) === looseKey(title)));
  return hit || null;
}

function uniqueSlug(shows, wanted, title) {
  let base = str(wanted).trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
  if (!base) base = `ad-${shortHash(looseKey(title) || title)}`;
  let slug = base;
  let n = 2;
  const used = new Set(shows.map((s) => str(s && s.slug)));
  while (used.has(slug)) { slug = `${base}-${n}`; n += 1; }
  return slug;
}

function newShowEntry(shows, patch) {
  const title = str(patch.showTitle).trim();
  const slug = uniqueSlug(shows, patch.showSlug, title);
  const now = new Date().toISOString();
  return {
    id: `show_cat_${slug}`,
    slug,
    origin: 'catalog',
    title,
    subtitle: '',
    shortTitle: '',
    aliases: [],
    venue: '',
    periodStart: '',
    periodEnd: '',
    runtimeMin: null,
    runtimeText: '',
    posterUrl: '',
    officialLinks: [],
    roles: [],
    cast: [],
    performances: [],
    events: [],
    createdAt: now,
    updatedAt: now,
  };
}

/* ── 값 정규화 ─────────────────────────────────────────────────────── */
function normLinks(list) {
  return asArray(list)
    .filter((l) => l && /^https?:\/\//i.test(str(l.url)))
    .map((l) => ({
      label: str(l.label || l.url).slice(0, 120),
      kind: str(l.kind || 'link').slice(0, 20),
      url: str(l.url),
    }));
}

function normStringMap(raw, { upper = false } = {}) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [key, value] of Object.entries(raw)) {
    const k = str(key).trim();
    if (!k) continue;
    const v = upper ? str(value).trim().toUpperCase() : Number(value);
    if (upper ? (v === 'M' || v === 'F') : (Number.isFinite(v) && v > 1900 && v < 2030)) out[k] = v;
  }
  return out;
}

function normRolesMap(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [role, actors] of Object.entries(raw)) {
    const key = str(role).trim();
    if (!key) continue;
    const list = uniq(asArray(actors).map(castName).filter(Boolean));
    if (list.length) out[key] = list;
  }
  return out;
}

/* 앱·`js/catalog.js` 의 회차 모양과 같게 맞춘다 */
function normPerf(p, { keepBadge = true } = {}) {
  if (!p || !isIsoDate(p.date) || !isHhmm(p.time)) return null;
  const out = { date: str(p.date), time: str(p.time), cast: uniq(asArray(p.cast).map(castName).filter(Boolean)) };
  if (keepBadge && p.badge) out.badge = str(p.badge).slice(0, 40);
  /* 회차 note(전관·첫공/막공 등 태그)는 정규화에서 빠뜨리지 않는다. */
  if (typeof p.note === 'string' && p.note.trim()) out.note = p.note.trim();
  return out;
}

function normEvent(e) {
  if (!e || !str(e.title).trim()) return null;
  const dates = uniq(asArray(e.dates).filter(isIsoDate).map(String)).sort();
  const start = isIsoDate(e.dateStart) ? str(e.dateStart) : (dates[0] || '');
  const end = isIsoDate(e.dateEnd) ? str(e.dateEnd) : (dates[dates.length - 1] || start);
  const times = uniq(asArray(e.times).filter(isHhmm).map(String));
  const session = str(e.session).toLowerCase();
  /* 이벤트 원문 출처(sourceUrl)는 정규화에서 빠뜨리지 않는다.
     빈 문자열·비-URL(javascript: 등)처럼 명백히 잘못된 값만 버린다. */
  const sourceUrl = typeof e.sourceUrl === 'string' ? e.sourceUrl.trim() : '';
  const out = {
    id: str(e.id).trim() || `ev_${start}_${shortHash(str(e.title)).slice(0, 6)}`,
    title: str(e.title).trim().slice(0, 200),
    place: str(e.place).slice(0, 120),
    timeText: str(e.timeText).slice(0, 120),
    desc: str(e.desc).slice(0, 800),
    url: /^https?:\/\//i.test(str(e.url)) ? str(e.url) : '',
    ...(isHttp(sourceUrl) ? { sourceUrl } : {}),
    dates: dates.length ? dates : (start ? [start] : []),
    dateStart: start,
    dateEnd: end,
  };
  if (!out.dates.length) return null;
  if (times.length) out.times = times;
  if (session === 'matinee' || session === 'evening') out.session = session;
  if (isHhmm(e.startTime)) out.startTime = str(e.startTime);
  if (isHhmm(e.endTime)) out.endTime = str(e.endTime);
  return out;
}

const cmpPerf = (a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`);
const cmpEvent = (a, b) => str(a.dateStart).localeCompare(str(b.dateStart)) || str(a.title).localeCompare(str(b.title), 'ko');

function addCastNames(show, names) {
  const have = new Set(asArray(show.cast).map(castName));
  let added = 0;
  for (const name of names) {
    if (!name || have.has(name)) continue;
    have.add(name);
    show.cast.push(name);
    added += 1;
  }
  return added;
}

/* ── op 별 반영 ────────────────────────────────────────────────────── */
/* 작품 정보 — 패치에 담긴 칸은 **관리자가 고친 값이므로 그대로 덮어쓴다**
   (`✏️` 에서 부제·공연장·기간·러닝타임을 지우면 공용 DB 에서도 지워져야 한다).
   담기지 않은 칸(포스터·회차·이벤트 등)은 건드리지 않는다. */
function opUpsertShow(show, payload) {
  const p = payload && typeof payload === 'object' ? payload : {};
  const changed = [];
  const set = (key, value) => {
    if (JSON.stringify(show[key]) === JSON.stringify(value)) return;
    show[key] = value;
    changed.push(key);
  };
  if (typeof p.title === 'string' && str(p.title).trim()) set('title', str(p.title).trim());
  if (typeof p.subtitle === 'string') set('subtitle', str(p.subtitle).trim());
  if (typeof p.shortTitle === 'string') set('shortTitle', str(p.shortTitle).trim());
  if (Array.isArray(p.aliases)) set('aliases', uniq(asArray(p.aliases).map((a) => str(a).trim()).filter(Boolean)));
  if (typeof p.venue === 'string') set('venue', str(p.venue).trim());
  if (typeof p.venueId === 'string') set('venueId', str(p.venueId).trim());
  if (typeof p.periodStart === 'string') set('periodStart', isIsoDate(p.periodStart) ? str(p.periodStart) : '');
  if (typeof p.periodEnd === 'string') set('periodEnd', isIsoDate(p.periodEnd) ? str(p.periodEnd) : '');
  if ('runtimeMin' in p) set('runtimeMin', Number(p.runtimeMin) > 0 ? Number(p.runtimeMin) : null);
  if (typeof p.runtimeText === 'string') set('runtimeText', str(p.runtimeText).trim());
  if (Array.isArray(p.officialLinks)) set('officialLinks', normLinks(p.officialLinks));
  if (Array.isArray(p.roles)) set('roles', uniq(asArray(p.roles).map((r) => str(r).trim()).filter(Boolean)));
  if (Array.isArray(p.cast)) {
    const names = uniq(asArray(p.cast).map(castName).filter(Boolean));
    set('cast', names);
    /* 배역표에만 있는 배우도 `cast` 에 넣는다(앱의 출연진 칩·필터가 이 목록을 쓴다) */
    const fromRoles = Object.values(normRolesMap(p.castRoles)).flat();
    addCastNames(show, fromRoles);
  }
  if (p.castRoles && typeof p.castRoles === 'object') set('castRoles', normRolesMap(p.castRoles));
  if (p.actorBirthYear && typeof p.actorBirthYear === 'object') set('actorBirthYear', normStringMap(p.actorBirthYear));
  if (p.castGenders && typeof p.castGenders === 'object') set('castGenders', normStringMap(p.castGenders, { upper: true }));
  if (typeof p.castNote === 'string') set('castNote', str(p.castNote).trim());
  if ('season' in p) set('season', str(p.season).trim());
  if ('schedule' in p) set('schedule', p.schedule && typeof p.schedule === 'object' ? p.schedule : null);
  return changed;
}

function opUpsertEvents(show, payload) {
  const list = (Array.isArray(payload) ? payload : asArray(payload && payload.events)).map(normEvent).filter(Boolean);
  if (!list.length) return [];
  const byId = new Map(asArray(show.events).map((e) => [str(e.id), e]));
  const touched = [];
  for (const ev of list) {
    byId.set(ev.id, ev);
    touched.push(ev.id);
  }
  show.events = Array.from(byId.values()).sort(cmpEvent);
  return touched;
}

function opDeleteEvent(show, payload) {
  const ids = uniq([
    ...asArray(payload && payload.ids).map(str),
    str(payload && payload.eventId),
  ].filter(Boolean));
  if (!ids.length) return 0;
  const before = asArray(show.events).length;
  show.events = asArray(show.events).filter((e) => !ids.includes(str(e && e.id)));
  return before - show.events.length;
}

function opUpsertPerfs(show, payload) {
  const list = (Array.isArray(payload) ? payload : asArray(payload && payload.performances)).map((p) => normPerf(p)).filter(Boolean);
  if (!list.length) return 0;
  const map = new Map(asArray(show.performances).map((p) => [`${p.date} ${p.time}`, p]));
  let touched = 0;
  for (const perf of list) {
    const key = `${perf.date} ${perf.time}`;
    const prev = map.get(key);
    /* 관리자 회차 수정 패치는 note 칸을 싣지 않는다 — 같은 회차의 기존 note(전관·첫공/막공 등 태그)를 빈 값으로 덮지 않고 지킨다. */
    if (!perf.note && prev && typeof prev.note === 'string' && prev.note.trim()) perf.note = prev.note.trim();
    if (prev && JSON.stringify(prev) === JSON.stringify(perf)) continue;
    map.set(key, perf);
    touched += 1;
    /* 200차 — 관리자가 직접 회차를 다시 넣으면 제외 목록에서 뺀다(사람의 결정이 우선). */
    removeExcludedPerf(show, [key]);
  }
  if (touched) {
    show.performances = Array.from(map.values()).sort(cmpPerf);
    addCastNames(show, list.flatMap((p) => p.cast));
  }
  return touched;
}

function opDeletePerf(show, payload) {
  const list = (Array.isArray(payload) ? payload : asArray(payload && payload.performances));
  const keys = new Set(list.map((p) => `${str(p && p.date)} ${str(p && p.time)}`).filter((k) => isHhmm(k.split(' ')[1])));
  if (!keys.size) return 0;
  const before = asArray(show.performances).length;
  show.performances = asArray(show.performances).filter((p) => !keys.has(`${p.date} ${p.time}`));
  /* 200차 — 지운 회차를 `excludedPerformances`에 남겨 아침 자동 수집이 같은 회차를
     다시 넣지 않게 한다(나골 12/23 14:00 빈 회차 재발 방지). */
  addExcludedPerfs(show, Array.from(keys));
  return before - show.performances.length;
}

/* 200차 — 삭제·제외 확정 회차 목록 유지 도우미 */
function addExcludedPerfs(show, keys) {
  const set = new Set(asArray(show.excludedPerformances).map((v) => String(v || '').trim()).filter(Boolean));
  for (const k of keys) if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(String(k))) set.add(k);
  if (set.size) show.excludedPerformances = Array.from(set).sort();
}

function removeExcludedPerf(show, keys) {
  if (!asArray(show.excludedPerformances).length) return;
  const drop = new Set(keys.map(String));
  const left = asArray(show.excludedPerformances).map((v) => String(v || '').trim()).filter((k) => k && !drop.has(k));
  if (left.length) show.excludedPerformances = Array.from(new Set(left)).sort();
  else delete show.excludedPerformances;
}

/* 요청함 승인 — 승인한 공지 주소를 그 작품의 `notices` 에 남긴다.
   `catalog/notice-index.json` 이 이 주소들을 중복 검사에 쓰므로, 같은 공지를
   다시 제보하면 서버가 "이미 공용 DB 에 있다"고 걸러 준다. */
function opRequestApproved(show, payload) {
  const p = payload && typeof payload === 'object' ? payload : {};
  const url = /^https?:\/\//i.test(str(p.noticeUrl)) ? str(p.noticeUrl) : '';
  if (!url) return 0;
  const notices = asArray(show.notices).filter((n) => n && typeof n === 'object');
  if (notices.some((n) => str(n.url) === url)) return 0;
  notices.push({
    url,
    kind: 'request',
    requestId: str(p.requestId).slice(0, 80),
    category: str(p.category).slice(0, 40),
    memo: str(p.memo).slice(0, 200),
    approvedAt: str(p.approvedAt) || new Date().toISOString(),
  });
  show.notices = notices;
  return 1;
}

/* ── 패치 하나 적용 ────────────────────────────────────────────────── */
/* 작품을 못 찾았을 때 **새로 만들지 않는** op — 지우기·승인 기록은
   내용이 없으니 제목만 있는 빈 작품을 카탈로그에 만들면 안 된다. */
const NO_CREATE_OPS = ['delete_event', 'delete_perf', 'request_approved'];

function applyPatch(shows, patch) {
  const op = str(patch.op);
  if (!OP_LABEL[op]) throw new Error(`알 수 없는 op 입니다: ${op || '(없음)'}`);
  const found = findShow(shows, patch);
  if (!found && NO_CREATE_OPS.includes(op)) {
    console.log(`  ⏭ ${str(patch.showTitle) || str(patch.showSlug)} — 공용 DB 에 없는 작품이라 ${OP_LABEL[op]}을(를) 건너뜁니다.`);
    return { op, title: str(patch.showTitle), slug: '', created: false, changed: false, skipped: true, note: '작품 없음 — 건너뜀' };
  }
  const show = found || newShowEntry(shows, patch);
  if (!found) {
    if (!str(patch.showTitle).trim()) throw new Error('새 작품을 만들 작품명이 없습니다.');
    shows.push(show);
  }
  const before = JSON.stringify(show);
  let note = '';
  if (op === 'upsert_show') {
    const changed = opUpsertShow(show, patch.payload);
    note = changed.length ? `${changed.length}개 칸(${changed.slice(0, 6).join('·')}${changed.length > 6 ? '…' : ''})` : '바뀐 값 없음';
  } else if (op === 'upsert_events') {
    const touched = opUpsertEvents(show, patch.payload);
    note = `이벤트 ${touched.length}건`;
  } else if (op === 'delete_event') {
    note = `이벤트 ${opDeleteEvent(show, patch.payload)}건 삭제`;
  } else if (op === 'upsert_perfs') {
    note = `회차 ${opUpsertPerfs(show, patch.payload)}건`;
  } else if (op === 'delete_perf') {
    note = `회차 ${opDeletePerf(show, patch.payload)}건 삭제`;
  } else if (op === 'request_approved') {
    note = opRequestApproved(show, patch.payload) ? '승인 공지 주소 기록' : '이미 기록된 공지';
  }
  const changed = JSON.stringify(show) !== before;
  if (changed) {
    show.updatedAt = str(patch.createdAt) || new Date().toISOString();
    if (!show.id) show.id = `show_cat_${show.slug}`;
  }
  return { op, title: str(show.title), slug: str(show.slug), created: !found, changed, note };
}

/* ── 실행 ──────────────────────────────────────────────────────────── */
function readPatches() {
  if (!fs.existsSync(PATCH_DIR)) return [];
  return fs.readdirSync(PATCH_DIR)
    .filter((name) => name.endsWith('.json'))
    .sort()
    .map((name) => ({ name, file: path.join(PATCH_DIR, name) }));
}

function main() {
  const write = process.argv.includes('--write');
  const dryRun = !write;
  const catalog = JSON.parse(fs.readFileSync(SHOWS_PATH, 'utf8'));
  const shows = asArray(catalog.shows);
  if (!shows.length) {
    console.error('shows.json 형식이 달라요 — 중단합니다.');
    process.exit(1);
  }

  const files = readPatches();
  if (!files.length) {
    console.log('적용할 패치가 없습니다.');
    return;
  }

  const applied = [];
  const failed = [];
  for (const { name, file } of files) {
    let patch;
    try {
      patch = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (!patch || typeof patch !== 'object') throw new Error('패치 파일이 비어 있습니다.');
      const result = applyPatch(shows, patch);
      applied.push({ name, ...result });
      console.log(`✔ ${name} — ${result.op} · ${result.title}${result.created ? ' (새 작품)' : ''} · ${result.note}`);
    } catch (err) {
      failed.push({ name, file, patch, message: (err && err.message) || String(err) });
      console.error(`✘ ${name} — ${(err && err.message) || err}`);
    }
  }

  console.log('');
  console.log(`패치 ${applied.length}건 적용${failed.length ? ` · 실패 ${failed.length}건` : ''}`);

  if (dryRun) {
    console.log('(--dry-run — 파일을 쓰지 않았습니다)');
    if (failed.length) process.exit(2);
    return;
  }

  /* 실패한 패치는 `catalog/patch-errors/` 로 옮긴다 — 같은 자리에 남겨 두면
     Actions 가 매번 같은 오류로 멈춘다(원인을 볼 수 있게 내용은 남긴다). */
  if (failed.length) {
    fs.mkdirSync(ERROR_DIR, { recursive: true });
    for (const item of failed) {
      fs.writeFileSync(
        path.join(ERROR_DIR, `${item.name.replace(/\.json$/, '')}.log.json`),
        `${JSON.stringify({ file: item.name, failedAt: new Date().toISOString(), error: item.message, patch: item.patch || null }, null, 2)}\n`,
        'utf8',
      );
      fs.unlinkSync(item.file);
    }
  }

  if (applied.some((a) => a.changed)) {
    catalog.shows = shows;
    catalog.lastAdminPatchAt = new Date().toISOString();
    fs.writeFileSync(SHOWS_PATH, `${JSON.stringify(catalog, null, 2)}\n`, 'utf8');
    console.log('catalog/shows.json 을 고쳤습니다.');
  } else {
    console.log('shows.json 에 바뀐 내용이 없습니다(값이 이미 같습니다).');
  }

  for (const item of applied) fs.unlinkSync(path.join(PATCH_DIR, item.name));
  console.log(`처리한 패치 파일 ${applied.length}개를 지웠습니다.`);
  /* 실패한 패치는 `catalog/patch-errors/` 에 남기고 **여기서 멈추지 않는다** —
     여기서 0 아닌 값으로 끝나면 워크플로의 커밋 단계가 통째로 건너뛰져,
     같이 들어온 정상 패치까지 반영되지 않는다. */
  if (failed.length) {
    console.log(`⚠ 일부 패치를 적용하지 못했습니다(${failed.length}건) — catalog/patch-errors/ 확인`);
  }
}

main();
