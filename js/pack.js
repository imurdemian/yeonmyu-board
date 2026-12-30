/* =========================================================================
   연뮤 정산판 v4 · 4차 — 내 기기 이미지 팩(IndexedDB) · 개별 배우 사진(BYO)
   -------------------------------------------------------------------------
   · yeonmyu-personal-pack.zip(5개 폴더 9,288장)을 브라우저 안에서 풀어
     IndexedDB(`personalAssets`, key = 저장소 상대경로)에 Blob 으로 담는다.
     ZIP 파서는 표준 내장 API(Blob.slice + DecompressionStream('deflate-raw'))만
     쓴다 — 외부 라이브러리 0 · 번들 증가 거의 0.
   · 성능 원칙: 시작할 때는 키 목록(getAllKeys)만 읽는다. 9,288장 Blob 을
     한꺼번에 메모리에 올리지 않고, 화면에 보일 때 한 장씩 읽어 objectURL 로
     꺼낸 뒤 LRU(150장)만 유지한다.
   · packKey = 저장소 상대경로(예: assets/actors/wilsam-01.webp).
     렌더링 코드는 `pack://<packKey>` · `byo://<showId>|<배우>` 참조 문자열을
     쓰고, `<img data-asset-ref="…">` 에 붙이면 이 모듈이 지연 로딩해 src 를 채운다.
     팩에 없는 키는 참조 자체를 만들지 않으므로 깨진 이미지는 생기지 않는다.
   · 서버·저장소로 아무것도 보내지 않는다. JSON 백업에도 포함되지 않는다.
   ========================================================================= */

import * as db from './db.js';

export const PACK_SCHEME = 'pack://';
export const BYO_SCHEME = 'byo://';
const MAX_URLS = 150;
const ZIP_MANIFEST = 'manifest.json';

let packKeys = new Set();
let byoSet = new Set();
let initPromise = null;
let observer = null;

/* ── 참조(pack:// · byo://) ─────────────────────────────────────── */

export function normalizePackKey(value) {
  let v = String(value || '').trim();
  if (!v) return '';
  if (v.startsWith('./')) v = v.slice(2);
  else if (v.startsWith('/')) v = v.slice(1);
  if (/^assets\//.test(v) || /^catalog\//.test(v)) return v;
  return '';
}

export function isRef(value) {
  const v = String(value || '');
  return v.startsWith(PACK_SCHEME) || v.startsWith(BYO_SCHEME);
}

export function packRef(key) {
  const k = normalizePackKey(key);
  return k && packKeys.has(k) ? `${PACK_SCHEME}${k}` : '';
}

export function refForPack(key) { return packRef(key); }

export function hasPackKey(key) {
  const k = normalizePackKey(key);
  return !!(k && packKeys.has(k));
}

export function byoKeyOf(showId, name) {
  return `${String(showId || '')}|${String(name || '').trim()}`;
}

export function hasByo(showId, name) {
  return byoSet.has(byoKeyOf(showId, name));
}

export function byoRefFor(showId, name) {
  if (!hasByo(showId, name)) return '';
  return `${BYO_SCHEME}${encodeURIComponent(String(showId || ''))}|${encodeURIComponent(String(name || '').trim())}`;
}

export function parseRef(ref) {
  const v = String(ref || '');
  if (v.startsWith(PACK_SCHEME)) return { type: 'pack', key: v.slice(PACK_SCHEME.length) };
  if (v.startsWith(BYO_SCHEME)) {
    const body = v.slice(BYO_SCHEME.length);
    const cut = body.indexOf('|');
    const showId = cut >= 0 ? decodeURIComponent(body.slice(0, cut)) : '';
    const name = cut >= 0 ? decodeURIComponent(body.slice(cut + 1)) : '';
    return { type: 'byo', showId, name, key: byoKeyOf(showId, name) };
  }
  return { type: 'url', key: '' };
}

/* ── 시작 · 키 색인 ─────────────────────────────────────────────── */

export async function init() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    try {
      const [keys, bkeys] = await Promise.all([db.personalAssetKeys(), db.byoKeys()]);
      packKeys = new Set((keys || []).map(String));
      byoSet = new Set((bkeys || []).map(String));
    } catch (err) {
      console.info('[pack] 이미지 팩 색인을 읽지 못했습니다:', err && err.message);
    }
    observe();
    return stats();
  })();
  return initPromise;
}

