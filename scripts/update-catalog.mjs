#!/usr/bin/env node
/* =========================================================================
   연뮤 정산판 v2 — 공용 카탈로그 점검·갱신 스크립트 (3단계)
   -------------------------------------------------------------------------
   `catalog/shows.json` 은 작품의 공식 공연 정보만 담는 공용 파일이다.
   이 스크립트는 그 파일을 **깨뜨리지 않고** 다음을 보장한다.

     1) 스키마 검증 — 날짜·시간 형식, 필수 항목, 공식 링크 주소 형식
     2) 포스터 파일 확인 — catalog/posters/* 가 실제로 있고 가벼운지(≤400KB)
     3) 값 정규화 — 회차 정렬·중복 제거, 이벤트 날짜 정렬
     4) (선택) 공식 링크 응답 확인 — 실패는 경고만 (사이트가 봇을 막는 경우가 있음)
     5) 내용이 바뀐 경우에만 파일을 다시 쓴다 (generatedAt 만 바뀌는 커밋 방지)

   쓰임
     node scripts/update-catalog.mjs            # 검증 + 정규화 + (필요하면) 저장
     node scripts/update-catalog.mjs --check    # 검증만 (실패 시 exit 1, 저장 없음)
     node scripts/update-catalog.mjs --no-links # 네트워크 확인 생략
   ========================================================================= */

import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
/* 공용 극장 좌석배치도(catalog/venues.json) 연결·검증 */
import { VENUES_SCHEMA, validateVenues, linkShowVenues, venueById } from '../js/venues.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const CATALOG_PATH = process.env.CATALOG_PATH || path.join(ROOT, 'catalog', 'shows.json');
const VENUES_PATH = process.env.VENUES_PATH || path.join(ROOT, 'catalog', 'venues.json');
const SCHEMA = 2;
const MAX_POSTER_BYTES = 400 * 1024;

const argv = new Set(process.argv.slice(2));
const CHECK_ONLY = argv.has('--check');
const SKIP_LINKS = argv.has('--no-links') || process.env.CATALOG_SKIP_LINKS === '1';

const problems = [];
const warnings = [];
const notes = [];
let VENUES = [];

const fail = (msg) => problems.push(msg);
const warn = (msg) => warnings.push(msg);

/* ── 공용 극장 좌석배치도 읽기 ─────────────────────────────────────── */
function loadVenues() {
  if (!fs.existsSync(VENUES_PATH)) {
    warn('catalog/venues.json 이 없습니다 — 극장 좌석배치도를 자동으로 붙이지 못합니다.');
    return [];
  }
  try {
    const data = JSON.parse(fs.readFileSync(VENUES_PATH, 'utf8'));
    if (Number(data.schemaVersion || 0) > VENUES_SCHEMA) fail(`venues.json: schemaVersion ${data.schemaVersion} 은 이 스크립트가 모르는 형식입니다.`);
    validateVenues(data);
    notes.push(`극장 좌석배치도 ${data.venues.length}곳 (catalog/venues.json)`);
    return asArray(data.venues);
  } catch (err) {
    fail(`venues.json: ${err && err.message ? err.message : err}`);
    return [];
  }
}

/* ── 검증 도우미 ──────────────────────────────────────────────────── */
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) && !Number.isNaN(new Date(`${v}T00:00:00`).getTime());
const isTime = (v) => /^\d{2}:\d{2}$/.test(String(v || ''));
const isHttp = (v) => /^https?:\/\//i.test(String(v || ''));
const asArray = (v) => (Array.isArray(v) ? v : []);

