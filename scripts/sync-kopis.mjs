#!/usr/bin/env node
/* =========================================================================
   연뮤 정산판 v2 — KOPIS 공연정보 자동 수집 (3단계)
   -------------------------------------------------------------------------
   KOPIS(공연예술통합전산망) 오픈API 에서 **서울 지역 연극·뮤지컬**의
   공연 중(02)·공연 예정(01) 작품을 받아 `catalog/shows.json` 에 더한다.

   원칙
     · 인증키는 오직 환경변수 `KOPIS_API_KEY` 로만 받는다. 출력·파일·로그에
       절대 남기지 않는다 (이 스크립트는 키를 print 하지 않는다).
     · 이미 있는 작품(직접 정리한 9개 작품 포함)의 `events`·`performances`·
       `castRoles`·`actorBirthYear`·`officialLinks`·로컬 포스터는 **건드리지
       않는다.** KOPIS 는 `kopisId`·`kopisState`(공연중·공연예정일 때만)를
       채우고, 종연일 `periodEnd` 는 KOPIS 종연일이 **더 늦을 때만** 늘려
       반영한다(연장 자동 반영 — 축소·수동 보정값은 건드리지 않는다).
     · 새 작품만 상세 API(`pblprfr/{mt20id}`)로 출연진·러닝타임·예매처 링크·
       포스터를 받는다. 요청 사이에 짧은 간격을 둔다.
     · 포스터는 `https://kopis.or.kr/...` 로 정규화한 주소에서 내려받아
       `catalog/posters/<slug>.jpg` (가로 400px) 로 줄여 둔다. 줄이지 못하면
       원격 HTTPS 주소를 그대로 쓴다 (혼합 콘텐츠 없음).

   쓰임
     node scripts/sync-kopis.mjs                 # 수집 + 카탈로그 병합
     node scripts/sync-kopis.mjs --dry-run       # 세기만 (파일 안 씀)
     node scripts/sync-kopis.mjs --max-new=5     # 새 작품 수 제한 (시험용)
     node scripts/sync-kopis.mjs --no-posters    # 포스터 내려받기 생략
     node scripts/sync-kopis.mjs --days=30       # 조회 창 (KOPIS 최대 31일)
   ========================================================================= */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
/* 작품 맞추기는 앱과 같은 규칙을 쓴다 (js/catalog.js) — 제목 앞 `뮤지컬`·`연극`
   말머리나 띄어쓰기만 달라도 같은 작품으로 잇는다. */
import { normalizeTitle, findMatch } from '../js/catalog.js';
/* 공용 극장 좌석배치도(catalog/venues.json) — 작품마다 venueId 를 붙여 둔다.
   앱은 이 값으로 그 극장의 좌석배치도를 바로 찾는다. */
import { matchVenue, linkShowVenues, validateVenues } from '../js/venues.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const CATALOG_PATH = process.env.CATALOG_PATH || path.join(ROOT, 'catalog', 'shows.json');
const POSTER_DIR = path.join(ROOT, 'catalog', 'posters');
const WORK_DIR = process.env.SYNC_WORK_DIR || path.join(os.tmpdir(), 'yeonmyu-sync');

