#!/usr/bin/env node
/* =========================================================================
   연뮤 정산판 v2 — 예매처·공식 페이지 부분 자동 수집 (10차 수정)
   -------------------------------------------------------------------------
   `catalog/shows.json` 의 작품 중 **공개 접근이 가능한 공식 페이지**에서
   회차별 캐스팅과 공식 이벤트를 확인해 카탈로그를 보강한다.

   KOPIS 에는 없는 것(날짜별 캐스팅·이벤트 공지)을 조금이라도 채우는 것이 목적이다.
   KOPIS 가 이미 주는 기본 정보(제목·기간·공연장·포스터)는 **비어 있을 때만** 채운다.

   안전 원칙
     · 예매처가 봇을 막으면(403·429) 그 작품만 건너뛰고 실패로 끝내지 않는다.
     · 타임아웃·JS 전용 페이지(글자가 없는 SPA)도 '건너뜀'으로 기록만 한다.
     · **기존 값을 덮어쓰지 않는다** — 빈 칸 채우기, 없는 회차/이벤트 더하기만 한다.
     · 글자가 아니라 이미지로만 올린 캐스팅표는 읽을 수 없다(앱의 OCR·제보 기능이 맡는다).
     · 요청은 한 번에 하나씩, 사이에 간격을 둔다(사이트에 부담을 주지 않는다).

   쓰임
     node scripts/sync-extras.mjs                 # 실제로 보강
     node scripts/sync-extras.mjs --dry-run       # 무엇이 바뀔지만 확인
     node scripts/sync-extras.mjs --only=intra,agatha
     node scripts/sync-extras.mjs --max=5 --verbose
   ========================================================================= */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCastSchedule, validateNoticeForShow } from '../js/notice-parse.js';
/* 공용 극장 좌석배치도 연결 · 공지가 다른 작품 것인지 검증 */
import { matchVenue, linkShowVenues, validateVenues } from '../js/venues.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const CATALOG_PATH = process.env.CATALOG_PATH || path.join(ROOT, 'catalog', 'shows.json');
const VENUES_PATH = process.env.VENUES_PATH || path.join(ROOT, 'catalog', 'venues.json');
const PRODUCERS_PATH = process.env.PRODUCERS_PATH || path.join(ROOT, 'catalog', 'producers.json');

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(`--${name}`);
const valueOf = (name, fallback) => {
  const hit = argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const DRY_RUN = flag('dry-run');
const VERBOSE = flag('verbose');
const ONLY = valueOf('only', '').split(',').map((s) => s.trim()).filter(Boolean);
const MAX_SHOWS = Math.max(1, Number(valueOf('max', 40)) || 40);
/* 29차 — 예매처 어댑터가 늘어 요청 수가 늘었다. 한 번에 쓰는 시간을 정해 두고,
   넘으면 그 자리에서 멈춘다(워크플로 타임아웃·차단을 피한다). */
const BUDGET_MS = Math.max(30, Number(valueOf('budget', 240)) || 240) * 1000;
/* 회차별 출연진 조회 상한(작품당). 기본 0 = 끔.
   2026-12-15 실측 — NOL 의 `remaining-seats`(회차별 출연진) 주소는 브라우저·curl
   에서는 200 이지만 **Node 내장 fetch(undici) 에서는 TLS 지문으로 429·403**
   이다(간격을 1.5초 둬도 같다). 그래서 기본은 회차 시간표만 담고, 이 플래그를
   준 실행에서만 시도한다(막히면 그 작품은 바로 멈춘다). */
const MAX_CAST_ROUNDS = Math.max(0, Number(valueOf('cast', 0)) || 0);
const MAX_ROUND_DATES = Math.max(1, Number(valueOf('dates', 40)) || 40);  /* 날짜별로 회차를 물어보는 어댑터의 날짜 상한 */
/* 31차 — 리티켓 색인에서 배역·배우를 보강할 작품 수(기본 40, 0 = 끔).
   `--roles-only` 로 이 단계만 따로 돌릴 수 있다. */
const MAX_ROLE_SHOWS = Math.max(0, Number(valueOf('roles', 40)) || 0);
const ROLES_ONLY = flag('roles-only');
const DEADLINE = Date.now() + BUDGET_MS;
const outOfBudget = () => Date.now() > DEADLINE;

const UA = 'yeonmyu-board-catalog/1.0 (+https://github.com/imurdemian/yeonmyu-board)';
const TIMEOUT_MS = 12000;
const GAP_MS = 500;
/* 출연진(잔여석) 조회는 같은 주소를 짧은 간격에 여러 번 부르면 429 로 막힌다 —
   2026-12-15 실측으로 1.5초 간격은 통과했다. */
const CAST_GAP_MS = 1500;
const MAX_HTML = 3 * 1024 * 1024;
const MAX_NEW_EVENTS = 4;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pad2 = (n) => String(n).padStart(2, '0');

/* ── 공용 부속 파일 읽기 ─────────────────────────────────────────────
   파일이 없거나 형식이 틀려도 수집은 그대로 돈다 (그 보강만 건너뛴다). */
function readJsonFile(file, label, check) {
  try {
    if (!fs.existsSync(file)) {
      console.error(`${label} 파일이 없습니다: ${file} — 이 단계는 건너뜁니다.`);
      return null;
    }
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (typeof check === 'function') check(data);
    return data;
  } catch (err) {
    console.error(`${label} 을(를) 읽지 못했습니다: ${err && err.message ? err.message : err}`);
    return null;
  }
}

const VENUES = (() => {
  const data = readJsonFile(VENUES_PATH, '극장 좌석배치도', validateVenues);
  return data && Array.isArray(data.venues) ? data.venues : [];
})();

const PRODUCERS = (() => {
  const data = readJsonFile(PRODUCERS_PATH, '제작사 공식 SNS');
  return data && Array.isArray(data.producers) ? data.producers.filter((p) => p && p.id && Array.isArray(p.officialLinks)) : [];
})();

/* ── 보고서 ───────────────────────────────────────────────────────── */
const report = {
  startedAt: new Date().toISOString(),
  sources: {},       // host → {ok, blocked, timeout, jsonly, notFound, error}
  updated: [],       // { slug, title, fields[], performances, events, cast }
  skipped: [],       // { slug, url, reason }
  errors: [],
  notes: [],        // 29차 — 어댑터가 남기는 한 줄 메모(회차 몇 건·출연진 차단 등)
  notices: { checked: 0, blocked: 0 },
};
const bump = (host, key) => {
  if (!report.sources[host]) report.sources[host] = { ok: 0, blocked: 0, timeout: 0, jsonly: 0, notFound: 0, error: 0, pages: 0 };
  report.sources[host][key] += 1;
};

/* ── HTTP ─────────────────────────────────────────────────────────── */
async function fetchPage(url) {
  const host = (() => { try { return new URL(url).host; } catch (_) { return String((url && url.href) || url || ''); } })();
  const attempt = async () => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        signal: ctrl.signal,
        redirect: 'follow',
        headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'ko-KR,ko;q=0.9' },
      });
      if (!res.ok) return { ok: false, status: res.status, reason: `HTTP ${res.status}` };
      const type = String(res.headers.get('content-type') || '');
      const buf = Buffer.from(await res.arrayBuffer());
      if (!/html|xml|text/i.test(type)) return { ok: false, status: res.status, reason: `not-html(${type.slice(0, 30)})` };
      return { ok: true, status: res.status, html: buf.slice(0, MAX_HTML).toString('utf8') };
    } finally {
      clearTimeout(timer);
    }
  };
  let last = null;
  for (let i = 0; i < 2; i += 1) {
    try {
      const res = await attempt();
      if (res.ok) { bump(host, 'ok'); return res; }
      if (res.status === 403 || res.status === 429) { bump(host, 'blocked'); return res; }
      if (res.status === 404) { bump(host, 'notFound'); return res; }
      last = res;
    } catch (err) {
      const aborted = err && (err.name === 'AbortError' || err.name === 'TimeoutError');
      last = { ok: false, status: 0, reason: aborted ? 'timeout' : (err && err.message) || 'network' };
      if (!aborted && i === 1) break;
    }
    await sleep(400);
  }
  bump(host, last && last.reason === 'timeout' ? 'timeout' : 'error');
  return last || { ok: false, reason: 'network' };
}

/* ── 예매처 JSON 읽기 ───────────────────────────────────────────────
   예매처 화면이 JS 로만 그려져도, 화면이 스스로 부르는 공개 JSON 은 토큰 없이
   열려 있는 곳이 있다(2026-12-15 실측). **화면이 실제로 부르는 주소만** 쓴다. */
async function fetchJsonBody(url, { referer = '' } = {}) {
  const host = (() => { try { return new URL(url).host; } catch (_) { return String((url && url.href) || url || ''); } })();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': UA,
        Accept: 'application/json,text/plain,*/*',
        'Accept-Language': 'ko-KR,ko;q=0.9',
        ...(referer ? { Referer: referer } : {}),
      },
    });
    if (!res.ok) {
      bump(host, res.status === 403 || res.status === 429 ? 'blocked' : res.status === 404 ? 'notFound' : 'error');
      return { ok: false, status: res.status, reason: `HTTP ${res.status}` };
    }
    const type = String(res.headers.get('content-type') || '');
    if (type && !/json|text\/plain/i.test(type)) {
      bump(host, 'jsonly');
      return { ok: false, reason: `not-json(${type.slice(0, 30)})` };
    }
    const text = (await res.text()).slice(0, MAX_HTML);
    try {
      const json = JSON.parse(text);
      bump(host, 'ok');
      return { ok: true, json };
    } catch (_) {
      bump(host, 'jsonly');
      return { ok: false, reason: 'bad-json' };
    }
  } catch (err) {
    const aborted = err && (err.name === 'AbortError' || err.name === 'TimeoutError');
    bump(host, aborted ? 'timeout' : 'error');
    return { ok: false, reason: aborted ? 'timeout' : (err && err.message) || 'network' };
  } finally {
    clearTimeout(timer);
  }
}