function validate(data) {
  if (!data || typeof data !== 'object') return fail('카탈로그 파일을 읽을 수 없습니다.');  if (data.kind && data.kind !== 'show-catalog') fail('kind 가 show-catalog 가 아닙니다.');
  if (Number(data.schemaVersion || 0) > SCHEMA) fail(`schemaVersion ${data.schemaVersion} 은 이 스크립트가 모르는 형식입니다.`);
  const shows = asArray(data.shows);
  if (!shows.length) fail('shows 가 비어 있습니다.');
  const slugs = new Set();
  for (const s of shows) {
    const tag = s && s.slug ? s.slug : '(slug 없음)';
    if (!s || typeof s !== 'object') { fail('show 항목이 객체가 아닙니다.'); continue; }
    if (!s.slug) fail(`${tag}: slug 가 없습니다.`);
    if (slugs.has(s.slug)) fail(`${tag}: slug 가 중복됩니다.`);
    slugs.add(s.slug);
    if (!s.title) fail(`${tag}: title 이 없습니다.`);
    if (!s.venue) warn(`${tag}: venue 가 비어 있습니다.`);
    if (s.venueId != null && typeof s.venueId !== 'string') fail(`${tag}: venueId 형식이 올바르지 않습니다.`);
    else if (s.venueId && VENUES.length && !venueById(VENUES, s.venueId)) fail(`${tag}: venueId '${s.venueId}' 가 catalog/venues.json 에 없습니다.`);
    if (s.periodStart && !isDate(s.periodStart)) fail(`${tag}: periodStart 형식 오류 (${s.periodStart})`);
    if (s.periodEnd && !isDate(s.periodEnd)) fail(`${tag}: periodEnd 형식 오류 (${s.periodEnd})`);
    if (s.periodStart && s.periodEnd && s.periodEnd < s.periodStart) fail(`${tag}: periodEnd 가 periodStart 보다 앞입니다.`);
    if (s.runtimeMin != null && !(Number(s.runtimeMin) > 0)) fail(`${tag}: runtimeMin 이 올바르지 않습니다.`);
    if (s.posterUrl && !/^\.\/catalog\/posters\/[\w.-]+$/.test(s.posterUrl) && !isHttp(s.posterUrl)) {
      fail(`${tag}: posterUrl 은 ./catalog/posters/… 또는 https 주소여야 합니다 (${s.posterUrl})`);
    }
    for (const link of asArray(s.officialLinks)) {
      if (!isHttp(link.url)) fail(`${tag}: 공식 링크 주소 오류 (${link.url})`);
      if (!link.label) warn(`${tag}: 공식 링크 라벨이 없습니다 (${link.url})`);
    }
    const seenPerf = new Set();
    for (const p of asArray(s.performances)) {
      if (!isDate(p.date)) fail(`${tag}: 회차 날짜 오류 (${p.date})`);
      if (!isTime(p.time)) fail(`${tag}: 회차 시간 오류 (${p.time})`);
      const key = `${p.date} ${p.time}`;
      if (seenPerf.has(key)) warn(`${tag}: 회차 중복 (${key}) — 정리합니다`);
      seenPerf.add(key);
      for (const name of asArray(p.cast)) if (!String(name).trim()) fail(`${tag}/${key}: 빈 배우 이름`);
    }
    for (const e of asArray(s.events)) {
      const eTag = `${tag}/${e.title || '(제목 없음)'}`;
      if (!e.id) fail(`${eTag}: 이벤트 id 가 없습니다.`);
      if (!e.title) fail(`${tag}: 이벤트 제목이 없습니다.`);
      if (!asArray(e.dates).length) fail(`${eTag}: 이벤트 날짜가 없습니다.`);
      for (const d of asArray(e.dates)) if (!isDate(d)) fail(`${eTag}: 이벤트 날짜 오류 (${d})`);
      if (e.url && !isHttp(e.url)) fail(`${eTag}: 원문 링크 주소 오류 (${e.url})`);
      if (!e.url) warn(`${eTag}: 원문 링크가 없습니다 — 앱에서 '원문 링크 없음'으로 표시됩니다.`);
      const checkSourceUrl = typeof e.sourceUrl === 'string' ? e.sourceUrl.trim() : (e.sourceUrl == null ? '' : String(e.sourceUrl));
      if (checkSourceUrl && !isHttp(checkSourceUrl)) warn(`${eTag}: sourceUrl 주소 오류 (${checkSourceUrl}) — 정규화 때 정리합니다`);
      /* v3 · 29차 — 회차 한정(session·times·startTime·endTime) 필드 형식 검사 */
      if (e.session != null && !['matinee', 'evening'].includes(String(e.session))) fail(`${eTag}: session 은 matinee 또는 evening 이어야 합니다 (${e.session})`);
      if (e.times != null) {
        if (!Array.isArray(e.times)) fail(`${eTag}: times 는 배열이어야 합니다`);
        else for (const t of e.times) if (!isTime(t)) fail(`${eTag}: times 값은 HH:MM 이어야 합니다 (${t})`);
      }
      for (const k of ['startTime', 'endTime']) {
        if (e[k] != null && !isTime(e[k])) fail(`${eTag}: ${k} 은 HH:MM 이어야 합니다 (${e[k]})`);
      }
      /* v3 · 29차 — 재발 방지 가드: '낮공·밤공' 회차 한정 텍스트가 있는데 회차 지정 필드가 모두 비어 있으면 경고.
         '전 회차' 적용 이벤트는 회차 한정이 아니므로 제외한다.
         (2026-12-25 〈수레바퀴 아래서〉 12/25 낮공/밤공 이벤트가 session·times 없이 들어와
          낮공 관극 카드에 밤공 이벤트가 함께 뜨던 문제의 재발을 막는다.) */
      const evText = `${e.title || ''} ${e.timeText || ''} ${e.desc || ''}`;
      const hasSessionField = (Array.isArray(e.times) && e.times.length > 0)
        || (typeof e.session === 'string' && e.session.trim() !== '')
        || (typeof e.startTime === 'string' && e.startTime.trim() !== '')
        || (typeof e.endTime === 'string' && e.endTime.trim() !== '');
      if (/낮\s?공|밤\s?공/.test(evText) && !/전\s?회차/.test(evText) && !hasSessionField) {
        warn(`${eTag}: '낮공·밤공' 회차 한정 텍스트가 있는데 session·times·startTime·endTime 이 비어 있습니다`);
      }
    }
    if (s.schedule && s.schedule.sourceUrl && !isHttp(s.schedule.sourceUrl)) fail(`${tag}: schedule.sourceUrl 오류`);

    /* 배역·나이 메타데이터 (스키마 2) */
    if (s.castRoles != null) {
      if (typeof s.castRoles !== 'object' || Array.isArray(s.castRoles)) fail(`${tag}: castRoles 는 {배역: [배우]} 객체여야 합니다.`);
      else {
        const known = new Set(asArray(s.cast).map((n) => String(n).trim()));
        for (const [role, actors] of Object.entries(s.castRoles)) {
          if (!role) fail(`${tag}: castRoles 에 빈 배역 이름이 있습니다.`);
          if (!asArray(actors).length) warn(`${tag}/${role}: 배우가 없습니다.`);
          for (const a of asArray(actors)) {
            if (known.size && !known.has(String(a).trim())) warn(`${tag}/${role}: cast 목록에 없는 배우 (${a})`);
          }
        }
      }
    }
    if (s.actorBirthYear != null) {
      if (typeof s.actorBirthYear !== 'object' || Array.isArray(s.actorBirthYear)) fail(`${tag}: actorBirthYear 는 {배우: 연도} 객체여야 합니다.`);
      else {
        for (const [name, year] of Object.entries(s.actorBirthYear)) {
          if (!(Number(year) > 1900 && Number(year) < 2030)) fail(`${tag}/${name}: actorBirthYear 범위 오류 (${year})`);
        }
      }
    }
    /* 200차 — 삭제·제외 확정된 회차 목록("YYYY-MM-DD HH:MM" 배열) */
    if (s.excludedPerformances != null) {
      if (!Array.isArray(s.excludedPerformances)) fail(`${tag}: excludedPerformances 는 배열이어야 합니다.`);
      else for (const k of s.excludedPerformances) {
        if (!isDate(String(k).split(' ')[0]) || !isTime(String(k).split(' ')[1])) warn(`${tag}: excludedPerformances 형식 오류 (${k}) — 정리합니다`);
      }
    }
  }
}

