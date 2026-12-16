#!/usr/bin/env node
/* =========================================================================
   연뮤 정산판 v2 — 좌석배치도 제보 반영 (57차)
   -------------------------------------------------------------------------
   앱의 `✏️ 작품 정보` → `💺 좌석배치도 이미지 등록` 에서 올린 제보는 중계 서버
   (Cloudflare Worker `POST /contribute-seatmap`)가 `catalog/seatmap-requests/*.json`
   으로 PR 브랜치에 담아 둡니다. 이 스크립트는 그 제보를 읽어
   `catalog/shows.json` 의 해당 작품 `seatMapImages` 에 **더하고**, 제보 파일은 지웁니다.

   워커가 직접 shows.json 을 고치지 않는 이유: 파일이 4.3MB(2,400작품)라
   Workers 무료 플랜 CPU(요청당 10ms)를 base64 인코딩만으로 넘깁니다.
   무거운 편집은 저장소의 GitHub Actions 가 대신 합니다.

   지키는 것
     · 작품을 찾지 못하면 아무것도 쓰지 않고 실패한다(엉뚱한 작품에 붙이지 않는다).
     · 이미 있는 항목(`src` 또는 같은 `kind`+`label`+`sourceUrl`)은 다시 더하지 않는다.
     · 제보 파일의 값은 모양을 검사한 뒤에만 쓴다(임의 키·긴 문자열 거절).
     · 기본은 미리보기(dry-run). `--write` 를 줘야 파일을 고친다.

   쓰임
     node scripts/apply-seatmap-requests.mjs            # 미리보기
     node scripts/apply-seatmap-requests.mjs --write    # 반영 + 제보 파일 삭제
   ========================================================================= */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeTitle, looseTitle } from '../js/catalog.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const REQUESTS_DIR = process.env.SEATMAP_REQUESTS_DIR || path.join(ROOT, 'catalog', 'seatmap-requests');
const CATALOG_PATH = process.env.CATALOG_PATH || path.join(ROOT, 'catalog', 'shows.json');
const WRITE = process.argv.includes('--write');

const KINDS = new Set(['vendor', 'grade', 'vendor-grade']);
const KIND_LABEL = { vendor: '예매처별 좌석배치도', grade: '등급별 좌석배치도', 'vendor-grade': '예매처·등급별 좌석배치도' };

const log = (...a) => console.log(...a);
const fail = (message) => { const err = new Error(message); err.code = 'seatmap_request_invalid'; throw err; };
const line = (value, max) => String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, max);

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    fail(`${path.basename(file)}: JSON 을 읽지 못했습니다 (${err.message}).`);
    return null;
  }
}