export function stats() {
  const categories = { actors: 0, seatmaps: 0, posters: 0, revisit: 0, programs: 0, other: 0 };
  for (const k of packKeys) {
    if (k.startsWith('assets/actors/')) categories.actors += 1;
    else if (k.startsWith('catalog/seatmaps/')) categories.seatmaps += 1;
    else if (k.startsWith('catalog/posters/')) categories.posters += 1;
    else if (k.startsWith('assets/revisit/')) categories.revisit += 1;
    else if (k.startsWith('catalog/programs/')) categories.programs += 1;
    else categories.other += 1;
  }
  return { count: packKeys.size, byoCount: byoSet.size, categories };
}

export function packKeyList() { return Array.from(packKeys); }

/* ── 지연 로딩 · objectURL LRU 캐시 ──────────────────────────────── */

const urlCache = new Map(); // ref -> objectURL

function cacheUrl(ref, url) {
  const old = urlCache.get(ref);
  if (old && old !== url) { try { URL.revokeObjectURL(old); } catch (_) { /* noop */ } }
  if (urlCache.has(ref)) urlCache.delete(ref);
  urlCache.set(ref, url);
  while (urlCache.size > MAX_URLS) {
    const first = urlCache.keys().next();
    if (first.done) break;
    const k = first.value;
    const u = urlCache.get(k);
    urlCache.delete(k);
    try { URL.revokeObjectURL(u); } catch (_) { /* noop */ }
  }
}

export function cachedRefUrl(ref) {
  return urlCache.get(ref) || '';
}

export async function blobForRef(ref) {
  if (!isRef(ref)) return null;
  const p = parseRef(ref);
  if (p.type === 'pack') {
    if (!packKeys.has(p.key)) return null;
    try { return await db.personalAssetGet(p.key); } catch (_) { return null; }
  }
  if (p.type === 'byo') {
    try {
      const row = await db.byoGet(p.key);
      return (row && row.blob) || null;
    } catch (_) { return null; }
  }
  return null;
}

export async function resolveRef(ref) {
  if (!ref) return '';
  if (!isRef(ref)) return String(ref);
  const hit = urlCache.get(ref);
  if (hit) { cacheUrl(ref, hit); return hit; }
  const blob = await blobForRef(ref);
  if (!blob) return '';
  const url = URL.createObjectURL(blob);
  cacheUrl(ref, url);
  return url;
}

/** 동기 캐시에 이미 올라온 URL 만 돌려준다(없으면 ''). PNG 캔버스 등에 쓴다. */
export function refUrlSync(ref) {
  if (!ref) return '';
  if (!isRef(ref)) return String(ref);
  return urlCache.get(ref) || '';
}

/* ── DOM 지연 적용(`<img data-asset-ref="…">`) ───────────────────── */

const FACE_HOSTS = '.sp-cast, .ds-actor, .cast-count-chip, .stats-avatar, .seat-cast-chip, .byo-row';

function applyToElement(el) {
  if (!el || !el.getAttribute) return;
  const ref = el.getAttribute('data-asset-ref');
  if (!ref) return;
  const state = el.dataset.assetState;
  if (state === 'done' || state === 'loading') return;
  el.dataset.assetState = 'loading';
  resolveRef(ref).then((url) => {
    if (!url) {
      el.dataset.assetState = 'missing';
      el.classList.add('is-pack-missing');
      return;
    }
    el.src = url;
    el.classList.remove('is-pack-pending');
    el.classList.remove('is-pack-missing');
    if (el.hasAttribute('data-pack-hide')) el.hidden = false;
    el.dataset.assetState = 'done';
    const host = el.closest && el.closest(FACE_HOSTS);
    if (host) host.classList.add('has-face');
  }).catch(() => {
    el.dataset.assetState = 'missing';
    el.classList.add('is-pack-missing');
  });
}

export function hydrate(root = document) {
  if (!root || !root.querySelectorAll) return;
  if (root.matches && root.matches('[data-asset-ref]')) applyToElement(root);
  root.querySelectorAll('[data-asset-ref]').forEach(applyToElement);
}

