/* =========================================================================
   연뮤 정산판 v2 — Service Worker (앱 셸 오프라인 캐시)
   정적 파일만 캐시한다. OCR 같은 외부 API 요청은 건드리지 않는다.
   `catalog/shows.json`(공용 공연정보)은 **네트워크 우선** — 최신 공식 공지가
   열자마자 반영되고, 오프라인일 때만 캐시로 떨어진다.
   앱을 수정해 배포할 때는 CACHE_VERSION 을 올린다.
   ========================================================================= */

const CACHE_VERSION = 'ymv2-p4-v11';
const CORE_ASSETS = [
  './',
  './index.html',
  './css/app.css',
  './js/app.js',
  './js/db.js',
  './js/catalog.js',
  './js/notice-parse.js',
  './js/seatmap.js',
  './js/settle-png.js',
  './catalog/shows.json',
  './manifest.webmanifest',
  './icons/icon-32.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon-180.png',
];
const NETWORK_FIRST = [/\/catalog\/shows\.json$/];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_VERSION).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // 외부 API(OCR 등)는 네트워크 그대로

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_VERSION).then((cache) => cache.put('./index.html', copy)).catch(() => {});
          return response;
        })
        .catch(() => caches.match('./index.html').then((hit) => hit || caches.match('./')))
    );
    return;
  }

  /* 공용 카탈로그는 네트워크 우선 (오프라인일 때만 캐시 폴백) */
  if (NETWORK_FIRST.some((re) => re.test(url.pathname))) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return response;
        })
        .catch(() => caches.match(request).then((hit) => hit || Response.error()))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((hit) => {
      if (hit) return hit;
      return fetch(request).then((response) => {
        if (response && response.ok && response.type === 'basic') {
          const copy = response.clone();
          caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy)).catch(() => {});
        }
        return response;
      });
    })
  );
});