/* ── 정규화 ───────────────────────────────────────────────────────── */
const cmpPerf = (a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`);

export function normalize(data) {
  const out = { ...data, schemaVersion: SCHEMA, app: data.app || 'yeonmyu-board-v2', kind: 'show-catalog' };
  out.shows = asArray(data.shows).map((s) => {
    /* 200차 — 삭제·제외 확정된 회차(`excludedPerformances`)는 자동 수집이 다시 넣어도
       정규화에서 지운다. 나골 2026-12-23 14:00(티켓 오픈 시각을 회차로 오인)처럼
       원본에 계속 남아 있는 유령 회차가 매일 되살아나는 것을 마지막으로 막는 자리다. */
    const excluded = new Set(asArray(s.excludedPerformances)
      .map((v) => String(v || '').trim())
      .filter((k) => /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(k)));
    const perfMap = new Map();
    for (const p of asArray(s.performances)) {
      if (!isDate(p.date) || !isTime(p.time)) continue;
      const key = `${p.date} ${p.time}`;
      if (excluded.has(key)) continue;
      if (perfMap.has(key)) continue;
      /* 고정 화이트리스트로 재조립하면 새로 붙는 필드(customPerf 등)가 지워진다.
         기존 필드는 전부 보존하되, 아래 표준 필드만 정리한다. */
      const row = {
        ...p,
        date: p.date,
        time: p.time,
        cast: asArray(p.cast).map((n) => String(n).trim()).filter(Boolean),
      };
      /* 회차 note(전관·첫공/막공 등 태그)는 정규화에서 빠뜨리지 않는다.
         문자열이 아니거나 trim 후 비어 있으면 제거한다. */
      if (typeof p.note === 'string' && p.note.trim()) row.note = p.note.trim();
      else delete row.note;
      perfMap.set(key, row);
    }
    const events = asArray(s.events).map((e) => {
      const dates = Array.from(new Set(asArray(e.dates).filter(isDate))).sort();
      /* 고정 화이트리스트로 재조립하면 times·images·sourceLabel·category·excludedDates 같은
         새 필드가 지워진다. 기존 필드는 전부 보존하되 표준 필드만 정리한다. */
      const row = {
        ...e,
        id: e.id,
        title: e.title,
        place: e.place || '',
        timeText: e.timeText || '',
        desc: e.desc || '',
        url: e.url || '',
        dates,
        dateStart: isDate(e.dateStart) ? e.dateStart : dates[0] || '',
        dateEnd: isDate(e.dateEnd) ? e.dateEnd : dates[dates.length - 1] || '',
      };
      /* 이벤트 원문 출처(sourceUrl)는 정규화에서 빠뜨리지 않는다.
         빈 문자열·비-URL(javascript: 등)처럼 명백히 잘못된 값만 버린다. */
      const sourceUrl = typeof e.sourceUrl === 'string' ? e.sourceUrl.trim() : '';
      if (isHttp(sourceUrl)) row.sourceUrl = sourceUrl;
      else delete row.sourceUrl;
      return row;
    }).sort((a, b) => String(a.dateStart).localeCompare(String(b.dateStart)) || String(a.title).localeCompare(String(b.title), 'ko'));

    const cast = [];
    for (const p of perfMap.values()) for (const n of p.cast) if (!cast.includes(n)) cast.push(n);
    const nextShow = {
      ...s,
      aliases: Array.isArray(s.aliases) ? Array.from(new Set(s.aliases.filter(Boolean))) : [],
      cast: Array.from(new Set([...asArray(s.cast), ...cast])),
      performances: Array.from(perfMap.values()).sort(cmpPerf),
      events,
    };
    const excludedList = Array.from(excluded).sort();
    if (excludedList.length) nextShow.excludedPerformances = excludedList;
    else delete nextShow.excludedPerformances;
    return nextShow;
  });
  return out;
}

/* ── 포스터 파일 ──────────────────────────────────────────────────── */
function checkPosters(data) {
  for (const s of asArray(data.shows)) {
    const url = s.posterUrl || '';
    if (!url) { warn(`${s.slug}: 포스터가 없습니다 (앱에서 작품명 배지로 표시).`); continue; }
    if (isHttp(url)) continue;
    const file = path.join(ROOT, url.replace(/^\.\//, ''));
    if (!fs.existsSync(file)) { fail(`${s.slug}: 포스터 파일이 없습니다 (${url})`); continue; }
    const size = fs.statSync(file).size;
    if (size > MAX_POSTER_BYTES) warn(`${s.slug}: 포스터가 큽니다 (${Math.round(size / 1024)}KB) — 480px 이하로 줄이세요.`);
    const head = fs.readFileSync(file).subarray(0, 4);
    const isJpeg = head[0] === 0xff && head[1] === 0xd8;
    const isPng = head[0] === 0x89 && head.toString('ascii', 1, 4) === 'PNG';
    if (!isJpeg && !isPng) fail(`${s.slug}: 포스터 파일이 JPEG/PNG 가 아닙니다 (${url})`);
    notes.push(`포스터 ${s.slug}: ${url} · ${Math.round(size / 1024)}KB`);
  }
}

/* ── 링크 응답 확인 (경고만) ──────────────────────────────────────── */
function probe(url, { timeoutMs = 8000 } = {}) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (result) => { if (!settled) { settled = true; resolve(result); } };
    try {
      const lib = url.startsWith('http:') ? http : https;
      const req = lib.request(url, {
        method: 'GET',
        headers: { 'User-Agent': 'yeonmyu-board-catalog-check/1.0 (+https://github.com/imurdemian/yeonmyu-board)', Range: 'bytes=0-1024' },
        timeout: timeoutMs,
      }, (res) => {
        res.resume();
        done({ status: res.statusCode, location: res.headers.location || '' });
      });
      req.on('timeout', () => { req.destroy(); done({ status: 0, error: 'timeout' }); });
      req.on('error', (err) => done({ status: 0, error: err.code || err.message }));
      req.end();
    } catch (err) {
      done({ status: 0, error: err.message });
    }
  });
}

async function checkLinks(data) {
  const urls = new Set();
  for (const s of asArray(data.shows)) {
    for (const l of asArray(s.officialLinks)) if (isHttp(l.url)) urls.add(l.url);
    if (s.schedule && isHttp(s.schedule.sourceUrl)) urls.add(s.schedule.sourceUrl);
    for (const e of asArray(s.events)) if (isHttp(e.url)) urls.add(e.url);
  }
  const list = Array.from(urls);
  // 사이트에 부담을 주지 않도록 한 번에 하나씩, 짧게
  for (const url of list) {
    const res = await probe(url);
    const ok = res.status >= 200 && res.status < 400;
    if (!ok) warn(`링크 응답 ${res.status || res.error}: ${url} (사이트가 봇을 막으면 실제 브라우저에서는 열릴 수 있습니다)`);
    await new Promise((r) => setTimeout(r, 250));
  }
  notes.push(`링크 ${list.length}개 확인${SKIP_LINKS ? ' (생략됨)' : ''}`);
}

/* ── 실행 ─────────────────────────────────────────────────────────── */
function summary() {
  const lines = [];
  lines.push('## 공용 카탈로그 점검');
  lines.push('');
  lines.push(`- 파일: \`${path.relative(ROOT, CATALOG_PATH)}\``);
  lines.push(`- 문제: **${problems.length}** · 경고: ${warnings.length}`);
  if (problems.length) {
    lines.push('', '### 문제');
    for (const p of problems) lines.push(`- ${p}`);
  }
  if (warnings.length) {
    lines.push('', '### 경고');
    for (const w of warnings.slice(0, 40)) lines.push(`- ${w}`);
    if (warnings.length > 40) lines.push(`- … 외 ${warnings.length - 40}건`);
  }
  return lines.join('\n');
}