export function observe() {
  if (observer || typeof MutationObserver === 'undefined' || !document.body) return;
  observer = new MutationObserver((muts) => {
    for (const m of muts) {
      for (const n of m.addedNodes) {
        if (n && n.nodeType === 1) hydrate(n);
      }
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
}

/* ── 개별 배우 사진(BYO) ─────────────────────────────────────────── */

export async function saveByo(showId, name, blob) {
  const key = byoKeyOf(showId, name);
  await db.byoPut({ key, showId: String(showId || ''), name: String(name || '').trim(), blob, updatedAt: new Date().toISOString() });
  byoSet.add(key);
  const ref = `${BYO_SCHEME}${encodeURIComponent(String(showId || ''))}|${encodeURIComponent(String(name || '').trim())}`;
  const old = urlCache.get(ref);
  if (old) { try { URL.revokeObjectURL(old); } catch (_) { /* noop */ } urlCache.delete(ref); }
  cacheUrl(ref, URL.createObjectURL(blob));
  return ref;
}

export async function removeByo(showId, name) {
  const key = byoKeyOf(showId, name);
  await db.byoRemove(key);
  byoSet.delete(key);
  const ref = `${BYO_SCHEME}${encodeURIComponent(String(showId || ''))}|${encodeURIComponent(String(name || '').trim())}`;
  const old = urlCache.get(ref);
  if (old) { try { URL.revokeObjectURL(old); } catch (_) { /* noop */ } urlCache.delete(ref); }
}

export async function clearByoForShow(showId) {
  const pref = `${String(showId || '')}|`;
  const hits = Array.from(byoSet).filter((k) => k.startsWith(pref));
  for (const k of hits) {
    const cut = k.indexOf('|');
    await removeByo(k.slice(0, cut), k.slice(cut + 1));
  }
  return hits.length;
}

/* ── ZIP 파서(외부 라이브러리 0 · Blob.slice + DecompressionStream) ── */

const EOCD_SIG = 0x06054b50;
const CD_SIG = 0x02014b50;
const LFH_SIG = 0x04034b50;

const MIME_BY_EXT = {
  webp: 'image/webp', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
  gif: 'image/gif', avif: 'image/avif', json: 'application/json',
};

function mimeOf(name) {
  const m = String(name || '').toLowerCase().match(/\.([a-z0-9]+)$/);
  return (m && MIME_BY_EXT[m[1]]) || 'application/octet-stream';
}

async function readSlice(file, start, end) {
  return new Uint8Array(await file.slice(start, end).arrayBuffer());
}

export async function readZipDirectory(file) {
  if (!file || typeof file.size !== 'number') throw new Error('ZIP 파일을 읽을 수 없어요.');
  const size = file.size;
  if (size < 22) throw new Error('ZIP 파일이 너무 작아요.');
  const tailLen = Math.min(size, 65557);
  const tailStart = size - tailLen;
  const tail = await readSlice(file, tailStart, size);
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i -= 1) {
    if (tail[i] === 0x50 && tail[i + 1] === 0x4b && tail[i + 2] === 0x05 && tail[i + 3] === 0x06) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('ZIP 파일의 끝 구조(중앙 목록)를 찾지 못했어요.');
  const dv = new DataView(tail.buffer, tail.byteOffset, tail.byteLength);
  const total = dv.getUint16(eocd + 10, true);
  const cdSize = dv.getUint32(eocd + 12, true);
  const cdOffset = dv.getUint32(eocd + 16, true);
  if (cdOffset === 0xffffffff || cdSize === 0xffffffff || total === 0xffff) {
    throw new Error('ZIP64 형식은 지원하지 않아요. 일반 ZIP으로 다시 만들어 주세요.');
  }
  if (cdOffset + cdSize > size) throw new Error('ZIP 중앙 목록 위치가 올바르지 않아요.');
  const cd = await readSlice(file, cdOffset, cdOffset + cdSize);
  const td = new TextDecoder('utf-8');
  const entries = [];
  let p = 0;
  for (let i = 0; i < total; i += 1) {
    if (p + 46 > cd.length) throw new Error('ZIP 중앙 목록이 손상됐어요.');
    const v = new DataView(cd.buffer, cd.byteOffset + p);
    if (v.getUint32(0, true) !== CD_SIG) throw new Error('ZIP 중앙 목록 서명이 올바르지 않아요.');
    const method = v.getUint16(10, true);
    const compSize = v.getUint32(20, true);
    const uncompSize = v.getUint32(24, true);
    const nameLen = v.getUint16(28, true);
    const extraLen = v.getUint16(30, true);
    const commentLen = v.getUint16(32, true);
    const localOffset = v.getUint32(42, true);
    const name = td.decode(cd.subarray(p + 46, p + 46 + nameLen));
    entries.push({ name, method, compSize, uncompSize, localOffset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

async function readZipEntryBlob(file, entry) {
  if (entry.name.endsWith('/')) return null;
  const head = await readSlice(file, entry.localOffset, entry.localOffset + 30);
  if (head.length < 30) throw new Error(`ZIP 항목 머리가 짧아요: ${entry.name}`);
  const hv = new DataView(head.buffer, head.byteOffset, head.byteLength);
  if (hv.getUint32(0, true) !== LFH_SIG) throw new Error(`ZIP 항목 머리 서명 오류: ${entry.name}`);
  const nameLen = hv.getUint16(26, true);
  const extraLen = hv.getUint16(28, true);
  const start = entry.localOffset + 30 + nameLen + extraLen;
  const data = await file.slice(start, start + entry.compSize).arrayBuffer();
  const type = mimeOf(entry.name);
  if (entry.method === 0) return new Blob([data], { type });
  if (entry.method === 8) {
    if (typeof DecompressionStream !== 'function') {
      throw new Error('이 브라우저에서는 ZIP 압축을 풀 수 없어요(DecompressionStream 미지원). Chrome·Edge·Safari 최신 버전에서 열어 주세요.');
    }
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    const buf = await new Response(stream).arrayBuffer();
    if (entry.uncompSize && buf.byteLength !== entry.uncompSize) {
      throw new Error(`ZIP 압축 해제 크기가 맞지 않아요: ${entry.name}`);
    }
    return new Blob([buf], { type });
  }
  throw new Error(`지원하지 않는 ZIP 압축 방식(${entry.method}): ${entry.name}`);
}

const yieldToUi = () => new Promise((resolve) => { setTimeout(resolve, 0); });

/**
 * 개인 이미지 팩 ZIP 을 읽어 IndexedDB 에 저장한다.
 * v4 · 20차 — merge: true 이면 기존 키를 지우지 않고 새 항목 추가·같은 경로 갱신만 한다(관리자 모드 전용).
 * @param {File|Blob} file
 * @param {{merge?: boolean, onProgress?: (p:{done:number,total:number,phase:string})=>void}} opts
 */
export async function importZip(file, { merge = false, onProgress = null } = {}) {
  const entries = await readZipDirectory(file);
  const targets = entries.filter((e) => e && !e.name.endsWith('/')
    && (e.name.startsWith('assets/') || e.name.startsWith('catalog/')));
  if (!targets.length) throw new Error('연뮤 정산판 개인 이미지 팩(ZIP)이 아니에요.');
  const report = (done, phase = 'progress') => {
    if (typeof onProgress === 'function') {
      try { onProgress({ done, total: targets.length, phase }); } catch (_) { /* noop */ }
    }
  };
  report(0, 'start');
  const existing = new Set((await db.personalAssetKeys()).map(String));
  const keep = new Set(targets.map((e) => e.name));
  let added = 0;
  let updated = 0;
  for (const name of keep) {
    if (existing.has(name)) updated += 1;
    else added += 1;
  }
  let done = 0;
  let bytes = 0;
  let batch = [];
  const BATCH = 60;
  for (const entry of targets) {
    const blob = await readZipEntryBlob(file, entry);
    if (blob) {
      bytes += blob.size;
      batch.push({ path: entry.name, blob, size: blob.size, updatedAt: new Date().toISOString() });
    }
    if (batch.length >= BATCH) {
      await db.personalAssetPutMany(batch);
      batch = [];
    }
    done += 1;
    if (done % 12 === 0 || done === targets.length) {
      report(done, 'progress');
      await yieldToUi();
    }
  }
  if (batch.length) await db.personalAssetPutMany(batch);
  /* 새 팩에 없는 옛 키 정리(재불러오기 때 잔여물이 남지 않게) — 병합(merge) 때는 기존 키를 그대로 둔다 */
  let staleRemoved = 0;
  if (!merge) {
    for (const key of existing) {
      if (keep.has(key)) continue;
      try { await db.remove(db.PERSONAL_STORE, key); staleRemoved += 1; } catch (_) { /* noop */ }
    }
  }
  packKeys = merge ? new Set([...existing, ...keep]) : keep;
  /* 팩 URL 캐시 비우기(병합으로 덮어쓴 키도 새 Blob 이 바로 반영되게) */
  for (const [ref, url] of Array.from(urlCache.entries())) {
    if (!ref.startsWith(PACK_SCHEME)) continue;
    try { URL.revokeObjectURL(url); } catch (_) { /* noop */ }
    urlCache.delete(ref);
  }
  report(targets.length, 'done');
  return { total: targets.length, bytes, staleRemoved, added, updated };
}

export async function clearPack() {
  await db.personalAssetClear();
  packKeys = new Set();
  for (const [ref, url] of Array.from(urlCache.entries())) {
    if (!ref.startsWith(PACK_SCHEME)) continue;
    try { URL.revokeObjectURL(url); } catch (_) { /* noop */ }
    urlCache.delete(ref);
  }
}

/* 테스트·진단용 */
export const _debug = {
  urlCacheSize: () => urlCache.size,
  packKeyCount: () => packKeys.size,
  byoCount: () => byoSet.size,
  clearUrlCache: () => {
    for (const url of urlCache.values()) { try { URL.revokeObjectURL(url); } catch (_) { /* noop */ } }
    urlCache.clear();
  },
};