/* 예매처가 주는 시각(ms) → 한국 시간대의 날짜·시간 */
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
function kstParts(ms) {
  const n = Number(ms);
  if (!Number.isFinite(n)) return null;
  const d = new Date(n + KST_OFFSET_MS);
  if (Number.isNaN(d.getTime())) return null;
  return {
    date: `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`,
    time: `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`,
  };
}

/* 작품 기간 밖 회차는 넣지 않는다 */
function withinPeriod(show, date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) return false;
  const from = String(show.periodStart || '');
  const to = String(show.periodEnd || '');
  if (from && date < from) return false;
  if (to && date > to) return false;
  return true;
}

/* 오늘(한국 시간) — 2026-12-15 04:00 KST 를 UTC 날짜(12-14)로 잡으면
   어제 회차가 섞여 들어온다. 수집 날짜는 항상 한국 날짜로 본다. */
const todayKst = () => (kstParts(Date.now()) || { date: '' }).date || new Date().toISOString().slice(0, 10);

/* 예매처 작품 페이지 제목이 이 작품 것인지 — 상품 번호가 재사용돼도 엉뚱한
   작품의 회차를 넣지 않게 토큰 하나라도 겹치는지 본다(못 읽으면 막지 않는다). */
const TITLE_STOP = new Set(['뮤지컬', '연극', '공연', '일정', '예매', '초연', '한국', '및', 'the', 'musical', '티켓', '좌석']);
function titleLooksSame(show, pageTitle) {
  const cleaned = normTitle(pageTitle);
  if (!cleaned) return true;
  const hay = cleaned.replace(/\s+/g, '');
  const names = [show.title, show.shortTitle, ...(Array.isArray(show.aliases) ? show.aliases : [])]
    .map(normTitle).filter(Boolean);
  const tokens = [];
  for (const name of names) {
    for (const t of name.split(' ')) if (t.length >= 2 && !TITLE_STOP.has(t)) tokens.push(t);
  }
  if (!tokens.length) return true;
  return tokens.some((t) => hay.includes(t));
}

/* ── HTML → 글자 ──────────────────────────────────────────────────── */
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
function decodeEntities(text) {
  return String(text || '')
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (all, code) => {
      if (code[0] === '#') {
        const n = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
        return Number.isFinite(n) ? String.fromCodePoint(n) : all;
      }
      return ENT[code.toLowerCase()] != null ? ENT[code.toLowerCase()] : all;
    });
}

function htmlToText(html) {
  const withoutHead = String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');
  const text = withoutHead
    .replace(/<(br|\/p|\/div|\/tr|\/li|\/h\d|\/table)[^>]*>/gi, '\n')
    .replace(/<\/(td|th)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  return decodeEntities(text)
    .replace(/\u00a0/g, ' ')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

/* ── 작은 파서 ────────────────────────────────────────────────────── */
const isEmpty = (v) => v == null || v === '' || (Array.isArray(v) && v.length === 0);

function isoFromDots(text) {
  const m = String(text || '').match(/(20\d{2})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})/);
  return m ? `${m[1]}-${pad2(m[2])}-${pad2(m[3])}` : '';
}

function rangeFromText(text) {
  const m = String(text || '').match(/(20\d{2}\s*[.\-/]\s*\d{1,2}\s*[.\-/]\s*\d{1,2})\s*[~〜\-–]\s*(20\d{2}\s*[.\-/]\s*\d{1,2}\s*[.\-/]\s*\d{1,2})/);
  if (!m) return null;
  const a = isoFromDots(m[1]);
  const b = isoFromDots(m[2]);
  return a && b && b >= a ? { start: a, end: b } : null;
}

/* 라벨 다음 줄(또는 같은 줄 값)을 꺼낸다 */
function labelValue(lines, labels, { skip = 2 } = {}) {
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    for (const label of labels) {
      const same = line.match(new RegExp(`^${label}\\s*[:：]?\\s*(.+)$`));
      if (same && same[1] && same[1] !== line) return same[1].trim();
      if (new RegExp(`^${label}\\s*[:：]?$`).test(line)) {
        for (let j = i + 1; j < Math.min(lines.length, i + 1 + skip); j += 1) {
          if (lines[j] && !/^[가-힣]{2,6}$/.test(lines[j])) return lines[j].trim();
        }
      }
    }
  }
  return '';
}

