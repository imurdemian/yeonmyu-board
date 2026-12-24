#!/usr/bin/env node
/* =========================================================================
   연뮤 정산판 v2 — 공용 DB 제보 합치기 (10차 수정)
   -------------------------------------------------------------------------
   앱의 [📤 공용 DB에 제보하기]로 만든 JSON(또는 GitHub 이슈 본문)을 검사해서
   `catalog/shows.json` 에 **더하기만** 한다.

   지키는 것
     · 개인 기록(예매번호·좌석·금액·메모·후기·연락처)이 섞여 있으면 **거절**한다.
     · 기존 값은 덮어쓰지 않는다 — 빈 칸 채우기, 없는 회차·이벤트·링크 더하기만.
     · 형식이 어긋난 항목은 조용히 버리지 않고 몇 건을 왜 버렸는지 알려 준다.
     · 기본은 미리보기(dry-run). `--write` 를 줘야 파일을 쓴다.

   쓰임
     node scripts/merge-submission.mjs 제보.json                 # 미리보기
     node scripts/merge-submission.mjs 제보.json --write         # 합치기
     node scripts/merge-submission.mjs 이슈본문.md --write        # ```json 블록이 있으면 그걸 읽는다
     node scripts/merge-submission.mjs --issue=12 --write        # gh 로 이슈 본문을 가져와서
   ========================================================================= */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  parseShowShare, normalizeTitle, validateCatalog, SUBMISSION_KIND, SUBMISSION_REPO,
} from '../js/catalog.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(`--${name}`);
const valueOf = (name, fallback) => {
  const hit = argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const WRITE = flag('write');
const ALLOW_NEW = flag('new');
const QUIET = flag('quiet');
const CATALOG_PATH = valueOf('catalog', process.env.CATALOG_PATH || path.join(ROOT, 'catalog', 'shows.json'));
const ISSUE = valueOf('issue', '');
const inputPath = argv.find((a) => !a.startsWith('--'));

const PERSONAL_KEYS = new Set([
  'bookingNo', 'bookingno', 'booker', 'bookerPhone', 'bookerPhone4', 'phone', 'phone4', 'email',
  'seat', 'seats', 'seatItems', 'price', 'paid', 'memo', 'note_user', 'receiptImage', 'seatImage',
  'records', 'record', 'reviews', 'review', 'stars', 'transferKind', 'transferShare', 'coupon',
  'ticketType', 'vendor', 'myRecords', 'showTitleRecord', 'payment', 'card',
]);
const PHONE_RE = /01[016789][-\s.]?\d{3,4}[-\s.]?\d{4}/;
const BOOKING_RE = /\b[A-Z]{1,4}\d{8,}\b/;

const log = (...a) => { if (!QUIET) console.log(...a); };
const bad = (message) => { const err = new Error(message); err.code = 'submission_invalid'; throw err; };

/* ── 입력 읽기 ────────────────────────────────────────────────────── */
function readInput() {
  if (ISSUE) {
    const res = spawnSync('gh', ['issue', 'view', ISSUE, '--json', 'body,title', '-q', '.body', '-R', SUBMISSION_REPO], { encoding: 'utf8' });
    if (res.status !== 0) bad(`이슈 #${ISSUE} 본문을 가져오지 못했습니다: ${(res.stderr || '').trim().slice(0, 200)}`);
    return { text: res.stdout, from: `이슈 #${ISSUE}` };
  }
  if (!inputPath) bad('제보 JSON 파일이나 GitHub 이슈 번호(--issue=12)를 주세요.');
  if (!fs.existsSync(inputPath)) bad(`파일이 없습니다: ${inputPath}`);
  return { text: fs.readFileSync(inputPath, 'utf8'), from: inputPath };
}

function extractJson(text) {
  const raw = String(text || '');
  const trimmed = raw.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try { return JSON.parse(trimmed); } catch (_) { /* 아래에서 코드블록을 찾는다 */ }
  }
  const fence = raw.match(/```json\s*([\s\S]*?)```/i);
  if (fence) {
    try { return JSON.parse(fence[1]); } catch (err) { bad(`이슈 본문의 JSON을 읽지 못했습니다: ${err.message}`); }
  }
  bad('JSON을 찾지 못했습니다. 앱에서 [공용 DB에 제보하기]로 만든 JSON이거나 그 JSON이 담긴 이슈 본문이어야 합니다.');
  return null;
}

