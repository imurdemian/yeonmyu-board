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
export const DB_VERSION = 1;
export const STORES = ['shows', 'records', 'stamps', 'settings'];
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

/**
 * mode = 'replace'  기존 데이터를 모두 지우고 파일 내용으로 교체
 * mode = 'merge'    파일에 든 항목은 덮어쓰고, 파일에 없는 기존 항목은 남김
 */
export async function importPayload(payload, { mode = 'replace' } = {}) {
  validatePayload(payload);
  if (mode === 'replace') await clearAll();
  const inserted = {};
  for (const store of STORES) {
    const rows = (payload.data[store] || []).map(deserializeValue);
    const db = await openDb();
    const tx = db.transaction(store, 'readwrite');
    const os = tx.objectStore(store);
    for (const row of rows) {
      if (store === 'settings') {
        if (row && typeof row.key === 'string') os.put(row);
      } else if (row && typeof row.id === 'string') {
        os.put(row);
      }
    }
    await txDone(tx);
    inserted[store] = rows.length;
  }
  return inserted;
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