const normTitle = (text) => String(text || '')
  .replace(/[〈〉《》\[\]『』()（）<>]/g, ' ')
  .replace(/[·ㆍ.,!?~\-–—:;'"“”‘’]/g, ' ')
  .replace(/\s+/g, ' ')
  .trim()
  .toLowerCase();

/* ── 제작사 공식 SNS 보강 (catalog/producers.json) ────────────────────
   확인된 제작사 주소만 보탠다. 이미 있는 주소는 건드리지 않고, 작품의
   공식 링크가 8개를 넘지 않게 한다. */
const titleKey = (text) => normTitle(text).replace(/\s+/g, '');
const urlKey = (url) => String(url || '').trim().replace(/\/+$/, '').replace(/^http:/i, 'https:').toLowerCase();
const MAX_OFFICIAL_LINKS = 8;

function producersForShow(show) {
  if (!PRODUCERS.length || !show) return [];
  const key = titleKey(show.title);
  return PRODUCERS.filter((p) => {
    const bySlug = Array.isArray(p.shows) && p.shows.includes(show.slug);
    const byTitle = Array.isArray(p.titles) && !!key && p.titles.some((t) => titleKey(t) === key);
    return bySlug || byTitle;
  });
}

function addProducerLinks(show, changed) {
  const owners = producersForShow(show);
  if (!owners.length) return 0;
  const links = Array.isArray(show.officialLinks) ? show.officialLinks.slice() : [];
  const have = new Set(links.filter((l) => l && l.url).map((l) => urlKey(l.url)));
  let added = 0;
  for (const producer of owners) {
    for (const link of producer.officialLinks) {
      if (links.length >= MAX_OFFICIAL_LINKS || added >= 4) break;
      if (!link || !/^https?:\/\//i.test(String(link.url || ''))) continue;
      const kind = String(link.kind || 'sns');
      if (!['sns', 'site', 'link'].includes(kind)) continue;
      if (have.has(urlKey(link.url))) continue;
      links.push({ label: String(link.label || link.url), kind, url: String(link.url) });
      have.add(urlKey(link.url));
      added += 1;
    }
  }
  if (!added) return 0;
  show.officialLinks = links;
  changed.push(`제작사 공식 링크 +${added}`);
  return added;
}

/* ── 어댑터: 리티켓 (회차별 캐스팅 표) ────────────────────────────── */
async function collectReticket(show, url) {
  const page = await fetchPage(url);
  if (!page.ok) return { reason: page.reason || 'fetch-failed' };
  const text = htmlToText(page.html);
  if (text.length < 600) { bump(new URL(url).host, 'jsonly'); return { reason: 'js-only' }; }
  const lines = text.split('\n');
  const venue = labelValue(lines, ['공연장']);
  const period = rangeFromText(labelValue(lines, ['기간']));
  const actorsLine = (() => {
    const i = lines.findIndex((l) => /^출연 배우$|^출연진$/.test(l));
    if (i < 0) return '';
    const out = [];
    for (let j = i + 1; j < Math.min(lines.length, i + 30); j += 1) {
      if (/^[·ㆍ]$/.test(lines[j])) continue;
      if (/^[가-힣]{2,5}$/.test(lines[j])) out.push(lines[j]);
      else if (out.length) break;
    }
    return out.join(',');
  })();
  const actorNames = actorsLine.split(',').map((s) => s.trim()).filter(Boolean);

  /* 표 부분만 잘라 파서에 넘긴다 (헤더 '날짜 시간 배역…' 부터) */
  const start = lines.findIndex((l, i) => l === '날짜' && lines[i + 1] === '시간');
  if (start < 0) return { reason: 'no-table' };
  let end = start + 2;
  while (end < lines.length) {
    if (/^[가-힣 ]*출연 배우$/.test(lines[end]) || /자주 묻는/.test(lines[end])) break;
    end += 1;
  }
  const tableLines = lines.slice(start, Math.min(end, start + 500));
  const roles = [];
  /* 31차 — 배역 칸은 `사무엘` 한 낱말일 수도 있고 `시드니 칼튼`·`마담 드파르주` 처럼
     두 낱말일 수도 있다(리티켓 표). 날짜 줄이 나오면 배역 칸이 끝난 것이다. */
  for (let i = start + 2; i < Math.min(lines.length, start + 30); i += 1) {
    if (/^\d{1,2}[.\-/]\d{1,2}/.test(lines[i])) break;
    const cell = lines[i].replace(/\s+/g, ' ').trim();
    if (!cell) continue;
    if (/^(날짜|시간|배역|배우|출연진)$/.test(cell)) continue;
    if (!/^[가-힣A-Za-z][가-힣A-Za-z0-9\s()·.'\-]{0,20}$/.test(cell)) break;
    if (!roles.includes(cell)) roles.push(cell);
  }
  const parsed = parseCastSchedule(tableLines.join('\n'), {
    castNames: actorNames.length ? actorNames : (show.cast || []).map((v) => (typeof v === 'string' ? v : v && v.name)).filter(Boolean),
    periodStart: period ? period.start : show.periodStart,
    periodEnd: period ? period.end : show.periodEnd,
    today: new Date().toISOString().slice(0, 10),
    timeHint: (show.performances || []).map((p) => p.time),
  });
  return {
    venue,
    period,
    actors: actorNames,
    roles: roles.length && parsed.rows.every((r) => r.cast.length === roles.length) ? roles : [],
    rows: parsed.rows,
    sourceLabel: 'ReTicket 캐스팅 일정',
  };
}

/* ── 어댑터: 뮤지컬 모아 (캐스팅 일정) ────────────────────────────── */
async function collectMusicalMoa(show, url) {
  const page = await fetchPage(url);
  if (!page.ok) return { reason: page.reason || 'fetch-failed' };
  const text = htmlToText(page.html);
  if (text.length < 400) { bump(new URL(url).host, 'jsonly'); return { reason: 'js-only' }; }
  const lines = text.split('\n');
  const venue = labelValue(lines, ['공연장']);
  const period = rangeFromText(labelValue(lines, ['기간']));
  const castLine = labelValue(lines, ['출연진']);
  const actorNames = castLine.split(/[,、]/).map((s) => s.replace(/등$/, '').trim()).filter((s) => /^[가-힣]{2,5}$/.test(s));

  /* 200차 — 캐스팅 스케줄 표(`<table class="casttable">`) 안에서만 회차를 읽는다.
     예전에는 페이지 글에서 `일시`부터 400줄을 잘라 써서, 표 뒤의 `티켓 오픈`
     (예: 12/23 14:00 티켓 오픈 시각) · `캐스팅 공지`(변경 안내의 날짜·시각)까지
     회차로 읽혀 있지도 않은 빈 회차(나골 12/23 14:00)가 매일 다시 생겼다.
     표를 못 찾으면 첫 섹션 제목(`티켓 오픈`·`캐스팅 공지`) 앞에서 자른다. */
  const tableHtml = (page.html.match(/<table[^>]*\bcasttable\b[^>]*>[\s\S]*?<\/table>/i) || [])[0];
  let schedLines;
  if (tableHtml) {
    schedLines = htmlToText(tableHtml).split('\n');
  } else {
    const startAt = lines.findIndex((l, i) => l === '일시' && /^[가-힣]{2,6}$/.test(lines[i + 1] || ''));
    if (startAt < 0) return { reason: 'no-table' };
    let endAt = lines.length;
    for (let i = startAt + 1; i < lines.length; i += 1) {
      if (/^(?:티켓\s*오픈|캐스팅\s*공지)$/.test(lines[i])) { endAt = i; break; }
    }
    schedLines = lines.slice(startAt, endAt);
  }
  const start = schedLines.findIndex((l, i) => l === '일시' && /^[가-힣]{2,6}$/.test(schedLines[i + 1] || ''));
  if (start < 0) return { reason: 'no-table' };
  const roles = [];
  for (let i = start + 1; i < Math.min(schedLines.length, start + 30); i += 1) {
    if (/^\d{1,2}[.\-/]\d{1,2}/.test(schedLines[i])) break;
    const cell = schedLines[i].replace(/\s+/g, ' ').trim();
    if (!cell) continue;
    if (/^(일시|날짜|시간|배역|배우)$/.test(cell)) continue;
    if (!/^[가-힣A-Za-z][가-힣A-Za-z0-9\s()·.'\-]{0,20}$/.test(cell)) break;
    if (!roles.includes(cell)) roles.push(cell);
  }
  const parsed = parseCastSchedule(schedLines.slice(start, Math.min(schedLines.length, start + 400)).join('\n'), {
    castNames: actorNames.length ? actorNames : (show.cast || []).map((v) => (typeof v === 'string' ? v : v && v.name)).filter(Boolean),
    periodStart: period ? period.start : show.periodStart,
    periodEnd: period ? period.end : show.periodEnd,
    today: new Date().toISOString().slice(0, 10),
    timeHint: (show.performances || []).map((p) => p.time),
  });
  return {
    venue,
    period,
    actors: actorNames,
    roles: roles.length && parsed.rows.every((r) => r.cast.length === roles.length) ? roles : [],
    rows: parsed.rows,
    sourceLabel: '뮤지컬 모아 캐스팅 일정',
  };
}

/* ── 어댑터: 리티켓 색인 — 배역·배우 보강 (31차) ────────────────────
   티켓링크·NOL·클립서비스가 주는 것은 **날짜·시간**뿐이고 배역은 주지 않는다
   (2026-12-15 실측 — NOL `remaining-seats` 의 casting 은 manName 만, 티켓링크
   `roundByUtc` 는 위조방지 토큰, 클립서비스 sequences 는 시각만).
   리티켓(`www.reticket.co.kr/shows`)은 공연 중 작품 전체 목록과 작품별
   **회차별 캐스팅 표(배역 열 + 배우)** 를 공개 HTML 로 준다.
     · 목록 1회로 제목 → PF번호 색인을 만들고, 제목이 **정확히 같은** 작품만 쓴다
     · 작품 페이지 1장당 1회(작품 수 상한 MAX_ROLE_SHOWS), 이미 배역이 있으면 건너뜀
     · 표의 배역 열 수와 회차 출연진 수가 모든 줄에서 같을 때만 채택(collectReticket) */
const RETICKET_INDEX_URL = 'https://www.reticket.co.kr/shows';

async function fetchReticketIndex() {
  const page = await fetchPage(RETICKET_INDEX_URL);
  if (!page.ok) return { ok: false, reason: page.reason || 'fetch-failed', map: new Map() };
  const map = new Map();
  const re = /<a href="\/show\/(PF\d+)\/"[^>]*>([\s\S]*?)<\/a>/g;
  let m;
  while ((m = re.exec(page.html)) !== null) {
    const title = decodeEntities(m[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    const key = titleKey(title);
    if (key && !map.has(key)) map.set(key, { id: m[1], title });
  }
  return { ok: true, map };
}

/* 리티켓 작품 페이지의 캐스팅 표를 **HTML 칸 단위로** 읽는다.
     <thead><tr><th>날짜</th><th>시간</th><th>배역…</th></tr></thead>
     <tbody><tr><td>12.16(수)</td><td>19:00</td><td><a …>배우</a></td>…</tr></tbody>
   글자로 펼치면 `시드니 칼튼` 같은 두 낱말 배역이나 빈 칸이 섞여 어긋나므로
   칸 수가 머리글과 같은 줄만 쓴다(배역 열 ↔ 배우가 정확히 짝지어진다). */
function reticketCastTable(html, show) {
  const src = String(html || '');
  const thead = src.match(/<thead>([\s\S]*?)<\/thead>/i);
  if (!thead) return null;
  const cellText = (frag) => decodeEntities(String(frag || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
  const heads = [...thead[1].matchAll(/<th[^>]*>([\s\S]*?)<\/th>/gi)].map((m) => cellText(m[1]));
  if (heads.length < 3 || heads[0] !== '날짜' || heads[1] !== '시간') return null;
  const roles = heads.slice(2).filter(Boolean);
  if (!roles.length) return null;
  /* 한 칸에 배역 여러 개를 몰아 적은 표(`쿠킨, 바실리, 스미르닌, 샤샤`)는
     배역과 배우를 1:1로 맞출 수 없다 — 틀린 배역을 만들지 않고 건너뛴다. */
  if (roles.some((r) => /[,\uFF0C、·\/]/.test(r) || /등$/.test(r) || r.length > 14 || /\d/.test(r))) return null;
  const tbody = src.match(/<tbody>([\s\S]*?)<\/tbody>/i);
  if (!tbody) return null;

  const baseYear = Number(String(show.periodStart || '').slice(0, 4)) || new Date().getUTCFullYear();
  const iso = (y, m, d) => `${y}-${pad2(m)}-${pad2(d)}`;
  const rows = [];
  for (const tr of tbody[1].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...tr[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => cellText(m[1]));
    if (cells.length !== heads.length) continue;
    const dm = cells[0].match(/^(\d{1,2})\s*[.\-/]\s*(\d{1,2})/);
    if (!dm) continue;
    const tm = cells[1].match(/^(\d{1,2})\s*[:：]\s*(\d{2})$/);
    if (!tm) continue;
    /* 해가 바뀌는 시즌(11월 ~ 다음 해 2월)은 기간에 맞는 해를 고른다 */
    let date = iso(baseYear, dm[1], dm[2]);
    if (show.periodStart && date < show.periodStart) {
      const alt = iso(baseYear + 1, dm[1], dm[2]);
      if (!show.periodEnd || alt <= show.periodEnd) date = alt;
    }
    const cast = cells.slice(2).map((c) => c.replace(/\s+/g, ''));
    if (cast.some((n) => !/^[가-힣]{2,6}$/.test(n) && !/^[A-Za-z][A-Za-z.\-']{1,19}$/.test(n))) continue;
    rows.push({ date, time: `${pad2(tm[1])}:${tm[2]}`, cast });
  }
  if (rows.length < 2) return null;
  /* 산인 검사 — 배역 칸에 배우 이름이 들어간 표가 있다(리티켓이 배역을 공개하지
     않은 작품을 배우 이름으로 나열한 경우). 머리글이 같은 표의 배우 이름과
     겹치거나 한글·영문을 섮은 표기(`IS인별`)면 배역표로 보지 않는다. */
  const rowNames = new Set(rows.flatMap((r) => r.cast));
  if (roles.some((r) => rowNames.has(r.replace(/\s+/g, '')) || (/[A-Za-z]/.test(r) && /[가-힣]/.test(r)))) return null;
  return { roles, rows };
}

async function enrichRolesFromReticket(shows) {
  if (MAX_ROLE_SHOWS <= 0) return 0;
  const idx = await fetchReticketIndex();
  if (!idx.ok) {
    report.skipped.push({ slug: '', url: RETICKET_INDEX_URL, reason: `reticket-index: ${idx.reason}` });
    if (VERBOSE) console.log(`  - 리티켓 색인 건너뜀 — ${idx.reason}`);
    return 0;
  }
  const today = todayKst();
  const targets = shows.filter((s) => {
    if (ONLY.length && !ONLY.includes(s.slug)) return false;
    if (!(s.periodStart && s.periodEnd && s.periodStart <= today && today <= s.periodEnd)) return false;
    const has = s.castRoles && typeof s.castRoles === 'object' && Object.keys(s.castRoles).length;
    return !has;
  });
  let looked = 0;
  let filled = 0;
  for (const show of targets) {
    if (looked >= MAX_ROLE_SHOWS || outOfBudget()) break;
    const hit = idx.map.get(titleKey(show.title));
    if (!hit) continue;
    const url = `https://www.reticket.co.kr/show/${hit.id}/`;
    try {
      const page = await fetchPage(url);
      looked += 1;
      if (!page.ok) continue;
      const table = reticketCastTable(page.html, show);
      if (!table) continue;
      const rows = table.rows.filter((r) => withinPeriod(show, r.date));
      if (rows.length < 2) continue;
      /* 이 작품 출연진과 한 명이라도 맞물리는지 확인 — 다른 공연 캐스팅이
         섞이지 않게(제목이 같은 다른 시즌 페이지를 막는 마지막 그물).
         KOPIS 출연진 목록은 일부만 실려 있어 비율로는 재지 않는다. */
      const known = new Set((Array.isArray(show.cast) ? show.cast : [])
        .map((v) => String(typeof v === 'string' ? v : (v && v.name) || '').replace(/\s+/g, '').trim()).filter(Boolean));
      const names = [...new Set(rows.flatMap((r) => r.cast))];
      const overlap = names.filter((n) => known.has(n)).length;
      if (known.size && !overlap) {
        report.skipped.push({ slug: show.slug, url, reason: 'reticket-index: 출연진 대조 실패' });
        if (VERBOSE) console.log(`  - ${show.title} (리티켓 색인) 출연진 대조 실패 — 건너뜀`);
        continue;
      }
      const changed = [];
      setCastRoles(show, table.roles, rows, changed);
      if (changed.length) {
        filled += 1;
        show.updatedAt = new Date().toISOString();
        report.updated.push({ slug: show.slug, title: show.title, fields: changed, source: 'reticket-index', url });
        console.log(`  + ${show.title} ← 리티켓 색인: ${table.roles.join('·')} (${changed.join(', ')})`);
      } else if (VERBOSE) {
        console.log(`  · ${show.title} (리티켓 색인) 이미 배역이 있거나 표를 채택하지 못했습니다`);
      }
    } catch (err) {
      report.errors.push(`reticket-index ${show.slug}: ${err && err.message ? err.message : err}`);
    }
    await sleep(GAP_MS);
  }
  console.log(`  리티켓 색인 — 작품 페이지 ${looked}장 확인 · 배역 채움 ${filled}편`);
  return filled;
}

/* ── 어댑터: 티켓링크 (회차 시간표) ──────────────────────────────────
   2026-12-15 실측 — 작품 페이지(`/product/<번호>`)는 JS 로만 그려지지만, 화면이
   부르는 `mapi.ticketlink.co.kr/mapi/product/<번호>/datesByUtc` 는 토큰 없이
   열려 있고 **앞으로의 회차 전부(날짜·시간)** 를 ms 로 돌려준다.
   (`roundByUtc` — 회차별 출연진 — 은 페이지마다 새로 붙는 위조방지 토큰이
   있어 그대로 부르면 7200 오류다. 그래서 출연진은 채우지 않는다.) */
async function collectTicketlink(show, url) {
  const id = (String(url).match(/\/product\/(\d+)/) || [])[1];
  if (!id) return { reason: 'no-product-id' };
  const api = `https://mapi.ticketlink.co.kr/mapi/product/${id}/datesByUtc`;
  const got = await fetchJsonBody(api, { referer: `https://www.ticketlink.co.kr/product/${id}` });
  if (!got.ok) return { reason: got.reason || 'fetch-failed' };
  const list = Array.isArray(got.json && got.json.data) ? got.json.data : [];
  const rows = [];
  const seen = new Set();
  for (const item of list) {
    const at = kstParts(item && item.productDate);
    if (!at || !at.time || at.time === '00:00') continue;   /* 시각 없는 날짜 줄은 회차가 아니다 */
    if (!withinPeriod(show, at.date)) continue;
    const key = `${at.date} ${at.time}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({ date: at.date, time: at.time, cast: [] });
  }
  if (!rows.length) return { reason: 'no-rounds' };
  return { rows, sourceLabel: '티켓링크 회차 시간표', url };
}

/* ── 어댑터: NOL · 인터파크 (회차 시간표 + 회차별 출연진) ────────────
   2026-12-15 실측 — `ticket.interpark.com/...GoodsCode=<번호>` 는
   `nol.yanolja.com/ticket/products/<번호>` 로 이어지고(번호 그대로), 그 화면이
   공개 JSON 을 토큰 없이 준다.
     · `/ticket/products/api/schedules?goodsKey=<번호>:<공연장코드>&playStartDate=&playEndDate=`
       → 회차 전부(playSeq·날짜·시간)
     · `/ticket/products/api/remaining-seats?goodsCode=<번호>&playSeq=<회차>`
       → 그 회차의 **출연진**(casting[].manName)
   공연장 코드는 작품 페이지 HTML(`"placeCode":"…"`)에서 읽는다. */
function nolProductId(url) {
  const s = String(url);
  const byQuery = s.match(/[?&]GoodsCode=(\d+)/i);
  if (byQuery) return byQuery[1];
  const byPath = s.match(/\/(?:goods|products)\/(\d+)/i);
  return byPath ? byPath[1] : '';
}

/* 31차 — NOL·인터파크 상품 페이지에 들어 있는 `castCredits`(배역 characterName ↔ 배우 manName).
   예매처 API(remaining-seats)는 배우 이름만 주지만, 상품 페이지 HTML 안의 이 JSON 은
   **배역과 배우를 쌍으로** 준다. 여기서는 배역·배우만 꺼낸다(사진은 31차 수집분 사용). */
const QUOTE = String.fromCharCode(92) + '"';
function castCreditsOf(html) {
  /* 페이지 HTML 은 JSON 이 한 번 더 이스케이프돼 있다 — 두 단계를 차례로 풀어 둔다 */
  const flat = String(html || '').split(QUOTE + QUOTE).join('"').split(QUOTE).join('"');
  const re = /"characterName":"([^"]{1,20})","manNo":"\d+","manName":"([^"]{1,20})"/g;
  const map = {};
  let m;
  while ((m = re.exec(flat)) !== null) {
    const role = m[1].replace(/\s+/g, ' ').trim();
    const actor = m[2].replace(/\s+/g, '').trim();
    if (!role || role.length > 20 || !/^[가-힣]{2,6}$/.test(actor)) continue;
    if (!map[role]) map[role] = [];
    if (!map[role].includes(actor)) map[role].push(actor);
  }
  return map;
}

/* 배역이 비어 있는 작품에만, 출연진과 한 명이라도 맞물리면 배역표를 넣는다 */
function applyCastRoles(show, castRoles, changed) {
  if (!castRoles || !Object.keys(castRoles).length) return 0;
  if (show.castRoles && typeof show.castRoles === 'object' && Object.keys(show.castRoles).length) return 0;
  const known = new Set((Array.isArray(show.cast) ? show.cast : [])
    .map((v) => String(typeof v === 'string' ? v : (v && v.name) || '').replace(/\s+/g, '').trim()).filter(Boolean));
  const names = Object.values(castRoles).flat();
  if (known.size && !names.some((n) => known.has(n))) return 0;
  show.castRoles = castRoles;
  if (!Array.isArray(show.roles) || !show.roles.length) show.roles = Object.keys(castRoles);
  changed.push('배역별 배우');
  return 1;
}

async function collectNol(show, url) {
  /* 31차 — 이 페이지 HTML 안의 `castCredits`(배역 ↔ 배우)도 함께 읽어 돌려준다 */
  const id = nolProductId(url);
  if (!id) return { reason: 'no-goods-code' };
  const pageUrl = `https://nol.yanolja.com/ticket/products/${id}`;
  const page = await fetchPage(pageUrl);
  if (!page.ok) return { reason: page.reason || 'fetch-failed' };
  await sleep(GAP_MS);   /* 같은 사이트에 연달아 붙이지 않는다(429 방지) */
  /* 페이지 HTML 에는 `"placeCode\":\"21000636\"` 처럼 이스케이프돼 들어 있다 */
  const place = (page.html.match(/placeCode[^0-9]{1,8}(\d{5,})/) || [])[1];
  if (!place) { bump('nol.yanolja.com', 'jsonly'); return { reason: 'no-place-code' }; }
  const pageTitle = decodeEntities((page.html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '');
  if (!titleLooksSame(show, pageTitle)) return { reason: `title-mismatch(${pageTitle.replace(/\s+/g, ' ').slice(0, 30)})` };

  const today = todayKst();
  const from = show.periodStart && show.periodStart > today ? show.periodStart : today;
  const limit = (() => {
    const d = new Date(`${from}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 120);
    return d.toISOString().slice(0, 10);
  })();
  const to = show.periodEnd && show.periodEnd < limit ? show.periodEnd : limit;
  const api = `https://nol.yanolja.com/ticket/products/api/schedules?goodsKey=${id}%3A${place}&playStartDate=${from}&playEndDate=${to}`;
  const got = await fetchJsonBody(api, { referer: pageUrl });
  await sleep(GAP_MS);
  if (!got.ok) return { reason: got.reason || 'fetch-failed' };
  const content = Array.isArray(got.json && got.json.content) ? got.json.content : [];

  const rows = [];
  const seen = new Set();
  for (const item of content) {
    const date = String((item && item.playDate) || '');
    const time = String((item && item.playTime) || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) continue;
    if (!withinPeriod(show, date)) continue;
    const key = `${date} ${time}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({ date, time, cast: [], playSeq: String((item && item.playSeq) || '') });
  }
  if (!rows.length) return { reason: 'no-rounds' };

  /* 회차별 출연진 — 작품당 상한(기본 12회차)까지만. 이 주소는 짧은 시간에
     여러 번 부르면 429(차단)로 막히므로 간격을 넉넉히 두고, 막히면 그 작품의
     출연진 조회를 바로 멈춘다(회차 시간표는 이미 받은 것을 쓴다). */
  let castRounds = 0;
  let castBlocked = false;
  if (rows.some((r) => r.playSeq) && MAX_CAST_ROUNDS > 0) await sleep(CAST_GAP_MS);
  for (const row of rows) {
    if (!row.playSeq || castRounds >= MAX_CAST_ROUNDS || outOfBudget()) break;
    const seatUrl = `https://nol.yanolja.com/ticket/products/api/remaining-seats?goodsCode=${id}&playSeq=${encodeURIComponent(row.playSeq)}`;
    const seats = await fetchJsonBody(seatUrl, { referer: pageUrl });
    castRounds += 1;
    await sleep(CAST_GAP_MS);
    if (!seats.ok) {
      if (seats.status === 403 || seats.status === 429) { castBlocked = true; break; }
      continue;
    }
    const names = (Array.isArray(seats.json && seats.json.casting) ? seats.json.casting : [])
      .filter((c) => String(c && c.playSeq) === row.playSeq)
      .map((c) => String((c && c.manName) || '').replace(/[()\s]/g, ''))
      .filter((n) => /^[가-힣]{2,5}$/.test(n));
    row.cast = Array.from(new Set(names)).slice(0, 12);
  }
  for (const row of rows) delete row.playSeq;
  const castCount = rows.filter((r) => r.cast.length).length;
  const castRoles = castCreditsOf(page.html);
  if (!castRounds) return { rows, sourceLabel: 'NOL·인터파크 회차 시간표', url, castRoles };
  const note = castBlocked
    ? `출연진 조회 ${castCount}회차만 (이후 차단 429 — 다음 실행에서 이어감)`
    : `출연진 ${castCount}/${Math.min(rows.length, MAX_CAST_ROUNDS)}회차`;
  return { rows, sourceLabel: 'NOL·인터파크 회차 시간표', url, note, castRoles };
}

/* ── 어댑터: 클립서비스 (회차 시간표) ────────────────────────────────
   2026-12-15 실측 — 작품 페이지(`/Clipservice/Ticket/ShowDetail?playNum=<번호>`)가
   직접 부르는 두 주소가 토큰 없이 JSON 을 준다. 날짜마다 한 번씩 물어본다.
     · `GetSalePlaydateList?playNum=&clientNum=&direction=true` → 공연 있는 날짜
     · `GetPlaydateSequenceList?playNum=&clientNum=&playdate=YYYY-MM-DD` → 그날 회차(playtime) */
async function collectClipservice(show, url) {
  const playNum = (String(url).match(/[?&]playNum=(\d+)/i) || [])[1];
  if (!playNum) return { reason: 'no-play-num' };
  const ref = `https://ticket.clipservice.co.kr/Clipservice/Ticket/ShowDetail?playNum=${playNum}`;
  let clientNum = '';
  const page = await fetchPage(ref);
  if (page.ok) {
    const m = page.html.match(/clientNum\s*:\s*'(\d+)'/) || page.html.match(/clientNum=(\d+)/);
    if (m) clientNum = m[1];
  } else if (page.reason === 'HTTP 403' || page.reason === 'HTTP 429') {
    return { reason: page.reason };
  }
  if (!clientNum) clientNum = '100002';

  const listUrl = `https://ticket.clipservice.co.kr/Clipservice/Ticket/GetSalePlaydateList?playNum=${playNum}&clientNum=${clientNum}&direction=true`;
  const got = await fetchJsonBody(listUrl, { referer: ref });
  await sleep(GAP_MS);
  if (!got.ok) return { reason: got.reason || 'fetch-failed' };
  const dates = (Array.isArray(got.json && got.json.playDataList) ? got.json.playDataList : [])
    .map((raw) => {
      const ms = (String(raw).match(/Date\((\d+)\)/) || [])[1];
      const at = kstParts(ms);
      return at ? at.date : '';
    })
    .filter((date) => date && withinPeriod(show, date));

  const rows = [];
  const seen = new Set();
  for (const date of dates.slice(0, MAX_ROUND_DATES)) {
    if (outOfBudget()) break;
    const seqUrl = `https://ticket.clipservice.co.kr/Clipservice/Ticket/GetPlaydateSequenceList?playNum=${playNum}&clientNum=${clientNum}&playdate=${date}`;
    const seq = await fetchJsonBody(seqUrl, { referer: ref });
    await sleep(GAP_MS);
    if (!seq.ok) continue;
    for (const item of (Array.isArray(seq.json && seq.json.sequencelist) ? seq.json.sequencelist : [])) {
      const time = String((item && item.playtime) || '').trim();
      const m = time.match(/^(\d{1,2})[:：](\d{2})$/);
      if (!m) continue;
      const key = `${date} ${pad2(m[1])}:${m[2]}`;
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push({ date, time: `${pad2(m[1])}:${m[2]}`, cast: [] });
    }
  }
  if (!rows.length) return { reason: 'no-rounds' };
  return { rows, sourceLabel: '클립서비스 회차 시간표', url };
}

/* ── 어댑터: 연극열전 공식 홈페이지 ───────────────────────────────── */
async function collectThebestplayPerf(url) {
  const page = await fetchPage(url);
  if (!page.ok) return { reason: page.reason || 'fetch-failed' };
  const text = htmlToText(page.html);
  if (text.length < 500) { bump(new URL(url).host, 'jsonly'); return { reason: 'js-only' }; }
  const lines = text.split('\n');
  const title = (() => {
    const i = lines.findIndex((l) => /^공연기간$/.test(l));
    for (let j = i - 1; j >= Math.max(0, i - 6); j -= 1) {
      if (/^[가-힣A-Za-z0-9〈〉<>《》·.,!?\s]{2,60}$/.test(lines[j]) && !/^(뮤지컬|연극|프로그램|현재 상연작|예정 상연작)$/.test(lines[j])) {
        return lines[j].replace(/^[〈<]|[〉>]$/g, '').trim();
      }
    }
    return '';
  })();
  const period = rangeFromText(labelValue(lines, ['공연기간']));
  const venue = labelValue(lines, ['공연장']);
  const runtimeText = labelValue(lines, ['소요시간']);
  const scheduleText = labelValue(lines, ['공연시간']);
  const castText = labelValue(lines, ['출연']);
  const cast = castText.split(/[,、]/)
    .flatMap((group) => group.split(/[∙·・\/]/))
    .map((name) => name.trim())
    .filter((name) => /^[가-힣]{2,5}$/.test(name));
  return { title, period, venue, runtimeText, scheduleText, cast, sourceLabel: '연극열전 공식 홈페이지', url };
}

const RE_RUNTIME = /(\d+)\s*시간\s*(\d+)?\s*분?|(\d+)\s*분/;
function runtimeMinutes(text) {
  const s = String(text || '');
  const h = s.match(/(\d+)\s*시간/);
  const m = s.match(/(\d+)\s*분/);
  const total = (h ? Number(h[1]) * 60 : 0) + (m ? Number(m[1]) : 0);
  return total > 0 && total < 600 ? total : null;
}

/* 연극열전 이벤트·공지 게시판 → 이벤트 후보 */
async function collectThebestplayPosts(shows) {
  const OUT = [];
  for (const board of [
    { list: 'https://www.thebestplay.co.kr/community/event_list.asp', kind: 'event' },
    { list: 'https://www.thebestplay.co.kr/community/notice_list.asp', kind: 'notice' },
  ]) {
    const page = await fetchPage(board.list);
    if (!page.ok) { report.skipped.push({ slug: '-', url: board.list, reason: page.reason || 'fetch-failed' }); continue; }
    const boardId = (page.html.match(/name=["']boardid["'][^>]*value=["']?(\d+)/i) || page.html.match(/boardid=(\d+)/i) || [])[1] || (board.kind === 'event' ? '508' : '1');
    const rows = [];
    const re = /<a href="javascript:fView\('(\d+)'\)">([\s\S]*?)<\/a>[\s\S]{0,200}?<td class="date">(\d{4}-\d{2}-\d{2})<\/td>/g;
    let m;
    while ((m = re.exec(page.html)) !== null) {
      rows.push({ articleId: m[1], title: decodeEntities(m[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim(), posted: m[3] });
      if (rows.length >= 12) break;
    }
    if (VERBOSE) console.log(`  · ${board.kind} 게시판 ${rows.length}건`);
    for (const row of rows) {
      const showName = (row.title.match(/[<〈]([^>〉]{2,50})[>〉]/) || [])[1] || '';
      if (!showName) { report.skipped.push({ slug: '-', url: `${board.list}#${row.articleId}`, reason: `작품명 없는 글: ${row.title.slice(0, 30)}` }); continue; }
      const wanted = normTitle(showName);
      const show = shows.find((s) => {
        const names = [s.title, s.shortTitle, ...(Array.isArray(s.aliases) ? s.aliases : [])].map(normTitle);
        return names.some((n) => n && (n === wanted || n.includes(wanted) || wanted.includes(n)));
      });
      if (!show) { report.skipped.push({ slug: showName, url: `${board.list}#${row.articleId}`, reason: '카탈로그에 없는 작품' }); continue; }
      const url = `https://www.thebestplay.co.kr/community/notice_view.asp?boardid=${boardId}&articleid=${row.articleId}`;
      const post = await fetchPage(url);
      await sleep(GAP_MS);
      if (!post.ok) { report.skipped.push({ slug: show.slug, url, reason: post.reason || 'fetch-failed' }); continue; }
      const body = htmlToText(post.html);
      OUT.push({ show, url, title: row.title, showName, body, kind: board.kind, posted: row.posted });
    }
    await sleep(GAP_MS);
  }
  return OUT;
}

/* 제목의 기간(`12/12(토)~12/13(일)`)을 이벤트 날짜로 */
function eventFromPost(post) {
  const titleText = post.title;
  const dates = [];
  const tokens = [];
  const re = /(\d{1,2})\s*[./]\s*(\d{1,2})/g;
  let m;
  while ((m = re.exec(titleText)) !== null) tokens.push({ m: Number(m[1]), d: Number(m[2]) });
  if (!tokens.length) return null;
  const baseYear = Number(String(post.show.periodStart || '').slice(0, 4)) || new Date().getFullYear();
  const toISO = (t) => {
    const years = [baseYear, baseYear + 1, baseYear - 1];
    for (const y of years) {
      const iso = `${y}-${pad2(t.m)}-${pad2(t.d)}`;
      if (post.show.periodStart && iso >= post.show.periodStart && iso <= (post.show.periodEnd || post.show.periodStart)) return iso;
    }
    return `${baseYear}-${pad2(t.m)}-${pad2(t.d)}`;
  };
  const first = toISO(tokens[0]);
  const last = tokens.length > 1 ? toISO(tokens[tokens.length - 1]) : first;
  if (!first) return null;
  for (let cur = new Date(`${first}T00:00:00`); cur <= new Date(`${last}T00:00:00`); cur.setDate(cur.getDate() + 1)) {
    dates.push(`${cur.getFullYear()}-${pad2(cur.getMonth() + 1)}-${pad2(cur.getDate())}`);
    if (dates.length > 60) break;
  }
  let title = titleText
    .replace(/^[^<]*[<〈][^>〉]{2,50}[>〉]\s*/, '')
    .replace(/\s*[-–—]\s*\d{1,2}\s*[./]\s*\d{1,2}.*$/, '')
    .replace(/^(공지|이벤트)\s*/, '')
    .trim();
  if (!title || title.length < 2) title = post.showName;
  const bodyLines = post.body.split('\n');
  const place = (bodyLines.find((l) => /(극장|아트홀|스테이지|홀|관)$/.test(l) && l.length <= 40) || '') || post.show.venue || '';
  const desc = bodyLines.filter((l) => !/^첨부파일/.test(l) && !/^리스트 가기$/.test(l) && !/^#/.test(l)).slice(2, 6).join(' ').slice(0, 300);
  return { title, dates, dateStart: dates[0], dateEnd: dates[dates.length - 1], place, desc, url: post.url, source: 'catalog' };
}

/* ── 병합 (덮어쓰지 않는다) ───────────────────────────────────────── */
const cmpPerf = (a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`);

function fill(show, key, value, changed) {
  if (isEmpty(show[key]) && !isEmpty(value)) { show[key] = value; changed.push(key); return true; }
  return false;
}

/* 200차 — 삭제·제외 확정된 회차(`show.excludedPerformances`)는 자동 수집이
   다시 만나도 넣지 않는다. 예: 나골 2026-12-23 14:00(티켓 오픈 시각을 회차로 오인). */
function excludedPerfSet(show) {
  return new Set((Array.isArray(show && show.excludedPerformances) ? show.excludedPerformances : [])
    .map((v) => String(v || '').trim()).filter(Boolean));
}

function addPerformances(show, rows, changed) {
  if (!Array.isArray(rows) || !rows.length) return 0;
  const map = new Map((show.performances || []).map((p) => [`${p.date} ${p.time}`, p]));
  const excluded = excludedPerfSet(show);
  let added = 0;
  for (const row of rows) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(row.date) || !/^\d{2}:\d{2}$/.test(row.time)) continue;
    if (!withinPeriod(show, row.date)) continue;   /* 29차 — 작품 기간 밖 회차는 넣지 않는다 */
    const key = `${row.date} ${row.time}`;
    if (excluded.has(key)) continue;
    if (map.has(key)) continue;
    map.set(key, { date: row.date, time: row.time, cast: Array.isArray(row.cast) ? row.cast.slice() : [] });
    added += 1;
  }
  if (added) {
    show.performances = Array.from(map.values()).sort(cmpPerf);
    changed.push(`회차 +${added}`);
  }
  return added;
}

function addCast(show, names, changed) {
  const list = (names || []).filter((n) => /^[가-힣]{2,5}$/.test(n));
  if (!list.length) return 0;
  const before = Array.isArray(show.cast) ? show.cast : [];
  const have = new Set(before.map((v) => (typeof v === 'string' ? v : v && v.name)).filter(Boolean));
  const fresh = list.filter((n) => !have.has(n));
  if (!fresh.length) return 0;
  const isObj = before.length > 0 && typeof before[0] === 'object';
  show.cast = before.concat(fresh.map((n) => (isObj ? { name: n } : n)));
  changed.push(`출연진 +${fresh.length}`);
  return fresh.length;
}

function setCastRoles(show, roles, rows, changed) {
  if (!roles.length || !rows.length) return 0;
  const have = show.castRoles && typeof show.castRoles === 'object' ? Object.keys(show.castRoles).length : 0;
  if (have) return 0;
  const map = {};
  for (const row of rows) {
    roles.forEach((role, i) => {
      const name = row.cast[i];
      if (!name) return;
      if (!map[role]) map[role] = [];
      if (!map[role].includes(name)) map[role].push(name);
    });
  }
  if (!Object.keys(map).length) return 0;
  show.castRoles = map;
  if (!Array.isArray(show.roles) || !show.roles.length) show.roles = roles.slice();
  changed.push('배역별 배우');
  return 1;
}

function addEvents(show, events, changed) {
  if (!events.length) return 0;
  const list = Array.isArray(show.events) ? show.events.slice() : [];
  const keyOf = (e) => `${normTitle(e.title)}|${e.dateStart || (e.dates || [])[0] || ''}`;
  const have = new Set(list.map(keyOf));
  let added = 0;
  for (const ev of events) {
    if (added >= MAX_NEW_EVENTS) break;
    if (!ev.title || !ev.dates.length) continue;
    const key = keyOf(ev);
    if (have.has(key)) continue;
    have.add(key);
    list.push({ id: `ev_x_${show.slug}_${ev.dateStart.replace(/-/g, '')}_${added}`, ...ev, timeText: ev.timeText || '', source: 'catalog' });
    added += 1;
  }
  if (added) {
    show.events = list.sort((a, b) => String(a.dateStart).localeCompare(String(b.dateStart)) || String(a.title).localeCompare(String(b.title), 'ko'));
    changed.push(`이벤트 +${added}`);
  }
  return added;
}

/* ── 뮤지컬 모아 캐스팅 JSON — 배역 + 회차별 출연진 (32차) ─────────────
   2026-12-15 실측 — `musical-moa.vercel.app/data/casting/<KOPIS ID>.json` 이
   토큰 없이 열려 있고(HTTP 200), **배역 이름 배열 + 회차별 배우 배열**을 준다.
     · `roles: ["벨마 켈리", …]` — 표의 열 순서 그대로
     · `shows: [{date, time, cast: [배우…]}]` — cast 도 roles 와 같은 순서
     · `checkedAt` — 자료 확인 날짜, `source` — 원문(티켓링크·멜론 캐스팅 일정 등)
   리티켓과 달리 요청 제한이 없어 매일 돌릴 수 있고, 값이 표와 1:1 이라
   **배역 수와 회차 출연진 수가 모든 줄에서 같을 때만** 채택한다.
   (이미 배역이 있는 작품은 건드리지 않는다 — 손으로 넣은 값을 지키기 위해.) */
const MOA_INDEX_URL = 'https://musical-moa.vercel.app/data/shows.json';
const MOA_CASTING_URL = (id) => `https://musical-moa.vercel.app/data/casting/${id}.json`;
const MAX_MOA_ROLE_SHOWS = Math.max(0, Number(valueOf('moa', 30)) || 30);

async function enrichCastFromMusicalMoa(shows) {
  if (!MAX_MOA_ROLE_SHOWS) return;
  const idx = await fetchJsonBody(MOA_INDEX_URL, { referer: 'https://musical-moa.vercel.app/' });
  await sleep(GAP_MS);
  if (!idx.ok || !Array.isArray(idx.json && idx.json.shows)) {
    report.skipped.push({ slug: '', url: MOA_INDEX_URL, reason: `musical-moa-index: ${idx.reason || 'fetch-failed'}` });
    return;
  }
  const byKopis = new Map();
  for (const row of idx.json.shows) {
    const id = String((row && row.id) || '').trim().toUpperCase();
    if (id) byKopis.set(id, row);
  }
  const today = todayKst();
  const soon = (() => {
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 21);
    return d.toISOString().slice(0, 10);
  })();
  const targets = shows.filter((s) => {
    if (!s || !s.kopisId) return false;
    if (s.castRoles && Object.keys(s.castRoles).length) return false;      /* 이미 배역표가 있음 */
    const start = s.periodStart || '';
    const end = s.periodEnd || '';
    if (!start || !end) return false;
    if (!(start <= soon && end >= today)) return false;                    /* 막 시작·공연 중 */
    return byKopis.has(String(s.kopisId).toUpperCase());
  }).sort((a, b) => String(b.periodStart).localeCompare(String(a.periodStart)))
    .slice(0, MAX_MOA_ROLE_SHOWS);
  if (!targets.length) return;

  let filled = 0;
  for (const show of targets) {
    if (outOfBudget()) break;
    const row = byKopis.get(String(show.kopisId).toUpperCase());
    const got = await fetchJsonBody(MOA_CASTING_URL(row.id), { referer: `https://musical-moa.vercel.app/show/${row.id}` });
    await sleep(GAP_MS);
    if (!got.ok || !got.json) {
      report.skipped.push({ slug: show.slug, url: MOA_CASTING_URL(row.id), reason: `musical-moa-casting: ${got.reason || 'fetch-failed'}` });
      continue;
    }
    const data = got.json;
    const roles = (Array.isArray(data.roles) ? data.roles : []).map((r) => String(r).trim()).filter(Boolean);
    if (roles.length < 2 || roles.length > 12) {
      report.skipped.push({ slug: show.slug, url: MOA_CASTING_URL(row.id), reason: `musical-moa: 배역 ${roles.length}개` });
      continue;
    }
    /* 제목 대조 — 같은 번호라도 다른 작품이면 넣지 않는다 */
    const pageTitle = String(data.title || row.title || '');
    if (pageTitle && !titleLooksSame(show, pageTitle)) {
      report.skipped.push({ slug: show.slug, url: MOA_CASTING_URL(row.id), reason: `musical-moa: 제목 불일치(${pageTitle.slice(0, 24)})` });
      continue;
    }
    const rows = [];
    const posOf = new Map();
    let bad = 0;
    for (const r of Array.isArray(data.shows) ? data.shows : []) {
      const date = String((r && r.date) || '');
      const time = String((r && r.time) || '');
      const cast = (Array.isArray(r && r.cast) ? r.cast : []).map((n) => String(n).trim()).filter(Boolean);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) continue;
      if (!withinPeriod(show, date)) continue;
      if (cast.length !== roles.length) { bad += 1; continue; }
      cast.forEach((name, i) => {
        if (!posOf.has(name)) posOf.set(name, new Set());
        posOf.get(name).add(i);
      });
      rows.push({ date, time, cast });
    }
    if (rows.length < 5 || bad > 0) {
      report.skipped.push({ slug: show.slug, url: MOA_CASTING_URL(row.id), reason: `musical-moa: 쓸 수 있는 회차 ${rows.length} (불일치 ${bad})` });
      continue;
    }
    const shifted = Array.from(posOf.entries()).filter(([, set]) => set.size > 1);
    if (shifted.length > 2) {
      report.skipped.push({ slug: show.slug, url: MOA_CASTING_URL(row.id), reason: `musical-moa: 배역 자리 흔들림 ${shifted.length}명` });
      continue;
    }
    const known = new Set((Array.isArray(show.cast) ? show.cast : [])
      .map((v) => String(typeof v === 'string' ? v : (v && v.name) || '').replace(/\s+/g, '')).filter(Boolean));
    const names = Array.from(posOf.keys());
    if (known.size) {
      const hit = names.filter((n) => known.has(n.replace(/\s+/g, ''))).length;
      if (hit / names.length < 0.5) {
        report.skipped.push({ slug: show.slug, url: MOA_CASTING_URL(row.id), reason: `musical-moa: 출연진 대조 실패(${hit}/${names.length})` });
        continue;
      }
    }

    const changed = [];
    setCastRoles(show, roles, rows, changed);
    addCast(show, names, changed);
    /* 회차 — 이미 있는 회차에는 비어 있는 출연진만 채운다.
       200차 — 삭제·제외 확정된 회차(`excludedPerformances`)는 다시 넣지 않는다. */
    const map = new Map((show.performances || []).map((p) => [`${p.date} ${p.time}`, p]));
    const excluded = excludedPerfSet(show);
    let updated = 0;
    for (const r of rows) {
      const key = `${r.date} ${r.time}`;
      if (excluded.has(key)) continue;
      const old = map.get(key);
      if (old) {
        if (!Array.isArray(old.cast) || !old.cast.length) { old.cast = r.cast.slice(); updated += 1; }
      } else {
        map.set(key, { date: r.date, time: r.time, cast: r.cast.slice() });
        updated += 1;
      }
    }
    if (updated) {
      show.performances = Array.from(map.values()).sort(cmpPerf);
      changed.push(`회차 출연진 ${updated}`);
    }
    if (!show.schedule || !show.schedule.sourceLabel) {
      const dates = rows.map((r) => r.date).sort();
      show.schedule = {
        published: `${dates[0].replace(/-/g, '.')} ~ ${dates[dates.length - 1].replace(/-/g, '.')}`,
        note: `캐스팅 공개된 ${rows.length}회차 · 이후 회차는 캐스팅 공개 전`,
        sourceLabel: `뮤지컬 모아 캐스팅 일정(${String(data.checkedAt || '').trim()} 확인) · ${String(data.source || '').slice(0, 40)}`,
        sourceUrl: `https://musical-moa.vercel.app/show/${row.id}`,
      };
      changed.push('schedule');
    }
    if (!changed.length) continue;
    show.updatedAt = new Date().toISOString();
    filled += 1;
    report.updated.push({ slug: show.slug, title: show.title, fields: changed, source: 'musical-moa-casting', url: MOA_CASTING_URL(row.id) });
    console.log(`  + ${show.title} ← 뮤지컬 모아 캐스팅: 배역 ${roles.length} · 회차 ${rows.length} (${changed.join(', ')})`);
  }
  console.log(`  뮤지컬 모아 캐스팅 — ${targets.length}편 확인 · 채움 ${filled}편`);
}

/* ── 어댑터 선택 ──────────────────────────────────────────────────── */
function adapterFor(url) {
  let host = '';
  try { host = new URL(url).host.toLowerCase(); } catch (_) { return null; }
  if (host.endsWith('reticket.co.kr')) return { name: 'reticket', run: collectReticket };
  if (host.endsWith('musical-moa.vercel.app')) return { name: 'musical-moa', run: collectMusicalMoa };
  if (host.endsWith('thebestplay.co.kr')) return { name: 'thebestplay', run: collectThebestplayPerf };
  /* 29차 — 예매처 회차 수집 (실측으로 열린 곳만) */
  if (host.endsWith('ticketlink.co.kr')) return { name: 'ticketlink', run: collectTicketlink };
  if (host.endsWith('interpark.com') || host === 'nol.yanolja.com' || host.endsWith('.yanolja.com')) return { name: 'nol', run: collectNol };
  if (host.endsWith('clipservice.co.kr')) return { name: 'clipservice', run: collectClipservice };
  return null;
}

/* ── 실행 ─────────────────────────────────────────────────────────── */
async function main() {
  if (!fs.existsSync(CATALOG_PATH)) {
    console.error(`카탈로그 파일이 없습니다: ${CATALOG_PATH}`);
    process.exit(2);
  }
  const catalog = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8'));
  const shows = Array.isArray(catalog.shows) ? catalog.shows : [];
  /* 31차 — `--roles-only` 는 리티켓 색인의 배역·배우 보강만 하고 끝낸다 */
  if (ROLES_ONLY) {
    await enrichRolesFromReticket(shows);
    if (report.updated.length && !DRY_RUN) {
      catalog.shows = shows;
      catalog.generatedAt = new Date().toISOString();
      fs.writeFileSync(CATALOG_PATH, `${JSON.stringify(catalog, null, 2)}\n`, 'utf8');
      console.log(`카탈로그 저장 — ${CATALOG_PATH} (배역 보강 ${report.updated.length}편)`);
    } else {
      console.log('바뀐 배역 정보가 없습니다 — 카탈로그 파일을 건드리지 않았습니다.');
    }
    return;
  }
  const targets = shows.filter((s) => {
    if (ONLY.length && !ONLY.includes(s.slug)) return false;
    const links = Array.isArray(s.officialLinks) ? s.officialLinks : [];
    return links.some((l) => l && l.url && adapterFor(l.url));
  })
    /* 29차 — **지금 공연 중인 작품** 중 회차가 빈 것부터, 그다음 빈 작품(최근 개막 순)을
       채운다. 매일 도는 수집이 실제로 필요한 작품부터 닿게 하려는 순서다. */
    .sort((a, b) => {
      const today = todayKst();
      const live = (s) => (s.periodStart && s.periodEnd && s.periodStart <= today && today <= s.periodEnd ? 0 : 1);
      const empty = (s) => ((s.performances || []).length ? 1 : 0);
      return live(a) - live(b)
        || empty(a) - empty(b)
        || String(b.periodStart || '').localeCompare(String(a.periodStart || ''));
    })
    .slice(0, MAX_SHOWS);

  console.log(`부분 자동 수집 — 대상 작품 ${targets.length}편 (카탈로그 ${shows.length}편)`);

  /* ── 리티켓 색인으로 배역·배우 보강 (31차) ────────────────────────
     예매처 어댑터(회차 수집)가 시간 상한을 다 써 버리면 배역이 늘 뒤로 밀리므로
     먼저 돌린다(작품 수 상한 MAX_ROLE_SHOWS — 기본 40). */
  await enrichRolesFromReticket(shows);
  /* 32차 — 리티켓이 못 채우는 몫을 뮤지컬 모아 캐스팅 JSON 으로 채운다(요청 제한 없음) */
  await enrichCastFromMusicalMoa(shows);

  if (!targets.length) {
    console.log('수집할 수 있는 공식 페이지가 없습니다 — 건너뜁니다.');
    return;
  }

  for (const show of targets) {
    if (outOfBudget()) {
      console.log(`  · 시간 상한(${Math.round(BUDGET_MS / 1000)}초)에 닿아 남은 작품은 다음 실행으로 미룹니다.`);
      report.budgetExceeded = true;
      break;
    }
    const links = (Array.isArray(show.officialLinks) ? show.officialLinks : []).filter((l) => l && l.url);
    const done = new Set();
    for (const link of links) {
      const adapter = adapterFor(link.url);
      if (!adapter || done.has(adapter.name)) continue;
      done.add(adapter.name);
      const changed = [];
      try {
        const res = await adapter.run(show, link.url);
        if (res.reason) {
          report.skipped.push({ slug: show.slug, url: link.url, reason: `${adapter.name}: ${res.reason}` });
          if (VERBOSE) console.log(`  - ${show.title} (${adapter.name}) 건너뜀 — ${res.reason}`);
          continue;
        }
        if (res.note) {
          report.notes.push(`${show.title} (${adapter.name}) — ${res.note}`);
          console.log(`  · ${show.title} ← ${adapter.name}: ${res.note}`);
        }
        if (res.venue) fill(show, 'venue', res.venue, changed);
        if (res.period) {
          fill(show, 'periodStart', res.period.start, changed);
          fill(show, 'periodEnd', res.period.end, changed);
        }
        if (res.runtimeText) {
          fill(show, 'runtimeText', res.runtimeText, changed);
          const minutes = runtimeMinutes(res.runtimeText);
          if (minutes) fill(show, 'runtimeMin', minutes, changed);
        }
        if (res.cast && res.cast.length) addCast(show, res.cast, changed);
        if (res.rows && res.rows.length) {
          addPerformances(show, res.rows, changed);
          setCastRoles(show, res.roles || [], res.rows, changed);
        }
        if (res.castRoles) applyCastRoles(show, res.castRoles, changed);
        if (res.scheduleText && isEmpty(show.schedule)) {
          show.schedule = {
            published: res.period ? `${res.period.start.replace(/-/g, '.')} ~ ${res.period.end.replace(/-/g, '.')}` : '',
            note: `공연 시간: ${res.scheduleText}`,
            sourceLabel: res.sourceLabel || adapter.name,
            sourceUrl: link.url,
          };
          changed.push('공연 시간');
        }
        if (changed.length) {
          show.updatedAt = new Date().toISOString();
          report.updated.push({ slug: show.slug, title: show.title, fields: changed, source: adapter.name, url: link.url });
          console.log(`  + ${show.title} ← ${adapter.name}: ${changed.join(', ')}`);
        } else if (VERBOSE) {
          console.log(`  · ${show.title} (${adapter.name}) 새 정보 없음`);
        }
      } catch (err) {
        report.errors.push(`${show.slug} / ${adapter.name}: ${err && err.message ? err.message : err}`);
        console.error(`  ! ${show.title} (${adapter.name}) ${err && err.message ? err.message : err}`);
      }
      await sleep(GAP_MS);
    }
  }

  /* 연극열전 이벤트·공지 게시판 — 작품명이 제목에 있는 글만 이벤트로 */
  try {
    const posts = await collectThebestplayPosts(shows.filter((s) => !ONLY.length || ONLY.includes(s.slug)));
    for (const post of posts) {
      const ev = eventFromPost(post);
      if (!ev) { report.skipped.push({ slug: post.show.slug, url: post.url, reason: '날짜를 읽지 못한 글' }); continue; }
      /* 공지가 정말 이 작품 것인지 검증 — 다른 공연 이름·기간 밖이면 공용 DB 에 넣지 않는다 */
      const verdict = validateNoticeForShow(post.body, post.show, { url: post.url, catalogShows: shows, dates: ev.dates });
      report.notices.checked += 1;
      if (!verdict.ok || verdict.level === 'block') {
        report.notices.blocked += 1;
        report.skipped.push({ slug: post.show.slug, url: post.url, reason: `공지 검증 차단(${verdict.mismatch || 'block'}): ${verdict.message}` });
        console.log(`  ! ${post.show.title} 공지 걸러냄 — ${verdict.message}`);
        continue;
      }
      const changed = [];
      addEvents(post.show, [ev], changed);
      if (changed.length) {
        post.show.updatedAt = new Date().toISOString();
        report.updated.push({ slug: post.show.slug, title: post.show.title, fields: changed, source: `thebestplay-${post.kind}`, url: post.url });
        console.log(`  + ${post.show.title} 이벤트: ${ev.title} (${ev.dateStart}~${ev.dateEnd})`);
      }
    }
  } catch (err) {
    report.errors.push(`thebestplay board: ${err && err.message ? err.message : err}`);
  }

  /* ── 제작사 공식 SNS 보강 (전 작품) ────────────────────────────────
     catalog/producers.json 에 확인된 주소만 보탠다. 이미 있는 주소는 건드리지 않는다. */
  let producerLinks = 0;
  for (const show of shows) {
    if (ONLY.length && !ONLY.includes(show.slug)) continue;
    const changed = [];
    const added = addProducerLinks(show, changed);
    if (!added) continue;
    producerLinks += added;
    show.updatedAt = new Date().toISOString();
    const links = Array.isArray(show.officialLinks) ? show.officialLinks : [];
    report.updated.push({ slug: show.slug, title: show.title, fields: changed, source: 'producers.json', url: links[links.length - 1].url });
    console.log(`  + ${show.title} ← 제작사 공식 SNS ${added}개`);
  }

  /* ── 공용 극장 좌석배치도 연결 (비어 있는 venueId 만) ────────────── */
  const venueLinked = linkShowVenues(shows, VENUES);

  const changedShows = report.updated.length;
  console.log(`\n보강한 작품 ${changedShows}편 · 건너뜀 ${report.skipped.length}건 · 오류 ${report.errors.length}건${report.budgetExceeded ? ' · 시간 상한 도달' : ''}`);
  console.log(`  제작사 공식 링크 +${producerLinks}개 · 극장 좌석배치도 연결 ${venueLinked}편 · 공지 검증 ${report.notices.checked}건(차단 ${report.notices.blocked})`);
  for (const [host, s] of Object.entries(report.sources)) {
    console.log(`  ${host}: 성공 ${s.ok} · 차단 ${s.blocked} · 타임아웃 ${s.timeout} · JS전용 ${s.jsonly} · 없음 ${s.notFound} · 오류 ${s.error}`);
  }

  if (process.env.GITHUB_STEP_SUMMARY) {
    const lines = [
      '## 예매처·공식 페이지 부분 수집',
      '',
      `- 대상 작품: ${targets.length}편 · 보강 ${changedShows}편 · 건너뜀 ${report.skipped.length}건 · 오류 ${report.errors.length}건`,
      `- 제작사 공식 링크 +${producerLinks}개 · 극장 좌석배치도 연결 ${venueLinked}편 · 공지 검증 ${report.notices.checked}건(차단 ${report.notices.blocked})`,
      '',
      ...Object.entries(report.sources).map(([host, s]) =>
        `- \`${host}\`: 성공 ${s.ok} · 차단 ${s.blocked} · 타임아웃 ${s.timeout} · JS전용 ${s.jsonly} · 오류 ${s.error}`),
      '',
      ...report.updated.slice(0, 30).map((u) => `- **${u.title}** (${u.source}) — ${u.fields.join(', ')}`),
      report.skipped.length ? `\n<details><summary>건너뛴 페이지 ${report.skipped.length}건</summary>\n\n${report.skipped.slice(0, 40).map((s) => `- ${s.slug}: ${s.reason} — ${s.url}`).join('\n')}\n\n</details>` : '',
      '',
    ];
    try { fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines.join('\n')}\n`); } catch (_) { /* 요약은 없어도 된다 */ }
  }

  if (!changedShows) {
    console.log('바뀐 내용이 없습니다 — 카탈로그 파일을 건드리지 않았습니다.');
    return;
  }
  if (DRY_RUN) {
    console.log('(dry-run) 파일을 쓰지 않았습니다.');
    return;
  }
  /* 쓰기 전에 형식을 확인한다 (배포가 깨지지 않게) */
  for (const show of shows) {
    for (const p of show.performances || []) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(p.date)) || !/^\d{2}:\d{2}$/.test(String(p.time))) {
        throw new Error(`회차 형식 오류: ${show.slug} ${p.date} ${p.time}`);
      }
    }
    for (const e of show.events || []) {
      if (!e.id || !e.title || !Array.isArray(e.dates) || !e.dates.length) throw new Error(`이벤트 형식 오류: ${show.slug} ${e.title}`);
      if (e.dates.some((d) => !/^\d{4}-\d{2}-\d{2}$/.test(String(d)))) throw new Error(`이벤트 날짜 오류: ${show.slug} ${e.title}`);
    }
  }
  catalog.shows = shows;
  catalog.generatedAt = new Date().toISOString();
  fs.writeFileSync(CATALOG_PATH, `${JSON.stringify(catalog, null, 2)}\n`, 'utf8');
  console.log(`카탈로그 저장 — ${CATALOG_PATH}`);
}

main().catch((err) => {
  /* 수집은 부가 기능이다 — 어떤 이유로든 워크플로를 실패시키지 않는다 */
  console.error('부분 수집 중 오류:', err && err.stack ? err.stack : err);
  process.exit(0);
});