/* ── 개인 정보 점검 ───────────────────────────────────────────────── */
function checkPrivacy(payload) {
  const hits = [];
  const walk = (value, trail) => {
    if (value == null) return;
    if (Array.isArray(value)) { value.forEach((v, i) => walk(v, `${trail}[${i}]`)); return; }
    if (typeof value === 'object') {
      for (const [key, v] of Object.entries(value)) {
        if (PERSONAL_KEYS.has(key)) hits.push(`${trail}.${key}`);
        walk(v, `${trail}.${key}`);
      }
      return;
    }
    if (typeof value === 'string') {
      /* 주소 안의 숫자는 연락처·예매번호로 보지 않는다 (X 게시물 ID 등) */
      const text = value.replace(/https?:\/\/\S+/g, ' ');
      if (PHONE_RE.test(text)) hits.push(`${trail} (연락처로 보이는 값)`);
      if (BOOKING_RE.test(text)) hits.push(`${trail} (예매번호로 보이는 값)`);
    }
  };
  walk(payload, 'submission');
  return hits;
}

/* ── 병합 ─────────────────────────────────────────────────────────── */
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
const isTime = (v) => /^\d{2}:\d{2}$/.test(String(v || ''));
const isHttp = (v) => /^https?:\/\//i.test(String(v || ''));
const asArray = (v) => (Array.isArray(v) ? v : []);
const isEmpty = (v) => v == null || v === '' || (Array.isArray(v) && v.length === 0);
const cmpPerf = (a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`);

function castNamesOf(list) {
  return asArray(list).map((v) => String(typeof v === 'string' ? v : (v && v.name) || '').trim()).filter(Boolean);
}

function findTarget(shows, payload, parsed) {
  const s = payload.show || {};
  const byKopis = s.kopisId ? shows.find((x) => String(x.kopisId || '') === String(s.kopisId)) : null;
  if (byKopis) return { show: byKopis, how: `kopisId ${s.kopisId}` };
  const bySlug = s.slug ? shows.find((x) => x.slug === s.slug || x.id === `show_cat_${s.slug}`) : null;
  if (bySlug) return { show: bySlug, how: `slug ${s.slug}` };
  const want = normalizeTitle(s.title);
  const byTitle = shows.find((x) => normalizeTitle(x.title) === want);
  if (byTitle) return { show: byTitle, how: '작품명' };
  const byAlias = shows.find((x) => {
    const names = [x.shortTitle, ...asArray(x.aliases)].map(normalizeTitle);
    return names.includes(want) || names.some((n) => n && n === want);
  });
  if (byAlias) return { show: byAlias, how: '별칭' };
  return { show: null, how: '' };
}

function mergeInto(show, payload, parsed, changes, drops) {
  const s = payload.show || {};
  const fill = (key, value) => {
    if (isEmpty(show[key]) && !isEmpty(value)) { show[key] = value; changes.push(`${key} 채움`); }
  };
  fill('subtitle', s.subtitle);
  fill('shortTitle', s.shortTitle);
  fill('venue', s.venue);
  fill('periodStart', isDate(s.periodStart) ? s.periodStart : '');
  fill('periodEnd', isDate(s.periodEnd) ? s.periodEnd : '');
  fill('runtimeText', s.runtimeText);
  if (Number(s.runtimeMin) > 0) fill('runtimeMin', Number(s.runtimeMin));

  /* 공식 링크 — 주소가 같은 것은 건너뛰고 새 주소만 더한다 */
  const links = asArray(show.officialLinks).slice();
  const linkUrls = new Set(links.map((l) => l.url));
  for (const link of asArray(s.officialLinks)) {
    if (!link || !isHttp(link.url) || linkUrls.has(link.url)) continue;
    links.push({ label: String(link.label || link.url), url: String(link.url), kind: String(link.kind || 'link') });
    linkUrls.add(link.url);
    changes.push(`공식 링크 +${link.url}`);
  }
  if (links.length !== asArray(show.officialLinks).length) show.officialLinks = links;

  /* 출연진 — 기존 표기(문자열/객체)를 따른다 */
  const incomingCast = castNamesOf(s.cast);
  if (incomingCast.length) {
    const before = asArray(show.cast);
    const have = new Set(castNamesOf(before));
    const fresh = incomingCast.filter((n) => !have.has(n));
    if (fresh.length) {
      const isObj = before.length > 0 && typeof before[0] === 'object';
      show.cast = before.concat(fresh.map((n) => (isObj ? { name: n } : n)));
      changes.push(`출연진 +${fresh.length}명`);
    }
  }
  if (isEmpty(show.castRoles) && s.castRoles && typeof s.castRoles === 'object') {
    const roles = {};
    for (const [role, actors] of Object.entries(s.castRoles)) {
      const list = castNamesOf(actors);
      if (String(role).trim() && list.length) roles[String(role).trim()] = list;
    }
    if (Object.keys(roles).length) {
      show.castRoles = roles;
      if (isEmpty(show.roles)) show.roles = Object.keys(roles);
      changes.push('배역별 배우');
    }
  }

  /* 회차 — 없는 (날짜,시간)만 더한다. 200차 — 삭제·제외 확정된 회차는 다시 넣지 않는다. */
  const perfMap = new Map(asArray(show.performances).map((p) => [`${p.date} ${p.time}`, p]));
  const excludedPerf = new Set(asArray(show.excludedPerformances).map((v) => String(v || '').trim()).filter(Boolean));
  let addedPerf = 0;
  for (const p of asArray(s.performances)) {
    if (!isDate(p.date) || !isTime(p.time)) { drops.push(`회차 날짜·시간 형식 오류 (${p.date} ${p.time})`); continue; }
    const key = `${p.date} ${p.time}`;
    if (excludedPerf.has(key)) continue;
    if (perfMap.has(key)) continue;
    /* 회차 note(전관·첫공/막공 등 태그)는 정규화에서 빠뜨리지 않는다. */
    const note = typeof p.note === 'string' ? p.note.trim() : '';
    perfMap.set(key, {
      date: p.date, time: p.time, cast: castNamesOf(p.cast),
      ...(p.badge ? { badge: String(p.badge) } : {}),
      ...(note ? { note } : {}),
    });
    addedPerf += 1;
  }
  if (addedPerf) {
    show.performances = Array.from(perfMap.values()).sort(cmpPerf);
    changes.push(`회차 +${addedPerf}`);
  }

  /* 이벤트 — id 가 같거나 (제목+시작일)이 같으면 건너뛴다 */
  const events = asArray(show.events).slice();
  const ids = new Set(events.map((e) => e.id));
  const keys = new Set(events.map((e) => `${normalizeTitle(e.title)}|${e.dateStart || asArray(e.dates)[0] || ''}`));
  let addedEv = 0;
  for (const e of asArray(s.events)) {
    if (!e || !e.title) { drops.push('제목 없는 이벤트'); continue; }
    const dates = asArray(e.dates).filter(isDate).sort();
    if (!dates.length) { drops.push(`이벤트 날짜 없음: ${e.title}`); continue; }
    const key = `${normalizeTitle(e.title)}|${e.dateStart || dates[0]}`;
    if (ids.has(e.id) || keys.has(key)) continue;
    /* 이벤트 원문 출처(sourceUrl)는 정규화에서 빠뜨리지 않는다.
       빈 문자열·비-URL(javascript: 등)처럼 명백히 잘못된 값만 버린다. */
    const sourceUrl = typeof e.sourceUrl === 'string' ? e.sourceUrl.trim() : '';
    const row = {
      id: String(e.id || `ev_sub_${dates[0].replace(/-/g, '')}_${normalizeTitle(e.title).replace(/\s/g, '-').slice(0, 20)}`),
      title: String(e.title).slice(0, 80),
      place: String(e.place || '').slice(0, 60),
      timeText: String(e.timeText || '').slice(0, 60),
      desc: String(e.desc || '').slice(0, 800),
      url: isHttp(e.url) ? String(e.url) : '',
      ...(isHttp(sourceUrl) ? { sourceUrl } : {}),
      dates,
      dateStart: isDate(e.dateStart) ? e.dateStart : dates[0],
      dateEnd: isDate(e.dateEnd) ? e.dateEnd : dates[dates.length - 1],
    };
    if (row.url === '') drops.push(`원문 링크 없음: ${row.title}`);
    events.push(row);
    ids.add(row.id);
    keys.add(key);
    addedEv += 1;
  }
  if (addedEv) {
    show.events = events.sort((a, b) => String(a.dateStart).localeCompare(String(b.dateStart)) || String(a.title).localeCompare(String(b.title), 'ko'));
    changes.push(`이벤트 +${addedEv}`);
  }
  return changes;
}

function newShowFrom(payload, parsed) {
  const s = payload.show || {};
  const slug = String(s.slug || '').trim()
    || (s.kopisId ? `k-${String(s.kopisId).toLowerCase()}` : `user-${normalizeTitle(s.title).replace(/\s/g, '-').slice(0, 30)}`);
  const performances = asArray(s.performances).filter((p) => isDate(p.date) && isTime(p.time))
    .map((p) => {
      /* 회차 note(전관·첫공/막공 등 태그)는 정규화에서 빠뜨리지 않는다. */
      const note = typeof p.note === 'string' ? p.note.trim() : '';
      return {
        date: p.date, time: p.time, cast: castNamesOf(p.cast),
        ...(p.badge ? { badge: p.badge } : {}),
        ...(note ? { note } : {}),
      };
    })
    .sort(cmpPerf);
  const events = asArray(s.events).filter((e) => e && e.title && asArray(e.dates).filter(isDate).length)
    .map((e) => {
      const dates = asArray(e.dates).filter(isDate).sort();
      /* 이벤트 원문 출처(sourceUrl)는 정규화에서 빠뜨리지 않는다.
         빈 문자열·비-URL(javascript: 등)처럼 명백히 잘못된 값만 버린다. */
      const sourceUrl = typeof e.sourceUrl === 'string' ? e.sourceUrl.trim() : '';
      return {
        id: String(e.id || `ev_sub_${dates[0].replace(/-/g, '')}`),
        title: String(e.title), place: String(e.place || ''), timeText: String(e.timeText || ''),
        desc: String(e.desc || '').slice(0, 800), url: isHttp(e.url) ? e.url : '',
        ...(isHttp(sourceUrl) ? { sourceUrl } : {}),
        dates, dateStart: dates[0], dateEnd: dates[dates.length - 1],
      };
    });
  return {
    id: `show_cat_${slug}`,
    slug,
    origin: 'catalog',
    source: 'submission',
    title: String(s.title),
    subtitle: String(s.subtitle || ''),
    shortTitle: String(s.shortTitle || ''),
    aliases: asArray(s.aliases).map(String),
    venue: String(s.venue || ''),
    periodStart: isDate(s.periodStart) ? s.periodStart : '',
    periodEnd: isDate(s.periodEnd) ? s.periodEnd : '',
    ...(Number(s.runtimeMin) > 0 ? { runtimeMin: Number(s.runtimeMin) } : {}),
    ...(s.runtimeText ? { runtimeText: String(s.runtimeText) } : {}),
    posterUrl: '',
    officialLinks: asArray(s.officialLinks).filter((l) => l && isHttp(l.url))
      .map((l) => ({ label: String(l.label || l.url), url: String(l.url), kind: String(l.kind || 'link') })),
    roles: asArray(showRoles(s)),
    cast: castNamesOf(s.cast),
    ...(s.castRoles && typeof s.castRoles === 'object' ? { castRoles: s.castRoles } : {}),
    schedule: null,
    performances,
    events,
    updatedAt: new Date().toISOString(),
  };
}

function showRoles(s) {
  if (Array.isArray(s.roles) && s.roles.length) return s.roles;
  if (s.castRoles && typeof s.castRoles === 'object') return Object.keys(s.castRoles);
  return [];
}

/* ── 실행 ─────────────────────────────────────────────────────────── */
function main() {
  const input = readInput();
  const payload = extractJson(input.text);
  if (!payload || typeof payload !== 'object') bad('제보 내용이 비어 있습니다.');
  if (payload.kind && payload.kind !== SUBMISSION_KIND && payload.kind !== 'show-share') {
    bad(`이 파일은 제보·공유 형식이 아닙니다 (kind=${payload.kind}).`);
  }
  const privacy = checkPrivacy(payload);
  if (privacy.length) {
    bad(`개인 기록으로 보이는 항목이 있어 합치지 않습니다:\n  - ${privacy.slice(0, 10).join('\n  - ')}\n앱의 [공용 DB에 제보하기]로 다시 만들어 주세요.`);
  }
  const parsed = parseShowShare({ kind: 'show-share', show: { ...payload.show, events: payload.show.events || [] } });
  log(`제보 파일: ${input.from}`);
  log(`작품: ${payload.show.title}${payload.show.kopisId ? ` · kopisId ${payload.show.kopisId}` : ''}${payload.show.slug ? ` · slug ${payload.show.slug}` : ''}`);
  log(`담긴 것: 이벤트 ${asArray(payload.show.events).length}건 · 회차 ${asArray(payload.show.performances).length}건 · 공식 링크 ${asArray(payload.show.officialLinks).length}개`);

  if (!fs.existsSync(CATALOG_PATH)) bad(`카탈로그 파일이 없습니다: ${CATALOG_PATH}`);
  const catalog = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8'));
  validateCatalog(catalog);
  const shows = catalog.shows;

  const { show: target, how } = findTarget(shows, payload, parsed);
  const changes = [];
  const drops = [];
  if (target) {
    log(`→ 기존 작품에 합칩니다: ${target.title} (${how})`);
    mergeInto(target, payload, parsed, changes, drops);
    if (!changes.length) log('바뀌는 내용이 없습니다 — 이미 다 들어 있어요.');
  } else if (ALLOW_NEW) {
    const created = newShowFrom(payload, parsed);
    shows.push(created);
    changes.push('새 작품 추가');
    log(`→ 카탈로그에 없는 작품이라 새로 넣습니다: ${created.title} (${created.slug})`);
  } else {
    log('→ 카탈로그에서 이 작품을 찾지 못했습니다. 새 작품으로 넣으려면 --new 를 붙여 주세요.');
    process.exitCode = 4;
    return;
  }

  for (const c of changes) log(`  + ${c}`);
  if (drops.length) {
    log(`  · 건너뛴 항목 ${drops.length}건`);
    for (const d of drops.slice(0, 10)) log(`    - ${d}`);
  }

  if (!changes.length) return;
  if (!WRITE) {
    log('\n(미리보기) 파일을 쓰지 않았습니다. 실제로 합치려면 --write 를 붙여 주세요.');
    return;
  }
  validateCatalog(catalog);
  catalog.generatedAt = new Date().toISOString();
  fs.writeFileSync(CATALOG_PATH, `${JSON.stringify(catalog, null, 2)}\n`, 'utf8');
  log(`\n카탈로그 저장 — ${path.relative(ROOT, CATALOG_PATH)} (작품 ${shows.length}편)`);
}

try {
  main();
} catch (err) {
  console.error(`\n합치지 못했습니다: ${err && err.message ? err.message : err}`);
  process.exit(err && err.code === 'submission_invalid' ? 2 : 3);
}