async function main() {
  if (!fs.existsSync(CATALOG_PATH)) {
    console.error(`카탈로그 파일이 없습니다: ${CATALOG_PATH}`);
    process.exit(2);
  }
  const raw = fs.readFileSync(CATALOG_PATH, 'utf8');
  let data;
  try {
    data = JSON.parse(raw);
  } catch (err) {
    console.error(`JSON 문법 오류: ${err.message}`);
    process.exit(2);
  }

  /* 공용 극장 좌석배치도를 먼저 읽어 두고(venueId 검증에 쓴다) 검증한다 */
  VENUES = loadVenues();
  validate(data);
  checkPosters(data);

  /* 비어 있는 venueId 만 채운다 */
  const venueLinked = linkShowVenues(data.shows, VENUES);
  if (venueLinked) notes.push(`극장 좌석배치도 연결 ${venueLinked}편`);

  const normalized = normalize(data);
  const contentOf = (d) => {
    const { generatedAt, ...rest } = d;
    return JSON.stringify(rest);
  };
  const changed = venueLinked > 0 || contentOf(normalized) !== contentOf(data);
  const shows = asArray(normalized.shows);
  const perfCount = shows.reduce((n, s) => n + asArray(s.performances).length, 0);
  const evCount = shows.reduce((n, s) => n + asArray(s.events).length, 0);

  if (!CHECK_ONLY && !problems.length && !SKIP_LINKS) await checkLinks(normalized);

  if (problems.length) {
    console.error(summary());
    console.error(`\n카탈로그 점검 실패 — ${problems.length}건. 파일을 고치기 전에는 배포하지 않습니다.`);
    process.exit(1);
  }

  if (CHECK_ONLY) {
    console.log(summary());
    console.log(`\n점검 통과 — 작품 ${shows.length} · 회차 ${perfCount} · 이벤트 ${evCount}${changed ? ' (정규화가 필요한 상태)' : ''}${venueLinked ? ` · 극장 연결 ${venueLinked}편 필요` : ''}`);
    process.exit(0);
  }

  if (changed) {
    const next = { ...normalized, generatedAt: new Date().toISOString() };
    fs.writeFileSync(CATALOG_PATH, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
    console.log(summary());
    console.log(`\n정규화해서 저장했습니다 — 작품 ${shows.length} · 회차 ${perfCount} · 이벤트 ${evCount}`);
  } else {
    console.log(summary());
    console.log(`\n변경 없음 — 작품 ${shows.length} · 회차 ${perfCount} · 이벤트 ${evCount} (파일을 건드리지 않았습니다)`);
  }

  if (process.env.GITHUB_STEP_SUMMARY) {
    try { fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary()}\n`); } catch (_) { /* 요약은 없어도 된다 */ }
  }
}

/* 단위 테스트에서 normalize()를 import 할 때는 실행하지 않는다. */
const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  main().catch((err) => {
    console.error(err && err.stack ? err.stack : err);
    process.exit(2);
  });
}
