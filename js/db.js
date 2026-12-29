/* =========================================================================
   연뮤 정산판 v2 · IndexedDB 저장소 레이어
   -------------------------------------------------------------------------
   스토어
     shows    공연 정보 마스터 (제목·기간·공연장·러닝타임·포스터·출연진·회차·이벤트)
     records  실예매 / 관람 예정 / 양도·양수·나눔 레코드 (이미지·후기 포함)
     stamps   도장판 · 재관 혜택
     settings 키-값 설정 (테마, OCR 무료 키, 튜토리얼 여부 …)

   이미지는 data URL 문자열이 아니라 Blob 그대로 저장한다.
   (IndexedDB 는 Blob 을 그대로 보관하므로 용량 부담이 적다.)
   JSON 백업으로 내보낼 때만 Blob → base64 로 바꾼다.
   ========================================================================= */

export const DB_NAME = 'yeonmyu-board';
/* v4 · 4차 — 개인 이미지 팩(personalAssets) · 개별 배우 사진(BYO, byoPhotos) 스토어 추가 */
export const DB_VERSION = 2;
export const STORES = ['shows', 'records', 'stamps', 'settings'];
export const PERSONAL_STORE = 'personalAssets';
export const BYO_STORE = 'byoPhotos';
export const APP_ID = 'yeonmyu-board-v2';
export const SCHEMA_VERSION = 2;

let dbPromise = null;

function req(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('IndexedDB 요청 실패'));
  });
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('IndexedDB 트랜잭션 실패'));
    tx.onabort = () => reject(tx.error || new Error('IndexedDB 트랜잭션 취소'));
  });
}

export function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('이 브라우저에서는 IndexedDB를 사용할 수 없습니다.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('shows')) {
        const s = db.createObjectStore('shows', { keyPath: 'id' });
        s.createIndex('title', 'title', { unique: false });
        s.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains('records')) {
        const s = db.createObjectStore('records', { keyPath: 'id' });
        s.createIndex('date', 'date', { unique: false });
        s.createIndex('status', 'status', { unique: false });
        s.createIndex('showId', 'showId', { unique: false });
        s.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains('stamps')) {
        const s = db.createObjectStore('stamps', { keyPath: 'id' });
        s.createIndex('showId', 'showId', { unique: false });
        s.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains('settings')) {
        db.createObjectStore('settings', { keyPath: 'key' });
      }
      /* v4 · 4차 — 개인 이미지 팩(yeonmyu-personal-pack.zip)을 통째로 담아 두는 저장소.
         key = 저장소 상대경로(packKey, 예: assets/actors/wilsam-01.webp) · value = Blob.
         ※ JSON 백업(STORES)에는 넣지 않는다(용량·개인 기기 전용). */
      if (!db.objectStoreNames.contains(PERSONAL_STORE)) {
        db.createObjectStore(PERSONAL_STORE, { keyPath: 'path' });
      }
      /* v4 · 4차 — 사용자가 직접 등록한 배우 사진(BYO). key = `${showId}|${배우명}` */
      if (!db.objectStoreNames.contains(BYO_STORE)) {
        db.createObjectStore(BYO_STORE, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error || new Error('저장소를 열지 못했습니다.'));
    request.onblocked = () => reject(new Error('다른 탭에서 저장소를 사용 중입니다.'));
  });
  return dbPromise;
}

export async function getAll(store) {
  const db = await openDb();
  const tx = db.transaction(store, 'readonly');
  return req(tx.objectStore(store).getAll());
}

export async function get(store, key) {
  const db = await openDb();
  const tx = db.transaction(store, 'readonly');
  return req(tx.objectStore(store).get(key));
}

export async function put(store, value) {
  const db = await openDb();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).put(value);
  await txDone(tx);
  return value;
}

export async function remove(store, key) {
  const db = await openDb();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).delete(key);
  await txDone(tx);
}

export async function count(store) {
  const db = await openDb();
  const tx = db.transaction(store, 'readonly');
  return req(tx.objectStore(store).count());
}

export async function clearStore(store) {
  const db = await openDb();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).clear();
  await txDone(tx);
}

export async function clearAll() {
  for (const store of STORES) await clearStore(store);
}

/* ── v4 · 4차 — 개인 이미지 팩 · BYO 배우 사진 저장소 ───────────────
   개인 팩은 9,288장(약 165MB)이라 화면에 보일 때 한 장씩 읽는다.
   시작할 때는 키 목록(getAllKeys)만 읽어 "이 키가 팩에 있나"를 빠르게 판단한다. */

