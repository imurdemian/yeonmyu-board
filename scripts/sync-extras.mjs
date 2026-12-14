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

const UA = 'yeonmyu-board-catalog/1.0 (+https://github.com/imurdemian/yeonmyu-board)';
const TIMEOUT_MS = 12000;
const GAP_MS = 500;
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
  notices: { checked: 0, blocked: 0 },
};
const bump = (host, key) => {
  if (!report.sources[host]) report.sources[host] = { ok: 0, blocked: 0, timeout: 0, jsonly: 0, notFound: 0, error: 0, pages: 0 };
  report.sources[host][key] += 1;
};

/* ── HTTP ─────────────────────────────────────────────────────────── */
async function fetchPage(url) {
  const host = (() => { try { return new URL(url).host; } catch (_) { return url; } })();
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
  for (let i = start + 2; i < lines.length; i += 1) {
    if (/^\d{1,2}[.\-/]\d{1,2}/.test(lines[i])) break;
    if (/^[가-힣]{1,6}$/.test(lines[i]) && !/^(날짜|시간)$/.test(lines[i])) roles.push(lines[i]);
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

  const start = lines.findIndex((l, i) => l === '일시' && /^[가-힣]{2,6}$/.test(lines[i + 1] || ''));
  if (start < 0) return { reason: 'no-table' };
  const roles = [];
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^\d{1,2}[.\-/]\d{1,2}$/.test(lines[i])) break;
    if (/^[가-힣]{1,6}$/.test(lines[i])) roles.push(lines[i]);
  }
  const parsed = parseCastSchedule(lines.slice(start, Math.min(lines.length, start + 400)).join('\n'), {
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

function addPerformances(show, rows, changed) {
  if (!Array.isArray(rows) || !rows.length) return 0;
  const map = new Map((show.performances || []).map((p) => [`${p.date} ${p.time}`, p]));
  let added = 0;
  for (const row of rows) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(row.date) || !/^\d{2}:\d{2}$/.test(row.time)) continue;
    const key = `${row.date} ${row.time}`;
    if (map.has(key)) continue;
    map.set(key, { date: row.date, time: row.time, cast: row.cast.slice() });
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

/* ── 어댑터 선택 ──────────────────────────────────────────────────── */
function adapterFor(url) {
  let host = '';
  try { host = new URL(url).host.toLowerCase(); } catch (_) { return null; }
  if (host.endsWith('reticket.co.kr')) return { name: 'reticket', run: collectReticket };
  if (host.endsWith('musical-moa.vercel.app')) return { name: 'musical-moa', run: collectMusicalMoa };
  if (host.endsWith('thebestplay.co.kr')) return { name: 'thebestplay', run: collectThebestplayPerf };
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
  const targets = shows.filter((s) => {
    if (ONLY.length && !ONLY.includes(s.slug)) return false;
    const links = Array.isArray(s.officialLinks) ? s.officialLinks : [];
    return links.some((l) => l && l.url && adapterFor(l.url));
  }).slice(0, MAX_SHOWS);

  console.log(`부분 자동 수집 — 대상 작품 ${targets.length}편 (카탈로그 ${shows.length}편)`);
  if (!targets.length) {
    console.log('수집할 수 있는 공식 페이지가 없습니다 — 건너뜁니다.');
    return;
  }

  for (const show of targets) {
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
  console.log(`\n보강한 작품 ${changedShows}편 · 건너뜀 ${report.skipped.length}건 · 오류 ${report.errors.length}건`);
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
