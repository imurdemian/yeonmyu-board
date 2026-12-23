/* =========================================================================
   연뮤 정산판 v2 — Service Worker (앱 셸 오프라인 캐시)
   정적 파일만 캐시한다. OCR 같은 외부 API 요청은 건드리지 않는다.
   `catalog/shows.json`(공용 공연정보)은 **네트워크 우선** — 최신 공식 공지가
   열자마자 반영되고, 오프라인일 때만 캐시로 떨어진다.
   앱을 수정해 배포할 때는 CACHE_VERSION 을 올린다.
   ========================================================================= */

const CACHE_VERSION = 'ymv2-p4-v172';
const CORE_ASSETS = [
  './',
  './index.html',
  './css/app.css',
  './js/app.js',
  './js/db.js',
  './js/catalog.js',
  './js/friends.js',
  './js/venues.js',
  './js/notice-parse.js',
  './js/req-inbox-view.js',
  './js/seatmap.js',
  './js/settle-png.js',
  './catalog/shows.json',
  './catalog/venues.json',
  './catalog/revisit-cards.json',
  './assets/actors/faces.json',
  './manifest.webmanifest',
  './icons/icon-32.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon-180.png',
];
const NETWORK_FIRST = [/\/catalog\/shows\.json$/, /\/catalog\/venues\.json$/, /\/catalog\/revisit-cards\.json$/];

/* 22차 수정 — GitHub Pages 는 정적 파일에 `cache-control: max-age=600` 을 준다.
   그래서 배포 직후(=10분 안에) 새 버전을 설치하면 `caches.addAll()` 이 브라우저
   HTTP 캐시에 있는 **옛 파일**을 그대로 담아 버려, 새 CACHE_VERSION 인데도 옛 코드가
   남는 일이 있다(20·21차 연속 배포 때 실제로 발생). 항상 네트워크에서 다시 받도록
   `cache: 'reload'` 로 요청하고, 그것이 실패하면 기존 방식으로 한 번 더 시도한다. */
const fetchFresh = (url) => fetch(new Request(url, { cache: 'reload' }))
  .then((res) => {
    if (res && res.ok) return res;
    throw new Error(`cache-add ${url}: ${res && res.status}`);
  })
  .catch(() => fetch(url));

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then((cache) => Promise.all(CORE_ASSETS.map((url) => fetchFresh(url).then((res) => cache.put(url, res)))))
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
        .catch(() => caches.match(request, { ignoreSearch: true }).then((hit) => hit || Response.error()))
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