export async function personalAssetKeys() {
  const db = await openDb();
  const tx = db.transaction(PERSONAL_STORE, 'readonly');
  return req(tx.objectStore(PERSONAL_STORE).getAllKeys());
}

export async function personalAssetCount() {
  const db = await openDb();
  const tx = db.transaction(PERSONAL_STORE, 'readonly');
  return req(tx.objectStore(PERSONAL_STORE).count());
}

export async function personalAssetGet(path) {
  const db = await openDb();
  const tx = db.transaction(PERSONAL_STORE, 'readonly');
  const row = await req(tx.objectStore(PERSONAL_STORE).get(path));
  return row ? row.blob : null;
}

/** 여러 장을 한 트랜잭션으로 저장 — ZIP 9,288장 불러오기 속도용(50~200장씩 묶어 부른다) */
export async function personalAssetPutMany(rows) {
  if (!Array.isArray(rows) || !rows.length) return 0;
  const db = await openDb();
  const tx = db.transaction(PERSONAL_STORE, 'readwrite');
  const store = tx.objectStore(PERSONAL_STORE);
  for (const row of rows) store.put(row);
  await txDone(tx);
  return rows.length;
}

export async function personalAssetClear() {
  await clearStore(PERSONAL_STORE);
}

export async function byoKeys() {
  const db = await openDb();
  const tx = db.transaction(BYO_STORE, 'readonly');
  return req(tx.objectStore(BYO_STORE).getAllKeys());
}

export async function byoGet(key) {
  const db = await openDb();
  const tx = db.transaction(BYO_STORE, 'readonly');
  const row = await req(tx.objectStore(BYO_STORE).get(key));
  return row || null;
}

export async function byoPut(row) {
  return put(BYO_STORE, row);
}

export async function byoRemove(key) {
  return remove(BYO_STORE, key);
}

export async function byoCount() {
  const db = await openDb();
  const tx = db.transaction(BYO_STORE, 'readonly');
  return req(tx.objectStore(BYO_STORE).count());
}

/* ── 설정 ─────────────────────────────────────────────────────────── */

export async function settingGet(key, fallback = null) {
  const row = await get('settings', key);
  return row && 'value' in row ? row.value : fallback;
}

export async function settingSet(key, value) {
  return put('settings', { key, value, updatedAt: new Date().toISOString() });
}

export async function settingDelete(key) {
  return remove('settings', key);
}

export async function settingsAll() {
  const rows = await getAll('settings');
  const out = {};
  for (const row of rows) out[row.key] = row.value;
  return out;
}

/* ── Blob ↔ JSON 직렬화 ───────────────────────────────────────────── */

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      const comma = text.indexOf(',');
      resolve(comma >= 0 ? text.slice(comma + 1) : '');
    };
    reader.onerror = () => reject(reader.error || new Error('이미지를 읽지 못했습니다.'));
    reader.readAsDataURL(blob);
  });
}

function base64ToBlob(base64, mime) {
  const binary = atob(base64 || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime || 'application/octet-stream' });
}

export const isBlob = (v) => typeof Blob !== 'undefined' && v instanceof Blob;

export async function serializeValue(value) {
  if (isBlob(value)) {
    return {
      __blob: true,
      mime: value.type || 'application/octet-stream',
      base64: await blobToBase64(value),
    };
  }
  if (Array.isArray(value)) {
    const out = [];
    for (const item of value) out.push(await serializeValue(item));
    return out;
  }
  if (value && typeof value === 'object') {
    if (value instanceof Date) return value.toISOString();
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = await serializeValue(v);
    return out;
  }
  return value;
}

export function deserializeValue(value) {
  if (Array.isArray(value)) return value.map(deserializeValue);
  if (value && typeof value === 'object') {
    if (value.__blob && typeof value.base64 === 'string') {
      return base64ToBlob(value.base64, value.mime);
    }
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = deserializeValue(v);
    return out;
  }
  return value;
}

/* ── 크기 계산 ────────────────────────────────────────────────────── */

export function estimateBytes(value) {
  if (isBlob(value)) return value.size;
  if (typeof value === 'string') return value.length * 2;
  if (typeof value === 'number' || typeof value === 'boolean') return 8;
  if (Array.isArray(value)) return value.reduce((sum, item) => sum + estimateBytes(item), 0);
  if (value && typeof value === 'object') {
    return Object.entries(value).reduce((sum, [k, v]) => sum + k.length * 2 + estimateBytes(v), 0);
  }
  return 0;
}