const BASE = 'https://kopis.or.kr/openApi/restful';
const SOURCE_NAME = 'KOPIS 공연예술통합전산망';
const SOURCE_URL = 'https://www.kopis.or.kr';
const PAGE_ROWS = 100;
const MAX_PAGES = 12;
const REQ_GAP_MS = 130;
const POSTER_MAX_W = 400;
const MAX_LINKS = 5;

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(`--${name}`);
const valueOf = (name, fallback) => {
  const hit = argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const DRY_RUN = flag('dry-run');
const NO_POSTERS = flag('no-posters');
const DAYS = Math.min(31, Math.max(1, Number(valueOf('days', 30)) || 30));
const MAX_NEW = Number(valueOf('max-new', 0)) || 0;
const DUMP_PATH = valueOf('dump', '');
/* ── 백필(과거 공연 되돌아 모으기) 옵션 ───────────────────────────────
   node scripts/sync-kopis.mjs --year=2026 --include-ended
   node scripts/sync-kopis.mjs --from=20260101 --to=20260130 --include-ended
   --time-budget=초 안에서 받을 수 있는 만큼만 받고 저장한다(이어 돌리면 됨).
   --list-cache/--detail-cache 는 KOPIS 응답을 파일로 기억해 다시 안 부른다. */
const FROM_ARG = valueOf('from', '');
const TO_ARG = valueOf('to', '');
const YEAR = Number(valueOf('year', 0)) || 0;
const INCLUDE_ENDED = flag('include-ended');
const NO_EXTRAS = flag('no-extras');
const LIST_CACHE = valueOf('list-cache', '');
const DETAIL_CACHE = valueOf('detail-cache', '');
const TIME_BUDGET = Number(valueOf('time-budget', 0)) || 0;

const KEY = process.env.KOPIS_API_KEY || '';

/* ── 공용 극장 좌석배치도 읽기 ───────────────────────────────────────
   파일이 없거나 형식이 틀려도 수집은 그대로 돈다 (venueId 만 못 붙는다). */
const VENUES_PATH = process.env.VENUES_PATH || path.join(ROOT, 'catalog', 'venues.json');
const VENUES = (() => {
  try {
    if (!fs.existsSync(VENUES_PATH)) {
      console.error(`극장 좌석배치도 파일이 없습니다: ${VENUES_PATH} — venueId 는 붙이지 않습니다.`);
      return [];
    }
    const data = JSON.parse(fs.readFileSync(VENUES_PATH, 'utf8'));
    validateVenues(data);
    return Array.isArray(data.venues) ? data.venues : [];
  } catch (err) {
    console.error(`극장 좌석배치도를 읽지 못했습니다: ${err && err.message}`);
    return [];
  }
})();
const venueIdFor = (venue) => {
  if (!VENUES.length) return '';
  const hit = matchVenue(VENUES, venue);
  return hit ? hit.id : '';
};

/* ── 예매처·공식 페이지 부분 수집 (10차 수정) ─────────────────────────
   KOPIS 가 주지 않는 회차별 캐스팅·이벤트 공지를 공식 페이지에서 보탠다.
   KOPIS 키가 없어도 돌게 하고, 어떤 실패도 이 워크플로를 깨뜨리지 않는다. */
function runExtras(reason) {
  const script = path.join(ROOT, 'scripts', 'sync-extras.mjs');
  if (!fs.existsSync(script)) return;
  const args = [script];
  if (DRY_RUN) args.push('--dry-run');
  console.log(`\n— 예매처·공식 페이지 부분 수집 (${reason}) —`);
  const res = spawnSync(process.execPath, args, { cwd: ROOT, stdio: 'inherit', env: process.env, timeout: 10 * 60 * 1000 });
  if (res.error) console.error(`부분 수집을 건너뜁니다: ${res.error.message}`);
  else if (res.status !== 0) console.error(`부분 수집이 ${res.status} 코드로 끝났습니다 — 카탈로그는 그대로입니다.`);
}

if (!KEY) {
  if (!DRY_RUN) runExtras('KOPIS 인증키 없음');
  console.error('KOPIS_API_KEY 가 없습니다 — 금고의 인증키를 환경변수로 넘겨 주세요. (KOPIS 수집은 건너뜁니다)');
  process.exit(0);
}

/* ── 작은 도우미 ──────────────────────────────────────────────────── */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pad2 = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`;
const isoFromDots = (s) => {
  const m = String(s || '').match(/(\d{4})\.(\d{2})\.(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : '';
};
const isoFromStamp = (s) => {
  const m = String(s || '').match(/(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}+09:00` : '';
};

const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
function decodeXml(s) {
  return String(s || '')
    .replace(/&(amp|lt|gt|quot|apos);/g, (_, k) => entities[k])
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/\s+/g, ' ')
    .trim();
}