/* 제보 JSON 모양 검사 — 앱이 만든 형식만 받는다 */
function checkRequest(raw, file) {
  const name = path.basename(file);
  if (!raw || typeof raw !== 'object') fail(`${name}: 본문이 비어 있습니다.`);
  if (String(raw.kind || '') !== 'seatmap-request') fail(`${name}: kind 가 seatmap-request 가 아닙니다.`);
  const seat = raw.seatMap && typeof raw.seatMap === 'object' ? raw.seatMap : null;
  if (!seat) fail(`${name}: seatMap 이 없습니다.`);
  const kind = String(seat.kind || '').toLowerCase();
  if (!KINDS.has(kind)) fail(`${name}: seatMap.kind 가 올바르지 않습니다(${seat.kind}).`);
  const src = String(seat.src || '').trim();
  if (!/^\.\/catalog\/seatmaps\/[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp)$/i.test(src)) {
    fail(`${name}: seatMap.src 가 catalog/seatmaps 안의 이미지가 아닙니다(${src}).`);
  }
  const imagePath = path.join(ROOT, src.replace(/^\.\//, ''));
  if (!fs.existsSync(imagePath)) fail(`${name}: 이미지 파일이 없습니다(${src}).`);
  const show = raw.show && typeof raw.show === 'object' ? raw.show : {};
  const title = line(show.title, 120);
  if (!title) fail(`${name}: show.title 이 없습니다.`);
  const sourceUrl = String(seat.sourceUrl || '').trim();
  if (sourceUrl && !/^https?:\/\//i.test(sourceUrl)) fail(`${name}: sourceUrl 이 http(s) 주소가 아닙니다.`);
  return {
    file,
    name,
    show: { id: line(show.id, 80), slug: line(show.slug, 80), title },
    seatMap: {
      kind,
      label: line(seat.label, 60) || KIND_LABEL[kind],
      vendor: line(seat.vendor, 80),
      grades: line(seat.grades, 80),
      src,
      sourceUrl,
      note: line(seat.note, 300),
    },
  };
}

/* 작품 찾기 — slug → id → 정확한 제목 → 띄어쓰기 무시 제목 → 별칭 */
function findShow(shows, req) {
  const { slug, id, title } = req.show;
  if (slug) {
    const hit = shows.find((s) => s.slug === slug);
    if (hit) return hit;
  }
  if (id) {
    const hit = shows.find((s) => s.id === id);
    if (hit) return hit;
  }
  const exact = normalizeTitle(title);
  const loose = looseTitle(title);
  const hit = shows.find((s) => normalizeTitle(s.title) === exact)
    || shows.find((s) => looseTitle(s.title) === loose);
  if (hit) return hit;
  return shows.find((s) => (Array.isArray(s.aliases) ? s.aliases : []).some((alias) => looseTitle(alias) === loose)) || null;
}

function stampOf(date = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getUTCFullYear()}${p(date.getUTCMonth() + 1)}${p(date.getUTCDate())}${p(date.getUTCHours())}${p(date.getUTCMinutes())}${p(date.getUTCSeconds())}`;
}

function main() {
  if (!fs.existsSync(REQUESTS_DIR)) {
    log('좌석배치도 제보 폴더가 없습니다 — 할 일이 없습니다.');
    return;
  }
  const files = fs.readdirSync(REQUESTS_DIR).filter((f) => f.endsWith('.json')).sort();
  if (!files.length) {
    log('반영할 좌석배치도 제보가 없습니다.');
    return;
  }

  const catalog = readJson(CATALOG_PATH);
  const shows = Array.isArray(catalog && catalog.shows) ? catalog.shows : null;
  if (!shows) fail('catalog/shows.json 에 shows 배열이 없습니다.');

  const applied = [];
  const problems = [];

  for (const name of files) {
    const file = path.join(REQUESTS_DIR, name);
    try {
      const req = checkRequest(readJson(file), file);
      const show = findShow(shows, req);
      if (!show) fail(`${name}: catalog/shows.json 에서 "${req.show.title}" 작품을 찾지 못했습니다.`);
      const maps = Array.isArray(show.seatMapImages) ? show.seatMapImages : [];
      const duplicate = maps.some((m) => m && (
        m.src === req.seatMap.src
        || (String(m.kind || '') === req.seatMap.kind
          && line(m.label, 60) === req.seatMap.label
          && String(m.sourceUrl || '') === req.seatMap.sourceUrl)
      ));
      if (!duplicate) {
        const base = String(show.slug || show.id || 'show').replace(/[^A-Za-z0-9-]+/g, '-');
        maps.push({
          id: `${base}-seatmap-${stampOf()}`,
          label: req.seatMap.label,
          kind: req.seatMap.kind,
          ...(req.seatMap.vendor ? { vendor: req.seatMap.vendor } : {}),
          ...(req.seatMap.grades ? { grades: req.seatMap.grades } : {}),
          src: req.seatMap.src,
          ...(req.seatMap.sourceUrl ? { sourceUrl: req.seatMap.sourceUrl } : {}),
          sourceLabel: '앱 사용자 제보 (검수 후 반영)',
          ...(req.seatMap.note ? { note: req.seatMap.note } : {}),
        });
        show.seatMapImages = maps;
      }
      applied.push({ name, show: show.title, label: req.seatMap.label, duplicate });
    } catch (err) {
      problems.push(String(err && err.message ? err.message : err));
    }
  }

  for (const row of applied) {
    log(`${row.duplicate ? '· 이미 있음' : '＋ 반영'} — ${row.show} / ${row.label}  (${row.name})`);
  }
  for (const problem of problems) log(`✗ ${problem}`);

  if (problems.length) {
    log('\n제보를 반영하지 못했습니다. PR 을 그대로 두고 관리자가 직접 확인해야 합니다.');
    process.exitCode = 1;
    return;
  }

  if (!WRITE) {
    log(`\n미리보기입니다 — 실제로 쓰려면 --write 를 주세요(${applied.length}건).`);
    return;
  }

  fs.writeFileSync(CATALOG_PATH, `${JSON.stringify(catalog, null, 2)}\n`, 'utf8');
  for (const row of applied) {
    try { fs.unlinkSync(path.join(REQUESTS_DIR, row.name)); } catch (_) { /* 이미 없으면 그냥 넘어간다 */ }
  }
  log(`\n${applied.length}건을 catalog/shows.json 에 반영하고 제보 파일을 지웠습니다.`);
}

try {
  main();
} catch (err) {
  console.error(`✗ ${err && err.message ? err.message : err}`);
  process.exitCode = 1;
}