/* ── 백업 / 복원 ──────────────────────────────────────────────────── */

export async function exportPayload() {
  const data = {};
  for (const store of STORES) data[store] = await getAll(store);
  const serialized = {};
  for (const store of STORES) serialized[store] = await serializeValue(data[store]);
  return {
    app: APP_ID,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    counts: Object.fromEntries(STORES.map((s) => [s, data[s].length])),
    data: serialized,
  };
}

export function validatePayload(payload) {
  if (!payload || typeof payload !== 'object') {
    throw new Error('JSON 파일을 읽을 수 없습니다.');
  }
  if (payload.app !== APP_ID) {
    throw new Error('〈연뮤 정산판』 백업 파일이 아닙니다.');
  }
  if (!payload.data || typeof payload.data !== 'object') {
    throw new Error('백업 파일에 데이터가 없습니다.');
  }
  for (const store of STORES) {
    if (payload.data[store] != null && !Array.isArray(payload.data[store])) {
      throw new Error(`백업 파일의 ${store} 데이터 형식이 올바르지 않습니다.`);
    }
  }
  return true;
}

export function countPayload(payload) {
  const counts = {};
  for (const store of STORES) counts[store] = (payload.data[store] || []).length;
  return counts;
}

/* ── 94차 — 병합할 때 ‘같은 일정’을 가르는 기준 ───────────────────
   서로 다른 기기에서 같은 판을 쓰다 보면 같은 예매를 양쪽에 따로 담아
   내부 id만 다르고 내용은 같은 일정이 생긴다. 그래서 병합할 때는
   ∘ 예매번호(정규화) + 날짜 + 시간 + 좌석(정규화) 가 모두 같으면 같은 일정,
   ∘ 예매번호가 비어 있으면 정규화한 작품명 + 날짜 + 시간 + 좌석으로 본다.
   예매번호가 같아도 좌석이 다르면 다른 일정이므로 지우거나 덮어쓰지 않는다. */
export function normBookingNo(value) {
  return String(value == null ? '' : value).replace(/[\s-]/g, '').toUpperCase();
}

export function recordSeatText(rec) {
  if (!rec) return '';
  if (Array.isArray(rec.seatItems) && rec.seatItems.length) {
    const joined = rec.seatItems.map((it) => String((it && it.seat) || '').trim()).filter(Boolean).join(' · ');
    if (joined) return joined;
  }
  return String(rec.seat || '').trim();
}

export function normSeatKey(value) {
  return String(value == null ? '' : value).replace(/\s+/g, '').toLowerCase();
}