function tag(block, name) {
  const m = block.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`));
  return m ? decodeXml(m[1]) : '';
}

/* "1시간 40분" · "100분" · "1시간 40분(인터미션 15분)" → 100 */
function runtimeMinutes(text) {
  const s = String(text || '');
  const h = s.match(/(\d+)\s*시간/);
  const m = s.match(/(\d+)\s*분/);
  const total = (h ? Number(h[1]) * 60 : 0) + (m ? Number(m[1]) : 0);
  return total > 0 && total < 600 ? total : null;
}

/* 제목·공연장에서 지역 꼬리표("[서울]", "[대학로]", "[서울 금천]")만 떼어 낸다 */
function stripRegionTags(text) {
  return String(text || '')
    .replace(/(\s*\[\s*[^\]]{1,20}\s*\])+\s*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/* KOPIS 는 공연장 이름을 "정극장 (구. M시어터) (정극장 (구. M시어터))" 처럼
   한 번 더 붙여 주는 경우가 있다 — 같은 말이 괄호 안에 또 오면 떼어 낸다. */
function dedupeVenue(text) {
  let s = String(text || '').replace(/\s+/g, ' ').trim();
  for (let i = 0; i < 3; i += 1) {
    const m = s.match(/^(.*?)\s*\(([\s\S]*)\)\s*$/);
    if (!m) break;
    if (normalizeTitle(m[1]) && normalizeTitle(m[1]) === normalizeTitle(m[2])) {
      s = m[1].trim();
      continue;
    }
    break;
  }
  return s;
}

/* 앱(app.js normalizeTitle)과 같은 방식의 비교용 제목 — js/catalog.js 것을 그대로 쓴다 */
function startsLikeTitle(cand, key) {
  if (!cand || !key || !cand.startsWith(`${key} `)) return false;
  const rest = cand.slice(key.length + 1);
  return /^[([].*[)\]]$/.test(rest) || /^[a-z0-9&'’\-:. ]+$/.test(rest);
}

function splitCast(text) {
  return String(text || '')
    .split(/[,、·/]/)
    .map((n) => n.replace(/\s*등\s*$/, '').trim())
    .filter((n) => n && n !== '등' && n.length <= 20);
}

function httpsPoster(url) {
  const s = String(url || '').trim();
  if (!s) return '';
  return s.replace(/^http:\/\/(www\.)?kopis\.or\.kr\//i, 'https://kopis.or.kr/').replace(/^http:\/\//i, 'https://');
}

/* ── KOPIS 호출 ───────────────────────────────────────────────────── */
async function getXml(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'yeonmyu-board-catalog/1.0 (+https://github.com/imurdemian/yeonmyu-board)', Accept: 'application/xml' },
  });
  const text = await res.text();
  return { status: res.status, text };
}

/* 응답을 파일로 기억한다 — 백필을 여러 번 나눠 돌려도 같은 요청을 다시 부르지 않는다.
   파일 이름에는 인증키가 들어가지 않는다. */
async function getXmlCached(url, cachePath) {
  if (cachePath && fs.existsSync(cachePath)) return { status: 200, text: fs.readFileSync(cachePath, 'utf8'), cached: true };
  const res = await getXml(url);
  if (cachePath && res.status === 200 && res.text.includes('<db')) {
    fs.mkdirSync(path.dirname(cachePath), { recursive: true });
    fs.writeFileSync(cachePath, res.text, 'utf8');
  }
  return res;
}

function listUrl({ from, to, shcate, prfstate, page }) {
  const qs = new URLSearchParams({
    service: KEY,
    stdate: ymd(from),
    eddate: ymd(to),
    signgucode: '11', // 서울
    shcate, // GGGA 뮤지컬 · AAAA 연극
    prfstate, // 02 공연중 · 01 공연예정
    kidstate: 'N', // 아동공연 제외
    cpage: String(page),
    rows: String(PAGE_ROWS),
  });
  return `${BASE}/pblprfr?${qs}`;
}

const GENRES = [
  { shcate: 'GGGA', label: '뮤지컬' },
  { shcate: 'AAAA', label: '연극' },
];
const STATES = [
  { prfstate: '02', label: '공연중' },
  { prfstate: '01', label: '공연예정' },
];
/* 공연완료(03)는 백필할 때만 — 지난 공연까지 카탈로그에 남긴다 */
if (INCLUDE_ENDED) STATES.push({ prfstate: '03', label: '공연완료' });

const stats = { calls: 0, cached: 0, listed: 0, dupList: 0, detail: 0, detailFail: 0, posters: 0, posterFail: 0, byGenre: {} };

async function collectList(from, to) {
  const out = new Map(); // mt20id → row
  for (const g of GENRES) {
    for (const st of STATES) {
      for (let page = 1; page <= MAX_PAGES; page += 1) {
        const cachePath = LIST_CACHE
          ? path.join(LIST_CACHE, `${ymd(from)}_${ymd(to)}_${g.shcate}_${st.prfstate}_${page}.xml`)
          : '';
        const { status, text, cached } = await getXmlCached(listUrl({ from, to, shcate: g.shcate, prfstate: st.prfstate, page }), cachePath);
        stats.calls += 1;
        if (cached) stats.cached += 1;
        if (status !== 200) {
          console.error(`목록 응답 ${status} (${g.label}/${st.label} ${page}쪽) — 이 조회는 건너뜁니다.`);
          break;
        }
        const rows = [...text.matchAll(/<db>([\s\S]*?)<\/db>/g)].map((m) => m[1]);
        for (const b of rows) {
          const id = tag(b, 'mt20id');
          if (!id) continue;
          stats.listed += 1;
          if (out.has(id)) { stats.dupList += 1; continue; }
          out.set(id, {
            mt20id: id,
            titleRaw: tag(b, 'prfnm'),
            from: isoFromDots(tag(b, 'prfpdfrom')),
            to: isoFromDots(tag(b, 'prfpdto')),
            venueRaw: tag(b, 'fcltynm'),
            posterRaw: tag(b, 'poster'),
            genre: tag(b, 'genrenm') || g.label,
            state: tag(b, 'prfstate') || st.label,
            openrun: tag(b, 'openrun'),
          });
        }
        if (rows.length < PAGE_ROWS) break;
        if (!cached) await sleep(REQ_GAP_MS);
      }
      if (!LIST_CACHE) await sleep(REQ_GAP_MS);
    }
  }
  return out;
}

async function fetchDetail(mt20id) {
  const cachePath = DETAIL_CACHE ? path.join(DETAIL_CACHE, `${mt20id}.xml`) : '';
  const { status, text, cached } = await getXmlCached(`${BASE}/pblprfr/${mt20id}?service=${KEY}`, cachePath);
  stats.calls += 1;
  if (cached) stats.cached += 1;
  stats.detail += 1;
  if (status !== 200) return null;
  const block = (text.match(/<db>([\s\S]*?)<\/db>/) || [])[1] || '';
  if (!block) return null;
  const relates = [...(block.match(/<relates>([\s\S]*?)<\/relates>/) || [])[1]?.matchAll(/<relate>([\s\S]*?)<\/relate>/g) || []]
    .map((m) => ({ label: tag(m[1], 'relatenm'), url: tag(m[1], 'relateurl') }))
    .filter((r) => r.url && /^https?:\/\//i.test(r.url));
  return {
    mt20id,
    title: tag(block, 'prfnm'),
    from: isoFromDots(tag(block, 'prfpdfrom')),
    to: isoFromDots(tag(block, 'prfpdto')),
    venue: tag(block, 'fcltynm'),
    castText: tag(block, 'prfcast'),
    crewText: tag(block, 'prfcrew'),
    runtimeText: tag(block, 'prfruntime'),
    ageText: tag(block, 'prfage'),
    priceText: tag(block, 'pcseguidance'),
    poster: tag(block, 'poster'),
    genre: tag(block, 'genrenm'),
    state: tag(block, 'prfstate'),
    daehakro: tag(block, 'daehakro'),
    child: tag(block, 'child'),
    updatedAt: isoFromStamp(tag(block, 'updatedate')),
    relates,
  };
}

/* ── 카탈로그 → 새 항목 ───────────────────────────────────────────── */
function slugFor(mt20id) {
  return `k-${String(mt20id).toLowerCase()}`;
}

function buildEntry(detail, row) {
  const mt20id = detail.mt20id;
  const slug = slugFor(mt20id);
  const title = stripRegionTags(detail.title || row.titleRaw) || detail.title || row.titleRaw;
  const titleRaw = detail.title || row.titleRaw;
  const venue = dedupeVenue(stripRegionTags(detail.venue || row.venueRaw));
  const periodStart = detail.from || row.from;
  const periodEnd = detail.to || row.to;
  const runtimeMin = runtimeMinutes(detail.runtimeText);
  const runtimeText = String(detail.runtimeText || '').trim();
  const cast = splitCast(detail.castText).slice(0, 40);
  const links = [];
  for (const r of detail.relates || []) {
    if (links.length >= MAX_LINKS) break;
    const name = (r.label || '').replace(/\s+/g, ' ').trim();
    if (links.some((l) => l.url === r.url || (name && l.vendor === name))) continue;
    links.push({ label: name ? `${name} 예매` : '예매처', kind: 'ticket', url: r.url, vendor: name });
  }
  const aliases = [];
  if (titleRaw && titleRaw !== title) aliases.push(titleRaw);
  const posterRemote = httpsPoster(detail.poster || row.posterRaw);
  const venueId = venueIdFor(venue);
  const entry = {
    id: `show_cat_${slug}`,
    slug,
    origin: 'catalog',
    title,
    subtitle: '',
    shortTitle: '',
    aliases,
    venue,
    ...(venueId ? { venueId } : {}),
    periodStart,
    periodEnd,
    runtimeMin,
    runtimeText,
    posterUrl: posterRemote,
    officialLinks: links.map(({ vendor, ...rest }) => rest),
    roles: [],
    cast,
    schedule: null,
    performances: [],
    events: [],
    kopisId: mt20id,
    kopisState: detail.state || row.state || '',
    kopisUpdatedAt: detail.updatedAt || '',
    updatedAt: detail.updatedAt || new Date().toISOString(),
  };
  if (!runtimeMin) delete entry.runtimeMin;
  if (!runtimeText) delete entry.runtimeText;
  return entry;
}

/* ── 포스터 내려받기 (Pillow 있으면 축소, 없으면 원격 주소 유지) ───── */
function downloadPosters(entries) {
  const work = [];
  for (const e of entries) {
    const remote = httpsPoster(e.posterUrl);
    if (!remote || !/kopis\.or\.kr/i.test(remote)) continue;
    work.push({ slug: e.slug, url: remote, out: path.join('catalog', 'posters', `${e.slug}.jpg`) });
  }
  if (!work.length) return new Map();
  fs.mkdirSync(WORK_DIR, { recursive: true });
  fs.mkdirSync(POSTER_DIR, { recursive: true });
  const listPath = path.join(WORK_DIR, 'posters.json');
  fs.writeFileSync(listPath, JSON.stringify(work, null, 0), 'utf8');
  const py = spawnSync('python3', [path.join(ROOT, 'scripts', 'resize-posters.py'), listPath], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
  let payload = null;
  try { payload = JSON.parse(String(py.stdout || '').trim().split('\n').pop() || 'null'); } catch (_) { payload = null; }
  if (!payload || !payload.ok) {
    console.error(`포스터 축소를 건너뜁니다 (${py.status === 3 ? 'Pillow 없음' : (py.stderr || 'algo').slice(0, 200)}). 포스터는 원격 주소로 둡니다.`);
    return new Map();
  }
  const done = new Map();
  for (const [slug, res] of Object.entries(payload.results || {})) {
    if (res && res.ok) done.set(slug, `./catalog/posters/${slug}.jpg`);
    else stats.posterFail += 1;
  }
  stats.posters = done.size;
  return done;
}

/* ── 실행 ─────────────────────────────────────────────────────────── */
async function main() {
  const startedAt = Date.now();
  if (!fs.existsSync(CATALOG_PATH)) {
    console.error(`카탈로그 파일이 없습니다: ${CATALOG_PATH}`);
    process.exit(2);
  }
  const catalog = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8'));
  const shows = Array.isArray(catalog.shows) ? catalog.shows : [];

  const byKopis = new Map();
  const byTitle = new Map();
  for (const s of shows) {
    if (s.kopisId) byKopis.set(String(s.kopisId), s);
    const keys = [s.title, s.shortTitle, ...(Array.isArray(s.aliases) ? s.aliases : [])].map(normalizeTitle).filter(Boolean);
    for (const k of keys) if (!byTitle.has(k)) byTitle.set(k, s);
  }

  /* KOPIS 제목은 "스위니토드 (SWEENEY TODD)"·"아가사 AGATHA" 처럼 영어 부제가
     붙는다. 기존 작품과 같은 작품이 두 번 들어가지 않도록 느슨하게 잇는다.
     앱과 같은 기준(js/catalog.js findMatch)을 먼저 쓰고, 영어 부제만 덧붙은
     제목은 예전처럼 앞부분 비교로 잇는다. */
  function findExisting(row) {
    if (byKopis.has(row.mt20id)) return byKopis.get(row.mt20id);
    const cand = normalizeTitle(stripRegionTags(row.titleRaw));
    if (!cand) return null;
    const loose = findMatch(shows, {
      slug: '',
      title: stripRegionTags(row.titleRaw),
      shortTitle: '',
      aliases: [],
    });
    if (loose) return loose;
    if (byTitle.has(cand)) return byTitle.get(cand);
    for (const [key, show] of byTitle) {
      if (startsLikeTitle(cand, key)) return show;
    }
    return null;
  }

  /* ── 조회 구간 ───────────────────────────────────────────────────
     기본은 오늘부터 30일(매일 도는 수집). --year / --from·--to 로 과거까지
     되돌아 모은다. KOPIS 목록은 한 번에 31일까지만 준다. */
  const parseYmd = (s) => {
    const m = String(s || '').match(/^(\d{4})(\d{2})(\d{2})$/);
    return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
  };
  const windows = [];
  if (YEAR) {
    let d = new Date(YEAR, 0, 1);
    const last = new Date(YEAR, 11, 31);
    while (d <= last) {
      const e = new Date(d);
      e.setDate(e.getDate() + 29);
      const end = e > last ? last : e;
      windows.push([new Date(d), end]);
      d = new Date(end);
      d.setDate(d.getDate() + 1);
    }
    windows.reverse(); // 최근 공연부터 — 같은 제목이 여러 번 공연됐으면 최근 회차가 남는다
  } else if (FROM_ARG || TO_ARG) {
    const today0 = new Date();
    const from0 = parseYmd(FROM_ARG) || new Date(today0.getFullYear(), today0.getMonth(), today0.getDate());
    const to0 = parseYmd(TO_ARG) || new Date(from0.getFullYear(), from0.getMonth(), from0.getDate() + DAYS - 1);
    let d = new Date(from0);
    while (d <= to0) {
      const e = new Date(d);
      e.setDate(e.getDate() + 29);
      const end = e > to0 ? to0 : e;
      windows.push([new Date(d), end]);
      d = new Date(end);
      d.setDate(d.getDate() + 1);
    }
  } else {
    const from0 = new Date();
    const to0 = new Date(from0.getFullYear(), from0.getMonth(), from0.getDate() + DAYS - 1);
    windows.push([from0, to0]);
  }
  const stateLabels = STATES.map((s) => s.label).join('·');
  console.log(`KOPIS 수집 — ${windows.map(([a, b]) => `${ymd(a)}~${ymd(b)}`).join(', ')} · 서울 · 뮤지컬/연극 · ${stateLabels}`);
  const rows = new Map();
  for (const [winFrom, winTo] of windows) {
    const part = await collectList(winFrom, winTo);
    let added = 0;
    for (const [id, row] of part) {
      if (rows.has(id)) continue;
      rows.set(id, row);
      added += 1;
    }
    console.log(`  ${ymd(winFrom)}~${ymd(winTo)} → ${part.size}편 (새로 ${added}편)`);
  }
  console.log(`목록 ${rows.size}편 (응답 행 ${stats.listed} · 중복 ${stats.dupList} · 캐시 ${stats.cached}회)`);
  if (!rows.size) {
    console.error('KOPIS 목록이 비어 있습니다 (점검 중이거나 응답이 없음) — 카탈로그를 건드리지 않고 끝냅니다.');
    return;
  }

  const matched = [];
  const fresh = [];
  for (const row of rows.values()) {
    const existing = findExisting(row);
    if (existing) { matched.push({ row, show: existing }); continue; }
    fresh.push(row);
  }
  console.log(`이미 카탈로그에 있음 ${matched.length}편 · 새 작품 ${fresh.length}편`);
  if (matched.length) {
    console.log(`  연결: ${matched.map((m) => `${m.show.title} ← ${m.row.mt20id}`).join(' / ')}`);
  }

  /* 기존 작품에는 kopisId · kopisState · periodEnd(연장만) 를 채운다 —
     events·performances·officialLinks·castRoles 등 나머지 값은 절대 손대지 않는다 */
  let linked = 0;
  let stateFixed = 0;
  let periodFixed = 0;
  for (const { row, show } of matched) {
    if (!show.kopisId) {
      show.kopisId = row.mt20id;
      linked += 1;
    }
    /* 2026-12-27 — 목록은 공연중·공연예정 작품만 주므로 상태가 비었거나 다르면 KOPIS 기준으로
       맞춘다(공연예정 → 공연중 등). 그 밖의 상태 문자열(공연완료 등)은 건드리지 않는다. */
    if ((row.state === '공연중' || row.state === '공연예정') && show.kopisState !== row.state) {
      show.kopisState = row.state;
      stateFixed += 1;
    }
    /* 2026-12-27 — 종연일이 기존 값보다 **더 늦을 때만** 반영한다(연장 자동 반영).
       수동으로 더 길게 보정한 기간이나 축소(오탐)는 건드리지 않는다. */
    if (row.to && show.periodEnd && row.to > String(show.periodEnd)) {
      show.periodEnd = row.to;
      periodFixed += 1;
    }
    if (!show.updatedAt) show.updatedAt = new Date().toISOString();
  }

  const targets = MAX_NEW > 0 ? fresh.slice(0, MAX_NEW) : fresh;
  const created = [];
  let childSkipped = 0;
  let stoppedEarly = false;
  const budgetOver = () => TIME_BUDGET > 0 && (Date.now() - startedAt) / 1000 >= TIME_BUDGET;
  const childSet = new Set((catalog.kopisSkippedChild || []).map(String));
  const childBefore = childSet.size;
  let handled = 0;
  for (const row of targets) {
    if (budgetOver()) { stoppedEarly = true; break; }
    if (childSet.has(String(row.mt20id))) continue; // 이미 아동공연으로 걸러 둔 작품은 다시 받지 않는다
    const detail = await fetchDetail(row.mt20id);
    handled += 1;
    if (!detail) { stats.detailFail += 1; console.error(`상세 실패: ${row.mt20id} ${row.titleRaw}`); await sleep(REQ_GAP_MS); continue; }
    if (detail.child === 'Y') { childSkipped += 1; childSet.add(String(row.mt20id)); await sleep(REQ_GAP_MS); continue; } // 아동공연 제외
    created.push(buildEntry(detail, row));
    await sleep(REQ_GAP_MS);
  }
  console.log(`상세 조회 ${created.length}편 (아동공연 제외 ${childSkipped} · 실패 ${stats.detailFail}${stoppedEarly ? ' · 시간 예산으로 잠시 멈춤' : ''})`);

  /* 같은 제목이 두 번 들어오는 경우(상설공연의 여러 공연장 등)는 앱에서 한 작품으로
     합쳐지므로, 카탈로그에도 하나만 넣는다 — 더 오래 하는 쪽을 남긴다. */
  const titleSeen = new Map();
  const unique = [];
  for (const e of created) {
    const key = normalizeTitle(e.title);
    const prev = titleSeen.get(key);
    if (!prev) { titleSeen.set(key, e); unique.push(e); continue; }
    const better = String(e.periodEnd) > String(prev.periodEnd)
      || (String(e.periodEnd) === String(prev.periodEnd) && e.officialLinks.length > prev.officialLinks.length);
    if (better) {
      unique[unique.indexOf(prev)] = e;
      titleSeen.set(key, e);
    }
  }
  const sameTitleDropped = created.length - unique.length;
  created.length = 0;
  created.push(...unique);

  if (!NO_POSTERS && created.length && !DRY_RUN) {
    const done = downloadPosters(created);
    for (const e of created) {
      const local = done.get(e.slug);
      if (local) e.posterUrl = local;
    }
    console.log(`포스터 ${done.size}장 축소 저장 (실패 ${stats.posterFail})`);
  }

  created.sort((a, b) => String(a.periodStart).localeCompare(String(b.periodStart)) || a.title.localeCompare(b.title, 'ko'));

  if (DUMP_PATH) {
    fs.mkdirSync(path.dirname(path.resolve(ROOT, DUMP_PATH)), { recursive: true });
    fs.writeFileSync(path.resolve(ROOT, DUMP_PATH), `${JSON.stringify({ report: stats, created }, null, 2)}\n`, 'utf8');
    console.log(`조회 결과를 ${DUMP_PATH} 에 적었습니다.`);
  }

  const next = {
    ...catalog,
    sourceNote: '작품의 공식 공연 정보만 담았습니다. 개인 예매·좌석·금액 정보는 없습니다. 자료 제공: KOPIS 공연예술통합전산망(https://www.kopis.or.kr)',
    sources: [
      {
        name: SOURCE_NAME,
        url: SOURCE_URL,
        kind: 'public-api',
        collectedAt: new Date().toISOString(),
        window: windows.length
          ? `${windows[windows.length - 1][0].getFullYear()}-${pad2(windows[windows.length - 1][0].getMonth() + 1)}-${pad2(windows[windows.length - 1][0].getDate())} ~ ${windows[0][1].getFullYear()}-${pad2(windows[0][1].getMonth() + 1)}-${pad2(windows[0][1].getDate())}`
          : '',
      },
    ],
    kopisSkippedChild: Array.from(childSet).sort(),
    shows: [...shows, ...created],
  };

  /* 공용 극장 좌석배치도 연결 — 비어 있는 venueId 만 채운다 */
  const venueLinked = linkShowVenues(next.shows, VENUES);

  const report = {
    window: windows.map(([a, b]) => `${ymd(a)}~${ymd(b)}`).join(','),
    listed: rows.size,
    matchedExisting: matched.length,
    linkedKopisId: linked,
    stateFixed,
    periodFixed,
    newShows: created.length,
    freshRemaining: Math.max(0, fresh.length - handled),
    detailCalls: stats.detail,
    detailFailures: stats.detailFail,
    childSkipped,
    sameTitleDropped,
    posters: stats.posters,
    posterFailures: stats.posterFail,
    venueLinked,
    totalShowsAfter: next.shows.length,
    apiCalls: stats.calls,
    stoppedEarly,
    dryRun: DRY_RUN,
  };
  console.log(JSON.stringify(report, null, 2));

  if (DRY_RUN) {
    console.log('(dry-run) 파일을 쓰지 않았습니다.');
    return;
  }

  /* 새 작품도 없고 기존 작품에 채울 값도 없으면 파일을 건드리지 않는다 —
     `sources.collectedAt` 만 바뀌어 매일 빈 커밋이 생기는 것을 막는다. */
  const nothingNew = created.length === 0 && linked === 0 && stateFixed === 0 && periodFixed === 0 && venueLinked === 0 && childSet.size === childBefore;
  if (nothingNew) {
    console.log(`변경 없음 — 카탈로그 ${shows.length}편 그대로 (파일을 건드리지 않았습니다)`);
    return;
  }

  fs.writeFileSync(CATALOG_PATH, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
  console.log(`카탈로그 저장 — 작품 ${next.shows.length}편 (새로 ${created.length}편)`);

  if (process.env.GITHUB_STEP_SUMMARY) {
    try {
      fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, [
        '## KOPIS 공연정보 수집',
        '',
        `- 조회 창: ${report.window} · 서울 · 연극/뮤지컬 · 공연중·공연예정`,
        `- KOPIS 목록 ${report.listed}편 · 새 작품 **${report.newShows}**편 · 기존 연결 ${report.linkedKopisId}편 · 상태 갱신 ${report.stateFixed}편 · 기간 연장 **${report.periodFixed}**편`,
        `- 상세 조회 ${report.detailCalls}회 (실패 ${report.detailFailures}) · 포스터 ${report.posters}장`,
        `- 극장 좌석배치도 연결 ${report.venueLinked}편`,
        `- 카탈로그 전체 **${report.totalShowsAfter}**편`,
        '',
      ].join('\n'));
    } catch (_) { /* 요약은 없어도 된다 */ }
  }
}

main()
  .then(() => { if (!NO_EXTRAS) runExtras('KOPIS 수집 뒤'); })
  .catch((err) => {
    console.error(err && err.stack ? err.stack : err);
    process.exit(2);
  });