function normTitleForMerge(text) {
  return String(text || '')
    .replace(/^(?:뮤지컬|연극)\s+/, '')
    .replace(/[〈〉《》\[\]『』()（）·ㆍ.,!?~\-–—:;"'“”‘’]/g, ' ')
    .replace(/\s+/g, '')
    .toLowerCase();
}

export function recordMergeKey(rec) {
  if (!rec || typeof rec !== 'object') return '';
  const date = String(rec.date || '').trim();
  const time = String(rec.time || '').trim();
  const seat = normSeatKey(recordSeatText(rec));
  const no = normBookingNo(rec.bookingNo);
  if (no) return `bn:${no}|${date}|${time}|${seat}`;
  const title = normTitleForMerge(rec.showTitle || rec.title || '');
  if (!date || (!title && !seat)) return '';
  return `tt:${title}|${date}|${time}|${seat}`;
}

function isDefaultStampEntry(e) {
  if (!e || typeof e !== 'object') return true;
  const count = Math.max(1, Math.round(Number(e.count) || 1));
  const carry = Array.isArray(e.carry) ? e.carry.filter(Boolean) : [];
  return (e.mode || 'auto') === 'auto' && !e.boardId && count <= 1 && !carry.length;
}

/* 좌석별 적립 설정은 이미 적어 둔 쪽(기존)을 우선 보존하고, 기본값인 칸만 상대 것으로 채운다 */
export function mergeStampEntries(existing, incoming) {
  if (!Array.isArray(existing) || !existing.length) return Array.isArray(incoming) ? incoming : existing;
  if (!Array.isArray(incoming) || !incoming.length) return existing;
  const len = Math.max(existing.length, incoming.length);
  const out = [];
  for (let i = 0; i < len; i += 1) {
    const a = existing[i];
    const b = incoming[i];
    if (!a) { if (b) out.push(b); continue; }
    if (isDefaultStampEntry(a) && b) out.push(b);
    else out.push(a);
  }
  return out;
}

/* 일정 두 건을 하나로 — keep의 id·showId는 지키고 other의 내용(비어 있지 않은 값)을 덮어쓴다 */
export function mergeRecordPair(keep, other) {
  const merged = { ...(keep || {}) };
  if (other && typeof other === 'object') {
    for (const [k, v] of Object.entries(other)) {
      if (k === 'id' || k === 'showId' || k === 'stampEntries' || k === 'createdAt') continue;
      if (v === undefined || v === null) continue;
      const cur = merged[k];
      if (typeof v === 'string' && v === '' && typeof cur === 'string' && cur !== '') continue;
      if (Array.isArray(v) && v.length === 0 && Array.isArray(cur) && cur.length) continue;
      if (k === 'updatedAt' && cur && String(cur) > String(v)) continue;
      merged[k] = v;
    }
    if (!merged.showId && other.showId) merged.showId = other.showId;
    if (!merged.createdAt && other.createdAt) merged.createdAt = other.createdAt;
    const entries = mergeStampEntries(keep && keep.stampEntries, other && other.stampEntries);
    if (entries === undefined) delete merged.stampEntries; else merged.stampEntries = entries;
  }
  return merged;
}

function uniqIdList(list) {
  const out = [];
  for (const id of Array.isArray(list) ? list : []) if (typeof id === 'string' && id && !out.includes(id)) out.push(id);
  return out;
}

/* 같은 도장판 id가 양쪽에 있을 때: 내용은 상대 것을 쓰되 배정·제외·수령 기록은 합친다 */
function mergeStampBoards(keep, other) {
  const merged = { ...(keep || {}) };
  for (const [k, v] of Object.entries(other || {})) {
    if (k === 'id' || k === 'assigned' || k === 'skip' || k === 'used' || k === 'usedCount' || k === 'createdAt' || k === 'updatedAt') continue;
    if (v === undefined || v === null) continue;
    const cur = merged[k];
    if (typeof v === 'string' && v === '' && typeof cur === 'string' && cur !== '') continue;
    if (Array.isArray(v) && v.length === 0 && Array.isArray(cur) && cur.length) continue;
    merged[k] = v;
  }
  merged.assigned = uniqIdList([...(keep.assigned || []), ...(other.assigned || [])]);
  merged.skip = uniqIdList([...(keep.skip || []), ...(other.skip || [])]);
  const used = Array.from(new Set([...(keep.used || []), ...(other.used || [])].map(Number).filter(Number.isFinite))).sort((a, b) => a - b);
  merged.used = used;
  const counts = {};
  for (const src of [keep.usedCount || {}, other.usedCount || {}]) {
    for (const [at, v] of Object.entries(src)) counts[at] = Math.max(Number(counts[at]) || 0, Number(v) || 0);
  }
  if (Object.keys(counts).length) merged.usedCount = counts;
  if (!merged.createdAt) merged.createdAt = keep.createdAt || other.createdAt;
  if (!merged.showId && other.showId) merged.showId = other.showId;
  return merged;
}

/**
 * mode = 'replace'  기존 데이터를 모두 지우고 파일 내용으로 교체
 * mode = 'merge'    같은 항목은 합치고(일정은 예매번호+날짜+시간+좌석으로 동일성 판정), 나머지는 남김
 *                   돌려주는 값: { shows, records, stamps, settings, _stats: { recordsAdded, recordsMerged, stampsAdded, stampsMerged } }
 */
export async function importPayload(payload, { mode = 'replace' } = {}) {
  validatePayload(payload);
  if (mode === 'replace') await clearAll();
  const inserted = { shows: 0, records: 0, stamps: 0, settings: 0 };
  const stats = { recordsAdded: 0, recordsMerged: 0, stampsAdded: 0, stampsMerged: 0 };
  const incoming = {};
  for (const store of STORES) incoming[store] = (payload.data[store] || []).map(deserializeValue);
  const db = await openDb();

  if (mode !== 'merge') {
    for (const store of STORES) {
      const tx = db.transaction(store, 'readwrite');
      const os = tx.objectStore(store);
      for (const row of incoming[store]) {
        if (store === 'settings') {
          if (row && typeof row.key === 'string') os.put(row);
        } else if (row && typeof row.id === 'string') {
          os.put(row);
        }
      }
      await txDone(tx);
      inserted[store] = incoming[store].length;
      if (store === 'records') stats.recordsAdded = incoming[store].length;
      if (store === 'stamps') stats.stampsAdded = incoming[store].length;
    }
    return { ...inserted, _stats: stats };
  }

  /* ── 1) shows — id 기준 덮어쓰기 ─────────────────────────────── */
  {
    const tx = db.transaction('shows', 'readwrite');
    const os = tx.objectStore('shows');
    for (const row of incoming.shows) if (row && typeof row.id === 'string') os.put(row);
    await txDone(tx);
    inserted.shows = incoming.shows.length;
  }

  /* ── 2) records — 내용이 같은 일정은 하나로 합친다 ─────────────── */
  const existingRecords = await getAll('records');
  const existingStamps = await getAll('stamps');
  const incomingBoards = incoming.stamps.filter((b) => b && typeof b.id === 'string');
  const remap = new Map();          // 파일 안의 일정 id → 남는 일정 id
  const byKey = new Map();
  const byId = new Map();
  for (const e of existingRecords) {
    const k = recordMergeKey(e);
    if (k && !byKey.has(k)) byKey.set(k, e);
    byId.set(e.id, e);
  }
  const toPut = new Map();          // id → 최종 저장할 일정
  for (const row of incoming.records) {
    if (!row || typeof row.id !== 'string') continue;
    const key = recordMergeKey(row);
    let ex = key && byKey.has(key) ? byKey.get(key) : null;
    if (!ex && byId.has(row.id)) ex = byId.get(row.id);
    if (!ex) {
      const fresh = { ...row };
      byId.set(fresh.id, fresh);
      if (key) byKey.set(key, fresh);
      existingRecords.push(fresh);
      toPut.set(fresh.id, fresh);
      stats.recordsAdded += 1;
      continue;
    }
    /* 같은 일정 — 기존 id·showId를 지키고 파일 내용을 합친다 */
    const merged = mergeRecordPair(ex, row);
    merged.id = ex.id;
    merged.showId = ex.showId || row.showId || '';
    if (row.id !== ex.id) remap.set(row.id, ex.id);
    const idx = existingRecords.findIndex((x) => x.id === ex.id);
    if (idx >= 0) existingRecords[idx] = merged; else existingRecords.push(merged);
    byId.set(merged.id, merged);
    if (key) byKey.set(key, merged);
    toPut.set(merged.id, merged);
    stats.recordsMerged += 1;
  }
  {
    const tx = db.transaction('records', 'readwrite');
    const os = tx.objectStore('records');
    for (const row of toPut.values()) os.put(row);
    await txDone(tx);
    inserted.records = incoming.records.length;
  }

  /* ── 3) stamps — 같은 도장판은 합치고, 파일이 가리키는 일정 id는 남는 id로 바꾼다 ── */
  {
    const tx = db.transaction('stamps', 'readwrite');
    const os = tx.objectStore('stamps');
    const existingBoardById = new Map(existingStamps.map((b) => [b.id, b]));
    for (const row of incomingBoards) {
      const mapped = {
        ...row,
        assigned: uniqIdList((row.assigned || []).map((id) => remap.get(id) || id)),
        skip: uniqIdList((row.skip || []).map((id) => remap.get(id) || id)),
      };
      const ex = existingBoardById.get(row.id);
      if (ex) {
        os.put(mergeStampBoards(ex, mapped));
        stats.stampsMerged += 1;
      } else {
        os.put(mapped);
        stats.stampsAdded += 1;
      }
    }
    await txDone(tx);
    inserted.stamps = incomingBoards.length;
  }

  /* ── 4) settings — 파일 값으로 덮어쓰기 ───────────────────────── */
  {
    const tx = db.transaction('settings', 'readwrite');
    const os = tx.objectStore('settings');
    for (const row of incoming.settings) if (row && typeof row.key === 'string') os.put(row);
    await txDone(tx);
    inserted.settings = incoming.settings.length;
  }

  return { ...inserted, _stats: stats };
}


/* ── 저장 현황 ────────────────────────────────────────────────────── */

export async function storageSummary() {
  const counts = {};
  let bytes = 0;
  for (const store of STORES) {
    const rows = await getAll(store);
    counts[store] = rows.length;
    bytes += estimateBytes(rows);
  }
  let quota = null;
  let usage = null;
  try {
    if (navigator.storage && navigator.storage.estimate) {
      const est = await navigator.storage.estimate();
      quota = est.quota || null;
      usage = est.usage || null;
    }
  } catch (_) { /* 추정치를 못 받아도 치명적이지 않다 */ }
  return { counts, bytes, quota, usage };
}
